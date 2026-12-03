import { randomUUID } from "node:crypto";
import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { extname, join, relative } from "node:path";
import { DATA_DIR } from "../config.ts";
import { decryptVaultValue, encryptVaultValue } from "./crypto.ts";

export interface PmariaFolderDef {
  code: "P" | "M" | "A" | "R" | "I" | "A2";
  path: string;
  label: string;
  description: string;
}

export const PMARIA_FOLDERS: PmariaFolderDef[] = [
  { code: "P", path: "01_Projetos", label: "Projetos", description: "Iniciativas com prazo, entregáveis e escopo definido." },
  { code: "M", path: "02_Missoes_e_Areas", label: "Missões & Áreas", description: "Responsabilidades contínuas, OKRs e áreas da empresa." },
  { code: "A", path: "03_Arquivos_e_Dados", label: "Arquivos & Dados", description: "Documentos base, contratos, planilhas e referências." },
  { code: "R", path: "04_Recursos_e_Rotinas", label: "Recursos & Rotinas", description: "Playbooks, checklists, SLAs e templates da equipe." },
  { code: "I", path: "05_IA_Brain_e_Agentes", label: "IA, Brain & Agentes", description: "Instruções dos agentes, relatórios e memória corporativa." },
  { code: "A2", path: "06_Arquivo_Morto", label: "Arquivo Morto", description: "Histórico encerrado e registros de referência." },
];

export interface MudaTeam {
  id: string;
  name: string;
  description: string;
  lead: string;
}

export interface MudaWorkspace {
  id: string;
  name: string;
  teamId: string | null;
  description: string;
  instructions: string;
}

export interface MudaCompany {
  name: string;
  cnpj: string;
  industry: string;
  plan: string;
  monthlyCreditLimit: number;
  privacyPolicy: string;
  teams: MudaTeam[];
  workspaces: MudaWorkspace[];
  updatedAt: string;
}

export interface PmariaEntry {
  id: string;
  kind: "COMPANY" | "PERSONAL";
  folderPath: string;
  title: string;
  content: string;
  tags: string[];
  sourceType: "NOTE" | "LOCAL_SCAN" | "AGENT_REPORT";
  relativePath?: string;
  updatedAt: string;
}

export interface PmariaState {
  companyRootPath: string;
  personalRootPath: string;
  driveUrl: string;
  lastScannedAt: string | null;
  entries: PmariaEntry[];
}

export interface VaultSecretRecord {
  id: string;
  name: string;
  category: "LLM" | "APP" | "MCP" | "WEBHOOK" | "CORPORATE";
  providerKey: string;
  maskedPreview: string;
  encryptedValue: string;
  iv: string;
  authTag: string;
  createdAt: string;
  lastRevealedAt: string | null;
  revealCount: number;
}

export type PublicVaultSecret = Omit<VaultSecretRecord, "encryptedValue" | "iv" | "authTag">;

export interface AuditRecord {
  id: string;
  timestamp: string;
  actor: string;
  action: string;
  resourceType: "COMPANY" | "PMARIA" | "VAULT" | "AUDIT";
  resourceId?: string;
  severity: "INFO" | "SENSITIVE" | "CRITICAL";
  justification?: string;
  detail: string;
}

function mudaosDir(): string {
  const dir = join(DATA_DIR, "mudaos");
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
  return dir;
}

function readJson<T>(file: string, fallback: () => T): T {
  if (!existsSync(file)) {
    const initial = fallback();
    writeFileSync(file, JSON.stringify(initial, null, 2), "utf8");
    return initial;
  }
  try {
    return JSON.parse(readFileSync(file, "utf8")) as T;
  } catch {
    const initial = fallback();
    writeFileSync(file, JSON.stringify(initial, null, 2), "utf8");
    return initial;
  }
}

function writeJson(file: string, data: unknown): void {
  writeFileSync(file, JSON.stringify(data, null, 2), "utf8");
}

function defaultCompany(): MudaCompany {
  return {
    name: "Muda Labs Tecnologia",
    cnpj: "",
    industry: "Tecnologia & IA Corporativa",
    plan: "Enterprise",
    monthlyCreditLimit: 50000,
    privacyPolicy: "Zero retenção de dados sensíveis em provedores externos; ações de escrita exigem aprovação humana.",
    teams: [
      { id: "team-ops", name: "Operações & Entrega", description: "SLAs, vigias 24/7 e rotinas de clientes.", lead: "Coordenação Ops" },
      { id: "team-growth", name: "Comercial & Growth", description: "Prospecção, propostas e CRM.", lead: "Head Comercial" },
    ],
    workspaces: [
      {
        id: "ws-hq",
        name: "Operação Geral (HQ)",
        teamId: "team-ops",
        description: "Workspace principal da empresa conectado ao Brain PMARIA.",
        instructions: "Sempre consultar a pasta 05_IA_Brain_e_Agentes e 04_Recursos_e_Rotinas antes de propor ações.",
      },
    ],
    updatedAt: new Date().toISOString(),
  };
}

function defaultPmaria(): PmariaState {
  return {
    companyRootPath: "",
    personalRootPath: "",
    driveUrl: "",
    lastScannedAt: null,
    entries: [
      {
        id: "pmaria-seed-1",
        kind: "COMPANY",
        folderPath: "02_Missoes_e_Areas",
        title: "Manifesto & OKRs da Empresa",
        content: "# Missão MudaOS\nOperar a empresa com agentes autônomos governáveis no MudaBot, mantendo todo o conhecimento na estrutura PMARIA.",
        tags: ["okr", "estrategia", "pmaria"],
        sourceType: "NOTE",
        updatedAt: new Date().toISOString(),
      },
      {
        id: "pmaria-seed-2",
        kind: "COMPANY",
        folderPath: "05_IA_Brain_e_Agentes",
        title: "Diretrizes de Governança dos Agentes",
        content: "- Leitura livre nas pastas PMARIA.\n- Ações de escrita externa exigem aprovação humana.\n- Segredos ficam exclusivamente no Cofre AES-256.",
        tags: ["governanca", "agentes", "seguranca"],
        sourceType: "NOTE",
        updatedAt: new Date().toISOString(),
      },
    ],
  };
}

export function getCompany(): MudaCompany {
  return readJson(join(mudaosDir(), "company.json"), defaultCompany);
}

export function saveCompany(company: MudaCompany): MudaCompany {
  const next = { ...company, updatedAt: new Date().toISOString() };
  writeJson(join(mudaosDir(), "company.json"), next);
  return next;
}

export function getPmaria(): PmariaState {
  return readJson(join(mudaosDir(), "pmaria.json"), defaultPmaria);
}

export function savePmaria(state: PmariaState): PmariaState {
  writeJson(join(mudaosDir(), "pmaria.json"), state);
  return state;
}

export function upsertPmariaEntry(input: {
  id?: string;
  kind: "COMPANY" | "PERSONAL";
  folderPath: string;
  title: string;
  content: string;
  tags?: string[];
  sourceType?: "NOTE" | "LOCAL_SCAN" | "AGENT_REPORT";
  relativePath?: string;
}): PmariaEntry {
  const state = getPmaria();
  const now = new Date().toISOString();
  const existingIdx = input.id ? state.entries.findIndex((e) => e.id === input.id) : -1;
  const entry: PmariaEntry = {
    id: existingIdx >= 0 ? state.entries[existingIdx].id : randomUUID(),
    kind: input.kind,
    folderPath: input.folderPath || "01_Projetos",
    title: input.title.trim(),
    content: input.content,
    tags: input.tags ?? [],
    sourceType: input.sourceType ?? "NOTE",
    relativePath: input.relativePath,
    updatedAt: now,
  };
  if (existingIdx >= 0) state.entries[existingIdx] = entry;
  else state.entries.unshift(entry);
  savePmaria(state);
  return entry;
}

export function deletePmariaEntry(id: string): boolean {
  const state = getPmaria();
  const before = state.entries.length;
  state.entries = state.entries.filter((e) => e.id !== id);
  if (state.entries.length === before) return false;
  savePmaria(state);
  return true;
}

const SCANNABLE_EXTS = new Set([".md", ".txt", ".json", ".csv", ".yaml", ".yml"]);

function inferPmariaFolder(relPath: string): string {
  const lower = relPath.toLowerCase();
  for (const folder of PMARIA_FOLDERS) {
    if (lower.includes(folder.path.toLowerCase()) || lower.startsWith(folder.path.slice(0, 2))) {
      return folder.path;
    }
  }
  return "03_Arquivos_e_Dados";
}

export function scanLocalPmariaFolder(rootDir: string, kind: "COMPANY" | "PERSONAL"): {
  imported: number;
  updated: number;
  skipped: number;
} {
  if (!existsSync(rootDir) || !statSync(rootDir).isDirectory()) {
    throw new Error(`Pasta não encontrada ou inacessível: ${rootDir}`);
  }
  const state = getPmaria();
  let imported = 0;
  let updated = 0;
  let skipped = 0;
  const maxFiles = 80;

  function walk(dir: string) {
    if (imported + updated >= maxFiles) return;
    for (const item of readdirSync(dir)) {
      if (imported + updated >= maxFiles) return;
      if (item.startsWith(".") || item === "node_modules") continue;
      const full = join(dir, item);
      let st;
      try {
        st = statSync(full);
      } catch {
        continue;
      }
      if (st.isDirectory()) {
        walk(full);
      } else if (st.isFile()) {
        const ext = extname(item).toLowerCase();
        if (!SCANNABLE_EXTS.has(ext) || st.size > 250_000) {
          skipped++;
          continue;
        }
        const rel = relative(rootDir, full);
        const content = readFileSync(full, "utf8").slice(0, 25_000);
        const folderPath = inferPmariaFolder(rel);
        const existing = state.entries.find((e) => e.kind === kind && e.relativePath === rel);
        if (existing) {
          existing.content = content;
          existing.folderPath = folderPath;
          existing.updatedAt = new Date().toISOString();
          updated++;
        } else {
          state.entries.unshift({
            id: randomUUID(),
            kind,
            folderPath,
            title: item,
            content,
            tags: ["importado", kind.toLowerCase()],
            sourceType: "LOCAL_SCAN",
            relativePath: rel,
            updatedAt: new Date().toISOString(),
          });
          imported++;
        }
      }
    }
  }

  walk(rootDir);
  if (kind === "COMPANY") state.companyRootPath = rootDir;
  else state.personalRootPath = rootDir;
  state.lastScannedAt = new Date().toISOString();
  savePmaria(state);
  return { imported, updated, skipped };
}

export function searchPmaria(query: string, kind?: "COMPANY" | "PERSONAL"): PmariaEntry[] {
  const q = query.trim().toLowerCase();
  const state = getPmaria();
  return state.entries.filter((e) => {
    if (kind && e.kind !== kind) return false;
    if (!q) return true;
    return (
      e.title.toLowerCase().includes(q) ||
      e.content.toLowerCase().includes(q) ||
      e.folderPath.toLowerCase().includes(q) ||
      e.tags.some((t) => t.toLowerCase().includes(q))
    );
  });
}

export function buildPmariaPromptBlock(query: string, includePersonal: boolean): string {
  const state = getPmaria();
  const company = getCompany();
  const terms = query
    .toLowerCase()
    .split(/[^a-z0-9à-ú]+/i)
    .filter((w) => w.length >= 3);

  const candidates = state.entries.filter((e) => includePersonal || e.kind === "COMPANY");
  const scored = candidates
    .map((entry) => {
      const hay = `${entry.title} ${entry.folderPath} ${entry.tags.join(" ")} ${entry.content}`.toLowerCase();
      let score = 0;
      for (const term of terms) {
        if (hay.includes(term)) score += 1;
      }
      if (entry.folderPath === "05_IA_Brain_e_Agentes") score += 0.5;
      return { entry, score };
    })
    .filter((item) => item.score > 0 || terms.length === 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 3);

  if (scored.length === 0) return "";

  const lines = scored.map(
    ({ entry }) =>
      `- [${entry.kind}/${entry.folderPath}] ${entry.title}:\n${entry.content.slice(0, 600)}`,
  );

  return [
    `[MudaOS Brain PMARIA — Empresa: ${company.name}]`,
    company.privacyPolicy ? `Política de Privacidade: ${company.privacyPolicy}` : "",
    ...lines,
  ]
    .filter(Boolean)
    .join("\n\n");
}

function readVaultRaw(): VaultSecretRecord[] {
  return readJson<VaultSecretRecord[]>(join(mudaosDir(), "vault.json"), () => []);
}

export function listVaultSecrets(): PublicVaultSecret[] {
  return readVaultRaw().map(({ encryptedValue: _e, iv: _i, authTag: _a, ...pub }) => pub);
}

export function createVaultSecret(input: {
  name: string;
  category: VaultSecretRecord["category"];
  providerKey: string;
  plaintext: string;
}): PublicVaultSecret {
  const dir = mudaosDir();
  const enc = encryptVaultValue(dir, input.plaintext);
  const record: VaultSecretRecord = {
    id: randomUUID(),
    name: input.name.trim(),
    category: input.category,
    providerKey: input.providerKey.trim().toLowerCase() || "custom",
    ...enc,
    createdAt: new Date().toISOString(),
    lastRevealedAt: null,
    revealCount: 0,
  };
  const all = readVaultRaw();
  all.unshift(record);
  writeJson(join(dir, "vault.json"), all);
  const { encryptedValue: _e, iv: _i, authTag: _a, ...pub } = record;
  return pub;
}

export function revealVaultSecret(id: string): { name: string; plaintext: string } | null {
  const dir = mudaosDir();
  const all = readVaultRaw();
  const found = all.find((s) => s.id === id);
  if (!found) return null;
  const plaintext = decryptVaultValue(dir, found);
  found.lastRevealedAt = new Date().toISOString();
  found.revealCount += 1;
  writeJson(join(dir, "vault.json"), all);
  return { name: found.name, plaintext };
}

export function deleteVaultSecret(id: string): boolean {
  const dir = mudaosDir();
  const all = readVaultRaw();
  const next = all.filter((s) => s.id !== id);
  if (next.length === all.length) return false;
  writeJson(join(dir, "vault.json"), next);
  return true;
}

export function appendAudit(input: Omit<AuditRecord, "id" | "timestamp">): AuditRecord {
  const record: AuditRecord = {
    id: randomUUID(),
    timestamp: new Date().toISOString(),
    ...input,
  };
  appendFileSync(join(mudaosDir(), "audit.ndjson"), JSON.stringify(record) + "\n", "utf8");
  return record;
}

export function listAuditLogs(limit = 120): AuditRecord[] {
  const file = join(mudaosDir(), "audit.ndjson");
  if (!existsSync(file)) return [];
  const lines = readFileSync(file, "utf8").split("\n").filter(Boolean);
  const parsed: AuditRecord[] = [];
  for (let i = lines.length - 1; i >= 0 && parsed.length < limit; i--) {
    try {
      parsed.push(JSON.parse(lines[i]) as AuditRecord);
    } catch {
      // skip malformed line
    }
  }
  return parsed;
}

export function exportAuditCsv(): string {
  const rows = listAuditLogs(1000);
  const esc = (v: unknown) => `"${String(v ?? "").replaceAll('"', '""')}"`;
  const header = "id,timestamp,severity,actor,action,resourceType,resourceId,justification,detail";
  const body = rows.map((r) =>
    [r.id, r.timestamp, r.severity, r.actor, r.action, r.resourceType, r.resourceId ?? "", r.justification ?? "", r.detail]
      .map(esc)
      .join(","),
  );
  return [header, ...body].join("\n");
}
