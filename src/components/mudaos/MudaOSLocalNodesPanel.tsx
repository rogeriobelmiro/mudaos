import { useCallback, useEffect, useState } from "react";
import {
  Check,
  Cloud,
  Copy,
  Download,
  ExternalLink,
  Laptop,
  Loader2,
  Monitor,
  Plus,
  RefreshCw,
  Send,
  Terminal,
  Trash2,
  Wifi,
  WifiOff,
} from "lucide-react";
import {
  getAgentConnectionMode,
  getLocalAgentUrl,
  setAgentConnectionMode,
  setLocalAgentUrl,
  type AgentConnectionMode,
} from "@/lib/relay-server";

interface LocalBotSummary {
  id: string;
  name: string;
  model?: string;
}

interface PublicLocalNode {
  id: string;
  name: string;
  localUrl: string;
  tokenPrefix: string;
  hostname?: string;
  platform?: string;
  version?: string;
  bots: LocalBotSummary[];
  online: boolean;
  createdAt: string;
  lastSeenAt: string | null;
}

interface LocalNodeTask {
  id: string;
  nodeId: string;
  action: "bot_message" | "pmaria_scan";
  botId?: string;
  botName?: string;
  prompt: string;
  requestedBy: string;
  status: "queued" | "running" | "completed" | "failed";
  output?: string;
  error?: string;
  createdAt: string;
  completedAt?: string | null;
}

function statusLabel(status: LocalNodeTask["status"]): string {
  if (status === "completed") return "Concluído";
  if (status === "failed") return "Falhou";
  if (status === "running") return "Executando";
  return "Na fila";
}

function statusPillClass(status: LocalNodeTask["status"]): string {
  if (status === "completed") return "bg-success/15 text-success";
  if (status === "failed") return "bg-danger/10 text-danger";
  if (status === "running") return "bg-warning/15 text-warning";
  return "bg-control text-ink-secondary";
}

export function MudaOSLocalNodesPanel({
  mudaFetch,
}: {
  mudaFetch: (url: string, init?: RequestInit) => Promise<Response>;
}) {
  const [agentMode, setAgentMode] = useState<AgentConnectionMode>(() => getAgentConnectionMode());
  const [localUrlInput, setLocalUrlInput] = useState(() => getLocalAgentUrl());
  const [localTestMsg, setLocalTestMsg] = useState<string | null>(null);
  const [testingLocal, setTestingLocal] = useState(false);

  const [nodes, setNodes] = useState<PublicLocalNode[]>([]);
  const [tasks, setTasks] = useState<LocalNodeTask[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [showAddForm, setShowAddForm] = useState(false);
  const [newNodeName, setNewNodeName] = useState("");
  const [newNodeUrl, setNewNodeUrl] = useState("http://127.0.0.1:8799");
  const [creating, setCreating] = useState(false);
  const [createdCommand, setCreatedCommand] = useState<string | null>(null);
  const [copiedCmd, setCopiedCmd] = useState(false);

  const [promptByNode, setPromptByNode] = useState<Record<string, string>>({});
  const [botByNode, setBotByNode] = useState<Record<string, string>>({});
  const [dispatchingNode, setDispatchingNode] = useState<string | null>(null);

  const loadNodes = useCallback(async () => {
    try {
      const res = await mudaFetch("/api/mudaos/local-nodes");
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as { nodes?: PublicLocalNode[]; tasks?: LocalNodeTask[] };
      setNodes(Array.isArray(data.nodes) ? data.nodes : []);
      setTasks(Array.isArray(data.tasks) ? data.tasks : []);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao carregar computadores locais.");
    } finally {
      setLoading(false);
    }
  }, [mudaFetch]);

  useEffect(() => {
    void loadNodes();
    const timer = window.setInterval(() => void loadNodes(), 8000);
    return () => window.clearInterval(timer);
  }, [loadNodes]);

  async function handleTestDirectLocal() {
    const clean = localUrlInput.trim().replace(/\/+$/, "") || "http://127.0.0.1:8799";
    setLocalAgentUrl(clean);
    setLocalUrlInput(clean);
    setTestingLocal(true);
    setLocalTestMsg(null);
    try {
      // Connectivity probe to a user-entered URL, not this app's own server:
      // serverFetch would rewrite it by agent mode, so this stays a raw fetch.
      const res = await globalThis.fetch(`${clean}/api/health`, { signal: AbortSignal.timeout(4000) });
      if (!res.ok) {
        setLocalTestMsg(`Servidor local respondeu HTTP ${res.status}. Verifique se está rodando nesta máquina.`);
        return;
      }
      setLocalTestMsg(`Agente Local online em ${clean}. Clique em "Usar Agente Local" para alternar.`);
    } catch {
      setLocalTestMsg(
        `Não foi possível acessar ${clean} neste navegador. Rode o servidor local na máquina ("pnpm dev:all" ou app Desktop).`,
      );
    } finally {
      setTestingLocal(false);
    }
  }

  function handleSwitchMode(next: AgentConnectionMode) {
    const clean = localUrlInput.trim().replace(/\/+$/, "") || "http://127.0.0.1:8799";
    setLocalAgentUrl(clean);
    setAgentConnectionMode(next);
    setAgentMode(next);
    window.location.reload();
  }

  async function handleCreateNode(e: React.FormEvent) {
    e.preventDefault();
    if (!newNodeName.trim()) return;
    setCreating(true);
    setError(null);
    setCreatedCommand(null);
    try {
      const res = await mudaFetch("/api/mudaos/local-nodes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: newNodeName.trim(), localUrl: newNodeUrl.trim() }),
      });
      const data = (await res.json()) as { error?: string; bridgeCommand?: string };
      if (!res.ok) throw new Error(data.error || "Erro ao cadastrar computador.");
      setCreatedCommand(data.bridgeCommand ?? null);
      setNewNodeName("");
      setShowAddForm(false);
      await loadNodes();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao cadastrar computador.");
    } finally {
      setCreating(false);
    }
  }

  async function handleDeleteNode(nodeId: string) {
    try {
      const res = await mudaFetch(`/api/mudaos/local-nodes/${encodeURIComponent(nodeId)}`, {
        method: "DELETE",
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      await loadNodes();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao remover computador.");
    }
  }

  async function handleDispatchTask(node: PublicLocalNode) {
    const prompt = (promptByNode[node.id] ?? "").trim();
    if (!prompt) return;
    const selectedBotId = botByNode[node.id] || node.bots[0]?.id;
    const selectedBot = node.bots.find((b) => b.id === selectedBotId);
    setDispatchingNode(node.id);
    setError(null);
    try {
      const res = await mudaFetch(`/api/mudaos/local-nodes/${encodeURIComponent(node.id)}/dispatch`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt,
          ...(selectedBot ? { botId: selectedBot.id, botName: selectedBot.name } : {}),
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(data.error || "Erro ao enviar tarefa.");
      setPromptByNode((prev) => ({ ...prev, [node.id]: "" }));
      await loadNodes();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao enviar tarefa.");
    } finally {
      setDispatchingNode(null);
    }
  }

  return (
    <div className="space-y-5">
      {error && (
        <div className="rounded-xl border border-danger/30 bg-danger/10 px-3.5 py-2.5 text-xs text-danger">
          {error}
        </div>
      )}

      {/* Camada 1: Seletor Direto Nuvem 24h <-> Agente Local */}
      <div className="rounded-2xl border border-hairline bg-card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-ink">
              Camada 1 · Conexão Direta do Navegador (Nuvem 24h ⇄ Local)
            </h3>
            <p className="text-xs text-ink-secondary">
              Alterne os chats de <strong className="text-ink">Times &amp; Agentes</strong> entre o servidor 24h da Hostinger e o MudaBot rodando neste computador (arquivos locais, terminal e CLIs).
            </p>
          </div>
          <div className="inline-flex rounded-xl border border-hairline bg-inset p-1">
            <button
              type="button"
              onClick={() => handleSwitchMode("cloud")}
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                agentMode === "cloud"
                  ? "bg-accent text-accent-ink shadow-sm"
                  : "text-ink-secondary hover:text-ink"
              }`}
            >
              <Cloud className="h-3.5 w-3.5" />
              Nuvem 24h
            </button>
            <button
              type="button"
              onClick={() => handleSwitchMode("local")}
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                agentMode === "local"
                  ? "bg-accent text-accent-ink shadow-sm"
                  : "text-ink-secondary hover:text-ink"
              }`}
            >
              <Monitor className="h-3.5 w-3.5" />
              Agente Local
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            type="url"
            value={localUrlInput}
            onChange={(e) => setLocalUrlInput(e.target.value)}
            placeholder="http://127.0.0.1:8799"
            className="min-w-[240px] flex-1 rounded-xl border border-hairline bg-inset px-3 py-2 text-xs text-ink outline-none focus:border-focus"
          />
          <button
            type="button"
            onClick={() => void handleTestDirectLocal()}
            disabled={testingLocal}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-hairline bg-control px-3 py-2 text-xs font-medium text-ink hover:bg-ink/[0.06] disabled:opacity-50"
          >
            {testingLocal ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Wifi className="h-3.5 w-3.5" />}
            Testar Local
          </button>
        </div>

        {localTestMsg && (
          <div className="rounded-xl border border-hairline bg-inset px-3 py-2 text-xs text-ink-secondary">
            {localTestMsg}
          </div>
        )}
      </div>

      {/* Camada 2: Ponte Reversa para Computadores & Agentes Locais */}
      <div className="rounded-2xl border border-hairline bg-card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-ink">
              Camada 2 · Ponte Reversa Segura (Acesso Remoto &amp; Equipe)
            </h3>
            <p className="text-xs text-ink-secondary">
              Conecte seus computadores à nuvem sem abrir portas no roteador para disparar tarefas locais pelo celular ou de outro lugar.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void loadNodes()}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-hairline bg-control px-3 py-1.5 text-xs text-ink-secondary hover:text-ink"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
              Atualizar
            </button>
            <button
              type="button"
              onClick={() => setShowAddForm((prev) => !prev)}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-accent px-3.5 py-1.5 text-xs font-medium text-accent-ink transition hover:opacity-90"
            >
              <Plus className="h-3.5 w-3.5" />
              Conectar Computador
            </button>
          </div>
        </div>

        {showAddForm && (
          <form onSubmit={handleCreateNode} className="grid gap-3 rounded-xl border border-hairline bg-inset p-4 md:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs text-ink-secondary">Nome do Computador</label>
              <input
                type="text"
                required
                value={newNodeName}
                onChange={(e) => setNewNodeName(e.target.value)}
                placeholder="Ex: MacBook Rogério"
                className="w-full rounded-xl border border-hairline bg-card px-3 py-2 text-xs text-ink outline-none focus:border-focus"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-ink-secondary">URL do Servidor Local</label>
              <input
                type="url"
                value={newNodeUrl}
                onChange={(e) => setNewNodeUrl(e.target.value)}
                placeholder="http://127.0.0.1:8799"
                className="w-full rounded-xl border border-hairline bg-card px-3 py-2 text-xs text-ink outline-none focus:border-focus"
              />
            </div>
            <div className="flex items-end gap-2">
              <button
                type="submit"
                disabled={creating}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-accent px-4 py-2 text-xs font-medium text-accent-ink hover:opacity-90 disabled:opacity-50"
              >
                {creating && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Gerar Token &amp; Comando
              </button>
            </div>
          </form>
        )}

        {createdCommand && (
          <div className="rounded-xl border border-accent-border bg-raised p-4 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-accent-text">
                <Terminal className="h-3.5 w-3.5" />
                Execute este comando na pasta do MudaOS no computador local (token exibido uma única vez):
              </span>
              <button
                type="button"
                onClick={() => {
                  void navigator.clipboard.writeText(createdCommand);
                  setCopiedCmd(true);
                  window.setTimeout(() => setCopiedCmd(false), 2000);
                }}
                className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-hairline bg-control px-2.5 py-1 text-xs text-ink hover:bg-ink/[0.06]"
              >
                {copiedCmd ? <Check className="h-3 w-3 text-success" /> : <Copy className="h-3 w-3" />}
                {copiedCmd ? "Copiado" : "Copiar Comando"}
              </button>
            </div>
            <pre className="overflow-x-auto rounded-lg border border-hairline bg-inset p-2.5 font-mono text-[11px] text-ink">
              {createdCommand}
            </pre>
          </div>
        )}

        {nodes.length === 0 ? (
          <div className="rounded-xl border border-hairline bg-inset p-6 text-center text-xs text-ink-secondary">
            Nenhum computador conectado ainda. Clique em <strong className="text-ink">+ Conectar Computador</strong> para gerar o comando da ponte local.
          </div>
        ) : (
          <div className="space-y-3">
            {nodes.map((node) => (
              <div key={node.id} className="rounded-xl border border-hairline bg-inset p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <Laptop className="h-4 w-4 text-accent-text" />
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-semibold text-ink">{node.name}</span>
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-medium ${
                            node.online ? "bg-success/15 text-success" : "bg-control text-ink-secondary"
                          }`}
                        >
                          {node.online ? <Wifi className="h-2.5 w-2.5" /> : <WifiOff className="h-2.5 w-2.5" />}
                          {node.online ? "Online" : "Offline"}
                        </span>
                      </div>
                      <p className="text-[11px] text-ink-secondary">
                        {node.hostname ? `${node.hostname} · ` : ""}
                        {node.platform ? `${node.platform} · ` : ""}
                        {node.localUrl} · Token {node.tokenPrefix}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleDeleteNode(node.id)}
                    title="Remover computador"
                    className="cursor-pointer rounded-lg p-1.5 text-ink-tertiary hover:bg-danger/10 hover:text-danger"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>

                {node.bots.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[11px] text-ink-secondary">Agentes locais:</span>
                    {node.bots.map((b) => (
                      <span
                        key={b.id}
                        className="rounded-md border border-hairline bg-card px-2 py-0.5 text-[11px] text-ink"
                      >
                        {b.name}
                      </span>
                    ))}
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-2">
                  {node.bots.length > 0 && (
                    <select
                      value={botByNode[node.id] ?? node.bots[0]?.id ?? ""}
                      onChange={(e) => setBotByNode((prev) => ({ ...prev, [node.id]: e.target.value }))}
                      className="rounded-xl border border-hairline bg-card px-2.5 py-2 text-xs text-ink"
                    >
                      {node.bots.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.name}
                        </option>
                      ))}
                    </select>
                  )}
                  <input
                    type="text"
                    value={promptByNode[node.id] ?? ""}
                    onChange={(e) => setPromptByNode((prev) => ({ ...prev, [node.id]: e.target.value }))}
                    placeholder="Enviar missão remota para o agente deste computador..."
                    className="min-w-[220px] flex-1 rounded-xl border border-hairline bg-card px-3 py-2 text-xs text-ink outline-none focus:border-focus"
                  />
                  <button
                    type="button"
                    disabled={dispatchingNode === node.id || !(promptByNode[node.id] ?? "").trim()}
                    onClick={() => void handleDispatchTask(node)}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-accent px-3.5 py-2 text-xs font-medium text-accent-ink hover:opacity-90 disabled:opacity-40"
                  >
                    {dispatchingNode === node.id ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Send className="h-3.5 w-3.5" />
                    )}
                    Executar Local
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        {tasks.length > 0 && (
          <div className="space-y-2 border-t border-hairline pt-3">
            <h4 className="text-xs font-semibold text-ink">Últimas Tarefas Remotas</h4>
            <div className="space-y-1.5">
              {tasks.slice(0, 8).map((task) => (
                <div
                  key={task.id}
                  className="flex flex-wrap items-start justify-between gap-2 rounded-xl border border-hairline bg-inset px-3 py-2 text-xs"
                >
                  <div className="space-y-0.5">
                    <div className="font-medium text-ink">
                      {task.botName ? `[${task.botName}] ` : ""}
                      {task.prompt}
                    </div>
                    {(task.output || task.error) && (
                      <div className="text-[11px] text-ink-secondary">{task.error || task.output}</div>
                    )}
                  </div>
                  <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-medium ${statusPillClass(task.status)}`}>
                    {statusLabel(task.status)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Camada 3: Instalador Desktop (.dmg / .exe) */}
      <div className="rounded-2xl border border-hairline bg-card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-ink">
              Camada 3 · App Desktop Instalável (macOS .dmg / Windows .exe)
            </h3>
            <p className="text-xs text-ink-secondary">
              Distribua o aplicativo com a marca e ícone do MudaOS para clientes usarem os agentes locais sem abrir terminal.
            </p>
          </div>
          <a
            href="https://github.com/rogeriobelmiro/mudaos/actions/workflows/mudaos-desktop.yml"
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 rounded-xl border border-hairline bg-control px-3 py-1.5 text-xs font-medium text-ink hover:bg-ink/[0.06]"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            Gerar Build no GitHub
          </a>
        </div>

        <div className="grid gap-3 md:grid-cols-2">
          <a
            href="https://github.com/rogeriobelmiro/mudaos/releases/latest/download/MudaOS-mac-arm64.dmg"
            target="_blank"
            rel="noreferrer"
            className="flex items-center justify-between rounded-xl border border-hairline bg-inset p-3.5 text-xs hover:border-focus transition"
          >
            <div>
              <div className="font-semibold text-ink">macOS (Apple Silicon M1–M4)</div>
              <div className="text-[11px] text-ink-secondary">MudaOS-mac-arm64.dmg</div>
            </div>
            <span className="inline-flex items-center gap-1 rounded-lg bg-accent px-2.5 py-1.5 font-medium text-accent-ink">
              <Download className="h-3.5 w-3.5" />
              Baixar .dmg
            </span>
          </a>

          <a
            href="https://github.com/rogeriobelmiro/mudaos/releases/latest/download/MudaOS-Setup-win-x64.exe"
            target="_blank"
            rel="noreferrer"
            className="flex items-center justify-between rounded-xl border border-hairline bg-inset p-3.5 text-xs hover:border-focus transition"
          >
            <div>
              <div className="font-semibold text-ink">Windows 10/11 (64-bit)</div>
              <div className="text-[11px] text-ink-secondary">MudaOS-Setup-win-x64.exe</div>
            </div>
            <span className="inline-flex items-center gap-1 rounded-lg bg-accent px-2.5 py-1.5 font-medium text-accent-ink">
              <Download className="h-3.5 w-3.5" />
              Baixar .exe
            </span>
          </a>
        </div>

        <p className="text-[11px] text-ink-secondary">
          Para compilar manualmente na máquina: <code className="font-mono text-ink">pnpm package:mudaos:mac</code> (macOS) ou{" "}
          <code className="font-mono text-ink">pnpm package:mudaos:win</code> (Windows). Os links acima ficam ativos assim que a primeira Release for gerada em{" "}
          <strong className="text-ink">GitHub → Actions → MudaOS Desktop Installers → Run workflow</strong>.
          No macOS, como o build não é notarizado, se o sistema disser que o app “está danificado” após arrastar para
          Aplicativos, rode no Terminal: <code className="font-mono text-ink">xattr -dr com.apple.quarantine /Applications/MudaOS.app</code> e abra de novo.
        </p>
      </div>
    </div>
  );
}
