import { findVaultSecretPlaintextByProviders, getPmaria, savePmaria, upsertPmariaEntry } from "./store.ts";

export function extractDriveFolderId(input: string): string {
  const trimmed = input.trim();
  const match = /\/folders\/([a-zA-Z0-9_-]+)/.exec(trimmed);
  if (match) return match[1]!;
  return trimmed;
}

export async function syncGoogleDrivePmaria(params: {
  folderUrlOrId: string;
  kind: "COMPANY" | "PERSONAL";
  accessTokenOverride?: string;
}): Promise<{ imported: number; skipped: number; folderId: string }> {
  const folderId = extractDriveFolderId(params.folderUrlOrId);
  if (!folderId) throw new Error("Informe a URL ou ID da pasta do Google Drive.");

  const token =
    params.accessTokenOverride?.trim() ||
    findVaultSecretPlaintextByProviders(["google-drive", "gdrive", "google"]);

  if (!token) {
    throw new Error(
      "Nenhum token OAuth do Google Drive encontrado no Cofre (cadastre um segredo com provedor 'google-drive' no Cofre AES-256).",
    );
  }

  const listUrl =
    `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(`'${folderId}' in parents and trashed = false`)}` +
    `&fields=${encodeURIComponent("files(id,name,mimeType)")}&pageSize=50`;

  const listRes = await fetch(listUrl, {
    headers: { Authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(10_000),
  });

  if (!listRes.ok) {
    const errText = await listRes.text().catch(() => "");
    throw new Error(`Google Drive API retornou HTTP ${listRes.status}${errText ? `: ${errText.slice(0, 140)}` : ""}`);
  }

  const listJson = (await listRes.json()) as {
    files?: Array<{ id?: string; name?: string; mimeType?: string }>;
  };

  let imported = 0;
  let skipped = 0;

  for (const file of listJson.files ?? []) {
    if (!file.id || !file.name) continue;
    const mime = file.mimeType ?? "";
    const isGoogleDoc = mime === "application/vnd.google-apps.document";
    const isPlainText =
      mime.startsWith("text/") ||
      mime === "application/json" ||
      /\.(md|txt|json|csv|ya?ml)$/i.test(file.name);

    if (!isGoogleDoc && !isPlainText) {
      skipped++;
      continue;
    }

    const downloadUrl = isGoogleDoc
      ? `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(file.id)}/export?mimeType=text/plain`
      : `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(file.id)}?alt=media`;

    const fileRes = await fetch(downloadUrl, {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(10_000),
    });

    if (!fileRes.ok) {
      skipped++;
      continue;
    }

    const content = (await fileRes.text()).slice(0, 25_000);
    upsertPmariaEntry({
      kind: params.kind,
      folderPath: "03_Arquivos_e_Dados",
      title: file.name,
      content,
      tags: ["gdrive", params.kind.toLowerCase()],
      sourceType: "GDRIVE_SYNC",
      relativePath: `gdrive:${file.id}`,
    });
    imported++;
  }

  const state = getPmaria();
  state.driveUrl = params.folderUrlOrId.trim();
  state.lastScannedAt = new Date().toISOString();
  savePmaria(state);

  return { imported, skipped, folderId };
}
