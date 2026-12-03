"use client";

import { useState } from "react";
import {
  Activity,
  CheckCircle2,
  Clock,
  Play,
  Plus,
  Radar,
  Workflow,
} from "lucide-react";
import type { BootstrapData } from "@/types/mudaos";
import { ModalDialog } from "@/components/ui/ModalDialog";

interface WorkflowsViewProps {
  data: BootstrapData;
  activeWorkspaceId: string;
  onRefresh: () => Promise<void>;
}

export function WorkflowsView({
  data,
  activeWorkspaceId,
  onRefresh,
}: WorkflowsViewProps) {
  const [modalOpen, setModalOpen] = useState(false);
  const [runningId, setRunningId] = useState<string | null>(null);
  const [heartbeatBusy, setHeartbeatBusy] = useState(false);
  const [heartbeatMsg, setHeartbeatMsg] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [kind, setKind] = useState<"WORKFLOW" | "ROUTINE" | "VIGIA">("VIGIA");
  const [triggerType, setTriggerType] = useState<"MANUAL" | "SCHEDULE" | "WEBHOOK" | "EVENT">("SCHEDULE");
  const [scheduleExpr, setScheduleExpr] = useState("A cada 2 horas");
  const [brainQuery, setBrainQuery] = useState("");
  const [agentHandle, setAgentHandle] = useState(data.agents[0]?.handle ?? "vigia-ops");
  const [notifyProvider, setNotifyProvider] = useState("whatsapp");
  const [requireApproval, setRequireApproval] = useState(true);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      await fetch("/api/workflows", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "create",
          name,
          description,
          kind,
          triggerType,
          scheduleExpr,
          workspaceId: activeWorkspaceId,
          brainQuery,
          agentHandle,
          notifyProvider,
          requireApproval,
        }),
      });
      setName("");
      setDescription("");
      setBrainQuery("");
      setModalOpen(false);
      await onRefresh();
    } finally {
      setSaving(false);
    }
  }

  async function handleRun(workflowId: string) {
    setRunningId(workflowId);
    try {
      await fetch("/api/workflows", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "run", workflowId }),
      });
      await onRefresh();
    } finally {
      setRunningId(null);
    }
  }

  async function handleHeartbeatCycle() {
    setHeartbeatBusy(true);
    setHeartbeatMsg(null);
    try {
      const res = await fetch("/api/scheduler", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ forceAll: true }),
      });
      const json = await res.json();
      setHeartbeatMsg(
        `Ciclo Heartbeat 24/7 concluído: ${json.executedCount ?? 0} rotina(s)/agente(s) executados.`
      );
      await onRefresh();
    } finally {
      setHeartbeatBusy(false);
    }
  }

  return (
    <div className="h-full overflow-y-auto p-6">
      <div className="mx-auto max-w-6xl space-y-6">
        <header className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-medium text-emerald-300">
              <Radar className="h-3 w-3" />
              Automações, Rotinas da Equipe & Vigias 24/7
            </div>
            <h1 className="mt-2 text-xl font-bold text-white">
              Fluxos de Trabalho & Vigias
            </h1>
            <p className="mt-1 text-xs text-zinc-400">
              Encadeie consultas ao Brain PMARIA, Agentes Autônomos (em LLMs
              gratuitas ou pagas), aprovações humanas e disparos via Apps
              (WhatsApp, Slack, Drive, Webhooks).
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={heartbeatBusy}
              onClick={handleHeartbeatCycle}
              className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-3.5 py-2 text-xs font-semibold text-emerald-300 transition hover:bg-emerald-500/20 disabled:opacity-50"
            >
              <Activity className="h-3.5 w-3.5" />
              {heartbeatBusy
                ? "Executando Heartbeat..."
                : "Disparar Heartbeat 24/7"}
            </button>
            <button
              type="button"
              onClick={() => setModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-4 py-2 text-xs font-semibold text-zinc-950 transition hover:bg-emerald-400"
            >
              <Plus className="h-4 w-4" />
              Novo Fluxo / Vigia
            </button>
          </div>
        </header>

        {heartbeatMsg && (
          <div className="rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-4 py-2.5 text-xs text-emerald-200">
            {heartbeatMsg}
          </div>
        )}

        {/* Workflows Cards */}
        <section className="grid gap-4 md:grid-cols-2">
          {data.workflows.map((wf) => {
            let steps: Array<{ id: string; type: string; title: string }> = [];
            try {
              steps = JSON.parse(wf.stepsJson);
            } catch {
              steps = [];
            }

            return (
              <article
                key={wf.id}
                className="flex flex-col justify-between rounded-2xl border border-white/8 bg-[#0f131b] p-5"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[10px] font-bold ${
                        wf.kind === "VIGIA"
                          ? "bg-violet-500/20 text-violet-300"
                          : wf.kind === "ROUTINE"
                          ? "bg-amber-500/20 text-amber-300"
                          : "bg-sky-500/20 text-sky-300"
                      }`}
                    >
                      {wf.kind === "VIGIA" ? (
                        <Activity className="h-3 w-3" />
                      ) : (
                        <Workflow className="h-3 w-3" />
                      )}
                      {wf.kind}
                    </span>
                    <span className="inline-flex items-center gap-1 text-[11px] text-zinc-400">
                      <Clock className="h-3 w-3" />
                      {wf.scheduleExpr || wf.triggerType}
                    </span>
                  </div>

                  <h2 className="mt-3 text-base font-semibold text-white">
                    {wf.name}
                  </h2>
                  <p className="mt-1 text-xs text-zinc-400">{wf.description}</p>

                  <ol className="mt-4 space-y-1.5 rounded-xl bg-black/35 p-3">
                    {steps.map((st, idx) => (
                      <li
                        key={st.id || idx}
                        className="flex items-center gap-2 text-xs text-zinc-300"
                      >
                        <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-500/15 font-mono text-[10px] font-bold text-emerald-300">
                          {idx + 1}
                        </span>
                        <span className="truncate">{st.title}</span>
                      </li>
                    ))}
                  </ol>
                </div>

                <div className="mt-4 flex items-center justify-between border-t border-white/8 pt-3">
                  <span className="text-[11px] text-zinc-500">
                    Visibilidade: {wf.visibility}
                  </span>
                  <button
                    type="button"
                    disabled={runningId === wf.id}
                    onClick={() => handleRun(wf.id)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500/15 px-3 py-1.5 text-xs font-semibold text-emerald-300 transition hover:bg-emerald-500/25 disabled:opacity-50"
                  >
                    <Play className="h-3.5 w-3.5" />
                    {runningId === wf.id ? "Executando..." : "Executar Agora"}
                  </button>
                </div>
              </article>
            );
          })}
        </section>

        {/* Recent Workflow Runs */}
        <section className="space-y-3">
          <h2 className="text-sm font-semibold text-white">
            Histórico de Execuções ({data.workflowRuns.length})
          </h2>
          {data.workflowRuns.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-white/12 p-6 text-center text-xs text-zinc-500">
              Clique em <strong className="text-zinc-300">Executar Agora</strong>{" "}
              em qualquer Vigia ou Rotina acima para acompanhar os logs.
            </div>
          ) : (
            <div className="space-y-3">
              {data.workflowRuns.map((run) => {
                let logs: Array<{
                  step: string;
                  type: string;
                  summary: string;
                }> = [];
                try {
                  logs = JSON.parse(run.logsJson);
                } catch {
                  logs = [];
                }

                return (
                  <article
                    key={run.id}
                    className="rounded-2xl border border-white/8 bg-[#0f131b] p-4"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                        <span className="text-xs font-semibold text-white">
                          {run.workflow.name}
                        </span>
                        <span className="rounded bg-white/8 px-1.5 py-0.5 text-[10px] text-zinc-400">
                          {run.workflow.kind}
                        </span>
                      </div>
                      <span className="text-[11px] text-zinc-500">
                        {run.creditsCharged} créditos ·{" "}
                        {new Date(run.startedAt).toLocaleString("pt-BR")}
                      </span>
                    </div>
                    <div className="mt-3 space-y-1.5 border-l border-white/10 pl-3">
                      {logs.map((l, i) => (
                        <div key={i} className="text-xs">
                          <span className="font-medium text-zinc-200">
                            {l.step}
                          </span>
                          <p className="text-[11px] text-zinc-400">{l.summary}</p>
                        </div>
                      ))}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      </div>

      <ModalDialog
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Criar Fluxo de Trabalho / Vigia 24/7"
        subtitle="Monte uma cadeia automatizada conectando Brain PMARIA, Agente e App de notificação."
      >
        <form onSubmit={handleCreate} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs text-zinc-300">Nome</label>
              <input
                required
                autoFocus
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ex.: Vigia de Leads Parados no CRM"
                className="w-full rounded-lg border border-white/10 bg-black/40 px-3 py-2 text-sm text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-zinc-300">Tipo</label>
              <select
                value={kind}
                onChange={(e) =>
                  setKind(e.target.value as "WORKFLOW" | "ROUTINE" | "VIGIA")
                }
                className="w-full rounded-lg border border-white/10 bg-black/40 px-3 py-2 text-sm text-white"
              >
                <option value="VIGIA">Vigia 24/7 (Monitoramento)</option>
                <option value="ROUTINE">Rotina Compartilhada</option>
                <option value="WORKFLOW">Workflow Multi-Etapas</option>
              </select>
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs text-zinc-300">
              Objetivo / Descrição
            </label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full rounded-lg border border-white/10 bg-black/40 px-3 py-2 text-sm text-white"
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs text-zinc-300">Gatilho</label>
              <select
                value={triggerType}
                onChange={(e) =>
                  setTriggerType(
                    e.target.value as "MANUAL" | "SCHEDULE" | "WEBHOOK" | "EVENT"
                  )
                }
                className="w-full rounded-lg border border-white/10 bg-black/40 px-3 py-2 text-xs text-white"
              >
                <option value="SCHEDULE">Agendamento (Cron/Recorrente)</option>
                <option value="MANUAL">Disparo Manual</option>
                <option value="WEBHOOK">Webhook Externo</option>
                <option value="EVENT">Evento de App / Drive</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs text-zinc-300">
                Frequência / Expressão
              </label>
              <input
                value={scheduleExpr}
                onChange={(e) => setScheduleExpr(e.target.value)}
                placeholder="Ex.: Diariamente às 08h00"
                className="w-full rounded-lg border border-white/10 bg-black/40 px-3 py-2 text-xs text-white"
              />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs text-zinc-300">
                Agente Executor
              </label>
              <select
                value={agentHandle}
                onChange={(e) => setAgentHandle(e.target.value)}
                className="w-full rounded-lg border border-white/10 bg-black/40 px-3 py-2 text-xs text-white"
              >
                {data.agents.map((a) => (
                  <option key={a.id} value={a.handle}>
                    @{a.handle} — {a.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs text-zinc-300">
                Canal / App de Saída
              </label>
              <select
                value={notifyProvider}
                onChange={(e) => setNotifyProvider(e.target.value)}
                className="w-full rounded-lg border border-white/10 bg-black/40 px-3 py-2 text-xs text-white"
              >
                <option value="whatsapp">WhatsApp (Alertas)</option>
                <option value="slack">Slack Corporativo</option>
                <option value="google-drive">Google Drive (05_IA)</option>
                <option value="webhook">Webhook Customizado</option>
              </select>
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs text-zinc-300">
              Consulta ao Brain PMARIA (Etapa 1)
            </label>
            <input
              value={brainQuery}
              onChange={(e) => setBrainQuery(e.target.value)}
              placeholder="Ex.: SLA, churn, metas comerciais, playbook..."
              className="w-full rounded-lg border border-white/10 bg-black/40 px-3 py-2 text-xs text-white"
            />
          </div>

          <label className="flex items-center gap-2 text-xs text-zinc-200">
            <input
              type="checkbox"
              checked={requireApproval}
              onChange={(e) => setRequireApproval(e.target.checked)}
            />
            Exigir validação humana antes de disparar ações externas
          </label>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="rounded-lg border border-white/10 px-4 py-2 text-xs text-zinc-300"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-emerald-500 px-4 py-2 text-xs font-semibold text-zinc-950"
            >
              {saving ? "Criando..." : "Salvar Fluxo"}
            </button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
