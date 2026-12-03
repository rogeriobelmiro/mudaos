"use client";

import { useState } from "react";
import {
  Activity,
  ArrowDown,
  ArrowUp,
  BookMarked,
  Bot,
  CheckCircle2,
  Clock,
  Cpu,
  Crown,
  MessageSquare,
  Pencil,
  Play,
  Plus,
  ShieldAlert,
  Sparkles,
  Trash2,
  Wrench,
  X,
  XCircle,
  Zap,
} from "lucide-react";
import type { BootstrapData } from "@/types/mudaos";
import { parseSecondaryModelIds } from "@/lib/models";
import { ModalDialog } from "@/components/ui/ModalDialog";

interface AgentsViewProps {
  data: BootstrapData;
  activeWorkspaceId: string;
  onOpenAgentInChat?: (agentId: string) => void;
  onRefresh: () => Promise<void>;
}

type AgentItem = BootstrapData["agents"][number];

export function AgentsView({
  data,
  activeWorkspaceId,
  onOpenAgentInChat,
  onRefresh,
}: AgentsViewProps) {
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingAgentId, setEditingAgentId] = useState<string | null>(null);
  const [editingCategory, setEditingCategory] = useState<"MANAGED" | "CUSTOM">("CUSTOM");
  const [missionAgentId, setMissionAgentId] = useState<string | null>(null);
  const [missionObjective, setMissionObjective] = useState("");
  const [memoryAgent, setMemoryAgent] = useState<AgentItem | null>(null);
  const [memoryDraft, setMemoryDraft] = useState("");
  const [decidingApprovalId, setDecidingApprovalId] = useState<string | null>(null);
  const [running, setRunning] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [filterCat, setFilterCat] = useState<"ALL" | "CUSTOM" | "MANAGED">("ALL");
  const [filterPmaria, setFilterPmaria] = useState<"ALL" | "COMPANY" | "PERSONAL">("ALL");

  // Agent form state (shared for Create & Edit!)
  const [name, setName] = useState("");
  const [handle, setHandle] = useState("");
  const [role, setRole] = useState("");
  const [description, setDescription] = useState("");
  const [autonomyMode, setAutonomyMode] = useState<
    "COPILOT" | "SEMI_AUTONOMOUS" | "AUTONOMOUS"
  >("AUTONOMOUS");
  const [writePolicy, setWritePolicy] = useState<
    "READ_ONLY" | "APPROVAL_REQUIRED" | "AUTO_APPROVED"
  >("APPROVAL_REQUIRED");
  const [visibility, setVisibility] = useState<"PRIVATE" | "TEAM" | "COMPANY">(
    "COMPANY"
  );
  const [teamId, setTeamId] = useState("");
  const [primaryModelId, setPrimaryModelId] = useState(
    "openrouter/llama-3.3-70b-free"
  );
  const [secondaryModelIds, setSecondaryModelIds] = useState<string[]>([
    "groq/llama-3.3-70b-versatile",
    "google/gemini-2.5-flash",
  ]);
  const [secondaryPicker, setSecondaryPicker] = useState(
    "openai/gpt-4o-mini"
  );
  const [autoEconomyRouting, setAutoEconomyRouting] = useState(true);
  const [pmariaTarget, setPmariaTarget] = useState<"COMPANY" | "PERSONAL" | "BOTH">("COMPANY");
  const [executionEngine, setExecutionEngine] = useState<
    "MUDA_GATEWAY" | "OPENMAUSBOT"
  >("MUDA_GATEWAY");
  const [mausbotComputer, setMausbotComputer] = useState<
    "none" | "local" | "vm" | "cloud" | "browser"
  >("none");
  const [memoryMarkdown, setMemoryMarkdown] = useState("");
  const [heartbeatMinutes, setHeartbeatMinutes] = useState<string>("");
  const [systemPrompt, setSystemPrompt] = useState("");
  const [scheduleCron, setScheduleCron] = useState("");
  const [selectedApps, setSelectedApps] = useState<string[]>([]);
  const [selectedSkills, setSelectedSkills] = useState<string[]>([]);

  const freeModels = data.modelCatalog.filter((m) => m.tier === "FREE");
  const paidModels = data.modelCatalog.filter((m) => m.tier === "PAID");

  const orchestrator = data.agents.find((a) => a.handle === "orquestrador");

  const visibleAgents = data.agents
    .filter((a) => a.handle !== "orquestrador")
    .filter((a) => (filterCat === "ALL" ? true : a.category === filterCat))
    .filter((a) =>
      filterPmaria === "ALL"
        ? true
        : filterPmaria === "PERSONAL"
        ? a.pmariaTarget === "PERSONAL" || a.pmariaTarget === "BOTH"
        : a.pmariaTarget === "COMPANY" || a.pmariaTarget === "BOTH"
    );

  function getModelMeta(modelId: string | null | undefined) {
    return data.modelCatalog.find((m) => m.id === modelId);
  }

  function openCreateModal() {
    setEditingAgentId(null);
    setEditingCategory("CUSTOM");
    setFormError(null);
    setName("");
    setHandle("");
    setRole("");
    setDescription("");
    setAutonomyMode("AUTONOMOUS");
    setWritePolicy("APPROVAL_REQUIRED");
    setVisibility("COMPANY");
    setTeamId("");
    setPrimaryModelId("openrouter/llama-3.3-70b-free");
    setSecondaryModelIds(["groq/llama-3.3-70b-versatile", "google/gemini-2.5-flash"]);
    setAutoEconomyRouting(true);
    setPmariaTarget("COMPANY");
    setExecutionEngine("MUDA_GATEWAY");
    setMausbotComputer("none");
    setMemoryMarkdown("");
    setHeartbeatMinutes("");
    setSystemPrompt("");
    setScheduleCron("");
    setSelectedApps([]);
    setSelectedSkills([]);
    setEditorOpen(true);
  }

  function openEditModal(agent: AgentItem) {
    setEditingAgentId(agent.id);
    setEditingCategory(agent.category === "MANAGED" ? "MANAGED" : "CUSTOM");
    setFormError(null);
    setName(agent.name);
    setHandle(agent.handle);
    setRole(agent.role);
    setDescription(agent.description || "");
    setAutonomyMode(
      (agent.autonomyMode as "COPILOT" | "SEMI_AUTONOMOUS" | "AUTONOMOUS") ||
        "AUTONOMOUS"
    );
    setWritePolicy(
      (agent.writePolicy as
        | "READ_ONLY"
        | "APPROVAL_REQUIRED"
        | "AUTO_APPROVED") || "APPROVAL_REQUIRED"
    );
    setVisibility(
      (agent.visibility as "PRIVATE" | "TEAM" | "COMPANY") || "COMPANY"
    );
    setTeamId(agent.teamId || "");
    setPrimaryModelId(agent.primaryModelId);
    setSecondaryModelIds(
      parseSecondaryModelIds(agent.secondaryModelIdsJson, agent.fallbackModelId).filter(
        (id) => id !== agent.primaryModelId
      )
    );
    setAutoEconomyRouting(agent.autoEconomyRouting ?? true);
    setPmariaTarget(
      (agent.pmariaTarget as "COMPANY" | "PERSONAL" | "BOTH") || "COMPANY"
    );
    setExecutionEngine(
      agent.executionEngine === "OPENMAUSBOT" ? "OPENMAUSBOT" : "MUDA_GATEWAY"
    );
    setMausbotComputer(
      (agent.mausbotComputer as "none" | "local" | "vm" | "cloud" | "browser") ||
        "none"
    );
    setMemoryMarkdown(agent.memoryMarkdown || "");
    setHeartbeatMinutes(
      agent.heartbeatMinutes ? String(agent.heartbeatMinutes) : ""
    );
    setSystemPrompt(agent.systemPrompt);
    setScheduleCron(agent.scheduleCron || "");
    try {
      setSelectedApps(JSON.parse(agent.enabledAppIdsJson));
    } catch {
      setSelectedApps([]);
    }
    try {
      setSelectedSkills(JSON.parse(agent.enabledSkillIdsJson));
    } catch {
      setSelectedSkills([]);
    }
    setEditorOpen(true);
  }

  function addSecondaryModel() {
    if (
      !secondaryPicker ||
      secondaryPicker === primaryModelId ||
      secondaryModelIds.includes(secondaryPicker)
    ) {
      return;
    }
    setSecondaryModelIds((prev) => [...prev, secondaryPicker]);
  }

  function removeSecondaryModel(modelId: string) {
    setSecondaryModelIds((prev) => prev.filter((id) => id !== modelId));
  }

  function moveSecondary(idx: number, dir: -1 | 1) {
    const nextIdx = idx + dir;
    if (nextIdx < 0 || nextIdx >= secondaryModelIds.length) return;
    const copy = [...secondaryModelIds];
    [copy[idx], copy[nextIdx]] = [copy[nextIdx], copy[idx]];
    setSecondaryModelIds(copy);
  }

  async function handleSaveAgent(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setFormError(null);
    try {
      const cleanSecondaries = secondaryModelIds.filter(
        (id) => id !== primaryModelId
      );
      const res = await fetch("/api/agents", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: editingAgentId || undefined,
          name,
          handle: handle || name,
          role,
          description,
          category: editingCategory,
          visibility,
          autonomyMode,
          writePolicy,
          primaryModelId,
          fallbackModelId: cleanSecondaries[0] || null,
          secondaryModelIds: cleanSecondaries,
          autoEconomyRouting,
          pmariaTarget,
          pmariaStructureId:
            pmariaTarget === "PERSONAL"
              ? data.pmariaStructures.find((s) => s.kind === "PERSONAL")?.id ?? null
              : data.pmariaStructures.find((s) => s.kind === "COMPANY")?.id ?? null,
          workspaceId: editingAgentId ? undefined : activeWorkspaceId,
          teamId: teamId || null,
          systemPrompt,
          enabledAppIds: selectedApps,
          enabledSkillIds: selectedSkills,
          memoryMarkdown,
          executionEngine,
          mausbotComputer:
            executionEngine === "OPENMAUSBOT" ? mausbotComputer : null,
          scheduleCron: scheduleCron || null,
          heartbeatMinutes: heartbeatMinutes ? Number(heartbeatMinutes) : null,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Erro ao salvar agente.");
      setEditorOpen(false);
      await onRefresh();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Erro ao salvar.");
    } finally {
      setSaving(false);
    }
  }

  async function handleRunMission(e: React.FormEvent) {
    e.preventDefault();
    if (!missionAgentId || !missionObjective.trim()) return;
    setRunning(true);
    try {
      await fetch("/api/agents/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "execute",
          agentId: missionAgentId,
          objective: missionObjective.trim(),
        }),
      });
      setMissionObjective("");
      setMissionAgentId(null);
      await onRefresh();
    } finally {
      setRunning(false);
    }
  }

  async function handleApproval(runId: string, approved: boolean) {
    await fetch("/api/agents/run", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: approved ? "approve" : "reject",
        runId,
        note: approved
          ? "Aprovado no painel de Agentes Autônomos"
          : "Recusado — mantido em modo leitura",
      }),
    });
    await onRefresh();
  }

  async function handleDelete(id: string) {
    await fetch(`/api/agents?id=${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
    await onRefresh();
  }

  async function handleSaveQuickMemory(e: React.FormEvent) {
    e.preventDefault();
    if (!memoryAgent) return;
    setSaving(true);
    try {
      await fetch("/api/agents", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: memoryAgent.id,
          name: memoryAgent.name,
          handle: memoryAgent.handle,
          role: memoryAgent.role,
          description: memoryAgent.description,
          category: memoryAgent.category === "MANAGED" ? "MANAGED" : "CUSTOM",
          visibility: memoryAgent.visibility,
          autonomyMode: memoryAgent.autonomyMode,
          writePolicy: memoryAgent.writePolicy,
          primaryModelId: memoryAgent.primaryModelId,
          secondaryModelIds: parseSecondaryModelIds(
            memoryAgent.secondaryModelIdsJson,
            memoryAgent.fallbackModelId
          ),
          autoEconomyRouting: memoryAgent.autoEconomyRouting,
          pmariaTarget: memoryAgent.pmariaTarget,
          systemPrompt: memoryAgent.systemPrompt,
          enabledAppIds: JSON.parse(memoryAgent.enabledAppIdsJson || "[]"),
          enabledSkillIds: JSON.parse(memoryAgent.enabledSkillIdsJson || "[]"),
          memoryMarkdown: memoryDraft,
          heartbeatMinutes: memoryAgent.heartbeatMinutes,
        }),
      });
      setMemoryAgent(null);
      await onRefresh();
    } finally {
      setSaving(false);
    }
  }

  async function handleApprovalCard(
    approvalId: string,
    decision: "APPROVE" | "REJECT"
  ) {
    setDecidingApprovalId(approvalId);
    try {
      await fetch("/api/approvals", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ approvalId, decision }),
      });
      await onRefresh();
    } finally {
      setDecidingApprovalId(null);
    }
  }

  async function handleCreateSampleApproval(agent: AgentItem) {
    await fetch("/api/approvals/demo", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ agentHandle: agent.handle }),
    });
    await onRefresh();
  }

  function toggleItem(
    list: string[],
    id: string,
    setter: (v: string[]) => void
  ) {
    setter(list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);
  }

  const missionAgent = data.agents.find((a) => a.id === missionAgentId);
  const orchSecondaries = orchestrator
    ? parseSecondaryModelIds(
        orchestrator.secondaryModelIdsJson,
        orchestrator.fallbackModelId
      )
    : [];

  return (
    <div className="h-full overflow-y-auto p-6">
      <div className="mx-auto max-w-6xl space-y-6">
        <header className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-1.5 rounded-full border border-violet-500/30 bg-violet-500/10 px-2.5 py-0.5 text-[11px] font-medium text-violet-300">
              <Sparkles className="h-3 w-3" />
              Agentes Autônomos · Cadeia de LLMs & Economia de Tokens
            </div>
            <h1 className="mt-2 text-xl font-bold text-white">
              Studio de Agentes Autônomos & LLMs
            </h1>
            <p className="mt-1 text-xs text-zinc-400">
              Edite qualquer agente para definir a{" "}
              <strong className="text-white">LLM Padrão</strong> e uma{" "}
              <strong className="text-emerald-300">
                cadeia ordenada de LLMs Secundárias
              </strong>{" "}
              (failover se acabar créditos ou falhar) com troca automática por
              complexidade para economizar tokens.
            </p>
          </div>
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-4 py-2 text-xs font-semibold text-zinc-950 transition hover:bg-emerald-400"
          >
            <Plus className="h-4 w-4" />
            Criar Agente Autônomo
          </button>
        </header>

        {/* Master Orchestrator Command Card */}
        {orchestrator && (
          <section className="rounded-2xl border border-amber-500/35 bg-gradient-to-r from-amber-500/12 via-[#0f131b] to-emerald-500/10 p-5">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="flex items-start gap-3.5">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-amber-400 text-zinc-950">
                  <Crown className="h-5 w-5" />
                </span>
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-base font-bold text-white">
                      {orchestrator.name}
                    </h2>
                    <span className="rounded bg-amber-500/20 px-2 py-0.5 font-mono text-[11px] font-semibold text-amber-300">
                      @{orchestrator.handle}
                    </span>
                    <span className="rounded bg-emerald-500/20 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                      ORQUESTRADOR GERAL
                    </span>
                    {orchestrator.autoEconomyRouting && (
                      <span className="inline-flex items-center gap-1 rounded bg-sky-500/15 px-2 py-0.5 text-[10px] font-semibold text-sky-300">
                        <Zap className="h-2.5 w-2.5" />
                        Economia Auto ON
                      </span>
                    )}
                    {orchestrator.heartbeatMinutes && (
                      <span className="inline-flex items-center gap-1 rounded bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                        <Activity className="h-2.5 w-2.5" />
                        Heartbeat {orchestrator.heartbeatMinutes}m · 24/7
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-xs text-zinc-300">
                    {orchestrator.description}
                  </p>
                  <div className="mt-2 flex flex-wrap items-center gap-1.5 font-mono text-[11px] text-zinc-400">
                    <span className="text-white">
                      Padrão: {getModelMeta(orchestrator.primaryModelId)?.label ?? orchestrator.primaryModelId}
                    </span>
                    {orchSecondaries.map((sec, idx) => (
                      <span
                        key={sec}
                        className="rounded bg-black/40 px-1.5 py-0.5 text-[10px] text-zinc-300"
                      >
                        #{idx + 1} {getModelMeta(sec)?.label ?? sec}
                      </span>
                    ))}
                  </div>
                  <div className="mt-2.5 flex flex-wrap gap-1.5 text-[10px]">
                    {[
                      "criar_agente_no_time",
                      "delegar_para_agente",
                      "consultar_todos_agentes",
                      "acionar_app_externo (Approval Card)",
                      "MEMORY.md viva",
                    ].map((toolLabel) => (
                      <span
                        key={toolLabel}
                        className="inline-flex items-center gap-1 rounded bg-black/35 px-2 py-0.5 font-mono text-zinc-300"
                      >
                        <Wrench className="h-2.5 w-2.5 text-amber-400" />
                        {toolLabel}
                      </span>
                    ))}
                  </div>
                  {orchestrator.memoryMarkdown && (
                    <div className="mt-2.5 rounded-xl border border-white/8 bg-black/30 p-2.5 text-[11px] text-zinc-300">
                      <div className="mb-1 flex items-center justify-between">
                        <span className="inline-flex items-center gap-1 font-mono text-[10px] font-bold text-amber-300">
                          <BookMarked className="h-3 w-3" />
                          MEMORY.md do Orquestrador
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setMemoryAgent(orchestrator);
                            setMemoryDraft(orchestrator.memoryMarkdown || "");
                          }}
                          className="text-[10px] font-medium text-emerald-300 hover:underline"
                        >
                          Editar Memória
                        </button>
                      </div>
                      <p className="whitespace-pre-wrap text-[11px] text-zinc-300">
                        {orchestrator.memoryMarkdown}
                      </p>
                    </div>
                  )}
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => openEditModal(orchestrator)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/8 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-white/15"
                >
                  <Pencil className="h-3.5 w-3.5" />
                  Editar LLMs
                </button>
                {onOpenAgentInChat && (
                  <button
                    type="button"
                    onClick={() => onOpenAgentInChat(orchestrator.id)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-4 py-2 text-xs font-bold text-zinc-950 transition hover:bg-amber-300"
                  >
                    <MessageSquare className="h-3.5 w-3.5" />
                    Montar Time & Orquestrar
                  </button>
                )}
              </div>
            </div>
          </section>
        )}

        {/* Pending External Action Approval Cards (OpenMausBot pattern) */}
        {(data.pendingApprovals ?? []).filter((p) => p.status === "PENDING")
          .length > 0 && (
          <section className="space-y-2.5 rounded-2xl border border-amber-500/40 bg-amber-500/10 p-4">
            <h2 className="flex items-center gap-2 text-sm font-bold text-amber-300">
              <ShieldAlert className="h-4 w-4" />
              Approval Cards Pendentes (Ações Externas aguardando sua decisão)
            </h2>
            <div className="grid gap-3 md:grid-cols-2">
              {(data.pendingApprovals ?? [])
                .filter((p) => p.status === "PENDING")
                .map((card) => (
                  <div
                    key={card.id}
                    className="rounded-xl border border-amber-500/30 bg-[#0f131b] p-3.5"
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-bold text-white">
                        @{card.agentHandle} → {card.appName}
                      </span>
                      <span className="rounded bg-white/8 px-1.5 py-0.5 font-mono text-[10px] text-amber-300">
                        {card.toolName}
                      </span>
                    </div>
                    <p className="mt-1.5 text-xs text-zinc-300">
                      {card.actionSummary}
                    </p>
                    <pre className="mt-2 max-h-20 overflow-auto rounded bg-black/35 p-2 font-mono text-[10px] text-zinc-400">
                      {card.payloadJson}
                    </pre>
                    <div className="mt-3 flex justify-end gap-2">
                      <button
                        type="button"
                        disabled={decidingApprovalId === card.id}
                        onClick={() => handleApprovalCard(card.id, "REJECT")}
                        className="inline-flex items-center gap-1 rounded-lg border border-red-500/40 bg-red-500/15 px-2.5 py-1 text-xs text-red-200"
                      >
                        <XCircle className="h-3.5 w-3.5" />
                        Recusar
                      </button>
                      <button
                        type="button"
                        disabled={decidingApprovalId === card.id}
                        onClick={() => handleApprovalCard(card.id, "APPROVE")}
                        className="inline-flex items-center gap-1 rounded-lg bg-emerald-500 px-3 py-1 text-xs font-bold text-zinc-950"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Aprovar & Executar
                      </button>
                    </div>
                  </div>
                ))}
            </div>
          </section>
        )}

        {/* Category & PMARIA Filter */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-2">
            {[
              { id: "ALL", label: `Especialistas (${data.agents.filter((a) => a.handle !== "orquestrador").length})` },
              {
                id: "CUSTOM",
                label: `Personalizados (${data.agents.filter((a) => a.handle !== "orquestrador" && a.category === "CUSTOM").length})`,
              },
              {
                id: "MANAGED",
                label: `Gerenciados (${data.agents.filter((a) => a.handle !== "orquestrador" && a.category === "MANAGED").length})`,
              },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() =>
                  setFilterCat(tab.id as "ALL" | "CUSTOM" | "MANAGED")
                }
                className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                  filterCat === tab.id
                    ? "bg-emerald-500 text-zinc-950"
                    : "bg-white/5 text-zinc-400 hover:text-white"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap gap-1.5">
            {[
              { id: "ALL", label: "Todas PMARIAs" },
              { id: "COMPANY", label: "PMARIA Empresa" },
              { id: "PERSONAL", label: "PMARIA Pessoal" },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() =>
                  setFilterPmaria(tab.id as "ALL" | "COMPANY" | "PERSONAL")
                }
                className={`rounded-lg px-2.5 py-1 text-[11px] font-medium transition ${
                  filterPmaria === tab.id
                    ? "bg-violet-500 text-white"
                    : "bg-white/5 text-zinc-400 hover:text-white"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {/* Agents Grid */}
        <section className="grid gap-4 md:grid-cols-2">
          {visibleAgents.map((agent) => {
            const primary = getModelMeta(agent.primaryModelId);
            const secondaries = parseSecondaryModelIds(
              agent.secondaryModelIdsJson,
              agent.fallbackModelId
            ).filter((id) => id !== agent.primaryModelId);
            const isFree = primary?.tier === "FREE";
            let appCount = 0;
            let skillCount = 0;
            try {
              appCount = JSON.parse(agent.enabledAppIdsJson).length;
              skillCount = JSON.parse(agent.enabledSkillIdsJson).length;
            } catch {
              // ignore
            }

            return (
              <article
                key={agent.id}
                className="flex flex-col justify-between rounded-2xl border border-white/8 bg-[#0f131b] p-5"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-3">
                      <span
                        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-zinc-950"
                        style={{ backgroundColor: agent.avatarColor }}
                      >
                        <Bot className="h-5 w-5" />
                      </span>
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <h2 className="text-sm font-semibold text-white">
                            {agent.name}
                          </h2>
                          <span className="rounded bg-white/8 px-1.5 py-0.5 font-mono text-[10px] text-emerald-300">
                            @{agent.handle}
                          </span>
                        </div>
                        <p className="text-xs text-zinc-400">{agent.role}</p>
                      </div>
                    </div>

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => openEditModal(agent)}
                        title="Editar agente e LLMs"
                        className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1 text-[11px] font-medium text-zinc-200 transition hover:border-emerald-500/40 hover:bg-emerald-500/15 hover:text-emerald-300"
                      >
                        <Pencil className="h-3 w-3" />
                        Editar
                      </button>
                      {agent.category === "CUSTOM" && (
                        <button
                          type="button"
                          onClick={() => handleDelete(agent.id)}
                          aria-label="Excluir agente"
                          className="rounded-lg p-1.5 text-zinc-500 hover:bg-red-500/15 hover:text-red-300"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  <p className="mt-3 text-xs leading-relaxed text-zinc-400">
                    {agent.description || agent.systemPrompt}
                  </p>

                  {/* Primary + Secondary Failover Chain Box */}
                  <div className="mt-3.5 space-y-2 rounded-xl border border-white/8 bg-black/35 p-3 text-[11px]">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-zinc-200">
                        <Cpu className="h-3.5 w-3.5 text-emerald-400" />
                        <strong>{primary?.label ?? agent.primaryModelId}</strong>
                      </span>
                      <span
                        className={`rounded-md px-2 py-0.5 text-[10px] font-bold ${
                          isFree
                            ? "bg-emerald-500/15 text-emerald-300"
                            : "bg-amber-500/15 text-amber-300"
                        }`}
                      >
                        {isFree
                          ? "PADRÃO GRÁTIS · 0 CR."
                          : `PADRÃO PAGO · ${primary?.creditsPerRun ?? 5} CR.`}
                      </span>
                    </div>

                    {secondaries.length > 0 ? (
                      <div className="space-y-1">
                        <p className="text-[10px] text-zinc-500">
                          Cadeia de LLMs Secundárias (failover / economia):
                        </p>
                        <div className="flex flex-wrap gap-1">
                          {secondaries.map((secId, idx) => {
                            const meta = getModelMeta(secId);
                            return (
                              <span
                                key={secId}
                                className="inline-flex items-center gap-1 rounded bg-white/6 px-2 py-0.5 text-[10px] text-zinc-300"
                              >
                                <span className="font-mono text-emerald-400">
                                  #{idx + 1}
                                </span>
                                {meta?.label ?? secId}
                                <span className="text-[9px] text-zinc-500">
                                  ({meta?.tier === "FREE" ? "Grátis" : `${meta?.creditsPerRun ?? 5} cr.`})
                                </span>
                              </span>
                            );
                          })}
                        </div>
                      </div>
                    ) : (
                      <p className="text-[10px] text-zinc-500">
                        Sem LLMs secundárias configuradas — clique em{" "}
                        <strong className="text-zinc-300">Editar</strong> para
                        adicionar failover.
                      </p>
                    )}

                    <div className="flex items-center justify-between border-t border-white/6 pt-1.5 text-[10px]">
                      <span
                        className={
                          agent.autoEconomyRouting
                            ? "inline-flex items-center gap-1 font-medium text-sky-300"
                            : "text-zinc-500"
                        }
                      >
                        <Zap className="h-3 w-3" />
                        {agent.autoEconomyRouting
                          ? "Economia Automática de Tokens: ATIVA"
                          : "Economia Automática: Desativada (usa sempre Padrão)"}
                      </span>
                    </div>
                  </div>

                  {/* Governance & PMARIA Badges */}
                  <div className="mt-3 flex flex-wrap gap-1.5 text-[10px]">
                    {agent.executionEngine === "OPENMAUSBOT" && (
                      <span className="rounded-md border border-cyan-500/30 bg-cyan-500/15 px-2 py-0.5 font-bold text-cyan-300">
                        Motor: OpenMausBot
                        {agent.mausbotComputer && agent.mausbotComputer !== "none"
                          ? ` · ${agent.mausbotComputer}`
                          : ""}
                      </span>
                    )}
                    <span
                      className={`rounded-md px-2 py-0.5 font-bold ${
                        agent.pmariaTarget === "PERSONAL"
                          ? "bg-violet-500/20 text-violet-300"
                          : agent.pmariaTarget === "BOTH"
                          ? "bg-amber-500/20 text-amber-300"
                          : "bg-emerald-500/15 text-emerald-300"
                      }`}
                    >
                      PMARIA:{" "}
                      {agent.pmariaTarget === "PERSONAL"
                        ? "Pessoal"
                        : agent.pmariaTarget === "BOTH"
                        ? "Empresa + Pessoal"
                        : "Empresa"}
                    </span>
                    <span className="rounded-md bg-violet-500/15 px-2 py-0.5 font-medium text-violet-300">
                      {agent.autonomyMode}
                    </span>
                    <span className="rounded-md bg-sky-500/15 px-2 py-0.5 font-medium text-sky-300">
                      Escrita: {agent.writePolicy}
                    </span>
                    <span className="rounded-md bg-white/6 px-2 py-0.5 text-zinc-300">
                      Visibilidade: {agent.visibility}
                    </span>
                    <span className="rounded-md bg-white/6 px-2 py-0.5 text-zinc-300">
                      {appCount} Apps · {skillCount} Skills
                    </span>
                    {agent.heartbeatMinutes ? (
                      <span className="inline-flex items-center gap-1 rounded-md bg-emerald-500/15 px-2 py-0.5 font-semibold text-emerald-300">
                        <Activity className="h-2.5 w-2.5" />
                        Heartbeat {agent.heartbeatMinutes}m · 24/7
                      </span>
                    ) : null}
                  </div>

                  {/* Living Memory (MEMORY.md) + Active Tools Preview on Card */}
                  <div className="mt-3 rounded-xl border border-white/8 bg-black/30 p-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1 font-mono text-[10px] font-bold text-amber-300">
                        <BookMarked className="h-3 w-3" />
                        MEMORY.md (Memória Viva)
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setMemoryAgent(agent);
                          setMemoryDraft(agent.memoryMarkdown || "");
                        }}
                        className="text-[10px] font-semibold text-emerald-300 hover:underline"
                      >
                        Editar Memória
                      </button>
                    </div>
                    <p className="mt-1 line-clamp-2 whitespace-pre-wrap text-[11px] text-zinc-300">
                      {agent.memoryMarkdown ||
                        "Sem memórias salvas ainda — o agente atualiza este bloco automaticamente entre conversas."}
                    </p>
                    <div className="mt-2 flex flex-wrap gap-1 border-t border-white/6 pt-2 text-[9px] text-zinc-400">
                      <span className="inline-flex items-center gap-0.5 rounded bg-white/6 px-1.5 py-0.5 font-mono">
                        <Wrench className="h-2.5 w-2.5 text-emerald-400" />
                        Brain PMARIA
                      </span>
                      <span className="inline-flex items-center gap-0.5 rounded bg-white/6 px-1.5 py-0.5 font-mono">
                        <Wrench className="h-2.5 w-2.5 text-amber-400" />
                        MEMORY.md
                      </span>
                      <span className="inline-flex items-center gap-0.5 rounded bg-white/6 px-1.5 py-0.5 font-mono">
                        <Wrench className="h-2.5 w-2.5 text-sky-400" />
                        Apps/Composio/MCP
                      </span>
                    </div>
                  </div>
                </div>

                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-white/8 pt-3">
                  <button
                    type="button"
                    onClick={() => handleCreateSampleApproval(agent)}
                    className="inline-flex items-center gap-1 rounded-lg border border-amber-500/35 bg-amber-500/10 px-2.5 py-1.5 text-[11px] font-medium text-amber-300 transition hover:bg-amber-500/20"
                  >
                    <ShieldAlert className="h-3 w-3" />
                    Testar Approval Card
                  </button>
                  <div className="flex gap-2">
                    {onOpenAgentInChat && (
                      <button
                        type="button"
                        onClick={() => onOpenAgentInChat(agent.id)}
                        className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1.5 text-xs font-medium text-zinc-200 transition hover:bg-white/10"
                      >
                        <MessageSquare className="h-3.5 w-3.5" />
                        Chat
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setMissionAgentId(agent.id);
                        setMissionObjective(
                          `Execute um diagnóstico completo com base no Brain PMARIA da ${data.organization.name} e proponha as 3 ações prioritárias.`
                        );
                      }}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500/15 px-3 py-1.5 text-xs font-semibold text-emerald-300 transition hover:bg-emerald-500/25"
                    >
                      <Play className="h-3.5 w-3.5" />
                      Missão Autônoma
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </section>

        {/* Autonomous Runs & Human-in-the-Loop Approvals */}
        <section className="space-y-3">
          <h2 className="text-sm font-semibold text-white">
            Execuções Autônomas & Aprovações Humanas ({data.agentRuns.length})
          </h2>
          {data.agentRuns.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-white/12 p-6 text-center text-xs text-zinc-500">
              Nenhuma missão autônoma disparada ainda. Clique em{" "}
              <strong className="text-zinc-300">Missão Autônoma</strong> em
              qualquer agente acima para acompanhar os passos.
            </div>
          ) : (
            <div className="space-y-3">
              {data.agentRuns.map((run) => (
                <article
                  key={run.id}
                  className="rounded-2xl border border-white/10 bg-[#0f131b] p-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="rounded bg-white/10 px-2 py-0.5 font-mono text-xs text-emerald-300">
                        @{run.agent.handle}
                      </span>
                      <span className="text-xs font-semibold text-white">
                        {run.objective}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 text-[11px]">
                      <span className="rounded bg-white/6 px-2 py-0.5 font-mono text-zinc-400">
                        {run.modelUsed} ({run.modelTier})
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-semibold ${
                          run.status === "AWAITING_APPROVAL"
                            ? "bg-amber-500/20 text-amber-300"
                            : run.status === "COMPLETED"
                            ? "bg-emerald-500/20 text-emerald-300"
                            : "bg-sky-500/20 text-sky-300"
                        }`}
                      >
                        {run.status === "AWAITING_APPROVAL" ? (
                          <ShieldAlert className="h-3 w-3" />
                        ) : run.status === "COMPLETED" ? (
                          <CheckCircle2 className="h-3 w-3" />
                        ) : (
                          <Clock className="h-3 w-3" />
                        )}
                        {run.status}
                      </span>
                    </div>
                  </div>

                  <ol className="mt-3 space-y-1.5 border-l border-white/10 pl-3">
                    {run.steps.map((st) => (
                      <li key={st.id} className="text-xs">
                        <span className="font-semibold text-zinc-200">
                          {st.stepOrder}. {st.title}
                        </span>
                        <p className="text-[11px] text-zinc-400">{st.detail}</p>
                      </li>
                    ))}
                  </ol>

                  {run.outputSummary && (
                    <details className="mt-3 rounded-xl bg-black/35 p-3">
                      <summary className="cursor-pointer text-xs font-medium text-emerald-300">
                        Ver relatório gerado pelo agente
                      </summary>
                      <div className="mt-2 whitespace-pre-wrap text-xs leading-relaxed text-zinc-300">
                        {run.outputSummary}
                      </div>
                    </details>
                  )}

                  {run.status === "AWAITING_APPROVAL" && (
                    <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3">
                      <p className="text-xs text-amber-200">
                        <strong>Aprovação Humana (Human-in-the-loop):</strong>{" "}
                        autorizar gravação na pasta{" "}
                        <code className="text-amber-100">
                          05_IA_Brain_e_Agentes
                        </code>{" "}
                        e despacho nos Apps autorizados?
                      </p>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => handleApproval(run.id, false)}
                          className="inline-flex items-center gap-1 rounded-lg border border-red-500/40 bg-red-500/15 px-3 py-1.5 text-xs font-medium text-red-200 hover:bg-red-500/25"
                        >
                          <XCircle className="h-3.5 w-3.5" />
                          Recusar
                        </button>
                        <button
                          type="button"
                          onClick={() => handleApproval(run.id, true)}
                          className="inline-flex items-center gap-1 rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-zinc-950 hover:bg-emerald-400"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Aprovar Escrita
                        </button>
                      </div>
                    </div>
                  )}
                </article>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Create / Edit Autonomous Agent Modal */}
      <ModalDialog
        open={editorOpen}
        onClose={() => setEditorOpen(false)}
        title={
          editingAgentId
            ? `Editar Agente — @${handle}`
            : "Criar Agente Autônomo"
        }
        subtitle="Configure a LLM Padrão, a cadeia ordenada de LLMs Secundárias (failover) e a Economia Automática de Tokens."
      >
        <form onSubmit={handleSaveAgent} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs text-zinc-300">
                Nome do Agente
              </label>
              <input
                required
                autoFocus
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ex.: Auditor Financeiro"
                className="w-full rounded-lg border border-white/10 bg-black/40 px-3 py-2 text-sm text-white outline-none focus:border-emerald-500"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-zinc-300">
                @handle (menção no chat)
              </label>
              <input
                required
                disabled={handle === "orquestrador" && Boolean(editingAgentId)}
                value={handle}
                onChange={(e) => setHandle(e.target.value)}
                placeholder="auditor-fin"
                className="w-full rounded-lg border border-white/10 bg-black/40 px-3 py-2 font-mono text-sm text-white outline-none focus:border-emerald-500 disabled:opacity-50"
              />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs text-zinc-300">
                Função / Especialidade
              </label>
              <input
                required
                value={role}
                onChange={(e) => setRole(e.target.value)}
                placeholder="Ex.: Conciliação e Fluxo de Caixa"
                className="w-full rounded-lg border border-white/10 bg-black/40 px-3 py-2 text-sm text-white outline-none focus:border-emerald-500"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-zinc-300">
                Compartilhamento / Equipe
              </label>
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={visibility}
                  onChange={(e) =>
                    setVisibility(
                      e.target.value as "PRIVATE" | "TEAM" | "COMPANY"
                    )
                  }
                  className="rounded-lg border border-white/10 bg-black/40 px-2 py-2 text-xs text-white"
                >
                  <option value="COMPANY">Empresa</option>
                  <option value="TEAM">Equipe</option>
                  <option value="PRIVATE">Privado</option>
                </select>
                <select
                  value={teamId}
                  onChange={(e) => setTeamId(e.target.value)}
                  className="rounded-lg border border-white/10 bg-black/40 px-2 py-2 text-xs text-white"
                >
                  <option value="">Sem time</option>
                  {data.teams.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          {/* Primary LLM + Ordered Secondary Failover Chain + Token Economy */}
          <div className="space-y-3 rounded-xl border border-emerald-500/30 bg-emerald-500/[0.06] p-3.5">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-semibold text-emerald-300">
                Motor de LLMs: Padrão + Secundárias (Failover & Economia)
              </p>
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-medium text-zinc-200">
                1. LLM Padrão (Principal)
              </label>
              <select
                value={primaryModelId}
                onChange={(e) => {
                  const next = e.target.value;
                  setPrimaryModelId(next);
                  setSecondaryModelIds((prev) => prev.filter((id) => id !== next));
                }}
                className="w-full rounded-lg border border-white/15 bg-[#0d121a] px-2.5 py-2 text-xs text-white"
              >
                <optgroup label="LLMs Gratuitas / Locais (0 créditos)">
                  {freeModels.map((m) => (
                    <option key={m.id} value={m.id}>
                      [GRÁTIS · 0 cr.] {m.label}
                    </option>
                  ))}
                </optgroup>
                <optgroup label="LLMs Pagas / Frontier (Créditos)">
                  {paidModels.map((m) => (
                    <option key={m.id} value={m.id}>
                      [PAGO · {m.creditsPerRun} cr.] {m.label}
                    </option>
                  ))}
                </optgroup>
              </select>
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-medium text-zinc-200">
                2. LLMs Secundárias (ordem de failover se faltar créditos ou não
                responder)
              </label>
              <div className="flex gap-2">
                <select
                  value={secondaryPicker}
                  onChange={(e) => setSecondaryPicker(e.target.value)}
                  className="flex-1 rounded-lg border border-white/10 bg-[#0d121a] px-2.5 py-1.5 text-xs text-white"
                >
                  <optgroup label="LLMs Gratuitas / Locais (0 créditos)">
                    {freeModels.map((m) => (
                      <option key={m.id} value={m.id}>
                        [GRÁTIS] {m.label}
                      </option>
                    ))}
                  </optgroup>
                  <optgroup label="LLMs Pagas / Frontier">
                    {paidModels.map((m) => (
                      <option key={m.id} value={m.id}>
                        [{m.creditsPerRun} cr.] {m.label}
                      </option>
                    ))}
                  </optgroup>
                </select>
                <button
                  type="button"
                  onClick={addSecondaryModel}
                  className="inline-flex items-center gap-1 rounded-lg bg-white/10 px-3 py-1.5 text-xs font-semibold text-emerald-300 transition hover:bg-emerald-500/20"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Adicionar
                </button>
              </div>

              {secondaryModelIds.length > 0 ? (
                <ul className="mt-2 space-y-1.5">
                  {secondaryModelIds.map((secId, idx) => {
                    const meta = getModelMeta(secId);
                    return (
                      <li
                        key={secId}
                        className="flex items-center justify-between gap-2 rounded-lg border border-white/10 bg-black/40 px-2.5 py-1.5 text-xs"
                      >
                        <div className="flex min-w-0 items-center gap-2">
                          <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 font-mono text-[10px] font-bold text-emerald-300">
                            #{idx + 1}
                          </span>
                          <span className="truncate text-zinc-200">
                            {meta?.label ?? secId}
                          </span>
                          <span
                            className={`rounded px-1.5 py-0.5 text-[9px] font-bold ${
                              meta?.tier === "FREE"
                                ? "bg-emerald-500/15 text-emerald-300"
                                : "bg-amber-500/15 text-amber-300"
                            }`}
                          >
                            {meta?.tier === "FREE"
                              ? "GRÁTIS"
                              : `${meta?.creditsPerRun ?? 5} cr.`}
                          </span>
                        </div>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => moveSecondary(idx, -1)}
                            aria-label="Subir prioridade"
                            className="rounded p-1 text-zinc-400 hover:bg-white/10 hover:text-white disabled:opacity-30"
                          >
                            <ArrowUp className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === secondaryModelIds.length - 1}
                            onClick={() => moveSecondary(idx, 1)}
                            aria-label="Descer prioridade"
                            className="rounded p-1 text-zinc-400 hover:bg-white/10 hover:text-white disabled:opacity-30"
                          >
                            <ArrowDown className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => removeSecondaryModel(secId)}
                            aria-label="Remover secundária"
                            className="rounded p-1 text-zinc-400 hover:bg-red-500/20 hover:text-red-300"
                          >
                            <X className="h-3 w-3" />
                          </button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p className="mt-1.5 text-[11px] text-zinc-500">
                  Adicione 1 ou mais LLMs secundárias para failover automático e
                  economia de tokens.
                </p>
              )}
            </div>

            <label className="flex items-start gap-2.5 rounded-lg border border-sky-500/25 bg-sky-500/10 p-2.5 text-xs text-sky-100">
              <input
                type="checkbox"
                checked={autoEconomyRouting}
                onChange={(e) => setAutoEconomyRouting(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded"
              />
              <span>
                <strong>Economia Automática de Tokens (Roteamento Dinâmico)</strong>
                <span className="mt-0.5 block text-[11px] text-sky-200/80">
                  Muda automaticamente entre a LLM Padrão e as Secundárias
                  conforme o pedido: perguntas simples vão para a LLM mais
                  barata/gratuita; análises complexas escalam para a LLM mais
                  capaz.
                </span>
              </span>
            </label>

            {/* Motor de Execução: Muda AI Gateway vs OpenMausBot Harness */}
            <div className="grid gap-3 rounded-xl border border-cyan-500/25 bg-cyan-500/5 p-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-cyan-200">
                  Motor de Execução
                </label>
                <select
                  value={executionEngine}
                  onChange={(e) =>
                    setExecutionEngine(
                      e.target.value as "MUDA_GATEWAY" | "OPENMAUSBOT"
                    )
                  }
                  className="w-full rounded-lg border border-white/10 bg-black/50 px-2.5 py-2 text-xs text-white outline-none focus:border-cyan-400"
                >
                  <option value="MUDA_GATEWAY">
                    Muda AI Gateway (APIs Cloud / Gratuitas)
                  </option>
                  <option value="OPENMAUSBOT">
                    OpenMausBot Harness (CLIs locais + Computer Use)
                  </option>
                </select>
                <p className="mt-1 text-[10px] text-zinc-400">
                  No modo OpenMausBot, o agente roda no Harness local (:8799) com
                  fallback automático para o Muda Gateway se estiver offline.
                </p>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-cyan-200">
                  Computador do Bot (OpenMausBot)
                </label>
                <select
                  value={mausbotComputer}
                  disabled={executionEngine !== "OPENMAUSBOT"}
                  onChange={(e) =>
                    setMausbotComputer(
                      e.target.value as
                        | "none"
                        | "local"
                        | "vm"
                        | "cloud"
                        | "browser"
                    )
                  }
                  className="w-full rounded-lg border border-white/10 bg-black/50 px-2.5 py-2 text-xs text-white outline-none focus:border-cyan-400 disabled:opacity-40"
                >
                  <option value="none">Apenas Chat / Ferramentas</option>
                  <option value="browser">Navegador Embutido</option>
                  <option value="local">Este Mac (Computer Use Local)</option>
                  <option value="vm">VM Local Isolada</option>
                  <option value="cloud">Cloud Desktop (Boat)</option>
                </select>
              </div>
            </div>
          </div>

          {/* PMARIA Structure Association */}
          <div className="rounded-xl border border-violet-500/25 bg-violet-500/[0.06] p-3">
            <label className="mb-1.5 block text-xs font-semibold text-violet-200">
              Estrutura PMARIA Associada a este Agente
            </label>
            <select
              value={pmariaTarget}
              onChange={(e) =>
                setPmariaTarget(
                  e.target.value as "COMPANY" | "PERSONAL" | "BOTH"
                )
              }
              className="w-full rounded-lg border border-white/15 bg-[#0d121a] px-3 py-2 text-xs text-white"
            >
              <option value="COMPANY">
                PMARIA da Empresa ({data.organization.name} — compartilhada)
              </option>
              <option value="PERSONAL">
                Minha PMARIA Pessoal (100% privada de {data.user.name})
              </option>
              <option value="BOTH">
                Ambas (PMARIA da Empresa + Minha PMARIA Pessoal)
              </option>
            </select>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs text-zinc-300">
                Autonomia
              </label>
              <select
                value={autonomyMode}
                onChange={(e) =>
                  setAutonomyMode(
                    e.target.value as
                      | "COPILOT"
                      | "SEMI_AUTONOMOUS"
                      | "AUTONOMOUS"
                  )
                }
                className="w-full rounded-lg border border-white/10 bg-black/40 px-2.5 py-2 text-xs text-white"
              >
                <option value="COPILOT">Copiloto (Chat)</option>
                <option value="SEMI_AUTONOMOUS">Semi-Autônomo</option>
                <option value="AUTONOMOUS">Autônomo 24/7</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs text-zinc-300">
                Regra de Escrita
              </label>
              <select
                value={writePolicy}
                onChange={(e) =>
                  setWritePolicy(
                    e.target.value as
                      | "READ_ONLY"
                      | "APPROVAL_REQUIRED"
                      | "AUTO_APPROVED"
                  )
                }
                className="w-full rounded-lg border border-white/10 bg-black/40 px-2.5 py-2 text-xs text-white"
              >
                <option value="READ_ONLY">Somente Leitura</option>
                <option value="APPROVAL_REQUIRED">Aprovação Humana</option>
                <option value="AUTO_APPROVED">Escrita Automática</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs text-zinc-300">
                Heartbeat 24/7 (min)
              </label>
              <input
                type="number"
                min={1}
                value={heartbeatMinutes}
                onChange={(e) => setHeartbeatMinutes(e.target.value)}
                placeholder="Ex.: 60 (acorda a cada 1h)"
                className="w-full rounded-lg border border-white/10 bg-black/40 px-2.5 py-2 font-mono text-xs text-white"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs text-zinc-300">
              Memória Viva do Agente (MEMORY.md — editável & persistente)
            </label>
            <textarea
              rows={2}
              value={memoryMarkdown}
              onChange={(e) => setMemoryMarkdown(e.target.value)}
              placeholder="- Preferências, aprendizados contínuos e regras que este agente lembra entre conversas..."
              className="w-full rounded-lg border border-white/10 bg-black/40 px-3 py-2 font-mono text-[11px] text-white outline-none focus:border-emerald-500"
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <p className="mb-1.5 text-xs text-zinc-300">Apps Autorizados</p>
              <div className="max-h-24 space-y-1 overflow-y-auto rounded-lg border border-white/10 bg-black/30 p-2">
                {data.apps.map((app) => (
                  <label
                    key={app.id}
                    className="flex items-center gap-2 text-xs text-zinc-300"
                  >
                    <input
                      type="checkbox"
                      checked={selectedApps.includes(app.id)}
                      onChange={() =>
                        toggleItem(selectedApps, app.id, setSelectedApps)
                      }
                    />
                    <span className="truncate">{app.name}</span>
                  </label>
                ))}
              </div>
            </div>
            <div>
              <p className="mb-1.5 text-xs text-zinc-300">
                Skills da Biblioteca
              </p>
              <div className="max-h-24 space-y-1 overflow-y-auto rounded-lg border border-white/10 bg-black/30 p-2">
                {data.libraryItems.map((sk) => (
                  <label
                    key={sk.id}
                    className="flex items-center gap-2 text-xs text-zinc-300"
                  >
                    <input
                      type="checkbox"
                      checked={selectedSkills.includes(sk.id)}
                      onChange={() =>
                        toggleItem(selectedSkills, sk.id, setSelectedSkills)
                      }
                    />
                    <span className="truncate">{sk.title}</span>
                  </label>
                ))}
              </div>
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs text-zinc-300">
              Descrição curta
            </label>
            <input
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Resumo do propósito deste agente"
              className="w-full rounded-lg border border-white/10 bg-black/40 px-3 py-1.5 text-xs text-white"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs text-zinc-300">
              Instruções do Agente (System Prompt)
            </label>
            <textarea
              required
              rows={3}
              value={systemPrompt}
              onChange={(e) => setSystemPrompt(e.target.value)}
              placeholder="Descreva exatamente como este agente pensa e executa..."
              className="w-full rounded-lg border border-white/10 bg-black/40 px-3 py-2 text-xs text-white outline-none focus:border-emerald-500"
            />
          </div>

          {formError && (
            <p className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-300">
              {formError}
            </p>
          )}

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setEditorOpen(false)}
              className="rounded-lg border border-white/10 px-4 py-2 text-xs text-zinc-300"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-emerald-500 px-4 py-2 text-xs font-semibold text-zinc-950 hover:bg-emerald-400 disabled:opacity-50"
            >
              {saving
                ? "Salvando..."
                : editingAgentId
                ? "Salvar Alterações"
                : "Criar Agente"}
            </button>
          </div>
        </form>
      </ModalDialog>

      {/* Quick Living Memory (MEMORY.md) Editor Modal */}
      <ModalDialog
        open={Boolean(memoryAgent)}
        onClose={() => setMemoryAgent(null)}
        title={`MEMORY.md — @${memoryAgent?.handle ?? ""}`}
        subtitle="Memória viva persistente deste agente (estilo OpenMausBot). Editável por você e atualizada automaticamente pelo agente."
      >
        <form onSubmit={handleSaveQuickMemory} className="space-y-4">
          <textarea
            rows={7}
            autoFocus
            value={memoryDraft}
            onChange={(e) => setMemoryDraft(e.target.value)}
            placeholder="- Regras aprendidas, preferências de formato, decisões importantes..."
            className="w-full rounded-xl border border-white/10 bg-black/40 p-3 font-mono text-xs text-white outline-none focus:border-emerald-500"
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setMemoryAgent(null)}
              className="rounded-lg border border-white/10 px-4 py-2 text-xs text-zinc-300"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-emerald-500 px-4 py-2 text-xs font-semibold text-zinc-950"
            >
              {saving ? "Salvando..." : "Salvar MEMORY.md"}
            </button>
          </div>
        </form>
      </ModalDialog>

      {/* Run Mission Modal */}
      <ModalDialog
        open={Boolean(missionAgentId)}
        onClose={() => setMissionAgentId(null)}
        title={`Disparar Missão — ${missionAgent?.name ?? ""}`}
        subtitle={`LLM Padrão: ${missionAgent?.primaryModelId ?? ""} · Política: ${missionAgent?.writePolicy ?? ""}`}
      >
        <form onSubmit={handleRunMission} className="space-y-4">
          <div>
            <label className="mb-1 block text-xs text-zinc-300">
              Objetivo da Missão Autônoma
            </label>
            <textarea
              required
              autoFocus
              rows={4}
              value={missionObjective}
              onChange={(e) => setMissionObjective(e.target.value)}
              className="w-full rounded-lg border border-white/10 bg-black/40 px-3 py-2 text-sm text-white outline-none focus:border-emerald-500"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setMissionAgentId(null)}
              className="rounded-lg border border-white/10 px-4 py-2 text-xs text-zinc-300"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={running}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-4 py-2 text-xs font-semibold text-zinc-950"
            >
              <Play className="h-3.5 w-3.5" />
              {running ? "Executando passos..." : "Iniciar Execução"}
            </button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
