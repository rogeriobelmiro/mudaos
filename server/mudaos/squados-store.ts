import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export type OmniChannel = "whatsapp" | "instagram" | "webchat";
export type OmniDepartment = "triagem" | "vendas" | "suporte" | "cs" | "financeiro";
export type OmniStatus = "bot" | "human" | "resolved";

export interface OmniMessage {
  id: string;
  senderRole: "lead" | "bot" | "human";
  senderName: string;
  text: string;
  createdAt: string;
}

export interface OmniConversation {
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

export interface PromptSuggestion {
  id: string;
  conversationId: string;
  department: OmniDepartment;
  gapDetected: string;
  suggestedRule: string;
  status: "pending" | "applied" | "dismissed";
  createdAt: string;
}

export interface OutreachRecipient {
  name: string;
  contact: string;
  context?: string;
  personalizedMessage?: string;
  status: "pending" | "sent" | "failed";
  error?: string;
}

export interface OutreachCampaign {
  id: string;
  name: string;
  channel: "whatsapp" | "email";
  basePrompt: string;
  recipients: OutreachRecipient[];
  status: "draft" | "sent";
  createdAt: string;
  sentAt?: string;
}

export interface MeetingMinute {
  id: string;
  title: string;
  participants: string[];
  transcript: string;
  summary: string;
  actionItems: string[];
  createdAt: string;
}

export interface ConnectorCatalogItem {
  id: string;
  name: string;
  category: string;
  description: string;
  authType: "oauth" | "api_key";
}

export interface ConnectorConnectionState {
  connectorId: string;
  connected: boolean;
  accountLabel: string;
  endpointUrl?: string;
  vaultSecretKey?: string;
  updatedAt: string;
}

export type StudioTemplateType = "landing_page" | "web_app" | "spreadsheet_csv" | "proposal_doc";

export interface StudioArtifact {
  id: string;
  templateType: StudioTemplateType;
  title: string;
  prompt: string;
  outputContent: string;
  createdAt: string;
}

export interface UserPasskey {
  email: string;
  credentialId: string;
  deviceLabel: string;
  createdAt: string;
}

export interface AiAttendant {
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

export interface SquadHubState {
  conversations: OmniConversation[];
  attendants: AiAttendant[];
  promptSuggestions: PromptSuggestion[];
  campaigns: OutreachCampaign[];
  meetings: MeetingMinute[];
  connectors: Record<string, ConnectorConnectionState>;
  studioArtifacts: StudioArtifact[];
  passkeys: UserPasskey[];
}

export const SAAS_CONNECTORS_CATALOG: ConnectorCatalogItem[] = [
  {
    id: "gmail",
    name: "Gmail",
    category: "Comunicação",
    description: "Leitura, triagem automática e envio de e-mails com contexto.",
    authType: "oauth",
  },
  {
    id: "google-calendar",
    name: "Google Calendar",
    category: "Produtividade",
    description: "Agendamento de reuniões, lembretes e verificação de disponibilidade.",
    authType: "oauth",
  },
  {
    id: "google-drive",
    name: "Google Drive",
    category: "Conhecimento",
    description: "Sincronização bidirecional de documentos e pastas do Brain PMARIA.",
    authType: "oauth",
  },
  {
    id: "whatsapp-cloud",
    name: "WhatsApp Cloud / Evolution",
    category: "Atendimento",
    description: "Atendimento omnichannel e disparos de campanhas no WhatsApp.",
    authType: "api_key",
  },
  {
    id: "instagram-meta",
    name: "Instagram Direct",
    category: "Atendimento",
    description: "Recepção de DMs, comentários e roteamento para funil de vendas.",
    authType: "oauth",
  },
  {
    id: "meta-ads",
    name: "Meta Ads",
    category: "Marketing",
    description: "Monitoramento de ROI, CPA, campanhas ativas e alertas de orçamento.",
    authType: "oauth",
  },
  {
    id: "clickup",
    name: "ClickUp",
    category: "Gestão",
    description: "Criação automática de tarefas a partir de atas, chats e vigias.",
    authType: "api_key",
  },
  {
    id: "youtube",
    name: "YouTube",
    category: "Conteúdo",
    description: "Análise de métricas, comentários e extração de roteiros/transcrições.",
    authType: "oauth",
  },
  {
    id: "hubspot",
    name: "HubSpot CRM",
    category: "Vendas",
    description: "Sincronização de leads qualificados e atualização de estágios no funil.",
    authType: "api_key",
  },
  {
    id: "slack",
    name: "Slack",
    category: "Comunicação",
    description: "Alertas de atendimento humano, aprovações e notificações de time.",
    authType: "oauth",
  },
];

function getHubFile(mudaosDir: string): string {
  return join(mudaosDir, "squados-hub.json");
}

function isTenantSubdir(dir: string): boolean {
  return dir.includes("/tenants/") || dir.includes("\\tenants\\");
}

function defaultHubState(blank = false): SquadHubState {
  if (blank) {
    return {
      conversations: [],
      attendants: [],
      promptSuggestions: [],
      campaigns: [],
      meetings: [],
      connectors: {},
      studioArtifacts: [],
      passkeys: [],
    };
  }
  const now = new Date().toISOString();
  return {
    conversations: [
      {
        id: "omni_demo_1",
        customerName: "Mariana Costa",
        customerContact: "+55 11 99876-5432",
        channel: "whatsapp",
        department: "vendas",
        status: "bot",
        unreadCount: 1,
        createdAt: now,
        updatedAt: now,
        messages: [
          {
            id: "msg_demo_1",
            senderRole: "lead",
            senderName: "Mariana Costa",
            text: "Olá! Gostaria de saber o orçamento do plano anual para 10 usuários.",
            createdAt: now,
          },
          {
            id: "msg_demo_2",
            senderRole: "bot",
            senderName: "Recepcionista MudaOS",
            text: "Olá Mariana! Encaminhei sua solicitação para o time de Vendas. Enquanto nosso especialista prepara os detalhes para 10 usuários, posso tirar alguma dúvida inicial?",
            createdAt: now,
          },
        ],
      },
    ],
    attendants: [
      {
        id: "att_vendas_wa",
        name: "Atendente Vendas WhatsApp",
        department: "vendas",
        channel: "whatsapp",
        pmariaFolder: "03_Areas",
        systemPrompt:
          "Converse como um consultor humano no WhatsApp: frases curtas, tom amigável, sem markdown ou listas longas. Faça 1 pergunta por vez para entender a necessidade antes de enviar proposta.",
        active: true,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: "att_suporte_ig",
        name: "Atendente Suporte Instagram",
        department: "suporte",
        channel: "instagram",
        pmariaFolder: "04_Recursos",
        systemPrompt:
          "Atenda de forma acolhedora e objetiva em balões curtos, consultando os playbooks do PMARIA. Se for algo crítico ou o cliente pedir, passe imediatamente para um especialista humano.",
        active: true,
        createdAt: now,
        updatedAt: now,
      },
    ],
    promptSuggestions: [],
    campaigns: [],
    meetings: [],
    connectors: {},
    studioArtifacts: [],
    passkeys: [],
  };
}

export function loadSquadHubState(mudaosDir: string): SquadHubState {
  const file = getHubFile(mudaosDir);
  const blank = isTenantSubdir(mudaosDir);
  if (!existsSync(file)) {
    const initial = defaultHubState(blank);
    saveSquadHubState(mudaosDir, initial);
    return initial;
  }
  try {
    const raw = JSON.parse(readFileSync(file, "utf-8")) as Partial<SquadHubState>;
    return {
      conversations: Array.isArray(raw.conversations) ? raw.conversations : [],
      attendants: Array.isArray(raw.attendants) ? raw.attendants : defaultHubState(blank).attendants,
      promptSuggestions: Array.isArray(raw.promptSuggestions) ? raw.promptSuggestions : [],
      campaigns: Array.isArray(raw.campaigns) ? raw.campaigns : [],
      meetings: Array.isArray(raw.meetings) ? raw.meetings : [],
      connectors: raw.connectors && typeof raw.connectors === "object" ? raw.connectors : {},
      studioArtifacts: Array.isArray(raw.studioArtifacts) ? raw.studioArtifacts : [],
      passkeys: Array.isArray(raw.passkeys) ? raw.passkeys : [],
    };
  } catch {
    return defaultHubState();
  }
}

function saveSquadHubState(mudaosDir: string, state: SquadHubState): void {
  mkdirSync(mudaosDir, { recursive: true });
  writeFileSync(getHubFile(mudaosDir), JSON.stringify(state, null, 2), "utf-8");
}

export function routeDepartment(text: string): OmniDepartment {
  const clean = text.toLowerCase();
  if (/(vendas|preço|preco|orçamento|orcamento|plano|comprar|contratar|proposta)/.test(clean)) {
    return "vendas";
  }
  if (/(erro|bug|não funciona|nao funciona|ajuda|suporte|travou|problema|falha)/.test(clean)) {
    return "suporte";
  }
  if (/(boleto|pix|fatura|pagamento|nota fiscal|cobrança|cobranca|reembolso)/.test(clean)) {
    return "financeiro";
  }
  if (/(cancelar|renovar|sucesso|acompanhamento|onboarding|treinamento)/.test(clean)) {
    return "cs";
  }
  return "triagem";
}

function departmentLabel(dept: OmniDepartment): string {
  const labels: Record<OmniDepartment, string> = {
    triagem: "Triagem",
    vendas: "Vendas",
    suporte: "Suporte Técnico",
    cs: "Customer Success",
    financeiro: "Financeiro",
  };
  return labels[dept];
}

export function generateHumanizedReply(
  attendant: AiAttendant | undefined,
  customerName: string,
  message: string,
  department: OmniDepartment,
  pmariaHints?: string[],
): string {
  const firstName = customerName.trim().split(/\s+/)[0] || "por aqui";
  const hint = pmariaHints && pmariaHints.length > 0 ? pmariaHints[0]!.trim() : "";

  if (department === "vendas") {
    return hint
      ? `Oi ${firstName}! Tudo bem?\nJá dei uma olhada no que você precisa aqui (${hint}).\nMe conta só quantas pessoas vão usar no dia a dia para eu te passar o melhor caminho?`
      : `Oi ${firstName}! Tudo bem?\nQue bom falar com você! Vi sua mensagem sobre planos e valores.\nPara eu te ajudar certinho, me conta rapidinho qual é o tamanho da sua equipe hoje?`;
  }
  if (department === "suporte") {
    return hint
      ? `Oi ${firstName}! Sinto muito pelo transtorno.\nJá conferi nossa base de suporte sobre isso (${hint}).\nPode me confirmar se o problema continua acontecendo agora?`
      : `Oi ${firstName}! Tudo bem? Já recebi seu pedido de ajuda.\nPara eu agilizar por aqui, me diz em qual tela ou passo exatamente isso aconteceu?`;
  }
  if (department === "financeiro") {
    return `Oi ${firstName}, tudo certo?\nJá encaminhei seu pedido para conferir a parte financeira por aqui.\nVocê prefere receber a atualização por aqui mesmo no WhatsApp ou por e-mail?`;
  }
  if (department === "cs") {
    return `Oi ${firstName}! Tudo bem?\nQue ótimo ter você por aqui. Já estou acompanhando sua solicitação com nosso time.\nTem mais algum detalhe que você queira ajustar hoje?`;
  }
  const rolePrefix = attendant ? `Aqui é da equipe de ${departmentLabel(department)}.` : "Tudo bem?";
  const cleanMsg = message.trim();
  const shortEcho = cleanMsg.length > 60 ? "" : " Já entendi sua mensagem!";
  return `Oi ${firstName}! ${rolePrefix}${shortEcho}\nComo posso te ajudar melhor agora?`;
}

export function createOmniConversation(
  mudaosDir: string,
  input: {
    customerName: string;
    customerContact: string;
    channel: OmniChannel;
    initialMessage: string;
  },
): OmniConversation {
  const state = loadSquadHubState(mudaosDir);
  const now = new Date().toISOString();
  const department = routeDepartment(input.initialMessage);
  const activeAttendants = state.attendants.filter((a) => a.active);
  const matchedAttendant =
    activeAttendants.find((a) => a.channel === input.channel && a.department === department) ??
    activeAttendants.find((a) => a.department === department) ??
    activeAttendants.find((a) => a.channel === input.channel);
  const botSender = matchedAttendant ? matchedAttendant.name : "Atendimento MudaOS";
  const replyText = generateHumanizedReply(
    matchedAttendant,
    input.customerName,
    input.initialMessage,
    department,
  );
  const conv: OmniConversation = {
    id: `omni_${randomUUID().slice(0, 8)}`,
    customerName: input.customerName.trim(),
    customerContact: input.customerContact.trim(),
    channel: input.channel,
    department,
    status: "bot",
    unreadCount: 1,
    createdAt: now,
    updatedAt: now,
    messages: [
      {
        id: `omsg_${randomUUID().slice(0, 8)}`,
        senderRole: "lead",
        senderName: input.customerName.trim(),
        text: input.initialMessage.trim(),
        createdAt: now,
      },
      {
        id: `omsg_${randomUUID().slice(0, 8)}`,
        senderRole: "bot",
        senderName: botSender,
        text: replyText,
        createdAt: now,
      },
    ],
  };
  state.conversations.unshift(conv);
  saveSquadHubState(mudaosDir, state);
  return conv;
}

export function createAiAttendant(
  mudaosDir: string,
  input: {
    name: string;
    department: OmniDepartment;
    channel: OmniChannel;
    pmariaFolder: string;
    systemPrompt: string;
  },
): AiAttendant {
  const state = loadSquadHubState(mudaosDir);
  const now = new Date().toISOString();
  const item: AiAttendant = {
    id: `att_${randomUUID().slice(0, 8)}`,
    name: input.name.trim(),
    department: input.department,
    channel: input.channel,
    pmariaFolder: input.pmariaFolder.trim() || "03_Areas",
    systemPrompt: input.systemPrompt.trim(),
    active: true,
    createdAt: now,
    updatedAt: now,
  };
  state.attendants.unshift(item);
  saveSquadHubState(mudaosDir, state);
  return item;
}

export function updateAiAttendant(
  mudaosDir: string,
  id: string,
  patch: Partial<Pick<AiAttendant, "name" | "department" | "channel" | "pmariaFolder" | "systemPrompt" | "active">>,
): AiAttendant | null {
  const state = loadSquadHubState(mudaosDir);
  const item = state.attendants.find((a) => a.id === id);
  if (!item) return null;
  if (patch.name !== undefined) item.name = patch.name.trim();
  if (patch.department !== undefined) item.department = patch.department;
  if (patch.channel !== undefined) item.channel = patch.channel;
  if (patch.pmariaFolder !== undefined) item.pmariaFolder = patch.pmariaFolder.trim();
  if (patch.systemPrompt !== undefined) item.systemPrompt = patch.systemPrompt.trim();
  if (typeof patch.active === "boolean") item.active = patch.active;
  item.updatedAt = new Date().toISOString();
  saveSquadHubState(mudaosDir, state);
  return item;
}

export function deleteAiAttendant(mudaosDir: string, id: string): boolean {
  const state = loadSquadHubState(mudaosDir);
  const prevLen = state.attendants.length;
  state.attendants = state.attendants.filter((a) => a.id !== id);
  if (state.attendants.length === prevLen) return false;
  saveSquadHubState(mudaosDir, state);
  return true;
}

export function addOmniMessage(
  mudaosDir: string,
  id: string,
  input: { senderRole: "lead" | "bot" | "human"; senderName: string; text: string },
): OmniConversation | null {
  const state = loadSquadHubState(mudaosDir);
  const conv = state.conversations.find((c) => c.id === id);
  if (!conv) return null;
  const now = new Date().toISOString();
  conv.messages.push({
    id: `omsg_${randomUUID().slice(0, 8)}`,
    senderRole: input.senderRole,
    senderName: input.senderName.trim() || (input.senderRole === "bot" ? "Agente IA" : "Atendente"),
    text: input.text.trim(),
    createdAt: now,
  });
  if (input.senderRole === "lead") {
    conv.unreadCount += 1;
    if (conv.department === "triagem") {
      conv.department = routeDepartment(input.text);
    }
  } else if (input.senderRole === "human") {
    conv.unreadCount = 0;
    conv.status = "human";
    conv.assignedHuman = input.senderName.trim() || conv.assignedHuman;
  }
  conv.updatedAt = now;
  saveSquadHubState(mudaosDir, state);
  return conv;
}

export function updateOmniConversation(
  mudaosDir: string,
  id: string,
  patch: {
    status?: OmniStatus;
    department?: OmniDepartment;
    assignedHuman?: string;
    unreadCount?: number;
  },
): OmniConversation | null {
  const state = loadSquadHubState(mudaosDir);
  const conv = state.conversations.find((c) => c.id === id);
  if (!conv) return null;
  if (patch.status) conv.status = patch.status;
  if (patch.department) conv.department = patch.department;
  if (patch.assignedHuman !== undefined) conv.assignedHuman = patch.assignedHuman;
  if (typeof patch.unreadCount === "number") conv.unreadCount = patch.unreadCount;
  conv.updatedAt = new Date().toISOString();
  saveSquadHubState(mudaosDir, state);
  return conv;
}

export function evaluateConversationForLearning(
  mudaosDir: string,
  conversationId: string,
): PromptSuggestion | null {
  const state = loadSquadHubState(mudaosDir);
  const conv = state.conversations.find((c) => c.id === conversationId);
  if (!conv) return null;

  const leadText = conv.messages
    .filter((m) => m.senderRole === "lead")
    .map((m) => m.text)
    .join(" ");
  const botMsgs = conv.messages.filter((m) => m.senderRole === "bot");
  const hadHumanHandover = conv.status === "human" || conv.messages.some((m) => m.senderRole === "human");

  let gapDetected = "O atendimento automático usou resposta genérica sem detalhar próximos passos.";
  let suggestedRule = `Para o setor de ${departmentLabel(conv.department)}, incluir tabela de SLA, valores de referência e perguntas de qualificação antes de transferir.`;

  if (/(preço|preco|valor|orçamento|orcamento|plano)/i.test(leadText)) {
    gapDetected = "Cliente solicitou orçamento/valores e o bot não apresentou faixas de plano ou critérios de cálculo.";
    suggestedRule = "Adicionar ao prompt de Vendas as faixas de preço vigentes, condições do plano anual e pergunta sobre volume de usuários.";
  } else if (hadHumanHandover) {
    gapDetected = "A conversa precisou de intervenção humana (handover) após a triagem inicial.";
    suggestedRule = `Treinar o agente de ${departmentLabel(conv.department)} com o padrão de resposta dado pelo atendente humano neste atendimento.`;
  } else if (botMsgs.some((m) => m.text.length < 60)) {
    gapDetected = "Resposta do bot foi muito curta e pode deixar o cliente sem contexto claro.";
    suggestedRule = "Exigir que respostas iniciais contenham resumo do pedido, prazo estimado e confirmação do próximo passo.";
  }

  const suggestion: PromptSuggestion = {
    id: `lrn_${randomUUID().slice(0, 8)}`,
    conversationId,
    department: conv.department,
    gapDetected,
    suggestedRule,
    status: "pending",
    createdAt: new Date().toISOString(),
  };
  state.promptSuggestions.unshift(suggestion);
  saveSquadHubState(mudaosDir, state);
  return suggestion;
}

export function updatePromptSuggestion(
  mudaosDir: string,
  id: string,
  status: "applied" | "dismissed",
): PromptSuggestion | null {
  const state = loadSquadHubState(mudaosDir);
  const item = state.promptSuggestions.find((s) => s.id === id);
  if (!item) return null;
  item.status = status;
  saveSquadHubState(mudaosDir, state);
  return item;
}

export function buildPersonalizedMessage(basePrompt: string, recipient: OutreachRecipient): string {
  const firstName = recipient.name.trim().split(/\s+/)[0] || recipient.name.trim();
  const hasPlaceholder = /\{nome\}|\{contexto\}/i.test(basePrompt);
  if (hasPlaceholder) {
    return basePrompt
      .replace(/\{nome\}/gi, firstName)
      .replace(/\{contexto\}/gi, recipient.context?.trim() || "sua operação");
  }
  const ctxNote = recipient.context?.trim() ? ` Considerando ${recipient.context.trim()},` : "";
  return `Olá ${firstName}!${ctxNote} ${basePrompt.trim()}`;
}

export function createCampaign(
  mudaosDir: string,
  input: {
    name: string;
    channel: "whatsapp" | "email";
    basePrompt: string;
    recipients: Array<{ name: string; contact: string; context?: string }>;
  },
): OutreachCampaign {
  const state = loadSquadHubState(mudaosDir);
  const recipients: OutreachRecipient[] = input.recipients.map((r) => {
    const base: OutreachRecipient = {
      name: r.name.trim(),
      contact: r.contact.trim(),
      context: r.context?.trim(),
      status: "pending",
    };
    base.personalizedMessage = buildPersonalizedMessage(input.basePrompt, base);
    return base;
  });

  const campaign: OutreachCampaign = {
    id: `cmp_${randomUUID().slice(0, 8)}`,
    name: input.name.trim(),
    channel: input.channel,
    basePrompt: input.basePrompt.trim(),
    recipients,
    status: "draft",
    createdAt: new Date().toISOString(),
  };
  state.campaigns.unshift(campaign);
  saveSquadHubState(mudaosDir, state);
  return campaign;
}

export function markCampaignSent(
  mudaosDir: string,
  id: string,
  recipients: OutreachRecipient[],
): OutreachCampaign | null {
  const state = loadSquadHubState(mudaosDir);
  const campaign = state.campaigns.find((c) => c.id === id);
  if (!campaign) return null;
  campaign.recipients = recipients;
  campaign.status = "sent";
  campaign.sentAt = new Date().toISOString();
  saveSquadHubState(mudaosDir, state);
  return campaign;
}

export function createMeetingMinute(
  mudaosDir: string,
  input: { title: string; participants: string[]; transcript: string },
): MeetingMinute {
  const state = loadSquadHubState(mudaosDir);
  const lines = input.transcript
    .split(/\r?\n|(?<=[.!?])\s+/)
    .map((l) => l.trim())
    .filter((l) => l.length > 8);

  const actionVerbRegex = /\b(fazer|enviar|criar|revisar|entregar|agendar|definir|atualizar|aprovar|subir|cobrar|preparar)\b/i;
  const extractedActions = lines.filter((l) => actionVerbRegex.test(l)).slice(0, 6);
  const actionItems =
    extractedActions.length > 0
      ? extractedActions
      : lines.slice(0, 3).map((l) => `Acompanhar: ${l}`);

  const summaryPoints = lines.slice(0, 4);
  const summary =
    summaryPoints.length > 0
      ? summaryPoints.map((p) => `• ${p}`).join("\n")
      : "Reunião registrada sem tópicos longos na transcrição.";

  const minute: MeetingMinute = {
    id: `mtg_${randomUUID().slice(0, 8)}`,
    title: input.title.trim(),
    participants: input.participants.map((p) => p.trim()).filter(Boolean),
    transcript: input.transcript.trim(),
    summary,
    actionItems,
    createdAt: new Date().toISOString(),
  };
  state.meetings.unshift(minute);
  saveSquadHubState(mudaosDir, state);
  return minute;
}

export function setConnectorState(
  mudaosDir: string,
  connectorId: string,
  conn: ConnectorConnectionState | null,
): Record<string, ConnectorConnectionState> {
  const state = loadSquadHubState(mudaosDir);
  if (conn === null) {
    delete state.connectors[connectorId];
  } else {
    state.connectors[connectorId] = conn;
  }
  saveSquadHubState(mudaosDir, state);
  return state.connectors;
}

export function generateStudioArtifact(
  mudaosDir: string,
  input: { templateType: StudioTemplateType; title: string; prompt: string },
): StudioArtifact {
  const state = loadSquadHubState(mudaosDir);
  const title = input.title.trim();
  const prompt = input.prompt.trim();
  let outputContent = "";

  if (input.templateType === "landing_page") {
    outputContent = `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${title}</title>
  <style>
    body { font-family: system-ui, sans-serif; margin: 0; background: #0b0f19; color: #f1f5f9; }
    .hero { max-width: 960px; margin: 0 auto; padding: 80px 24px; text-align: center; }
    .badge { display: inline-block; padding: 6px 14px; border-radius: 999px; background: #1e293b; color: #38bdf8; font-size: 13px; }
    h1 { font-size: 44px; line-height: 1.15; margin: 18px 0; }
    p { font-size: 18px; color: #94a3b8; max-width: 680px; margin: 0 auto 32px; }
    .cta { display: inline-block; padding: 14px 28px; border-radius: 12px; background: #2563eb; color: #fff; text-decoration: none; font-weight: 600; }
    .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 20px; max-width: 960px; margin: 0 auto 80px; padding: 0 24px; }
    .card { background: #111827; border: 1px solid #1f2937; border-radius: 16px; padding: 24px; }
  </style>
</head>
<body>
  <section class="hero">
    <span class="badge">MudaOS Studio • Alta Conversão</span>
    <h1>${title}</h1>
    <p>${prompt}</p>
    <a class="cta" href="#contato">Começar Agora</a>
  </section>
  <section class="grid">
    <div class="card"><h3>Execução Autônoma</h3><p>Fluxos operacionais 24/7 integrados ao Brain PMARIA.</p></div>
    <div class="card"><h3>Atendimento Omnichannel</h3><p>Triagem inteligente e handover humano em tempo real.</p></div>
    <div class="card"><h3>ROI Mensurável</h3><p>Indicadores claros de conversão, SLA e economia de tempo.</p></div>
  </section>
</body>
</html>`;
  } else if (input.templateType === "web_app") {
    outputContent = `// Blueprint de Aplicação React + TypeScript gerado pelo MudaOS Studio
// Projeto: ${title}
// Escopo: ${prompt}

import { useState } from "react";

export interface AppRecord {
  id: string;
  title: string;
  status: "ativo" | "pendente" | "concluido";
}

export function ${title.replace(/[^a-zA-Z0-9]/g, "") || "GeneratedApp"}() {
  const [items, setItems] = useState<AppRecord[]>([
    { id: "1", title: "Fluxo inicial: ${prompt.slice(0, 60)}", status: "ativo" },
  ]);

  return (
    <main style={{ padding: 24, fontFamily: "system-ui" }}>
      <h1>${title}</h1>
      <p>${prompt}</p>
      <ul>
        {items.map((item) => (
          <li key={item.id}>
            {item.title} — <strong>{item.status}</strong>
          </li>
        ))}
      </ul>
    </main>
  );
}`;
  } else if (input.templateType === "spreadsheet_csv") {
    outputContent = [
      "Item,Categoria,Responsavel,Prioridade,Status,Meta_Prazo,Observacoes",
      `"${title}","Planejamento","Time MudaOS","Alta","Em Andamento","7 dias","${prompt.replace(/"/g, "'")}"`,
      '"Configurar Agentes","Operacoes","Agente IA","Alta","Pendente","2 dias","Conectar canais e Brain PMARIA"',
      '"Validar Conversao","Growth","Lider Growth","Media","Pendente","14 dias","Acompanhar metricas no painel"',
    ].join("\n");
  } else {
    outputContent = `# Proposta Comercial: ${title}

## 1. Objetivo
${prompt}

## 2. Escopo da Entrega
- Mapeamento de processos e estruturação da base de conhecimento no Brain PMARIA.
- Implantação de agentes autônomos e atendentes omnichannel com triagem inteligente.
- Painel executivo de acompanhamento, auditoria e governança.

## 3. Cronograma Sugerido
- **Semana 1:** Diagnóstico, conexão de canais e setup do workspace.
- **Semana 2:** Treinamento dos agentes e testes assistidos.
- **Semana 3:** Entrada em produção com monitoramento contínuo e Auto-Learning.

## 4. Próximos Passos
Aprovar este escopo para iniciarmos o kickoff imediato.`;
  }

  const artifact: StudioArtifact = {
    id: `std_${randomUUID().slice(0, 8)}`,
    templateType: input.templateType,
    title,
    prompt,
    outputContent,
    createdAt: new Date().toISOString(),
  };
  state.studioArtifacts.unshift(artifact);
  state.studioArtifacts = state.studioArtifacts.slice(0, 30);
  saveSquadHubState(mudaosDir, state);
  return artifact;
}

export function saveUserPasskey(
  mudaosDir: string,
  input: { email: string; credentialId: string; deviceLabel: string },
): UserPasskey[] {
  const state = loadSquadHubState(mudaosDir);
  const email = input.email.trim().toLowerCase();
  state.passkeys = state.passkeys.filter((p) => p.email !== email);
  state.passkeys.unshift({
    email,
    credentialId: input.credentialId,
    deviceLabel: input.deviceLabel.trim() || "Dispositivo Biométrico",
    createdAt: new Date().toISOString(),
  });
  saveSquadHubState(mudaosDir, state);
  return state.passkeys;
}

export function removeUserPasskey(mudaosDir: string, email: string): UserPasskey[] {
  const state = loadSquadHubState(mudaosDir);
  const clean = email.trim().toLowerCase();
  state.passkeys = state.passkeys.filter((p) => p.email !== clean);
  saveSquadHubState(mudaosDir, state);
  return state.passkeys;
}
