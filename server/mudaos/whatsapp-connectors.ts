import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export type WhatsAppProviderId =
  | "cloud_api"
  | "evolution"
  | "zapi"
  | "uazapi"
  | "waha"
  | "twilio"
  | "webhook";

export interface WhatsAppFieldSpec {
  key: string;
  label: string;
  placeholder: string;
  secret?: boolean;
}

export interface WhatsAppProviderCatalogItem {
  id: WhatsAppProviderId;
  name: string;
  badge: string;
  description: string;
  defaultBaseUrl: string;
  fields: WhatsAppFieldSpec[];
}

export interface WhatsAppProviderConfig {
  enabled: boolean;
  baseUrl?: string;
  instanceName?: string;
  instanceId?: string;
  sessionName?: string;
  phoneNumberId?: string;
  wabaId?: string;
  verifyToken?: string;
  accountSid?: string;
  fromNumber?: string;
  apiKey?: string;
  accessToken?: string;
  token?: string;
  clientToken?: string;
  authToken?: string;
  updatedAt?: string;
}

export interface HumanizedFlowConfig {
  enabled: boolean;
  autoReplyWebhook: boolean;
  splitMessages: boolean;
  maxChunkChars: number;
  typingDelayMs: number;
  chunkDelayMs: number;
  debounceSeconds: number;
  humanizedPrompt: string;
}

export interface WhatsAppConnectorsState {
  activeProvider: WhatsAppProviderId | null;
  providers: Record<WhatsAppProviderId, WhatsAppProviderConfig>;
  humanizedFlow: HumanizedFlowConfig;
}

export const DEFAULT_HUMANIZED_PROMPT = `Você é um(a) atendente humano(a) especialista da empresa no WhatsApp.
Regras de atendimento humanizado (estilo fluxo n8n):
1. Fale como uma pessoa real no WhatsApp: frases curtas, tom natural, acolhedor e direto (use "Oi!", "Tudo bem?", "Perfeito!", "Claro!").
2. NUNCA use formatação robótica (sem listas numeradas longas, sem **negrito** excessivo, sem ### títulos ou blocos de texto gigantes).
3. Faça NO MÁXIMO 1 pergunta por vez para não sobrecarregar o cliente.
4. Responda usando os dados reais da empresa (Brain PMARIA) e nunca invente preços, prazos ou links.
5. Se o cliente enviar várias mensagens seguidas, considere o contexto completo antes de responder.
6. Em casos de reclamação grave, pedido de desconto fora da política ou solicitação explícita de falar com alguém da equipe, transfira imediatamente para o atendimento humano com empatia.`;

export const WHATSAPP_PROVIDER_IDS: WhatsAppProviderId[] = [
  "cloud_api",
  "evolution",
  "zapi",
  "uazapi",
  "waha",
  "twilio",
  "webhook",
];

export const WHATSAPP_PROVIDERS_CATALOG: WhatsAppProviderCatalogItem[] = [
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

const SECRET_KEYS = new Set(["apiKey", "accessToken", "token", "clientToken", "authToken"]);

function getFile(tenantDir: string): string {
  return join(tenantDir, "whatsapp-connectors.json");
}

function defaultHumanizedFlow(): HumanizedFlowConfig {
  return {
    enabled: true,
    autoReplyWebhook: true,
    splitMessages: true,
    maxChunkChars: 240,
    typingDelayMs: 1800,
    chunkDelayMs: 1200,
    debounceSeconds: 6,
    humanizedPrompt: DEFAULT_HUMANIZED_PROMPT,
  };
}

function defaultState(): WhatsAppConnectorsState {
  return {
    activeProvider: null,
    providers: {
      cloud_api: { enabled: false, baseUrl: "https://graph.facebook.com/v20.0", verifyToken: "mudaos_verify_token" },
      evolution: { enabled: false, baseUrl: "https://evo.seudominio.com", instanceName: "mudaos" },
      zapi: { enabled: false, baseUrl: "https://api.z-api.io" },
      uazapi: { enabled: false, baseUrl: "https://free.uazapi.com" },
      waha: { enabled: false, baseUrl: "http://localhost:3000", sessionName: "default" },
      twilio: { enabled: false, baseUrl: "https://api.twilio.com/2010-04-01", fromNumber: "whatsapp:+14155238886" },
      webhook: { enabled: false, baseUrl: "" },
    },
    humanizedFlow: defaultHumanizedFlow(),
  };
}

export function isWhatsAppProviderId(value: string): value is WhatsAppProviderId {
  return WHATSAPP_PROVIDER_IDS.includes(value as WhatsAppProviderId);
}

export function loadWhatsAppConnectors(tenantDir: string): WhatsAppConnectorsState {
  const file = getFile(tenantDir);
  const base = defaultState();
  if (!existsSync(file)) {
    mkdirSync(tenantDir, { recursive: true });
    writeFileSync(file, JSON.stringify(base, null, 2), "utf-8");
    return base;
  }
  try {
    const raw = JSON.parse(readFileSync(file, "utf-8")) as Partial<WhatsAppConnectorsState>;
    const merged = { ...base.providers };
    for (const id of WHATSAPP_PROVIDER_IDS) {
      if (raw.providers?.[id]) {
        merged[id] = { ...base.providers[id], ...raw.providers[id] };
      }
    }
    return {
      activeProvider: raw.activeProvider && isWhatsAppProviderId(raw.activeProvider) ? raw.activeProvider : null,
      providers: merged,
      humanizedFlow: {
        ...defaultHumanizedFlow(),
        ...(raw.humanizedFlow && typeof raw.humanizedFlow === "object" ? raw.humanizedFlow : {}),
      },
    };
  } catch {
    return base;
  }
}

export function saveWhatsAppConnector(
  tenantDir: string,
  providerId: WhatsAppProviderId,
  patch: Record<string, unknown>,
  setAsActive?: boolean,
): WhatsAppConnectorsState {
  const state = loadWhatsAppConnectors(tenantDir);
  const prev = state.providers[providerId] ?? { enabled: false };
  const next: WhatsAppProviderConfig = { ...prev };

  const stringFields: Array<keyof WhatsAppProviderConfig> = [
    "baseUrl",
    "instanceName",
    "instanceId",
    "sessionName",
    "phoneNumberId",
    "wabaId",
    "verifyToken",
    "accountSid",
    "fromNumber",
    "apiKey",
    "accessToken",
    "token",
    "clientToken",
    "authToken",
  ];

  for (const key of stringFields) {
    if (typeof patch[key] === "string") {
      const val = String(patch[key]).trim();
      if (SECRET_KEYS.has(key)) {
        if (val && val !== "••••••") {
          (next as unknown as Record<string, unknown>)[key] = val;
        }
      } else {
        (next as unknown as Record<string, unknown>)[key] = val;
      }
    }
  }

  if (typeof patch.enabled === "boolean") {
    next.enabled = patch.enabled;
  } else {
    next.enabled = true;
  }
  next.updatedAt = new Date().toISOString();

  state.providers[providerId] = next;
  if (setAsActive || (!state.activeProvider && next.enabled)) {
    state.activeProvider = providerId;
  }
  if (state.activeProvider === providerId && !next.enabled) {
    state.activeProvider = WHATSAPP_PROVIDER_IDS.find((id) => state.providers[id]?.enabled) ?? null;
  }

  mkdirSync(tenantDir, { recursive: true });
  writeFileSync(getFile(tenantDir), JSON.stringify(state, null, 2), "utf-8");
  return state;
}

export function saveHumanizedFlowConfig(
  tenantDir: string,
  patch: Partial<HumanizedFlowConfig>,
): WhatsAppConnectorsState {
  const state = loadWhatsAppConnectors(tenantDir);
  const current = state.humanizedFlow ?? defaultHumanizedFlow();
  state.humanizedFlow = {
    enabled: typeof patch.enabled === "boolean" ? patch.enabled : current.enabled,
    autoReplyWebhook: typeof patch.autoReplyWebhook === "boolean" ? patch.autoReplyWebhook : current.autoReplyWebhook,
    splitMessages: typeof patch.splitMessages === "boolean" ? patch.splitMessages : current.splitMessages,
    maxChunkChars:
      typeof patch.maxChunkChars === "number" && patch.maxChunkChars >= 80
        ? Math.min(1000, Math.round(patch.maxChunkChars))
        : current.maxChunkChars,
    typingDelayMs:
      typeof patch.typingDelayMs === "number" && patch.typingDelayMs >= 0
        ? Math.min(8000, Math.round(patch.typingDelayMs))
        : current.typingDelayMs,
    chunkDelayMs:
      typeof patch.chunkDelayMs === "number" && patch.chunkDelayMs >= 0
        ? Math.min(6000, Math.round(patch.chunkDelayMs))
        : current.chunkDelayMs,
    debounceSeconds:
      typeof patch.debounceSeconds === "number" && patch.debounceSeconds >= 0
        ? Math.min(30, Math.round(patch.debounceSeconds))
        : current.debounceSeconds,
    humanizedPrompt:
      typeof patch.humanizedPrompt === "string" && patch.humanizedPrompt.trim()
        ? patch.humanizedPrompt.trim()
        : current.humanizedPrompt,
  };
  mkdirSync(tenantDir, { recursive: true });
  writeFileSync(getFile(tenantDir), JSON.stringify(state, null, 2), "utf-8");
  return state;
}

export function maskWhatsAppConnectors(state: WhatsAppConnectorsState): {
  activeProvider: WhatsAppProviderId | null;
  providers: Record<string, Record<string, unknown>>;
  humanizedFlow: HumanizedFlowConfig;
} {
  const maskedProviders: Record<string, Record<string, unknown>> = {};
  for (const id of WHATSAPP_PROVIDER_IDS) {
    const cfg = state.providers[id] ?? { enabled: false };
    const out: Record<string, unknown> = { ...cfg };
    let hasSecret = false;
    for (const sk of SECRET_KEYS) {
      const rawVal = (cfg as unknown as Record<string, unknown>)[sk];
      if (typeof rawVal === "string" && rawVal.length > 0) {
        out[sk] = "••••••";
        hasSecret = true;
      }
    }
    out.configured = Boolean(
      cfg.enabled &&
        (hasSecret || cfg.baseUrl || cfg.phoneNumberId || cfg.accountSid || cfg.instanceName),
    );
    maskedProviders[id] = out;
  }
  return {
    activeProvider: state.activeProvider,
    providers: maskedProviders,
    humanizedFlow: state.humanizedFlow ?? defaultHumanizedFlow(),
  };
}

export function splitIntoHumanChunks(text: string, maxChars = 240): string[] {
  const cleaned = text
    .replace(/\*\*(.*?)\*\*/g, "$1")
    .replace(/^#{1,6}\s+/gm, "")
    .trim();
  if (!cleaned) return [];
  if (cleaned.length <= maxChars) return [cleaned];

  const blocks = cleaned
    .split(/\n{2,}|\n/)
    .map((b) => b.trim())
    .filter(Boolean);

  const chunks: string[] = [];
  for (const block of blocks) {
    if (block.length <= maxChars) {
      chunks.push(block);
      continue;
    }
    const sentences = block.split(/(?<=[.!?])\s+/);
    let current = "";
    for (const sentence of sentences) {
      if (!current) {
        current = sentence;
      } else if (current.length + 1 + sentence.length <= maxChars) {
        current = `${current} ${sentence}`;
      } else {
        chunks.push(current);
        current = sentence;
      }
    }
    if (current) chunks.push(current);
  }
  return chunks.length > 0 ? chunks : [cleaned];
}

async function sendEvolutionTypingPresence(
  cfg: WhatsAppProviderConfig | undefined,
  digits: string,
  durationMs: number,
): Promise<void> {
  if (!cfg) return;
  const cleanBase = (cfg.baseUrl ?? "").replace(/\/+$/, "");
  const instance = (cfg.instanceName ?? "").trim();
  const apiKey = (cfg.apiKey ?? "").trim();
  if (!cleanBase || !instance || !apiKey) return;
  try {
    await fetch(`${cleanBase}/chat/sendPresence/${encodeURIComponent(instance)}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", apikey: apiKey },
      body: JSON.stringify({ number: digits, delay: durationMs, presence: "composing" }),
      signal: AbortSignal.timeout(3000),
    });
  } catch {
    // Best-effort typing indicator
  }
}

function waitMs(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function sendHumanizedWhatsAppReply(
  tenantDir: string,
  destination: string,
  text: string,
  providerOverride?: WhatsAppProviderId,
): Promise<{ sent: boolean; chunks: number; provider?: WhatsAppProviderId; error?: string }> {
  const state = loadWhatsAppConnectors(tenantDir);
  const flow = state.humanizedFlow ?? defaultHumanizedFlow();
  const providerId = providerOverride ?? state.activeProvider;
  if (!providerId) {
    return { sent: false, chunks: 0, error: "Nenhum conector WhatsApp ativo configurado." };
  }

  const chunks =
    flow.enabled && flow.splitMessages
      ? splitIntoHumanChunks(text, flow.maxChunkChars)
      : [text.trim()].filter(Boolean);

  if (chunks.length === 0) {
    return { sent: false, chunks: 0, provider: providerId, error: "Mensagem vazia." };
  }

  const digits = destination.replace(/\D/g, "");
  let lastResult: { sent: boolean; provider?: WhatsAppProviderId; error?: string } = {
    sent: false,
    provider: providerId,
  };

  for (let i = 0; i < chunks.length; i++) {
    const chunk = chunks[i]!;
    if (flow.enabled) {
      const delay = i === 0 ? Math.min(4000, flow.typingDelayMs) : Math.min(2500, flow.chunkDelayMs);
      if (delay > 0) {
        if (providerId === "evolution" && digits) {
          await sendEvolutionTypingPresence(state.providers.evolution, digits, delay);
        }
        await waitMs(delay);
      }
    }
    lastResult = await sendViaWhatsAppConnector(tenantDir, destination, chunk, providerId);
    if (!lastResult.sent) {
      return { sent: false, chunks: i, provider: providerId, error: lastResult.error };
    }
  }

  return { sent: true, chunks: chunks.length, provider: providerId };
}

export async function sendViaWhatsAppConnector(
  tenantDir: string,
  destination: string,
  text: string,
  providerOverride?: WhatsAppProviderId,
): Promise<{ sent: boolean; provider?: WhatsAppProviderId; error?: string }> {
  const state = loadWhatsAppConnectors(tenantDir);
  const providerId = providerOverride ?? state.activeProvider;
  if (!providerId) {
    return { sent: false, error: "Nenhum conector WhatsApp ativo configurado." };
  }
  const cfg = state.providers[providerId];
  if (!cfg) {
    return { sent: false, provider: providerId, error: `Provedor ${providerId} não encontrado.` };
  }

  const digits = destination.replace(/\D/g, "");
  if (!digits) {
    return { sent: false, provider: providerId, error: "Número de destino inválido." };
  }

  const cleanBase = (cfg.baseUrl ?? "").replace(/\/+$/, "");

  try {
    if (providerId === "cloud_api") {
      const phoneId = (cfg.phoneNumberId ?? "").trim();
      const token = (cfg.accessToken ?? "").trim();
      if (!phoneId || !token) return { sent: false, provider: providerId, error: "Configure Phone Number ID e Access Token." };
      const res = await fetch(`https://graph.facebook.com/v20.0/${encodeURIComponent(phoneId)}/messages`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ messaging_product: "whatsapp", to: digits, type: "text", text: { body: text } }),
        signal: AbortSignal.timeout(10000),
      });
      if (!res.ok) return { sent: false, provider: providerId, error: `Meta Cloud API HTTP ${res.status}` };
      return { sent: true, provider: providerId };
    }

    if (providerId === "evolution") {
      const instance = (cfg.instanceName ?? "").trim();
      const apiKey = (cfg.apiKey ?? "").trim();
      if (!cleanBase || !instance || !apiKey) {
        return { sent: false, provider: providerId, error: "Configure URL, Instância e API Key da Evolution API." };
      }
      const res = await fetch(`${cleanBase}/message/sendText/${encodeURIComponent(instance)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json", apikey: apiKey },
        body: JSON.stringify({ number: digits, text }),
        signal: AbortSignal.timeout(10000),
      });
      if (!res.ok) return { sent: false, provider: providerId, error: `Evolution API HTTP ${res.status}` };
      return { sent: true, provider: providerId };
    }

    if (providerId === "zapi") {
      const base = cleanBase || "https://api.z-api.io";
      const instanceId = (cfg.instanceId ?? "").trim();
      const token = (cfg.token ?? "").trim();
      if (!instanceId || !token) return { sent: false, provider: providerId, error: "Configure ID da Instância e Token da Z-API." };
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (cfg.clientToken?.trim()) headers["Client-Token"] = cfg.clientToken.trim();
      const res = await fetch(
        `${base}/instances/${encodeURIComponent(instanceId)}/token/${encodeURIComponent(token)}/send-text`,
        {
          method: "POST",
          headers,
          body: JSON.stringify({ phone: digits, message: text }),
          signal: AbortSignal.timeout(10000),
        },
      );
      if (!res.ok) return { sent: false, provider: providerId, error: `Z-API HTTP ${res.status}` };
      return { sent: true, provider: providerId };
    }

    if (providerId === "uazapi") {
      const token = (cfg.token ?? "").trim();
      if (!cleanBase || !token) return { sent: false, provider: providerId, error: "Configure URL e Token da UAZAPI." };
      const res = await fetch(`${cleanBase}/send/text`, {
        method: "POST",
        headers: { "Content-Type": "application/json", token },
        body: JSON.stringify({ number: digits, text }),
        signal: AbortSignal.timeout(10000),
      });
      if (!res.ok) return { sent: false, provider: providerId, error: `UAZAPI HTTP ${res.status}` };
      return { sent: true, provider: providerId };
    }

    if (providerId === "waha") {
      const session = (cfg.sessionName ?? "default").trim() || "default";
      if (!cleanBase) return { sent: false, provider: providerId, error: "Configure URL do servidor WAHA." };
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (cfg.apiKey?.trim()) headers["X-Api-Key"] = cfg.apiKey.trim();
      const res = await fetch(`${cleanBase}/api/sendText`, {
        method: "POST",
        headers,
        body: JSON.stringify({ session, chatId: `${digits}@c.us`, text }),
        signal: AbortSignal.timeout(10000),
      });
      if (!res.ok) return { sent: false, provider: providerId, error: `WAHA HTTP ${res.status}` };
      return { sent: true, provider: providerId };
    }

    if (providerId === "twilio") {
      const sid = (cfg.accountSid ?? "").trim();
      const auth = (cfg.authToken ?? "").trim();
      const from = (cfg.fromNumber ?? "").trim() || "whatsapp:+14155238886";
      if (!sid || !auth) return { sent: false, provider: providerId, error: "Configure Account SID e Auth Token da Twilio." };
      const basic = Buffer.from(`${sid}:${auth}`).toString("base64");
      const form = new URLSearchParams({
        From: from.startsWith("whatsapp:") ? from : `whatsapp:${from}`,
        To: `whatsapp:+${digits}`,
        Body: text,
      });
      const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(sid)}/Messages.json`, {
        method: "POST",
        headers: { Authorization: `Basic ${basic}`, "Content-Type": "application/x-www-form-urlencoded" },
        body: form.toString(),
        signal: AbortSignal.timeout(10000),
      });
      if (!res.ok) return { sent: false, provider: providerId, error: `Twilio HTTP ${res.status}` };
      return { sent: true, provider: providerId };
    }

    if (providerId === "webhook") {
      if (!cleanBase) return { sent: false, provider: providerId, error: "Configure a URL do Webhook." };
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (cfg.apiKey?.trim()) headers.Authorization = `Bearer ${cfg.apiKey.trim()}`;
      const res = await fetch(cleanBase, {
        method: "POST",
        headers,
        body: JSON.stringify({ to: digits, text, channel: "whatsapp" }),
        signal: AbortSignal.timeout(10000),
      });
      if (!res.ok) return { sent: false, provider: providerId, error: `Webhook HTTP ${res.status}` };
      return { sent: true, provider: providerId };
    }

    return { sent: false, provider: providerId, error: "Provedor não suportado." };
  } catch (err) {
    return {
      sent: false,
      provider: providerId,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

export function parseInboundWhatsAppWebhook(
  providerId: WhatsAppProviderId,
  body: Record<string, unknown>,
): { from: string; name: string; text: string } | null {
  if (providerId === "cloud_api") {
    const entry = Array.isArray(body.entry) ? (body.entry[0] as Record<string, unknown> | undefined) : undefined;
    const changes = entry && Array.isArray(entry.changes) ? (entry.changes[0] as Record<string, unknown> | undefined) : undefined;
    const value = (changes?.value && typeof changes.value === "object" ? changes.value : {}) as Record<string, unknown>;
    const messages = Array.isArray(value.messages) ? value.messages : [];
    const contacts = Array.isArray(value.contacts) ? value.contacts : [];
    const msg = messages[0] as Record<string, unknown> | undefined;
    const contact = contacts[0] as Record<string, unknown> | undefined;
    if (!msg) return null;
    const from = String(msg.from ?? "").trim();
    const textObj = (msg.text && typeof msg.text === "object" ? msg.text : {}) as Record<string, unknown>;
    const text = String(textObj.body ?? "").trim();
    const profile = (contact?.profile && typeof contact.profile === "object" ? contact.profile : {}) as Record<string, unknown>;
    const name = String(profile.name ?? from).trim();
    return from && text ? { from, name, text } : null;
  }

  if (providerId === "evolution") {
    const data = (body.data && typeof body.data === "object" ? body.data : body) as Record<string, unknown>;
    const key = (data.key && typeof data.key === "object" ? data.key : {}) as Record<string, unknown>;
    if (key.fromMe === true) return null;
    const remoteJid = String(key.remoteJid ?? "").replace(/@s\.whatsapp\.net$/i, "").replace(/@c\.us$/i, "").trim();
    const message = (data.message && typeof data.message === "object" ? data.message : {}) as Record<string, unknown>;
    const ext = (message.extendedTextMessage && typeof message.extendedTextMessage === "object"
      ? message.extendedTextMessage
      : {}) as Record<string, unknown>;
    const text = String(message.conversation ?? ext.text ?? "").trim();
    const name = String(data.pushName ?? remoteJid).trim();
    return remoteJid && text ? { from: remoteJid, name, text } : null;
  }

  if (providerId === "zapi") {
    if (body.fromMe === true) return null;
    const from = String(body.phone ?? "").trim();
    const textObj = (body.text && typeof body.text === "object" ? body.text : {}) as Record<string, unknown>;
    const text = String(textObj.message ?? (typeof body.text === "string" ? body.text : "")).trim();
    const name = String(body.senderName ?? body.chatName ?? from).trim();
    return from && text ? { from, name, text } : null;
  }

  if (providerId === "uazapi") {
    const msg = (body.message && typeof body.message === "object" ? body.message : body) as Record<string, unknown>;
    if (msg.fromMe === true) return null;
    const from = String(msg.sender ?? msg.chatid ?? "").replace(/@.*$/, "").trim();
    const text = String(msg.text ?? msg.content ?? "").trim();
    const name = String(msg.senderName ?? from).trim();
    return from && text ? { from, name, text } : null;
  }

  if (providerId === "waha") {
    const payload = (body.payload && typeof body.payload === "object" ? body.payload : body) as Record<string, unknown>;
    if (payload.fromMe === true) return null;
    const from = String(payload.from ?? "").replace(/@.*$/, "").trim();
    const text = String(payload.body ?? "").trim();
    const name = String(payload.notifyName ?? from).trim();
    return from && text ? { from, name, text } : null;
  }

  if (providerId === "twilio") {
    const from = String(body.From ?? body.from ?? "").replace(/^whatsapp:/i, "").trim();
    const text = String(body.Body ?? body.body ?? "").trim();
    const name = String(body.ProfileName ?? from).trim();
    return from && text ? { from, name, text } : null;
  }

  const from = String(body.from ?? body.phone ?? body.sender ?? "").trim();
  const text = String(body.text ?? body.message ?? body.body ?? "").trim();
  const name = String(body.name ?? body.senderName ?? from).trim();
  return from && text ? { from, name, text } : null;
}
