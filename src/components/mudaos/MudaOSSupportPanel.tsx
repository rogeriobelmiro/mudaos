import { useCallback, useEffect, useState } from "react";
import { BellRing, CheckCircle2, Clock, LifeBuoy, Send, Wrench } from "lucide-react";
import { serverFetch } from "@/lib/relay-server";

type SupportCategory = "bug" | "ajuste" | "melhoria" | "sugestao" | "critica";
type SupportStatus = "aberto" | "em_analise" | "resolvido";

interface SupportMessage {
  id: string;
  senderName: string;
  senderRole: "user" | "admin";
  text: string;
  createdAt: string;
}

interface SupportTicket {
  id: string;
  title: string;
  description: string;
  category: SupportCategory;
  status: SupportStatus;
  authorName: string;
  authorEmail: string;
  workspaceName?: string;
  adminReply?: string;
  messages?: SupportMessage[];
  callingUser?: boolean;
  calledAt?: string;
  createdAt: string;
  updatedAt: string;
}

const CATEGORY_LABELS: Record<SupportCategory, string> = {
  bug: "Não funciona / Bug",
  ajuste: "Ajuste / Correção",
  melhoria: "Melhoria",
  sugestao: "Sugestão",
  critica: "Crítica",
};

const STATUS_LABELS: Record<SupportStatus, { label: string; cls: string }> = {
  aberto: { label: "Aberto", cls: "bg-amber-500/15 text-amber-300 border-amber-500/30" },
  em_analise: { label: "Em Análise", cls: "bg-sky-500/15 text-sky-300 border-sky-500/30" },
  resolvido: { label: "Resolvido", cls: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30" },
};

export function MudaOSSupportPanel({
  isSuperAdmin,
  userName,
  userEmail,
  workspaceName,
  onCallStatusChange,
}: {
  isSuperAdmin: boolean;
  userName?: string;
  userEmail?: string;
  workspaceName?: string;
  onCallStatusChange?: () => void;
}) {
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [loading, setLoading] = useState(true);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState<SupportCategory>("ajuste");
  const [statusFilter, setStatusFilter] = useState<SupportStatus | "todos">("todos");
  const [notice, setNotice] = useState<string | null>(null);
  const [chatDrafts, setChatDrafts] = useState<Record<string, string>>({});

  const loadTickets = useCallback(async () => {
    setLoading(true);
    try {
      const res = await serverFetch("/api/mudaos/support/tickets");
      if (res.ok) {
        const data = await res.json();
        setTickets(Array.isArray(data.tickets) ? data.tickets : []);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadTickets();
  }, [loadTickets]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !description.trim()) return;
    const res = await serverFetch("/api/mudaos/support/tickets", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: title.trim(),
        description: description.trim(),
        category,
        authorName: userName || "Usuário",
        authorEmail: userEmail || "",
        workspaceName,
      }),
    });
    if (res.ok) {
      setTitle("");
      setDescription("");
      setCategory("ajuste");
      setNotice("Chamado enviado ao Super-Admin com sucesso.");
      await loadTickets();
    }
  };

  const handleUpdateTicket = async (id: string, patch: { status?: SupportStatus }) => {
    const res = await serverFetch(`/api/mudaos/support/tickets/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    });
    if (res.ok) {
      setNotice("Chamado atualizado.");
      await loadTickets();
    }
  };

  const handleSendMessage = async (id: string) => {
    const text = (chatDrafts[id] ?? "").trim();
    if (!text) return;
    const res = await serverFetch(`/api/mudaos/support/tickets/${id}/messages`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        text,
        senderName: isSuperAdmin ? userName || "Suporte Técnico" : userName || "Usuário",
        senderRole: isSuperAdmin ? "admin" : "user",
      }),
    });
    if (res.ok) {
      setChatDrafts((prev) => ({ ...prev, [id]: "" }));
      await loadTickets();
      onCallStatusChange?.();
    }
  };

  const handleCallUser = async (id: string, calling: boolean) => {
    const res = await serverFetch(`/api/mudaos/support/tickets/${id}/call`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ calling }),
    });
    if (res.ok) {
      setNotice(calling ? "Usuário chamado! Um alerta foi enviado para a tela dele." : "Chamada encerrada.");
      await loadTickets();
      onCallStatusChange?.();
    }
  };

  const visibleTickets = tickets.filter((t) => (statusFilter === "todos" ? true : t.status === statusFilter));

  return (
    <div className="space-y-5">
      {notice && (
        <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-2 text-xs text-emerald-300">
          {notice}
        </div>
      )}

      {/* Formulário para abrir chamado */}
      <form onSubmit={handleSubmit} className="rounded-2xl border border-hairline bg-card p-5 space-y-3">
        <div className="flex items-center gap-2">
          <LifeBuoy className="h-4 w-4 text-accent-text" />
          <h3 className="text-sm font-semibold text-ink">Abrir Chamado para o Super-Admin</h3>
        </div>
        <p className="text-xs text-ink-secondary">
          Envie sugestões, melhorias, críticas ou peça ajustes e correções em algo que não esteja funcionando.
        </p>

        <div className="grid gap-3 sm:grid-cols-3">
          <div>
            <label className="mb-1 block text-[11px] text-ink-secondary">Tipo de Chamado</label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as SupportCategory)}
              className="w-full rounded-lg border border-hairline bg-inset px-3 py-1.5 text-xs text-ink"
            >
              {Object.entries(CATEGORY_LABELS).map(([k, label]) => (
                <option key={k} value={k}>
                  {label}
                </option>
              ))}
            </select>
          </div>
          <div className="sm:col-span-2">
            <label className="mb-1 block text-[11px] text-ink-secondary">Título</label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Resumo curto do problema, ajuste ou sugestão"
              className="w-full rounded-lg border border-hairline bg-inset px-3 py-1.5 text-xs text-ink"
              required
            />
          </div>
        </div>

        <div>
          <label className="mb-1 block text-[11px] text-ink-secondary">Descrição detalhada</label>
          <textarea
            rows={3}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Descreva o que aconteceu, onde ocorreu ou como podemos melhorar..."
            className="w-full rounded-lg border border-hairline bg-inset px-3 py-2 text-xs text-ink"
            required
          />
        </div>

        <button
          type="submit"
          className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-4 py-1.5 text-xs font-medium text-primary-foreground"
        >
          <Send className="h-3.5 w-3.5" />
          Enviar Chamado
        </button>
      </form>

      {/* Lista de chamados em formato de chat */}
      <div className="rounded-2xl border border-hairline bg-card p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Wrench className="h-4 w-4 text-accent-text" />
            <h3 className="text-sm font-semibold text-ink">Chamados ({visibleTickets.length})</h3>
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as SupportStatus | "todos")}
            className="rounded-lg border border-hairline bg-inset px-2.5 py-1 text-xs text-ink"
          >
            <option value="todos">Todos os status</option>
            <option value="aberto">Abertos</option>
            <option value="em_analise">Em Análise</option>
            <option value="resolvido">Resolvidos</option>
          </select>
        </div>

        {loading ? (
          <div className="text-xs text-ink-secondary">Carregando chamados...</div>
        ) : visibleTickets.length === 0 ? (
          <div className="rounded-xl border border-hairline bg-inset p-4 text-xs text-ink-secondary">
            Nenhum chamado encontrado.
          </div>
        ) : (
          <div className="space-y-4">
            {visibleTickets.map((ticket) => {
              const st = STATUS_LABELS[ticket.status] ?? STATUS_LABELS.aberto;
              const messages: SupportMessage[] =
                ticket.messages && ticket.messages.length > 0
                  ? ticket.messages
                  : [
                      {
                        id: `init_${ticket.id}`,
                        senderName: ticket.authorName,
                        senderRole: "user",
                        text: ticket.description,
                        createdAt: ticket.createdAt,
                      },
                      ...(ticket.adminReply
                        ? [
                            {
                              id: `reply_${ticket.id}`,
                              senderName: "Suporte Técnico",
                              senderRole: "admin" as const,
                              text: ticket.adminReply,
                              createdAt: ticket.updatedAt,
                            },
                          ]
                        : []),
                    ];
              const draft = chatDrafts[ticket.id] ?? "";

              return (
                <div
                  key={ticket.id}
                  className={`rounded-xl border p-4 space-y-3 ${
                    ticket.callingUser
                      ? "border-amber-500/60 bg-amber-500/5"
                      : "border-hairline bg-inset"
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-semibold text-ink">{ticket.title}</span>
                        <span className="rounded-full border border-hairline bg-card px-2 py-0.5 text-[10px] text-ink-secondary">
                          {CATEGORY_LABELS[ticket.category] ?? ticket.category}
                        </span>
                        <span className={`rounded-full border px-2 py-0.5 text-[10px] font-medium ${st.cls}`}>
                          {st.label}
                        </span>
                        {ticket.callingUser && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/20 px-2 py-0.5 text-[10px] font-semibold text-amber-300 animate-pulse">
                            <BellRing className="h-3 w-3" />
                            Suporte chamando usuário
                          </span>
                        )}
                      </div>
                      <div className="mt-0.5 text-[11px] text-ink-secondary">
                        Por {ticket.authorName}
                        {ticket.authorEmail ? ` (${ticket.authorEmail})` : ""}
                        {ticket.workspaceName ? ` • WS: ${ticket.workspaceName}` : ""} •{" "}
                        {new Date(ticket.createdAt).toLocaleString("pt-BR")}
                      </div>
                    </div>

                    {isSuperAdmin && (
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => void handleCallUser(ticket.id, !ticket.callingUser)}
                          className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-medium ${
                            ticket.callingUser
                              ? "border-amber-500/40 bg-amber-500/20 text-amber-200"
                              : "border-primary/40 bg-primary/15 text-primary"
                          }`}
                        >
                          <BellRing className="h-3 w-3" />
                          {ticket.callingUser ? "Encerrar Chamada" : "Chamar Usuário"}
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleUpdateTicket(ticket.id, { status: "em_analise" })}
                          className="inline-flex items-center gap-1 rounded-lg border border-sky-500/30 bg-sky-500/10 px-2 py-1 text-[11px] text-sky-300"
                        >
                          <Clock className="h-3 w-3" />
                          Em Análise
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleUpdateTicket(ticket.id, { status: "resolvido" })}
                          className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2 py-1 text-[11px] text-emerald-300"
                        >
                          <CheckCircle2 className="h-3 w-3" />
                          Resolver
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Thread de Chat */}
                  <div className="space-y-2 rounded-xl border border-hairline bg-card/60 p-3 max-h-64 overflow-y-auto">
                    {messages.map((msg) => {
                      const isAdminMsg = msg.senderRole === "admin";
                      return (
                        <div
                          key={msg.id}
                          className={`flex flex-col ${isAdminMsg ? "items-end" : "items-start"}`}
                        >
                          <div
                            className={`max-w-[85%] rounded-xl px-3 py-2 text-xs ${
                              isAdminMsg
                                ? "bg-primary/15 border border-primary/30 text-ink"
                                : "bg-inset border border-hairline text-ink"
                            }`}
                          >
                            <div className="mb-0.5 flex items-center gap-2 text-[10px] text-ink-secondary">
                              <span className="font-semibold text-ink">
                                {isAdminMsg ? "Suporte Técnico" : msg.senderName}
                              </span>
                              <span>{new Date(msg.createdAt).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}</span>
                            </div>
                            <p className="whitespace-pre-wrap">{msg.text}</p>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Input de Chat */}
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={draft}
                      onChange={(e) => setChatDrafts((prev) => ({ ...prev, [ticket.id]: e.target.value }))}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && !e.shiftKey) {
                          e.preventDefault();
                          void handleSendMessage(ticket.id);
                        }
                      }}
                      placeholder={
                        isSuperAdmin ? "Enviar mensagem para o usuário..." : "Responder ao Suporte Técnico..."
                      }
                      className="flex-1 rounded-lg border border-hairline bg-card px-3 py-1.5 text-xs text-ink"
                    />
                    <button
                      type="button"
                      onClick={() => void handleSendMessage(ticket.id)}
                      className="inline-flex items-center gap-1 rounded-lg bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground"
                    >
                      <Send className="h-3.5 w-3.5" />
                      Enviar
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
