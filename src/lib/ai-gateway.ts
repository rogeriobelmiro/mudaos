import { generateText, tool, type LanguageModel, type ToolSet } from "ai";
import { createOpenAI } from "@ai-sdk/openai";
import { createAnthropic } from "@ai-sdk/anthropic";
import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import { z } from "zod";
import { prisma } from "./prisma";
import { decryptSecret } from "./crypto";
import { slugify } from "./auth";
import { logAudit } from "./audit";
import {
  MODEL_CATALOG,
  classifyTaskComplexity,
  getModelPowerScore,
  getModelSpec,
  parseSecondaryModelIds,
  routeAutoModel,
  type ModelSpec,
  type ProviderKey,
  type TaskComplexity,
} from "./models";
import {
  indexBrainEntry,
  retrieveBrainContext,
  type RetrievedSource,
} from "./brain";
import { executeExternalAppAction } from "./tool-executor";

async function resolveProviderCredential(
  organizationId: string,
  provider: ProviderKey
): Promise<string | null> {
  const secret = await prisma.vaultSecret.findFirst({
    where: {
      organizationId,
      category: "LLM_PROVIDER",
      providerKey: provider,
    },
    orderBy: { updatedAt: "desc" },
  });

  if (secret) {
    try {
      const plain = decryptSecret(
        secret.encryptedValue,
        secret.iv,
        secret.authTag
      );
      await prisma.vaultSecret.update({
        where: { id: secret.id },
        data: { lastUsedAt: new Date() },
      });
      if (plain.trim()) return plain.trim();
    } catch {
      // fall through
    }
  }

  switch (provider) {
    case "openai":
      return process.env.OPENAI_API_KEY?.trim() || null;
    case "anthropic":
      return process.env.ANTHROPIC_API_KEY?.trim() || null;
    case "google":
      return process.env.GOOGLE_GENERATIVE_AI_API_KEY?.trim() || null;
    case "xai":
      return process.env.XAI_API_KEY?.trim() || null;
    case "openrouter":
      return process.env.OPENROUTER_API_KEY?.trim() || null;
    case "groq":
      return process.env.GROQ_API_KEY?.trim() || null;
    case "ollama":
      return process.env.OLLAMA_BASE_URL?.trim() || "http://localhost:11434/v1";
    default:
      return null;
  }
}

async function detectRunningOllamaModel(baseURL: string): Promise<string | null> {
  try {
    const tagsUrl = baseURL.replace(/\/v1\/?$/, "") + "/api/tags";
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 1200);
    const res = await fetch(tagsUrl, { signal: ctrl.signal });
    clearTimeout(timer);
    if (!res.ok) return null;
    const json = (await res.json()) as { models?: Array<{ name: string }> };
    return json.models?.[0]?.name ?? null;
  } catch {
    return null;
  }
}

async function buildLanguageModel(
  organizationId: string,
  spec: ModelSpec
): Promise<{ model: LanguageModel; effectiveModelId: string } | null> {
  const credential = await resolveProviderCredential(
    organizationId,
    spec.provider
  );

  if (spec.provider === "ollama") {
    const baseURL = credential || "http://localhost:11434/v1";
    const detectedModel = await detectRunningOllamaModel(baseURL);
    if (!detectedModel) return null;
    const ollama = createOpenAICompatible({
      name: "ollama",
      baseURL,
    });
    return {
      model: ollama(detectedModel),
      effectiveModelId: `ollama/${detectedModel}`,
    };
  }

  if (!credential) return null;

  switch (spec.provider) {
    case "openai": {
      const openai = createOpenAI({ apiKey: credential });
      return { model: openai(spec.remoteModel), effectiveModelId: spec.id };
    }
    case "anthropic": {
      const anthropic = createAnthropic({ apiKey: credential });
      return { model: anthropic(spec.remoteModel), effectiveModelId: spec.id };
    }
    case "google": {
      const google = createGoogleGenerativeAI({ apiKey: credential });
      return { model: google(spec.remoteModel), effectiveModelId: spec.id };
    }
    case "xai": {
      const xai = createOpenAICompatible({
        name: "xai",
        apiKey: credential,
        baseURL: "https://api.x.ai/v1",
      });
      return { model: xai(spec.remoteModel), effectiveModelId: spec.id };
    }
    case "openrouter": {
      const openrouter = createOpenAICompatible({
        name: "openrouter",
        apiKey: credential,
        baseURL: "https://openrouter.ai/api/v1",
      });
      return { model: openrouter(spec.remoteModel), effectiveModelId: spec.id };
    }
    case "groq": {
      const groq = createOpenAICompatible({
        name: "groq",
        apiKey: credential,
        baseURL: "https://api.groq.com/openai/v1",
      });
      return { model: groq(spec.remoteModel), effectiveModelId: spec.id };
    }
    default:
      return null;
  }
}

export interface OrchestrationEvent {
  type:
    | "DELEGATED"
    | "CREATED_AGENT"
    | "CREATED_WORKFLOW"
    | "APPROVAL_REQUESTED"
    | "EXTERNAL_ACTION"
    | "MEMORY_UPDATED";
  label: string;
  detail: string;
}

function buildUnconfiguredNotice(params: {
  prompt: string;
  spec: ModelSpec;
  agentName?: string;
  agentHandle?: string;
  isOrchestrator?: boolean;
  sources: RetrievedSource[];
  lastError?: string | null;
}): string {
  const {
    prompt,
    spec,
    agentName,
    agentHandle,
    isOrchestrator,
    sources,
    lastError,
  } = params;
  const trimmed = prompt.trim();
  const isGreeting =
    /^(oi|ol[aá]|e a[ií]|bom dia|boa tarde|boa noite|hello|hi|hey|tudo bem|opa)[\s!?.]*$/i.test(
      trimmed
    );

  const identity = agentName
    ? `**${agentName}** (\`@${agentHandle}\`)`
    : "**Orquestrador MudaOS**";

  if (lastError) {
    return `${identity} tentou chamar o provedor **${spec.providerLabel}** (\`${spec.label}\`), mas a API retornou um erro:\n\n> \`${lastError}\`\n\nVerifique a chave cadastrada no **Cofre (AES-256)** ou atribua outro modelo/fallback ao agente.`;
  }

  const lines: string[] = [];
  if (isGreeting) {
    lines.push(
      isOrchestrator
        ? `Olá! Sou o ${identity}. Posso montar seu time de agentes (atribuindo LLMs gratuitas ou pagas a cada um), conversar com todos os agentes da empresa e coordenar missões completas.`
        : `Olá! Sou ${identity}, pronto para receber sua instrução ou missão.`
    );
  } else if (sources.length > 0) {
    lines.push(
      `Encontrei **${sources.length} documento(s)** no seu Brain PMARIA relacionados ao pedido *"${trimmed.slice(0, 120)}"*:\n`
    );
    for (const s of sources.slice(0, 3)) {
      lines.push(
        `- **${s.title}** (\`${s.folderPath}\`): ${s.excerpt.replace(/\n/g, " ").slice(0, 260)}${s.excerpt.length > 260 ? "..." : ""}`
      );
    }
  } else {
    lines.push(
      `Recebi sua instrução: *"${trimmed.slice(0, 160)}${trimmed.length > 160 ? "..." : ""}"*.`
    );
  }

  lines.push(
    `\n**Conecte uma LLM real para respostas e orquestração autônoma completa:** nenhuma chave de API (ou Ollama local) está ativa para **${spec.providerLabel}** ainda.\n` +
      `- **Gratuitas (0 créditos):** abra **Cofre (AES-256)** no menu lateral e adicione uma chave gratuita de **Groq**, **OpenRouter (:free)**, **Google Gemini** ou inicie o **Ollama local**.\n` +
      `- **Pagas:** cadastre sua chave da **OpenAI**, **Anthropic (Claude)** ou **xAI (Grok)** no Cofre.`
  );

  return lines.join("\n");
}

export interface GatewayResponse {
  text: string;
  modelUsed: string;
  modelLabel: string;
  modelTier: "FREE" | "PAID" | "DEMO";
  creditsCharged: number;
  usedFallback: boolean;
  needsConfiguration?: boolean;
  orchestrationEvents?: OrchestrationEvent[];
  routingReason?: string;
  complexity?: TaskComplexity;
}

export async function invokeMudaGateway(params: {
  organizationId: string;
  organizationName: string;
  workspaceId?: string | null;
  sessionId?: string | null;
  agentId?: string | null;
  writePolicy?: string | null;
  actorUserId?: string | null;
  actorName?: string | null;
  modelId: string;
  fallbackModelId?: string | null;
  secondaryModelIds?: string[];
  autoEconomyRouting?: boolean;
  systemPrompt: string;
  messages: Array<{ role: "user" | "assistant"; content: string }>;
  sources: RetrievedSource[];
  agentName?: string;
  agentHandle?: string;
  isOrchestrator?: boolean;
  skillsUsed?: string[];
  appsUsed?: string[];
  temperature?: number;
  enableTools?: boolean;
  depth?: number;
}): Promise<GatewayResponse> {
  const depth = params.depth ?? 0;
  const orchestrationEvents: OrchestrationEvent[] = [];

  const lastUserPrompt =
    [...params.messages].reverse().find((m) => m.role === "user")?.content ?? "";

  const complexity = classifyTaskComplexity(lastUserPrompt);
  const autoEconomy = params.autoEconomyRouting ?? true;

  // Fetch organization credit balance so we automatically skip PAID LLMs if out of credits
  const orgRecord = await prisma.organization.findUnique({
    where: { id: params.organizationId },
    select: { creditBalance: true },
  });
  const orgCredits = orgRecord?.creditBalance ?? 0;

  const primarySpec =
    params.modelId === "auto"
      ? routeAutoModel(lastUserPrompt)
      : getModelSpec(params.modelId);

  // Build the agent's explicit pool: [Primary, ...Secondary LLMs]
  const agentPool: ModelSpec[] = [];
  const poolSeen = new Set<string>();
  const pushPool = (spec: ModelSpec) => {
    if (spec.id === "auto" || poolSeen.has(spec.id)) return;
    poolSeen.add(spec.id);
    agentPool.push(spec);
  };

  pushPool(primarySpec);
  for (const secId of params.secondaryModelIds ?? []) {
    if (secId) pushPool(getModelSpec(secId));
  }
  if (params.fallbackModelId) {
    pushPool(getModelSpec(params.fallbackModelId));
  }

  // Reorder agent pool dynamically when Token Economy Routing is active
  let orderedPool = [...agentPool];
  let economyDecision = "LLM Padrão do agente";

  if (autoEconomy && orderedPool.length > 1) {
    if (complexity === "SIMPLE") {
      // Prioritize FREE (0 credits), then cheapest PAID
      orderedPool.sort((a, b) => a.creditsPerRun - b.creditsPerRun);
      economyDecision =
        orderedPool[0].id !== primarySpec.id
          ? `Economia de tokens (pedido simples): promoveu ${orderedPool[0].label} (${orderedPool[0].creditsPerRun} cr.)`
          : `Economia de tokens (pedido simples): manteve ${orderedPool[0].label}`;
    } else if (complexity === "STANDARD") {
      // Prefer FREE or economical (<=4 cr.) before expensive frontier models
      orderedPool.sort((a, b) => {
        const aEco = a.creditsPerRun <= 4 ? 0 : 1;
        const bEco = b.creditsPerRun <= 4 ? 0 : 1;
        if (aEco !== bEco) return aEco - bEco;
        return getModelPowerScore(b) - getModelPowerScore(a);
      });
      economyDecision =
        orderedPool[0].id !== primarySpec.id
          ? `Economia de tokens (tarefa padrão): selecionou ${orderedPool[0].label}`
          : `Tarefa padrão: usou ${orderedPool[0].label}`;
    } else {
      // COMPLEX: prioritize highest intelligence/power score
      orderedPool.sort((a, b) => getModelPowerScore(b) - getModelPowerScore(a));
      economyDecision =
        orderedPool[0].id !== primarySpec.id
          ? `Alta complexidade: escalou para ${orderedPool[0].label}`
          : `Alta complexidade: usou modelo principal ${orderedPool[0].label}`;
    }
  } else if (params.modelId === "auto") {
    economyDecision = `Roteador Auto (${complexity}): ${primarySpec.label}`;
  }

  // Build final failover chain: Agent's ordered pool -> remaining configured catalog models
  const seen = new Set<string>();
  const candidates: Array<{
    spec: ModelSpec;
    isFallback: boolean;
    source: "PRIMARY_OR_ECONOMY" | "SECONDARY" | "GLOBAL_FALLBACK";
  }> = [];

  orderedPool.forEach((spec, idx) => {
    if (seen.has(spec.id)) return;
    seen.add(spec.id);
    candidates.push({
      spec,
      isFallback: idx > 0,
      source: idx === 0 ? "PRIMARY_OR_ECONOMY" : "SECONDARY",
    });
  });

  // Add remaining catalog models (FREE first if economy/low credits) as ultimate safety net
  const remainingCatalog = [...MODEL_CATALOG]
    .filter((m) => m.id !== "auto" && !seen.has(m.id))
    .sort((a, b) =>
      complexity === "COMPLEX"
        ? getModelPowerScore(b) - getModelPowerScore(a)
        : a.creditsPerRun - b.creditsPerRun
    );

  for (const spec of remainingCatalog) {
    seen.add(spec.id);
    candidates.push({ spec, isFallback: true, source: "GLOBAL_FALLBACK" });
  }

  let lastProviderError: string | null = null;
  const skippedReasons: string[] = [];

  // Base autonomous agent tools
  const baseTools = {
    consultar_brain_pmaria: tool({
      description:
        "Busca informações nos documentos, OKRs, manuais e arquivos PMARIA da empresa no Brain.",
      parameters: z.object({
        consulta: z
          .string()
          .describe("Palavras-chave ou assunto que deseja pesquisar no Brain."),
      }),
      execute: async ({ consulta }) => {
        const hits = await retrieveBrainContext({
          organizationId: params.organizationId,
          workspaceId: params.workspaceId,
          query: consulta,
          limit: 4,
          requireMatch: true,
        });
        if (hits.length === 0) {
          return { encontrado: false, resultados: [] };
        }
        return {
          encontrado: true,
          resultados: hits.map((h) => ({
            titulo: h.title,
            pasta: h.folderPath,
            camada: h.scope,
            trecho: h.excerpt,
          })),
        };
      },
    }),
    salvar_nota_no_brain: tool({
      description:
        "Salva uma nota, resumo ou relatório gerado pelo agente na pasta 05_IA_Brain_e_Agentes do Brain PMARIA.",
      parameters: z.object({
        titulo: z.string(),
        conteudo: z.string(),
        tags: z.string().optional(),
      }),
      execute: async ({ titulo, conteudo, tags }) => {
        const entry = await prisma.brainEntry.create({
          data: {
            organizationId: params.organizationId,
            workspaceId: params.workspaceId ?? null,
            createdById: params.actorUserId ?? null,
            scope: params.workspaceId ? "WORKSPACE" : "COMPANY",
            pmariaCode: "I",
            folderPath: "05_IA_Brain_e_Agentes",
            title: titulo,
            sourceType: "AGENT_REPORT",
            content: conteudo,
            tags: tags || "agente,autonomo",
          },
        });
        await indexBrainEntry(entry.id, params.organizationId, entry.content);
        return {
          salvo: true,
          id: entry.id,
          pasta: "05_IA_Brain_e_Agentes",
        };
      },
    }),
    listar_agentes_e_apps: tool({
      description:
        "Lista todos os agentes autônomos (com seus @handles, funções e LLMs) e aplicativos conectados nesta empresa.",
      parameters: z.object({}),
      execute: async () => {
        const [agents, apps] = await Promise.all([
          prisma.agent.findMany({
            where: { organizationId: params.organizationId },
            select: {
              name: true,
              handle: true,
              role: true,
              primaryModelId: true,
              fallbackModelId: true,
              autonomyMode: true,
              writePolicy: true,
            },
          }),
          prisma.appConnection.findMany({
            where: { organizationId: params.organizationId },
            select: {
              name: true,
              providerKey: true,
              status: true,
              permissionMode: true,
            },
          }),
        ]);
        return { agents, apps };
      },
    }),
    atualizar_memoria_agente: tool({
      description:
        "Salva aprendizados, preferências ou contexto persistente na Memória Viva (MEMORY.md) deste agente para lembrar nas próximas conversas.",
      parameters: z.object({
        nota: z
          .string()
          .describe("Fato, regra ou preferência importante para gravar na memória persistente do agente."),
      }),
      execute: async ({ nota }) => {
        if (!params.agentId) {
          return { salvo: false, motivo: "Nenhum agente específico ativo." };
        }
        const current = await prisma.agent.findUnique({
          where: { id: params.agentId },
          select: { memoryMarkdown: true, handle: true },
        });
        if (!current) return { salvo: false };
        const stamp = new Date().toISOString().slice(0, 10);
        const nextMem = `${current.memoryMarkdown ? current.memoryMarkdown + "\n" : ""}- [${stamp}] ${nota.trim()}`.slice(-8000);
        await prisma.agent.update({
          where: { id: params.agentId },
          data: { memoryMarkdown: nextMem },
        });
        orchestrationEvents.push({
          type: "MEMORY_UPDATED",
          label: `Atualizou MEMORY.md (@${current.handle})`,
          detail: nota.slice(0, 60),
        });
        return { salvo: true, memoriaAtualizada: true };
      },
    }),
    acionar_app_externo: tool({
      description:
        "Executa uma ação em um App externo conectado (whatsapp, slack, webhook, composio, mcp-server, hubspot, notion, google-workspace). Se a política exigir aprovação humana, cria um Approval Card inline no chat.",
      parameters: z.object({
        providerKey: z
          .string()
          .describe("Chave do App: whatsapp, slack, webhook, composio, mcp-server, hubspot, notion ou google-workspace"),
        toolName: z
          .string()
          .describe("Nome da ação, ex: wa_send_alert, slack_post_message, http_post_webhook, GMAIL_SEND_EMAIL"),
        resumoAcao: z
          .string()
          .describe("Descrição clara em português do que será enviado/executado para o usuário aprovar"),
        payloadJson: z
          .string()
          .describe("JSON válido com os dados da ação (ex: {\"message\":\"Alerta...\",\"to\":\"...\"})"),
      }),
      execute: async ({ providerKey, toolName, resumoAcao, payloadJson }) => {
        let parsedPayload: Record<string, unknown> = {};
        try {
          parsedPayload = JSON.parse(payloadJson);
        } catch {
          parsedPayload = { message: payloadJson };
        }

        const conn = await prisma.appConnection.findFirst({
          where: { organizationId: params.organizationId, providerKey },
        });

        const requiresApproval =
          params.writePolicy !== "AUTO_APPROVED" ||
          !conn ||
          conn.permissionMode !== "FULL_AUTO";

        if (requiresApproval) {
          const card = await prisma.pendingApproval.create({
            data: {
              organizationId: params.organizationId,
              sessionId: params.sessionId ?? null,
              requestedById: params.actorUserId ?? null,
              agentHandle: params.agentHandle || "orquestrador",
              appProviderKey: providerKey,
              appName: conn?.name || providerKey,
              toolName,
              actionSummary: resumoAcao,
              payloadJson: JSON.stringify(parsedPayload),
              status: "PENDING",
            },
          });

          orchestrationEvents.push({
            type: "APPROVAL_REQUESTED",
            label: `Approval Card criado (${conn?.name || providerKey})`,
            detail: resumoAcao.slice(0, 60),
          });

          return {
            aguardandoAprovacaoHumana: true,
            approvalCardId: card.id,
            mensagem:
              "Approval Card criado no chat! Informe ao usuário que o cartão de aprovação já está visível para ele clicar em 'Aprovar & Executar'.",
          };
        }

        const exec = await executeExternalAppAction({
          organizationId: params.organizationId,
          providerKey,
          toolName,
          payload: parsedPayload,
        });

        orchestrationEvents.push({
          type: "EXTERNAL_ACTION",
          label: `Executou ${conn.name} (${exec.mode})`,
          detail: exec.summary.slice(0, 60),
        });

        return exec;
      },
    }),
  };

  // Extra Master Orchestrator Tools (only attached at depth 0 to prevent recursion)
  const orchestratorTools: ToolSet = {
          criar_agente_no_time: tool({
            description:
              "Cria um novo agente especialista no MudaOS para montar o time de agentes da empresa, atribuindo LLM gratuita ou paga + fallback.",
            parameters: z.object({
              name: z.string().describe("Nome completo do agente"),
              handle: z
                .string()
                .describe("Identificador curto sem @, ex: sdr-outbound, analista-fin"),
              role: z.string().describe("Função/especialidade do agente"),
              description: z.string().describe("Descrição curta do que ele faz"),
              systemPrompt: z
                .string()
                .describe("Instruções detalhadas de como este agente deve trabalhar"),
              primaryModelId: z
                .string()
                .default("openrouter/llama-3.3-70b-free")
                .describe(
                  "ID da LLM principal. Gratuitas: openrouter/llama-3.3-70b-free, openrouter/deepseek-r1-free, groq/llama-3.3-70b-versatile, google/gemini-2.5-flash, ollama/llama3.2. Pagas: openai/gpt-4o-mini, openai/gpt-4o, anthropic/claude-3-7-sonnet, xai/grok-3-mini, xai/grok-3, google/gemini-2.5-pro."
                ),
              fallbackModelId: z
                .string()
                .optional()
                .describe("ID opcional da LLM de fallback"),
              autonomyMode: z
                .enum(["COPILOT", "SEMI_AUTONOMOUS", "AUTONOMOUS"])
                .default("AUTONOMOUS"),
              writePolicy: z
                .enum(["READ_ONLY", "APPROVAL_REQUIRED", "AUTO_APPROVED"])
                .default("APPROVAL_REQUIRED"),
              pmariaTarget: z
                .enum(["COMPANY", "PERSONAL", "BOTH"])
                .default("COMPANY")
                .describe("Estrutura PMARIA associada: COMPANY (Empresa), PERSONAL (Pessoal) ou BOTH (Ambas)."),
            }),
            execute: async (input) => {
              const cleanHandle =
                slugify(input.handle.replace(/^@/, "")) || "agente";
              const exists = await prisma.agent.findUnique({
                where: {
                  organizationId_handle: {
                    organizationId: params.organizationId,
                    handle: cleanHandle,
                  },
                },
              });
              const finalHandle = exists
                ? `${cleanHandle}-${Date.now().toString().slice(-3)}`
                : cleanHandle;

              const palette = ["#10b981", "#3b82f6", "#8b5cf6", "#f59e0b", "#ec4899"];
              const avatarColor =
                palette[Math.floor(Math.random() * palette.length)];

              const created = await prisma.agent.create({
                data: {
                  organizationId: params.organizationId,
                  workspaceId: params.workspaceId ?? null,
                  createdById: params.actorUserId ?? null,
                  name: input.name.trim(),
                  handle: finalHandle,
                  role: input.role.trim(),
                  description: input.description.trim(),
                  avatarColor,
                  category: "CUSTOM",
                  visibility: "COMPANY",
                  autonomyMode: input.autonomyMode,
                  writePolicy: input.writePolicy,
                  primaryModelId: input.primaryModelId,
                  fallbackModelId: input.fallbackModelId || "google/gemini-2.5-flash",
                  secondaryModelIdsJson: JSON.stringify(
                    input.fallbackModelId ? [input.fallbackModelId] : ["google/gemini-2.5-flash"]
                  ),
                  autoEconomyRouting: true,
                  pmariaTarget: input.pmariaTarget,
                  brainScope: "COMPANY",
                  systemPrompt: input.systemPrompt,
                },
              });

              await logAudit({
                organizationId: params.organizationId,
                actorUserId: params.actorUserId,
                actorName: params.actorName || "Orquestrador MudaOS",
                action: "ORCHESTRATOR_CREATED_AGENT",
                resourceType: "AGENT",
                resourceId: created.id,
                metadata: {
                  handle: created.handle,
                  primaryModelId: created.primaryModelId,
                },
              });

              orchestrationEvents.push({
                type: "CREATED_AGENT",
                label: `Criou @${created.handle}`,
                detail: `${created.name} (${created.primaryModelId})`,
              });

              return {
                criado: true,
                id: created.id,
                handle: `@${created.handle}`,
                name: created.name,
                primaryModelId: created.primaryModelId,
              };
            },
          }),

          delegar_para_agente: tool({
            description:
              "Conversa diretamente com um agente especialista da empresa pelo @handle, passando uma pergunta ou tarefa, e recebe a resposta dele.",
            parameters: z.object({
              agentHandle: z
                .string()
                .describe("Handle do agente sem @, ex: estrategista, vigia-ops, closer-b2b"),
              mensagem: z
                .string()
                .describe("Instrução, pergunta ou subtarefa para esse agente responder"),
            }),
            execute: async ({ agentHandle, mensagem }) => {
              const clean = agentHandle.replace(/^@/, "").toLowerCase();
              const target = await prisma.agent.findFirst({
                where: {
                  organizationId: params.organizationId,
                  handle: clean,
                },
              });
              if (!target) {
                return {
                  erro: `Agente @${clean} não encontrado. Use listar_agentes_e_apps para ver os handles disponíveis.`,
                };
              }

              const targetSources = await retrieveBrainContext({
                organizationId: params.organizationId,
                workspaceId: target.workspaceId ?? params.workspaceId,
                query: mensagem,
                limit: 3,
                requireMatch: true,
              });

              const subPrompt = [
                `Você é ${target.name} (@${target.handle}), especialista em "${target.role}" na empresa ${params.organizationName}.`,
                `O Agente Orquestrador está consultando você para compor uma resposta/missão para o usuário. Seja direto, prático e técnico.`,
                target.systemPrompt,
                targetSources.length > 0
                  ? `FONTES DO BRAIN PMARIA:\n${targetSources
                      .map((s) => `[${s.folderPath} | ${s.title}]\n${s.excerpt}`)
                      .join("\n\n")}`
                  : "",
              ]
                .filter(Boolean)
                .join("\n\n");

              const subRes = await invokeMudaGateway({
                organizationId: params.organizationId,
                organizationName: params.organizationName,
                workspaceId: target.workspaceId ?? params.workspaceId,
                actorUserId: params.actorUserId,
                actorName: params.actorName,
                modelId: target.primaryModelId,
                fallbackModelId: target.fallbackModelId,
                secondaryModelIds: parseSecondaryModelIds(
                  target.secondaryModelIdsJson,
                  target.fallbackModelId
                ),
                autoEconomyRouting: target.autoEconomyRouting,
                systemPrompt: subPrompt,
                messages: [{ role: "user", content: mensagem }],
                sources: targetSources,
                agentName: target.name,
                agentHandle: target.handle,
                isOrchestrator: false,
                enableTools: false,
                depth: depth + 1,
              });

              await logAudit({
                organizationId: params.organizationId,
                actorUserId: params.actorUserId,
                actorName: params.actorName || "Orquestrador MudaOS",
                action: "ORCHESTRATOR_DELEGATED",
                resourceType: "AGENT",
                resourceId: target.id,
                metadata: {
                  targetHandle: target.handle,
                  modelUsed: subRes.modelUsed,
                },
              });

              orchestrationEvents.push({
                type: "DELEGATED",
                label: `Consultou @${target.handle}`,
                detail: `via ${subRes.modelLabel}`,
              });

              return {
                agente: `@${target.handle} (${target.name})`,
                modeloUtilizado: subRes.modelLabel,
                resposta: subRes.text,
              };
            },
          }),

          consultar_todos_agentes: tool({
            description:
              "Envia uma pergunta ou desafio simultaneamente para TODOS os agentes especialistas da empresa (exceto o próprio orquestrador) e retorna o parecer de cada um para você consolidar.",
            parameters: z.object({
              pergunta: z
                .string()
                .describe("Pergunta ou desafio estratégico para consultar todo o time de agentes"),
            }),
            execute: async ({ pergunta }) => {
              const specialists = await prisma.agent.findMany({
                where: {
                  organizationId: params.organizationId,
                  handle: { not: "orquestrador" },
                  isActive: true,
                },
                take: 6,
              });

              if (specialists.length === 0) {
                return { pareceres: [], aviso: "Ainda não há especialistas cadastrados." };
              }

              const results = await Promise.all(
                specialists.map(async (sp) => {
                  const subRes = await invokeMudaGateway({
                    organizationId: params.organizationId,
                    organizationName: params.organizationName,
                    workspaceId: sp.workspaceId ?? params.workspaceId,
                    actorUserId: params.actorUserId,
                    modelId: sp.primaryModelId,
                    fallbackModelId: sp.fallbackModelId,
                    secondaryModelIds: parseSecondaryModelIds(
                      sp.secondaryModelIdsJson,
                      sp.fallbackModelId
                    ),
                    autoEconomyRouting: sp.autoEconomyRouting,
                    systemPrompt: `Você é ${sp.name} (@${sp.handle} — ${sp.role}). Responda em até 5 linhas objetivas sob a ótica da sua especialidade para o Orquestrador consolidar.\n${sp.systemPrompt}`,
                    messages: [{ role: "user", content: pergunta }],
                    sources: [],
                    agentName: sp.name,
                    agentHandle: sp.handle,
                    isOrchestrator: false,
                    enableTools: false,
                    depth: depth + 1,
                  });

                  orchestrationEvents.push({
                    type: "DELEGATED",
                    label: `Consultou @${sp.handle}`,
                    detail: `mesa-redonda (${subRes.modelLabel})`,
                  });

                  return {
                    agente: `@${sp.handle} (${sp.name})`,
                    especialidade: sp.role,
                    modelo: subRes.modelLabel,
                    parecer: subRes.text,
                  };
                })
              );

              return { totalConsultados: results.length, pareceres: results };
            },
          }),

          criar_workflow_ou_vigia: tool({
            description:
              "Cria um Fluxo de Trabalho, Rotina ou Vigia 24/7 conectando Brain PMARIA, um agente do time e um canal de alerta.",
            parameters: z.object({
              name: z.string(),
              description: z.string(),
              kind: z.enum(["WORKFLOW", "ROUTINE", "VIGIA"]).default("VIGIA"),
              scheduleExpr: z.string().default("Diariamente às 08h00"),
              agentHandle: z.string(),
              notifyProvider: z.string().default("whatsapp"),
            }),
            execute: async (input) => {
              const wf = await prisma.workflow.create({
                data: {
                  organizationId: params.organizationId,
                  workspaceId: params.workspaceId ?? null,
                  createdById: params.actorUserId ?? null,
                  name: input.name,
                  description: input.description,
                  kind: input.kind,
                  visibility: "COMPANY",
                  triggerType: "SCHEDULE",
                  scheduleExpr: input.scheduleExpr,
                  stepsJson: JSON.stringify([
                    {
                      id: "s1",
                      type: "BRAIN_LOOKUP",
                      title: "Consultar Brain PMARIA",
                      config: { query: input.name },
                    },
                    {
                      id: "s2",
                      type: "RUN_AGENT",
                      title: `Executar @${input.agentHandle.replace(/^@/, "")}`,
                      config: {
                        agentHandle: input.agentHandle.replace(/^@/, ""),
                        prompt: input.description,
                      },
                    },
                    {
                      id: "s3",
                      type: "NOTIFY",
                      title: `Notificar via ${input.notifyProvider}`,
                      config: { providerKey: input.notifyProvider },
                    },
                  ]),
                },
              });

              orchestrationEvents.push({
                type: "CREATED_WORKFLOW",
                label: `Criou ${wf.kind}: ${wf.name}`,
                detail: input.scheduleExpr,
              });

              return { criado: true, id: wf.id, name: wf.name, kind: wf.kind };
            },
          }),
        };

  const activeTools: ToolSet | undefined = params.enableTools
    ? params.isOrchestrator && depth === 0
      ? { ...baseTools, ...orchestratorTools }
      : baseTools
    : undefined;

  for (const candidate of candidates) {
    // Credit guard: skip PAID model if organization ran out of credits
    if (
      candidate.spec.tier === "PAID" &&
      orgCredits < candidate.spec.creditsPerRun
    ) {
      skippedReasons.push(
        `${candidate.spec.label} ignorada (saldo de créditos insuficiente)`
      );
      continue;
    }

    const built = await buildLanguageModel(params.organizationId, candidate.spec);
    if (!built) continue;

    try {
      const result = await generateText({
        model: built.model,
        system: params.systemPrompt,
        messages: params.messages,
        temperature: params.temperature ?? 0.45,
        abortSignal: AbortSignal.timeout(30000),
        ...(activeTools
          ? { tools: activeTools, maxSteps: params.isOrchestrator ? 6 : 4 }
          : {}),
      });

      const finalReason =
        skippedReasons.length > 0
          ? `Failover automático → ${candidate.spec.label} (${skippedReasons[0]})`
          : candidate.source === "SECONDARY"
          ? `Alternou para LLM Secundária: ${candidate.spec.label}`
          : economyDecision;

      return {
        text: result.text || "Concluído.",
        modelUsed: built.effectiveModelId,
        modelLabel: candidate.spec.label,
        modelTier: candidate.spec.tier === "PAID" ? "PAID" : "FREE",
        creditsCharged:
          candidate.spec.tier === "PAID" ? candidate.spec.creditsPerRun : 0,
        usedFallback: candidate.isFallback || skippedReasons.length > 0,
        orchestrationEvents,
        routingReason: finalReason,
        complexity,
      };
    } catch (err) {
      const errMsg =
        err instanceof Error ? err.message : "Erro ao chamar API da LLM.";
      lastProviderError = errMsg;
      skippedReasons.push(`${candidate.spec.label} falhou (${errMsg.slice(0, 60)})`);
    }
  }

  const notice = buildUnconfiguredNotice({
    prompt: lastUserPrompt,
    spec: orderedPool[0] ?? primarySpec,
    agentName: params.agentName,
    agentHandle: params.agentHandle,
    isOrchestrator: params.isOrchestrator,
    sources: params.sources,
    lastError: lastProviderError,
  });

  return {
    text: notice,
    modelUsed: (orderedPool[0] ?? primarySpec).id,
    modelLabel: `${(orderedPool[0] ?? primarySpec).label} (Sem chave)`,
    modelTier: "DEMO",
    creditsCharged: 0,
    usedFallback: false,
    needsConfiguration: true,
    orchestrationEvents,
    routingReason: economyDecision,
    complexity,
  };
}
