import { createSign } from "node:crypto";
import {
  findVaultSecretPlaintextByProviders,
  getPmaria,
  inferPmariaFolder,
  pmariaDirectoryEntryKind,
  savePmaria,
} from "./store.ts";

export type GoogleCredentialKind =
  | "service_account"
  | "oauth_refresh"
  | "api_key"
  | "access_token";

type ResolvedDriveAuth =
  | { mode: "service_account"; bearer: string; clientEmail: string }
  | { mode: "oauth_refresh" | "access_token"; bearer: string }
  | { mode: "api_key"; apiKey: string };

const FOLDER_MIME = "application/vnd.google-apps.folder";
const SHORTCUT_MIME = "application/vnd.google-apps.shortcut";
const GOOGLE_DOC_MIME = "application/vnd.google-apps.document";
const GOOGLE_SHEET_MIME = "application/vnd.google-apps.spreadsheet";
const GOOGLE_SLIDE_MIME = "application/vnd.google-apps.presentation";

const IGNORED_FOLDER_NAMES = new Set([
  "node_modules",
  ".git",
  ".next",
  "dist",
  "build",
  ".venv",
  "__pycache__",
  ".cache",
  ".idea",
  ".vscode",
  ".obsidian",
]);
const DEFAULT_MAX_DEPTH = 6;
const DEFAULT_MAX_FOLDERS = 80;
const DEFAULT_MAX_FILES = 200;
const DEFAULT_MAX_FILE_BYTES = 2_000_000;
const DEFAULT_MAX_DURATION_MS = 45_000;
const FOLDER_CONCURRENCY = 4;
const DOWNLOAD_CONCURRENCY = 8;
const REQUEST_TIMEOUT_MS = 10_000;

export function extractDriveFolderId(input: string): string {
  const trimmed = input.trim();
  const folderMatch = /\/folders\/([a-zA-Z0-9_-]+)/.exec(trimmed);
  if (folderMatch?.[1]) return folderMatch[1];
  const idMatch = /[?&]id=([a-zA-Z0-9_-]+)/.exec(trimmed);
  if (idMatch?.[1]) return idMatch[1];
  return trimmed;
}

export function detectGoogleCredentialKind(raw: string): GoogleCredentialKind {
  const trimmed = raw.trim();
  if (trimmed.startsWith("{")) {
    try {
      const parsed = JSON.parse(trimmed) as Record<string, unknown>;
      if (
        parsed.type === "service_account" ||
        (typeof parsed.client_email === "string" && typeof parsed.private_key === "string")
      ) {
        return "service_account";
      }
      if (
        typeof parsed.refresh_token === "string" &&
        typeof parsed.client_id === "string" &&
        typeof parsed.client_secret === "string"
      ) {
        return "oauth_refresh";
      }
    } catch {
      // Fallback to token/api key detection
    }
  }
  if (trimmed.startsWith("AIza")) return "api_key";
  return "access_token";
}

function base64UrlEncode(input: Buffer | string): string {
  const buf = typeof input === "string" ? Buffer.from(input, "utf8") : input;
  return buf.toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

async function resolveDriveAuth(
  rawCredential: string,
  fetchImpl: typeof fetch,
): Promise<ResolvedDriveAuth> {
  const trimmed = rawCredential.trim();
  const kind = detectGoogleCredentialKind(trimmed);

  if (kind === "api_key") {
    return { mode: "api_key", apiKey: trimmed };
  }

  if (kind === "service_account") {
    const json = JSON.parse(trimmed) as {
      client_email?: string;
      private_key?: string;
      token_uri?: string;
    };
    const clientEmail = json.client_email?.trim();
    const privateKey = json.private_key?.replace(/\\n/g, "\n");
    const tokenUri = json.token_uri?.trim() || "https://oauth2.googleapis.com/token";
    if (!clientEmail || !privateKey) {
      throw new Error("Service Account JSON inválida: faltam client_email ou private_key.");
    }
    const now = Math.floor(Date.now() / 1000);
    const header = base64UrlEncode(JSON.stringify({ alg: "RS256", typ: "JWT" }));
    const claims = base64UrlEncode(
      JSON.stringify({
        iss: clientEmail,
        scope: "https://www.googleapis.com/auth/drive.readonly",
        aud: tokenUri,
        iat: now,
        exp: now + 3600,
      }),
    );
    const unsigned = `${header}.${claims}`;
    const signer = createSign("RSA-SHA256");
    signer.update(unsigned);
    signer.end();
    const signature = base64UrlEncode(signer.sign(privateKey));
    const assertion = `${unsigned}.${signature}`;

    const tokenRes = await fetchImpl(tokenUri, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
        assertion,
      }).toString(),
      signal: AbortSignal.timeout(10_000),
    });
    if (!tokenRes.ok) {
      throw new Error(`Falha OAuth2 Service Account (HTTP ${tokenRes.status}).`);
    }
    const tokenJson = (await tokenRes.json()) as { access_token?: string };
    if (!tokenJson.access_token) {
      throw new Error("Google OAuth2 não retornou access_token para Service Account.");
    }
    return { mode: "service_account", bearer: tokenJson.access_token, clientEmail };
  }

  if (kind === "oauth_refresh") {
    const json = JSON.parse(trimmed) as {
      client_id?: string;
      client_secret?: string;
      refresh_token?: string;
      token_uri?: string;
    };
    const tokenUri = json.token_uri?.trim() || "https://oauth2.googleapis.com/token";
    const tokenRes = await fetchImpl(tokenUri, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: json.client_id ?? "",
        client_secret: json.client_secret ?? "",
        refresh_token: json.refresh_token ?? "",
        grant_type: "refresh_token",
      }).toString(),
      signal: AbortSignal.timeout(10_000),
    });
    if (!tokenRes.ok) {
      throw new Error(`Falha ao renovar OAuth Refresh Token (HTTP ${tokenRes.status}).`);
    }
    const tokenJson = (await tokenRes.json()) as { access_token?: string };
    if (!tokenJson.access_token) {
      throw new Error("Google OAuth2 não retornou access_token.");
    }
    return { mode: "oauth_refresh", bearer: tokenJson.access_token };
  }

  return { mode: "access_token", bearer: trimmed };
}

function buildDriveUrl(baseUrl: string, auth: ResolvedDriveAuth): string {
  if (auth.mode !== "api_key") return baseUrl;
  const sep = baseUrl.includes("?") ? "&" : "?";
  return `${baseUrl}${sep}key=${encodeURIComponent(auth.apiKey)}`;
}

function buildDriveHeaders(auth: ResolvedDriveAuth): Record<string, string> {
  if (auth.mode === "api_key") return {};
  return { Authorization: `Bearer ${auth.bearer}` };
}

function resolveRawCredential(override?: string): string {
  return (
    override?.trim() ||
    findVaultSecretPlaintextByProviders([
      "google-drive",
      "connector-google-drive",
      "gdrive",
      "connector-gdrive",
      "google-service-account",
      "google-api-key",
      "google",
      "connector-google",
    ]) ||
    process.env.GOOGLE_SERVICE_ACCOUNT_JSON?.trim() ||
    process.env.GOOGLE_DRIVE_API_KEY?.trim() ||
    process.env.GOOGLE_DRIVE_ACCESS_TOKEN?.trim() ||
    ""
  );
}

async function parseGoogleErrorMessage(res: Response): Promise<string | undefined> {
  try {
    const json = (await res.json()) as { error?: { message?: string } };
    const msg = json?.error?.message;
    return typeof msg === "string" && msg.trim() ? msg.trim() : undefined;
  } catch {
    return undefined;
  }
}

function formatDriveAccessError(status: number, auth: ResolvedDriveAuth, detail?: string): string {
  const suffix = detail ? ` (${detail})` : "";
  if (auth.mode === "api_key") {
    return (
      `Pasta do Google Drive inacessível com API Key (HTTP ${status}). ` +
      `Abra a pasta no Google Drive -> Compartilhar -> Acesso geral -> 'Qualquer pessoa com o link (Leitor)', ` +
      `ou cadastre uma Service Account JSON no Cofre AES-256.${suffix}`
    );
  }
  if (auth.mode === "service_account") {
    return (
      `Pasta do Google Drive inacessível para a Service Account (${auth.clientEmail}) (HTTP ${status}). ` +
      `Compartilhe a pasta com ${auth.clientEmail} como Leitor no Google Drive.${suffix}`
    );
  }
  return (
    `Credencial OAuth sem acesso ou expirada para esta pasta (HTTP ${status}). ` +
    `Atualize a credencial no Cofre AES-256.${suffix}`
  );
}

export async function syncGoogleDrivePmaria(params: {
  folderUrlOrId: string;
  kind: "COMPANY" | "PERSONAL";
  ownerEmail?: string;
  accessTokenOverride?: string;
  replaceExisting?: boolean;
  maxFolders?: number;
  maxFiles?: number;
  maxDurationMs?: number;
  fetchImpl?: typeof fetch;
}): Promise<{
  imported: number;
  updated: number;
  skipped: number;
  foldersScanned: number;
  folderId: string;
  folderName: string;
  authMode: GoogleCredentialKind;
  truncated?: boolean;
  warning?: string;
}> {
  const folderId = extractDriveFolderId(params.folderUrlOrId);
  if (!folderId) throw new Error("Informe a URL ou ID da pasta do Google Drive.");

  const rawCredential = resolveRawCredential(params.accessTokenOverride);
  if (!rawCredential) {
    throw new Error(
      "Nenhuma credencial do Google Drive encontrada no Cofre AES-256 (cadastre provedor 'google-drive' com Service Account JSON, API Key 'AIza...' ou Token OAuth).",
    );
  }

  const fetchImpl = params.fetchImpl ?? fetch;
  const auth = await resolveDriveAuth(rawCredential, fetchImpl);
  const headers = buildDriveHeaders(auth);
  const deadline = Date.now() + (params.maxDurationMs ?? DEFAULT_MAX_DURATION_MS);
  const maxFolders = params.maxFolders ?? DEFAULT_MAX_FOLDERS;
  const maxFiles = params.maxFiles ?? DEFAULT_MAX_FILES;

  // Pre-flight check on folder metadata to diagnose permission/link issues before listing
  const metaUrl =
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(folderId)}` +
    `?fields=${encodeURIComponent("id,name,mimeType,shortcutDetails")}&supportsAllDrives=true`;
  const metaRes = await fetchImpl(buildDriveUrl(metaUrl, auth), {
    headers,
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  if (!metaRes.ok) {
    const detail = await parseGoogleErrorMessage(metaRes);
    throw new Error(formatDriveAccessError(metaRes.status, auth, detail));
  }
  const metaJson = (await metaRes.json()) as {
    id?: string;
    name?: string;
    mimeType?: string;
    shortcutDetails?: { targetId?: string; targetMimeType?: string };
  };

  let effectiveRootId = metaJson.id || folderId;
  let effectiveRootMime = metaJson.mimeType || "";
  const folderName = metaJson.name || folderId;

  if (effectiveRootMime === SHORTCUT_MIME && metaJson.shortcutDetails?.targetId) {
    effectiveRootId = metaJson.shortcutDetails.targetId;
    effectiveRootMime = metaJson.shortcutDetails.targetMimeType ?? "";
    if (!effectiveRootMime) {
      const targetMetaUrl =
        `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(effectiveRootId)}` +
        `?fields=${encodeURIComponent("id,name,mimeType")}&supportsAllDrives=true`;
      const targetRes = await fetchImpl(buildDriveUrl(targetMetaUrl, auth), {
        headers,
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
      if (!targetRes.ok) {
        const detail = await parseGoogleErrorMessage(targetRes);
        throw new Error(formatDriveAccessError(targetRes.status, auth, detail));
      }
      const targetJson = (await targetRes.json()) as { mimeType?: string };
      effectiveRootMime = targetJson.mimeType ?? "";
    }
  }

  if (effectiveRootMime && effectiveRootMime !== FOLDER_MIME) {
    throw new Error("O link informado não é uma pasta do Google Drive.");
  }

  const initialState = getPmaria();
  const previousIds = new Set(initialState.entries.map((e) => e.id));

  let skipped = 0;
  let foldersScanned = 0;
  let truncated = false;

  interface FileCandidate {
    effectiveId: string;
    name: string;
    relPath: string;
    isGoogleDoc: boolean;
    isGoogleSheet: boolean;
    isGoogleSlide: boolean;
  }
  const fileCandidates: FileCandidate[] = [];
  const folderCandidates: Array<{ id: string; name: string; relPath: string }> = [];
  const seenFolderIds = new Set<string>();

  const queue: Array<{ id: string; prefix: string; depth: number; isRoot?: boolean }> = [
    { id: effectiveRootId, prefix: "", depth: 0, isRoot: true },
  ];
  const visitedFolders = new Set<string>([effectiveRootId]);

  // Phase 1: Bounded parallel folder traversal (skips dotfolders / build artifacts / >2MB binaries)
  while (queue.length > 0) {
    if (foldersScanned >= maxFolders || fileCandidates.length >= maxFiles || Date.now() >= deadline) {
      truncated = true;
      break;
    }
    const remainingBudget = maxFolders - foldersScanned;
    const batch = queue.splice(0, Math.min(FOLDER_CONCURRENCY, remainingBudget));
    foldersScanned += batch.length;

    await Promise.all(
      batch.map(async (current) => {
        let pageToken: string | undefined;
        do {
          if (fileCandidates.length >= maxFiles || Date.now() >= deadline) {
            truncated = true;
            return;
          }
          const listBase =
            `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(`'${current.id}' in parents and trashed = false`)}` +
            `&supportsAllDrives=true&includeItemsFromAllDrives=true` +
            `&fields=${encodeURIComponent("nextPageToken,files(id,name,mimeType,size,shortcutDetails)")}&pageSize=100` +
            (pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : "");

          let listRes: Response;
          try {
            listRes = await fetchImpl(buildDriveUrl(listBase, auth), {
              headers,
              signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
            });
          } catch (err) {
            if (current.isRoot) throw err;
            skipped += 1;
            return;
          }

          if (!listRes.ok) {
            if (current.isRoot) {
              const detail = await parseGoogleErrorMessage(listRes);
              throw new Error(formatDriveAccessError(listRes.status, auth, detail));
            }
            skipped += 1;
            return;
          }

          const listJson = (await listRes.json()) as {
            nextPageToken?: string;
            files?: Array<{
              id?: string;
              name?: string;
              mimeType?: string;
              size?: string | number;
              shortcutDetails?: { targetId?: string; targetMimeType?: string };
            }>;
          };
          pageToken = listJson.nextPageToken;

          for (const file of listJson.files ?? []) {
            if (!file.id || !file.name) continue;
            let effectiveId = file.id;
            let mime = file.mimeType ?? "";
            if (mime === SHORTCUT_MIME && file.shortcutDetails?.targetId) {
              effectiveId = file.shortcutDetails.targetId;
              mime = file.shortcutDetails.targetMimeType ?? "";
            }

            if (mime === FOLDER_MIME) {
              const lowerName = file.name.trim().toLowerCase();
              if (lowerName.startsWith(".") || IGNORED_FOLDER_NAMES.has(lowerName)) {
                skipped += 1;
                continue;
              }
              const folderRelPath = current.prefix ? `${current.prefix}/${file.name}` : file.name;
              if (!seenFolderIds.has(effectiveId)) {
                seenFolderIds.add(effectiveId);
                folderCandidates.push({ id: effectiveId, name: file.name, relPath: folderRelPath });
              }
              if (current.depth < DEFAULT_MAX_DEPTH && !visitedFolders.has(effectiveId)) {
                visitedFolders.add(effectiveId);
                queue.push({ id: effectiveId, prefix: folderRelPath, depth: current.depth + 1 });
              }
              continue;
            }

            if (fileCandidates.length >= maxFiles) {
              truncated = true;
              break;
            }

            const isGoogleDoc = mime === GOOGLE_DOC_MIME;
            const isGoogleSheet = mime === GOOGLE_SHEET_MIME;
            const isGoogleSlide = mime === GOOGLE_SLIDE_MIME;
            const isPlainText =
              mime.startsWith("text/") ||
              mime === "application/json" ||
              /\.(md|mdx|txt|json|csv|tsv|ya?ml|html|xml)$/i.test(file.name);

            if (!isGoogleDoc && !isGoogleSheet && !isGoogleSlide && !isPlainText) {
              skipped += 1;
              continue;
            }

            const sizeBytes = file.size !== undefined ? Number(file.size) : 0;
            if (
              !isGoogleDoc &&
              !isGoogleSheet &&
              !isGoogleSlide &&
              Number.isFinite(sizeBytes) &&
              sizeBytes > DEFAULT_MAX_FILE_BYTES
            ) {
              skipped += 1;
              continue;
            }

            const relPath = current.prefix ? `${current.prefix}/${file.name}` : file.name;
            fileCandidates.push({
              effectiveId,
              name: file.name,
              relPath,
              isGoogleDoc,
              isGoogleSheet,
              isGoogleSlide,
            });
          }

          if (pageToken && (fileCandidates.length >= maxFiles || Date.now() >= deadline)) {
            truncated = true;
            break;
          }
        } while (pageToken);
      }),
    );
  }

  // Phase 2: Bounded parallel downloads
  interface SyncedEntryRecord {
    order: number;
    id: string;
    kind: "COMPANY" | "PERSONAL";
    ownerEmail?: string;
    folderPath: string;
    title: string;
    content: string;
    tags: string[];
    sourceType: "GDRIVE_SYNC";
    relativePath: string;
    updatedAt: string;
  }
  const downloadedEntries: SyncedEntryRecord[] = [];
  let candidateCursor = 0;
  const workerCount = Math.min(DOWNLOAD_CONCURRENCY, fileCandidates.length);
  const normalizedOwner = params.ownerEmail?.trim().toLowerCase();

  await Promise.all(
    Array.from({ length: workerCount }, async () => {
      while (candidateCursor < fileCandidates.length) {
        if (Date.now() >= deadline) {
          truncated = true;
          return;
        }
        const idx = candidateCursor++;
        const item = fileCandidates[idx];
        if (!item) return;

        const downloadBase = item.isGoogleSheet
          ? `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(item.effectiveId)}/export?mimeType=text/csv`
          : item.isGoogleDoc || item.isGoogleSlide
            ? `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(item.effectiveId)}/export?mimeType=text/plain`
            : `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(item.effectiveId)}?alt=media`;

        try {
          const fileRes = await fetchImpl(buildDriveUrl(downloadBase, auth), {
            headers,
            signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
          });
          if (!fileRes.ok) {
            skipped += 1;
            continue;
          }
          const content = (await fileRes.text()).slice(0, 25_000);
          const folderPath = inferPmariaFolder(item.relPath);
          const entryId = `gdrive:${params.kind.toLowerCase()}:${item.effectiveId}`;
          downloadedEntries.push({
            order: idx,
            id: entryId,
            kind: params.kind,
            ...(params.kind === "PERSONAL" && normalizedOwner ? { ownerEmail: normalizedOwner } : {}),
            folderPath,
            title: item.name.trim(),
            content,
            tags: ["gdrive", params.kind.toLowerCase()],
            sourceType: "GDRIVE_SYNC",
            relativePath: item.relPath,
            updatedAt: new Date().toISOString(),
          });
        } catch {
          skipped += 1;
        }
      }
    }),
  );

  downloadedEntries.sort((a, b) => a.order - b.order);
  const syncedEntries = downloadedEntries.map(({ order: _order, ...entry }) => entry);

  // Materialize TSV agents from `agentes.tsv` row entries (GDrive sync)
  const tsvEntry = syncedEntries.find((e) => e.title === "agentes.tsv");
  if (tsvEntry) {
    const lines = tsvEntry.content.split("\n");
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;
      const cells = trimmed.split("\t");
      if (cells.length < 3) continue;
      const [name, sala, sessionId] = cells.map((c) => c.trim());
      if (!name || !sala || !sessionId) continue;

      const skillsEntry = syncedEntries.find(
        (e) => e.title === `${name}.md` && e.relativePath?.includes("habilidades"),
      );
      const skillsContent = skillsEntry ? `\n\n---\n\n${skillsEntry.content}` : "";

      syncedEntries.push({
        id: `gdrive-tsv-agent:${params.kind.toLowerCase()}:${name}-${sessionId}`,
        kind: params.kind,
        ...(params.kind === "PERSONAL" && normalizedOwner ? { ownerEmail: normalizedOwner } : {}),
        folderPath: "02_Memoria",
        title: name,
        content: `${name}\n\nSala: ${sala}\nSession ID: ${sessionId}${skillsContent}`,
        tags: ["agente", "gdrive", params.kind.toLowerCase()],
        sourceType: "GDRIVE_SYNC",
        relativePath: `agentes.tsv#${name}`,
        updatedAt: new Date().toISOString(),
      });
    }
  }

  // Folder entries for agents and areas (e.g. `…/agentes/<agente>`, `3 Áreas/<área>`):
  // areas often contain no text files at all, so file-only sync dropped them entirely.
  const dirOf = (p: string) => {
    const i = p.lastIndexOf("/");
    return i >= 0 ? p.slice(0, i) : "";
  };
  const folderEntries: typeof syncedEntries = [];
  for (const folder of folderCandidates) {
    const dirKind = pmariaDirectoryEntryKind(folder.relPath);
    if (!dirKind) continue;
    const title = folder.name.trim();
    const childFiles = syncedEntries.filter((e) => dirOf(e.relativePath) === folder.relPath);
    const childFolders = folderCandidates
      .filter((f) => dirOf(f.relPath) === folder.relPath)
      .map((f) => f.name.trim());
    let content: string;
    if (dirKind === "agent") {
      content = childFiles.length
        ? childFiles.map((e) => `## ${e.title}\n\n${e.content}`).join("\n\n---\n\n").slice(0, 25_000)
        : `# ${title}\n\n> Agente PMARIA (${folder.relPath}).`;
    } else {
      content = [
        `# ${title}`,
        "",
        `> Área PMARIA (${folder.relPath}).`,
        childFolders.length ? `\n## Subpastas\n${childFolders.map((s) => `- ${s}`).join("\n")}` : "",
        childFiles.length ? `\n## Arquivos\n${childFiles.map((e) => `- ${e.title}`).join("\n")}` : "",
      ]
        .filter(Boolean)
        .join("\n");
    }
    folderEntries.push({
      id: `gdrive-folder:${params.kind.toLowerCase()}:${folder.id}`,
      kind: params.kind,
      ...(params.kind === "PERSONAL" && normalizedOwner ? { ownerEmail: normalizedOwner } : {}),
      folderPath: dirKind === "area" ? "03_Areas" : inferPmariaFolder(folder.relPath),
      title,
      content,
      tags: [dirKind === "agent" ? "agente" : "area", params.kind.toLowerCase()],
      sourceType: "GDRIVE_SYNC",
      relativePath: folder.relPath,
      updatedAt: new Date().toISOString(),
    });
  }
  const allEntries = [...syncedEntries, ...folderEntries];

  let imported = 0;
  let updated = 0;
  for (const entry of allEntries) {
    if (previousIds.has(entry.id)) updated += 1;
    else imported += 1;
    previousIds.add(entry.id);
  }

  const state = getPmaria();
  const shouldReplace = params.replaceExisting !== false;

  // Only replace previous entries and local path when Drive actually returned files
  if (allEntries.length > 0) {
    if (shouldReplace) {
      state.entries = state.entries.filter((e) => {
        if (e.kind !== params.kind) return true;
        if (params.kind === "PERSONAL" && normalizedOwner) {
          return Boolean(e.ownerEmail && e.ownerEmail.toLowerCase() !== normalizedOwner);
        }
        return false;
      });
      if (params.kind === "COMPANY") {
        state.companyRootPath = "";
      } else {
        state.personalRootPath = "";
        if (normalizedOwner && state.personalPaths) {
          delete state.personalPaths[normalizedOwner];
        }
      }
    }

    for (let i = allEntries.length - 1; i >= 0; i -= 1) {
      const nextEntry = allEntries[i]!;
      const idx = state.entries.findIndex((e) => e.id === nextEntry.id);
      if (idx >= 0) state.entries[idx] = nextEntry;
      else state.entries.unshift(nextEntry);
    }
  }

  if (params.kind === "COMPANY") {
    state.driveUrl = params.folderUrlOrId.trim();
  } else {
    state.personalDriveUrl = params.folderUrlOrId.trim();
  }
  state.lastScannedAt = new Date().toISOString();
  savePmaria(state);

  const warning =
    syncedEntries.length === 0 && skipped === 0
      ? `A pasta '${folderName}' foi localizada (${auth.mode}), mas retornou 0 arquivos/subpastas visíveis. Verifique se há arquivos de texto/Docs dentro dela ou se as subpastas herdam a permissão de compartilhamento.`
      : undefined;

  return {
    imported,
    updated,
    skipped,
    foldersScanned,
    folderId: effectiveRootId,
    folderName,
    authMode: auth.mode,
    ...(truncated ? { truncated: true } : {}),
    ...(warning ? { warning } : {}),
  };
}
