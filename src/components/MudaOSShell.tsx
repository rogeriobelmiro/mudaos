"use client";

import { useEffect, useState } from "react";
import {
  BookOpen,
  Bot,
  Building2,
  Coins,
  Command,
  Cpu,
  Database,
  FolderKanban,
  Lock,
  LogOut,
  MessageSquare,
  Plug,
  Plus,
  Search,
  ShieldCheck,
  Sparkles,
  Workflow,
} from "lucide-react";
import type { BootstrapData, NavSection } from "@/types/mudaos";
import { ModalDialog } from "@/components/ui/ModalDialog";
import { ThemeToggle } from "@/components/ui/ThemeToggle";
import { ChatView } from "@/components/views/ChatView";
import { ProjectsView } from "@/components/views/ProjectsView";
import { BrainDriveView } from "@/components/views/BrainDriveView";
import { AgentsView } from "@/components/views/AgentsView";
import { MausBotView } from "@/components/views/MausBotView";
import { WorkflowsView } from "@/components/views/WorkflowsView";
import { LibraryView } from "@/components/views/LibraryView";
import { AppsView } from "@/components/views/AppsView";
import { VaultView } from "@/components/views/VaultView";
import { CompanyView } from "@/components/views/CompanyView";
import { AuditView } from "@/components/views/AuditView";

interface MudaOSShellProps {
  data: BootstrapData;
  onRefresh: () => Promise<void>;
  onLoggedOut: () => void;
}

const NAV_GROUPS: Array<{
  title: string;
  items: Array<{
    id: NavSection;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }>;
}> = [
  {
    title: "Operação",
    items: [
      { id: "chat", label: "Chat & @Agentes", icon: MessageSquare },
      { id: "projects", label: "Workspaces & Projetos", icon: FolderKanban },
      { id: "brain", label: "Brain & Drive PMARIA", icon: Database },
    ],
  },
  {
    title: "Autonomia & Equipe",
    items: [
      { id: "agents", label: "Agentes Autônomos", icon: Bot },
      { id: "mausbot", label: "OpenMausBot", icon: Cpu },
      { id: "workflows", label: "Fluxos & Vigias 24/7", icon: Workflow },
      { id: "library", label: "Biblioteca & Skills", icon: BookOpen },
    ],
  },
  {
    title: "Plataforma & Governança",
    items: [
      { id: "apps", label: "Apps & MCP", icon: Plug },
      { id: "vault", label: "Cofre (AES-256)", icon: Lock },
      { id: "company", label: "Empresa & Equipe", icon: Building2 },
      { id: "audit", label: "Auditoria & Créditos", icon: ShieldCheck },
    ],
  },
];

export function MudaOSShell({
  data,
  onRefresh,
  onLoggedOut,
}: MudaOSShellProps) {
  const [activeNav, setActiveNav] = useState<NavSection>("chat");
  const [activeWorkspaceId, setActiveWorkspaceId] = useState<string>(
    data.workspaces[0]?.id ?? ""
  );
  const [activeProjectId, setActiveProjectId] = useState<string | null>(null);
  const [activeAgentId, setActiveAgentId] = useState<string>("");
  const [prefillChatPrompt, setPrefillChatPrompt] = useState<string>("");
  const [cmdOpen, setCmdOpen] = useState(false);
  const [cmdQuery, setCmdQuery] = useState("");

  // Quick Workspace creation directly from Sidebar
  const [wsModalOpen, setWsModalOpen] = useState(false);
  const [wsName, setWsName] = useState("");
  const [wsDesc, setWsDesc] = useState("");
  const [wsPrompt, setWsPrompt] = useState("");
  const [wsTeamId, setWsTeamId] = useState("");
  const [wsSaving, setWsSaving] = useState(false);
  const [wsError, setWsError] = useState<string | null>(null);

  useEffect(() => {
    if (
      !data.workspaces.some((w) => w.id === activeWorkspaceId) &&
      data.workspaces[0]
    ) {
      setActiveWorkspaceId(data.workspaces[0].id);
    }
  }, [data.workspaces, activeWorkspaceId]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setCmdOpen((prev) => !prev);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  async function handleSwitchOrg(orgId: string) {
    await fetch("/api/auth/switch-org", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ organizationId: orgId }),
    });
    await onRefresh();
  }

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    onLoggedOut();
  }

  async function handleCreateWorkspace(e: React.FormEvent) {
    e.preventDefault();
    if (!wsName.trim()) return;
    setWsSaving(true);
    setWsError(null);
    try {
      const res = await fetch("/api/workspaces", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: "workspace",
          name: wsName.trim(),
          description: wsDesc.trim(),
          systemPrompt: wsPrompt.trim(),
          teamId: wsTeamId || null,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error || "Não foi possível criar o workspace.");
      }
      setWsName("");
      setWsDesc("");
      setWsPrompt("");
      setWsTeamId("");
      setWsModalOpen(false);
      await onRefresh();
      if (json.workspace?.id) {
        setActiveWorkspaceId(json.workspace.id);
        setActiveProjectId(null);
      }
    } catch (err) {
      setWsError(err instanceof Error ? err.message : "Erro ao criar workspace.");
    } finally {
      setWsSaving(false);
    }
  }

  const activeWorkspace = data.workspaces.find(
    (w) => w.id === activeWorkspaceId
  );

  const pendingApprovals = data.agentRuns.filter(
    (r) => r.status === "AWAITING_APPROVAL"
  ).length;

  const pendingChatCards = (data.pendingApprovals ?? []).filter(
    (p) => p.status === "PENDING"
  ).length;

  const flatNav = NAV_GROUPS.flatMap((g) => g.items);
  const cmdMatches = flatNav.filter((item) =>
    item.label.toLowerCase().includes(cmdQuery.toLowerCase())
  );

  return (
    <div className="flex h-dvh w-full overflow-hidden bg-[#090b10] text-zinc-100">
      {/* Left OS Dock Sidebar */}
      <aside className="flex w-64 shrink-0 flex-col border-r border-white/8 bg-[#0b0e15]">
        {/* Tenant Header */}
        <div className="border-b border-white/8 p-3.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-500 text-zinc-950">
                <Sparkles className="h-4 w-4" />
              </span>
              <div className="min-w-0">
                <p className="truncate text-sm font-bold tracking-tight text-white">
                  Muda<span className="text-emerald-400">OS</span>
                </p>
                <p className="truncate text-[10px] text-zinc-400">
                  {data.organization.name}
                </p>
              </div>
            </div>
            <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[9px] font-bold text-emerald-300">
              {data.organization.plan}
            </span>
          </div>

          {data.userOrganizations.length > 1 && (
            <select
              aria-label="Trocar Empresa"
              value={data.organization.id}
              onChange={(e) => handleSwitchOrg(e.target.value)}
              className="mt-2.5 w-full rounded-lg border border-white/10 bg-black/40 px-2 py-1 text-xs text-zinc-200"
            >
              {data.userOrganizations.map((org) => (
                <option key={org.id} value={org.id}>
                  {org.name} ({org.role})
                </option>
              ))}
            </select>
          )}

          <button
            type="button"
            onClick={() => setCmdOpen(true)}
            className="mt-3 flex w-full items-center justify-between rounded-lg border border-white/10 bg-black/35 px-2.5 py-1.5 text-xs text-zinc-400 transition hover:border-white/20 hover:text-zinc-200"
          >
            <span className="inline-flex items-center gap-1.5">
              <Search className="h-3.5 w-3.5" />
              Comando rápido...
            </span>
            <kbd className="inline-flex items-center gap-0.5 rounded bg-white/8 px-1.5 py-0.5 font-mono text-[10px] text-zinc-300">
              <Command className="h-2.5 w-2.5" />K
            </kbd>
          </button>
        </div>

        {/* Workspace Switcher + Direct Create Button */}
        <div className="border-b border-white/8 px-3.5 py-2.5">
          <div className="mb-1.5 flex items-center justify-between">
            <label
              htmlFor="sidebar-workspace-select"
              className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500"
            >
              Workspace Ativo
            </label>
            <button
              type="button"
              onClick={() => {
                setWsError(null);
                setWsModalOpen(true);
              }}
              className="inline-flex items-center gap-0.5 rounded-md bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-300 transition hover:bg-emerald-500/25"
            >
              <Plus className="h-3 w-3" />
              Novo
            </button>
          </div>
          <select
            id="sidebar-workspace-select"
            value={activeWorkspaceId}
            onChange={(e) => {
              setActiveWorkspaceId(e.target.value);
              setActiveProjectId(null);
            }}
            className="w-full rounded-lg border border-white/10 bg-[#121722] px-2.5 py-1.5 text-xs font-medium text-white outline-none focus:border-emerald-500"
          >
            {data.workspaces.map((ws) => (
              <option key={ws.id} value={ws.id}>
                {ws.name}
              </option>
            ))}
          </select>
        </div>

        {/* Navigation Groups */}
        <nav className="flex-1 space-y-5 overflow-y-auto px-3 py-3">
          {NAV_GROUPS.map((group) => (
            <div key={group.title}>
              <p className="mb-1.5 px-2 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                {group.title}
              </p>
              <div className="space-y-0.5">
                {group.items.map((item) => {
                  const active = activeNav === item.id;
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setActiveNav(item.id)}
                      className={`flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-xs font-medium transition ${
                        active
                          ? "bg-emerald-500/15 text-emerald-300"
                          : "text-zinc-400 hover:bg-white/5 hover:text-zinc-100"
                      }`}
                    >
                      <span className="flex items-center gap-2.5">
                        <Icon className="h-4 w-4" />
                        {item.label}
                      </span>
                      {item.id === "chat" && pendingChatCards > 0 && (
                        <span className="rounded-full bg-amber-500 px-1.5 py-0.5 text-[10px] font-bold text-zinc-950">
                          {pendingChatCards}
                        </span>
                      )}
                      {item.id === "agents" && pendingApprovals > 0 && (
                        <span className="rounded-full bg-amber-500 px-1.5 py-0.5 text-[10px] font-bold text-zinc-950">
                          {pendingApprovals}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        {/* Bottom Credits & User */}
        <div className="border-t border-white/8 p-3">
          <button
            type="button"
            onClick={() => setActiveNav("audit")}
            className="mb-2.5 flex w-full items-center justify-between rounded-xl border border-white/8 bg-[#121722] px-3 py-2 text-left transition hover:border-emerald-500/40"
          >
            <div>
              <p className="text-[10px] text-zinc-400">Créditos disponíveis</p>
              <p className="font-mono text-xs font-bold text-white">
                {data.organization.creditBalance.toLocaleString("pt-BR")} cr.
              </p>
            </div>
            <Coins className="h-4 w-4 text-amber-400" />
          </button>

          <div className="flex items-center justify-between gap-2 px-1">
            <div className="min-w-0">
              <p className="truncate text-xs font-semibold text-white">
                {data.user.name}
              </p>
              <p className="truncate text-[10px] text-zinc-500">
                {data.membership.jobTitle} · {data.membership.role}
              </p>
            </div>
            <button
              type="button"
              onClick={handleLogout}
              aria-label="Sair do MudaOS"
              className="rounded-lg p-1.5 text-zinc-500 transition hover:bg-white/10 hover:text-white"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Main OS Viewport */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top OS Status Bar */}
        <header className="flex h-12 shrink-0 items-center justify-between border-b border-white/8 bg-[#0b0e15]/90 px-4">
          <div className="flex items-center gap-2 text-xs">
            <span className="font-semibold text-white">
              {flatNav.find((n) => n.id === activeNav)?.label}
            </span>
            <span className="text-zinc-600">/</span>
            <span className="text-zinc-400">
              {activeWorkspace?.name ?? "Workspace"}
            </span>
          </div>
          <div className="flex items-center gap-2 text-[11px]">
            <ThemeToggle variant="compact" />
            <span className="hidden rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-emerald-300 sm:inline-flex">
              Drive PMARIA:{" "}
              {data.organization.driveConnected ? "Conectado" : "Sandbox"}
            </span>
            <span className="rounded-full border border-white/10 bg-white/5 px-2.5 py-0.5 text-zinc-300">
              {data.agents.length} Agentes · {data.apps.length} Apps
            </span>
          </div>
        </header>

        {/* Active View */}
        <main className="min-h-0 flex-1 overflow-hidden">
          {activeNav === "chat" && (
            <ChatView
              data={data}
              activeWorkspaceId={activeWorkspaceId}
              activeProjectId={activeProjectId}
              selectedAgentId={activeAgentId}
              initialPrompt={prefillChatPrompt}
              onConsumedInitialPrompt={() => setPrefillChatPrompt("")}
              onSelectAgent={setActiveAgentId}
              onSelectProject={setActiveProjectId}
              onNavigate={setActiveNav}
              onRefresh={onRefresh}
            />
          )}
          {activeNav === "projects" && (
            <ProjectsView
              data={data}
              activeWorkspaceId={activeWorkspaceId}
              onSelectWorkspace={(id) => {
                setActiveWorkspaceId(id);
                setActiveProjectId(null);
              }}
              onOpenProjectInChat={(pid) => {
                setActiveProjectId(pid);
                setActiveNav("chat");
              }}
              onOpenAgentInChat={(aid) => {
                setActiveAgentId(aid);
                setActiveNav("chat");
              }}
              onOpenNewWorkspace={() => {
                setWsError(null);
                setWsModalOpen(true);
              }}
              onRefresh={onRefresh}
            />
          )}
          {activeNav === "brain" && (
            <BrainDriveView
              data={data}
              activeWorkspaceId={activeWorkspaceId}
              onLaunchOrchestratorWithPmaria={(promptText) => {
                const orch = data.agents.find((a) => a.handle === "orquestrador");
                setActiveAgentId(orch?.id ?? "");
                setPrefillChatPrompt(promptText);
                setActiveNav("chat");
              }}
              onRefresh={onRefresh}
            />
          )}
          {activeNav === "agents" && (
            <AgentsView
              data={data}
              activeWorkspaceId={activeWorkspaceId}
              onOpenAgentInChat={(aid) => {
                setActiveAgentId(aid);
                setActiveNav("chat");
              }}
              onRefresh={onRefresh}
            />
          )}
          {activeNav === "mausbot" && (
            <MausBotView data={data} onRefresh={onRefresh} />
          )}
          {activeNav === "workflows" && (
            <WorkflowsView
              data={data}
              activeWorkspaceId={activeWorkspaceId}
              onRefresh={onRefresh}
            />
          )}
          {activeNav === "library" && (
            <LibraryView data={data} onRefresh={onRefresh} />
          )}
          {activeNav === "apps" && (
            <AppsView data={data} onRefresh={onRefresh} />
          )}
          {activeNav === "vault" && (
            <VaultView data={data} onRefresh={onRefresh} />
          )}
          {activeNav === "company" && (
            <CompanyView data={data} onRefresh={onRefresh} />
          )}
          {activeNav === "audit" && <AuditView data={data} />}
        </main>
      </div>

      {/* Cmd+K Command Palette */}
      <ModalDialog
        open={cmdOpen}
        onClose={() => {
          setCmdOpen(false);
          setCmdQuery("");
        }}
        title="Comando Rápido do MudaOS"
        subtitle="Navegue entre módulos, agentes e documentos do Brain PMARIA."
      >
        <div className="space-y-3">
          <input
            autoFocus
            value={cmdQuery}
            onChange={(e) => setCmdQuery(e.target.value)}
            placeholder="Digite um módulo (ex: Cofre, Agentes, Brain, Auditoria)..."
            className="w-full rounded-xl border border-white/15 bg-black/50 px-3.5 py-2.5 text-sm text-white outline-none focus:border-emerald-500"
          />
          <div className="space-y-1">
            {cmdMatches.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setActiveNav(item.id);
                    setCmdOpen(false);
                    setCmdQuery("");
                  }}
                  className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs text-zinc-200 transition hover:bg-emerald-500/15 hover:text-emerald-300"
                >
                  <Icon className="h-4 w-4 text-emerald-400" />
                  {item.label}
                </button>
              );
            })}
          </div>
        </div>
      </ModalDialog>

      {/* Global Create Workspace Modal (accessible from Sidebar AND ProjectsView) */}
      <ModalDialog
        open={wsModalOpen}
        onClose={() => setWsModalOpen(false)}
        title="Criar Novo Workspace"
        subtitle="Crie um ambiente operacional dedicado para uma área, equipe ou frente da empresa."
      >
        <form onSubmit={handleCreateWorkspace} className="space-y-4">
          <div>
            <label className="mb-1 block text-xs text-zinc-300">
              Nome do Workspace
            </label>
            <input
              required
              minLength={2}
              autoFocus
              value={wsName}
              onChange={(e) => setWsName(e.target.value)}
              placeholder="Ex.: Financeiro & Controladoria"
              className="w-full rounded-lg border border-white/10 bg-black/40 px-3 py-2 text-sm text-white outline-none focus:border-emerald-500"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs text-zinc-300">
              Equipe Responsável
            </label>
            <select
              value={wsTeamId}
              onChange={(e) => setWsTeamId(e.target.value)}
              className="w-full rounded-lg border border-white/10 bg-black/40 px-3 py-2 text-sm text-white outline-none focus:border-emerald-500"
            >
              <option value="">Toda a empresa</option>
              {data.teams.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs text-zinc-300">Descrição</label>
            <input
              value={wsDesc}
              onChange={(e) => setWsDesc(e.target.value)}
              placeholder="O que este workspace gerencia"
              className="w-full rounded-lg border border-white/10 bg-black/40 px-3 py-2 text-sm text-white outline-none focus:border-emerald-500"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs text-zinc-300">
              Instruções Base do Workspace (opcional)
            </label>
            <textarea
              rows={3}
              value={wsPrompt}
              onChange={(e) => setWsPrompt(e.target.value)}
              placeholder="Diretrizes ou foco que os agentes devem seguir neste workspace..."
              className="w-full rounded-lg border border-white/10 bg-black/40 px-3 py-2 text-sm text-white outline-none focus:border-emerald-500"
            />
          </div>

          {wsError && (
            <p className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-300">
              {wsError}
            </p>
          )}

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setWsModalOpen(false)}
              className="rounded-lg border border-white/10 px-4 py-2 text-xs text-zinc-300"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={wsSaving}
              className="rounded-lg bg-emerald-500 px-4 py-2 text-xs font-semibold text-zinc-950 hover:bg-emerald-400 disabled:opacity-50"
            >
              {wsSaving ? "Criando..." : "Criar Workspace"}
            </button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
