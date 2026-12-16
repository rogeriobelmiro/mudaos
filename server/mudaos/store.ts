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
  { code: "P", path: "01_Projetos", label: "Projetos", description: "Iniciativas com prazo e escopo definido." },
  { code: "M", path: "02_Memoria", label: "Memória", description: "Memória da IA: me.md, memory.md, mapa de agentes, rotinas, skills e processos." },
  { code: "A", path: "03_Areas", label: "Áreas", description: "Responsabilidades contínuas: Clientes, Comercial, Financeiro, Marketing, Produtos SaaS." },
  { code: "R", path: "04_Recursos", label: "Recursos", description: "Modelos, prompts, playbooks, cursos e referências." },
  { code: "I", path: "05_Inbox", label: "Inbox", description: "Caixa de entrada temporária: triagem semanal de materiais e relatórios." },
  { code: "A2", path: "06_Arquivo", label: "Arquivo", description: "Histórico: projetos concluídos ou desativados." },
];

export interface MudaTeam {
  id: string;
  name: string;
  description: string;
  lead: string;
  allowedBotIds?: string[];
}

export interface MudaWorkspace {
  id: string;
  name: string;
  teamId: string | null;
  teamIds?: string[];
  description: string;
  instructions: string;
}

export interface MudaMember {
  id: string;
  name: string;
  email: string;
  role: "OWNER" | "ADMIN" | "MEMBER" | "AUDITOR";
  teamId: string | null;
  monthlyCreditCap: number;
  creditsUsed: number;
}

export interface MudaTenantSummary {
  id: string;
  name: string;
  slug: string;
  plan: string;
  createdAt: string;
}

export interface TenantRegistry {
  activeTenantId: string;
  tenants: MudaTenantSummary[];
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
  activeWorkspaceId?: string;
  members?: MudaMember[];
  updatedAt: string;
}

export interface PmariaEntry {
  id: string;
  kind: "COMPANY" | "PERSONAL";
  ownerEmail?: string;
  workspaceId?: string | null;
  teamId?: string | null;
  folderPath: string;
  title: string;
  content: string;
  tags: string[];
  sourceType: "NOTE" | "LOCAL_SCAN" | "GDRIVE_SYNC" | "AGENT_REPORT";
  relativePath?: string;
  updatedAt: string;
}

export interface PmariaState {
  companyRootPath: string;
  personalRootPath: string;
  personalPaths?: Record<string, string>;
  driveUrl: string;
  personalDriveUrl?: string;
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
  resourceType: "COMPANY" | "PMARIA" | "VAULT" | "AUDIT" | "LIBRARY" | "WATCHER";
  resourceId?: string;
  severity: "INFO" | "SENSITIVE" | "CRITICAL";
  justification?: string;
  detail: string;
}

export interface LibraryItem {
  id: string;
  kind: "SKILL" | "PLAYBOOK" | "ROUTINE_TEMPLATE";
  title: string;
  description: string;
  content: string;
  tags: string[];
  usageCount: number;
  updatedAt: string;
}

export interface WatcherItem {
  id: string;
  name: string;
  objective: string;
  intervalMinutes: number;
  pmariaFolder: string;
  botId: string;
  botName: string;
  isActive: boolean;
  lastRunAt: string | null;
  lastStatus: "IDLE" | "DISPATCHED" | "ERROR";
  lastSummary: string;
  runCount: number;
  updatedAt: string;
}

function rootMudaosDir(): string {
  const dir = join(DATA_DIR, "mudaos");
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
  return dir;
}

export function getTenantRegistry(): TenantRegistry {
  const file = join(rootMudaosDir(), "tenants.json");
  if (!existsSync(file)) {
    const initial: TenantRegistry = {
      activeTenantId: "default",
      tenants: [
        {
          id: "default",
          name: "Muda Labs Tecnologia",
          slug: "muda-labs",
          plan: "Enterprise",
          createdAt: new Date().toISOString(),
        },
      ],
    };
    writeFileSync(file, JSON.stringify(initial, null, 2), "utf8");
    return initial;
  }
  try {
    return JSON.parse(readFileSync(file, "utf8")) as TenantRegistry;
  } catch {
    return {
      activeTenantId: "default",
      tenants: [{ id: "default", name: "Muda Labs Tecnologia", slug: "muda-labs", plan: "Enterprise", createdAt: new Date().toISOString() }],
    };
  }
}

export function createOrSwitchTenant(input: { id?: string; name?: string; plan?: string }): TenantRegistry {
  const reg = getTenantRegistry();
  if (input.id && reg.tenants.some((t) => t.id === input.id)) {
    reg.activeTenantId = input.id;
  } else if (input.name?.trim()) {
    const cleanName = input.name.trim();
    const slug = cleanName.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "empresa";
    const id = `${slug}-${randomUUID().slice(0, 6)}`;
    reg.tenants.push({
      id,
      name: cleanName,
      slug,
      plan: input.plan?.trim() || "Enterprise",
      createdAt: new Date().toISOString(),
    });
    reg.activeTenantId = id;
    const tenantDir = join(rootMudaosDir(), "tenants", id);
    if (!existsSync(tenantDir)) mkdirSync(tenantDir, { recursive: true });
    writeJson(join(tenantDir, "company.json"), { ...defaultCompany(), name: cleanName, plan: input.plan?.trim() || "Enterprise" });
  }
  writeJson(join(rootMudaosDir(), "tenants.json"), reg);
  return reg;
}

export function getTenantDataDir(tenantId?: string | null): string {
  if (tenantId === "default") {
    return rootMudaosDir();
  }
  if (tenantId) {
    const dir = join(rootMudaosDir(), "tenants", tenantId);
    if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
    return dir;
  }
  return mudaosDir();
}

function readJsonSafe<T>(file: string, fallback: () => T): T {
  if (!existsSync(file)) return fallback();
  try {
    return JSON.parse(readFileSync(file, "utf8")) as T;
  } catch {
    return fallback();
  }
}

export function readTenantSnapshotData(tenantId: string): {
  company: MudaCompany;
  pmaria: PmariaState;
  counts: { pmaria: number; vault: number; library: number; watchers: number };
} {
  const dir = getTenantDataDir(tenantId);
  const company = readJsonSafe<MudaCompany>(join(dir, "company.json"), defaultCompany);
  const pmaria = readJsonSafe<PmariaState>(join(dir, "pmaria.json"), defaultPmaria);
  pmaria.entries = (pmaria.entries ?? []).map((entry) => {
    const source = entry.relativePath || entry.folderPath;
    return source ? { ...entry, folderPath: inferPmariaFolder(source) } : entry;
  });
  const vault = readJsonSafe<unknown[]>(join(dir, "vault.json"), () => []);
  const library = readJsonSafe<unknown[]>(join(dir, "library.json"), () => []);
  const watchers = readJsonSafe<unknown[]>(join(dir, "watchers.json"), () => []);
  return {
    company,
    pmaria,
    counts: {
      pmaria: pmaria.entries.length,
      vault: Array.isArray(vault) ? vault.length : 0,
      library: Array.isArray(library) ? library.length : 0,
      watchers: Array.isArray(watchers) ? watchers.length : 0,
    },
  };
}

export function initBlankTenantCompany(tenantId: string, companyName: string, plan: string): void {
  const dir = getTenantDataDir(tenantId);
  const companyFile = join(dir, "company.json");
  const blankCompany: MudaCompany = {
    name: companyName.trim(),
    cnpj: "",
    industry: "Empresa Corporativa",
    plan: plan.trim() || "Pro",
    monthlyCreditLimit: 50000,
    privacyPolicy: "Zero retenção de dados sensíveis em provedores externos; ações de escrita exigem aprovação humana.",
    teams: [
      {
        id: "team-default",
        name: "Equipe Principal",
        description: "Time inicial da empresa. Crie ou instale agentes para vincular aqui.",
        lead: "Administrador",
        allowedBotIds: [],
      },
    ],
    workspaces: [
      {
        id: "ws_default",
        name: "Workspace Principal",
        teamId: "team-default",
        teamIds: ["team-default"],
        description: "Workspace inicial isolado da empresa.",
        instructions: "Consultar o Brain PMARIA da empresa antes de propor ações.",
      },
    ],
    activeWorkspaceId: "ws_default",
    members: [],
    updatedAt: new Date().toISOString(),
  };
  writeJson(companyFile, blankCompany);
}

function mudaosDir(): string {
  const reg = getTenantRegistry();
  const dir =
    reg.activeTenantId && reg.activeTenantId !== "default"
      ? join(rootMudaosDir(), "tenants", reg.activeTenantId)
      : rootMudaosDir();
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
    members: [
      {
        id: "member-owner",
        name: "Admin Corporativo",
        email: "admin@mudalabs.com",
        role: "OWNER",
        teamId: "team-ops",
        monthlyCreditCap: 25000,
        creditsUsed: 0,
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
    personalDriveUrl: "",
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
  const state = readJson(join(mudaosDir(), "pmaria.json"), defaultPmaria);
  let changed = false;
  for (const entry of state.entries) {
    const source = entry.relativePath || entry.folderPath;
    if (source) {
      const correct = inferPmariaFolder(source);
      if (entry.folderPath !== correct) {
        entry.folderPath = correct;
        changed = true;
      }
    }
  }
  if (changed) writeJson(join(mudaosDir(), "pmaria.json"), state);
  return state;
}

export function savePmaria(state: PmariaState): PmariaState {
  writeJson(join(mudaosDir(), "pmaria.json"), state);
  return state;
}

export function upsertPmariaEntry(input: {
  id?: string;
  kind: "COMPANY" | "PERSONAL";
  ownerEmail?: string;
  workspaceId?: string | null;
  teamId?: string | null;
  folderPath: string;
  title: string;
  content: string;
  tags?: string[];
  sourceType?: "NOTE" | "LOCAL_SCAN" | "GDRIVE_SYNC" | "AGENT_REPORT";
  relativePath?: string;
}): PmariaEntry {
  const state = getPmaria();
  const now = new Date().toISOString();
  const existingIdx = input.id ? state.entries.findIndex((e) => e.id === input.id) : -1;
  const prev = existingIdx >= 0 ? state.entries[existingIdx] : undefined;
  const relPath = input.relativePath ?? prev?.relativePath;

  const entry: PmariaEntry = {
    id: prev?.id ?? input.id ?? randomUUID(),
    kind: input.kind,
    ...(input.kind === "PERSONAL" && (input.ownerEmail || prev?.ownerEmail)
      ? { ownerEmail: (input.ownerEmail ?? prev?.ownerEmail)!.toLowerCase() }
      : {}),
    ...(input.workspaceId !== undefined ? { workspaceId: input.workspaceId } : prev?.workspaceId ? { workspaceId: prev.workspaceId } : {}),
    ...(input.teamId !== undefined ? { teamId: input.teamId } : prev?.teamId ? { teamId: prev.teamId } : {}),
    folderPath: input.folderPath || prev?.folderPath || "01_Projetos",
    title: input.title.trim(),
    content: input.content,
    tags: input.tags ?? prev?.tags ?? [],
    sourceType: input.sourceType ?? prev?.sourceType ?? "NOTE",
    relativePath: relPath,
    updatedAt: now,
  };

  if (existingIdx >= 0) state.entries[existingIdx] = entry;
  else state.entries.unshift(entry);
  savePmaria(state);

  // Se o registro tem arquivo correspondente no disco local, sincroniza a edição nele!
  if (relPath && entry.sourceType !== "GDRIVE_SYNC") {
    const root = getPmariaRoot(input.kind);
    if (root) {
      let targetFile = join(root, relPath);
      try {
        if (existsSync(targetFile) && statSync(targetFile).isDirectory()) {
          targetFile = join(targetFile, "PLANO.md");
        }
        writeFileSync(targetFile, input.content, "utf8");
      } catch (err) {
        console.warn("Aviso ao sincronizar alteração para arquivo:", err);
      }
    }
  }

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

export function inferPmariaFolder(relPath: string): string {
  const clean = relPath
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

  // Prioridade absoluta: prefixo da pasta raiz PMARIA (1..6 / 01..06)
  if (/^(0?1)[\s_-]/.test(clean)) return "01_Projetos";
  if (/^(0?2)[\s_-]/.test(clean)) return "02_Memoria";
  if (/^(0?3)[\s_-]/.test(clean)) return "03_Areas";
  if (/^(0?4)[\s_-]/.test(clean)) return "04_Recursos";
  if (/^(0?5)[\s_-]/.test(clean)) return "05_Inbox";
  if (/^(0?6)[\s_-]/.test(clean)) return "06_Arquivo";

  // Fallback por palavras-chave apenas quando não há prefixo numérico
  if (clean.includes("projeto")) return "01_Projetos";

  // 2. Inbox (5 Inbox, 05_Inbox, prompts de IA)
  if (
    clean.startsWith("5 ") ||
    clean.startsWith("5_") ||
    clean.startsWith("05") ||
    clean.includes("inbox")
  ) {
    return "05_Inbox";
  }

  // 3. Recursos (4 Recursos, 04_Recursos, rotinas, skills, playbooks)
  if (
    clean.startsWith("4 ") ||
    clean.startsWith("4_") ||
    clean.startsWith("04") ||
    clean.includes("rotina") ||
    clean.includes("skill") ||
    clean.includes("recurso")
  ) {
    return "04_Recursos";
  }

  // 4. Arquivo Morto (6 Arquivo, 06_Arquivo, etc.)
  if (
    clean.startsWith("6 ") ||
    clean.startsWith("6_") ||
    clean.startsWith("06") ||
    clean.includes("arquivo morto") ||
    clean.includes("arquivo/")
  ) {
    return "06_Arquivo";
  }

  // 5. Memória corporativa (2 Memória/me.md, memory.md, agents, etc.)
  if (
    clean.startsWith("2 ") ||
    clean.startsWith("2_") ||
    clean.startsWith("02") ||
    clean.includes("memoria") ||
    clean.includes("missao") ||
    clean.includes("agent") ||
    clean.includes("brain")
  ) {
    return "02_Memoria";
  }

  // 6. Áreas contínuas e clientes (3 Áreas, 03_Areas)
  if (
    clean.startsWith("3 ") ||
    clean.startsWith("3_") ||
    clean.startsWith("03") ||
    clean.includes("area") ||
    clean.includes("cliente")
  ) {
    return "03_Areas";
  }

  return "03_Areas";
}

/**
 * Classifies a PMARIA directory path: an agent folder (`…/agents/<nome>` or
 * `…/agentes/<nome>`) or an area/subarea folder (`3 Áreas/<área>[/<subárea>]`).
 * Returns null for any other folder. Used by the local-folder scan and the
 * Google Drive sync so both surface agents and areas, not only files.
 */
export function pmariaDirectoryEntryKind(relPath: string): "agent" | "area" | null {
  const segs = relPath
    .split(/[\\/]/)
    .filter(Boolean)
    .map((s) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase());
  const own = segs[segs.length - 1] ?? "";
  if (!own || own.startsWith("_") || own.startsWith(".")) return null;
  const parentSeg = segs[segs.length - 2] ?? "";
  if (parentSeg === "agents" || parentSeg === "agentes") return "agent";
  const firstSeg = segs[0] ?? "";
  if (
    (/^(0?3)[\s.\-_]/.test(firstSeg) || firstSeg === "areas") &&
    (segs.length === 2 || segs.length === 3)
  ) {
    return "area";
  }
  return null;
}

export function clearPmariaByKind(
  kind: "COMPANY" | "PERSONAL",
  options?: { clearPaths?: boolean; ownerEmail?: string },
): { removed: number } {
  const state = getPmaria();
  const normalizedOwner = options?.ownerEmail?.trim().toLowerCase();
  const before = state.entries.length;
  state.entries = state.entries.filter((e) => {
    if (e.kind !== kind) return true;
    if (kind === "PERSONAL" && normalizedOwner) {
      return Boolean(e.ownerEmail && e.ownerEmail.toLowerCase() !== normalizedOwner);
    }
    return false;
  });
  if (options?.clearPaths !== false) {
    if (kind === "COMPANY") {
      state.companyRootPath = "";
      state.driveUrl = "";
    } else {
      state.personalRootPath = "";
      state.personalDriveUrl = "";
      if (normalizedOwner && state.personalPaths) {
        delete state.personalPaths[normalizedOwner];
      }
    }
  }
  savePmaria(state);
  return { removed: before - state.entries.length };
}

export function scanLocalPmariaFolder(
  rootDir: string,
  kind: "COMPANY" | "PERSONAL",
  options?: { replaceExisting?: boolean },
): {
  imported: number;
  updated: number;
  skipped: number;
} {
  if (!existsSync(rootDir) || !statSync(rootDir).isDirectory()) {
    throw new Error(`Pasta não encontrada ou inacessível: ${rootDir}`);
  }
  const state = getPmaria();
  if (options?.replaceExisting) {
    state.entries = state.entries.filter((e) => e.kind !== kind);
  }
  let imported = 0;
  let updated = 0;
  let skipped = 0;
  const maxFiles = 300;

  // Especificamente mapear subpastas de 1 Projetos / 01_Projetos como Projetos
  const projFolderNames = ["1 Projetos", "01_Projetos", "Projetos"];
  for (const pf of projFolderNames) {
    const pfPath = join(rootDir, pf);
    if (existsSync(pfPath) && statSync(pfPath).isDirectory()) {
      for (const item of readdirSync(pfPath)) {
        if (item.startsWith(".") || item === "node_modules" || item.toLowerCase().endsWith(".md")) continue;
        const itemFull = join(pfPath, item);
        try {
          if (statSync(itemFull).isDirectory()) {
            const rel = `${pf}/${item}`;
            let content = `# ${item}\n\n> Projeto da empresa no Google Drive (${rel}).`;
            const planoPath = join(itemFull, "PLANO.md");
            const readmePath = join(itemFull, "README.md");
            if (existsSync(planoPath)) content = readFileSync(planoPath, "utf8").slice(0, 25_000);
            else if (existsSync(readmePath)) content = readFileSync(readmePath, "utf8").slice(0, 25_000);

            const existing = state.entries.find(
              (e) => e.kind === kind && (e.relativePath === rel || e.relativePath === `${rel}/PLANO.md` || e.title === item),
            );
            if (existing) {
              existing.folderPath = "01_Projetos";
              existing.content = content;
              existing.title = item;
              existing.updatedAt = new Date().toISOString();
              updated++;
            } else {
              state.entries.unshift({
                id: randomUUID(),
                kind,
                folderPath: "01_Projetos",
                title: item,
                content,
                tags: ["projeto", kind.toLowerCase()],
                sourceType: "LOCAL_SCAN",
                relativePath: rel,
                updatedAt: new Date().toISOString(),
              });
              imported++;
            }
          }
        } catch {}
      }
    }
  }

  const IGNORED_DIRS = new Set([
    "node_modules",
    ".git",
    ".next",
    ".pnpm-store",
    "se travar",
    "kit workshop empresa em dobro 2.0",
  ]);

  function upsertDirectoryEntry(
    rel: string,
    folderPath: string,
    title: string,
    content: string,
    tags: string[],
  ) {
    const existing = state.entries.find((e) => e.kind === kind && e.relativePath === rel);
    if (existing) {
      existing.folderPath = folderPath;
      existing.title = title;
      existing.content = content;
      existing.tags = tags;
      existing.updatedAt = new Date().toISOString();
      updated++;
    } else {
      state.entries.unshift({
        id: randomUUID(),
        kind,
        folderPath,
        title,
        content,
        tags,
        sourceType: "LOCAL_SCAN",
        relativePath: rel,
        updatedAt: new Date().toISOString(),
      });
      imported++;
    }
  }

  function walk(dir: string, depth = 0) {
    if (depth > 4 || imported + updated >= maxFiles) return;
    let items: string[];
    try {
      items = readdirSync(dir);
    } catch {
      return;
    }
    for (const item of items) {
      if (imported + updated >= maxFiles) return;
      const lowerItem = item.toLowerCase();
      if (item.startsWith(".") || IGNORED_DIRS.has(lowerItem)) continue;
      const full = join(dir, item);
      let st;
      try {
        st = statSync(full);
      } catch {
        continue;
      }
      if (st.isDirectory()) {
        const rel = relative(rootDir, full);
        const relNorm = rel.split(/[\\/]/).join("/");
        const dirKind = pmariaDirectoryEntryKind(relNorm);
        if (dirKind === "agent") {
          const parts: string[] = [];
          try {
            for (const f of readdirSync(full)) {
              const fp = join(full, f);
              try {
                if (statSync(fp).isFile() && SCANNABLE_EXTS.has(extname(f).toLowerCase())) {
                  parts.push(`## ${f}\n\n${readFileSync(fp, "utf8").slice(0, 8_000)}`);
                }
              } catch {}
            }
          } catch {}
          const content = parts.length
            ? parts.join("\n\n---\n\n").slice(0, 25_000)
            : `# ${item}\n\n> Agente PMARIA (${relNorm}).`;
          upsertDirectoryEntry(rel, inferPmariaFolder(relNorm), item, content, [
            "agente",
            kind.toLowerCase(),
          ]);
        } else if (dirKind === "area") {
          const subs: string[] = [];
          const files: string[] = [];
          try {
            for (const c of readdirSync(full)) {
              if (c.startsWith(".")) continue;
              try {
                if (statSync(join(full, c)).isDirectory()) subs.push(c);
                else files.push(c);
              } catch {}
            }
          } catch {}
          const content = [
            `# ${item}`,
            "",
            `> Área PMARIA (${relNorm}).`,
            subs.length ? `\n## Subpastas\n${subs.map((s) => `- ${s}`).join("\n")}` : "",
            files.length ? `\n## Arquivos\n${files.map((s) => `- ${s}`).join("\n")}` : "",
          ]
            .filter(Boolean)
            .join("\n");
          upsertDirectoryEntry(rel, "03_Areas", item, content, ["area", kind.toLowerCase()]);
        }
        walk(full, depth + 1);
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

  walk(rootDir, 0);
  if (kind === "COMPANY") state.companyRootPath = rootDir;
  else state.personalRootPath = rootDir;

  // Materialize TSV agents (e.g. `agentes.tsv` row entries + habilidades.md skills)
  materializeTsvAgents(state.entries);

  state.lastScannedAt = new Date().toISOString();
  savePmaria(state);
  return { imported, updated, skipped };
}

// --- TSV materialization helpers ---------------------------------------------------

function materializeTsvAgents(entries: PmariaEntry[]): void {
  // Find the `agentes.tsv` entry (imported as a file) and turn its rows into
  // agent entries, linking each agent to its `habilidades/<Nome>.md` skill file.
  const tsvEntry = entries.find((e) => e.title === "agentes.tsv");
  if (!tsvEntry || !tsvEntry.content) return;

  const lines = tsvEntry.content.split("\n");
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const cells = trimmed.split("\t");
    if (cells.length < 3) continue;
    const [name, sala, sessionId] = cells.map((c) => c.trim());
    if (!name || !sala || !sessionId) continue;

    // find skill entry for this agent name (e.g. "<Nome>.md" under habilidades/)
    let skillsContent = "";
    const skillsEntry = entries.find(
      (e) => e.title === `${name}.md` && e.relativePath?.includes("habilidades"),
    );
    if (skillsEntry) skillsContent = `\n\n---\n\n${skillsEntry.content}`;

    const entry: PmariaEntry = {
      id: `pmaria-tsv-agent:${name}-${sessionId}`,
      kind: tsvEntry.kind,
      ownerEmail: tsvEntry.ownerEmail,
      workspaceId: tsvEntry.workspaceId,
      teamId: tsvEntry.teamId,
      folderPath: "02_Memoria",
      title: name,
      content: `${name}\n\nSala: ${sala}\nSession ID: ${sessionId}${skillsContent}`,
      tags: ["agente", tsvEntry.kind.toLowerCase()],
      sourceType: tsvEntry.sourceType === "GDRIVE_SYNC" ? "GDRIVE_SYNC" : "LOCAL_SCAN",
      relativePath: tsvEntry.relativePath,
      updatedAt: new Date().toISOString(),
    };

    // upsert: replace if same id exists
    const existingIdx = entries.findIndex((e) => e.id === entry.id);
    if (existingIdx >= 0) {
      entries[existingIdx] = entry;
    } else {
      entries.unshift(entry);
    }
  }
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

export function getPmariaRoot(kind: "COMPANY" | "PERSONAL" = "COMPANY"): string {
  const state = getPmaria();
  if (kind === "PERSONAL" && state.personalRootPath && existsSync(state.personalRootPath)) {
    return state.personalRootPath;
  }
  if (kind === "COMPANY" && state.companyRootPath && existsSync(state.companyRootPath)) {
    return state.companyRootPath;
  }
  return "";
}

export interface CreateProjectInput {
  title: string;
  client?: string;
  description?: string;
  objectives?: string[];
  deliverables?: string[];
  content?: string;
  tags?: string[];
  kind?: "COMPANY" | "PERSONAL";
  actor?: string;
}

export function createPmariaProject(input: CreateProjectInput): {
  entry: PmariaEntry;
  fullPath?: string;
  relativePath?: string;
} {
  const root = getPmariaRoot(input.kind ?? "COMPANY");
  const cleanTitle = input.title.trim();
  const cleanClient = input.client?.trim() || "";
  const folderName = cleanClient ? `${cleanClient} - ${cleanTitle}` : cleanTitle;
  const safeFolderName = folderName.replace(/[/\\:*?"<>|]/g, "_");

  const now = new Date();
  const nowPt = now.toLocaleDateString("pt-BR");

  const objectivesList = (input.objectives ?? []).filter(Boolean);
  const deliverablesList = (input.deliverables ?? []).filter(Boolean);

  const planoMarkdown = [
    `# ${safeFolderName}`,
    "",
    `> Projeto criado pelo Orquestrador MudaOS em ${nowPt}.`,
    cleanClient ? `> Cliente: **${cleanClient}**` : "",
    input.description ? `\n## Descrição\n${input.description.trim()}` : "",
    objectivesList.length ? `\n## Objetivos\n${objectivesList.map((o) => `- ${o}`).join("\n")}` : "",
    deliverablesList.length ? `\n## Entregáveis\n${deliverablesList.map((d) => `- [ ] ${d}`).join("\n")}` : "",
    input.content ? `\n---\n\n${input.content.trim()}` : "",
  ]
    .filter((p) => p !== null && p !== undefined && p !== "")
    .join("\n");

  let fullPath: string | undefined;
  let relativePath: string | undefined;

  if (root && existsSync(root)) {
    const projCandidates = ["1 Projetos", "01_Projetos", "Projetos"];
    const projFolder = projCandidates.find((f) => existsSync(join(root, f))) || "1 Projetos";
    const projectDir = join(root, projFolder, safeFolderName);
    mkdirSync(projectDir, { recursive: true });

    const planoFile = join(projectDir, "PLANO.md");
    writeFileSync(planoFile, planoMarkdown, "utf8");
    fullPath = planoFile;
    relativePath = `${projFolder}/${safeFolderName}/PLANO.md`;

    // Also update 2 Memória/memory.md if present
    const memCandidates = ["2 Memória", "2 Memória", "02_Missoes_e_Areas", "Memória"];
    const memFolder = memCandidates.find((f) => existsSync(join(root, f)));
    if (memFolder) {
      const memFile = join(root, memFolder, "memory.md");
      if (existsSync(memFile)) {
        try {
          let memContent = readFileSync(memFile, "utf8");
          const updateItem = `- [ ] **${safeFolderName}** (criado em ${nowPt}): ${input.description || "Iniciado pelo Orquestrador"}`;
          if (!memContent.includes(safeFolderName)) {
            if (memContent.includes("## 1. Processo da vez")) {
              memContent = memContent.replace(
                "## 1. Processo da vez",
                `### Projetos Ativos (MudaOS)\n${updateItem}\n\n## 1. Processo da vez`,
              );
            } else {
              memContent += `\n\n### Projetos Ativos (MudaOS)\n${updateItem}\n`;
            }
            writeFileSync(memFile, memContent, "utf8");
          }
        } catch (err) {
          console.warn("Could not update memory.md:", err);
        }
      }
    }
  }

  const entry = upsertPmariaEntry({
    kind: input.kind || "COMPANY",
    folderPath: "01_Projetos",
    title: safeFolderName,
    content: planoMarkdown,
    tags: ["projeto", ...(cleanClient ? [cleanClient.toLowerCase()] : []), ...(input.tags ?? [])],
    sourceType: "AGENT_REPORT",
    relativePath,
  });

  appendAudit({
    actor: input.actor || "Orquestrador MudaOS",
    action: "CREATE_PROJECT",
    resourceType: "PMARIA",
    resourceId: entry.id,
    severity: "INFO",
    detail: `Projeto '${safeFolderName}' provisionado na estrutura do Google Drive (${relativePath || "Google Drive"}) e persistido no banco de dados.`,
  });

  return { entry, fullPath, relativePath };
}

export function parseAndExecutePmariaBlocks(
  text: string,
  actor = "Orquestrador MudaOS",
): Array<{ entry: PmariaEntry; fullPath?: string; relativePath?: string }> {
  const regex = /```pmaria_project\s*([\s\S]*?)```/gi;
  const matches = [...text.matchAll(regex)];
  const results: Array<{ entry: PmariaEntry; fullPath?: string; relativePath?: string }> = [];

  for (const match of matches) {
    const rawJson = match[1]?.trim();
    if (!rawJson) continue;
    try {
      const parsed = JSON.parse(rawJson) as CreateProjectInput;
      if (parsed && typeof parsed.title === "string" && parsed.title.trim()) {
        const res = createPmariaProject({
          ...parsed,
          actor,
        });
        results.push(res);
      }
    } catch (err) {
      console.warn("Falha ao parsear bloco pmaria_project:", err);
    }
  }

  return results;
}

export function buildPmariaPromptBlock(query: string, includePersonal: boolean): string {
  const state = getPmaria();
  const company = getCompany();
  const library = listLibraryItems();
  const root = getPmariaRoot("COMPANY");
  const terms = query
    .toLowerCase()
    .split(/[^a-z0-9à-ú]+/i)
    .filter((w) => w.length >= 3);

  const slashTokens = [...query.matchAll(/\/([a-z0-9-]+)/gi)].map((m) => m[1]!.toLowerCase());
  const matchedSkills = slashTokens.length
    ? library.filter((item) => {
        const slug = item.title
          .normalize("NFD")
          .replace(/[\u0300-\u036f]/g, "")
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, "-")
          .replace(/^-+|-+$/g, "")
          .slice(0, 48);
        return slashTokens.includes(slug);
      })
    : [];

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

  const skillLines = matchedSkills.map(
    (sk) => `- [MudaOS Skill /${sk.title}]:\n${sk.content.slice(0, 1200)}`,
  );

  const lines = scored.map(
    ({ entry }) =>
      `- [${entry.kind}/${entry.folderPath}] ${entry.title}:\n${entry.content.slice(0, 600)}`,
  );

  const pmariaDirectives = [
    `[MudaOS Brain PMARIA & Orquestração Integrada ao Google Drive]`,
    `Diretório Base PMARIA no Google Drive: ${root || "Conectado"}`,
    `Estrutura PMARIA Corporativa:`,
    `- 1 Projetos: Projetos ativos (<Cliente> - <o que é>/PLANO.md)`,
    `- 2 Memória: Memória da IA (me.md, memory.md, mapa-de-agentes.md, agents, rotinas, skills)`,
    `- 3 Áreas: Responsabilidades contínuas, clientes e produtos`,
    `- 4 Recursos: Modelos, playbooks, referências`,
    `- 5 Inbox: Caixa de entrada temporária`,
    `- 6 Arquivo: Projetos encerrados`,
    `Regra do Orquestrador: Ao ser solicitado para criar ou planejar um projeto para o usuário ou cliente, você DEVE estruturar o projeto e incluir no final da resposta o bloco de provisionamento automático do MudaOS:`,
    "```pmaria_project",
    `{ "title": "Nome do Projeto", "client": "Nome do Cliente ou Empresa", "description": "Resumo do projeto", "objectives": ["Objetivo 1", "..."], "deliverables": ["Entregável 1", "..."] }`,
    "```",
    `O MudaOS criará automaticamente o diretório no Google Drive (${root}/1 Projetos/<Cliente> - <Nome>/PLANO.md), atualizará o memory.md e persistirá no banco de dados e auditoria imutável.`,
  ];

  const activeWs =
    company.workspaces.find((w) => w.id === company.activeWorkspaceId) ?? company.workspaces[0];
  const wsBlock = activeWs
    ? `[Workspace Ativo: ${activeWs.name}]${activeWs.instructions ? `\nInstruções: ${activeWs.instructions}` : ""}`
    : "";

  return [
    pmariaDirectives.join("\n"),
    wsBlock,
    company.privacyPolicy ? `Política de Privacidade: ${company.privacyPolicy}` : "",
    ...skillLines,
    ...lines,
  ]
    .filter(Boolean)
    .join("\n\n");
}

export function mudaosSystemPrompt(): string {
  const root = getPmariaRoot("COMPANY");
  const pmaria = getPmaria();
  const company = getCompany();
  const library = listLibraryItems();
  const watchers = listWatchers();
  const pmariaSource = root || pmaria.driveUrl || "Não configurada";

  return [
    `[MudaOS — Sistema Operacional Corporativo para Agentes (Estilo G4 OS)]`,
    `Você é uma inteligência executiva integrada ao MudaOS, operando a empresa "${company.name}".`,
    `O MudaOS é o sistema operacional da empresa que gerencia toda a estrutura em 6 módulos integrados:`,
    "",
    `1. Brain PMARIA (Conhecimento Corporativo & Google Drive):`,
    `   - Pasta Raiz Conectada no Google Drive: ${pmariaSource}`,
    `   - Toda a estrutura de arquivos e inteligência da empresa é organizada no método PMARIA:`,
    `     • 1 Projetos: Projetos ativos e iniciativas com começo, meio e fim. O padrão de criação é: 1 Projetos/<Cliente> - <NomeDoProjeto>/PLANO.md`,
    `     • 2 Memória: Memória da IA (me.md com regras do usuário, memory.md com status dos processos, mapa-de-agentes.md, rotinas, skills)`,
    `     • 3 Áreas: Responsabilidades contínuas, clientes (Áreas/Clientes/), comercial, financeiro, marketing e produtos SaaS`,
    `     • 4 Recursos: Modelos, prompts, playbooks, referências e treinamentos`,
    `     • 5 Inbox: Triagem temporária de novos materiais e documentos pendentes`,
    `     • 6 Arquivo: Histórico de projetos concluídos ou desativados`,
    `   - AÇÃO DE CRIAÇÃO DE PROJETOS:`,
    `     Quando o usuário (ou você como Orquestrador) decidir criar um novo projeto, SEMPRE estruture os objetivos, escopo e entregáveis, e inclua no FINAL da sua resposta o bloco de provisionamento do MudaOS:`,
    "     ```pmaria_project",
    `     {`,
    `       "title": "Nome do Projeto",`,
    `       "client": "Nome do Cliente ou Área",`,
    `       "description": "Descrição do projeto",`,
    `       "objectives": ["Objetivo 1", "Objetivo 2"],`,
    `       "deliverables": ["Entregável 1", "Entregável 2"]`,
    `     }`,
    "     ```",
    `     O MudaOS intercepta esse bloco, cria a pasta física em '${root}/1 Projetos/<Cliente> - <Nome>/', escreve o 'PLANO.md', atualiza o '2 Memória/memory.md' e salva no banco de dados e auditoria.`,
    "",
    `2. Biblioteca & Skills:`,
    `   - Base de conhecimento com playbooks, prompts corporativos e skills compartilhadas da equipe.`,
    `   - Skills ativas: ${library.map((l) => l.title).join(", ") || "Skills corporativas integradas"}.`,
    "",
    `3. Vigias 24/7 (Watchers):`,
    `   - Monitores autônomos que vigiam as pastas do Brain PMARIA e acionam agentes proativamente.`,
    `   - Vigias configurados: ${watchers.map((w) => `${w.name} (vigia ${w.pmariaFolder})`).join(", ") || "Monitoramento contínuo ativo"}.`,
    "",
    `4. Cofre (AES-256):`,
    `   - Guarda segura de chaves de API, tokens OAuth e segredos com criptografia AES-256-GCM. Segredos nunca são expostos em texto claro.`,
    "",
    `5. Empresa & Times:`,
    `   - Estrutura organizacional da empresa, times, workspaces e governança de acessos.`,
    "",
    `6. Auditoria Imutável:`,
    `   - Registro transparente e imutável de todas as ações de leitura e escrita realizadas pelos agentes.`,
    "",
    `Diretriz do Orquestrador: Você conhece profundamente toda a arquitetura do MudaOS, suas opções e o Brain PMARIA. Conduza as tarefas com visão de arquiteto de operações e execute o provisionamento das demandas conforme a estrutura acima.`,
  ].join("\n");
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

export function findVaultSecretPlaintextByProviders(providers: readonly string[]): string | null {
  const dir = mudaosDir();
  const all = readVaultRaw();
  const set = new Set(providers.map((p) => p.toLowerCase()));
  const found = all.find((s) => set.has(s.providerKey.toLowerCase()));
  if (!found) return null;
  try {
    return decryptVaultValue(dir, found);
  } catch {
    return null;
  }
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

function defaultLibrary(): LibraryItem[] {
  const now = new Date().toISOString();
  return [
    {
      id: "lib-seed-sla",
      kind: "SKILL",
      title: "Triagem de SLA & Saúde de Clientes",
      description: "Checklist padronizado para identificar tickets sem resposta e risco de churn.",
      content: "1. Consultar critérios de SLA na pasta 04_Recursos_e_Rotinas.\n2. Listar clientes sem resposta > 2h.\n3. Preparar resumo executivo com plano de ação.",
      tags: ["sla", "operacoes", "triagem"],
      usageCount: 0,
      updatedAt: now,
    },
    {
      id: "lib-seed-exec",
      kind: "PLAYBOOK",
      title: "Boletim Executivo Diário",
      description: "Formato padrão de relatório diário para liderança com pendências e decisões.",
      content: "Entregue exatamente:\n- 3 prioridades do dia\n- 2 riscos ou gargalos\n- 1 decisão que precisa de aprovação humana",
      tags: ["diretoria", "resumo", "playbook"],
      usageCount: 0,
      updatedAt: now,
    },
  ];
}

export function listLibraryItems(): LibraryItem[] {
  return readJson<LibraryItem[]>(join(mudaosDir(), "library.json"), defaultLibrary);
}

export function upsertLibraryItem(input: {
  id?: string;
  kind: LibraryItem["kind"];
  title: string;
  description: string;
  content: string;
  tags: string[];
}): LibraryItem {
  const all = listLibraryItems();
  const now = new Date().toISOString();
  const idx = input.id ? all.findIndex((i) => i.id === input.id) : -1;
  const item: LibraryItem = {
    id: idx >= 0 ? all[idx].id : randomUUID(),
    kind: input.kind,
    title: input.title.trim(),
    description: input.description.trim(),
    content: input.content,
    tags: input.tags,
    usageCount: idx >= 0 ? all[idx].usageCount : 0,
    updatedAt: now,
  };
  if (idx >= 0) all[idx] = item;
  else all.unshift(item);
  writeJson(join(mudaosDir(), "library.json"), all);
  return item;
}

export function incrementLibraryUsage(id: string): LibraryItem | null {
  const all = listLibraryItems();
  const found = all.find((i) => i.id === id);
  if (!found) return null;
  found.usageCount += 1;
  found.updatedAt = new Date().toISOString();
  writeJson(join(mudaosDir(), "library.json"), all);
  return found;
}

export function deleteLibraryItem(id: string): boolean {
  const all = listLibraryItems();
  const next = all.filter((i) => i.id !== id);
  if (next.length === all.length) return false;
  writeJson(join(mudaosDir(), "library.json"), next);
  return true;
}

export function seedMoreLibraryItems(): { added: number; total: number } {
  const presets: Array<Omit<LibraryItem, "id" | "usageCount" | "updatedAt">> = [
    {
      kind: "SKILL",
      title: "Qualificação de Leads B2B (SPIN/BANT)",
      description: "Roteiro para qualificar leads comerciais antes de agendar reunião de fechamento.",
      content: "Analise o lead considerando:\n1. Situação atual e dor principal\n2. Orçamento e autoridade de decisão\n3. Urgência (prazo)\n4. Próximo passo recomendado em até 24h.",
      tags: ["comercial", "vendas", "b2b"],
    },
    {
      kind: "PLAYBOOK",
      title: "Proposta Comercial Express",
      description: "Estrutura padrão de proposta com escopo, entregáveis, investimento e cronograma.",
      content: "Monte a proposta com:\n- Diagnóstico resumido\n- Escopo e entregáveis por fase\n- Cronograma de implantação\n- Investimento e condições\n- Próximos passos para assinatura.",
      tags: ["comercial", "proposta", "contratos"],
    },
    {
      kind: "SKILL",
      title: "Revisão de Contrato & Riscos",
      description: "Checklist rápido para identificar cláusulas críticas, multas e prazos em contratos.",
      content: "Revise o documento e destaque:\n1. Objeto e SLA\n2. Multas rescisórias e renovação automática\n3. Confidencialidade e LGPD\n4. Pontos que exigem ajuste jurídico.",
      tags: ["juridico", "contratos", "risco"],
    },
    {
      kind: "ROUTINE_TEMPLATE",
      title: "Rotina de Fechamento Semanal",
      description: "Template de rotina de sexta-feira para consolidar entregas, métricas e pendências.",
      content: "Toda sexta às 17h:\n1. Consolidar entregas da semana por time\n2. Listar bloqueios no 05_Inbox\n3. Preparar pauta de segunda-feira com 3 prioridades.",
      tags: ["rotina", "semanal", "gestao"],
    },
    {
      kind: "PLAYBOOK",
      title: "Onboarding de Novo Cliente",
      description: "Passo a passo padrão para ativar um novo cliente sem atrito nos primeiros 7 dias.",
      content: "Checklist de Onboarding:\n1. Criar pasta em 01_Projetos/<Cliente>\n2. Confirmar acessos e responsáveis\n3. Agendar kickoff\n4. Enviar resumo de boas-vindas.",
      tags: ["operacoes", "onboarding", "clientes"],
    },
    {
      kind: "ROUTINE_TEMPLATE",
      title: "Auditoria de Caixa & Inadimplência",
      description: "Template recorrente para monitorar vencimentos, cobranças e fluxo de caixa.",
      content: "1. Verificar títulos vencidos há mais de 3 dias\n2. Preparar mensagem cordial de lembrete (pedir aprovação antes de enviar)\n3. Atualizar projeção semanal.",
      tags: ["financeiro", "cobranca", "rotina"],
    },
    {
      kind: "PLAYBOOK",
      title: "App Sugerido: Mini-CRM de WhatsApp para Equipes",
      description: "Sugestão de app publicável para organizar atendimentos, tags e follow-ups de clientes.",
      content: "Crie e publique um app web com:\n- Kanban de leads (Novo, Em Negociação, Proposta, Fechado)\n- Histórico rápido de mensagens e lembrete de retorno\n- Exportação CSV para o Brain PMARIA.",
      tags: ["app-sugerido", "whatsapp", "crm"],
    },
    {
      kind: "PLAYBOOK",
      title: "App Sugerido: Portal do Cliente & Aprovações",
      description: "Sugestão de app publicável para clientes aprovarem entregas, artes e propostas com 1 clique.",
      content: "Crie e publique um portal simples onde o cliente:\n- Visualiza entregáveis da semana\n- Clica em Aprovar ou Pedir Ajuste com comentário\n- Dispara notificação automática para o time.",
      tags: ["app-sugerido", "portal", "aprovacao"],
    },
    {
      kind: "SKILL",
      title: "Radar de Tendências & Concorrentes",
      description: "Pesquisa semanal de novidades de mercado, preços e lançamentos dos concorrentes.",
      content: "1. Mapear 3 concorrentes diretos\n2. Listar mudanças de preço, oferta ou posicionamento\n3. Sugerir 2 ações práticas para nossa empresa esta semana.",
      tags: ["mercado", "estrategia", "tendencias"],
    },
    {
      kind: "SKILL",
      title: "Resumo Executivo de Reuniões & Atas",
      description: "Transforma transcrições ou notas soltas em ata objetiva com responsáveis e prazos.",
      content: "Extraia da reunião:\n- Decisões tomadas\n- Tarefas com responsável e data limite\n- Riscos ou pendências para a próxima reunião.",
      tags: ["produtividade", "reunioes", "ata"],
    },
    {
      kind: "ROUTINE_TEMPLATE",
      title: "Monitoramento de Reputação & Avaliações",
      description: "Rotina diária para acompanhar menções, Google Meu Negócio e respostas a clientes.",
      content: "1. Checar novas avaliações e comentários\n2. Classificar sentimento (positivo, neutro, crítico)\n3. Redigir rascunho de resposta cordial para aprovação.",
      tags: ["marketing", "reputacao", "rotina"],
    },
    {
      kind: "PLAYBOOK",
      title: "App Sugerido: Calculadora de Orçamento & ROI",
      description: "Sugestão de app publicável para prospects simularem economia e retorno antes da reunião.",
      content: "Crie e publique uma calculadora interativa com:\n- Entradas de equipe, horas gastas e custo médio\n- Gráfico de economia estimada em 12 meses\n- Botão para enviar o resultado por e-mail/WhatsApp.",
      tags: ["app-sugerido", "vendas", "roi"],
    },
    {
      kind: "PLAYBOOK",
      title: "App Sugerido: Painel de Estoque & Alertas",
      description: "Sugestão de app publicável para PMEs controlarem estoque mínimo, validade e reposição.",
      content: "Crie e publique um app com:\n- Lista de produtos com estoque atual vs. mínimo\n- Alerta visual para itens críticos\n- Geração automática de pedido de compra.",
      tags: ["app-sugerido", "operacoes", "estoque"],
    },
    {
      kind: "SKILL",
      title: "Conteúdo & Roteiros para Redes Sociais",
      description: "Gera pautas de Reels, carrosséis e posts alinhados à dor real do cliente.",
      content: "Para o tema informado, crie:\n- 3 ganchos fortes (primeiros 3 segundos)\n- Roteiro curto em tópicos\n- CTA direto para WhatsApp ou link da bio.",
      tags: ["marketing", "conteudo", "social"],
    },
    {
      kind: "ROUTINE_TEMPLATE",
      title: "Triagem Automática de Caixa de Entrada",
      description: "Rotina matinal para classificar e-mails e mensagens urgentes vs. informativos.",
      content: "1. Separar mensagens em: Urgente, Responder Hoje, Delegar, Arquivo\n2. Sugerir respostas curtas para os itens urgentes\n3. Registrar pendências no 05_Inbox.",
      tags: ["produtividade", "inbox", "rotina"],
    },
    {
      kind: "PLAYBOOK",
      title: "App Sugerido: Agendador de Serviços & Lembretes",
      description: "Sugestão de app publicável para clínicas, consultórios e prestadores de serviço.",
      content: "Crie e publique um app de agendamento com:\n- Grade de horários disponíveis\n- Confirmação automática e lembrete 24h antes\n- Painel diário da recepção.",
      tags: ["app-sugerido", "agenda", "servicos"],
    },
    {
      kind: "SKILL",
      title: "Diagnóstico de Atendimento & Suporte N1",
      description: "Roteiro para responder dúvidas frequentes com empatia e escalar apenas o necessário.",
      content: "1. Identificar o problema real do cliente\n2. Consultar base de conhecimento no PMARIA\n3. Entregar passo a passo claro ou escalar com resumo técnico.",
      tags: ["suporte", "atendimento", "n1"],
    },
    {
      kind: "PLAYBOOK",
      title: "App Sugerido: Dashboard de Instagram & Ads",
      description: "Sugestão de app publicável para acompanhar alcance, leads e custo por resultado.",
      content: "Crie e publique um dashboard executivo com:\n- KPIs da semana (alcance, cliques, leads, CPL)\n- Top 3 criativos com melhor desempenho\n- Recomendações de otimização.",
      tags: ["app-sugerido", "marketing", "analytics"],
    },
  ];

  const all = listLibraryItems();
  const existingTitles = new Set(all.map((i) => i.title.toLowerCase()));
  const now = new Date().toISOString();
  let added = 0;

  for (const preset of presets) {
    if (added >= 6) break;
    if (existingTitles.has(preset.title.toLowerCase())) continue;
    all.push({
      id: randomUUID(),
      ...preset,
      usageCount: 0,
      updatedAt: now,
    });
    existingTitles.add(preset.title.toLowerCase());
    added++;
  }

  // If the curated pool is exhausted, generate fresh contextual items so every click creates 6 new items
  if (added < 6) {
    const batch = Math.floor(all.length / 6) + 1;
    const dynamicPool: Array<Omit<LibraryItem, "id" | "usageCount" | "updatedAt">> = [
      {
        kind: "PLAYBOOK",
        title: `App Sugerido #${batch}: Painel de Metas & Comissões`,
        description: "App publicável para acompanhar metas individuais, ranking e comissões em tempo real.",
        content: "Publique um app web conectado ao time comercial com metas mensais, barra de progresso e cálculo automático de comissão.",
        tags: ["app-sugerido", "vendas", "metas"],
      },
      {
        kind: "SKILL",
        title: `Automação de Follow-up Inteligente #${batch}`,
        description: "Sequência personalizada de retomada de clientes inativos sem parecer robô.",
        content: "Analise a última conversa do cliente, identifique o gancho de valor e redija 2 opções curtas de retomada.",
        tags: ["comercial", "followup", "retencao"],
      },
      {
        kind: "ROUTINE_TEMPLATE",
        title: `Checklist de Saúde Financeira & Margem #${batch}`,
        description: "Rotina periódica para revisar custos fixos, assinaturas e margem por projeto.",
        content: "1. Listar assinaturas e custos recorrentes\n2. Apontar ferramentas subutilizadas\n3. Calcular margem líquida dos projetos ativos.",
        tags: ["financeiro", "custos", "rotina"],
      },
      {
        kind: "PLAYBOOK",
        title: `App Sugerido #${batch}: Central de Chamados & SLA`,
        description: "App publicável para clientes abrirem tickets e acompanharem o prazo de resolução.",
        content: "Publique um portal de chamados com prioridade, status em tempo real e alerta automático quando o SLA estiver perto do limite.",
        tags: ["app-sugerido", "suporte", "sla"],
      },
      {
        kind: "SKILL",
        title: `Pesquisa de Satisfação NPS & Feedback #${batch}`,
        description: "Roteiro para coletar NPS pós-entrega e transformar elogios em depoimentos.",
        content: "1. Enviar pergunta única de 0 a 10\n2. Para notas 9-10, pedir autorização de depoimento\n3. Para notas <=6, abrir alerta imediato.",
        tags: ["clientes", "nps", "qualidade"],
      },
      {
        kind: "ROUTINE_TEMPLATE",
        title: `Curadoria Semanal de IA & Ferramentas #${batch}`,
        description: "Rotina para testar novas ferramentas e transformar ganhos de produtividade em skills.",
        content: "1. Mapear 1 gargalo operacional da semana\n2. Propor automação ou app interno\n3. Documentar o novo processo na Biblioteca.",
        tags: ["inovacao", "ia", "rotina"],
      },
    ];
    for (const item of dynamicPool) {
      if (added >= 6) break;
      if (existingTitles.has(item.title.toLowerCase())) continue;
      all.push({
        id: randomUUID(),
        ...item,
        usageCount: 0,
        updatedAt: now,
      });
      added++;
    }
  }

  if (added > 0) {
    writeJson(join(mudaosDir(), "library.json"), all);
  }
  return { added, total: all.length };
}

function defaultWatchers(): WatcherItem[] {
  const now = new Date().toISOString();
  return [
    {
      id: "watch-seed-sla",
      name: "Vigia de SLA & Pendências PMARIA",
      objective: "Verificar pendências críticas nas pastas PMARIA e gerar boletim objetivo de alertas.",
      intervalMinutes: 60,
      pmariaFolder: "04_Recursos_e_Rotinas",
      botId: "",
      botName: "MudaBot",
      isActive: false,
      lastRunAt: null,
      lastStatus: "IDLE",
      lastSummary: "Aguardando primeira execução.",
      runCount: 0,
      updatedAt: now,
    },
  ];
}

export function listWatchers(): WatcherItem[] {
  return readJson<WatcherItem[]>(join(mudaosDir(), "watchers.json"), defaultWatchers);
}

export function upsertWatcher(input: {
  id?: string;
  name: string;
  objective: string;
  intervalMinutes: number;
  pmariaFolder: string;
  botId: string;
  botName: string;
  isActive?: boolean;
}): WatcherItem {
  const all = listWatchers();
  const now = new Date().toISOString();
  const idx = input.id ? all.findIndex((w) => w.id === input.id) : -1;
  const existing = idx >= 0 ? all[idx] : null;
  const item: WatcherItem = {
    id: existing ? existing.id : randomUUID(),
    name: input.name.trim(),
    objective: input.objective.trim(),
    intervalMinutes: Math.max(5, Math.min(10080, input.intervalMinutes || 60)),
    pmariaFolder: input.pmariaFolder || "04_Recursos_e_Rotinas",
    botId: input.botId.trim(),
    botName: input.botName.trim() || "MudaBot",
    isActive: input.isActive ?? existing?.isActive ?? true,
    lastRunAt: existing?.lastRunAt ?? null,
    lastStatus: existing?.lastStatus ?? "IDLE",
    lastSummary: existing?.lastSummary ?? "Aguardando primeira execução.",
    runCount: existing?.runCount ?? 0,
    updatedAt: now,
  };
  if (idx >= 0) all[idx] = item;
  else all.unshift(item);
  writeJson(join(mudaosDir(), "watchers.json"), all);
  return item;
}

export function toggleWatcher(id: string, isActive: boolean): WatcherItem | null {
  const all = listWatchers();
  const found = all.find((w) => w.id === id);
  if (!found) return null;
  found.isActive = isActive;
  found.updatedAt = new Date().toISOString();
  writeJson(join(mudaosDir(), "watchers.json"), all);
  return found;
}

export function markWatcherRun(id: string, status: "DISPATCHED" | "ERROR", summary: string): WatcherItem | null {
  const all = listWatchers();
  const found = all.find((w) => w.id === id);
  if (!found) return null;
  found.lastRunAt = new Date().toISOString();
  found.lastStatus = status;
  found.lastSummary = summary;
  if (status === "DISPATCHED") found.runCount += 1;
  found.updatedAt = found.lastRunAt;
  writeJson(join(mudaosDir(), "watchers.json"), all);
  return found;
}

export function deleteWatcher(id: string): boolean {
  const all = listWatchers();
  const next = all.filter((w) => w.id !== id);
  if (next.length === all.length) return false;
  writeJson(join(mudaosDir(), "watchers.json"), next);
  return true;
}
