import { useCallback, useEffect, useState } from "react";
import {
  Bot,
  CheckCircle2,
  Copy,
  Headset,
  MessageSquare,
  PhoneCall,
  Plus,
  Power,
  Send,
  Sparkles,
  Trash2,
  UserCheck,
  X,
  XCircle,
} from "lucide-react";
import { serverFetch } from "@/lib/relay-server";
import { CorporateBotIcon } from "../CorporateBotIcon";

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

interface AiAttendant {
  id: string;
  name: string;
  department: OmniDepartment;
  channel: OmniChannel;
  pmariaFolder: string;
  systemPrompt: string;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

const PMARIA_FOLDER_OPTIONS = [
  "01_Projetos",
  "02_Memoria",
  "03_Areas",
  "04_Recursos",
  "05_Inbox",
  "06_Arquivo",
];

interface WhatsAppFieldSpec {
  key: string;
  label: string;
  placeholder: string;
  secret?: boolean;
}

interface WhatsAppProviderCatalogItem {
  id: string;
  name: string;
  badge: string;
  description: string;
  defaultBaseUrl: string;
  fields: WhatsAppFieldSpec[];
}

const DEFAULT_WHATSAPP_CATALOG: WhatsAppProviderCatalogItem[] = [
  {
    id: "cloud_api",
    name: "WhatsApp Cloud API (Meta Oficial)",
    badge: "Oficial",
    description: "API oficial da Meta sem risco de banimento, com suporte a templates e webhook verificado.",
    defaultBaseUrl: "https://graph.facebook.com/v20.0",
    fields: [
      { key: "phoneNumberId", label: "Phone Number ID", placeholder: "Ex: 109876543210987" },
      { key: "accessToken", label: "Access Token Permanente", placeholder: "EAAG...", secret: true },
      { key: "verifyToken", label: "Webhook Verify Token", placeholder: "mudaos_verify_token" },
      { key: "wabaId", label: "WABA ID (opcional)", placeholder: "Ex: 102938475610293" },
    ],
  },
  {
    id: "evolution",
    name: "Evolution API (v1 / v2)",
    badge: "Popular BR",
    description: "Gateway open-source mais usado no Brasil via QR Code e múltiplas instâncias.",
    defaultBaseUrl: "https://evo.seudominio.com",
    fields: [
      { key: "baseUrl", label: "URL do Servidor Evolution", placeholder: "https://evo.seudominio.com" },
      { key: "instanceName", label: "Nome da Instância", placeholder: "mudaos_principal" },
      { key: "apiKey", label: "Global / Instance API Key", placeholder: "Sua apikey", secret: true },
    ],
  },
  {
    id: "zapi",
    name: "Z-API",
    badge: "Popular BR",
    description: "Gateway brasileiro gerenciado com alta estabilidade e envio rápido via instância + Client-Token.",
    defaultBaseUrl: "https://api.z-api.io",
    fields: [
      { key: "baseUrl", label: "Base URL", placeholder: "https://api.z-api.io" },
      { key: "instanceId", label: "ID da Instância", placeholder: "3C9A..." },
      { key: "token", label: "Token da Instância", placeholder: "Token Z-API", secret: true },
      { key: "clientToken", label: "Client-Token (Segurança)", placeholder: "Client-Token da conta", secret: true },
    ],
  },
  {
    id: "uazapi",
    name: "UAZAPI / UazapiGO",
    badge: "Alta Escala",
    description: "API moderna compatível com envio de texto, mídia e webhooks em tempo real.",
    defaultBaseUrl: "https://free.uazapi.com",
    fields: [
      { key: "baseUrl", label: "URL da Instância UAZAPI", placeholder: "https://suaempresa.uazapi.com" },
      { key: "token", label: "Token da Instância", placeholder: "Seu token UAZAPI", secret: true },
    ],
  },
  {
    id: "waha",
    name: "WAHA / WPPConnect",
    badge: "Self-Hosted",
    description: "WhatsApp HTTP API (WAHA) ou WPPConnect auto-hospedado em Docker na sua VPS.",
    defaultBaseUrl: "http://localhost:3000",
    fields: [
      { key: "baseUrl", label: "URL do Servidor WAHA", placeholder: "http://localhost:3000" },
      { key: "sessionName", label: "Nome da Sessão", placeholder: "default" },
      { key: "apiKey", label: "X-Api-Key (opcional)", placeholder: "Chave de acesso", secret: true },
    ],
  },
  {
    id: "twilio",
    name: "Twilio WhatsApp",
    badge: "Enterprise",
    description: "Provedor oficial corporativo global via Account SID, Auth Token e número remetente.",
    defaultBaseUrl: "https://api.twilio.com/2010-04-01",
    fields: [
      { key: "accountSid", label: "Account SID", placeholder: "ACxxxxxxxxxxxxxxxx" },
      { key: "authToken", label: "Auth Token", placeholder: "Auth Token Twilio", secret: true },
      { key: "fromNumber", label: "Número Remetente", placeholder: "whatsapp:+14155238886" },
    ],
  },
  {
    id: "webhook",
    name: "Webhook Genérico (n8n / Make / ChatPro)",
    badge: "Automação",
    description: "Conecte qualquer fluxo n8n, Make, Zapier, ChatPro ou MegaAPI via HTTP POST JSON.",
    defaultBaseUrl: "",
    fields: [
      { key: "baseUrl", label: "URL do Webhook de Saída", placeholder: "https://n8n.seudominio.com/webhook/whatsapp" },
      { key: "apiKey", label: "Bearer Token (opcional)", placeholder: "Token de autorização", secret: true },
    ],
  },
];

interface HumanizedFlowConfig {
  enabled: boolean;
  autoReplyWebhook: boolean;
  splitMessages: boolean;
  maxChunkChars: number;
  typingDelayMs: number;
  chunkDelayMs: number;
  debounceSeconds: number;
  humanizedPrompt: string;
}

const DEFAULT_HUMANIZED_PROMPT_UI = `Você é um(a) atendente humano(a) especialista da empresa no WhatsApp.
Regras de atendimento humanizado (estilo fluxo n8n):
1. Fale como uma pessoa real no WhatsApp: frases curtas, tom natural, acolhedor e direto (use "Oi!", "Tudo bem?", "Perfeito!", "Claro!").
2. NUNCA use formatação robótica (sem listas numeradas longas, sem **negrito** excessivo, sem ### títulos ou blocos de texto gigantes).
3. Faça NO MÁXIMO 1 pergunta por vez para não sobrecarregar o cliente.
4. Responda usando os dados reais da empresa (Brain PMARIA) e nunca invente preços, prazos ou links.
5. Se o cliente enviar várias mensagens seguidas, considere o contexto completo antes de responder.
6. Em casos de reclamação grave, pedido de desconto fora da política ou solicitação explícita de falar com alguém da equipe, transfira imediatamente para o atendimento humano com empatia.`;

const DEFAULT_HUMANIZED_FLOW_UI: HumanizedFlowConfig = {
  enabled: true,
  autoReplyWebhook: true,
  splitMessages: true,
  maxChunkChars: 240,
  typingDelayMs: 1800,
  chunkDelayMs: 1200,
  debounceSeconds: 6,
  humanizedPrompt: DEFAULT_HUMANIZED_PROMPT_UI,
};

const DEFAULT_WHATSAPP_DRAFTS: Record<string, Record<string, string>> = {
  cloud_api: { baseUrl: "https://graph.facebook.com/v20.0", verifyToken: "mudaos_verify_token" },
  evolution: { baseUrl: "https://evo.seudominio.com", instanceName: "mudaos" },
  zapi: { baseUrl: "https://api.z-api.io" },
  uazapi: { baseUrl: "https://free.uazapi.com" },
  waha: { baseUrl: "http://localhost:3000", sessionName: "default" },
  twilio: { baseUrl: "https://api.twilio.com/2010-04-01", fromNumber: "whatsapp:+14155238886" },
  webhook: { baseUrl: "" },
};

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
  bot: { label: "Atendente IA", cls: "bg-accent/15 text-accent-text border-accent-border" },
  human: { label: "Humano no Controle", cls: "bg-warning/15 text-warning border-warning/30" },
  resolved: { label: "Resolvido", cls: "bg-success/15 text-success border-success/30" },
};

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return `${parts[0]![0]}${parts[parts.length - 1]![0]}`.toUpperCase();
}

export function MudaOSOmnichannelPanel({ userName }: { userName?: string }) {
  const [conversations, setConversations] = useState<OmniConversation[]>([]);
  const [attendants, setAttendants] = useState<AiAttendant[]>([]);
  const [suggestions, setSuggestions] = useState<PromptSuggestion[]>([]);
  const [viewMode, setViewMode] = useState<"inbox" | "attendants" | "whatsapp">("inbox");
  const [waCatalog, setWaCatalog] = useState<WhatsAppProviderCatalogItem[]>(DEFAULT_WHATSAPP_CATALOG);
  const [waActiveProvider, setWaActiveProvider] = useState<string | null>(null);
  const [waDrafts, setWaDrafts] = useState<Record<string, Record<string, any>>>(DEFAULT_WHATSAPP_DRAFTS);
  const [humanizedFlow, setHumanizedFlow] = useState<HumanizedFlowConfig>(DEFAULT_HUMANIZED_FLOW_UI);
  const [waBackendOffline, setWaBackendOffline] = useState(false);
  const [waTestDest, setWaTestDest] = useState("");
  const [waTestMsg, setWaTestMsg] = useState("Olá! Teste de conexão oficial do MudaOS.");
  const [waError, setWaError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string>("");
  const [channelFilter, setChannelFilter] = useState<OmniChannel | "todos">("todos");
  const [quickFilter, setQuickFilter] = useState<"all" | "unread" | "mentions">("all");
  const [showNewForm, setShowNewForm] = useState(false);
  const [showNewAttendantForm, setShowNewAttendantForm] = useState(false);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<string | null>(null);

  const [newName, setNewName] = useState("");
  const [newContact, setNewContact] = useState("");
  const [newChannel, setNewChannel] = useState<OmniChannel>("whatsapp");
  const [newMsg, setNewMsg] = useState("");
  const [replyText, setReplyText] = useState("");

  const [attName, setAttName] = useState("");
  const [attChannel, setAttChannel] = useState<OmniChannel>("whatsapp");
  const [attDept, setAttDept] = useState<OmniDepartment>("vendas");
  const [attFolder, setAttFolder] = useState("03_Areas");
  const [attPrompt, setAttPrompt] = useState(
    "Fale como um humano no WhatsApp: frases curtas, tom amigável, sem markdown ou listas longas. Faça 1 pergunta por vez e consulte a pasta vinculada do PMARIA.",
  );

  const loadHub = useCallback(async () => {
    setLoading(true);
    try {
      const res = await serverFetch("/api/mudaos/hub/overview");
      if (res.ok) {
        const d = await res.json();
        const convs: OmniConversation[] = d.hub?.conversations ?? [];
        setConversations(convs);
        setAttendants(d.hub?.attendants ?? []);
        setSuggestions(d.hub?.promptSuggestions ?? []);
        setSelectedId((prev) => (prev && convs.some((c) => c.id === prev) ? prev : convs[0]?.id ?? ""));
      }
      const waRes = await serverFetch("/api/mudaos/hub/whatsapp");
      if (waRes.ok) {
        const wa = await waRes.json();
        setWaBackendOffline(false);
        if (Array.isArray(wa.catalog) && wa.catalog.length > 0) {
          setWaCatalog(wa.catalog);
        }
        setWaActiveProvider(wa.activeProvider ?? null);
        if (wa.providers && typeof wa.providers === "object") {
          setWaDrafts(wa.providers);
        }
        if (wa.humanizedFlow && typeof wa.humanizedFlow === "object") {
          setHumanizedFlow((prev) => ({ ...prev, ...wa.humanizedFlow }));
        }
      } else {
        setWaBackendOffline(true);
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
      setShowNewForm(false);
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

  const handleCreateAttendant = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!attName.trim() || !attPrompt.trim()) return;
    const res = await serverFetch("/api/mudaos/hub/attendants", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: attName.trim(),
        channel: attChannel,
        department: attDept,
        pmariaFolder: attFolder,
        systemPrompt: attPrompt.trim(),
      }),
    });
    if (res.ok) {
      setAttName("");
      setAttPrompt("");
      setShowNewAttendantForm(false);
      setNotice("Atendente de IA criado e vinculado ao canal selecionado.");
      await loadHub();
    }
  };

  const handleToggleAttendant = async (att: AiAttendant) => {
    const res = await serverFetch(`/api/mudaos/hub/attendants/${att.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ active: !att.active }),
    });
    if (res.ok) {
      setNotice(att.active ? `Atendente "${att.name}" pausado.` : `Atendente "${att.name}" ativado.`);
      await loadHub();
    }
  };

  const handleDeleteAttendant = async (att: AiAttendant) => {
    const res = await serverFetch(`/api/mudaos/hub/attendants/${att.id}`, { method: "DELETE" });
    if (res.ok) {
      setNotice(`Atendente "${att.name}" removido.`);
      await loadHub();
    }
  };

  const handleSaveWhatsApp = async (providerId: string, setActive = false) => {
    setWaError(null);
    const payload = { ...(waDrafts[providerId] ?? {}), setActive };
    const res = await serverFetch(`/api/mudaos/hub/whatsapp/${providerId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const d = await res.json().catch(() => ({}));
    if (res.ok) {
      setWaActiveProvider(d.activeProvider ?? null);
      if (d.providers) setWaDrafts(d.providers);
      setNotice(
        setActive
          ? `Conector "${providerId}" salvo e definido como canal principal!`
          : `Configuração de "${providerId}" salva e protegida no Cofre AES-256.`,
      );
    } else {
      setWaError(d.error || "Erro ao salvar conector WhatsApp.");
    }
  };

  const handleTestWhatsApp = async (providerId: string) => {
    setWaError(null);
    if (!waTestDest.trim()) {
      setWaError("Informe um número de WhatsApp destino para testar (ex: 5511999999999).");
      return;
    }
    const res = await serverFetch(`/api/mudaos/hub/whatsapp/${providerId}/test`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ destination: waTestDest.trim(), text: waTestMsg.trim() }),
    });
    const d = await res.json().catch(() => ({}));
    if (res.ok && d.sent) {
      setNotice(`Mensagem de teste enviada com sucesso via ${providerId}!`);
    } else {
      setWaError(d.error || `Falha no envio via ${providerId}.`);
    }
  };

  const handleSaveHumanizedFlow = async () => {
    setWaError(null);
    const res = await serverFetch("/api/mudaos/hub/whatsapp/humanized-flow", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(humanizedFlow),
    });
    const d = await res.json().catch(() => ({}));
    if (res.ok) {
      if (d.humanizedFlow) setHumanizedFlow((prev) => ({ ...prev, ...d.humanizedFlow }));
      setNotice("Fluxo Humanizado (estilo n8n) salvo com sucesso!");
    } else {
      setWaError(d.error || "Erro ao salvar Fluxo Humanizado.");
    }
  };

  return (
    <div className="space-y-5">
      {notice && (
        <div className="rounded-xl border border-success/30 bg-success/15 px-4 py-2.5 text-xs text-success">
          {notice}
        </div>
      )}
      {waError && (
        <div className="rounded-xl border border-danger/30 bg-danger/10 px-4 py-2.5 text-xs text-danger">
          {waError}
        </div>
      )}

      {/* Sub-abas: Inbox & CRM | Atendentes de IA | Canais WhatsApp */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setViewMode("inbox")}
            className={`inline-flex cursor-pointer items-center gap-1.5 rounded-xl border px-3.5 py-1.5 text-xs font-medium transition ${
              viewMode === "inbox"
                ? "border-accent-border bg-accent text-accent-ink shadow-sm"
                : "border-hairline bg-card text-ink-secondary hover:bg-ink/[0.06] hover:text-ink"
            }`}
          >
            <Headset className="h-3.5 w-3.5" />
            Inbox &amp; CRM ({conversations.length})
          </button>
          <button
            type="button"
            onClick={() => setViewMode("attendants")}
            className={`inline-flex cursor-pointer items-center gap-1.5 rounded-xl border px-3.5 py-1.5 text-xs font-medium transition ${
              viewMode === "attendants"
                ? "border-accent-border bg-accent text-accent-ink shadow-sm"
                : "border-hairline bg-card text-ink-secondary hover:bg-ink/[0.06] hover:text-ink"
            }`}
          >
            <Bot className="h-3.5 w-3.5" />
            Atendentes de IA ({attendants.length})
          </button>
          <button
            type="button"
            onClick={() => setViewMode("whatsapp")}
            className={`inline-flex cursor-pointer items-center gap-1.5 rounded-xl border px-3.5 py-1.5 text-xs font-medium transition ${
              viewMode === "whatsapp"
                ? "border-accent-border bg-accent text-accent-ink shadow-sm"
                : "border-hairline bg-card text-ink-secondary hover:bg-ink/[0.06] hover:text-ink"
            }`}
          >
            <PhoneCall className="h-3.5 w-3.5" />
            Canais WhatsApp ({waCatalog.length})
            {waActiveProvider && (
              <span className="ml-1 rounded-full bg-success/20 px-1.5 py-0.5 text-[10px] text-success">
                {waActiveProvider}
              </span>
            )}
          </button>
        </div>
      </div>

      {viewMode === "whatsapp" ? (
        <div className="space-y-4">
          <div className="rounded-2xl border border-hairline bg-card p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-ink">
                  Conectores WhatsApp Pré-Configurados (Mercado &amp; API Oficial)
                </h3>
                <p className="text-xs text-ink-secondary">
                  Escolha seu provedor (Meta Cloud API, Evolution, Z-API, UAZAPI, WAHA, Twilio ou Webhook). Todas as respostas do CRM e Campanhas usam o canal principal ativo.
                </p>
              </div>
              {waActiveProvider && (
                <span className="rounded-full border border-success/30 bg-success/15 px-3 py-1 text-xs font-medium text-success">
                  Canal Principal: {waActiveProvider}
                </span>
              )}
            </div>

            {waBackendOffline && (
              <div className="rounded-xl border border-warning/30 bg-warning/15 px-3.5 py-2 text-xs text-warning">
                Reinicie o servidor backend (<code>pnpm dev:all</code>) para ativar o salvamento e o envio real dos conectores WhatsApp.
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2 rounded-xl border border-hairline bg-inset p-3">
              <input
                value={waTestDest}
                onChange={(e) => setWaTestDest(e.target.value)}
                placeholder="Número para teste (ex: 5511999999999)"
                className="min-w-[200px] flex-1 rounded-xl border border-hairline bg-card px-3 py-1.5 text-xs text-ink outline-none focus:border-focus transition"
              />
              <input
                value={waTestMsg}
                onChange={(e) => setWaTestMsg(e.target.value)}
                placeholder="Mensagem de teste"
                className="min-w-[240px] flex-[2] rounded-xl border border-hairline bg-card px-3 py-1.5 text-xs text-ink outline-none focus:border-focus transition"
              />
              <button
                type="button"
                onClick={() => {
                  const targetProvider = waActiveProvider || waCatalog[0]?.id || "evolution";
                  void handleTestWhatsApp(targetProvider);
                }}
                className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-xl bg-accent px-3.5 py-1.5 text-xs font-medium text-accent-ink transition hover:opacity-90 active:opacity-80"
              >
                <Send className="h-3.5 w-3.5" />
                Testar Canal Principal
              </button>
            </div>
          </div>

          {/* Fluxo Humanizado estilo n8n */}
          <div className="rounded-2xl border border-hairline bg-card p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-ink">
                  Fluxo de Atendimento Humanizado (Estilo n8n · Nativo)
                </h3>
                <p className="text-xs text-ink-secondary">
                  Simula digitação real (&ldquo;digitando...&rdquo; na Evolution), divide respostas longas em balões curtos de WhatsApp e aplica o prompt humanizado pronto abaixo.
                </p>
              </div>
              <span
                className={`rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${
                  humanizedFlow.enabled
                    ? "border-success/30 bg-success/15 text-success"
                    : "border-hairline bg-inset text-ink-secondary"
                }`}
              >
                {humanizedFlow.enabled ? "Humanização Ativa" : "Desativada"}
              </span>
            </div>

            <div className="flex flex-wrap gap-4 text-xs text-ink">
              <label className="flex cursor-pointer items-center gap-2">
                <input
                  type="checkbox"
                  checked={humanizedFlow.enabled}
                  onChange={(e) => setHumanizedFlow((p) => ({ ...p, enabled: e.target.checked }))}
                />
                Ativar Atendimento Humanizado
              </label>
              <label className="flex cursor-pointer items-center gap-2">
                <input
                  type="checkbox"
                  checked={humanizedFlow.autoReplyWebhook}
                  onChange={(e) => setHumanizedFlow((p) => ({ ...p, autoReplyWebhook: e.target.checked }))}
                />
                Responder Automaticamente no Webhook
              </label>
              <label className="flex cursor-pointer items-center gap-2">
                <input
                  type="checkbox"
                  checked={humanizedFlow.splitMessages}
                  onChange={(e) => setHumanizedFlow((p) => ({ ...p, splitMessages: e.target.checked }))}
                />
                Quebrar em Balões Curtos (WhatsApp)
              </label>
            </div>

            <div className="grid gap-2.5 sm:grid-cols-4">
              <div>
                <label className="mb-1 block text-[11px] text-ink-secondary">Delay &ldquo;Digitando...&rdquo; (ms)</label>
                <input
                  type="number"
                  min={0}
                  max={8000}
                  value={humanizedFlow.typingDelayMs}
                  onChange={(e) => setHumanizedFlow((p) => ({ ...p, typingDelayMs: Number(e.target.value) }))}
                  className="w-full rounded-xl border border-hairline bg-inset px-3 py-1.5 text-xs text-ink outline-none focus:border-focus transition"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] text-ink-secondary">Intervalo entre Balões (ms)</label>
                <input
                  type="number"
                  min={0}
                  max={6000}
                  value={humanizedFlow.chunkDelayMs}
                  onChange={(e) => setHumanizedFlow((p) => ({ ...p, chunkDelayMs: Number(e.target.value) }))}
                  className="w-full rounded-xl border border-hairline bg-inset px-3 py-1.5 text-xs text-ink outline-none focus:border-focus transition"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] text-ink-secondary">Agrupamento / Debounce (s)</label>
                <input
                  type="number"
                  min={0}
                  max={30}
                  value={humanizedFlow.debounceSeconds}
                  onChange={(e) => setHumanizedFlow((p) => ({ ...p, debounceSeconds: Number(e.target.value) }))}
                  className="w-full rounded-xl border border-hairline bg-inset px-3 py-1.5 text-xs text-ink outline-none focus:border-focus transition"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] text-ink-secondary">Máx. caracteres por balão</label>
                <input
                  type="number"
                  min={80}
                  max={1000}
                  value={humanizedFlow.maxChunkChars}
                  onChange={(e) => setHumanizedFlow((p) => ({ ...p, maxChunkChars: Number(e.target.value) }))}
                  className="w-full rounded-xl border border-hairline bg-inset px-3 py-1.5 text-xs text-ink outline-none focus:border-focus transition"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-[11px] text-ink-secondary">
                Prompt Base Humanizado (já pronto para Evolution, Cloud API, Z-API, UAZAPI, WAHA e Twilio)
              </label>
              <textarea
                rows={5}
                value={humanizedFlow.humanizedPrompt}
                onChange={(e) => setHumanizedFlow((p) => ({ ...p, humanizedPrompt: e.target.value }))}
                className="w-full rounded-xl border border-hairline bg-inset px-3 py-2 text-xs text-ink outline-none focus:border-focus transition"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void handleSaveHumanizedFlow()}
                className="cursor-pointer rounded-xl bg-accent px-4 py-1.5 text-xs font-medium text-accent-ink transition hover:opacity-90 active:opacity-80"
              >
                Salvar Fluxo Humanizado
              </button>
              <button
                type="button"
                onClick={() => setHumanizedFlow((p) => ({ ...p, humanizedPrompt: DEFAULT_HUMANIZED_PROMPT_UI }))}
                className="cursor-pointer rounded-xl border border-hairline bg-control px-3.5 py-1.5 text-xs text-ink hover:bg-ink/[0.06] transition"
              >
                Restaurar Prompt Padrão
              </button>
            </div>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            {waCatalog.map((prov) => {
              const draft = waDrafts[prov.id] ?? {};
              const isPrincipal = waActiveProvider === prov.id;
              const webhookUrl = `${typeof window !== "undefined" ? window.location.origin : ""}/api/mudaos/webhooks/whatsapp/${prov.id}`;
              return (
                <div
                  key={prov.id}
                  className={`rounded-2xl border p-5 space-y-3 ${
                    isPrincipal ? "border-accent-border bg-card shadow-sm" : "border-hairline bg-card"
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <h4 className="text-sm font-semibold text-ink">{prov.name}</h4>
                        <span className="rounded-full border border-hairline bg-inset px-2 py-0.5 text-[10px] text-ink-secondary">
                          {prov.badge}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-ink-secondary">{prov.description}</p>
                    </div>
                    {isPrincipal && (
                      <span className="inline-flex items-center gap-1 rounded-full border border-success/30 bg-success/15 px-2.5 py-0.5 text-[10px] font-medium text-success">
                        <CheckCircle2 className="h-3 w-3" />
                        Principal
                      </span>
                    )}
                  </div>

                  <div className="space-y-2">
                    {prov.fields.map((f) => (
                      <div key={f.key}>
                        <label className="mb-1 block text-[11px] text-ink-secondary">{f.label}</label>
                        <input
                          type={f.secret ? "password" : "text"}
                          value={String(draft[f.key] ?? "")}
                          onChange={(e) =>
                            setWaDrafts((prev) => ({
                              ...prev,
                              [prov.id]: { ...(prev[prov.id] ?? {}), [f.key]: e.target.value },
                            }))
                          }
                          placeholder={f.placeholder}
                          className="w-full rounded-xl border border-hairline bg-inset px-3 py-1.5 text-xs text-ink outline-none focus:border-focus transition"
                        />
                      </div>
                    ))}
                  </div>

                  <div>
                    <label className="mb-1 block text-[11px] text-ink-secondary">
                      Webhook de Entrada (cole no painel do provedor)
                    </label>
                    <div className="flex gap-1.5">
                      <input
                        type="text"
                        readOnly
                        value={webhookUrl}
                        className="flex-1 rounded-xl border border-hairline bg-inset px-3 py-1.5 font-mono text-[11px] text-ink-secondary"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          void navigator.clipboard?.writeText(webhookUrl);
                          setNotice(`Webhook de ${prov.name} copiado!`);
                        }}
                        className="inline-flex cursor-pointer items-center gap-1 rounded-xl border border-hairline bg-control px-2.5 py-1.5 text-[11px] text-ink hover:bg-ink/[0.06] transition"
                      >
                        <Copy className="h-3 w-3" />
                        Copiar
                      </button>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => void handleSaveWhatsApp(prov.id, false)}
                      className="cursor-pointer rounded-xl bg-accent px-3.5 py-1.5 text-xs font-medium text-accent-ink transition hover:opacity-90 active:opacity-80"
                    >
                      Salvar Conector
                    </button>
                    {!isPrincipal && (
                      <button
                        type="button"
                        onClick={() => void handleSaveWhatsApp(prov.id, true)}
                        className="cursor-pointer rounded-xl border border-accent-border bg-accent/15 px-3 py-1.5 text-xs font-medium text-accent-text transition hover:bg-accent/25"
                      >
                        Definir como Principal
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => void handleTestWhatsApp(prov.id)}
                      className="inline-flex cursor-pointer items-center gap-1 rounded-xl border border-hairline bg-control px-3 py-1.5 text-xs text-ink hover:bg-ink/[0.06] transition"
                    >
                      <Send className="h-3 w-3" />
                      Testar Envio
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : viewMode === "attendants" ? (
        <div className="rounded-2xl border border-hairline bg-card p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-ink">Atendentes de IA nos Canais da Empresa</h3>
              <p className="text-xs text-ink-secondary">
                Configure atendentes por canal e setor, vinculados diretamente ao Brain PMARIA para responder clientes automaticamente.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowNewAttendantForm((v) => !v)}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-accent px-3.5 py-1.5 text-xs font-medium text-accent-ink transition hover:opacity-90 active:opacity-80"
            >
              {showNewAttendantForm ? <X className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
              {showNewAttendantForm ? "Fechar" : "Novo Atendente"}
            </button>
          </div>

          {showNewAttendantForm && (
            <form onSubmit={handleCreateAttendant} className="rounded-xl border border-hairline bg-inset p-4 space-y-3">
              <div className="grid gap-3 sm:grid-cols-4">
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-[11px] text-ink-secondary">Nome do Atendente</label>
                  <input
                    value={attName}
                    onChange={(e) => setAttName(e.target.value)}
                    placeholder="Ex: Atendente Comercial WhatsApp"
                    className="w-full rounded-xl border border-hairline bg-card px-3 py-1.5 text-xs text-ink outline-none focus:border-focus transition"
                    required
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] text-ink-secondary">Canal</label>
                  <select
                    value={attChannel}
                    onChange={(e) => setAttChannel(e.target.value as OmniChannel)}
                    className="w-full rounded-xl border border-hairline bg-card px-2.5 py-1.5 text-xs text-ink outline-none focus:border-focus transition"
                  >
                    <option value="whatsapp">WhatsApp</option>
                    <option value="instagram">Instagram</option>
                    <option value="webchat">Webchat</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-[11px] text-ink-secondary">Setor</label>
                  <select
                    value={attDept}
                    onChange={(e) => setAttDept(e.target.value as OmniDepartment)}
                    className="w-full rounded-xl border border-hairline bg-card px-2.5 py-1.5 text-xs text-ink outline-none focus:border-focus transition"
                  >
                    {Object.entries(DEPT_LABELS).map(([k, lbl]) => (
                      <option key={k} value={k}>
                        {lbl}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="mb-1 block text-[11px] text-ink-secondary">Pasta do Brain PMARIA consultada</label>
                <select
                  value={attFolder}
                  onChange={(e) => setAttFolder(e.target.value)}
                  className="w-full rounded-xl border border-hairline bg-card px-3 py-1.5 text-xs text-ink outline-none focus:border-focus transition"
                >
                  {PMARIA_FOLDER_OPTIONS.map((f) => (
                    <option key={f} value={f}>
                      {f}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-[11px] text-ink-secondary">Prompt / Personalidade do Atendente</label>
                <textarea
                  rows={3}
                  value={attPrompt}
                  onChange={(e) => setAttPrompt(e.target.value)}
                  placeholder="Ex: Seja cordial, responda dúvidas sobre preços e transfira para humano se pedir desconto..."
                  className="w-full rounded-xl border border-hairline bg-card px-3 py-2 text-xs text-ink outline-none focus:border-focus transition"
                  required
                />
              </div>

              <button
                type="submit"
                className="cursor-pointer rounded-xl bg-accent px-4 py-2 text-xs font-medium text-accent-ink transition hover:opacity-90 active:opacity-80"
              >
                Salvar Atendente de IA
              </button>
            </form>
          )}

          {attendants.length === 0 ? (
            <div className="rounded-xl border border-hairline bg-inset p-6 text-center text-xs text-ink-secondary">
              Nenhum atendente configurado ainda. Clique em &ldquo;+ Novo Atendente&rdquo; para criar o primeiro.
            </div>
          ) : (
            <div className="grid gap-3 md:grid-cols-2">
              {attendants.map((att) => (
                <div key={att.id} className="rounded-xl border border-hairline bg-inset p-4 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <CorporateBotIcon
                        name={att.name}
                        color={att.active ? "blue" : "chrome"}
                        size={38}
                      />
                      <div>
                        <div className="text-xs font-semibold text-ink">{att.name}</div>
                        <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[10px]">
                          <span className="rounded-md bg-card px-1.5 py-0.5 text-ink-secondary">
                            {CHANNEL_LABELS[att.channel]}
                          </span>
                          <span className="rounded-md bg-card px-1.5 py-0.5 text-ink-secondary">
                            {DEPT_LABELS[att.department]}
                          </span>
                          <span className="rounded-md bg-card px-1.5 py-0.5 text-ink-secondary">
                            PMARIA: {att.pmariaFolder}
                          </span>
                          <span
                            className={`rounded-full border px-2 py-0.5 font-medium ${
                              att.active
                                ? "border-success/30 bg-success/15 text-success"
                                : "border-hairline bg-card text-ink-secondary"
                            }`}
                          >
                            {att.active ? "Ativo" : "Pausado"}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => void handleToggleAttendant(att)}
                        title={att.active ? "Pausar atendente" : "Ativar atendente"}
                        className={`cursor-pointer rounded-lg border p-1.5 transition ${
                          att.active
                            ? "border-success/30 bg-success/15 text-success hover:opacity-80"
                            : "border-hairline bg-card text-ink-secondary hover:text-ink"
                        }`}
                      >
                        <Power className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeleteAttendant(att)}
                        title="Remover atendente"
                        className="cursor-pointer rounded-lg border border-danger/30 bg-danger/10 p-1.5 text-danger transition hover:opacity-80"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                  <p className="rounded-lg border border-hairline bg-card p-2.5 text-xs text-ink-secondary leading-relaxed">
                    {att.systemPrompt}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        <>

      <div className="grid gap-4 lg:grid-cols-12">
        {/* Coluna Esquerda: Inbox Omnichannel */}
        <div className="space-y-4 lg:col-span-4">
          <div className="rounded-2xl border border-hairline bg-card p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Headset className="h-4 w-4 text-accent-text" />
                <h3 className="text-sm font-semibold text-ink">CRM Omnichannel</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowNewForm((v) => !v)}
                className="inline-flex cursor-pointer items-center gap-1 rounded-xl bg-accent px-2.5 py-1 text-[11px] font-medium text-accent-ink transition hover:opacity-90 active:opacity-80"
              >
                {showNewForm ? <X className="h-3 w-3" /> : <Plus className="h-3 w-3" />}
                {showNewForm ? "Fechar" : "Novo"}
              </button>
            </div>

            {showNewForm && (
              <form
                onSubmit={handleCreateConversation}
                className="rounded-xl border border-hairline bg-inset p-3 space-y-2.5"
              >
                <div className="text-xs font-semibold text-ink">Novo Atendimento / Simular Recepção</div>
                <input
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="Nome do cliente"
                  className="w-full rounded-xl border border-hairline bg-card px-2.5 py-1.5 text-xs text-ink outline-none focus:border-focus transition"
                  required
                />
                <div className="grid grid-cols-2 gap-2">
                  <input
                    value={newContact}
                    onChange={(e) => setNewContact(e.target.value)}
                    placeholder="+55 11 99999-0000"
                    className="rounded-xl border border-hairline bg-card px-2.5 py-1.5 text-xs text-ink outline-none focus:border-focus transition"
                  />
                  <select
                    value={newChannel}
                    onChange={(e) => setNewChannel(e.target.value as OmniChannel)}
                    className="rounded-xl border border-hairline bg-card px-2 py-1.5 text-xs text-ink outline-none focus:border-focus transition"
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
                  className="w-full rounded-xl border border-hairline bg-card px-2.5 py-1.5 text-xs text-ink outline-none focus:border-focus transition"
                  required
                />
                <button
                  type="submit"
                  className="w-full cursor-pointer rounded-xl bg-accent px-3 py-1.5 text-xs font-medium text-accent-ink transition hover:opacity-90 active:opacity-80"
                >
                  Receber &amp; Rotear Automaticamente
                </button>
              </form>
            )}

            <div className="flex flex-wrap gap-1">
              {(["todos", "whatsapp", "instagram", "webchat"] as const).map((ch) => (
                <button
                  key={ch}
                  type="button"
                  onClick={() => setChannelFilter(ch)}
                  className={`rounded-xl px-2.5 py-1 text-[11px] font-medium transition ${
                    channelFilter === ch
                      ? "bg-accent text-accent-ink"
                      : "bg-inset text-ink-secondary hover:bg-ink/[0.06] hover:text-ink"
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
                  className={`rounded-xl px-2.5 py-0.5 text-[10px] border transition ${
                    quickFilter === qf.id
                      ? "border-accent-border bg-raised text-accent-text font-medium"
                      : "border-hairline bg-inset text-ink-secondary hover:bg-ink/[0.06]"
                  }`}
                >
                  {qf.label}
                </button>
              ))}
            </div>

            <div className="max-h-[420px] space-y-2 overflow-y-auto pr-0.5">
              {loading && conversations.length === 0 ? (
                <div className="text-xs text-ink-secondary">Carregando atendimentos...</div>
              ) : filteredConversations.length === 0 ? (
                <div className="rounded-xl border border-hairline bg-inset p-4 text-center text-xs text-ink-secondary">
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
                      className={`w-full rounded-xl border p-3 text-left transition ${
                        active
                          ? "border-accent-border bg-raised"
                          : "border-hairline bg-inset hover:bg-ink/[0.06]"
                      }`}
                    >
                      <div className="flex items-center gap-2.5">
                        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-accent/15 text-xs font-semibold text-accent-text">
                          {getInitials(conv.customerName)}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="truncate text-xs font-semibold text-ink">{conv.customerName}</span>
                            {conv.unreadCount > 0 && (
                              <span className="rounded-full bg-accent px-1.5 py-0.5 text-[10px] font-bold text-accent-ink">
                                {conv.unreadCount}
                              </span>
                            )}
                          </div>
                          <div className="mt-1 flex flex-wrap items-center gap-1 text-[10px]">
                            <span className="rounded-md bg-card px-1.5 py-0.5 text-ink-secondary">
                              {CHANNEL_LABELS[conv.channel]}
                            </span>
                            <span className="rounded-md bg-card px-1.5 py-0.5 text-ink-secondary">
                              {DEPT_LABELS[conv.department]}
                            </span>
                            <span className={`rounded-md border px-1.5 py-0.5 ${badge.cls}`}>{badge.label}</span>
                          </div>
                        </div>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </div>

        {/* Coluna Direita: Chat ao Vivo + Handover */}
        <div className="rounded-2xl border border-hairline bg-card p-5 flex flex-col justify-between space-y-3 lg:col-span-8">
          {!selected ? (
            <div className="flex flex-1 items-center justify-center p-8 text-center text-xs text-ink-secondary">
              Selecione uma conversa ao lado ou clique em &ldquo;+ Novo&rdquo; para iniciar um atendimento.
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-hairline pb-3">
                <div className="flex items-center gap-3">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-accent/15 text-xs font-semibold text-accent-text">
                    {getInitials(selected.customerName)}
                  </div>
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
                        className="rounded-xl border border-hairline bg-inset px-2 py-0.5 text-[11px] text-ink outline-none focus:border-focus transition"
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
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => void handleStatusChange("human")}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-xl border border-warning/30 bg-warning/15 px-2.5 py-1.5 text-[11px] font-medium text-warning transition hover:opacity-90"
                  >
                    <UserCheck className="h-3.5 w-3.5" />
                    Assumir (Humano)
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleStatusChange("bot")}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-xl border border-accent-border bg-accent/15 px-2.5 py-1.5 text-[11px] text-accent-text transition hover:opacity-90"
                  >
                    <Bot className="h-3.5 w-3.5" />
                    Devolver ao Bot
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleStatusChange("resolved")}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-xl border border-success/30 bg-success/15 px-2.5 py-1.5 text-[11px] text-success transition hover:opacity-90"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Resolver
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleEvaluateLearning()}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-xl border border-accent-border bg-accent/10 px-2.5 py-1.5 text-[11px] font-medium text-accent-text transition hover:bg-accent/20"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    Avaliar Auto-Learning
                  </button>
                </div>
              </div>

              <div className="max-h-96 min-h-[260px] space-y-2.5 overflow-y-auto rounded-xl border border-hairline bg-inset p-3.5">
                {selected.messages.map((msg) => {
                  const isLead = msg.senderRole === "lead";
                  return (
                    <div key={msg.id} className={`flex flex-col ${isLead ? "items-start" : "items-end"}`}>
                      <div
                        className={`max-w-[82%] rounded-2xl border px-3.5 py-2.5 text-xs ${
                          isLead
                            ? "border-hairline bg-card text-ink"
                            : msg.senderRole === "human"
                              ? "border-warning/30 bg-warning/15 text-ink"
                              : "border-accent-border bg-accent/15 text-ink"
                        }`}
                      >
                        <div className="mb-1 flex items-center gap-2 text-[10px] text-ink-secondary">
                          <span className="font-semibold text-ink">{msg.senderName}</span>
                          <span>
                            {new Date(msg.createdAt).toLocaleTimeString("pt-BR", {
                              hour: "2-digit",
                              minute: "2-digit",
                            })}
                          </span>
                        </div>
                        <p className="whitespace-pre-wrap leading-relaxed">{msg.text}</p>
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
                  className="flex-1 rounded-xl border border-hairline bg-inset px-3 py-2 text-xs text-ink outline-none focus:border-focus transition"
                />
                <button
                  type="button"
                  onClick={() => void handleSendReply()}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-accent px-4 py-2 text-xs font-medium text-accent-ink transition hover:opacity-90 active:opacity-80"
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
      <div className="rounded-2xl border border-hairline bg-card p-5 space-y-3">
        <div className="flex items-center gap-2">
          <MessageSquare className="h-4 w-4 text-accent-text" />
          <h3 className="text-sm font-semibold text-ink">
            Auto-Learning · Melhoria Contínua de Prompts ({suggestions.length})
          </h3>
        </div>
        {suggestions.length === 0 ? (
          <div className="rounded-xl border border-hairline bg-inset p-4 text-xs text-ink-secondary">
            Clique em &ldquo;Avaliar Auto-Learning&rdquo; em qualquer conversa acima para detectar lacunas e gerar melhorias de instrução.
          </div>
        ) : (
          <div className="grid gap-3 md:grid-cols-2">
            {suggestions.map((sug) => (
              <div key={sug.id} className="rounded-xl border border-hairline bg-inset p-3.5 space-y-2 text-xs">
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
                <div className="rounded-xl border border-accent-border bg-accent/10 p-2.5 text-ink">
                  <strong>Regra sugerida:</strong> {sug.suggestedRule}
                </div>
                {sug.status === "pending" && (
                  <div className="flex gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => void handleSuggestionAction(sug.id, "applied")}
                      className="inline-flex cursor-pointer items-center gap-1 rounded-xl bg-accent px-3 py-1.5 text-[11px] font-medium text-accent-ink transition hover:opacity-90 active:opacity-80"
                    >
                      <CheckCircle2 className="h-3 w-3" />
                      Aplicar no PMARIA
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleSuggestionAction(sug.id, "dismissed")}
                      className="inline-flex cursor-pointer items-center gap-1 rounded-xl border border-hairline bg-card px-3 py-1.5 text-[11px] text-ink-secondary hover:bg-ink/[0.06] transition"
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
        </>
      )}
    </div>
  );
}
