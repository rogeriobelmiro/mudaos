import fs from "node:fs";
import path from "node:path";
import { prisma } from "./prisma";
import { DEFAULT_PMARIA_FOLDERS, parsePmariaConfig } from "./pmaria";
import { indexBrainEntry } from "./brain";
import { logAudit } from "./audit";

const ALLOWED_EXTENSIONS = new Set([
  ".md",
  ".mdx",
  ".txt",
  ".json",
  ".csv",
  ".yaml",
  ".yml",
]);

const IGNORED_DIRS = new Set([
  ".git",
  "node_modules",
  ".next",
  ".obsidian",
  ".trash",
  "__pycache__",
  "dist",
  "build",
]);

export interface IncomingPmariaFile {
  relativePath: string;
  content: string;
  mimeType?: string;
}

export async function ensureUserPmariaStructures(params: {
  organizationId: string;
  organizationName: string;
  userId: string;
  userName: string;
  driveRootFolderId?: string | null;
  driveRootFolderUrl?: string | null;
  pmariaConfigJson?: string | null;
}) {
  let company = await prisma.pmariaStructure.findFirst({
    where: {
      organizationId: params.organizationId,
      kind: "COMPANY",
      ownerUserId: null,
    },
  });

  if (!company) {
    company = await prisma.pmariaStructure.create({
      data: {
        organizationId: params.organizationId,
        ownerUserId: null,
        kind: "COMPANY",
        name: `PMARIA da Empresa — ${params.organizationName}`,
        sourceType: "GOOGLE_DRIVE",
        driveFolderId: params.driveRootFolderId ?? null,
        rootPathOrUrl: params.driveRootFolderUrl ?? null,
        foldersJson:
          params.pmariaConfigJson && params.pmariaConfigJson !== "[]"
            ? params.pmariaConfigJson
            : JSON.stringify(DEFAULT_PMARIA_FOLDERS),
      },
    });

    // Backfill existing company brain entries into this structure
    await prisma.brainEntry.updateMany({
      where: {
        organizationId: params.organizationId,
        ownerUserId: null,
        pmariaStructureId: null,
      },
      data: { pmariaStructureId: company.id },
    });
  }

  let personal = await prisma.pmariaStructure.findFirst({
    where: {
      organizationId: params.organizationId,
      kind: "PERSONAL",
      ownerUserId: params.userId,
    },
  });

  if (!personal) {
    personal = await prisma.pmariaStructure.create({
      data: {
        organizationId: params.organizationId,
        ownerUserId: params.userId,
        kind: "PERSONAL",
        name: `PMARIA Pessoal — ${params.userName}`,
        sourceType: "MANUAL",
        foldersJson: JSON.stringify(DEFAULT_PMARIA_FOLDERS),
      },
    });
  }

  return { company, personal };
}

export function classifyPmariaFolder(
  relativePath: string,
  foldersJson: string
): { code: string; folderPath: string } {
  const folders = parsePmariaConfig(foldersJson);
  const parts = relativePath.replace(/\\/g, "/").split("/").filter(Boolean);
  const topFolder = parts.length > 1 ? parts[0] : "";
  const norm = topFolder
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

  if (norm) {
    // Direct match against configured folder names
    for (const f of folders) {
      const fNorm = f.folderName
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase();
      if (norm === fNorm || norm.includes(fNorm) || fNorm.includes(norm)) {
        return { code: f.code, folderPath: topFolder };
      }
    }

    if (/(projeto|project|01|p_|\bp\b)/.test(norm)) {
      return { code: "P", folderPath: topFolder };
    }
    if (/(meta|manual|sop|okr|diretriz|instruc|02|m_|\bm\b)/.test(norm)) {
      return { code: "M", folderPath: topFolder };
    }
    if (/(area|depto|depart|time|03)/.test(norm)) {
      return { code: "A", folderPath: topFolder };
    }
    if (/(recurso|rotina|playbook|skill|template|04|r_|\br\b)/.test(norm)) {
      return { code: "R", folderPath: topFolder };
    }
    if (/(ia|ai|brain|agente|prompt|bot|05|i_|\bi\b)/.test(norm)) {
      return { code: "I", folderPath: topFolder };
    }
    if (/(arquiv|archiv|hist|backup|06)/.test(norm)) {
      return { code: "A2", folderPath: topFolder };
    }
    return { code: "M", folderPath: topFolder };
  }

  // Root-level instruction files (README.md, INSTRUCOES.md, AGENTS.md, etc.)
  return { code: "M", folderPath: "Raiz_PMARIA" };
}

export function scanLocalPmariaDirectory(dirPath: string): {
  files: IncomingPmariaFile[];
  detectedTopFolders: string[];
} {
  const resolved = path.resolve(dirPath.trim());
  if (!fs.existsSync(resolved) || !fs.statSync(resolved).isDirectory()) {
    throw new Error(`Pasta não encontrada no caminho informado: ${resolved}`);
  }

  const files: IncomingPmariaFile[] = [];
  const topFoldersSet = new Set<string>();
  const MAX_FILES = 120;
  const MAX_FILE_BYTES = 260_000;

  function walk(currentDir: string, relBase: string) {
    if (files.length >= MAX_FILES) return;
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(currentDir, { withFileTypes: true });
    } catch {
      return;
    }

    for (const entry of entries) {
      if (files.length >= MAX_FILES) break;
      if (entry.name.startsWith(".") || IGNORED_DIRS.has(entry.name)) continue;

      const full = path.join(currentDir, entry.name);
      const rel = relBase ? `${relBase}/${entry.name}` : entry.name;

      if (entry.isDirectory()) {
        if (!relBase) topFoldersSet.add(entry.name);
        walk(full, rel);
      } else if (entry.isFile()) {
        const ext = path.extname(entry.name).toLowerCase();
        if (!ALLOWED_EXTENSIONS.has(ext)) continue;
        try {
          const stat = fs.statSync(full);
          if (stat.size === 0 || stat.size > MAX_FILE_BYTES) continue;
          const content = fs.readFileSync(full, "utf8");
          if (content.trim().length > 0) {
            files.push({
              relativePath: rel,
              content,
              mimeType:
                ext === ".json"
                  ? "application/json"
                  : ext === ".csv"
                  ? "text/csv"
                  : "text/markdown",
            });
          }
        } catch {
          // skip unreadable file
        }
      }
    }
  }

  walk(resolved, "");
  return {
    files,
    detectedTopFolders: Array.from(topFoldersSet).sort(),
  };
}

export async function ingestPmariaFiles(params: {
  organizationId: string;
  userId: string;
  userName: string;
  structureId: string;
  sourceType: "LOCAL_SYNCED_FOLDER" | "BROWSER_IMPORT" | "GOOGLE_DRIVE";
  rootPathOrUrl?: string | null;
  files: IncomingPmariaFile[];
}) {
  const structure = await prisma.pmariaStructure.findFirst({
    where: {
      id: params.structureId,
      organizationId: params.organizationId,
    },
  });
  if (!structure) {
    throw new Error("Estrutura PMARIA não encontrada.");
  }
  if (
    structure.kind === "PERSONAL" &&
    structure.ownerUserId !== params.userId
  ) {
    throw new Error("Acesso negado à PMARIA pessoal de outro usuário.");
  }

  const isPersonal = structure.kind === "PERSONAL";
  const topFoldersFound = new Set<string>();
  const instructionHighlights: string[] = [];

  let importedCount = 0;

  for (const file of params.files.slice(0, 120)) {
    const cleanRel = file.relativePath.replace(/\\/g, "/").replace(/^\/+/, "");
    const parts = cleanRel.split("/").filter(Boolean);
    if (parts.length > 1) topFoldersFound.add(parts[0]);

    const fileName = parts[parts.length - 1] || "documento.md";
    const title = fileName.replace(/\.[^.]+$/, "");
    const mapping = classifyPmariaFolder(cleanRel, structure.foldersJson);
    const trimmedContent = file.content.slice(0, 28_000).trim();
    if (!trimmedContent) continue;

    // Replace existing entry with same relativePath inside this PMARIA structure
    const existing = await prisma.brainEntry.findFirst({
      where: {
        organizationId: params.organizationId,
        pmariaStructureId: structure.id,
        relativePath: cleanRel,
      },
    });

    const isInstructionFile =
      /(readme|instruc|agent|claude|prompt|manual|manifesto|regra|processo|okr|pmaria|index|config|persona)/i.test(
        cleanRel
      );

    const tags = [
      "pmaria",
      isPersonal ? "pessoal" : "empresa",
      isInstructionFile ? "instrucoes" : "documento",
      mapping.code.toLowerCase(),
    ].join(",");

    let entryId: string;
    if (existing) {
      const upd = await prisma.brainEntry.update({
        where: { id: existing.id },
        data: {
          title,
          pmariaCode: mapping.code,
          folderPath: mapping.folderPath,
          content: trimmedContent,
          sourceType: "PMARIA_IMPORT",
          tags,
        },
      });
      entryId = upd.id;
    } else {
      const created = await prisma.brainEntry.create({
        data: {
          organizationId: params.organizationId,
          pmariaStructureId: structure.id,
          ownerUserId: isPersonal ? params.userId : null,
          createdById: params.userId,
          scope: isPersonal ? "PERSONAL" : "COMPANY",
          pmariaCode: mapping.code,
          folderPath: mapping.folderPath,
          relativePath: cleanRel,
          title,
          sourceType: "PMARIA_IMPORT",
          mimeType: file.mimeType || "text/markdown",
          content: trimmedContent,
          tags,
        },
      });
      entryId = created.id;
    }

    await indexBrainEntry(entryId, params.organizationId, trimmedContent);
    importedCount += 1;

    if (isInstructionFile || instructionHighlights.length < 12) {
      instructionHighlights.push(
        `- [${cleanRel}] ${trimmedContent.replace(/\s+/g, " ").slice(0, 280)}`
      );
    }
  }

  const summaryHeader = [
    `Estrutura ${structure.kind === "PERSONAL" ? "PMARIA Pessoal" : "PMARIA da Empresa"} (${structure.name})`,
    `Origem: ${params.rootPathOrUrl || params.sourceType}`,
    `Total lido e indexado: ${importedCount} arquivo(s) em ${topFoldersFound.size} pasta(s) (${Array.from(topFoldersFound).join(", ") || "raiz"}).`,
    instructionHighlights.length > 0
      ? `\nPrincipais instruções e documentos encontrados:\n${instructionHighlights.slice(0, 15).join("\n")}`
      : "",
  ]
    .filter(Boolean)
    .join("\n");

  const updatedStructure = await prisma.pmariaStructure.update({
    where: { id: structure.id },
    data: {
      sourceType: params.sourceType,
      rootPathOrUrl: params.rootPathOrUrl ?? structure.rootPathOrUrl,
      importedFileCount: importedCount,
      instructionSummary: summaryHeader.slice(0, 6000),
      lastScannedAt: new Date(),
    },
  });

  await logAudit({
    organizationId: params.organizationId,
    actorUserId: params.userId,
    actorName: params.userName,
    action: "PMARIA_STRUCTURE_IMPORTED",
    resourceType: "PMARIA_STRUCTURE",
    resourceId: structure.id,
    severity: "SENSITIVE",
    metadata: {
      kind: structure.kind,
      sourceType: params.sourceType,
      importedCount,
      folders: Array.from(topFoldersFound),
    },
  });

  return {
    structure: updatedStructure,
    importedCount,
    foldersDetected: Array.from(topFoldersFound),
  };
}
