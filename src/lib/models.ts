export type ModelTier = "FREE" | "PAID" | "AUTO";

export type ProviderKey =
  | "auto"
  | "openrouter"
  | "groq"
  | "google"
  | "ollama"
  | "openai"
  | "anthropic"
  | "xai";

export interface ModelSpec {
  id: string;
  label: string;
  provider: ProviderKey;
  providerLabel: string;
  remoteModel: string;
  tier: ModelTier;
  creditsPerRun: number;
  contextWindow: string;
  speed: "Ultra Rápido" | "Rápido" | "Balanceado" | "Profundo";
  bestFor: string;
}

export const MODEL_CATALOG: ModelSpec[] = [
  {
    id: "auto",
    label: "Auto (Roteador MudaOS)",
    provider: "auto",
    providerLabel: "Muda AI Gateway",
    remoteModel: "auto",
    tier: "AUTO",
    creditsPerRun: 0,
    contextWindow: "Dinâmico",
    speed: "Balanceado",
    bestFor:
      "Escolhe automaticamente entre LLM gratuita (tarefas rápidas) ou paga (estratégia/código)",
  },
  // LLMs Gratuitas / Locais (0 créditos)
  {
    id: "openrouter/llama-3.3-70b-free",
    label: "Llama 3.3 70B (Grátis)",
    provider: "openrouter",
    providerLabel: "OpenRouter Free",
    remoteModel: "meta-llama/llama-3.3-70b-instruct:free",
    tier: "FREE",
    creditsPerRun: 0,
    contextWindow: "128K",
    speed: "Rápido",
    bestFor: "Vigias 24/7, triagem operacional e atendimento sem custo de créditos",
  },
  {
    id: "openrouter/deepseek-r1-free",
    label: "DeepSeek R1 (Grátis)",
    provider: "openrouter",
    providerLabel: "OpenRouter Free",
    remoteModel: "deepseek/deepseek-r1:free",
    tier: "FREE",
    creditsPerRun: 0,
    contextWindow: "64K",
    speed: "Balanceado",
    bestFor: "Raciocínio lógico, auditoria de dados e planejamento gratuito",
  },
  {
    id: "openrouter/qwen-2.5-72b-free",
    label: "Qwen 2.5 72B (Grátis)",
    provider: "openrouter",
    providerLabel: "OpenRouter Free",
    remoteModel: "qwen/qwen-2.5-72b-instruct:free",
    tier: "FREE",
    creditsPerRun: 0,
    contextWindow: "128K",
    speed: "Rápido",
    bestFor: "Extração estruturada, JSON e automações multi-etapas",
  },
  {
    id: "groq/llama-3.3-70b-versatile",
    label: "Groq Llama 3.3 70B (Free Tier)",
    provider: "groq",
    providerLabel: "Groq Free",
    remoteModel: "llama-3.3-70b-versatile",
    tier: "FREE",
    creditsPerRun: 0,
    contextWindow: "128K",
    speed: "Ultra Rápido",
    bestFor: "Baixíssima latência para bots de WhatsApp, Slack e SDR",
  },
  {
    id: "google/gemini-2.5-flash",
    label: "Gemini 2.5 Flash (Free Tier)",
    provider: "google",
    providerLabel: "Google AI Free",
    remoteModel: "gemini-2.5-flash",
    tier: "FREE",
    creditsPerRun: 0,
    contextWindow: "1M",
    speed: "Ultra Rápido",
    bestFor: "Leitura de documentos longos do Google Drive / Brain PMARIA",
  },
  {
    id: "ollama/llama3.2",
    label: "Ollama Local (Llama 3.2 — Privado)",
    provider: "ollama",
    providerLabel: "Ollama Local",
    remoteModel: "llama3.2",
    tier: "FREE",
    creditsPerRun: 0,
    contextWindow: "128K",
    speed: "Rápido",
    bestFor: "Máxima privacidade local (dados nunca saem da infraestrutura)",
  },

  // LLMs Pagas / Frontier (Créditos)
  {
    id: "openai/gpt-4o-mini",
    label: "GPT-4o mini",
    provider: "openai",
    providerLabel: "OpenAI",
    remoteModel: "gpt-4o-mini",
    tier: "PAID",
    creditsPerRun: 2,
    contextWindow: "128K",
    speed: "Ultra Rápido",
    bestFor: "Alto volume confiável com baixo custo em créditos",
  },
  {
    id: "openai/gpt-4o",
    label: "GPT-4o",
    provider: "openai",
    providerLabel: "OpenAI",
    remoteModel: "gpt-4o",
    tier: "PAID",
    creditsPerRun: 8,
    contextWindow: "128K",
    speed: "Balanceado",
    bestFor: "Síntese executiva, estratégia comercial e análise multimodal",
  },
  {
    id: "anthropic/claude-3-5-haiku",
    label: "Claude 3.5 Haiku",
    provider: "anthropic",
    providerLabel: "Anthropic",
    remoteModel: "claude-3-5-haiku-latest",
    tier: "PAID",
    creditsPerRun: 3,
    contextWindow: "200K",
    speed: "Ultra Rápido",
    bestFor: "Copywriting ágil, suporte e revisão com excelente português",
  },
  {
    id: "anthropic/claude-3-7-sonnet",
    label: "Claude 3.7 Sonnet",
    provider: "anthropic",
    providerLabel: "Anthropic",
    remoteModel: "claude-3-7-sonnet-latest",
    tier: "PAID",
    creditsPerRun: 10,
    contextWindow: "200K",
    speed: "Profundo",
    bestFor: "Análises complexas, contratos, código e decisões de diretoria",
  },
  {
    id: "xai/grok-3-mini",
    label: "Grok 3 Mini",
    provider: "xai",
    providerLabel: "xAI (Grok)",
    remoteModel: "grok-3-mini",
    tier: "PAID",
    creditsPerRun: 4,
    contextWindow: "131K",
    speed: "Rápido",
    bestFor: "Raciocínio direto estilo Grok Bot e triagem analítica",
  },
  {
    id: "xai/grok-3",
    label: "Grok 3",
    provider: "xai",
    providerLabel: "xAI (Grok)",
    remoteModel: "grok-3",
    tier: "PAID",
    creditsPerRun: 10,
    contextWindow: "131K",
    speed: "Profundo",
    bestFor: "Pesquisa estratégica, inteligência de mercado e agentes avançados",
  },
  {
    id: "google/gemini-2.5-pro",
    label: "Gemini 2.5 Pro",
    provider: "google",
    providerLabel: "Google AI",
    remoteModel: "gemini-2.5-pro",
    tier: "PAID",
    creditsPerRun: 9,
    contextWindow: "2M",
    speed: "Profundo",
    bestFor: "Cruzamento massivo de documentos financeiros e relatórios anuais",
  },
];

export function getModelSpec(modelId: string | null | undefined): ModelSpec {
  return (
    MODEL_CATALOG.find((m) => m.id === modelId) ??
    MODEL_CATALOG.find((m) => m.id === "openrouter/llama-3.3-70b-free")!
  );
}

export function routeAutoModel(prompt: string): ModelSpec {
  const level = classifyTaskComplexity(prompt);
  if (level === "COMPLEX") {
    return getModelSpec("anthropic/claude-3-7-sonnet");
  }
  if (level === "SIMPLE") {
    return getModelSpec("groq/llama-3.3-70b-versatile");
  }
  return getModelSpec("google/gemini-2.5-flash");
}

export type TaskComplexity = "SIMPLE" | "STANDARD" | "COMPLEX";

export function classifyTaskComplexity(prompt: string): TaskComplexity {
  const trimmed = prompt.trim();
  const lower = trimmed.toLowerCase();

  // Simple greetings, short queries, status checks, quick translations
  if (
    trimmed.length <= 65 &&
    !/(contrato|jur[ií]dic|arquitet|c[oó]digo|estrateg|balan[cç]o|or[cç]amento|auditoria|plano|monte um time|criar agentes|consulte todos)/.test(
      lower
    )
  ) {
    return "SIMPLE";
  }

  // High-complexity reasoning, strategy, code, legal/financial analysis, multi-agent orchestration
  if (
    trimmed.length >= 260 ||
    /(contrato|jur[ií]dic|balan[cç]o|estrat[eé]gi|arquitet|c[oó]digo|code|sql|auditoria|plano anual|or[cç]amento|forecast|an[aá]lise profunda|diagn[oó]stico completo|monte um time|consulte todos|proposta enterprise)/.test(
      lower
    )
  ) {
    return "COMPLEX";
  }

  return "STANDARD";
}

export function getModelPowerScore(spec: ModelSpec): number {
  switch (spec.id) {
    case "anthropic/claude-3-7-sonnet":
    case "xai/grok-3":
    case "openai/gpt-4o":
    case "google/gemini-2.5-pro":
      return 100;
    case "openrouter/deepseek-r1-free":
      return 82;
    case "xai/grok-3-mini":
    case "anthropic/claude-3-5-haiku":
      return 75;
    case "openai/gpt-4o-mini":
      return 70;
    case "google/gemini-2.5-flash":
    case "openrouter/qwen-2.5-72b-free":
      return 65;
    case "openrouter/llama-3.3-70b-free":
    case "groq/llama-3.3-70b-versatile":
      return 55;
    case "ollama/llama3.2":
      return 50;
    default:
      return spec.tier === "PAID" ? 80 : 50;
  }
}

export function parseSecondaryModelIds(
  secondaryJson: string | null | undefined,
  fallbackModelId?: string | null
): string[] {
  const list: string[] = [];
  if (secondaryJson) {
    try {
      const parsed = JSON.parse(secondaryJson);
      if (Array.isArray(parsed)) {
        for (const item of parsed) {
          if (typeof item === "string" && item.trim() && !list.includes(item.trim())) {
            list.push(item.trim());
          }
        }
      }
    } catch {
      // ignore invalid json
    }
  }
  if (fallbackModelId && fallbackModelId.trim() && !list.includes(fallbackModelId.trim())) {
    list.unshift(fallbackModelId.trim());
  }
  return list;
}
