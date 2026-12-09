import { useCallback, useEffect, useState } from "react";
import {
  Bot,
  CheckCircle2,
  Headset,
  MessageSquare,
  Plus,
  Send,
  Sparkles,
  UserCheck,
  XCircle,
} from "lucide-react";
import { serverFetch } from "@/lib/relay-server";

type OmniChannel = "whatsapp" | "instagram" | "webchat";
type OmniDepartment = "triagem" | "vendas" | "suporte" | "cs" | "financeiro";
type OmniStatus = "bot" | "human" | "resolved";

interface OmniMessage {
  id: string;
  senderRole: "lead" | "bot" | "human";
  senderName: string;
  text: string;
  createdAt: string;
}

interface OmniConversation {
  id: string;
  customerName: string;
  customerContact: string;
  channel: OmniChannel;
  department: OmniDepartment;
  status: OmniStatus;
  assignedHuman?: string;
  unreadCount: number;
  messages: OmniMessage[];
  createdAt: string;
  updatedAt: string;
}

interface PromptSuggestion {
  id: string;
  conversationId: string;
  department: OmniDepartment;
  gapDetected: string;
  suggestedRule: string;
  status: "pending" | "applied" | "dismissed";
  createdAt: string;
}

const CHANNEL_LABELS: Record<OmniChannel, string> = {
  whatsapp: "WhatsApp",
  instagram: "Instagram",
  webchat: "Webchat",
};

const DEPT_LABELS: Record<OmniDepartment, string> = {
  triagem: "Triagem",
  vendas: "Vendas",
  suporte: "Suporte",
  cs: "Customer Success",
  financeiro: "Financeiro",
};

const STATUS_BADGE: Record<OmniStatus, { label: string; cls: string }> = {
  bot: { label: "Atendente IA", cls: "bg-sky-500/15 text-sky-300 border-sky-500/30" },
  human: { label: "Humano no Controle", cls: "bg-amber-500/15 text-amber-300 border-amber-500/30" },
  resolved: { label: "Resolvido", cls: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30" },
};

export function MudaOSOmnichannelPanel({ userName }: { userName?: string }) {
  const [conversations, setConversations] = useState<OmniConversation[]>([]);
  const [suggestions, setSuggestions] = useState<PromptSuggestion[]>([]);
  const [selectedId, setSelectedId] = useState<string>("");
  const [channelFilter, setChannelFilter] = useState<OmniChannel | "todos">("todos");
  const [quickFilter, setQuickFilter] = useState<"all" | "unread" | "mentions">("all");
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<string | null>(null);

  const [newName, setNewName] = useState("");
  const [newContact, setNewContact] = useState("");
  const [newChannel, setNewChannel] = useState<OmniChannel>("whatsapp");
  const [newMsg, setNewMsg] = useState("");
  const [replyText, setReplyText] = useState("");

  const loadHub = useCallback(async () => {
    setLoading(true);
    try {
      const res = await serverFetch("/api/mudaos/hub/overview");
      if (res.ok) {
        const d = await res.json();
        const convs: OmniConversation[] = d.hub?.conversations ?? [];
        setConversations(convs);
        setSuggestions(d.hub?.promptSuggestions ?? []);
        setSelectedId((prev) => (prev && convs.some((c) => c.id === prev) ? prev : convs[0]?.id ?? ""));
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadHub();
  }, [loadHub]);

  const filteredConversations = conversations.filter((c) => {
    if (channelFilter !== "todos" && c.channel !== channelFilter) return false;
    if (quickFilter === "unread" && c.unreadCount <= 0) return false;
    if (quickFilter === "mentions" && !c.messages.some((m) => m.text.includes("@"))) return false;
    return true;
  });

  const selected = conversations.find((c) => c.id === selectedId) ?? filteredConversations[0] ?? null;

  const handleCreateConversation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim() || !newMsg.trim()) return;
    const res = await serverFetch("/api/mudaos/hub/omni/conversations", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        customerName: newName.trim(),
        customerContact: newContact.trim(),
        channel: newChannel,
        initialMessage: newMsg.trim(),
      }),
    });
    if (res.ok) {
      const d = await res.json();
      setNewName("");
      setNewContact("");
      setNewMsg("");
      setNotice("Atendimento criado e roteado automaticamente pela Recepcionista IA.");
      await loadHub();
      if (d.conversation?.id) setSelectedId(d.conversation.id);
    }
  };

  const handleSendReply = async () => {
    if (!selected || !replyText.trim()) return;
    const res = await serverFetch(`/api/mudaos/hub/omni/conversations/${selected.id}/messages`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        senderRole: "human",
        senderName: userName || "Atendente",
        text: replyText.trim(),
      }),
    });
    if (res.ok) {
      setReplyText("");
      await loadHub();
    }
  };

  const handleStatusChange = async (status: OmniStatus) => {
    if (!selected) return;
    const res = await serverFetch(`/api/mudaos/hub/omni/conversations/${selected.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        status,
        assignedHuman: status === "human" ? userName || "Atendente" : undefined,
        unreadCount: status === "human" ? 0 : undefined,
      }),
    });
    if (res.ok) {
      await loadHub();
    }
  };

  const handleDepartmentChange = async (department: OmniDepartment) => {
    if (!selected) return;
    await serverFetch(`/api/mudaos/hub/omni/conversations/${selected.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ department }),
    });
    await loadHub();
  };

  const handleEvaluateLearning = async () => {
    if (!selected) return;
    const res = await serverFetch("/api/mudaos/hub/learning/evaluate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ conversationId: selected.id }),
    });
    if (res.ok) {
      setNotice("Auto-Learning analisou o atendimento e gerou uma sugestão de melhoria de prompt.");
      await loadHub();
    }
  };

  const handleSuggestionAction = async (id: string, status: "applied" | "dismissed") => {
    const res = await serverFetch(`/api/mudaos/hub/learning/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status }),
    });
    if (res.ok) {
      setNotice(
        status === "applied"
          ? "Regra aplicada e salva no Brain PMARIA (02_Memoria)!"
          : "Sugestão descartada.",
      );
      await loadHub();
    }
  };

  return (
    <div className="space-y-5">
      {notice && (
        <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-2 text-xs text-emerald-300">
          {notice}
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-12">
        {/* Coluna Esquerda: Lista de Conversas + Simulador de Entrada */}
        <div className="space-y-4 lg:col-span-4">
          <div className="rounded-2xl border border-hairline bg-card p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Headset className="h-4 w-4 text-accent-text" />
                <h3 className="text-sm font-semibold text-ink">CRM Omnichannel</h3>
              </div>
              <span className="text-[11px] text-ink-secondary">{filteredConversations.length} chats</span>
            </div>

            <div className="flex flex-wrap gap-1">
              {(["todos", "whatsapp", "instagram", "webchat"] as const).map((ch) => (
                <button
                  key={ch}
                  type="button"
                  onClick={() => setChannelFilter(ch)}
                  className={`rounded-lg px-2 py-1 text-[11px] transition ${
                    channelFilter === ch
                      ? "bg-primary text-primary-foreground"
                      : "bg-inset text-ink-secondary hover:text-ink"
                  }`}
                >
                  {ch === "todos" ? "Todos" : CHANNEL_LABELS[ch]}
                </button>
              ))}
            </div>

            <div className="flex gap-1">
              {[
                { id: "all" as const, label: "Todos" },
                { id: "unread" as const, label: "Não Lidas" },
                { id: "mentions" as const, label: "@Menções" },
              ].map((qf) => (
                <button
                  key={qf.id}
                  type="button"
                  onClick={() => setQuickFilter(qf.id)}
                  className={`rounded-lg px-2 py-0.5 text-[10px] border transition ${
                    quickFilter === qf.id
                      ? "border-accent-border bg-raised text-accent-text"
                      : "border-hairline bg-inset text-ink-secondary"
                  }`}
                >
                  {qf.label}
                </button>
              ))}
            </div>

            <div className="max-h-72 space-y-2 overflow-y-auto">
              {loading && conversations.length === 0 ? (
                <div className="text-xs text-ink-secondary">Carregando atendimentos...</div>
              ) : filteredConversations.length === 0 ? (
                <div className="rounded-xl border border-hairline bg-inset p-3 text-xs text-ink-secondary">
                  Nenhuma conversa neste filtro.
                </div>
              ) : (
                filteredConversations.map((conv) => {
                  const badge = STATUS_BADGE[conv.status];
                  const active = selected?.id === conv.id;
                  return (
                    <button
                      key={conv.id}
                      type="button"
                      onClick={() => setSelectedId(conv.id)}
                      className={`w-full rounded-xl border p-2.5 text-left transition ${
                        active
                          ? "border-accent-border bg-raised"
                          : "border-hairline bg-inset hover:bg-ink/[0.04]"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-xs font-semibold text-ink">{conv.customerName}</span>
                        {conv.unreadCount > 0 && (
                          <span className="rounded-full bg-primary px-1.5 py-0.5 text-[10px] font-bold text-primary-foreground">
                            {conv.unreadCount}
                          </span>
                        )}
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[10px]">
                        <span className="rounded bg-card px-1.5 py-0.5 text-ink-secondary">
                          {CHANNEL_LABELS[conv.channel]}
                        </span>
                        <span className="rounded bg-card px-1.5 py-0.5 text-ink-secondary">
                          {DEPT_LABELS[conv.department]}
                        </span>
                        <span className={`rounded border px-1.5 py-0.5 ${badge.cls}`}>{badge.label}</span>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>

          <form onSubmit={handleCreateConversation} className="rounded-2xl border border-hairline bg-card p-4 space-y-2.5">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-ink">
              <Plus className="h-3.5 w-3.5 text-accent-text" />
              Novo Atendimento / Simular Recepção
            </div>
            <input
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Nome do cliente"
              className="w-full rounded-lg border border-hairline bg-inset px-2.5 py-1.5 text-xs text-ink"
              required
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                value={newContact}
                onChange={(e) => setNewContact(e.target.value)}
                placeholder="+55 11 99999-0000"
                className="rounded-lg border border-hairline bg-inset px-2.5 py-1.5 text-xs text-ink"
              />
              <select
                value={newChannel}
                onChange={(e) => setNewChannel(e.target.value as OmniChannel)}
                className="rounded-lg border border-hairline bg-inset px-2 py-1.5 text-xs text-ink"
              >
                <option value="whatsapp">WhatsApp</option>
                <option value="instagram">Instagram</option>
                <option value="webchat">Webchat</option>
              </select>
            </div>
            <textarea
              rows={2}
              value={newMsg}
              onChange={(e) => setNewMsg(e.target.value)}
              placeholder="Mensagem inicial (a Recepcionista IA faz a triagem automática)..."
              className="w-full rounded-lg border border-hairline bg-inset px-2.5 py-1.5 text-xs text-ink"
              required
            />
            <button
              type="submit"
              className="w-full rounded-lg bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground"
            >
              Receber &amp; Rotear Automaticamente
            </button>
          </form>
        </div>

        {/* Coluna Direita: Chat ao Vivo + Handover */}
        <div className="rounded-2xl border border-hairline bg-card p-4 flex flex-col justify-between space-y-3 lg:col-span-8">
          {!selected ? (
            <div className="p-6 text-center text-xs text-ink-secondary">
              Selecione uma conversa ao lado para iniciar o atendimento.
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-hairline pb-3">
                <div>
                  <div className="flex items-center gap-2">
                    <h4 className="text-sm font-semibold text-ink">{selected.customerName}</h4>
                    <span className="text-[11px] text-ink-secondary">{selected.customerContact}</span>
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px]">
                    <select
                      value={selected.department}
                      onChange={(e) => void handleDepartmentChange(e.target.value as OmniDepartment)}
                      aria-label="Setor do atendimento"
                      className="rounded-lg border border-hairline bg-inset px-2 py-0.5 text-[11px] text-ink"
                    >
                      {Object.entries(DEPT_LABELS).map(([k, lbl]) => (
                        <option key={k} value={k}>
                          Setor: {lbl}
                        </option>
                      ))}
                    </select>
                    <span className={`rounded-full border px-2 py-0.5 text-[10px] ${STATUS_BADGE[selected.status].cls}`}>
                      {STATUS_BADGE[selected.status].label}
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => void handleStatusChange("human")}
                    className="inline-flex items-center gap-1 rounded-lg border border-amber-500/40 bg-amber-500/15 px-2.5 py-1 text-[11px] font-medium text-amber-200"
                  >
                    <UserCheck className="h-3.5 w-3.5" />
                    Assumir (Humano)
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleStatusChange("bot")}
                    className="inline-flex items-center gap-1 rounded-lg border border-sky-500/40 bg-sky-500/15 px-2.5 py-1 text-[11px] text-sky-200"
                  >
                    <Bot className="h-3.5 w-3.5" />
                    Devolver ao Bot
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleStatusChange("resolved")}
                    className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-1 text-[11px] text-emerald-200"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Resolver
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleEvaluateLearning()}
                    className="inline-flex items-center gap-1 rounded-lg border border-primary/40 bg-primary/15 px-2.5 py-1 text-[11px] font-medium text-primary"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    Avaliar Auto-Learning
                  </button>
                </div>
              </div>

              <div className="max-h-80 space-y-2.5 overflow-y-auto rounded-xl border border-hairline bg-inset p-3">
                {selected.messages.map((msg) => {
                  const isLead = msg.senderRole === "lead";
                  return (
                    <div key={msg.id} className={`flex flex-col ${isLead ? "items-start" : "items-end"}`}>
                      <div
                        className={`max-w-[82%] rounded-xl border px-3 py-2 text-xs ${
                          isLead
                            ? "border-hairline bg-card text-ink"
                            : msg.senderRole === "human"
                              ? "border-amber-500/35 bg-amber-500/10 text-ink"
                              : "border-primary/35 bg-primary/10 text-ink"
                        }`}
                      >
                        <div className="mb-0.5 flex items-center gap-2 text-[10px] text-ink-secondary">
                          <span className="font-semibold text-ink">{msg.senderName}</span>
                          <span>
                            {new Date(msg.createdAt).toLocaleTimeString("pt-BR", {
                              hour: "2-digit",
                              minute: "2-digit",
                            })}
                          </span>
                        </div>
                        <p className="whitespace-pre-wrap">{msg.text}</p>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="flex gap-2">
                <input
                  value={replyText}
                  onChange={(e) => setReplyText(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey) {
                      e.preventDefault();
                      void handleSendReply();
                    }
                  }}
                  placeholder="Responder ao cliente como atendente humano (assume o chat automaticamente)..."
                  className="flex-1 rounded-lg border border-hairline bg-inset px-3 py-1.5 text-xs text-ink"
                />
                <button
                  type="button"
                  onClick={() => void handleSendReply()}
                  className="inline-flex items-center gap-1 rounded-lg bg-primary px-3.5 py-1.5 text-xs font-medium text-primary-foreground"
                >
                  <Send className="h-3.5 w-3.5" />
                  Enviar
                </button>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Auto-Learning */}
      <div className="rounded-2xl border border-hairline bg-card p-4 space-y-3">
        <div className="flex items-center gap-2">
          <MessageSquare className="h-4 w-4 text-accent-text" />
          <h3 className="text-sm font-semibold text-ink">
            Auto-Learning · Melhoria Contínua de Prompts ({suggestions.length})
          </h3>
        </div>
        {suggestions.length === 0 ? (
          <div className="rounded-xl border border-hairline bg-inset p-3 text-xs text-ink-secondary">
            Clique em &ldquo;Avaliar Auto-Learning&rdquo; em qualquer conversa acima para detectar lacunas e gerar melhorias de instrução.
          </div>
        ) : (
          <div className="grid gap-3 md:grid-cols-2">
            {suggestions.map((sug) => (
              <div key={sug.id} className="rounded-xl border border-hairline bg-inset p-3 space-y-2 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-ink">Setor: {DEPT_LABELS[sug.department]}</span>
                  <span className="rounded-full border border-hairline bg-card px-2 py-0.5 text-[10px] text-ink-secondary">
                    {sug.status === "applied"
                      ? "Aplicada no PMARIA"
                      : sug.status === "dismissed"
                        ? "Descartada"
                        : "Pendente"}
                  </span>
                </div>
                <div className="text-ink-secondary">
                  <strong className="text-ink">Lacuna:</strong> {sug.gapDetected}
                </div>
                <div className="rounded-lg border border-primary/25 bg-primary/5 p-2 text-ink">
                  <strong>Regra sugerida:</strong> {sug.suggestedRule}
                </div>
                {sug.status === "pending" && (
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => void handleSuggestionAction(sug.id, "applied")}
                      className="inline-flex items-center gap-1 rounded-lg bg-primary px-2.5 py-1 text-[11px] font-medium text-primary-foreground"
                    >
                      <CheckCircle2 className="h-3 w-3" />
                      Aplicar no PMARIA
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleSuggestionAction(sug.id, "dismissed")}
                      className="inline-flex items-center gap-1 rounded-lg border border-hairline bg-card px-2.5 py-1 text-[11px] text-ink-secondary"
                    >
                      <XCircle className="h-3 w-3" />
                      Descartar
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
