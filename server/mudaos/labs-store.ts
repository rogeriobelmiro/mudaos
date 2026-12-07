import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { randomUUID } from "node:crypto";

export interface WarRoomMessage {
  agent: string;
  stance: string;
  argument: string;
}

export interface WarRoomSession {
  id: string;
  topic: string;
  agents: string[];
  messages: WarRoomMessage[];
  conclusion: string;
  createdAt: string;
}

export interface DecisionScenario {
  label: "Conservador" | "Realista" | "Agressivo";
  roiPercent: number;
  cashImpactBrl: number;
  riskLevel: "Baixo" | "Médio" | "Alto";
  summary: string;
}

export interface DecisionSimulation {
  id: string;
  hypothesis: string;
  workspaceId: string;
  scenarios: DecisionScenario[];
  createdAt: string;
}

export interface FinOpsRule {
  workspaceId: string;
  monthlyCapBrl: number;
  spentBrl: number;
  alertAtPercent: number;
  autoFallbackModel: string;
}

export interface TwoKeyApproval {
  id: string;
  action: string;
  requestedBy: string;
  risk: "SENSITIVE" | "CRITICAL";
  status: "pending" | "approved" | "rejected";
  createdAt: string;
  resolvedAt?: string;
  resolvedBy?: string;
}

export interface ShadowEvaluation {
  id: string;
  agentName: string;
  prompt: string;
  shadowResponse: string;
  referenceResponse: string;
  adherenceScore: number;
  createdAt: string;
}

export interface LgpdConfig {
  autoMaskPii: boolean;
  retentionDaysByFolder: Record<string, number>;
}

export interface DirectCeoConfig {
  enabled: boolean;
  channel: "whatsapp" | "telegram";
  provider: "none" | "evolution" | "cloud_api";
  destination: string;
  dailyTime: string;
  evolutionUrl?: string;
  evolutionInstance?: string;
  evolutionApiKey?: string;
  cloudPhoneNumberId?: string;
  cloudAccessToken?: string;
  lastSentAt: string | null;
}

export interface LabsState {
  warRooms: WarRoomSession[];
  simulations: DecisionSimulation[];
  finops: Record<string, FinOpsRule>;
  approvals: TwoKeyApproval[];
  installedPacks: string[];
  strictGroundingByWorkspace: Record<string, boolean>;
  shadowEvaluations: ShadowEvaluation[];
  lgpd: LgpdConfig;
  directCeo: DirectCeoConfig;
}

const DEFAULT_LABS_STATE: LabsState = {
  warRooms: [],
  simulations: [],
  finops: {
    ws_default: {
      workspaceId: "ws_default",
      monthlyCapBrl: 1500,
      spentBrl: 420,
      alertAtPercent: 80,
      autoFallbackModel: "gemini-2.5-flash",
    },
  },
  approvals: [
    {
      id: "apr_demo_1",
      action: "Disparar cobrança em lote para 18 clientes inadimplentes",
      requestedBy: "Agente Financeiro",
      risk: "CRITICAL",
      status: "pending",
      createdAt: new Date().toISOString(),
    },
  ],
  installedPacks: [],
  strictGroundingByWorkspace: { ws_default: true },
  shadowEvaluations: [],
  lgpd: {
    autoMaskPii: true,
    retentionDaysByFolder: {
      "01_Projetos": 365,
      "02_Clientes": 180,
      "03_Financeiro": 1825,
      "04_Recursos_e_Rotinas": 365,
    },
  },
  directCeo: {
    enabled: false,
    channel: "whatsapp",
    provider: "none",
    destination: "",
    dailyTime: "08:30",
    lastSentAt: null,
  },
};

export const BUSINESS_PACKS = [
  {
    id: "pack_clinica",
    name: "Clínica Médica & Saúde",
    description: "Times de Triagem, Agendamento e Pós-Consulta + Playbooks de SLA e LGPD.",
    teams: ["Triagem & Recepção", "Pós-Consulta & Retorno"],
  },
  {
    id: "pack_agencia",
    name: "Agência B2B & Growth",
    description: "Times de Prospecção, Copy e Tráfego + Playbook de Proposta Express.",
    teams: ["Prospecção B2B", "Entrega & Mídia"],
  },
  {
    id: "pack_ecommerce",
    name: "E-commerce & SAC 24/7",
    description: "Times de Atendimento, Trocas e Retenção + Checklist de Carrinho Abandonado.",
    teams: ["SAC & Trocas", "Retenção & VIP"],
  },
  {
    id: "pack_contabil",
    name: "Escritório Contábil & Fiscal",
    description: "Times de Fiscal, DP e Onboarding + Rotina de Fechamento Mensal.",
    teams: ["Fiscal & Tributário", "Departamento Pessoal"],
  },
  {
    id: "pack_advocacia",
    name: "Escritório de Advocacia & Jurídico",
    description: "Times de Triagem de Casos, Prazos e Contratos + Playbook de Revisão Contratual.",
    teams: ["Triagem Jurídica", "Contratos & Prazos"],
  },
  {
    id: "pack_imobiliaria",
    name: "Imobiliária & Corretagem",
    description: "Times de Captação, Qualificação de Leads e Visitas + Rotina de Follow-up 24h.",
    teams: ["Atendimento & Visitas", "Locação & Contratos"],
  },
  {
    id: "pack_saas",
    name: "SaaS & Software House",
    description: "Times de Suporte N1/N2, Onboarding e Churn Prevention + Playbook de SLA.",
    teams: ["Suporte N1/N2", "Customer Success"],
  },
  {
    id: "pack_edtech",
    name: "Escola, Cursos & Infoprodutos",
    description: "Times de Matrículas, Tutoria e Suporte ao Aluno + Rotina de Engajamento.",
    teams: ["Matrículas & Comercial", "Suporte ao Aluno"],
  },
  {
    id: "pack_food",
    name: "Restaurante, Delivery & Food Service",
    description: "Times de Pedidos, Pós-Venda e Reservas + Checklist de Qualidade e Avaliação.",
    teams: ["Pedidos & Delivery", "Reservas & Eventos"],
  },
  {
    id: "pack_estetica",
    name: "Academia, Estética & Bem-Estar",
    description: "Times de Agendamento, Planos e Retenção + Rotina de Reativação de Alunos.",
    teams: ["Agendamento & Planos", "Retenção & Reativação"],
  },
  {
    id: "pack_bpo",
    name: "Consultoria & BPO Financeiro",
    description: "Times de Contas a Pagar/Receber, Conciliação e DRE + Boletim Executivo.",
    teams: ["Conciliação & Caixa", "Controladoria & DRE"],
  },
  {
    id: "pack_logistica",
    name: "Logística, Transportadora & Frota",
    description: "Times de Rastreio, Ocorrências e Agendamento de Coletas + Alerta de Atrasos.",
    teams: ["Rastreio & Ocorrências", "Coletas & Frota"],
  },
];

function labsFilePath(mudaosDir: string): string {
  return join(mudaosDir, "labs-features.json");
}

export function loadLabsState(mudaosDir: string): LabsState {
  const file = labsFilePath(mudaosDir);
  if (existsSync(file)) {
    try {
      return JSON.parse(readFileSync(file, "utf8")) as LabsState;
    } catch {
      // fallback
    }
  }
  saveLabsState(mudaosDir, DEFAULT_LABS_STATE);
  return structuredClone(DEFAULT_LABS_STATE);
}

export function saveLabsState(mudaosDir: string, state: LabsState): void {
  const file = labsFilePath(mudaosDir);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify(state, null, 2), "utf8");
}

export function maskPiiText(input: string): string {
  return input
    .replace(/\b\d{3}\.\d{3}\.\d{3}-\d{2}\b/g, "***.***.***-**")
    .replace(/\b\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}\b/g, "**.***.***/****-**")
    .replace(/\b\d{4}[\s-]?\d{4}[\s-]?\d{4}[\s-]?\d{4}\b/g, "****-****-****-****")
    .replace(/\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g, "***@***.***");
}

export function runWarRoomSession(mudaosDir: string, topic: string, agents: string[]): WarRoomSession {
  const state = loadLabsState(mudaosDir);
  const selected = agents.length > 0 ? agents : ["Financeiro", "Growth", "Operações"];
  const messages: WarRoomMessage[] = selected.map((agent, idx) => ({
    agent,
    stance: idx === 0 ? "Viabilidade & Caixa" : idx === 1 ? "Crescimento & Receita" : "Execução & SLA",
    argument: `[${agent}] Sobre "${topic}": recomendo iniciar com piloto controlado de 14 dias, meta clara de conversão e revisão semanal no Brain PMARIA.`,
  }));
  const session: WarRoomSession = {
    id: `wr_${randomUUID().slice(0, 8)}`,
    topic,
    agents: selected,
    messages,
    conclusion: `Consenso da Sala de Guerra (${selected.join(", ")}): aprovar piloto de "${topic}" com teto de risco definido e acompanhamento diário.`,
    createdAt: new Date().toISOString(),
  };
  state.warRooms.unshift(session);
  state.warRooms = state.warRooms.slice(0, 20);
  saveLabsState(mudaosDir, state);
  return session;
}

export function runDecisionSimulation(mudaosDir: string, hypothesis: string, workspaceId: string): DecisionSimulation {
  const state = loadLabsState(mudaosDir);
  const sim: DecisionSimulation = {
    id: `sim_${randomUUID().slice(0, 8)}`,
    hypothesis,
    workspaceId,
    scenarios: [
      {
        label: "Conservador",
        roiPercent: 12,
        cashImpactBrl: 4500,
        riskLevel: "Baixo",
        summary: `Adoção gradual de "${hypothesis}" mantendo custos fixos estáveis.`,
      },
      {
        label: "Realista",
        roiPercent: 28,
        cashImpactBrl: 14200,
        riskLevel: "Médio",
        summary: `Execução padrão com times vinculados ao workspace ${workspaceId}.`,
      },
      {
        label: "Agressivo",
        roiPercent: 54,
        cashImpactBrl: 31800,
        riskLevel: "Alto",
        summary: `Escala acelerada com automação total e vigias 24/7 ativos.`,
      },
    ],
    createdAt: new Date().toISOString(),
  };
  state.simulations.unshift(sim);
  state.simulations = state.simulations.slice(0, 20);
  saveLabsState(mudaosDir, state);
  return sim;
}

export function evaluateShadowResponse(
  mudaosDir: string,
  agentName: string,
  prompt: string,
  shadowResponse: string,
  referenceResponse: string,
): ShadowEvaluation {
  const state = loadLabsState(mudaosDir);
  const aWords = new Set(shadowResponse.toLowerCase().split(/\s+/).filter(Boolean));
  const bWords = new Set(referenceResponse.toLowerCase().split(/\s+/).filter(Boolean));
  let overlap = 0;
  for (const w of aWords) {
    if (bWords.has(w)) overlap++;
  }
  const union = new Set([...aWords, ...bWords]).size || 1;
  const adherenceScore = Math.min(100, Math.max(15, Math.round((overlap / union) * 100) + 25));
  const item: ShadowEvaluation = {
    id: `shd_${randomUUID().slice(0, 8)}`,
    agentName,
    prompt,
    shadowResponse,
    referenceResponse,
    adherenceScore,
    createdAt: new Date().toISOString(),
  };
  state.shadowEvaluations.unshift(item);
  state.shadowEvaluations = state.shadowEvaluations.slice(0, 20);
  saveLabsState(mudaosDir, state);
  return item;
}

export async function sendWhatsAppMessage(
  config: DirectCeoConfig,
  text: string,
): Promise<{ sent: boolean; error?: string }> {
  const number = config.destination.replace(/\D/g, "");
  if (!number) return { sent: false, error: "Número de destino não informado." };

  if (config.provider === "evolution") {
    const base = (config.evolutionUrl ?? "").replace(/\/+$/, "");
    const instance = (config.evolutionInstance ?? "").trim();
    const apiKey = (config.evolutionApiKey ?? "").trim();
    if (!base || !instance || !apiKey) {
      return { sent: false, error: "Preencha URL, Instância e API Key da Evolution API." };
    }
    try {
      const res = await fetch(`${base}/message/sendText/${encodeURIComponent(instance)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json", apikey: apiKey },
        body: JSON.stringify({ number, text }),
      });
      if (!res.ok) return { sent: false, error: `Evolution API HTTP ${res.status}` };
      return { sent: true };
    } catch (err) {
      return { sent: false, error: err instanceof Error ? err.message : String(err) };
    }
  }

  if (config.provider === "cloud_api") {
    const phoneId = (config.cloudPhoneNumberId ?? "").trim();
    const token = (config.cloudAccessToken ?? "").trim();
    if (!phoneId || !token) {
      return { sent: false, error: "Preencha Phone Number ID e Access Token da WhatsApp Cloud API." };
    }
    try {
      const res = await fetch(`https://graph.facebook.com/v20.0/${encodeURIComponent(phoneId)}/messages`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          messaging_product: "whatsapp",
          to: number,
          type: "text",
          text: { body: text },
        }),
      });
      if (!res.ok) return { sent: false, error: `WhatsApp Cloud API HTTP ${res.status}` };
      return { sent: true };
    } catch (err) {
      return { sent: false, error: err instanceof Error ? err.message : String(err) };
    }
  }

  return {
    sent: false,
    error: "Nenhum gateway WhatsApp (Evolution API / Cloud API) selecionado; resumo gerado em modo preview.",
  };
}
