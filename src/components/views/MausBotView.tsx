"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Bot,
  Cpu,
  ExternalLink,
  Loader2,
  Play,
  Plus,
  RefreshCw,
  Send,
  Square,
  Terminal,
  Wifi,
  WifiOff,
} from "lucide-react";
import type { BootstrapData } from "@/types/mudaos";
import type { MausBotStatus } from "@/lib/mausbot-bridge";

interface MausBotViewProps {
  data: BootstrapData;
  onRefresh: () => Promise<void>;
}

export function MausBotView({ data, onRefresh }: MausBotViewProps) {
  const [status, setStatus] = useState<MausBotStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [starting, setStarting] = useState(false);
  const [stopping, setStopping] = useState(false);
  const [tab, setTab] = useState<"embed" | "bridge">("embed");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Quick dispatch state
  const [selectedBotId, setSelectedBotId] = useState("");
  const [dispatchText, setDispatchText] = useState("");
  const [dispatching, setDispatching] = useState(false);

  // Sync MudaOS agent -> OpenMausBot
  const [creatingBotName, setCreatingBotName] = useState<string | null>(null);
  const [syncingAction, setSyncingAction] = useState<string | null>(null);

  const fetchStatus = useCallback(async () => {
    try {
      const res = await fetch("/api/mausbot", { cache: "no-store" });
      if (!res.ok) throw new Error("Falha ao consultar status do OpenMausBot.");
      const json = (await res.json()) as MausBotStatus;
      setStatus(json);
      if (json.bots.length > 0) {
        setSelectedBotId((prev) => prev || json.bots[0].id);
      }
      setError(null);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Erro ao consultar ponte do OpenMausBot."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchStatus();
    const timer = setInterval(fetchStatus, 8000);
    return () => clearInterval(timer);
  }, [fetchStatus]);

  async function handleStart() {
    setStarting(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch("/api/mausbot", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "start" }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Falha ao iniciar OpenMausBot.");
      if (json.status) setStatus(json.status);
      setNotice(
        "OpenMausBot acionado. Se o Vite ainda estiver compilando, aguarde alguns segundos e clique em Atualizar."
      );
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao iniciar OpenMausBot.");
    } finally {
      setStarting(false);
    }
  }

  async function handleStop() {
    setStopping(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch("/api/mausbot", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "stop" }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Falha ao parar OpenMausBot.");
      if (json.status) setStatus(json.status);
      setNotice("Serviços do OpenMausBot gerenciados pelo MudaOS encerrados.");
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao parar OpenMausBot.");
    } finally {
      setStopping(false);
    }
  }

  async function handleDispatch(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedBotId || !dispatchText.trim()) return;
    setDispatching(true);
    setError(null);
    setNotice(null);
    try {
      const bot = status?.bots.find((b) => b.id === selectedBotId);
      const res = await fetch("/api/mausbot", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "send_message",
          botId: selectedBotId,
          text: dispatchText.trim(),
          threadId: bot?.threadId ?? undefined,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Erro ao enviar mensagem.");
      setDispatchText("");
      setNotice(
        `Missão enviada para "${bot?.name ?? selectedBotId}" e registrada na Auditoria do MudaOS.`
      );
      await fetchStatus();
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao disparar missão.");
    } finally {
      setDispatching(false);
    }
  }

  async function handleMirrorAgent(agent: BootstrapData["agents"][number]) {
    setCreatingBotName(agent.name);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch("/api/mausbot", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "create_bot",
          name: agent.name,
          instructions: `[Espelhado do MudaOS @${agent.handle} — ${agent.role}]\n\n${agent.systemPrompt}`,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Erro ao espelhar agente.");
      setNotice(`Agente "${agent.name}" criado no OpenMausBot com sucesso.`);
      await fetchStatus();
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao espelhar agente.");
    } finally {
      setCreatingBotName(null);
    }
  }

  async function handleBulkSync(
    action: "sync_to_mausbot" | "import_from_mausbot"
  ) {
    setSyncingAction(action);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch("/api/mausbot", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Erro na sincronização.");
      if (action === "sync_to_mausbot") {
        setNotice(
          `Sincronização concluída: ${json.summary.created} criado(s), ${json.summary.linked} vinculado(s) no OpenMausBot.`
        );
      } else {
        setNotice(
          `Importação concluída: ${json.summary.imported} bot(s) importado(s) como agentes @handle no MudaOS.`
        );
      }
      await fetchStatus();
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao sincronizar.");
    } finally {
      setSyncingAction(null);
    }
  }

  const hasManaged = Boolean(
    status?.managedPids.harness || status?.managedPids.ui
  );

  return (
    <div className="flex h-full flex-col gap-4 p-4 lg:p-6">
      {/* Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-zinc-900/70 p-4">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-400">
            <Cpu className="h-5 w-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-base font-semibold text-white">
                OpenMausBot Embarcado
              </h2>
              {status?.version && (
                <span className="rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[11px] font-medium text-emerald-300">
                  v{status.version}
                </span>
              )}
            </div>
            <p className="text-xs text-zinc-400">
              Runtime local de agentes (Claude, Codex, Grok CLIs, Computer Use &
              Composio) rodando em <code className="text-zinc-300">openmausbot/</code>
            </p>
          </div>
        </div>

        {/* Status pills & Controls */}
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs ${
              status?.harnessOnline
                ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                : "border-zinc-700 bg-zinc-800/80 text-zinc-400"
            }`}
          >
            {status?.harnessOnline ? (
              <Wifi className="h-3.5 w-3.5" />
            ) : (
              <WifiOff className="h-3.5 w-3.5" />
            )}
            Harness :8799
          </span>

          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs ${
              status?.uiOnline
                ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                : "border-zinc-700 bg-zinc-800/80 text-zinc-400"
            }`}
          >
            {status?.uiOnline ? (
              <Wifi className="h-3.5 w-3.5" />
            ) : (
              <WifiOff className="h-3.5 w-3.5" />
            )}
            UI :5199
          </span>

          {(!status?.harnessOnline || !status?.uiOnline) && (
            <button
              type="button"
              onClick={handleStart}
              disabled={starting}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-zinc-950 transition hover:bg-emerald-400 disabled:opacity-50"
            >
              {starting ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Play className="h-3.5 w-3.5" />
              )}
              {starting ? "Iniciando..." : "Iniciar OpenMausBot"}
            </button>
          )}

          {hasManaged && (
            <button
              type="button"
              onClick={handleStop}
              disabled={stopping}
              className="inline-flex items-center gap-1.5 rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-1.5 text-xs font-medium text-red-300 transition hover:bg-red-500/20 disabled:opacity-50"
            >
              <Square className="h-3.5 w-3.5" />
              {stopping ? "Parando..." : "Parar"}
            </button>
          )}

          <button
            type="button"
            onClick={fetchStatus}
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-2.5 py-1.5 text-xs text-zinc-200 transition hover:bg-white/10"
            title="Atualizar status"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Atualizar
          </button>

          {status?.uiOnline && (
            <a
              href={status.uiUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-2.5 py-1.5 text-xs text-zinc-200 transition hover:bg-white/10"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              Nova aba
            </a>
          )}
        </div>
      </div>

      {/* Mode Switcher */}
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => setTab("embed")}
          className={`rounded-xl px-3.5 py-2 text-xs font-medium transition ${
            tab === "embed"
              ? "bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-500/40"
              : "bg-zinc-900/60 text-zinc-400 hover:text-zinc-200"
          }`}
        >
          Workspace OpenMausBot (Embutido)
        </button>
        <button
          type="button"
          onClick={() => setTab("bridge")}
          className={`rounded-xl px-3.5 py-2 text-xs font-medium transition ${
            tab === "bridge"
              ? "bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-500/40"
              : "bg-zinc-900/60 text-zinc-400 hover:text-zinc-200"
          }`}
        >
          Ponte Harness & Sincronização ({status?.bots.length ?? 0} bots)
        </button>
      </div>

      {error && (
        <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-2.5 text-xs text-red-300">
          {error}
        </div>
      )}
      {notice && (
        <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-xs text-emerald-300">
          {notice}
        </div>
      )}

      {/* Content */}
      {loading ? (
        <div className="flex flex-1 items-center justify-center rounded-2xl border border-white/10 bg-zinc-900/50">
          <div className="flex items-center gap-2 text-xs text-zinc-400">
            <Loader2 className="h-4 w-4 animate-spin text-emerald-400" />
            Verificando Harness OpenMausBot...
          </div>
        </div>
      ) : tab === "embed" ? (
        status?.uiOnline ? (
          <div className="relative flex-1 overflow-hidden rounded-2xl border border-white/10 bg-black">
            <iframe
              src={status.uiUrl}
              title="OpenMausBot Workspace"
              className="h-full min-h-[640px] w-full border-0"
              allow="clipboard-read; clipboard-write; microphone"
            />
          </div>
        ) : (
          <div className="flex flex-1 flex-col items-center justify-center gap-4 rounded-2xl border border-dashed border-white/15 bg-zinc-900/40 p-8 text-center">
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-500/15 text-emerald-400">
              <Terminal className="h-7 w-7" />
            </div>
            <div className="max-w-lg space-y-2">
              <h3 className="text-base font-semibold text-white">
                OpenMausBot está instalado em <code>openmausbot/</code>, mas os
                serviços locais ainda estão parados
              </h3>
              <p className="text-xs text-zinc-400">
                Clique no botão abaixo para subir automaticamente o Harness
                Server (<code>127.0.0.1:8799</code>) e a UI (
                <code>127.0.0.1:5199</code>), ou rode{" "}
                <code className="rounded bg-black/50 px-1.5 py-0.5 text-emerald-300">
                  pnpm dev:all
                </code>{" "}
                no terminal do MudaOS.
              </p>
            </div>
            <button
              type="button"
              onClick={handleStart}
              disabled={starting}
              className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-5 py-2.5 text-xs font-semibold text-zinc-950 transition hover:bg-emerald-400 disabled:opacity-50"
            >
              {starting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Play className="h-4 w-4" />
              )}
              {starting ? "Iniciando OpenMausBot..." : "Iniciar OpenMausBot Agora"}
            </button>
          </div>
        )
      ) : (
        <div className="grid flex-1 gap-4 lg:grid-cols-2">
          {/* Left: Live Bots & Dispatch */}
          <div className="flex flex-col gap-4 rounded-2xl border border-white/10 bg-zinc-900/60 p-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-white">
                Bots no Harness OpenMausBot
              </h3>
              <span className="text-xs text-zinc-400">
                {status?.harnessOnline ? "Conectado" : "Harness offline"}
              </span>
            </div>

            {!status?.harnessOnline ? (
              <p className="rounded-xl border border-white/10 bg-black/30 p-4 text-xs text-zinc-400">
                Inicie o OpenMausBot para listar os bots e disparar missões pelo
                Harness (<code>:8799</code>).
              </p>
            ) : status.bots.length === 0 ? (
              <p className="rounded-xl border border-white/10 bg-black/30 p-4 text-xs text-zinc-400">
                Nenhum bot criado ainda no OpenMausBot. Crie um na aba Embutido
                ou espelhe um agente do MudaOS ao lado.
              </p>
            ) : (
              <div className="space-y-2">
                {status.bots.map((bot) => (
                  <button
                    key={bot.id}
                    type="button"
                    onClick={() => setSelectedBotId(bot.id)}
                    className={`flex w-full items-center justify-between rounded-xl border p-3 text-left transition ${
                      selectedBotId === bot.id
                        ? "border-emerald-500/50 bg-emerald-500/10"
                        : "border-white/10 bg-black/30 hover:border-white/20"
                    }`}
                  >
                    <div className="flex items-center gap-2.5">
                      <Bot className="h-4 w-4 text-emerald-400" />
                      <div>
                        <p className="text-xs font-medium text-white">
                          {bot.name}
                          {bot.chiefOfStaff && (
                            <span className="ml-2 rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] text-amber-300">
                              Chief of Staff
                            </span>
                          )}
                        </p>
                        <p className="text-[11px] text-zinc-400">
                          {[bot.provider, bot.model, bot.computer]
                            .filter(Boolean)
                            .join(" · ") || "Configuração padrão"}
                        </p>
                      </div>
                    </div>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${
                        bot.busy
                          ? "bg-amber-500/20 text-amber-300"
                          : "bg-emerald-500/15 text-emerald-300"
                      }`}
                    >
                      {bot.busy ? "Trabalhando" : "Pronto"}
                    </span>
                  </button>
                ))}
              </div>
            )}

            {/* Quick Dispatch Form */}
            <form onSubmit={handleDispatch} className="mt-auto space-y-2.5 pt-2">
              <label className="block text-xs font-medium text-zinc-300">
                Enviar missão direta ao bot selecionado (com registro na
                Auditoria do MudaOS)
              </label>
              <textarea
                rows={3}
                value={dispatchText}
                onChange={(e) => setDispatchText(e.target.value)}
                disabled={!status?.harnessOnline || !selectedBotId}
                placeholder="Ex.: Revise o relatório do trimestre e prepare o resumo executivo..."
                className="w-full rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-xs text-white outline-none focus:border-emerald-500 disabled:opacity-50"
              />
              <button
                type="submit"
                disabled={
                  dispatching ||
                  !status?.harnessOnline ||
                  !selectedBotId ||
                  !dispatchText.trim()
                }
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-4 py-2 text-xs font-semibold text-zinc-950 transition hover:bg-emerald-400 disabled:opacity-50"
              >
                {dispatching ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Send className="h-3.5 w-3.5" />
                )}
                Disparar no OpenMausBot
              </button>
            </form>
          </div>

          {/* Right: Mirror MudaOS Agents into OpenMausBot */}
          <div className="flex flex-col gap-3 rounded-2xl border border-white/10 bg-zinc-900/60 p-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-white">
                  Sincronização Bidirecional MudaOS ↔ OpenMausBot
                </h3>
                <p className="text-xs text-zinc-400">
                  Espelhe agentes corporativos para o OpenMausBot ou importe bots
                  do OpenMausBot como agentes <code>@handle</code> no MudaOS.
                </p>
              </div>
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => handleBulkSync("sync_to_mausbot")}
                  disabled={!status?.harnessOnline || Boolean(syncingAction)}
                  className="inline-flex items-center gap-1 rounded-lg bg-emerald-500/15 px-2.5 py-1.5 text-[11px] font-medium text-emerald-300 transition hover:bg-emerald-500/25 disabled:opacity-40"
                >
                  {syncingAction === "sync_to_mausbot" && (
                    <Loader2 className="h-3 w-3 animate-spin" />
                  )}
                  Exportar Todos → OpenMausBot
                </button>
                <button
                  type="button"
                  onClick={() => handleBulkSync("import_from_mausbot")}
                  disabled={!status?.harnessOnline || Boolean(syncingAction)}
                  className="inline-flex items-center gap-1 rounded-lg bg-cyan-500/15 px-2.5 py-1.5 text-[11px] font-medium text-cyan-300 transition hover:bg-cyan-500/25 disabled:opacity-40"
                >
                  {syncingAction === "import_from_mausbot" && (
                    <Loader2 className="h-3 w-3 animate-spin" />
                  )}
                  Importar Bots → MudaOS
                </button>
              </div>
            </div>

            {status?.connectors && status.connectors.length > 0 && (
              <div className="rounded-xl border border-white/10 bg-black/30 p-3">
                <p className="mb-1.5 text-[11px] font-medium text-zinc-300">
                  Apps Conectados no OpenMausBot (Composio)
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {status.connectors.map((c) => (
                    <span
                      key={c.slug}
                      className={`rounded-md px-2 py-0.5 text-[10px] ${
                        c.connected
                          ? "bg-emerald-500/15 text-emerald-300"
                          : "bg-white/5 text-zinc-400"
                      }`}
                    >
                      {c.name}
                    </span>
                  ))}
                </div>
              </div>
            )}
            <div className="space-y-2 overflow-y-auto">
              {data.agents.map((agent) => (
                <div
                  key={agent.id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-black/30 p-3"
                >
                  <div className="min-w-0">
                    <p className="truncate text-xs font-medium text-white">
                      {agent.name}{" "}
                      <span className="text-emerald-400">@{agent.handle}</span>
                    </p>
                    <p className="truncate text-[11px] text-zinc-400">
                      {agent.role}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleMirrorAgent(agent)}
                    disabled={
                      !status?.harnessOnline || creatingBotName === agent.name
                    }
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1.5 text-[11px] font-medium text-emerald-300 transition hover:bg-emerald-500/20 disabled:opacity-40"
                  >
                    {creatingBotName === agent.name ? (
                      <Loader2 className="h-3 w-3 animate-spin" />
                    ) : (
                      <Plus className="h-3 w-3" />
                    )}
                    Espelhar
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
