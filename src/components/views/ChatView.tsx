"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Bot,
  BookOpen,
  CheckCircle2,
  Cpu,
  Crown,
  Database,
  FolderKanban,
  KeyRound,
  MessageSquarePlus,
  Network,
  Plus,
  Send,
  ShieldAlert,
  XCircle,
  Zap,
} from "lucide-react";
import type { BootstrapData, NavSection } from "@/types/mudaos";
import { parseSecondaryModelIds } from "@/lib/models";

interface ChatViewProps {
  data: BootstrapData;
  activeWorkspaceId: string;
  activeProjectId: string | null;
  selectedAgentId: string;
  initialPrompt?: string;
  onConsumedInitialPrompt?: () => void;
  onSelectAgent: (id: string) => void;
  onSelectProject: (id: string | null) => void;
  onNavigate: (nav: NavSection) => void;
  onRefresh: () => Promise<void>;
}

function renderInline(text: string): React.ReactNode[] {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`|\*[^*]+\*)/g);
  return parts.map((part, idx) => {
    if (part.startsWith("**") && part.endsWith("**")) {
      return (
        <strong key={idx} className="font-semibold text-white">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith("`") && part.endsWith("`")) {
      return (
        <code
          key={idx}
          className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[12px] text-emerald-300"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    if (part.startsWith("*") && part.endsWith("*") && part.length > 2) {
      return (
        <em key={idx} className="italic text-zinc-300">
          {part.slice(1, -1)}
        </em>
      );
    }
    return <span key={idx}>{part}</span>;
  });
}

function MarkdownContent({ text }: { text: string }) {
  const lines = text.split("\n");
  return (
    <div className="space-y-1.5 text-sm leading-relaxed text-zinc-200">
      {lines.map((line, i) => {
        const trimmed = line.trim();
        if (!trimmed) return <div key={i} className="h-1" />;
        if (trimmed.startsWith("### ")) {
          return (
            <h3 key={i} className="pt-2 text-sm font-bold text-white">
              {renderInline(trimmed.slice(4))}
            </h3>
          );
        }
        if (trimmed.startsWith("## ")) {
          return (
            <h2 key={i} className="pt-2 text-base font-bold text-white">
              {renderInline(trimmed.slice(3))}
            </h2>
          );
        }
        if (trimmed.startsWith("> ")) {
          return (
            <blockquote
              key={i}
              className="border-l-2 border-emerald-500/50 pl-3 text-xs text-zinc-300"
            >
              {renderInline(trimmed.slice(2))}
            </blockquote>
          );
        }
        if (/^[-*]\s+/.test(trimmed)) {
          return (
            <p key={i} className="flex gap-2 pl-1">
              <span className="text-emerald-400">•</span>
              <span>{renderInline(trimmed.replace(/^[-*]\s+/, ""))}</span>
            </p>
          );
        }
        if (/^\d+\.\s+/.test(trimmed)) {
          const match = trimmed.match(/^(\d+\.)\s+(.*)$/);
          return (
            <p key={i} className="flex gap-2 pl-1">
              <span className="font-mono text-xs font-semibold text-emerald-400">
                {match?.[1]}
              </span>
              <span>{renderInline(match?.[2] ?? trimmed)}</span>
            </p>
          );
        }
        return <p key={i}>{renderInline(line)}</p>;
      })}
    </div>
  );
}

export function ChatView({
  data,
  activeWorkspaceId,
  activeProjectId,
  selectedAgentId,
  initialPrompt,
  onConsumedInitialPrompt,
  onSelectAgent,
  onSelectProject,
  onNavigate,
  onRefresh,
}: ChatViewProps) {
  const workspaceSessions = useMemo(
    () =>
      data.chatSessions.filter((s) => s.workspaceId === activeWorkspaceId),
    [data.chatSessions, activeWorkspaceId]
  );

  const [selectedSessionId, setSelectedSessionId] = useState<string | null>(
    workspaceSessions[0]?.id ?? null
  );
  const [selectedModelId, setSelectedModelId] = useState<string>("auto");
  const [selectedSkillId, setSelectedSkillId] = useState<string>("");
  const [prompt, setPrompt] = useState("");
  const [sending, setSending] = useState(false);
  const [decidingId, setDecidingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const inlineApprovals = useMemo(
    () =>
      (data.pendingApprovals ?? []).filter(
        (ap) =>
          ap.status === "PENDING" ||
          (selectedSessionId && ap.sessionId === selectedSessionId)
      ),
    [data.pendingApprovals, selectedSessionId]
  );

  async function handleApprovalDecision(
    approvalId: string,
    decision: "APPROVE" | "REJECT"
  ) {
    setDecidingId(approvalId);
    try {
      await fetch("/api/approvals", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ approvalId, decision }),
      });
      await onRefresh();
    } finally {
      setDecidingId(null);
    }
  }

  // Sync active session whenever user switches Workspaces
  useEffect(() => {
    setSelectedSessionId(workspaceSessions[0]?.id ?? null);
  }, [activeWorkspaceId, workspaceSessions]);

  // Accept prefilled prompt when launching @orquestrador from PMARIA import
  useEffect(() => {
    if (initialPrompt) {
      setPrompt(initialPrompt);
      setSelectedSessionId(null);
      onConsumedInitialPrompt?.();
    }
  }, [initialPrompt, onConsumedInitialPrompt]);

  const currentSession = useMemo(
    () =>
      selectedSessionId
        ? data.chatSessions.find((s) => s.id === selectedSessionId) ?? null
        : null,
    [data.chatSessions, selectedSessionId]
  );

  const workspaceProjects = data.projects.filter(
    (p) => p.workspaceId === activeWorkspaceId
  );

  const orchestratorAgent =
    data.agents.find((a) => a.handle === "orquestrador") ?? null;

  const activeAgent =
    data.agents.find((a) => a.id === selectedAgentId) ?? orchestratorAgent;

  const isOrchestratorActive =
    !selectedAgentId || activeAgent?.handle === "orquestrador";

  const hasLiveLlmKey = data.vaultSecrets.some(
    (s) => s.category === "LLM_PROVIDER"
  );

  // Show ALL specialist agents (excluding @orquestrador which is pinned at the top!)
  const specialistAgents = useMemo(
    () =>
      data.agents
        .filter((a) => a.handle !== "orquestrador")
        .sort((a, b) => {
          const aLocal = a.workspaceId === activeWorkspaceId ? 0 : 1;
          const bLocal = b.workspaceId === activeWorkspaceId ? 0 : 1;
          return aLocal - bLocal;
        }),
    [data.agents, activeWorkspaceId]
  );

  const orderedAgents = useMemo(
    () => [
      ...(orchestratorAgent ? [orchestratorAgent] : []),
      ...specialistAgents,
    ],
    [orchestratorAgent, specialistAgents]
  );

  const activeBrainDocs = useMemo(
    () =>
      data.brainEntries.filter(
        (b) =>
          b.scope === "COMPANY" ||
          b.workspaceId === activeWorkspaceId ||
          (activeProjectId && b.projectId === activeProjectId)
      ),
    [data.brainEntries, activeWorkspaceId, activeProjectId]
  );

  async function handleSend(e: React.FormEvent) {
    e.preventDefault();
    if (!prompt.trim() || sending) return;
    setSending(true);
    setError(null);
    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sessionId: selectedSessionId,
          workspaceId: activeWorkspaceId,
          projectId: activeProjectId,
          agentId: selectedAgentId || null,
          skillId: selectedSkillId || null,
          modelId: selectedModelId,
          message: prompt.trim(),
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Erro ao enviar mensagem.");
      setSelectedSessionId(json.sessionId);
      setPrompt("");
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao processar.");
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="grid h-full min-h-0 grid-cols-1 lg:grid-cols-12">
      {/* Left: Agents Roster + Workspace Sessions */}
      <aside className="hidden border-r border-white/8 bg-[#0c1017] p-3 lg:col-span-3 lg:flex lg:flex-col lg:gap-4 lg:overflow-hidden">
        {/* ALL Agents in Workspace (Always Visible!) */}
        <div className="flex flex-col">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
              Agentes no Workspace ({orderedAgents.length})
            </span>
            <button
              type="button"
              onClick={() => onNavigate("agents")}
              className="inline-flex items-center gap-0.5 rounded-md bg-violet-500/15 px-2 py-0.5 text-[10px] font-medium text-violet-300 transition hover:bg-violet-500/25"
            >
              <Plus className="h-3 w-3" />
              Criar
            </button>
          </div>
          <div className="max-h-56 space-y-1.5 overflow-y-auto pr-1">
            {/* Master Orchestrator pinned at top */}
            <button
              type="button"
              onClick={() => onSelectAgent(orchestratorAgent?.id ?? "")}
              className={`flex w-full items-center justify-between gap-2 rounded-lg border px-2.5 py-2 text-left transition ${
                isOrchestratorActive
                  ? "border-amber-400/60 bg-amber-500/15 text-white"
                  : "border-amber-500/20 bg-amber-500/[0.04] text-zinc-200 hover:bg-amber-500/10"
              }`}
            >
              <div className="flex min-w-0 items-center gap-2">
                <Crown className="h-3.5 w-3.5 shrink-0 text-amber-400" />
                <div className="min-w-0">
                  <p className="truncate text-xs font-semibold">
                    Orquestrador MudaOS
                  </p>
                  <p className="truncate font-mono text-[10px] text-amber-300/80">
                    @orquestrador · fala com todos
                  </p>
                </div>
              </div>
              <span className="shrink-0 rounded bg-amber-500/20 px-1.5 py-0.5 text-[9px] font-bold text-amber-300">
                MESTRE
              </span>
            </button>

            {specialistAgents.map((agent) => {
              const model = data.modelCatalog.find(
                (m) => m.id === agent.primaryModelId
              );
              const isFree = model?.tier === "FREE";
              const isSelected = selectedAgentId === agent.id;
              return (
                <button
                  key={agent.id}
                  type="button"
                  onClick={() => onSelectAgent(agent.id)}
                  className={`flex w-full items-center justify-between gap-2 rounded-lg border px-2.5 py-2 text-left transition ${
                    isSelected
                      ? "border-violet-500/60 bg-violet-500/15 text-white"
                      : "border-transparent bg-white/[0.02] text-zinc-300 hover:bg-white/[0.05] hover:text-white"
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <span
                      className="h-2.5 w-2.5 shrink-0 rounded-full"
                      style={{ backgroundColor: agent.avatarColor }}
                    />
                    <div className="min-w-0">
                      <p className="truncate text-xs font-medium">
                        {agent.name}
                      </p>
                      <p className="truncate font-mono text-[10px] text-zinc-500">
                        @{agent.handle}
                      </p>
                    </div>
                  </div>
                  <span
                    className={`shrink-0 rounded px-1.5 py-0.5 text-[9px] font-bold ${
                      isFree
                        ? "bg-emerald-500/15 text-emerald-300"
                        : "bg-amber-500/15 text-amber-300"
                    }`}
                  >
                    {isFree ? "GRÁTIS" : "PAGO"}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Workspace Sessions */}
        <div className="flex min-h-0 flex-1 flex-col border-t border-white/8 pt-3">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
              Conversas ({workspaceSessions.length})
            </span>
            <button
              type="button"
              onClick={() => setSelectedSessionId(null)}
              className="inline-flex items-center gap-1 rounded-lg bg-emerald-500/15 px-2 py-0.5 text-[11px] font-medium text-emerald-300 transition hover:bg-emerald-500/25"
            >
              <MessageSquarePlus className="h-3 w-3" />
              Novo Chat
            </button>
          </div>

          <div className="mb-2">
            <select
              aria-label="Projeto ativo"
              value={activeProjectId ?? ""}
              onChange={(e) => onSelectProject(e.target.value || null)}
              className="w-full rounded-lg border border-white/10 bg-[#121722] px-2.5 py-1.5 text-xs text-zinc-200 outline-none focus:border-emerald-500"
            >
              <option value="">Todos os projetos do Workspace</option>
              {workspaceProjects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.pmariaFolder})
                </option>
              ))}
            </select>
          </div>

          <div className="flex-1 space-y-1.5 overflow-y-auto pr-1">
            {workspaceSessions.length === 0 ? (
              <p className="rounded-lg border border-dashed border-white/10 p-3 text-xs text-zinc-500">
                Nenhuma conversa neste workspace. Envie sua instrução para
                começar.
              </p>
            ) : (
              workspaceSessions.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setSelectedSessionId(s.id)}
                  className={`w-full rounded-lg border px-3 py-2 text-left transition ${
                    currentSession?.id === s.id
                      ? "border-emerald-500/40 bg-emerald-500/10 text-white"
                      : "border-transparent bg-white/[0.02] text-zinc-400 hover:bg-white/[0.05] hover:text-zinc-200"
                  }`}
                >
                  <p className="truncate text-xs font-medium">{s.title}</p>
                  <p className="mt-0.5 text-[10px] text-zinc-500">
                    {s.messages.length} msgs · {s.modelId}
                  </p>
                </button>
              ))
            )}
          </div>
        </div>
      </aside>

      {/* Center: Main Chat Canvas */}
      <section className="flex min-h-0 flex-col lg:col-span-6">
        {/* Top Controls Bar */}
        <div className="flex flex-wrap items-center gap-2 border-b border-white/8 bg-[#0d1119] px-4 py-2.5">
          <div className="flex items-center gap-1.5">
            <Cpu className="h-3.5 w-3.5 text-emerald-400" />
            <select
              aria-label="Modelo de IA"
              value={selectedModelId}
              onChange={(e) => setSelectedModelId(e.target.value)}
              className="rounded-lg border border-white/10 bg-[#141a26] px-2.5 py-1 text-xs text-zinc-100 outline-none focus:border-emerald-500"
            >
              <option value="auto">Auto (LLM do Agente / Roteador)</option>
              <optgroup label="LLMs Gratuitas / Locais (0 créditos)">
                {data.modelCatalog
                  .filter((m) => m.tier === "FREE")
                  .map((m) => (
                    <option key={m.id} value={m.id}>
                      [GRÁTIS] {m.label}
                    </option>
                  ))}
              </optgroup>
              <optgroup label="LLMs Pagas / Frontier (Créditos)">
                {data.modelCatalog
                  .filter((m) => m.tier === "PAID")
                  .map((m) => (
                    <option key={m.id} value={m.id}>
                      [{m.creditsPerRun} cr.] {m.label}
                    </option>
                  ))}
              </optgroup>
            </select>
          </div>

          <div className="flex items-center gap-1.5">
            <Bot className="h-3.5 w-3.5 text-violet-400" />
            <select
              aria-label="Selecionar Agente"
              value={selectedAgentId || orchestratorAgent?.id || ""}
              onChange={(e) => onSelectAgent(e.target.value)}
              className="rounded-lg border border-white/10 bg-[#141a26] px-2.5 py-1 text-xs text-zinc-100 outline-none focus:border-violet-500"
            >
              {orderedAgents.map((a) => (
                <option key={a.id} value={a.id}>
                  @{a.handle} — {a.name}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-1.5">
            <BookOpen className="h-3.5 w-3.5 text-amber-400" />
            <select
              aria-label="Anexar Skill da Biblioteca"
              value={selectedSkillId}
              onChange={(e) => setSelectedSkillId(e.target.value)}
              className="rounded-lg border border-white/10 bg-[#141a26] px-2.5 py-1 text-xs text-zinc-100 outline-none focus:border-amber-500"
            >
              <option value="">Anexar Skill da Equipe...</option>
              {data.libraryItems.map((sk) => (
                <option key={sk.id} value={sk.id}>
                  {sk.title}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Helpful LLM Key Status Banner when no real LLM provider is configured */}
        {!hasLiveLlmKey && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-500/20 bg-amber-500/10 px-4 py-2 text-xs text-amber-200">
            <span className="flex items-center gap-2">
              <KeyRound className="h-3.5 w-3.5 shrink-0 text-amber-300" />
              Nenhuma chave de LLM ativa no Cofre (cadastre Groq/OpenRouter/Gemini{" "}
              <strong>grátis</strong> ou OpenAI/Claude/Grok para respostas 100% reais).
            </span>
            <button
              type="button"
              onClick={() => onNavigate("vault")}
              className="rounded-lg bg-amber-400 px-2.5 py-1 text-[11px] font-semibold text-zinc-950 transition hover:bg-amber-300"
            >
              Configurar no Cofre
            </button>
          </div>
        )}

        {/* Messages */}
        <div className="flex-1 space-y-4 overflow-y-auto p-4">
          {!currentSession || currentSession.messages.length === 0 ? (
            <div className="mx-auto my-8 max-w-lg space-y-4 text-center">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-amber-500/30 bg-amber-500/10">
                {isOrchestratorActive ? (
                  <Crown className="h-6 w-6 text-amber-400" />
                ) : (
                  <Bot className="h-6 w-6 text-emerald-400" />
                )}
              </div>
              <h2 className="text-lg font-semibold text-white">
                {isOrchestratorActive
                  ? "Orquestrador MudaOS (@orquestrador)"
                  : `${activeAgent?.name} (@${activeAgent?.handle})`}
              </h2>
              <p className="text-xs leading-relaxed text-zinc-400">
                {isOrchestratorActive
                  ? `Fala com todos os ${specialistAgents.length} agentes do seu time, cria novos agentes autônomos sob demanda (com LLMs gratuitas ou pagas) e coordena missões completas.`
                  : "Envie sua pergunta ou instrução direta. O agente executa tarefas de forma autônoma conforme sua especialidade."}
              </p>
              {isOrchestratorActive && (
                <div className="grid gap-2 text-left">
                  {[
                    "Ajude a montar um time de agentes para minha operação comercial usando LLMs gratuitas e pagas",
                    "Consulte todos os agentes do time sobre nossas prioridades de Q3 e consolide um plano",
                    "Crie um agente especialista em atendimento ao cliente rodando em LLM gratuita (Groq/OpenRouter)",
                  ].map((idea) => (
                    <button
                      key={idea}
                      type="button"
                      onClick={() => setPrompt(idea)}
                      className="rounded-xl border border-white/8 bg-[#0f141e] px-3.5 py-2.5 text-xs text-zinc-300 transition hover:border-amber-500/40 hover:text-white"
                    >
                      {idea}
                    </button>
                  ))}
                </div>
              )}
            </div>
          ) : (
            currentSession.messages.map((msg) => {
              let parsedSources: Array<{
                title: string;
                folderPath: string;
                scope: string;
              }> = [];
              let parsedEvents: Array<{
                type: string;
                label: string;
                detail: string;
              }> = [];
              let parsedRoutingReason: string | null = null;
              if (msg.sourcesJson) {
                try {
                  const raw = JSON.parse(msg.sourcesJson);
                  if (Array.isArray(raw)) {
                    parsedSources = raw;
                  } else {
                    parsedSources = raw.sources || [];
                    parsedEvents = raw.orchestrationEvents || [];
                    parsedRoutingReason = raw.routingReason || null;
                  }
                } catch {
                  parsedSources = [];
                }
              }

              return (
                <article
                  key={msg.id}
                  className={`rounded-2xl border p-4 ${
                    msg.role === "user"
                      ? "ml-auto max-w-[85%] border-emerald-500/25 bg-emerald-500/10"
                      : "border-white/8 bg-[#0f141e]"
                  }`}
                >
                  <div className="mb-2 flex flex-wrap items-center gap-2 text-[11px]">
                    <span className="font-semibold text-zinc-200">
                      {msg.role === "user"
                        ? data.user.name
                        : msg.agentHandle
                        ? `@${msg.agentHandle}`
                        : "@orquestrador"}
                    </span>
                    {msg.modelUsed && (
                      <span className="rounded-md bg-white/5 px-1.5 py-0.5 font-mono text-[10px] text-zinc-400">
                        {msg.modelUsed}
                      </span>
                    )}
                    {msg.modelTier && (
                      <span
                        className={`rounded-md px-1.5 py-0.5 text-[10px] font-semibold ${
                          msg.modelTier === "FREE"
                            ? "bg-emerald-500/15 text-emerald-300"
                            : msg.modelTier === "PAID"
                            ? "bg-amber-500/15 text-amber-300"
                            : "bg-sky-500/15 text-sky-300"
                        }`}
                      >
                        {msg.modelTier === "FREE"
                          ? "GRÁTIS · 0 cr."
                          : msg.modelTier === "PAID"
                          ? `PAGO · ${msg.creditsCharged} cr.`
                          : "AGUARDANDO CHAVE"}
                      </span>
                    )}
                  </div>

                  {parsedRoutingReason && msg.role === "assistant" && (
                    <div className="mb-2 inline-flex items-center gap-1.5 rounded-md border border-sky-500/25 bg-sky-500/10 px-2 py-0.5 text-[10px] text-sky-200">
                      <Zap className="h-2.5 w-2.5 text-sky-300" />
                      {parsedRoutingReason}
                    </div>
                  )}

                  {parsedEvents.length > 0 && (
                    <div className="mb-2.5 flex flex-wrap gap-1.5">
                      {parsedEvents.map((ev, idx) => (
                        <span
                          key={idx}
                          className="inline-flex items-center gap-1 rounded-md border border-violet-500/30 bg-violet-500/15 px-2 py-0.5 text-[10px] font-medium text-violet-200"
                        >
                          <Network className="h-2.5 w-2.5" />
                          {ev.label} · {ev.detail}
                        </span>
                      ))}
                    </div>
                  )}

                  {msg.role === "user" ? (
                    <div className="whitespace-pre-wrap text-sm leading-relaxed text-zinc-100">
                      {msg.content}
                    </div>
                  ) : (
                    <MarkdownContent text={msg.content} />
                  )}

                  {parsedSources.length > 0 && (
                    <div className="mt-3 flex flex-wrap gap-1.5 border-t border-white/8 pt-2.5">
                      <span className="text-[10px] font-medium text-zinc-500">
                        Fontes Brain/PMARIA:
                      </span>
                      {parsedSources.map((src, i) => (
                        <span
                          key={`${src.title}-${i}`}
                          className="inline-flex items-center gap-1 rounded-md border border-white/10 bg-black/30 px-2 py-0.5 text-[10px] text-zinc-300"
                        >
                          <Database className="h-2.5 w-2.5 text-emerald-400" />
                          {src.folderPath} / {src.title}
                        </span>
                      ))}
                    </div>
                  )}
                </article>
              );
            })
          )}

          {/* OpenMausBot-style Inline Approval Cards right inside the Chat */}
          {inlineApprovals.length > 0 && (
            <div className="space-y-2.5 pt-2">
              {inlineApprovals.map((card) => (
                <div
                  key={card.id}
                  className={`rounded-2xl border p-4 ${
                    card.status === "PENDING"
                      ? "border-amber-500/45 bg-amber-500/10"
                      : card.status === "EXECUTED"
                      ? "border-emerald-500/35 bg-emerald-500/10"
                      : "border-white/10 bg-[#0f141e]"
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-bold text-amber-300">
                      <ShieldAlert className="h-4 w-4" />
                      Approval Card · @{card.agentHandle} → {card.appName}
                    </span>
                    <span className="rounded bg-black/30 px-2 py-0.5 font-mono text-[10px] text-zinc-300">
                      {card.toolName} · {card.status}
                    </span>
                  </div>
                  <p className="mt-1.5 text-xs text-zinc-200">
                    {card.actionSummary}
                  </p>
                  <pre className="mt-2 max-h-24 overflow-auto rounded-lg bg-black/35 p-2 font-mono text-[10px] text-zinc-300">
                    {card.payloadJson}
                  </pre>

                  {card.status === "PENDING" ? (
                    <div className="mt-3 flex flex-wrap justify-end gap-2">
                      <button
                        type="button"
                        disabled={decidingId === card.id}
                        onClick={() =>
                          handleApprovalDecision(card.id, "REJECT")
                        }
                        className="inline-flex items-center gap-1 rounded-lg border border-red-500/40 bg-red-500/15 px-3 py-1.5 text-xs font-medium text-red-200 hover:bg-red-500/25 disabled:opacity-50"
                      >
                        <XCircle className="h-3.5 w-3.5" />
                        Recusar
                      </button>
                      <button
                        type="button"
                        disabled={decidingId === card.id}
                        onClick={() =>
                          handleApprovalDecision(card.id, "APPROVE")
                        }
                        className="inline-flex items-center gap-1 rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-bold text-zinc-950 hover:bg-emerald-400 disabled:opacity-50"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        {decidingId === card.id
                          ? "Executando..."
                          : "Aprovar & Executar Agora"}
                      </button>
                    </div>
                  ) : (
                    card.executionLog && (
                      <p className="mt-2 text-[11px] text-zinc-300">
                        <strong>Log ({card.decidedByName}):</strong>{" "}
                        {card.executionLog}
                      </p>
                    )
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Composer */}
        <form
          onSubmit={handleSend}
          className="border-t border-white/8 bg-[#0c1017] p-3"
        >
          {error && (
            <p className="mb-2 rounded-lg bg-red-500/10 px-3 py-1.5 text-xs text-red-300">
              {error}
            </p>
          )}
          <div className="flex items-end gap-2 rounded-xl border border-white/12 bg-[#121722] p-2 focus-within:border-emerald-500/60">
            <textarea
              rows={2}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  void handleSend(e);
                }
              }}
              placeholder={
                activeAgent
                  ? `Dê uma instrução para @${activeAgent.handle}...`
                  : "Digite sua pergunta ou instrução para o agente..."
              }
              className="max-h-36 flex-1 resize-none bg-transparent px-2 py-1 text-sm text-white placeholder-zinc-500 outline-none"
            />
            <button
              type="submit"
              disabled={sending || !prompt.trim()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3.5 py-2 text-xs font-semibold text-zinc-950 transition hover:bg-emerald-400 disabled:opacity-40"
            >
              <Send className="h-3.5 w-3.5" />
              {sending ? "Pensando..." : "Enviar"}
            </button>
          </div>
        </form>
      </section>

      {/* Right: Live OS Context Inspector */}
      <aside className="hidden border-l border-white/8 bg-[#0c1017] p-4 lg:col-span-3 lg:flex lg:flex-col lg:gap-4 lg:overflow-y-auto">
        <div>
          <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
            Inspetor do Workspace
          </h3>
          <p className="mt-1 text-[11px] text-zinc-500">
            Agente ativo, ferramentas e base PMARIA sob demanda.
          </p>
        </div>

        {/* Active Agent Details (WITHOUT hiding the other agents!) */}
        {activeAgent && (
          <div className="rounded-xl border border-violet-500/35 bg-violet-500/10 p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-white">
                <Bot className="h-3.5 w-3.5 text-violet-300" />@{activeAgent.handle}
              </span>
              <button
                type="button"
                onClick={() => onSelectAgent("")}
                className="text-[10px] text-zinc-300 underline hover:text-white"
              >
                Limpar
              </button>
            </div>
            <p className="mt-1 text-[11px] text-zinc-200">{activeAgent.role}</p>
            <div className="mt-2 space-y-1 text-[10px] text-zinc-300">
              <p>
                LLM Padrão:{" "}
                <code className="text-emerald-300">
                  {activeAgent.primaryModelId}
                </code>
              </p>
              {parseSecondaryModelIds(
                activeAgent.secondaryModelIdsJson,
                activeAgent.fallbackModelId
              ).map((sec, idx) => (
                <p key={sec}>
                  Secundária #{idx + 1}:{" "}
                  <code className="text-amber-300">{sec}</code>
                </p>
              ))}
              <p className="text-sky-300">
                Economia de tokens:{" "}
                {activeAgent.autoEconomyRouting ? "Automática (ON)" : "Fixa"}
              </p>
              <p className="text-violet-300">
                PMARIA associada:{" "}
                {activeAgent.pmariaTarget === "PERSONAL"
                  ? "Pessoal"
                  : activeAgent.pmariaTarget === "BOTH"
                  ? "Empresa + Pessoal"
                  : "Empresa"}
              </p>
              {activeAgent.memoryMarkdown && (
                <div className="mt-2 rounded-lg bg-black/35 p-2">
                  <p className="font-mono text-[9px] font-bold uppercase text-amber-300">
                    MEMORY.md do Agente
                  </p>
                  <p className="mt-0.5 line-clamp-4 whitespace-pre-wrap text-[10px] text-zinc-300">
                    {activeAgent.memoryMarkdown}
                  </p>
                </div>
              )}
              <button
                type="button"
                onClick={() => onNavigate("agents")}
                className="mt-1.5 w-full rounded-lg border border-white/15 bg-white/5 py-1 text-[10px] font-medium text-zinc-200 hover:bg-white/10"
              >
                Editar LLMs do Agente
              </button>
            </div>
          </div>
        )}

        <div className="rounded-xl border border-white/8 bg-[#111622] p-3">
          <div className="flex items-center justify-between text-xs font-medium text-white">
            <span className="inline-flex items-center gap-1.5">
              <Database className="h-3.5 w-3.5 text-emerald-400" />
              Brain & PMARIA Disponível
            </span>
            <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] text-emerald-300">
              {activeBrainDocs.length} docs
            </span>
          </div>
          <p className="mt-1 text-[10px] text-zinc-500">
            Consultado automaticamente apenas quando relevante à pergunta.
          </p>
          <ul className="mt-2 space-y-1.5">
            {activeBrainDocs.slice(0, 5).map((doc) => (
              <li
                key={doc.id}
                className="rounded-lg bg-black/30 px-2.5 py-1.5 text-[11px]"
              >
                <p className="truncate font-medium text-zinc-200">{doc.title}</p>
                <p className="text-[10px] text-zinc-500">
                  {doc.folderPath} · {doc.scope}
                </p>
              </li>
            ))}
          </ul>
        </div>

        <div className="rounded-xl border border-white/8 bg-[#111622] p-3">
          <div className="flex items-center gap-1.5 text-xs font-medium text-white">
            <Zap className="h-3.5 w-3.5 text-amber-400" />
            Provedores Gratuitos & Pagos
          </div>
          <p className="mt-1.5 text-[11px] leading-relaxed text-zinc-400">
            Adicione chaves de{" "}
            <strong className="text-emerald-300">
              Groq, OpenRouter Free, Gemini Flash ou Ollama
            </strong>{" "}
            para rodar agentes com <strong>0 créditos</strong>.
          </p>
          <button
            type="button"
            onClick={() => onNavigate("vault")}
            className="mt-2.5 w-full rounded-lg border border-white/10 bg-white/5 py-1.5 text-[11px] font-medium text-emerald-300 transition hover:bg-emerald-500/15"
          >
            Gerenciar Chaves no Cofre
          </button>
        </div>

        <div className="rounded-xl border border-white/8 bg-[#111622] p-3">
          <div className="flex items-center gap-1.5 text-xs font-medium text-white">
            <FolderKanban className="h-3.5 w-3.5 text-sky-400" />
            Privacidade BYOS
          </div>
          <p className="mt-1 text-[11px] text-zinc-400">
            Drive:{" "}
            <span className="text-zinc-200">
              {data.organization.driveConnected
                ? "Google Drive PMARIA conectado"
                : "Modo Sandbox"}
            </span>
          </p>
        </div>
      </aside>
    </div>
  );
}
