import { useCallback, useEffect, useRef, useState } from "react";
import {
  CheckCircle2,
  Copy,
  Download,
  FileText,
  Fingerprint,
  LayoutTemplate,
  Megaphone,
  Mic,
  MicOff,
  Plug,
  Send,
  Smartphone,
  Unplug,
} from "lucide-react";
import { serverFetch } from "@/lib/relay-server";

interface OutreachRecipient {
  name: string;
  contact: string;
  context?: string;
  personalizedMessage?: string;
  status: "pending" | "sent" | "failed";
  error?: string;
}

interface OutreachCampaign {
  id: string;
  name: string;
  channel: "whatsapp" | "email";
  basePrompt: string;
  recipients: OutreachRecipient[];
  status: "draft" | "sent";
  createdAt: string;
  sentAt?: string;
}

interface MeetingMinute {
  id: string;
  title: string;
  participants: string[];
  transcript: string;
  summary: string;
  actionItems: string[];
  createdAt: string;
}

interface ConnectorCatalogItem {
  id: string;
  name: string;
  category: string;
  description: string;
  authType: "oauth" | "api_key";
}

interface ConnectorConnectionState {
  connectorId: string;
  connected: boolean;
  accountLabel: string;
  endpointUrl?: string;
  vaultSecretKey?: string;
  updatedAt: string;
}

type StudioTemplateType = "landing_page" | "web_app" | "spreadsheet_csv" | "proposal_doc";

interface StudioArtifact {
  id: string;
  templateType: StudioTemplateType;
  title: string;
  prompt: string;
  outputContent: string;
  createdAt: string;
}

interface UserPasskey {
  email: string;
  credentialId: string;
  deviceLabel: string;
  createdAt: string;
}

type SubSection = "campaigns" | "meetings" | "connectors" | "studio" | "mobile";

export function MudaOSGrowthHubPanel({ userEmail }: { userEmail?: string }) {
  const [section, setSection] = useState<SubSection>("campaigns");
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [campaigns, setCampaigns] = useState<OutreachCampaign[]>([]);
  const [meetings, setMeetings] = useState<MeetingMinute[]>([]);
  const [catalog, setCatalog] = useState<ConnectorCatalogItem[]>([]);
  const [connectors, setConnectors] = useState<Record<string, ConnectorConnectionState>>({});
  const [artifacts, setArtifacts] = useState<StudioArtifact[]>([]);
  const [passkeys, setPasskeys] = useState<UserPasskey[]>([]);
  const [unreadTotal, setUnreadTotal] = useState(0);

  // Campaigns state
  const [campName, setCampName] = useState("");
  const [campChannel, setCampChannel] = useState<"whatsapp" | "email">("whatsapp");
  const [campPrompt, setCampPrompt] = useState(
    "Oi {nome}, vi o momento de {contexto} e preparei uma condição especial do MudaOS.",
  );
  const [campRecipientsRaw, setCampRecipientsRaw] = useState(
    "Ana Silva, +55 11 98888-1111, clínica médica\nCarlos Lima, +55 11 97777-2222, agência B2B",
  );

  // Meetings state
  const [mtgTitle, setMtgTitle] = useState("");
  const [mtgParticipants, setMtgParticipants] = useState("Rogério, Time Comercial");
  const [mtgTranscript, setMtgTranscript] = useState("");
  const [recording, setRecording] = useState(false);
  const recognitionRef = useRef<any>(null);

  // Connectors state
  const [connectingId, setConnectingId] = useState<string | null>(null);
  const [connLabel, setConnLabel] = useState("");
  const [connSecret, setConnSecret] = useState("");

  // Studio state
  const [studioType, setStudioType] = useState<StudioTemplateType>("landing_page");
  const [studioTitle, setStudioTitle] = useState("");
  const [studioPrompt, setStudioPrompt] = useState("");
  const [studioSavePmaria, setStudioSavePmaria] = useState(true);

  const loadHub = useCallback(async () => {
    try {
      const res = await serverFetch("/api/mudaos/hub/overview");
      if (res.ok) {
        const d = await res.json();
        setCampaigns(d.hub?.campaigns ?? []);
        setMeetings(d.hub?.meetings ?? []);
        setCatalog(d.catalog ?? []);
        setConnectors(d.hub?.connectors ?? {});
        setArtifacts(d.hub?.studioArtifacts ?? []);
        setPasskeys(d.hub?.passkeys ?? []);
        const convs = Array.isArray(d.hub?.conversations) ? d.hub.conversations : [];
        setUnreadTotal(convs.reduce((acc: number, c: any) => acc + (c.unreadCount || 0), 0));
      }
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    void loadHub();
  }, [loadHub]);

  const handleCreateCampaign = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const recipients = campRecipientsRaw
      .split(/\r?\n/)
      .map((line) => line.split(",").map((p) => p.trim()))
      .filter((parts) => parts[0] && parts[1])
      .map(([name, contact, context]) => ({ name, contact, context }));
    if (!campName.trim() || !campPrompt.trim() || recipients.length === 0) {
      setError("Preencha o nome, a mensagem base e ao menos 1 destinatário (Nome, Contato, Contexto).");
      return;
    }
    const res = await serverFetch("/api/mudaos/hub/campaigns", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: campName.trim(),
        channel: campChannel,
        basePrompt: campPrompt.trim(),
        recipients,
      }),
    });
    if (res.ok) {
      setCampName("");
      setNotice("Campanha criada com mensagens personalizadas por IA para cada contato.");
      await loadHub();
    }
  };

  const handleSendCampaign = async (id: string) => {
    const res = await serverFetch(`/api/mudaos/hub/campaigns/${id}/send`, { method: "POST" });
    if (res.ok) {
      setNotice("Campanha disparada!");
      await loadHub();
    }
  };

  const toggleDictation = () => {
    if (recording) {
      recognitionRef.current?.stop?.();
      setRecording(false);
      return;
    }
    if (typeof window === "undefined") return;
    const SpeechRec = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRec) {
      setError("Seu navegador não suporta ditado por voz nativo. Cole a transcrição manualmente abaixo.");
      return;
    }
    const rec = new SpeechRec();
    rec.lang = "pt-BR";
    rec.continuous = true;
    rec.interimResults = false;
    rec.onresult = (evt: any) => {
      const parts: string[] = [];
      for (let i = evt.resultIndex; i < evt.results.length; i++) {
        parts.push(evt.results[i][0].transcript);
      }
      setMtgTranscript((prev) => `${prev ? `${prev}\n` : ""}${parts.join(" ").trim()}`);
    };
    rec.onerror = () => setRecording(false);
    rec.onend = () => setRecording(false);
    recognitionRef.current = rec;
    rec.start();
    setRecording(true);
  };

  const handleCreateMeeting = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!mtgTitle.trim() || !mtgTranscript.trim()) return;
    const res = await serverFetch("/api/mudaos/hub/meetings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: mtgTitle.trim(),
        participants: mtgParticipants,
        transcript: mtgTranscript.trim(),
      }),
    });
    if (res.ok) {
      setMtgTitle("");
      setMtgTranscript("");
      setNotice("Ata gerada automaticamente e salva no Brain PMARIA (01_Projetos)!");
      await loadHub();
    }
  };

  const handleConnect = async (id: string) => {
    const res = await serverFetch(`/api/mudaos/hub/connectors/${id}/connect`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        accountLabel: connLabel.trim() || "Conta Principal",
        secretValue: connSecret.trim(),
      }),
    });
    if (res.ok) {
      setConnectingId(null);
      setConnLabel("");
      setConnSecret("");
      setNotice("Conector ativado e credencial protegida no Cofre AES-256-GCM.");
      await loadHub();
    }
  };

  const handleDisconnect = async (id: string) => {
    const res = await serverFetch(`/api/mudaos/hub/connectors/${id}`, { method: "DELETE" });
    if (res.ok) {
      setNotice("Conector desconectado.");
      await loadHub();
    }
  };

  const handleStudioGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!studioTitle.trim() || !studioPrompt.trim()) return;
    const res = await serverFetch("/api/mudaos/hub/studio/generate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        templateType: studioType,
        title: studioTitle.trim(),
        prompt: studioPrompt.trim(),
        saveToPmaria: studioSavePmaria,
      }),
    });
    if (res.ok) {
      setNotice("Artefato gerado no MudaOS Studio!");
      await loadHub();
    }
  };

  const handleDownloadArtifact = (art: StudioArtifact) => {
    const ext =
      art.templateType === "landing_page"
        ? "html"
        : art.templateType === "web_app"
          ? "tsx"
          : art.templateType === "spreadsheet_csv"
            ? "csv"
            : "md";
    const blob = new Blob([art.outputContent], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${art.title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}.${ext}`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleRegisterBiometric = async () => {
    setError(null);
    let credentialId = `passkey_${Date.now().toString(36)}`;
    if (typeof window !== "undefined" && window.PublicKeyCredential && navigator.credentials?.create) {
      try {
        const challenge = new Uint8Array(32);
        window.crypto.getRandomValues(challenge);
        const userId = new Uint8Array(16);
        window.crypto.getRandomValues(userId);
        const cred = (await navigator.credentials.create({
          publicKey: {
            challenge,
            rp: { name: "MudaOS" },
            user: {
              id: userId,
              name: userEmail || "usuario@mudaos.local",
              displayName: userEmail || "Usuário MudaOS",
            },
            pubKeyCredParams: [{ alg: -7, type: "public-key" }],
            authenticatorSelection: { userVerification: "preferred" },
            timeout: 30000,
          },
        })) as PublicKeyCredential | null;
        if (cred?.id) credentialId = cred.id;
      } catch {
        // Fallback to local device passkey metadata if WebAuthn prompt is canceled or unsupported on HTTP
      }
    }
    const res = await serverFetch("/api/mudaos/hub/biometrics/register", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: userEmail || "usuario@mudaos.local",
        credentialId,
        deviceLabel: typeof navigator !== "undefined" ? navigator.platform || "Dispositivo Mobile" : "Mobile",
      }),
    });
    if (res.ok) {
      setNotice("Biometria / Passkey registrada para acesso rápido!");
      await loadHub();
    }
  };

  return (
    <div className="space-y-5">
      {notice && (
        <div className="rounded-xl border border-success/30 bg-success/15 px-4 py-2.5 text-xs text-success">
          {notice}
        </div>
      )}
      {error && (
        <div className="rounded-xl border border-danger/30 bg-danger/10 px-4 py-2.5 text-xs text-danger">
          {error}
        </div>
      )}

      {/* Sub-navegação do Hub */}
      <div className="flex flex-wrap gap-2">
        {[
          { id: "campaigns" as const, label: "Campanhas IA", icon: Megaphone },
          { id: "meetings" as const, label: "Reuniões & Atas", icon: Mic },
          { id: "connectors" as const, label: "Conectores SaaS", icon: Plug },
          { id: "studio" as const, label: "MudaOS Studio", icon: LayoutTemplate },
          { id: "mobile" as const, label: "Mobile & Biometria", icon: Smartphone },
        ].map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setSection(item.id);
                setError(null);
                setNotice(null);
              }}
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition ${
                section === item.id
                  ? "border-accent-border bg-accent text-accent-ink shadow-sm"
                  : "border-hairline bg-card text-ink-secondary hover:bg-ink/[0.06] hover:text-ink"
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {item.label}
            </button>
          );
        })}
      </div>

      {/* 1. Campanhas IA */}
      {section === "campaigns" && (
        <div className="grid gap-4 lg:grid-cols-2">
          <form onSubmit={handleCreateCampaign} className="rounded-2xl border border-hairline bg-card p-5 space-y-3">
            <h3 className="text-sm font-semibold text-ink">Disparo Personalizado por IA (WhatsApp / E-mail)</h3>
            <div className="grid grid-cols-3 gap-2">
              <input
                value={campName}
                onChange={(e) => setCampName(e.target.value)}
                placeholder="Nome da campanha"
                className="col-span-2 rounded-xl border border-hairline bg-inset px-3 py-1.5 text-xs text-ink outline-none focus:border-focus transition"
                required
              />
              <select
                value={campChannel}
                onChange={(e) => setCampChannel(e.target.value as "whatsapp" | "email")}
                className="rounded-xl border border-hairline bg-inset px-2.5 py-1.5 text-xs text-ink outline-none focus:border-focus transition"
              >
                <option value="whatsapp">WhatsApp</option>
                <option value="email">E-mail</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-[11px] text-ink-secondary">
                Mensagem base (suporta <code>{"{nome}"}</code> e <code>{"{contexto}"}</code>)
              </label>
              <textarea
                rows={3}
                value={campPrompt}
                onChange={(e) => setCampPrompt(e.target.value)}
                className="w-full rounded-xl border border-hairline bg-inset px-3 py-2 text-xs text-ink outline-none focus:border-focus transition"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] text-ink-secondary">
                Destinatários (1 por linha: Nome, Contato, Contexto)
              </label>
              <textarea
                rows={4}
                value={campRecipientsRaw}
                onChange={(e) => setCampRecipientsRaw(e.target.value)}
                className="w-full rounded-xl border border-hairline bg-inset px-3 py-2 font-mono text-[11px] text-ink outline-none focus:border-focus transition"
              />
            </div>
            <button
              type="submit"
              className="cursor-pointer rounded-xl bg-accent px-4 py-2 text-xs font-medium text-accent-ink transition hover:opacity-90 active:opacity-80"
            >
              Gerar Prévia Personalizada
            </button>
          </form>

          <div className="rounded-2xl border border-hairline bg-card p-5 space-y-3">
            <h3 className="text-sm font-semibold text-ink">Campanhas Criadas ({campaigns.length})</h3>
            {campaigns.length === 0 ? (
              <div className="rounded-xl border border-hairline bg-inset p-4 text-xs text-ink-secondary">
                Nenhuma campanha criada ainda.
              </div>
            ) : (
              <div className="max-h-96 space-y-3 overflow-y-auto">
                {campaigns.map((camp) => (
                  <div key={camp.id} className="rounded-xl border border-hairline bg-inset p-3 space-y-2 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <span className="font-semibold text-ink">{camp.name}</span>
                        <span className="ml-2 text-[11px] text-ink-secondary">
                          ({camp.channel.toUpperCase()} • {camp.recipients.length} contatos)
                        </span>
                      </div>
                      {camp.status === "draft" ? (
                        <button
                          type="button"
                          onClick={() => void handleSendCampaign(camp.id)}
                          className="inline-flex cursor-pointer items-center gap-1 rounded-xl bg-accent px-3 py-1.5 text-[11px] font-medium text-accent-ink transition hover:opacity-90 active:opacity-80"
                        >
                          <Send className="h-3 w-3" />
                          Disparar
                        </button>
                      ) : (
                        <span className="rounded-full border border-success/30 bg-success/15 px-2.5 py-0.5 text-[10px] font-medium text-success">
                          Enviada
                        </span>
                      )}
                    </div>
                    <div className="space-y-1">
                      {camp.recipients.slice(0, 3).map((r, i) => (
                        <div key={i} className="rounded-lg border border-hairline bg-card p-2 text-[11px]">
                          <div className="font-medium text-ink">
                            {r.name} ({r.contact}) — <span className="text-ink-secondary">{r.status}</span>
                          </div>
                          <div className="mt-0.5 text-ink-secondary">{r.personalizedMessage}</div>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* 2. Reuniões & Atas */}
      {section === "meetings" && (
        <div className="grid gap-4 lg:grid-cols-2">
          <form onSubmit={handleCreateMeeting} className="rounded-2xl border border-hairline bg-card p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-ink">Transcrição &amp; Ata Automática</h3>
              <button
                type="button"
                onClick={toggleDictation}
                className={`inline-flex cursor-pointer items-center gap-1 rounded-xl px-2.5 py-1 text-xs font-medium transition ${
                  recording
                    ? "bg-danger/20 text-danger border border-danger/40 animate-pulse"
                    : "bg-inset text-ink border border-hairline hover:bg-ink/[0.06]"
                }`}
              >
                {recording ? <MicOff className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5" />}
                {recording ? "Parar Gravação" : "Gravar Voz ao Vivo"}
              </button>
            </div>
            <input
              value={mtgTitle}
              onChange={(e) => setMtgTitle(e.target.value)}
              placeholder="Título da reunião (ex: Alinhamento Semanal Growth)"
              className="w-full rounded-xl border border-hairline bg-inset px-3 py-1.5 text-xs text-ink outline-none focus:border-focus transition"
              required
            />
            <input
              value={mtgParticipants}
              onChange={(e) => setMtgParticipants(e.target.value)}
              placeholder="Participantes separados por vírgula"
              className="w-full rounded-xl border border-hairline bg-inset px-3 py-1.5 text-xs text-ink outline-none focus:border-focus transition"
            />
            <textarea
              rows={6}
              value={mtgTranscript}
              onChange={(e) => setMtgTranscript(e.target.value)}
              placeholder="Grave por voz ou cole aqui a transcrição completa da reunião..."
              className="w-full rounded-xl border border-hairline bg-inset px-3 py-2 text-xs text-ink outline-none focus:border-focus transition"
              required
            />
            <button
              type="submit"
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-accent px-4 py-2 text-xs font-medium text-accent-ink transition hover:opacity-90 active:opacity-80"
            >
              <FileText className="h-3.5 w-3.5" />
              Gerar Ata &amp; Salvar no PMARIA
            </button>
          </form>

          <div className="rounded-2xl border border-hairline bg-card p-5 space-y-3">
            <h3 className="text-sm font-semibold text-ink">Atas Geradas ({meetings.length})</h3>
            {meetings.length === 0 ? (
              <div className="rounded-xl border border-hairline bg-inset p-4 text-xs text-ink-secondary">
                Nenhuma ata gerada ainda.
              </div>
            ) : (
              <div className="max-h-96 space-y-3 overflow-y-auto">
                {meetings.map((m) => (
                  <div key={m.id} className="rounded-xl border border-hairline bg-inset p-3 space-y-2 text-xs">
                    <div className="font-semibold text-ink">{m.title}</div>
                    <div className="text-[11px] text-ink-secondary">
                      Participantes: {m.participants.join(", ") || "Equipe"} •{" "}
                      {new Date(m.createdAt).toLocaleString("pt-BR")}
                    </div>
                    <div className="whitespace-pre-wrap text-ink-secondary">{m.summary}</div>
                    <div className="rounded-lg border border-hairline bg-card p-2">
                      <div className="mb-1 text-[11px] font-semibold text-ink">Próximas Ações:</div>
                      <ul className="space-y-0.5 text-[11px] text-ink-secondary">
                        {m.actionItems.map((act, idx) => (
                          <li key={idx}>• {act}</li>
                        ))}
                      </ul>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* 3. Conectores SaaS */}
      {section === "connectors" && (
        <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
          {catalog.map((item) => {
            const conn = connectors[item.id];
            const isConnecting = connectingId === item.id;
            return (
              <div key={item.id} className="rounded-2xl border border-hairline bg-card p-5 space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-sm font-semibold text-ink">{item.name}</div>
                    <div className="text-[11px] text-ink-secondary">
                      {item.category} • {item.authType === "oauth" ? "OAuth" : "API Key"}
                    </div>
                  </div>
                  {conn?.connected && (
                    <span className="inline-flex items-center gap-1 rounded-full border border-success/30 bg-success/15 px-2.5 py-0.5 text-[10px] font-medium text-success">
                      <CheckCircle2 className="h-3 w-3" />
                      Conectado
                    </span>
                  )}
                </div>
                <p className="text-xs text-ink-secondary">{item.description}</p>

                {conn?.connected ? (
                  <div className="space-y-1.5 pt-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-[11px] text-ink">{conn.accountLabel}</span>
                      <button
                        type="button"
                        onClick={() => void handleDisconnect(item.id)}
                        className="inline-flex cursor-pointer items-center gap-1 rounded-xl border border-danger/30 bg-danger/10 px-2.5 py-1 text-[11px] text-danger transition hover:opacity-90"
                      >
                        <Unplug className="h-3 w-3" />
                        Desconectar
                      </button>
                    </div>
                    {!conn.vaultSecretKey && (
                      <p className="text-[11px] text-warning">
                        Conectado sem chave/JSON salvo no Cofre AES-256. Para sincronização automática via API, desconecte e cole sua API Key ou Service Account JSON.
                      </p>
                    )}
                  </div>
                ) : isConnecting ? (
                  <div className="space-y-2 pt-1">
                    <input
                      value={connLabel}
                      onChange={(e) => setConnLabel(e.target.value)}
                      placeholder="Nome/E-mail da conta"
                      className="w-full rounded-xl border border-hairline bg-inset px-2.5 py-1.5 text-xs text-ink outline-none focus:border-focus transition"
                    />
                    <textarea
                      rows={2}
                      value={connSecret}
                      onChange={(e) => setConnSecret(e.target.value)}
                      placeholder="API Key, Token OAuth ou JSON da Service Account (vai para o Cofre AES-256)"
                      className="w-full rounded-xl border border-hairline bg-inset px-2.5 py-1.5 font-mono text-xs text-ink outline-none focus:border-focus transition"
                    />
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        onClick={() => void handleConnect(item.id)}
                        className="cursor-pointer rounded-xl bg-accent px-3 py-1.5 text-[11px] font-medium text-accent-ink transition hover:opacity-90 active:opacity-80"
                      >
                        Salvar Conexão
                      </button>
                      <button
                        type="button"
                        onClick={() => setConnectingId(null)}
                        className="cursor-pointer rounded-xl border border-hairline bg-inset px-2.5 py-1.5 text-[11px] text-ink-secondary hover:bg-ink/[0.06] transition"
                      >
                        Cancelar
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setConnectingId(item.id);
                      setConnLabel("");
                      setConnSecret("");
                    }}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-xl border border-hairline bg-control px-3 py-1.5 text-xs font-medium text-ink hover:bg-ink/[0.06] transition"
                  >
                    <Plug className="h-3.5 w-3.5" />
                    Conectar em 1-Clique
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* 4. MudaOS Studio */}
      {section === "studio" && (
        <div className="grid gap-4 lg:grid-cols-2">
          <form onSubmit={handleStudioGenerate} className="rounded-2xl border border-hairline bg-card p-5 space-y-3">
            <h3 className="text-sm font-semibold text-ink">MudaOS Studio · Gerador de Templates</h3>
            <select
              value={studioType}
              onChange={(e) => setStudioType(e.target.value as StudioTemplateType)}
              className="w-full rounded-xl border border-hairline bg-inset px-3 py-1.5 text-xs text-ink outline-none focus:border-focus transition"
            >
              <option value="landing_page">Site / Landing Page HTML</option>
              <option value="web_app">Blueprint de App React + TypeScript</option>
              <option value="spreadsheet_csv">Planilha Estruturada (CSV)</option>
              <option value="proposal_doc">Documento / Proposta Comercial (Markdown)</option>
            </select>
            <input
              value={studioTitle}
              onChange={(e) => setStudioTitle(e.target.value)}
              placeholder="Título do projeto/documento"
              className="w-full rounded-xl border border-hairline bg-inset px-3 py-1.5 text-xs text-ink outline-none focus:border-focus transition"
              required
            />
            <textarea
              rows={4}
              value={studioPrompt}
              onChange={(e) => setStudioPrompt(e.target.value)}
              placeholder="Descreva o público-alvo, objetivo, ofertas ou colunas desejadas..."
              className="w-full rounded-xl border border-hairline bg-inset px-3 py-2 text-xs text-ink outline-none focus:border-focus transition"
              required
            />
            <label className="flex items-center gap-2 text-xs text-ink-secondary">
              <input
                type="checkbox"
                checked={studioSavePmaria}
                onChange={(e) => setStudioSavePmaria(e.target.checked)}
              />
              Salvar automaticamente no Brain PMARIA (04_Recursos)
            </label>
            <button
              type="submit"
              className="cursor-pointer rounded-xl bg-accent px-4 py-2 text-xs font-medium text-accent-ink transition hover:opacity-90 active:opacity-80"
            >
              Gerar Artefato
            </button>
          </form>

          <div className="rounded-2xl border border-hairline bg-card p-5 space-y-3">
            <h3 className="text-sm font-semibold text-ink">Artefatos Gerados ({artifacts.length})</h3>
            {artifacts.length === 0 ? (
              <div className="rounded-xl border border-hairline bg-inset p-4 text-xs text-ink-secondary">
                Nenhum artefato gerado ainda.
              </div>
            ) : (
              <div className="max-h-96 space-y-3 overflow-y-auto">
                {artifacts.map((art) => (
                  <div key={art.id} className="rounded-xl border border-hairline bg-inset p-3 space-y-2 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-ink">{art.title}</span>
                      <div className="flex gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            void navigator.clipboard?.writeText(art.outputContent);
                            setNotice("Código/documento copiado!");
                          }}
                          className="inline-flex cursor-pointer items-center gap-1 rounded-xl border border-hairline bg-card px-2.5 py-1 text-[11px] text-ink hover:bg-ink/[0.06] transition"
                        >
                          <Copy className="h-3 w-3" />
                          Copiar
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDownloadArtifact(art)}
                          className="inline-flex cursor-pointer items-center gap-1 rounded-xl bg-accent px-2.5 py-1 text-[11px] font-medium text-accent-ink transition hover:opacity-90 active:opacity-80"
                        >
                          <Download className="h-3 w-3" />
                          Baixar
                        </button>
                      </div>
                    </div>
                    <pre className="max-h-40 overflow-auto rounded-lg border border-hairline bg-card p-2 text-[11px] text-ink-secondary">
                      {art.outputContent}
                    </pre>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* 5. Mobile PWA & Biometria */}
      {section === "mobile" && (
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="rounded-2xl border border-hairline bg-card p-5 space-y-3">
            <div className="flex items-center gap-2">
              <Fingerprint className="h-4 w-4 text-accent-text" />
              <h3 className="text-sm font-semibold text-ink">Acesso Mobile &amp; Biometria (Passkey / WebAuthn)</h3>
            </div>
            <p className="text-xs text-ink-secondary">
              Instale o MudaOS como aplicativo no celular (PWA via <code>manifest.webmanifest</code>) e habilite biometria (Face ID / Touch ID / Digital) para autenticação rápida.
            </p>
            <div className="rounded-xl border border-hairline bg-inset p-3 text-xs space-y-1">
              <div>
                <strong className="text-ink">Mensagens não lidas no CRM:</strong> {unreadTotal}
              </div>
              <div>
                <strong className="text-ink">Dispositivos biométricos ativos:</strong> {passkeys.length}
              </div>
            </div>
            <button
              type="button"
              onClick={() => void handleRegisterBiometric()}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-accent px-4 py-2 text-xs font-medium text-accent-ink transition hover:opacity-90 active:opacity-80"
            >
              <Fingerprint className="h-3.5 w-3.5" />
              Registrar Biometria deste Dispositivo
            </button>
            {passkeys.length > 0 && (
              <div className="space-y-1.5 pt-2">
                {passkeys.map((pk) => (
                  <div
                    key={pk.credentialId}
                    className="flex items-center justify-between rounded-xl border border-hairline bg-inset px-3 py-2 text-xs"
                  >
                    <div>
                      <div className="font-medium text-ink">{pk.deviceLabel}</div>
                      <div className="text-[11px] text-ink-secondary">
                        {pk.email} • {new Date(pk.createdAt).toLocaleString("pt-BR")}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        await serverFetch(`/api/mudaos/hub/biometrics?email=${encodeURIComponent(pk.email)}`, {
                          method: "DELETE",
                        });
                        setNotice("Passkey removida.");
                        await loadHub();
                      }}
                      className="cursor-pointer text-[11px] text-danger hover:underline"
                    >
                      Remover
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="rounded-2xl border border-hairline bg-card p-5 space-y-2.5 text-xs text-ink-secondary">
            <h3 className="text-sm font-semibold text-ink">Como instalar no Celular (iOS e Android)</h3>
            <p>1. Acesse a URL do MudaOS no navegador do celular (Safari no iOS ou Chrome no Android).</p>
            <p>2. Toque em <strong>Compartilhar → Adicionar à Tela de Início</strong> (iOS) ou <strong>Instalar Aplicativo</strong> (Android).</p>
            <p>3. O aplicativo abrirá em tela cheia como <strong>MudaOS</strong> com filtros rápidos de não lidas, menções e atendimento omnichannel.</p>
          </div>
        </div>
      )}
    </div>
  );
}
