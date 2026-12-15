import { createSign } from "node:crypto";
import {
  findVaultSecretPlaintextByProviders,
  getPmaria,
  inferPmariaFolder,
  savePmaria,
  upsertPmariaEntry,
} from "./store.ts";

export type GoogleCredentialKind =
  | "service_account"
  | "oauth_refresh"
  | "api_key"
  | "access_token";

type ResolvedDriveAuth =
  | { mode: "service_account" | "oauth_refresh" | "access_token"; bearer: string }
  | { mode: "api_key"; apiKey: string };

const FOLDER_MIME = "application/vnd.google-apps.folder";
const GOOGLE_DOC_MIME = "application/vnd.google-apps.document";
const GOOGLE_SHEET_MIME = "application/vnd.google-apps.spreadsheet";
const GOOGLE_SLIDE_MIME = "application/vnd.google-apps.presentation";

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
    return { mode: "service_account", bearer: tokenJson.access_token };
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

export async function syncGoogleDrivePmaria(params: {
  folderUrlOrId: string;
  kind: "COMPANY" | "PERSONAL";
  ownerEmail?: string;
  accessTokenOverride?: string;
  fetchImpl?: typeof fetch;
}): Promise<{
  imported: number;
  updated: number;
  skipped: number;
  foldersScanned: number;
  folderId: string;
  authMode: GoogleCredentialKind;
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

  const existingIds = new Set(getPmaria().entries.map((e) => e.id));
  let imported = 0;
  let updated = 0;
  let skipped = 0;
  let foldersScanned = 0;
  let processedFiles = 0;

  const maxDepth = 6;
  const maxFiles = 250;
  const queue: Array<{ id: string; prefix: string; depth: number }> = [
    { id: folderId, prefix: "", depth: 0 },
  ];
  const visitedFolders = new Set<string>();

  while (queue.length > 0 && processedFiles < maxFiles) {
    const current = queue.shift()!;
    if (visitedFolders.has(current.id)) continue;
    visitedFolders.add(current.id);
    foldersScanned += 1;

    let pageToken: string | undefined;
    do {
      const listBase =
        `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(`'${current.id}' in parents and trashed = false`)}` +
        `&supportsAllDrives=true&includeItemsFromAllDrives=true` +
        `&fields=${encodeURIComponent("nextPageToken,files(id,name,mimeType)")}&pageSize=100` +
        (pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : "");

      const listRes = await fetchImpl(buildDriveUrl(listBase, auth), {
        headers,
        signal: AbortSignal.timeout(15_000),
      });
      if (!listRes.ok) {
        throw new Error(`Google Drive API retornou HTTP ${listRes.status}.`);
      }

      const listJson = (await listRes.json()) as {
        nextPageToken?: string;
        files?: Array<{ id?: string; name?: string; mimeType?: string }>;
      };
      pageToken = listJson.nextPageToken;

      for (const file of listJson.files ?? []) {
        if (!file.id || !file.name) continue;
        const mime = file.mimeType ?? "";

        if (mime === FOLDER_MIME) {
          if (current.depth < maxDepth) {
            const nextPrefix = current.prefix ? `${current.prefix}/${file.name}` : file.name;
            queue.push({ id: file.id, prefix: nextPrefix, depth: current.depth + 1 });
          }
          continue;
        }

        if (processedFiles >= maxFiles) break;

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

        const downloadBase = isGoogleSheet
          ? `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(file.id)}/export?mimeType=text/csv`
          : isGoogleDoc || isGoogleSlide
            ? `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(file.id)}/export?mimeType=text/plain`
            : `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(file.id)}?alt=media`;

        const fileRes = await fetchImpl(buildDriveUrl(downloadBase, auth), {
          headers,
          signal: AbortSignal.timeout(15_000),
        });
        if (!fileRes.ok) {
          skipped += 1;
          continue;
        }

        const content = (await fileRes.text()).slice(0, 25_000);
        const relPath = current.prefix ? `${current.prefix}/${file.name}` : file.name;
        const folderPath = inferPmariaFolder(relPath);
        const entryId = `gdrive:${params.kind.toLowerCase()}:${file.id}`;
        const alreadyExists = existingIds.has(entryId);

        upsertPmariaEntry({
          id: entryId,
          kind: params.kind,
          ...(params.ownerEmail ? { ownerEmail: params.ownerEmail } : {}),
          folderPath,
          title: file.name,
          content,
          tags: ["gdrive", params.kind.toLowerCase()],
          sourceType: "GDRIVE_SYNC",
          relativePath: relPath,
        });

        existingIds.add(entryId);
        processedFiles += 1;
        if (alreadyExists) updated += 1;
        else imported += 1;
      }
    } while (pageToken && processedFiles < maxFiles);
  }

  const state = getPmaria();
  state.driveUrl = params.folderUrlOrId.trim();
  state.lastScannedAt = new Date().toISOString();
  savePmaria(state);

  return {
    imported,
    updated,
    skipped,
    foldersScanned,
    folderId,
    authMode: auth.mode,
  };
}
