import { useCallback, useEffect, useRef, useState } from "react";
import {
  BookOpen,
  Bot,
  Building2,
  ChevronLeft,
  ChevronRight,
  Cloud,
  Database,
  Download,
  Eye,
  EyeOff,
  FolderOpen,
  Headset,
  Layers,
  LifeBuoy,
  Loader2,
  Lock,
  Monitor,
  Pause,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  Rocket,
  Save,
  Search,
  Send,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import {
  getAgentConnectionMode,
  serverFetch,
  setAgentConnectionMode,
  type AgentConnectionMode,
} from "@/lib/relay-server";
import {
  LogOut,
  MudaOSAuthScreen,
  MudaOSSaasSettingsPanel,
  Settings,
  getStoredAuthToken,
  setStoredAuthToken,
  type AuthUser,
  type TenantSubscriptionView,
} from "./MudaOSAuthAndSaas";
import { MudaOSLabsPanel } from "./MudaOSLabsPanel";
import { MudaOSSupportPanel } from "./MudaOSSupportPanel";
import { MudaOSOmnichannelPanel } from "./MudaOSOmnichannelPanel";
import { MudaOSGrowthHubPanel } from "./MudaOSGrowthHubPanel";
import { MudaOSLocalNodesPanel } from "./MudaOSLocalNodesPanel";
import { useStore } from "@/state/store";

interface PmariaFolderDef {
  code: string;
  path: string;
  label: string;
  description: string;
}

interface PmariaEntry {
  id: string;
  kind: "COMPANY" | "PERSONAL";
  workspaceId?: string | null;
  teamId?: string | null;
  folderPath: string;
  title: string;
  content: string;
  tags: string[];
  sourceType: string;
  relativePath?: string;
  updatedAt: string;
}

interface MudaCompany {
  name: string;
  cnpj: string;
  industry: string;
  plan: string;
  monthlyCreditLimit: number;
  privacyPolicy: string;
  teams: Array<{ id: string; name: string; description: string; lead: string; allowedBotIds?: string[] }>;
  workspaces: Array<{ id: string; name: string; teamId: string | null; teamIds?: string[]; description: string; instructions: string }>;
  activeWorkspaceId?: string;
  members?: Array<{ id: string; name: string; email: string; role: string; teamId?: string | null; monthlyCreditCap: number }>;
}

interface PublicVaultSecret {
  id: string;
  name: string;
  category: "LLM" | "APP" | "MCP" | "WEBHOOK" | "CORPORATE";
  providerKey: string;
  maskedPreview: string;
  createdAt: string;
  lastRevealedAt: string | null;
  revealCount: number;
}

interface AuditRecord {
  id: string;
  timestamp: string;
  actor: string;
  action: string;
  resourceType: string;
  resourceId?: string;
  severity: "INFO" | "SENSITIVE" | "CRITICAL";
  justification?: string;
  detail: string;
}

interface LibraryItem {
  id: string;
  kind: "SKILL" | "PLAYBOOK" | "ROUTINE_TEMPLATE";
  title: string;
  description: string;
  content: string;
  tags: string[];
  usageCount: number;
  updatedAt: string;
}

interface WatcherItem {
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

interface OverviewPayload {
  company: MudaCompany;
  pmaria: {
    companyRootPath: string;
    personalRootPath: string;
    driveUrl: string;
    personalDriveUrl?: string;
    lastScannedAt: string | null;
    entries: PmariaEntry[];
  };
  pmariaFolders: PmariaFolderDef[];
  vaultSecrets: PublicVaultSecret[];
  auditLogs: AuditRecord[];
  libraryItems: LibraryItem[];
  watchers: WatcherItem[];
  scheduler?: { running: boolean; lastTickAt: string | null; intervalSeconds: number };
  tenants?: { activeTenantId: string; tenants: Array<{ id: string; name: string; slug: string; plan: string }> };
  postgres?: { configured: boolean; connected: boolean; lastSyncedAt: string | null; error?: string };
  activeMemberEmail?: string;
}

function normalizePmariaFolder(folderPath: string): string {
  const clean = (folderPath || "").trim().toLowerCase();
  if (/^(0?1)[\s_-]/.test(clean) || clean.includes("projeto")) return "01_Projetos";
  if (/^(0?2)[\s_-]/.test(clean) || clean.includes("memoria") || clean.includes("missao")) return "02_Memoria";
  if (/^(0?3)[\s_-]/.test(clean) || clean.includes("area") || (clean.includes("arquivo") && clean.includes("dados"))) return "03_Areas";
  if (/^(0?4)[\s_-]/.test(clean) || clean.includes("recurso") || clean.includes("rotina")) return "04_Recursos";
  if (/^(0?5)[\s_-]/.test(clean) || clean.includes("inbox") || clean.includes("agent") || clean.includes("brain")) return "05_Inbox";
  if (/^(0?6)[\s_-]/.test(clean) || clean.includes("arquivo")) return "06_Arquivo";
  return folderPath;
}

type TabId = "pmaria" | "library" | "watchers" | "vault" | "company" | "audit" | "labs" | "omnichannel" | "growth" | "local-nodes" | "support" | "saas";
export type MudaOSNavId = "agents" | TabId;

const MUDAOS_NAV_ITEMS: Array<{
  id: MudaOSNavId;
  label: string;
  icon: typeof Bot;
}> = [
  { id: "agents", label: "Times & Agentes", icon: Bot },
  { id: "local-nodes", label: "Agentes Locais", icon: Monitor },
  { id: "pmaria", label: "Brain PMARIA", icon: Database },
  { id: "library", label: "Biblioteca & Skills", icon: BookOpen },
  { id: "company", label: "Empresa & Times", icon: Building2 },
  { id: "audit", label: "Auditoria", icon: ShieldCheck },
  { id: "vault", label: "Cofre AES-256", icon: Lock },
  { id: "labs", label: "Inovação & AI Ops", icon: Sparkles },
  { id: "omnichannel", label: "Atendentes & CRM", icon: Headset },
  { id: "growth", label: "Growth & Studio", icon: Rocket },
  { id: "support", label: "Suporte Técnico", icon: LifeBuoy },
];

export function MudaOSSideMenu({
  activeNav,
  onSelectNav,
  isSuperAdmin = false,
}: {
  activeNav: MudaOSNavId;
  onSelectNav: (nav: MudaOSNavId) => void;
  isSuperAdmin?: boolean;
}) {
  const [collapsed, setCollapsed] = useState(false);
  const navItems = isSuperAdmin
    ? [...MUDAOS_NAV_ITEMS, { id: "saas" as const, label: "Configurações SaaS", icon: Settings }]
    : MUDAOS_NAV_ITEMS;

  return (
    <aside
      aria-label="Menu MudaOS"
      className={`flex shrink-0 flex-col border-r border-edge bg-panel py-3 transition-all ${
        collapsed ? "w-14 items-center px-1.5" : "w-48 px-2.5"
      }`}
    >
      <div className={`mb-3 flex items-center ${collapsed ? "justify-center" : "justify-between px-1.5"}`}>
        {!collapsed && (
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink">
            <Layers className="h-3.5 w-3.5 text-accent-text" />
            MudaOS
          </span>
        )}
        <button
          type="button"
          onClick={() => setCollapsed((c) => !c)}
          title={collapsed ? "Expandir menu MudaOS" : "Recolher menu MudaOS"}
          className="rounded-md p-1 text-ink-tertiary hover:bg-ink/[0.06] hover:text-ink"
        >
          {collapsed ? <ChevronRight className="h-3.5 w-3.5" /> : <ChevronLeft className="h-3.5 w-3.5" />}
        </button>
      </div>

      <nav className="flex flex-1 flex-col gap-1">
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive = activeNav === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectNav(item.id)}
              title={item.label}
              className={`flex items-center gap-2.5 rounded-xl px-2.5 py-2 text-xs font-medium transition ${
                collapsed ? "justify-center" : ""
              } ${
                isActive
                  ? "bg-raised text-accent-text ring-1 ring-accent-border"
                  : "text-ink-secondary hover:bg-ink/[0.06] hover:text-ink"
              }`}
            >
              <Icon className="h-4 w-4 shrink-0" />
              {!collapsed && <span className="truncate">{item.label}</span>}
            </button>
          );
        })}
      </nav>
    </aside>
  );
}

export function MudaOSTopBar({
  activeNav,
  onSelectNav,
  onLogout,
  isSuperAdmin = false,
  onAllowedBotsChange,
}: {
  activeNav: MudaOSNavId;
  onSelectNav: (nav: MudaOSNavId) => void;
  onLogout: () => void;
  isSuperAdmin?: boolean;
  onAllowedBotsChange?: (botIds: string[] | null) => void;
}) {
  const [companyName, setCompanyName] = useState("MudaOS");
  const [workspaces, setWorkspaces] = useState<Array<{ id: string; name: string; teamIds?: string[]; teamId?: string | null }>>([]);
  const [teams, setTeams] = useState<Array<{ id: string; allowedBotIds?: string[] }>>([]);
  const [activeWorkspaceId, setActiveWorkspaceId] = useState(isSuperAdmin ? "ws_super_all" : "ws_default");
  const [agentMode, setAgentMode] = useState<AgentConnectionMode>(() => getAgentConnectionMode());
  const [loading, setLoading] = useState(false);

  const handleAgentModeSwitch = (next: AgentConnectionMode) => {
    if (next === agentMode) return;
    setAgentConnectionMode(next);
    setAgentMode(next);
    window.location.reload();
  };

  const computeAllowedBots = useCallback(
    (
      wsId: string,
      wsList: Array<{ id: string; teamIds?: string[]; teamId?: string | null }>,
      teamList: Array<{ id: string; allowedBotIds?: string[] }>,
    ) => {
      if (!onAllowedBotsChange) return;
      if (isSuperAdmin && wsId === "ws_super_all") {
        onAllowedBotsChange(null);
        return;
      }
      const ws = wsList.find((w) => w.id === wsId) ?? wsList[0];
      if (!ws) {
        onAllowedBotsChange(isSuperAdmin ? null : []);
        return;
      }
      const linkedTeamIds = ws.teamIds?.length ? ws.teamIds : ws.teamId ? [ws.teamId] : [];
      if (linkedTeamIds.length === 0) {
        onAllowedBotsChange([]);
        return;
      }
      const allowed = new Set<string>();
      for (const tid of linkedTeamIds) {
        const team = teamList.find((t) => t.id === tid);
        for (const bid of team?.allowedBotIds ?? []) {
          allowed.add(bid);
        }
      }
      onAllowedBotsChange(Array.from(allowed));
    },
    [isSuperAdmin, onAllowedBotsChange],
  );

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await serverFetch("/api/mudaos/overview");
      if (res.ok) {
        const d = (await res.json()) as OverviewPayload;
        if (d.company?.name) setCompanyName(d.company.name);
        const wsList = d.company?.workspaces ?? [];
        const teamList = d.company?.teams ?? [];
        setWorkspaces(wsList);
        setTeams(teamList);
        const nextWsId = isSuperAdmin && activeWorkspaceId === "ws_super_all"
          ? "ws_super_all"
          : d.company?.activeWorkspaceId || wsList[0]?.id || "ws_default";
        setActiveWorkspaceId(nextWsId);
        computeAllowedBots(nextWsId, wsList, teamList);
      }
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  }, [activeWorkspaceId, computeAllowedBots, isSuperAdmin]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleWorkspaceChange = async (workspaceId: string) => {
    setActiveWorkspaceId(workspaceId);
    computeAllowedBots(workspaceId, workspaces, teams);
    if (workspaceId === "ws_super_all") return;
    try {
      await serverFetch("/api/mudaos/company", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ activeWorkspaceId: workspaceId }),
      });
    } catch {
      // ignore
    }
  };

  const dropdownWorkspaces = isSuperAdmin
    ? [{ id: "ws_super_all", name: "Geral · Todos os Agentes (Super-Admin)" }, ...workspaces]
    : workspaces;

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-hairline bg-panel px-5 py-3">
      <div className="flex items-center gap-3">
        <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-raised text-accent-text">
          <Layers className="h-4 w-4" />
        </div>
        <div>
          <h2 className="text-sm font-semibold text-ink">
            MudaOS · Camada Corporativa sobre MudaBot
          </h2>
          <p className="text-[11px] text-ink-secondary">
            {companyName} · Brain PMARIA, Cofre AES-256-GCM, Empresa &amp; Auditoria Imutável
          </p>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <div
          className="inline-flex rounded-lg border border-hairline bg-inset p-0.5"
          title="Alternar Times & Agentes entre Nuvem 24h (Hostinger) e Agente Local"
        >
          <button
            type="button"
            onClick={() => handleAgentModeSwitch("cloud")}
            className={`inline-flex cursor-pointer items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium transition ${
              agentMode === "cloud"
                ? "bg-accent text-accent-ink"
                : "text-ink-secondary hover:text-ink"
            }`}
          >
            <Cloud className="h-3 w-3" />
            Nuvem 24h
          </button>
          <button
            type="button"
            onClick={() => handleAgentModeSwitch("local")}
            className={`inline-flex cursor-pointer items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium transition ${
              agentMode === "local"
                ? "bg-accent text-accent-ink"
                : "text-ink-secondary hover:text-ink"
            }`}
          >
            <Monitor className="h-3 w-3" />
            Local
          </button>
        </div>
        {dropdownWorkspaces.length > 0 && (
          <select
            value={activeWorkspaceId}
            onChange={(e) => void handleWorkspaceChange(e.target.value)}
            className="rounded-lg border border-hairline bg-control px-2.5 py-1.5 text-xs text-ink"
          >
            {dropdownWorkspaces.map((ws) => (
              <option key={ws.id} value={ws.id}>
                WS: {ws.name}
              </option>
            ))}
          </select>
        )}
        <button
          type="button"
          onClick={() => void load()}
          className="inline-flex items-center gap-1.5 rounded-lg border border-hairline bg-control px-2.5 py-1.5 text-xs text-ink hover:bg-ink/[0.06]"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
          Atualizar
        </button>
        {activeNav !== "agents" && (
          <button
            type="button"
            onClick={() => onSelectNav("agents")}
            className="rounded-lg border border-hairline bg-control px-2.5 py-1.5 text-xs text-ink-secondary hover:bg-ink/[0.06] hover:text-ink"
          >
            Voltar aos Agentes
          </button>
        )}
        <button
          type="button"
          onClick={onLogout}
          className="inline-flex items-center gap-1.5 rounded-lg border border-hairline bg-control px-2.5 py-1.5 text-xs text-ink-secondary hover:bg-ink/[0.06] hover:text-ink"
        >
          <LogOut className="h-3.5 w-3.5" />
          Sair
        </button>
      </div>
    </div>
  );
}

export function MudaOSPanel({
  activeNav,
  onSelectNav,
}: {
  activeNav: MudaOSNavId;
  onSelectNav: (nav: MudaOSNavId) => void;
}) {
  const { state: mudaBotState } = useStore();
  const availableBots = mudaBotState.bots.filter((b) => !b.hidden);
  const open = activeNav !== "agents";
  const tab: TabId = open ? activeNav : "pmaria";
  const setTab = (next: TabId) => onSelectNav(next);
  const [authUser, setAuthUser] = useState<AuthUser | null>(null);
  const [callingSupportTicket, setCallingSupportTicket] = useState<{ id: string; title: string } | null>(null);

  const checkSupportCalls = useCallback(async () => {
    try {
      const res = await serverFetch("/api/mudaos/support/tickets");
      if (!res.ok) return;
      const d = await res.json();
      const tickets = Array.isArray(d.tickets) ? d.tickets : [];
      const active = tickets.find(
        (t: any) =>
          t.callingUser === true &&
          (!authUser?.email || !t.authorEmail || t.authorEmail === authUser.email),
      );
      setCallingSupportTicket(active ? { id: active.id, title: active.title } : null);
    } catch {
      // ignore
    }
  }, [authUser?.email]);

  useEffect(() => {
    void checkSupportCalls();
    const timer = setInterval(() => void checkSupportCalls(), 15000);
    return () => clearInterval(timer);
  }, [checkSupportCalls]);
  const [authSub, setAuthSub] = useState<TenantSubscriptionView | null>(null);
  const [authChecked, setAuthChecked] = useState(false);

  useEffect(() => {
    const token = getStoredAuthToken();
    if (!token) {
      setAuthChecked(true);
      return;
    }
    serverFetch("/api/mudaos/auth/me", {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then(async (res) => {
        if (res.ok) {
          const d = await res.json();
          setAuthUser(d.user ?? null);
          setAuthSub(d.subscription ?? null);
        } else {
          setStoredAuthToken("");
        }
      })
      .catch(() => {
        // keep offline state
      })
      .finally(() => setAuthChecked(true));
  }, []);

  const [data, setData] = useState<OverviewPayload | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [warning, setWarning] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [pmariaKind, setPmariaKind] = useState<"COMPANY" | "PERSONAL">("COMPANY");
  const [pmariaSourceMode, setPmariaSourceMode] = useState<"gdrive" | "local">("gdrive");
  const sourceModeInitializedRef = useRef(false);
  const [clearingPmaria, setClearingPmaria] = useState(false);
  const [selectedFolder, setSelectedFolder] = useState<string>("ALL");
  const [pmariaSearch, setPmariaSearch] = useState("");
  const [scanPath, setScanPath] = useState("");
  const [scanning, setScanning] = useState(false);
  const [driveUrl, setDriveUrl] = useState("");
  const [syncingDrive, setSyncingDrive] = useState(false);
  const [showDriveCredBox, setShowDriveCredBox] = useState(false);
  const [driveCredValue, setDriveCredValue] = useState("");
  const [savingDriveCred, setSavingDriveCred] = useState(false);
  const [docTitle, setDocTitle] = useState("");
  const [docClient, setDocClient] = useState("");
  const [docObjectives, setDocObjectives] = useState("");
  const [docDeliverables, setDocDeliverables] = useState("");
  const [docFolder, setDocFolder] = useState("01_Projetos");
  const [docContent, setDocContent] = useState("");
  const [docTags, setDocTags] = useState("");
  const [docWorkspaceId, setDocWorkspaceId] = useState("");
  const [docTeamId, setDocTeamId] = useState("");
  const [savingDoc, setSavingDoc] = useState(false);
  const [editingEntryId, setEditingEntryId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editFolder, setEditFolder] = useState("01_Projetos");
  const [editContent, setEditContent] = useState("");
  const [editTags, setEditTags] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);

  const [secretName, setSecretName] = useState("");
  const [secretCategory, setSecretCategory] = useState<PublicVaultSecret["category"]>("LLM");
  const [secretProvider, setSecretProvider] = useState("");
  const [secretValue, setSecretValue] = useState("");
  const [savingSecret, setSavingSecret] = useState(false);
  const [revealId, setRevealId] = useState<string | null>(null);
  const [revealJustification, setRevealJustification] = useState("");
  const [revealedMap, setRevealedMap] = useState<Record<string, string>>({});

  const [companyName, setCompanyName] = useState("");
  const [companyCnpj, setCompanyCnpj] = useState("");
  const [companyIndustry, setCompanyIndustry] = useState("");
  const [companyBudget, setCompanyBudget] = useState("50000");
  const [companyPrivacy, setCompanyPrivacy] = useState("");
  const [newTeamName, setNewTeamName] = useState("");
  const [newTeamLead, setNewTeamLead] = useState("");
  const [editingTeamId, setEditingTeamId] = useState<string | null>(null);
  const [newWsName, setNewWsName] = useState("");
  const [newWsDesc, setNewWsDesc] = useState("");
  const [newWsInstructions, setNewWsInstructions] = useState("");
  const [newWsTeamIds, setNewWsTeamIds] = useState<string[]>([]);
  const [editingWsId, setEditingWsId] = useState<string | null>(null);
  const [newTenantName, setNewTenantName] = useState("");
  const [newMemberName, setNewMemberName] = useState("");
  const [newMemberEmail, setNewMemberEmail] = useState("");
  const [newMemberRole, setNewMemberRole] = useState("MEMBER");
  const [newMemberTeamId, setNewMemberTeamId] = useState("");
  const [syncingPg, setSyncingPg] = useState(false);
  const [activeMember, setActiveMember] = useState<string>(() => {
    try {
      return localStorage.getItem("mudaos.activeMemberEmail") || "";
    } catch {
      return "";
    }
  });

  const mudaFetch = useCallback(
    (url: string, init?: RequestInit) => {
      const headers = new Headers(init?.headers);
      if (activeMember) headers.set("X-MudaOS-Member", activeMember);
      return serverFetch(url, { ...init, headers });
    },
    [activeMember],
  );

  const [libKind, setLibKind] = useState<LibraryItem["kind"]>("SKILL");
  const [editingLibId, setEditingLibId] = useState<string | null>(null);
  const [libTitle, setLibTitle] = useState("");
  const [libDesc, setLibDesc] = useState("");
  const [libContent, setLibContent] = useState("");
  const [libTags, setLibTags] = useState("");
  const [savingLib, setSavingLib] = useState(false);

  const [watchName, setWatchName] = useState("");
  const [watchObjective, setWatchObjective] = useState("");
  const [watchInterval, setWatchInterval] = useState("60");
  const [watchFolder, setWatchFolder] = useState("04_Recursos_e_Rotinas");
  const [watchBotId, setWatchBotId] = useState("");
  const [savingWatch, setSavingWatch] = useState(false);
  const [runningWatchId, setRunningWatchId] = useState<string | null>(null);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    try {
      const res = await mudaFetch("/api/mudaos/overview", { cache: "no-store" });
      if (!res.ok) throw new Error("Falha ao carregar módulos do MudaOS.");
      const json = (await res.json()) as OverviewPayload;
      setData(json);
      setCompanyName(json.company.name);
      setCompanyCnpj(json.company.cnpj);
      setCompanyIndustry(json.company.industry);
      setCompanyBudget(String(json.company.monthlyCreditLimit));
      setCompanyPrivacy(json.company.privacyPolicy);
      const activeLocalPath =
        pmariaKind === "COMPANY" ? json.pmaria.companyRootPath : json.pmaria.personalRootPath;
      const activeDriveUrl =
        pmariaKind === "COMPANY" ? json.pmaria.driveUrl ?? "" : json.pmaria.personalDriveUrl ?? "";
      setScanPath(activeLocalPath);
      setDriveUrl((prev) => activeDriveUrl || prev);
      if (!sourceModeInitializedRef.current) {
        setPmariaSourceMode(activeDriveUrl || !activeLocalPath ? "gdrive" : "local");
        sourceModeInitializedRef.current = true;
      }
      if (!activeMember && json.activeMemberEmail) {
        setActiveMember(json.activeMemberEmail);
      }
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao carregar MudaOS.");
    } finally {
      setLoading(false);
    }
  }, [pmariaKind]);

  const applyPmariaFromResponse = useCallback(
    (pmaria: OverviewPayload["pmaria"] | undefined) => {
      if (!pmaria) return false;
      setData((prev) => (prev ? { ...prev, pmaria } : prev));
      const activeLocalPath =
        pmariaKind === "COMPANY" ? pmaria.companyRootPath : pmaria.personalRootPath;
      const activeDriveUrl =
        pmariaKind === "COMPANY" ? pmaria.driveUrl ?? "" : pmaria.personalDriveUrl ?? "";
      setScanPath(activeLocalPath);
      setDriveUrl((prev) => activeDriveUrl || prev);
      return true;
    },
    [pmariaKind],
  );

  useEffect(() => {
    if (open) void loadOverview();
  }, [open, loadOverview]);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key.toLowerCase() === "m") {
        e.preventDefault();
        onSelectNav(open ? "agents" : "pmaria");
      } else if (e.key === "Escape" && open) {
        onSelectNav("agents");
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onSelectNav]);

  async function handleSavePmariaDoc(e: React.FormEvent) {
    e.preventDefault();
    if (!docTitle.trim()) return;
    setSavingDoc(true);
    setError(null);
    setWarning(null);
    setNotice(null);
    try {
      const isProject = docFolder === "01_Projetos" || docFolder.toLowerCase().includes("projetos");
      const url = isProject ? "/api/mudaos/pmaria/projects" : "/api/mudaos/pmaria/entries";
      const payload = isProject
        ? {
            kind: pmariaKind,
            title: docTitle.trim(),
            client: docClient.trim() || undefined,
            description: docContent.trim() || undefined,
            objectives: docObjectives.split("\n").map((s) => s.trim()).filter(Boolean),
            deliverables: docDeliverables.split("\n").map((s) => s.trim()).filter(Boolean),
            tags: docTags,
          }
        : {
            kind: pmariaKind,
            folderPath: docFolder,
            title: docTitle.trim(),
            content: docContent,
            tags: docTags,
            workspaceId: docWorkspaceId || null,
            teamId: docTeamId || null,
          };

      const res = await serverFetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = (await res.json()) as {
        error?: string;
        relativePath?: string;
        pmaria?: OverviewPayload["pmaria"];
      };
      if (!res.ok) throw new Error(json.error || "Erro ao salvar no PMARIA.");
      setDocTitle("");
      setDocClient("");
      setDocContent("");
      setDocObjectives("");
      setDocDeliverables("");
      setDocTags("");
      setNotice(
        isProject
          ? `Projeto provisionado com sucesso na estrutura do Google Drive (${json.relativePath || "1 Projetos"}) e salvo no banco!`
          : "Documento salvo no Brain PMARIA e auditado.",
      );
      if (!applyPmariaFromResponse(json.pmaria)) {
        await loadOverview();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao salvar no PMARIA.");
    } finally {
      setSavingDoc(false);
    }
  }

  async function handleScanFolder(e: React.FormEvent) {
    e.preventDefault();
    if (!scanPath.trim()) return;
    setScanning(true);
    setError(null);
    setWarning(null);
    setNotice(null);
    try {
      const res = await mudaFetch("/api/mudaos/pmaria/scan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rootPath: scanPath.trim(), kind: pmariaKind, replaceExisting: true }),
      });
      const json = (await res.json()) as {
        error?: string;
        summary?: { imported: number; updated: number };
        pmaria?: OverviewPayload["pmaria"];
      };
      if (!res.ok) throw new Error(json.error || "Erro ao escanear pasta local.");
      setNotice(`Pasta local escaneada: ${json.summary?.imported ?? 0} novos, ${json.summary?.updated ?? 0} atualizados.`);
      if (!applyPmariaFromResponse(json.pmaria)) {
        await loadOverview();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao escanear pasta local.");
    } finally {
      setScanning(false);
    }
  }

  async function handleSyncDrive(e: React.FormEvent) {
    e.preventDefault();
    if (!driveUrl.trim()) return;
    setSyncingDrive(true);
    setError(null);
    setWarning(null);
    setNotice(null);
    try {
      const res = await mudaFetch("/api/mudaos/pmaria/gdrive", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: AbortSignal.timeout(65_000),
        body: JSON.stringify({
          folderUrlOrId: driveUrl.trim(),
          kind: pmariaKind,
          replaceExisting: true,
        }),
      });
      const json = (await res.json()) as {
        error?: string;
        summary?: {
          imported: number;
          updated?: number;
          skipped: number;
          foldersScanned?: number;
          folderName?: string;
          truncated?: boolean;
          warning?: string;
        };
        pmaria?: OverviewPayload["pmaria"];
      };
      if (!res.ok) throw new Error(json.error || "Erro ao sincronizar Google Drive.");
      if (json.summary?.warning) {
        setWarning(json.summary.warning);
      } else {
        const folderLabel = json.summary?.folderName ? ` ("${json.summary.folderName}")` : "";
        const truncatedSuffix = json.summary?.truncated
          ? " (limite de tempo/arquivos atingido; itens obtidos foram salvos)"
          : "";
        setNotice(
          `Google Drive${folderLabel} sincronizado em ${json.summary?.foldersScanned ?? 1} pasta(s): ${json.summary?.imported ?? 0} novos, ${json.summary?.updated ?? 0} atualizados, ${json.summary?.skipped ?? 0} ignorados.${truncatedSuffix}`,
        );
      }
      if (!applyPmariaFromResponse(json.pmaria)) {
        await loadOverview();
      }
    } catch (err) {
      if (err instanceof Error && (err.name === "TimeoutError" || err.name === "AbortError")) {
        setError(
          "Tempo limite excedido (65s) ao sincronizar Google Drive. Tente sincronizar uma subpasta menor ou tente novamente.",
        );
      } else {
        setError(err instanceof Error ? err.message : "Erro ao sincronizar Google Drive.");
      }
    } finally {
      setSyncingDrive(false);
    }
  }

  async function handleClearPmaria() {
    const label = pmariaKind === "COMPANY" ? "PMARIA da Empresa" : "PMARIA Pessoal";
    if (!window.confirm(`Limpar todos os documentos e vínculos salvos em ${label}?`)) return;
    setClearingPmaria(true);
    setError(null);
    setWarning(null);
    setNotice(null);
    try {
      const res = await mudaFetch("/api/mudaos/pmaria/clear", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind: pmariaKind, clearPaths: true }),
      });
      const json = (await res.json()) as {
        error?: string;
        removed?: number;
        pmaria?: OverviewPayload["pmaria"];
      };
      if (!res.ok) throw new Error(json.error || "Erro ao limpar PMARIA.");
      setScanPath("");
      setDriveUrl("");
      setSelectedFolder("ALL");
      setNotice(`${label} limpo: ${json.removed ?? 0} registro(s) removido(s) e caminhos redefinidos.`);
      if (!applyPmariaFromResponse(json.pmaria)) {
        await loadOverview();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao limpar PMARIA.");
    } finally {
      setClearingPmaria(false);
    }
  }

  async function handleDeletePmaria(id: string) {
    const res = await mudaFetch(`/api/mudaos/pmaria/entries?id=${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
    const json = (await res.json().catch(() => ({}))) as { pmaria?: OverviewPayload["pmaria"] };
    if (editingEntryId === id) cancelEditEntry();
    if (!applyPmariaFromResponse(json.pmaria)) {
      await loadOverview();
    }
  }

  function startEditEntry(entry: PmariaEntry) {
    setEditingEntryId(entry.id);
    setEditTitle(entry.title);
    setEditFolder(entry.folderPath);
    setEditContent(entry.content);
    setEditTags(entry.tags.join(", "));
  }

  function cancelEditEntry() {
    setEditingEntryId(null);
    setEditTitle("");
    setEditFolder("01_Projetos");
    setEditContent("");
    setEditTags("");
  }

  async function handleSaveEditEntry(e: React.FormEvent) {
    e.preventDefault();
    if (!editingEntryId || !editTitle.trim()) return;
    setSavingEdit(true);
    setError(null);
    setNotice(null);
    try {
      const res = await mudaFetch("/api/mudaos/pmaria/entries", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: editingEntryId,
          kind: pmariaKind,
          folderPath: editFolder,
          title: editTitle.trim(),
          content: editContent,
          tags: editTags.split(",").map((s) => s.trim()).filter(Boolean),
        }),
      });
      const json = (await res.json()) as { error?: string; pmaria?: OverviewPayload["pmaria"] };
      if (!res.ok) throw new Error(json.error || "Erro ao atualizar registro.");
      setNotice("Registro atualizado com sucesso no Brain PMARIA e no Google Drive!");
      cancelEditEntry();
      if (!applyPmariaFromResponse(json.pmaria)) {
        await loadOverview();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao atualizar registro.");
    } finally {
      setSavingEdit(false);
    }
  }

  async function handleSaveDriveCred(e: React.FormEvent) {
    e.preventDefault();
    if (!driveCredValue.trim()) return;
    setSavingDriveCred(true);
    setError(null);
    setWarning(null);
    setNotice(null);
    try {
      const res = await mudaFetch("/api/mudaos/vault", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: "Google Drive PMARIA",
          category: "APP",
          providerKey: "google-drive",
          value: driveCredValue.trim(),
        }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error || "Erro ao salvar credencial do Google Drive.");
      setDriveCredValue("");
      setShowDriveCredBox(false);
      setNotice("Credencial Google Drive salva no Cofre AES-256! Agora você já pode clicar em Sincronizar Google Drive API.");
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao salvar credencial do Google Drive.");
    } finally {
      setSavingDriveCred(false);
    }
  }

  async function handleCreateSecret(e: React.FormEvent) {
    e.preventDefault();
    if (!secretName.trim() || !secretValue.trim()) return;
    setSavingSecret(true);
    setError(null);
    setNotice(null);
    try {
      const res = await mudaFetch("/api/mudaos/vault", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: secretName.trim(),
          category: secretCategory,
          providerKey: secretProvider.trim() || "custom",
          value: secretValue.trim(),
        }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error || "Erro ao salvar segredo.");
      setSecretName("");
      setSecretProvider("");
      setSecretValue("");
      setNotice("Segredo criptografado com AES-256-GCM e salvo no Cofre.");
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao salvar segredo.");
    } finally {
      setSavingSecret(false);
    }
  }

  async function handleBreakGlassReveal(e: React.FormEvent) {
    e.preventDefault();
    if (!revealId) return;
    setError(null);
    setNotice(null);
    try {
      const res = await mudaFetch("/api/mudaos/vault/reveal", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: revealId, justification: revealJustification.trim() }),
      });
      const json = (await res.json()) as { error?: string; value?: string };
      if (!res.ok) throw new Error(json.error || "Falha na abertura break-glass.");
      if (json.value) {
        setRevealedMap((prev) => ({ ...prev, [revealId]: json.value! }));
      }
      setRevealId(null);
      setRevealJustification("");
      setNotice("Segredo revelado em modo Break-Glass. Evento CRÍTICO registrado na Auditoria.");
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao revelar segredo.");
    }
  }

  async function handleDeleteSecret(id: string) {
    await mudaFetch(`/api/mudaos/vault?id=${encodeURIComponent(id)}`, { method: "DELETE" });
    setRevealedMap((prev) => {
      const next = { ...prev };
      delete next[id];
      return next;
    });
    await loadOverview();
  }

  async function handleSaveCompany(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    const res = await mudaFetch("/api/mudaos/company", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: companyName,
        cnpj: companyCnpj,
        industry: companyIndustry,
        monthlyCreditLimit: Number(companyBudget) || 50000,
        privacyPolicy: companyPrivacy,
      }),
    });
    if (res.ok) {
      setNotice("Dados corporativos atualizados.");
      await loadOverview();
    }
  }

  async function handleAddTeam(e: React.FormEvent) {
    e.preventDefault();
    if (!newTeamName.trim()) return;
    const payload = editingTeamId
      ? { updateTeam: { id: editingTeamId, name: newTeamName.trim(), lead: newTeamLead.trim() } }
      : { addTeam: { name: newTeamName.trim(), lead: newTeamLead.trim() } };
    const res = await mudaFetch("/api/mudaos/company", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (res.ok) {
      setEditingTeamId(null);
      setNewTeamName("");
      setNewTeamLead("");
      setNotice(editingTeamId ? "Time atualizado." : "Time adicionado.");
      await loadOverview();
    }
  }

  async function handleDeleteTeam(teamId: string) {
    const res = await mudaFetch("/api/mudaos/company", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ deleteTeamId: teamId }),
    });
    if (res.ok) {
      setNotice("Time removido.");
      await loadOverview();
    }
  }

  async function handleAddWorkspace(e: React.FormEvent) {
    e.preventDefault();
    if (!newWsName.trim()) return;
    const payload = editingWsId
      ? {
          updateWorkspace: {
            id: editingWsId,
            name: newWsName.trim(),
            description: newWsDesc.trim(),
            instructions: newWsInstructions.trim(),
            teamIds: newWsTeamIds,
          },
        }
      : {
          addWorkspace: {
            name: newWsName.trim(),
            description: newWsDesc.trim(),
            instructions: newWsInstructions.trim(),
            teamIds: newWsTeamIds,
          },
        };
    const res = await mudaFetch("/api/mudaos/company", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (res.ok) {
      setEditingWsId(null);
      setNewWsName("");
      setNewWsDesc("");
      setNewWsInstructions("");
      setNewWsTeamIds([]);
      setNotice(editingWsId ? "Workspace atualizado." : "Workspace criado.");
      await loadOverview();
    }
  }

  async function handleDeleteWorkspace(wsId: string) {
    setError(null);
    const res = await mudaFetch("/api/mudaos/company", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ deleteWorkspaceId: wsId }),
    });
    const json = (await res.json()) as { error?: string };
    if (!res.ok) {
      setError(json.error || "Erro ao remover workspace.");
      return;
    }
    setNotice("Workspace removido.");
    await loadOverview();
  }

  async function handleSaveLibrary(e: React.FormEvent) {
    e.preventDefault();
    if (!libTitle.trim() || !libContent.trim()) return;
    setSavingLib(true);
    setError(null);
    setNotice(null);
    try {
      const res = await mudaFetch("/api/mudaos/library", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(editingLibId ? { id: editingLibId } : {}),
          kind: libKind,
          title: libTitle.trim(),
          description: libDesc.trim(),
          content: libContent.trim(),
          tags: libTags,
        }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error || "Erro ao salvar item.");
      setEditingLibId(null);
      setLibTitle("");
      setLibDesc("");
      setLibContent("");
      setLibTags("");
      setNotice("Item salvo na Biblioteca Compartilhada.");
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao salvar item.");
    } finally {
      setSavingLib(false);
    }
  }

  async function handleApplyLibrary(id: string, target: "PMARIA" | "BOT") {
    setError(null);
    setNotice(null);
    try {
      const bot = availableBots[0];
      const res = await mudaFetch("/api/mudaos/library/apply", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, target, botId: bot?.id ?? "" }),
      });
      const json = (await res.json()) as { error?: string; detail?: string };
      if (!res.ok) throw new Error(json.error || "Erro ao aplicar skill.");
      setNotice(
        target === "PMARIA"
          ? "Skill aplicada na pasta 04_Recursos_e_Rotinas do Brain PMARIA."
          : json.detail || "Skill enviada para execução no MudaBot.",
      );
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao aplicar skill.");
    }
  }

  async function handleDeleteLibrary(id: string) {
    await mudaFetch(`/api/mudaos/library?id=${encodeURIComponent(id)}`, { method: "DELETE" });
    await loadOverview();
  }

  async function handleSeedLibrary() {
    setError(null);
    setNotice(null);
    const res = await mudaFetch("/api/mudaos/library/seed", { method: "POST" });
    const json = (await res.json()) as { added?: number; total?: number; error?: string };
    if (!res.ok) {
      setError(json.error || "Erro ao gerar exemplos.");
      return;
    }
    setNotice(
      json.added
        ? `${json.added} novos exemplos adicionados à Biblioteca!`
        : "Todos os exemplos já estão na Biblioteca.",
    );
    await loadOverview();
  }

  async function handleCreateWatcher(e: React.FormEvent) {
    e.preventDefault();
    if (!watchName.trim() || !watchObjective.trim()) return;
    setSavingWatch(true);
    setError(null);
    setNotice(null);
    try {
      const chosenBot = availableBots.find((b) => b.id === watchBotId) ?? availableBots[0];
      const res = await mudaFetch("/api/mudaos/watchers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: watchName.trim(),
          objective: watchObjective.trim(),
          intervalMinutes: Number(watchInterval) || 60,
          pmariaFolder: watchFolder,
          botId: chosenBot?.id ?? "",
          botName: chosenBot?.name ?? "MudaBot",
          isActive: true,
        }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error || "Erro ao criar vigia.");
      setWatchName("");
      setWatchObjective("");
      setNotice("Vigia 24/7 criado e vinculado ao MudaBot.");
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao criar vigia.");
    } finally {
      setSavingWatch(false);
    }
  }

  async function handleToggleWatcher(id: string, isActive: boolean) {
    await mudaFetch("/api/mudaos/watchers", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, isActive }),
    });
    await loadOverview();
  }

  async function handleRunWatcher(id: string) {
    setRunningWatchId(id);
    setError(null);
    setNotice(null);
    try {
      const res = await mudaFetch("/api/mudaos/watchers/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id }),
      });
      const json = (await res.json()) as { error?: string; detail?: string };
      if (!res.ok) throw new Error(json.error || "Erro ao disparar vigia.");
      setNotice(json.detail || "Vigia disparado no MudaBot.");
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao disparar vigia.");
    } finally {
      setRunningWatchId(null);
    }
  }

  async function handleDeleteWatcher(id: string) {
    await mudaFetch(`/api/mudaos/watchers?id=${encodeURIComponent(id)}`, { method: "DELETE" });
    await loadOverview();
  }

  async function handleTenantAction(payload: { id?: string; name?: string }) {
    setError(null);
    setNotice(null);
    const res = await mudaFetch("/api/mudaos/tenants", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const json = (await res.json()) as { error?: string };
    if (!res.ok) {
      setError(json.error || "Erro ao trocar/criar empresa.");
      return;
    }
    setNewTenantName("");
    setNotice("Empresa ativa atualizada.");
    await loadOverview();
  }

  async function handleAddMember(e: React.FormEvent) {
    e.preventDefault();
    if (!newMemberName.trim() || !newMemberEmail.trim()) return;
    const res = await mudaFetch("/api/mudaos/company", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        addMember: {
          name: newMemberName.trim(),
          email: newMemberEmail.trim(),
          role: newMemberRole,
          teamId: newMemberTeamId || null,
        },
      }),
    });
    if (res.ok) {
      setNewMemberName("");
      setNewMemberEmail("");
      setNewMemberTeamId("");
      setNotice("Colaborador adicionado com RBAC.");
      await loadOverview();
    }
  }

  async function handleToggleTeamBot(teamId: string, botId: string) {
    const team = data?.company.teams.find((t) => t.id === teamId);
    if (!team) return;
    const current = team.allowedBotIds ?? [];
    const next = current.includes(botId)
      ? current.filter((id) => id !== botId)
      : [...current, botId];
    const res = await mudaFetch("/api/mudaos/company", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ updateTeamBots: { teamId, allowedBotIds: next } }),
    });
    if (res.ok) {
      setNotice(`Agentes permitidos do time "${team.name}" atualizados.`);
      await loadOverview();
    }
  }

  async function handleSyncPostgres() {
    setSyncingPg(true);
    setError(null);
    setNotice(null);
    try {
      const res = await mudaFetch("/api/mudaos/postgres/sync", { method: "POST" });
      const json = (await res.json()) as { synced?: boolean; error?: string };
      if (!res.ok || !json.synced) throw new Error(json.error || "Falha ao sincronizar PostgreSQL.");
      setNotice("Tenant e RBAC sincronizados no PostgreSQL.");
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao sincronizar PostgreSQL.");
    } finally {
      setSyncingPg(false);
    }
  }

  const filteredEntries = (data?.pmaria.entries ?? []).filter((e) => {
    if (e.kind !== pmariaKind) return false;
    if (selectedFolder !== "ALL" && normalizePmariaFolder(e.folderPath) !== selectedFolder) return false;
    if (pmariaSearch.trim()) {
      const q = pmariaSearch.toLowerCase();
      return (
        e.title.toLowerCase().includes(q) ||
        e.content.toLowerCase().includes(q) ||
        e.tags.some((t) => t.toLowerCase().includes(q))
      );
    }
    return true;
  });

  const hasDriveCred = (data?.vaultSecrets ?? []).some((s) =>
    [
      "google-drive",
      "connector-google-drive",
      "gdrive",
      "connector-gdrive",
      "google-service-account",
      "google-api-key",
      "google",
      "connector-google",
    ].includes((s.providerKey || "").toLowerCase()),
  );

  const inputClass =
    "w-full rounded-lg border border-hairline bg-inset px-3 py-2 text-xs text-ink placeholder:text-ink-tertiary outline-none focus:border-focus";

  if (!open) return null;

  if (authChecked && !authUser) {
    return (
      <main className="flex h-full min-w-0 flex-1 flex-col overflow-y-auto bg-app text-ink">
        <MudaOSAuthScreen
          onAuthenticated={(user, sub) => {
            setAuthUser(user);
            setAuthSub(sub);
            void loadOverview();
          }}
        />
      </main>
    );
  }

  return (
    <main className="flex h-full min-w-0 flex-1 flex-col overflow-hidden bg-app text-ink">
      <div className="hidden">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-raised text-accent-text">
            <Layers className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-ink">
              MudaOS · Camada Corporativa sobre MudaBot
            </h2>
            <p className="text-[11px] text-ink-secondary">
              {data?.company.name ?? "Carregando..."} · Brain PMARIA, Cofre AES-256-GCM, Empresa & Auditoria Imutável
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {(data?.company.workspaces?.length ?? 0) > 0 && (
            <select
              aria-label="Workspace ativo"
              value={data?.company.activeWorkspaceId || data?.company.workspaces[0]?.id || ""}
              onChange={async (e) => {
                const res = await mudaFetch("/api/mudaos/company", {
                  method: "PATCH",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({ activeWorkspaceId: e.target.value }),
                });
                if (res.ok) {
                  setNotice("Workspace ativo atualizado.");
                  await loadOverview();
                }
              }}
              className="rounded-lg border border-hairline bg-control px-2.5 py-1.5 text-xs text-ink"
            >
              {(data?.company.workspaces ?? []).map((w) => (
                <option key={w.id} value={w.id}>
                  WS: {w.name}
                </option>
              ))}
            </select>
          )}
          {(data?.company.members?.length ?? 0) > 0 && (
            <select
              aria-label="Colaborador ativo"
              value={activeMember || data?.activeMemberEmail || ""}
              onChange={(e) => {
                const next = e.target.value;
                setActiveMember(next);
                try {
                  localStorage.setItem("mudaos.activeMemberEmail", next);
                } catch {
                  // ignore
                }
              }}
              className="rounded-lg border border-hairline bg-control px-2.5 py-1.5 text-xs text-ink"
            >
              {(data?.company.members ?? []).map((m) => (
                <option key={m.id} value={m.email}>
                  {m.name} ({m.role})
                </option>
              ))}
            </select>
          )}
          <button
            type="button"
            onClick={() => void loadOverview()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-hairline bg-control px-2.5 py-1.5 text-xs text-ink hover:bg-ink/[0.06] active:bg-ink/[0.08]"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            Atualizar
          </button>
          <button
            type="button"
            onClick={() => onSelectNav("agents")}
            className="rounded-lg border border-hairline bg-control px-2.5 py-1.5 text-xs text-ink-secondary hover:bg-ink/[0.06] hover:text-ink"
          >
            Voltar aos Agentes
          </button>
          {authUser && (
            <button
              type="button"
              onClick={() => {
                setStoredAuthToken("");
                setAuthUser(null);
                setAuthSub(null);
              }}
              title={`Conectado como ${authUser.email} (${authSub?.plan ?? "SaaS"} · ${authSub?.status ?? "ativo"})`}
              className="inline-flex items-center gap-1.5 rounded-lg border border-hairline bg-control px-2.5 py-1.5 text-xs text-ink-secondary hover:bg-ink/[0.06] hover:text-ink"
            >
              <LogOut className="h-3.5 w-3.5" />
              Sair
            </button>
          )}
        </div>
      </div>

            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar border-b border-hairline bg-panel px-5 py-2.5">
              {[
                { id: "pmaria" as const, label: "Brain PMARIA", icon: Database },
                { id: "library" as const, label: "Biblioteca & Skills", icon: BookOpen },
                { id: "company" as const, label: "Empresa & Times", icon: Building2 },
                { id: "audit" as const, label: "Auditoria Imutável", icon: ShieldCheck },
                { id: "vault" as const, label: "Cofre AES-256", icon: Lock },
                { id: "labs" as const, label: "Inovação & AI Ops", icon: Sparkles },
                { id: "omnichannel" as const, label: "Atendentes & CRM", icon: Headset },
                { id: "growth" as const, label: "Growth & Studio", icon: Rocket },
                { id: "local-nodes" as const, label: "Agentes Locais", icon: Monitor },
                { id: "support" as const, label: "Suporte Técnico", icon: LifeBuoy },
                ...(authUser?.role === "SUPER_ADMIN"
                  ? [{ id: "saas" as const, label: "Configurações SaaS", icon: Settings }]
                  : []),
              ].map((item) => {
                const Icon = item.icon;
                const isSupportCalling = item.id === "support" && Boolean(callingSupportTicket);
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setTab(item.id);
                      setError(null);
                      setWarning(null);
                      setNotice(null);
                    }}
                    className={`inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-medium transition ${
                      isSupportCalling
                        ? "bg-warning/20 text-warning ring-1 ring-warning/60 animate-pulse"
                        : tab === item.id
                          ? "bg-accent text-accent-ink shadow-sm"
                          : "text-ink-secondary hover:bg-ink/[0.06] hover:text-ink"
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    {item.label}
                    {isSupportCalling && (
                      <span className="ml-1 inline-block h-2 w-2 rounded-full bg-warning" />
                    )}
                  </button>
                );
              })}
            </div>

            {error && (
              <div className="mx-5 mt-3 rounded-xl border border-danger/30 bg-danger/10 px-3.5 py-2 text-xs text-danger">
                {error}
              </div>
            )}
            {warning && (
              <div className="mx-5 mt-3 rounded-xl border border-warning/30 bg-warning/10 px-3.5 py-2 text-xs text-warning">
                {warning}
              </div>
            )}
            {notice && (
              <div className="mx-5 mt-3 rounded-xl border border-success/30 bg-success/10 px-3.5 py-2 text-xs text-success">
                {notice}
              </div>
            )}

            <div className="flex-1 overflow-y-auto p-5">
              {tab === "pmaria" && (
                <div className="space-y-4">
                  <div className="flex flex-col gap-3 rounded-xl border border-hairline bg-card p-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        {(["COMPANY", "PERSONAL"] as const).map((k) => (
                          <button
                            key={k}
                            type="button"
                            onClick={() => {
                              setPmariaKind(k);
                              setError(null);
                              setWarning(null);
                              setNotice(null);
                              setScanPath(
                                k === "COMPANY"
                                  ? data?.pmaria.companyRootPath ?? ""
                                  : data?.pmaria.personalRootPath ?? "",
                              );
                              setDriveUrl(
                                k === "COMPANY"
                                  ? data?.pmaria.driveUrl ?? ""
                                  : data?.pmaria.personalDriveUrl ?? "",
                              );
                            }}
                            className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                              pmariaKind === k
                                ? "bg-accent text-accent-ink"
                                : "bg-control text-ink-secondary hover:bg-ink/[0.06] hover:text-ink"
                            }`}
                          >
                            {k === "COMPANY" ? "PMARIA da Empresa" : "PMARIA Pessoal"}
                          </button>
                        ))}

                        <div className="hidden h-5 w-px bg-hairline sm:block" />

                        <div className="inline-flex items-center gap-1 rounded-lg border border-hairline bg-inset p-0.5">
                          <button
                            type="button"
                            onClick={() => setPmariaSourceMode("gdrive")}
                            className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition ${
                              pmariaSourceMode === "gdrive"
                                ? "bg-accent text-accent-ink shadow-sm"
                                : "text-ink-secondary hover:text-ink"
                            }`}
                          >
                            <Cloud className="h-3.5 w-3.5" />
                            Google Drive API
                          </button>
                          <button
                            type="button"
                            onClick={() => setPmariaSourceMode("local")}
                            className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition ${
                              pmariaSourceMode === "local"
                                ? "bg-accent text-accent-ink shadow-sm"
                                : "text-ink-secondary hover:text-ink"
                            }`}
                          >
                            <FolderOpen className="h-3.5 w-3.5" />
                            Pasta Local
                          </button>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={handleClearPmaria}
                        disabled={clearingPmaria}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-danger/30 bg-danger/10 px-3 py-1.5 text-xs font-medium text-danger transition hover:bg-danger/20 disabled:opacity-50"
                      >
                        {clearingPmaria ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
                        Limpar PMARIA
                      </button>
                    </div>

                    {pmariaSourceMode === "gdrive" ? (
                      <div className="flex w-full flex-col gap-2 border-t border-hairline pt-2.5">
                        <form onSubmit={handleSyncDrive} className="flex w-full flex-col gap-1.5">
                          <div className="flex w-full flex-wrap items-center gap-2">
                            <input
                              value={driveUrl}
                              onChange={(e) => setDriveUrl(e.target.value)}
                              placeholder="Cole o link ou ID da pasta Br[AI]n no Google Drive"
                              className="min-w-[260px] flex-1 rounded-lg border border-hairline bg-inset px-3 py-1.5 text-xs text-ink placeholder:text-ink-tertiary outline-none focus:border-focus"
                            />
                            <button
                              type="submit"
                              disabled={syncingDrive || !driveUrl.trim()}
                              className="inline-flex items-center gap-1.5 rounded-lg border border-hairline bg-control px-3 py-1.5 text-xs font-medium text-ink hover:bg-ink/[0.06] disabled:opacity-40"
                            >
                              {syncingDrive ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
                              Sincronizar Google Drive API
                            </button>
                            <button
                              type="button"
                              onClick={() => setShowDriveCredBox((prev) => !prev)}
                              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
                                hasDriveCred
                                  ? "border-success/40 bg-success/10 text-success"
                                  : "border-hairline bg-control text-ink-secondary hover:bg-ink/[0.06] hover:text-ink"
                              }`}
                            >
                              <Lock className="h-3.5 w-3.5" />
                              {hasDriveCred ? "Credencial Drive OK" : "Configurar Credencial Drive"}
                            </button>
                          </div>
                          <p className="text-[11px] text-ink-secondary">
                            Lê recursivamente todas as 6 pastas PMARIA pela nuvem (substitui os itens anteriores desta aba e limpa caminhos locais antigos). Cadastre no Cofre AES-256 (provedor <code className="font-mono">google-drive</code>) o JSON da Service Account (privado), uma API Key (<code className="font-mono">AIza...</code>, para pasta compartilhada por link) ou Token OAuth.
                          </p>
                        </form>

                        {showDriveCredBox && (
                          <form
                            onSubmit={handleSaveDriveCred}
                            className="space-y-2 rounded-xl border border-hairline bg-inset p-3"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="text-xs font-semibold text-ink">
                                Credencial Google Drive (Cofre AES-256 · provedor <code className="font-mono">google-drive</code>)
                              </span>
                              <button
                                type="button"
                                onClick={() => setShowDriveCredBox(false)}
                                className="text-xs text-ink-secondary hover:text-ink"
                              >
                                Fechar
                              </button>
                            </div>
                            <textarea
                              rows={3}
                              required
                              value={driveCredValue}
                              onChange={(e) => setDriveCredValue(e.target.value)}
                              placeholder={'Cole aqui sua API Key (AIza...) ou o conteúdo completo do arquivo JSON da Service Account ({"type":"service_account",...})'}
                              className="w-full rounded-lg border border-hairline bg-card px-3 py-2 font-mono text-[11px] text-ink placeholder:text-ink-tertiary outline-none focus:border-focus"
                            />
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="text-[11px] text-ink-secondary">
                                Pasta com link público? Use <strong className="text-ink">API Key</strong>. Pasta privada? Use <strong className="text-ink">Service Account JSON</strong> e compartilhe a pasta com o <code className="font-mono">client_email</code>.
                              </span>
                              <button
                                type="submit"
                                disabled={savingDriveCred || !driveCredValue.trim()}
                                className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-3 py-1.5 text-xs font-semibold text-accent-ink hover:opacity-90 disabled:opacity-50"
                              >
                                {savingDriveCred ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Lock className="h-3.5 w-3.5" />}
                                Salvar no Cofre AES-256
                              </button>
                            </div>
                          </form>
                        )}
                      </div>
                    ) : (
                      <div className="flex w-full flex-col gap-1.5 border-t border-hairline pt-2.5">
                        <form onSubmit={handleScanFolder} className="flex w-full flex-wrap items-center gap-2">
                          <input
                            value={scanPath}
                            onChange={(e) => setScanPath(e.target.value)}
                            placeholder="/Users/.../Google Drive/Meu Drive/Br[AI]n"
                            className="min-w-[260px] flex-1 rounded-lg border border-hairline bg-inset px-3 py-1.5 text-xs text-ink placeholder:text-ink-tertiary outline-none focus:border-focus"
                          />
                          <button
                            type="submit"
                            disabled={scanning || !scanPath.trim()}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-hairline bg-control px-3 py-1.5 text-xs font-medium text-ink hover:bg-ink/[0.06] disabled:opacity-40"
                          >
                            {scanning ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FolderOpen className="h-3.5 w-3.5" />}
                            Escanear Pasta Local
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              if (!scanPath.trim()) return;
                              const res = await serverFetch("/api/mudaos/pmaria/init-brain", {
                                method: "POST",
                                headers: { "Content-Type": "application/json" },
                                body: JSON.stringify({ targetDir: scanPath.trim(), kind: pmariaKind }),
                              });
                              if (res.ok) {
                                setNotice("Estrutura Br[AI]n padrão criada/atualizada na pasta selecionada!");
                                const json = (await res.json().catch(() => ({}))) as {
                                  pmaria?: OverviewPayload["pmaria"];
                                };
                                if (!applyPmariaFromResponse(json.pmaria)) {
                                  await loadOverview();
                                }
                              } else {
                                const err = await res.json().catch(() => ({}));
                                setError(err.error || "Erro ao inicializar Br[AI]n.");
                              }
                            }}
                            className="inline-flex items-center gap-1.5 rounded-xl border border-hairline bg-inset px-3 py-1.5 text-xs font-medium text-ink hover:bg-ink/[0.06]"
                          >
                            <Plus className="h-3.5 w-3.5" />
                            Inicializar Br[AI]n Padrão
                          </button>
                        </form>
                        <p className="text-[11px] text-ink-secondary">
                          Lê uma pasta no disco da máquina onde o servidor MudaOS está rodando (modo independente da sincronização via Google Drive API).
                        </p>
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => setSelectedFolder("ALL")}
                      className={`rounded-lg px-2.5 py-1 text-xs transition ${
                        selectedFolder === "ALL"
                          ? "bg-raised font-medium text-accent-text"
                          : "bg-control text-ink-secondary hover:bg-ink/[0.06]"
                      }`}
                    >
                      Todas ({(data?.pmaria.entries ?? []).filter((e) => e.kind === pmariaKind).length})
                    </button>
                    {(data?.pmariaFolders ?? []).map((f) => {
                      const count = (data?.pmaria.entries ?? []).filter(
                        (e) => e.kind === pmariaKind && normalizePmariaFolder(e.folderPath) === f.path,
                      ).length;
                      return (
                        <button
                          key={f.path}
                          type="button"
                          onClick={() => setSelectedFolder(f.path)}
                          className={`rounded-lg px-2.5 py-1 text-xs transition ${
                            selectedFolder === f.path
                              ? "bg-raised font-medium text-accent-text"
                              : "bg-control text-ink-secondary hover:bg-ink/[0.06]"
                          }`}
                        >
                          {f.path} ({count})
                        </button>
                      );
                    })}
                  </div>

                  <div className="grid gap-4 lg:grid-cols-3">
                    <div className="space-y-3 lg:col-span-2">
                      <div className="relative">
                        <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-ink-tertiary" />
                        <input
                          value={pmariaSearch}
                          onChange={(e) => setPmariaSearch(e.target.value)}
                          placeholder="Pesquisar no Brain PMARIA por título, conteúdo ou tag..."
                          className="w-full rounded-xl border border-hairline bg-inset py-2 pl-9 pr-3 text-xs text-ink placeholder:text-ink-tertiary outline-none focus:border-focus"
                        />
                      </div>

                      <div className="space-y-2">
                        {filteredEntries.length === 0 ? (
                          <p className="rounded-xl border border-hairline bg-card p-6 text-center text-xs text-ink-secondary">
                            Nenhum documento nesta pasta ainda. Crie um ao lado ou escaneie sua pasta PMARIA.
                          </p>
                        ) : (
                          filteredEntries.map((entry) =>
                            editingEntryId === entry.id ? (
                              <form
                                key={entry.id}
                                onSubmit={handleSaveEditEntry}
                                className="space-y-3 rounded-xl border border-accent/40 bg-card p-4 shadow-sm"
                              >
                                <div className="flex items-center justify-between">
                                  <span className="text-xs font-semibold text-accent-text">
                                    Editando Registro PMARIA
                                  </span>
                                  <button
                                    type="button"
                                    onClick={cancelEditEntry}
                                    className="rounded p-1 text-ink-tertiary hover:bg-ink/[0.06] hover:text-ink"
                                    aria-label="Cancelar edição"
                                  >
                                    <X className="h-3.5 w-3.5" />
                                  </button>
                                </div>
                                <div className="grid gap-2 sm:grid-cols-2">
                                  <input
                                    required
                                    value={editTitle}
                                    onChange={(e) => setEditTitle(e.target.value)}
                                    placeholder="Título do documento / projeto"
                                    className={inputClass}
                                  />
                                  <select
                                    value={editFolder}
                                    onChange={(e) => setEditFolder(e.target.value)}
                                    className={inputClass}
                                  >
                                    {(data?.pmariaFolders ?? []).map((f) => (
                                      <option key={f.path} value={f.path}>
                                        {f.path} — {f.label}
                                      </option>
                                    ))}
                                  </select>
                                </div>
                                <textarea
                                  rows={8}
                                  value={editContent}
                                  onChange={(e) => setEditContent(e.target.value)}
                                  placeholder="Conteúdo Markdown..."
                                  className={inputClass}
                                />
                                <input
                                  value={editTags}
                                  onChange={(e) => setEditTags(e.target.value)}
                                  placeholder="Tags separadas por vírgula"
                                  className={inputClass}
                                />
                                <div className="flex items-center justify-end gap-2 pt-1">
                                  <button
                                    type="button"
                                    onClick={cancelEditEntry}
                                    className="rounded-lg border border-hairline px-3 py-1.5 text-xs text-ink-secondary hover:bg-ink/[0.06]"
                                  >
                                    Cancelar
                                  </button>
                                  <button
                                    type="submit"
                                    disabled={savingEdit}
                                    className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-3 py-1.5 text-xs font-semibold text-accent-ink hover:opacity-90 disabled:opacity-50"
                                  >
                                    {savingEdit ? (
                                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                    ) : (
                                      <Save className="h-3.5 w-3.5" />
                                    )}
                                    Salvar Alterações
                                  </button>
                                </div>
                              </form>
                            ) : (
                              <div
                                key={entry.id}
                                className="rounded-xl border border-hairline bg-card p-3.5 transition hover:border-hairline-prominent"
                              >
                                <div className="flex items-start justify-between gap-2">
                                  <div>
                                    <div className="flex flex-wrap items-center gap-2">
                                      <span className="rounded bg-raised px-1.5 py-0.5 text-[10px] font-medium text-accent-text">
                                        {entry.folderPath}
                                      </span>
                                      {entry.workspaceId && (
                                        <span className="rounded bg-control px-1.5 py-0.5 text-[10px] text-ink-secondary">
                                          WS: {data?.company.workspaces.find((w) => w.id === entry.workspaceId)?.name ?? entry.workspaceId}
                                        </span>
                                      )}
                                      {entry.teamId && (
                                        <span className="rounded bg-control px-1.5 py-0.5 text-[10px] text-ink-secondary">
                                          Time: {data?.company.teams.find((t) => t.id === entry.teamId)?.name ?? entry.teamId}
                                        </span>
                                      )}
                                      {entry.relativePath && (
                                        <span
                                          className="max-w-[240px] truncate text-[10px] text-ink-tertiary font-mono"
                                          title={entry.relativePath}
                                        >
                                          {entry.relativePath}
                                        </span>
                                      )}
                                    </div>
                                    <h4 className="mt-1 text-xs font-semibold text-ink">{entry.title}</h4>
                                  </div>
                                  <div className="flex items-center gap-1">
                                    <button
                                      type="button"
                                      onClick={() => startEditEntry(entry)}
                                      className="rounded p-1 text-ink-tertiary hover:bg-ink/[0.06] hover:text-ink"
                                      title="Editar registro"
                                      aria-label={`Editar ${entry.title}`}
                                    >
                                      <Pencil className="h-3.5 w-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => void handleDeletePmaria(entry.id)}
                                      className="rounded p-1 text-ink-tertiary hover:bg-danger/10 hover:text-danger"
                                      title="Remover registro"
                                      aria-label={`Remover ${entry.title}`}
                                    >
                                      <Trash2 className="h-3.5 w-3.5" />
                                    </button>
                                  </div>
                                </div>
                                <p className="mt-2 line-clamp-3 whitespace-pre-wrap text-[11px] text-ink-secondary">
                                  {entry.content}
                                </p>
                              </div>
                            ),
                          )
                        )}
                      </div>
                    </div>

                    <form
                      onSubmit={handleSavePmariaDoc}
                      className="space-y-3 rounded-xl border border-hairline bg-card p-4"
                    >
                      <div className="flex items-center justify-between">
                        <h3 className="text-xs font-semibold text-ink">
                          {docFolder === "01_Projetos" || docFolder.toLowerCase().includes("projetos")
                            ? "Novo Projeto (Google Drive & Banco)"
                            : "Novo Documento PMARIA"}
                        </h3>
                        {(pmariaKind === "COMPANY" ? data?.pmaria.driveUrl : data?.pmaria.personalDriveUrl) ? (
                          <span
                            className="text-[10px] text-accent-text font-mono truncate max-w-[200px]"
                            title={pmariaKind === "COMPANY" ? data?.pmaria.driveUrl : data?.pmaria.personalDriveUrl}
                          >
                            Drive API
                          </span>
                        ) : (pmariaKind === "COMPANY" ? data?.pmaria.companyRootPath : data?.pmaria.personalRootPath) ? (
                          <span
                            className="text-[10px] text-accent-text font-mono truncate max-w-[200px]"
                            title={pmariaKind === "COMPANY" ? data?.pmaria.companyRootPath : data?.pmaria.personalRootPath}
                          >
                            Pasta Local
                          </span>
                        ) : null}
                      </div>
                      <select
                        value={docFolder}
                        onChange={(e) => setDocFolder(e.target.value)}
                        className={inputClass}
                      >
                        {(data?.pmariaFolders ?? []).map((f) => (
                          <option key={f.path} value={f.path}>
                            {f.path} — {f.label}
                          </option>
                        ))}
                      </select>

                      {docFolder === "01_Projetos" || docFolder.toLowerCase().includes("projetos") ? (
                        <>
                          <input
                            required
                            value={docTitle}
                            onChange={(e) => setDocTitle(e.target.value)}
                            placeholder="Nome do Projeto (ex.: Campanha Black Friday)"
                            className={inputClass}
                          />
                          <input
                            value={docClient}
                            onChange={(e) => setDocClient(e.target.value)}
                            placeholder="Cliente ou Área (ex.: Objetiva Fotos, Muda Digital)"
                            className={inputClass}
                          />
                          <textarea
                            rows={3}
                            value={docContent}
                            onChange={(e) => setDocContent(e.target.value)}
                            placeholder="Descrição e briefing do projeto..."
                            className={inputClass}
                          />
                          <textarea
                            rows={3}
                            value={docObjectives}
                            onChange={(e) => setDocObjectives(e.target.value)}
                            placeholder="Objetivos (um por linha)"
                            className={inputClass}
                          />
                          <textarea
                            rows={3}
                            value={docDeliverables}
                            onChange={(e) => setDocDeliverables(e.target.value)}
                            placeholder="Entregáveis (um por linha)"
                            className={inputClass}
                          />
                        </>
                      ) : (
                        <>
                          <input
                            required
                            value={docTitle}
                            onChange={(e) => setDocTitle(e.target.value)}
                            placeholder="Título do documento"
                            className={inputClass}
                          />
                          <textarea
                            rows={6}
                            value={docContent}
                            onChange={(e) => setDocContent(e.target.value)}
                            placeholder="Conteúdo Markdown, playbook, regras ou memória corporativa..."
                            className={inputClass}
                          />
                        </>
                      )}

                      <input
                        value={docTags}
                        onChange={(e) => setDocTags(e.target.value)}
                        placeholder="Tags separadas por vírgula"
                        className={inputClass}
                      />
                      <div className="grid grid-cols-2 gap-2">
                        <select
                          value={docWorkspaceId}
                          onChange={(e) => setDocWorkspaceId(e.target.value)}
                          className={inputClass}
                        >
                          <option value="">Workspace: Todos</option>
                          {(data?.company.workspaces ?? []).map((w) => (
                            <option key={w.id} value={w.id}>
                              WS: {w.name}
                            </option>
                          ))}
                        </select>
                        <select
                          value={docTeamId}
                          onChange={(e) => setDocTeamId(e.target.value)}
                          className={inputClass}
                        >
                          <option value="">Time: Todos</option>
                          {(data?.company.teams ?? []).map((t) => (
                            <option key={t.id} value={t.id}>
                              Time: {t.name}
                            </option>
                          ))}
                        </select>
                      </div>
                      <button
                        type="submit"
                        disabled={savingDoc}
                        className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-accent px-3 py-2 text-xs font-semibold text-accent-ink hover:opacity-90 disabled:opacity-50"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        {docFolder === "01_Projetos" || docFolder.toLowerCase().includes("projetos")
                          ? "Criar Projeto no Google Drive & Banco"
                          : "Salvar no Brain PMARIA"}
                      </button>
                    </form>
                  </div>
                </div>
              )}

              {tab === "library" && (
                <div className="grid gap-4 lg:grid-cols-3">
                  <div className="space-y-2.5 lg:col-span-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="text-xs font-semibold text-ink">
                        Biblioteca Compartilhada ({data?.libraryItems?.length ?? 0} itens)
                      </h3>
                      <button
                        type="button"
                        onClick={() => void handleSeedLibrary()}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-hairline bg-control px-2.5 py-1.5 text-xs font-medium text-ink hover:bg-ink/[0.06]"
                      >
                        <Sparkles className="h-3.5 w-3.5 text-accent-text" />
                        Gerar Exemplos
                      </button>
                    </div>
                    {(data?.libraryItems ?? []).length === 0 ? (
                      <p className="rounded-xl border border-hairline bg-card p-6 text-center text-xs text-ink-secondary">
                        Nenhum item na biblioteca ainda.
                      </p>
                    ) : (
                      (data?.libraryItems ?? []).map((item) => (
                        <div key={item.id} className="rounded-xl border border-hairline bg-card p-3.5">
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <div>
                              <div className="flex items-center gap-2">
                                <span className="rounded bg-raised px-1.5 py-0.5 text-[10px] font-medium text-accent-text">
                                  {item.kind}
                                </span>
                                <span className="text-xs font-semibold text-ink">{item.title}</span>
                                <span className="text-[10px] text-ink-tertiary">usos: {item.usageCount}</span>
                              </div>
                              {item.description && (
                                <p className="mt-1 text-[11px] text-ink-secondary">{item.description}</p>
                              )}
                            </div>
                            <div className="flex flex-wrap items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => void handleApplyLibrary(item.id, "PMARIA")}
                                className="rounded-lg border border-hairline bg-control px-2.5 py-1 text-[11px] text-ink hover:bg-ink/[0.06]"
                              >
                                Salvar no PMARIA
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleApplyLibrary(item.id, "BOT")}
                                className="inline-flex items-center gap-1 rounded-lg bg-accent px-2.5 py-1 text-[11px] font-medium text-accent-ink hover:opacity-90"
                              >
                                <Send className="h-3 w-3" />
                                Enviar ao Bot
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingLibId(item.id);
                                  setLibKind(item.kind);
                                  setLibTitle(item.title);
                                  setLibDesc(item.description || "");
                                  setLibContent(item.content);
                                  setLibTags(item.tags.join(", "));
                                }}
                                className="rounded p-1 text-ink-tertiary hover:bg-ink/[0.06] hover:text-ink"
                                aria-label={`Editar ${item.title}`}
                                title="Editar"
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleDeleteLibrary(item.id)}
                                className="rounded p-1 text-ink-tertiary hover:bg-danger/10 hover:text-danger"
                                aria-label={`Remover ${item.title}`}
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>
                          <p className="mt-2 line-clamp-3 whitespace-pre-wrap text-[11px] text-ink-secondary">
                            {item.content}
                          </p>
                        </div>
                      ))
                    )}
                  </div>

                  <form
                    onSubmit={handleSaveLibrary}
                    className="space-y-3 rounded-xl border border-hairline bg-card p-4"
                  >
                    <div className="flex items-center justify-between">
                      <h3 className="text-xs font-semibold text-ink">
                        {editingLibId ? "Editar Skill / Playbook" : "Nova Skill / Playbook"}
                      </h3>
                      {editingLibId && (
                        <button
                          type="button"
                          onClick={() => {
                            setEditingLibId(null);
                            setLibTitle("");
                            setLibDesc("");
                            setLibContent("");
                            setLibTags("");
                          }}
                          className="text-[11px] text-ink-secondary hover:text-ink"
                        >
                          Cancelar
                        </button>
                      )}
                    </div>
                    <select
                      value={libKind}
                      onChange={(e) => setLibKind(e.target.value as LibraryItem["kind"])}
                      className={inputClass}
                    >
                      <option value="SKILL">Skill</option>
                      <option value="PLAYBOOK">Playbook</option>
                      <option value="ROUTINE_TEMPLATE">Template de Rotina</option>
                    </select>
                    <input
                      required
                      value={libTitle}
                      onChange={(e) => setLibTitle(e.target.value)}
                      placeholder="Título"
                      className={inputClass}
                    />
                    <input
                      value={libDesc}
                      onChange={(e) => setLibDesc(e.target.value)}
                      placeholder="Descrição curta"
                      className={inputClass}
                    />
                    <textarea
                      required
                      rows={5}
                      value={libContent}
                      onChange={(e) => setLibContent(e.target.value)}
                      placeholder="Instruções, passos ou prompt reutilizável..."
                      className={inputClass}
                    />
                    <input
                      value={libTags}
                      onChange={(e) => setLibTags(e.target.value)}
                      placeholder="Tags (separadas por vírgula)"
                      className={inputClass}
                    />
                    <button
                      type="submit"
                      disabled={savingLib}
                      className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-accent px-3 py-2 text-xs font-semibold text-accent-ink hover:opacity-90 disabled:opacity-50"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      {editingLibId ? "Salvar Alterações" : "Salvar na Biblioteca"}
                    </button>
                  </form>
                </div>
              )}

              {tab === "watchers" && (
                <div className="grid gap-4 lg:grid-cols-3">
                  <div className="space-y-2.5 lg:col-span-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="text-xs font-semibold text-ink">
                        Vigias & Rotinas 24/7 ({data?.watchers?.length ?? 0})
                      </h3>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[10px] font-medium ${
                          data?.scheduler?.running
                            ? "bg-success/15 text-success"
                            : "bg-control text-ink-tertiary"
                        }`}
                      >
                        {data?.scheduler?.running
                          ? `Scheduler 24/7 ativo (a cada ${data.scheduler.intervalSeconds}s)`
                          : "Scheduler offline"}
                      </span>
                    </div>
                    {(data?.watchers ?? []).length === 0 ? (
                      <p className="rounded-xl border border-hairline bg-card p-6 text-center text-xs text-ink-secondary">
                        Nenhum vigia configurado ainda.
                      </p>
                    ) : (
                      (data?.watchers ?? []).map((w) => (
                        <div key={w.id} className="rounded-xl border border-hairline bg-card p-3.5">
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <div>
                              <div className="flex items-center gap-2">
                                <span
                                  className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                                    w.isActive
                                      ? "bg-success/15 text-success"
                                      : "bg-control text-ink-tertiary"
                                  }`}
                                >
                                  {w.isActive ? "ATIVO" : "PAUSADO"}
                                </span>
                                <span className="text-xs font-semibold text-ink">{w.name}</span>
                                <span className="text-[10px] text-ink-tertiary">
                                  a cada {w.intervalMinutes} min · {w.botName}
                                </span>
                              </div>
                              <p className="mt-1 text-[11px] text-ink-secondary">{w.objective}</p>
                              <p className="mt-1 text-[10px] text-ink-tertiary">
                                Pasta: {w.pmariaFolder} · Execuções: {w.runCount} · Último status: {w.lastStatus}
                                {w.lastSummary ? ` (${w.lastSummary})` : ""}
                              </p>
                            </div>
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => void handleRunWatcher(w.id)}
                                disabled={runningWatchId === w.id}
                                className="inline-flex items-center gap-1 rounded-lg bg-accent px-2.5 py-1.5 text-[11px] font-medium text-accent-ink hover:opacity-90 disabled:opacity-50"
                              >
                                {runningWatchId === w.id ? (
                                  <Loader2 className="h-3 w-3 animate-spin" />
                                ) : (
                                  <Play className="h-3 w-3" />
                                )}
                                Executar Agora
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleToggleWatcher(w.id, !w.isActive)}
                                className="inline-flex items-center gap-1 rounded-lg border border-hairline bg-control px-2.5 py-1.5 text-[11px] text-ink hover:bg-ink/[0.06]"
                              >
                                {w.isActive ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />}
                                {w.isActive ? "Pausar" : "Ativar"}
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleDeleteWatcher(w.id)}
                                className="rounded p-1.5 text-ink-tertiary hover:bg-danger/10 hover:text-danger"
                                aria-label={`Remover ${w.name}`}
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>
                        </div>
                      ))
                    )}
                  </div>

                  <form
                    onSubmit={handleCreateWatcher}
                    className="space-y-3 rounded-xl border border-hairline bg-card p-4"
                  >
                    <h3 className="text-xs font-semibold text-ink">Novo Vigia 24/7</h3>
                    <input
                      required
                      value={watchName}
                      onChange={(e) => setWatchName(e.target.value)}
                      placeholder="Nome do vigia"
                      className={inputClass}
                    />
                    <select
                      value={watchBotId}
                      onChange={(e) => setWatchBotId(e.target.value)}
                      className={inputClass}
                    >
                      <option value="">Bot padrão do MudaBot</option>
                      {availableBots.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.name}
                        </option>
                      ))}
                    </select>
                    <select
                      value={watchFolder}
                      onChange={(e) => setWatchFolder(e.target.value)}
                      className={inputClass}
                    >
                      {(data?.pmariaFolders ?? []).map((f) => (
                        <option key={f.path} value={f.path}>
                          {f.path} — {f.label}
                        </option>
                      ))}
                    </select>
                    <input
                      type="number"
                      min={5}
                      max={10080}
                      value={watchInterval}
                      onChange={(e) => setWatchInterval(e.target.value)}
                      placeholder="Intervalo (minutos)"
                      className={inputClass}
                    />
                    <textarea
                      required
                      rows={4}
                      value={watchObjective}
                      onChange={(e) => setWatchObjective(e.target.value)}
                      placeholder="O que o vigia deve verificar e reportar..."
                      className={inputClass}
                    />
                    <button
                      type="submit"
                      disabled={savingWatch}
                      className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-accent px-3 py-2 text-xs font-semibold text-accent-ink hover:opacity-90 disabled:opacity-50"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Criar Vigia 24/7
                    </button>
                  </form>
                </div>
              )}

              {tab === "vault" && (
                <div className="grid gap-4 lg:grid-cols-3">
                  <div className="space-y-2.5 lg:col-span-2">
                    <h3 className="text-xs font-semibold text-ink">
                      Segredos Criptografados (AES-256-GCM · Abertura Break-Glass)
                    </h3>
                    {(data?.vaultSecrets ?? []).length === 0 ? (
                      <p className="rounded-xl border border-hairline bg-card p-6 text-center text-xs text-ink-secondary">
                        Nenhum segredo cadastrado no Cofre ainda.
                      </p>
                    ) : (
                      (data?.vaultSecrets ?? []).map((sec) => (
                        <div
                          key={sec.id}
                          className="rounded-xl border border-hairline bg-card p-3.5"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div>
                              <div className="flex items-center gap-2">
                                <span className="text-xs font-semibold text-ink">{sec.name}</span>
                                <span className="rounded bg-control px-1.5 py-0.5 text-[10px] text-ink-secondary">
                                  {sec.category}
                                </span>
                              </div>
                              <p className="mt-1 font-mono text-[11px] text-accent-text">
                                {revealedMap[sec.id] ? revealedMap[sec.id] : sec.maskedPreview}
                              </p>
                              <p className="mt-0.5 text-[10px] text-ink-tertiary">
                                Aberturas break-glass: {sec.revealCount}
                              </p>
                            </div>
                            <div className="flex items-center gap-1.5">
                              {revealedMap[sec.id] ? (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setRevealedMap((prev) => {
                                      const next = { ...prev };
                                      delete next[sec.id];
                                      return next;
                                    })
                                  }
                                  className="inline-flex items-center gap-1 rounded-lg border border-hairline bg-control px-2.5 py-1.5 text-[11px] text-ink hover:bg-ink/[0.06]"
                                >
                                  <EyeOff className="h-3.5 w-3.5" />
                                  Ocultar
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setRevealId(sec.id);
                                    setRevealJustification("");
                                  }}
                                  className="inline-flex items-center gap-1 rounded-lg border border-warning/30 bg-warning/10 px-2.5 py-1.5 text-[11px] font-medium text-warning hover:bg-warning/20"
                                >
                                  <Eye className="h-3.5 w-3.5" />
                                  Break-Glass
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => void handleDeleteSecret(sec.id)}
                                className="rounded-lg p-1.5 text-ink-tertiary hover:bg-danger/10 hover:text-danger"
                                aria-label={`Excluir ${sec.name}`}
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>

                          {revealId === sec.id && (
                            <form
                              onSubmit={handleBreakGlassReveal}
                              className="mt-3 space-y-2 rounded-lg border border-warning/30 bg-warning/10 p-3"
                            >
                              <p className="flex items-center gap-1.5 text-[11px] font-medium text-warning">
                                <ShieldAlert className="h-3.5 w-3.5" />
                                Abertura Auditada — Justificativa obrigatória (registrada como CRÍTICA)
                              </p>
                              <div className="flex gap-2">
                                <input
                                  required
                                  minLength={5}
                                  value={revealJustification}
                                  onChange={(e) => setRevealJustification(e.target.value)}
                                  placeholder="Ex.: Rotação de credencial do webhook de produção"
                                  className={inputClass}
                                />
                                <button
                                  type="submit"
                                  className="rounded-lg bg-warning px-3 py-1.5 text-xs font-semibold text-warning-ink hover:opacity-90"
                                >
                                  Confirmar
                                </button>
                              </div>
                            </form>
                          )}
                        </div>
                      ))
                    )}
                  </div>

                  <form
                    onSubmit={handleCreateSecret}
                    className="space-y-3 rounded-xl border border-hairline bg-card p-4"
                  >
                    <h3 className="text-xs font-semibold text-ink">Novo Segredo no Cofre</h3>
                    <input
                      required
                      value={secretName}
                      onChange={(e) => setSecretName(e.target.value)}
                      placeholder="Nome (ex.: OpenRouter API Key)"
                      className={inputClass}
                    />
                    <select
                      value={secretCategory}
                      onChange={(e) => setSecretCategory(e.target.value as PublicVaultSecret["category"])}
                      className={inputClass}
                    >
                      <option value="LLM">LLM / Provedor de IA</option>
                      <option value="APP">App / Conector</option>
                      <option value="MCP">Token MCP</option>
                      <option value="WEBHOOK">Webhook</option>
                      <option value="CORPORATE">Credencial Corporativa</option>
                    </select>
                    <input
                      value={secretProvider}
                      onChange={(e) => setSecretProvider(e.target.value)}
                      placeholder="Slug do provedor (ex.: google-drive, openrouter, whatsapp)"
                      className={inputClass}
                    />
                    <textarea
                      required
                      rows={3}
                      value={secretValue}
                      onChange={(e) => setSecretValue(e.target.value)}
                      placeholder="Valor do segredo ou JSON completo (criptografado em AES-256-GCM)"
                      className={inputClass}
                    />
                    <button
                      type="submit"
                      disabled={savingSecret}
                      className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-accent px-3 py-2 text-xs font-semibold text-accent-ink hover:opacity-90 disabled:opacity-50"
                    >
                      <Lock className="h-3.5 w-3.5" />
                      Criptografar & Salvar
                    </button>
                  </form>
                </div>
              )}

              {tab === "company" && (
                <div className="space-y-4">
                  {/* Multi-Tenant & PostgreSQL Bar */}
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-hairline bg-card p-3.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-semibold text-ink">Empresa (Tenant):</span>
                      <select
                        value={data?.tenants?.activeTenantId ?? "default"}
                        onChange={(e) => void handleTenantAction({ id: e.target.value })}
                        className="rounded-lg border border-hairline bg-inset px-2.5 py-1.5 text-xs text-ink"
                      >
                        {(data?.tenants?.tenants ?? []).map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.name} ({t.plan})
                          </option>
                        ))}
                      </select>
                      <input
                        value={newTenantName}
                        onChange={(e) => setNewTenantName(e.target.value)}
                        placeholder="Nova empresa (tenant)..."
                        className="w-44 rounded-lg border border-hairline bg-inset px-2.5 py-1.5 text-xs text-ink placeholder:text-ink-tertiary"
                      />
                      <button
                        type="button"
                        disabled={!newTenantName.trim()}
                        onClick={() => void handleTenantAction({ name: newTenantName.trim() })}
                        className="rounded-lg bg-control px-2.5 py-1.5 text-xs font-medium text-ink hover:bg-ink/[0.06] disabled:opacity-40"
                      >
                        Criar Tenant
                      </button>
                    </div>

                    <div className="flex items-center gap-2">
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[10px] font-medium ${
                          data?.postgres?.connected
                            ? "bg-success/15 text-success"
                            : data?.postgres?.configured
                              ? "bg-warning/15 text-warning"
                              : "bg-control text-ink-tertiary"
                        }`}
                      >
                        {data?.postgres?.connected
                          ? "PostgreSQL sincronizado"
                          : data?.postgres?.configured
                            ? "PostgreSQL configurado"
                            : "Modo Local"}
                      </span>
                      <button
                        type="button"
                        onClick={() => void handleSyncPostgres()}
                        disabled={syncingPg || !data?.postgres?.configured}
                        className="inline-flex items-center gap-1 rounded-lg border border-hairline bg-control px-2.5 py-1.5 text-xs text-ink hover:bg-ink/[0.06] disabled:opacity-40"
                      >
                        {syncingPg && <Loader2 className="h-3 w-3 animate-spin" />}
                        Sincronizar PostgreSQL
                      </button>
                    </div>
                  </div>

                <div className="grid gap-4 lg:grid-cols-2">
                  <form
                    onSubmit={handleSaveCompany}
                    className="space-y-3 rounded-xl border border-hairline bg-card p-4"
                  >
                    <h3 className="text-xs font-semibold text-ink">Perfil Corporativo & Governança</h3>
                    <input
                      value={companyName}
                      onChange={(e) => setCompanyName(e.target.value)}
                      placeholder="Nome da Empresa"
                      className={inputClass}
                    />
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        value={companyCnpj}
                        onChange={(e) => setCompanyCnpj(e.target.value)}
                        placeholder="CNPJ"
                        className={inputClass}
                      />
                      <input
                        value={companyIndustry}
                        onChange={(e) => setCompanyIndustry(e.target.value)}
                        placeholder="Setor"
                        className={inputClass}
                      />
                    </div>
                    <input
                      type="number"
                      value={companyBudget}
                      onChange={(e) => setCompanyBudget(e.target.value)}
                      placeholder="Limite Mensal de Créditos"
                      className={inputClass}
                    />
                    <textarea
                      rows={3}
                      value={companyPrivacy}
                      onChange={(e) => setCompanyPrivacy(e.target.value)}
                      placeholder="Política de Privacidade e Governança de IA"
                      className={inputClass}
                    />
                    <button
                      type="submit"
                      className="rounded-lg bg-accent px-4 py-2 text-xs font-semibold text-accent-ink hover:opacity-90"
                    >
                      Salvar Perfil da Empresa
                    </button>
                  </form>

                  <div className="space-y-4">
                    <div className="space-y-2 rounded-xl border border-hairline bg-card p-4">
                      <h3 className="text-xs font-semibold text-ink">Times ({data?.company.teams.length ?? 0})</h3>
                      <div className="space-y-2">
                        {(data?.company.teams ?? []).map((t) => {
                          const selectedIds = t.allowedBotIds ?? [];
                          const selectedBots = availableBots.filter((b) => selectedIds.includes(b.id));
                          const unselectedBots = availableBots.filter((b) => !selectedIds.includes(b.id));
                          return (
                            <div key={t.id} className="space-y-1.5 rounded-lg bg-inset px-3 py-2 text-xs">
                              <div className="flex items-center justify-between gap-2">
                                <div>
                                  <span className="font-medium text-ink">{t.name}</span>
                                  <span className="ml-2 text-ink-secondary">· {t.lead}</span>
                                </div>
                                <div className="flex items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditingTeamId(t.id);
                                      setNewTeamName(t.name);
                                      setNewTeamLead(t.lead);
                                    }}
                                    className="rounded p-1 text-ink-tertiary hover:bg-ink/[0.06] hover:text-ink"
                                    title="Editar time"
                                  >
                                    <Pencil className="h-3 w-3" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => void handleDeleteTeam(t.id)}
                                    className="rounded p-1 text-ink-tertiary hover:bg-danger/10 hover:text-danger"
                                    title="Apagar time"
                                  >
                                    <Trash2 className="h-3 w-3" />
                                  </button>
                                </div>
                              </div>
                              {availableBots.length > 0 && (
                                <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                                  {selectedBots.length === 0 ? (
                                    <span className="text-[10px] text-ink-tertiary">
                                      Todos os agentes liberados
                                    </span>
                                  ) : (
                                    selectedBots.map((b) => (
                                      <button
                                        key={b.id}
                                        type="button"
                                        onClick={() => void handleToggleTeamBot(t.id, b.id)}
                                        title={`Remover ${b.name} do time`}
                                        className="inline-flex items-center gap-1 rounded bg-accent px-1.5 py-0.5 text-[10px] font-medium text-accent-ink hover:opacity-85"
                                      >
                                        {b.name} ×
                                      </button>
                                    ))
                                  )}
                                  {unselectedBots.length > 0 && (
                                    <select
                                      aria-label={`Incluir agente em ${t.name}`}
                                      value=""
                                      onChange={(e) => {
                                        if (e.target.value) void handleToggleTeamBot(t.id, e.target.value);
                                      }}
                                      className="rounded border border-hairline bg-control px-1.5 py-0.5 text-[10px] text-ink"
                                    >
                                      <option value="">+ Incluir agente...</option>
                                      {unselectedBots.map((b) => (
                                        <option key={b.id} value={b.id}>
                                          {b.name}
                                        </option>
                                      ))}
                                    </select>
                                  )}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                      <form onSubmit={handleAddTeam} className="flex flex-wrap gap-2 pt-1">
                        <input
                          value={newTeamName}
                          onChange={(e) => setNewTeamName(e.target.value)}
                          placeholder={editingTeamId ? "Editar nome do time" : "Novo time"}
                          className="flex-1 rounded-lg border border-hairline bg-inset px-2.5 py-1.5 text-xs text-ink placeholder:text-ink-tertiary outline-none focus:border-focus"
                        />
                        <input
                          value={newTeamLead}
                          onChange={(e) => setNewTeamLead(e.target.value)}
                          placeholder="Líder"
                          className="w-32 rounded-lg border border-hairline bg-inset px-2.5 py-1.5 text-xs text-ink placeholder:text-ink-tertiary outline-none focus:border-focus"
                        />
                        <button type="submit" className="rounded-lg bg-control px-3 py-1.5 text-xs font-medium text-ink hover:bg-ink/[0.06]">
                          {editingTeamId ? "Salvar" : "Adicionar"}
                        </button>
                        {editingTeamId && (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingTeamId(null);
                              setNewTeamName("");
                              setNewTeamLead("");
                            }}
                            className="rounded-lg px-2 py-1.5 text-xs text-ink-secondary hover:text-ink"
                          >
                            Cancelar
                          </button>
                        )}
                      </form>
                    </div>

                    <div className="space-y-2 rounded-xl border border-hairline bg-card p-4">
                      <h3 className="text-xs font-semibold text-ink">Workspaces ({data?.company.workspaces.length ?? 0})</h3>
                      <div className="space-y-1.5">
                        {(data?.company.workspaces ?? []).map((w) => {
                          const linkedTeamIds = w.teamIds?.length ? w.teamIds : w.teamId ? [w.teamId] : [];
                          const linkedTeams = (data?.company.teams ?? []).filter((t) => linkedTeamIds.includes(t.id));
                          const wsBotIds = new Set<string>();
                          let hasUnrestricted = linkedTeams.length === 0;
                          for (const lt of linkedTeams) {
                            if (!lt.allowedBotIds?.length) hasUnrestricted = true;
                            else lt.allowedBotIds.forEach((id) => wsBotIds.add(id));
                          }
                          const wsBots = hasUnrestricted
                            ? availableBots
                            : availableBots.filter((b) => wsBotIds.has(b.id));
                          return (
                            <div key={w.id} className="flex items-start justify-between gap-2 rounded-lg bg-inset px-3 py-2 text-xs">
                              <div className="min-w-0 space-y-1">
                                <p className="font-medium text-ink">{w.name}</p>
                                {w.description && <p className="text-[11px] text-ink-secondary">{w.description}</p>}
                                {w.instructions && (
                                  <p className="line-clamp-2 text-[10px] text-ink-tertiary">
                                    Instruções: {w.instructions}
                                  </p>
                                )}
                                <div className="flex flex-wrap items-center gap-1 pt-0.5 text-[10px]">
                                  <span className="text-ink-tertiary">Times:</span>
                                  {linkedTeams.length === 0 ? (
                                    <span className="text-ink-secondary">Todos</span>
                                  ) : (
                                    linkedTeams.map((lt) => (
                                      <span key={lt.id} className="rounded bg-raised px-1.5 py-0.5 text-accent-text">
                                        {lt.name}
                                      </span>
                                    ))
                                  )}
                                  <span className="ml-1 text-ink-tertiary">
                                    · Agentes ({hasUnrestricted ? "todos" : wsBots.length}):
                                  </span>
                                  {!hasUnrestricted && wsBots.map((b) => (
                                    <span key={b.id} className="rounded bg-control px-1.5 py-0.5 text-ink-secondary">
                                      {b.name}
                                    </span>
                                  ))}
                                </div>
                              </div>
                              <div className="flex shrink-0 items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingWsId(w.id);
                                    setNewWsName(w.name);
                                    setNewWsDesc(w.description || "");
                                    setNewWsInstructions(w.instructions || "");
                                    setNewWsTeamIds(linkedTeamIds);
                                  }}
                                  className="rounded p-1 text-ink-tertiary hover:bg-ink/[0.06] hover:text-ink"
                                  title="Editar workspace"
                                >
                                  <Pencil className="h-3 w-3" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void handleDeleteWorkspace(w.id)}
                                  className="rounded p-1 text-ink-tertiary hover:bg-danger/10 hover:text-danger"
                                  title="Apagar workspace"
                                >
                                  <Trash2 className="h-3 w-3" />
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                      <form onSubmit={handleAddWorkspace} className="space-y-2 pt-1">
                        <div className="flex gap-2">
                          <input
                            value={newWsName}
                            onChange={(e) => setNewWsName(e.target.value)}
                            placeholder={editingWsId ? "Editar nome do workspace" : "Novo workspace"}
                            className="flex-1 rounded-lg border border-hairline bg-inset px-2.5 py-1.5 text-xs text-ink placeholder:text-ink-tertiary outline-none focus:border-focus"
                          />
                          <input
                            value={newWsDesc}
                            onChange={(e) => setNewWsDesc(e.target.value)}
                            placeholder="Descrição"
                            className="flex-1 rounded-lg border border-hairline bg-inset px-2.5 py-1.5 text-xs text-ink placeholder:text-ink-tertiary outline-none focus:border-focus"
                          />
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          {newWsTeamIds.map((tid) => {
                            const t = data?.company.teams.find((x) => x.id === tid);
                            if (!t) return null;
                            return (
                              <button
                                key={tid}
                                type="button"
                                onClick={() => setNewWsTeamIds((prev) => prev.filter((x) => x !== tid))}
                                className="inline-flex items-center gap-1 rounded bg-accent px-1.5 py-0.5 text-[10px] font-medium text-accent-ink"
                              >
                                {t.name} ×
                              </button>
                            );
                          })}
                          <select
                            aria-label="Vincular time ao workspace"
                            value=""
                            onChange={(e) => {
                              const val = e.target.value;
                              if (val && !newWsTeamIds.includes(val)) {
                                setNewWsTeamIds((prev) => [...prev, val]);
                              }
                            }}
                            className="rounded-lg border border-hairline bg-control px-2 py-1 text-[11px] text-ink"
                          >
                            <option value="">+ Vincular time...</option>
                            {(data?.company.teams ?? [])
                              .filter((t) => !newWsTeamIds.includes(t.id))
                              .map((t) => (
                                <option key={t.id} value={t.id}>
                                  {t.name}
                                </option>
                              ))}
                          </select>
                        </div>
                        <div className="flex gap-2">
                          <input
                            value={newWsInstructions}
                            onChange={(e) => setNewWsInstructions(e.target.value)}
                            placeholder="Instruções globais do workspace (opcional)"
                            className="flex-1 rounded-lg border border-hairline bg-inset px-2.5 py-1.5 text-xs text-ink placeholder:text-ink-tertiary outline-none focus:border-focus"
                          />
                          <button type="submit" className="rounded-lg bg-control px-3 py-1.5 text-xs font-medium text-ink hover:bg-ink/[0.06]">
                            {editingWsId ? "Salvar" : "Criar"}
                          </button>
                          {editingWsId && (
                            <button
                              type="button"
                              onClick={() => {
                                setEditingWsId(null);
                                setNewWsName("");
                                setNewWsDesc("");
                                setNewWsInstructions("");
                                setNewWsTeamIds([]);
                              }}
                              className="rounded-lg px-2 py-1.5 text-xs text-ink-secondary hover:text-ink"
                            >
                              Cancelar
                            </button>
                          )}
                        </div>
                      </form>
                    </div>

                    <div className="space-y-2 rounded-xl border border-hairline bg-card p-4">
                      <h3 className="text-xs font-semibold text-ink">Colaboradores & RBAC ({data?.company.members?.length ?? 0})</h3>
                      <div className="space-y-1.5">
                        {(data?.company.members ?? []).map((m) => {
                          const teamName = data?.company.teams.find((t) => t.id === m.teamId)?.name;
                          return (
                            <div key={m.id} className="flex items-center justify-between rounded-lg bg-inset px-3 py-2 text-xs">
                              <span>
                                <strong className="text-ink">{m.name}</strong>
                                <span className="ml-2 text-ink-secondary">{m.email}</span>
                                {teamName && (
                                  <span className="ml-2 rounded bg-control px-1.5 py-0.5 text-[10px] text-ink-secondary">
                                    {teamName}
                                  </span>
                                )}
                              </span>
                              <span className="rounded bg-raised px-1.5 py-0.5 text-[10px] font-semibold text-accent-text">
                                {m.role}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                      <form onSubmit={handleAddMember} className="flex flex-wrap gap-2 pt-1">
                        <input
                          value={newMemberName}
                          onChange={(e) => setNewMemberName(e.target.value)}
                          placeholder="Nome"
                          className="flex-1 rounded-lg border border-hairline bg-inset px-2.5 py-1.5 text-xs text-ink placeholder:text-ink-tertiary"
                        />
                        <input
                          value={newMemberEmail}
                          onChange={(e) => setNewMemberEmail(e.target.value)}
                          placeholder="E-mail"
                          className="flex-1 rounded-lg border border-hairline bg-inset px-2.5 py-1.5 text-xs text-ink placeholder:text-ink-tertiary"
                        />
                        <select
                          value={newMemberTeamId}
                          onChange={(e) => setNewMemberTeamId(e.target.value)}
                          className="rounded-lg border border-hairline bg-inset px-2 py-1.5 text-xs text-ink"
                        >
                          <option value="">Sem time</option>
                          {(data?.company.teams ?? []).map((t) => (
                            <option key={t.id} value={t.id}>
                              {t.name}
                            </option>
                          ))}
                        </select>
                        <select
                          value={newMemberRole}
                          onChange={(e) => setNewMemberRole(e.target.value)}
                          className="rounded-lg border border-hairline bg-inset px-2 py-1.5 text-xs text-ink"
                        >
                          <option value="OWNER">OWNER</option>
                          <option value="ADMIN">ADMIN</option>
                          <option value="MEMBER">MEMBER</option>
                          <option value="AUDITOR">AUDITOR</option>
                        </select>
                        <button type="submit" className="rounded-lg bg-control px-3 py-1.5 text-xs font-medium text-ink hover:bg-ink/[0.06]">
                          Convidar
                        </button>
                      </form>
                    </div>
                  </div>
                </div>
                </div>
              )}

              {tab === "labs" && (
                <MudaOSLabsPanel
                  workspaces={data?.company.workspaces ?? []}
                  activeWorkspaceId={data?.company.activeWorkspaceId}
                />
              )}
              {tab === "support" && (
                <MudaOSSupportPanel
                  isSuperAdmin={authUser?.role === "SUPER_ADMIN"}
                  userName={authUser?.name}
                  userEmail={authUser?.email}
                  workspaceName={
                    data?.company.workspaces.find((w) => w.id === data?.company.activeWorkspaceId)?.name
                  }
                  onCallStatusChange={() => void checkSupportCalls()}
                />
              )}
              {callingSupportTicket && tab !== "support" && (
                <div className="fixed bottom-5 right-5 z-50 max-w-sm rounded-2xl border border-warning/50 bg-card p-4 shadow-2xl space-y-2.5">
                  <div className="flex items-center gap-2 text-xs font-semibold text-warning">
                    <LifeBuoy className="h-4 w-4 animate-bounce" />
                    Suporte Técnico chamando você!
                  </div>
                  <p className="text-xs text-ink-secondary">
                    O Super-Admin / Suporte Técnico solicitou sua atenção no chamado:{" "}
                    <strong className="text-ink">{callingSupportTicket.title}</strong>
                  </p>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setTab("support");
                      }}
                      className="cursor-pointer rounded-xl bg-accent px-3 py-1.5 text-xs font-medium text-accent-ink transition hover:opacity-90"
                    >
                      Abrir Chat do Suporte
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await serverFetch(`/api/mudaos/support/tickets/${callingSupportTicket.id}/call`, {
                          method: "POST",
                          headers: { "Content-Type": "application/json" },
                          body: JSON.stringify({ calling: false }),
                        });
                        setCallingSupportTicket(null);
                      }}
                      className="cursor-pointer rounded-xl border border-hairline bg-inset px-3 py-1.5 text-xs text-ink-secondary hover:text-ink transition"
                    >
                      Dispensar
                    </button>
                  </div>
                </div>
              )}

              {tab === "omnichannel" && <MudaOSOmnichannelPanel userName={authUser?.name} />}
              {tab === "growth" && <MudaOSGrowthHubPanel userEmail={authUser?.email} />}
              {tab === "local-nodes" && <MudaOSLocalNodesPanel mudaFetch={mudaFetch} />}

              {tab === "saas" && authUser?.role === "SUPER_ADMIN" && (
                <div className="space-y-5">
                  <MudaOSSaasSettingsPanel />
                  <div className="rounded-2xl border border-hairline bg-card p-5 space-y-3">
                    <h3 className="text-sm font-semibold text-ink">Template ZIP do Br[AI]n (PMARIA)</h3>
                    <p className="text-xs text-ink-secondary">
                      Suba o arquivo <code>.zip</code> padrão do Br[AI]n. Ao clicar em &ldquo;Inicializar Br[AI]n Padrão&rdquo; no PMARIA, o sistema descompactará este ZIP na pasta do Google Drive e sincronizará automaticamente.
                    </p>
                    <input
                      type="file"
                      accept=".zip"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (!file) return;
                        const reader = new FileReader();
                        reader.onload = async () => {
                          const base64 = typeof reader.result === "string" ? reader.result : "";
                          const res = await serverFetch("/api/mudaos/saas/brain-zip", {
                            method: "POST",
                            headers: { "Content-Type": "application/json" },
                            body: JSON.stringify({ fileName: file.name, base64 }),
                          });
                          if (res.ok) {
                            setNotice(`Template "${file.name}" salvo com sucesso!`);
                          } else {
                            setError("Erro ao enviar o arquivo ZIP do Br[AI]n.");
                          }
                        };
                        reader.readAsDataURL(file);
                      }}
                      className="block w-full text-xs text-ink-secondary file:mr-3 file:rounded-lg file:border file:border-hairline file:bg-inset file:px-3 file:py-1.5 file:text-xs file:font-medium file:text-ink"
                    />
                  </div>
                </div>
              )}

              {tab === "audit" && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-semibold text-ink">
                      Trilha de Auditoria Imutável (NDJSON · últimos {data?.auditLogs.length ?? 0} eventos)
                    </h3>
                    <a
                      href="/api/mudaos/audit/csv"
                      download="mudaos-audit.csv"
                      className="inline-flex items-center gap-1.5 rounded-lg border border-hairline bg-control px-3 py-1.5 text-xs font-medium text-ink hover:bg-ink/[0.06]"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Exportar CSV
                    </a>
                  </div>

                  <div className="space-y-1.5">
                    {(data?.auditLogs ?? []).length === 0 ? (
                      <p className="rounded-xl border border-hairline bg-card p-6 text-center text-xs text-ink-secondary">
                        Nenhum evento auditado ainda.
                      </p>
                    ) : (
                      (data?.auditLogs ?? []).map((log) => (
                        <div
                          key={log.id}
                          className="flex flex-wrap items-start justify-between gap-2 rounded-xl border border-hairline bg-card px-3.5 py-2.5 text-xs"
                        >
                          <div className="space-y-0.5">
                            <div className="flex items-center gap-2">
                              <span
                                className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                                  log.severity === "CRITICAL"
                                    ? "bg-danger/15 text-danger"
                                    : log.severity === "SENSITIVE"
                                      ? "bg-warning/15 text-warning"
                                      : "bg-success/15 text-success"
                                }`}
                              >
                                {log.severity}
                              </span>
                              <span className="font-mono text-[11px] text-ink">{log.action}</span>
                              <span className="text-[11px] text-ink-secondary">por {log.actor}</span>
                            </div>
                            <p className="text-[11px] text-ink-secondary">{log.detail}</p>
                            {log.justification && (
                              <p className="text-[11px] text-warning">
                                Justificativa Break-Glass: “{log.justification}”
                              </p>
                            )}
                          </div>
                          <span className="font-mono text-[10px] text-ink-tertiary">
                            {new Date(log.timestamp).toLocaleString("pt-BR")}
                          </span>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>
    </main>
  );
}
