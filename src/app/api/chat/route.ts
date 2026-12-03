import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getAuthContext } from "@/lib/auth";
import { retrieveBrainContext } from "@/lib/brain";
import { invokeMudaGateway } from "@/lib/ai-gateway";
import { parseSecondaryModelIds } from "@/lib/models";
import { logAudit, recordCreditUsage } from "@/lib/audit";
import {
  ensureLinkedMausBotForAgent,
  getMausBotStatus,
  runMausBotTurnAndWait,
} from "@/lib/mausbot-bridge";

const chatSchema = z.object({
  sessionId: z.string().optional().nullable(),
  workspaceId: z.string(),
  projectId: z.string().optional().nullable(),
  agentId: z.string().optional().nullable(),
  skillId: z.string().optional().nullable(),
  modelId: z.string().default("auto"),
  message: z.string().min(1),
});

export async function POST(req: Request) {
  const auth = await getAuthContext();
  if (!auth) {
    return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  }

  try {
    const body = chatSchema.parse(await req.json());
    const orgId = auth.organization.id;

    // 1. Resolve target agent: explicit agentId -> @handle mention -> default to @orquestrador
    const mentionMatch = body.message.match(/@([a-z0-9_-]+)/i);
    let activeAgent = body.agentId
      ? await prisma.agent.findFirst({
          where: { id: body.agentId, organizationId: orgId },
        })
      : null;

    if (!activeAgent && mentionMatch) {
      activeAgent = await prisma.agent.findFirst({
        where: {
          organizationId: orgId,
          handle: mentionMatch[1].toLowerCase(),
        },
      });
    }

    if (!activeAgent) {
      activeAgent = await prisma.agent.findFirst({
        where: { organizationId: orgId, handle: "orquestrador" },
      });
    }

    const isOrchestrator =
      !activeAgent || activeAgent.handle === "orquestrador";

    const workspace = await prisma.workspace.findFirst({
      where: { id: body.workspaceId, organizationId: orgId },
    });
    if (!workspace) {
      return NextResponse.json(
        { error: "Workspace inválido." },
        { status: 404 }
      );
    }

    const project = body.projectId
      ? await prisma.project.findFirst({
          where: { id: body.projectId, organizationId: orgId },
        })
      : null;

    const selectedSkill = body.skillId
      ? await prisma.skillLibraryItem.findFirst({
          where: { id: body.skillId, organizationId: orgId },
        })
      : null;

    // Ensure or create ChatSession
    let session = body.sessionId
      ? await prisma.chatSession.findFirst({
          where: { id: body.sessionId, organizationId: orgId },
          include: { messages: { orderBy: { createdAt: "asc" }, take: 20 } },
        })
      : null;

    if (!session) {
      session = await prisma.chatSession.create({
        data: {
          organizationId: orgId,
          workspaceId: workspace.id,
          projectId: project?.id ?? null,
          agentId: activeAgent?.id ?? null,
          userId: auth.user.id,
          title: body.message.slice(0, 64),
          modelId: activeAgent ? activeAgent.primaryModelId : body.modelId,
        },
        include: { messages: true },
      });
    }

    const userMsg = await prisma.chatMessage.create({
      data: {
        sessionId: session.id,
        role: "user",
        content: body.message,
      },
    });

    const effectivePmariaTarget =
      activeAgent?.pmariaTarget || (isOrchestrator ? "BOTH" : "COMPANY");

    const sources = await retrieveBrainContext({
      organizationId: orgId,
      userId: auth.user.id,
      pmariaTarget: effectivePmariaTarget,
      workspaceId: workspace.id,
      projectId: project?.id ?? null,
      query: body.message,
      limit: 5,
      requireMatch: true,
    });

    // Load PMARIA instruction summaries for the structure(s) associated with this agent
    const pmariaSummaries = await prisma.pmariaStructure.findMany({
      where: {
        organizationId: orgId,
        ...(effectivePmariaTarget === "PERSONAL"
          ? { kind: "PERSONAL", ownerUserId: auth.user.id }
          : effectivePmariaTarget === "BOTH"
          ? {
              OR: [
                { kind: "COMPANY", ownerUserId: null },
                { kind: "PERSONAL", ownerUserId: auth.user.id },
              ],
            }
          : { kind: "COMPANY", ownerUserId: null }),
      },
      select: { kind: true, name: true, instructionSummary: true, importedFileCount: true },
    });

    const pmariaInstructionsBlock = pmariaSummaries
      .filter((s) => s.instructionSummary?.trim())
      .map(
        (s) =>
          `[INSTRUÇÕES LIDAS DA ${s.kind === "PERSONAL" ? "PMARIA PESSOAL" : "PMARIA DA EMPRESA"}: ${s.name}]\n${s.instructionSummary}`
      )
      .join("\n\n");

    // Gather all company agents so the Orchestrator always knows the entire roster
    const allAgents = isOrchestrator
      ? await prisma.agent.findMany({
          where: { organizationId: orgId },
          select: {
            name: true,
            handle: true,
            role: true,
            primaryModelId: true,
            autonomyMode: true,
          },
          orderBy: { createdAt: "asc" },
        })
      : [];

    const skillsUsed: string[] = [];
    const skillInstructions: string[] = [];

    if (selectedSkill) {
      skillsUsed.push(selectedSkill.title);
      skillInstructions.push(
        `[Skill: ${selectedSkill.title}]\n${selectedSkill.content}`
      );
      await prisma.skillLibraryItem.update({
        where: { id: selectedSkill.id },
        data: { usageCount: { increment: 1 } },
      });
    }

    let appsUsed: string[] = [];
    if (activeAgent) {
      try {
        const appIds: string[] = JSON.parse(activeAgent.enabledAppIdsJson);
        if (appIds.length > 0) {
          const conns = await prisma.appConnection.findMany({
            where: { organizationId: orgId, id: { in: appIds } },
          });
          appsUsed = conns.map((c) => c.name);
        }
      } catch {
        // ignore
      }
      try {
        const skIds: string[] = JSON.parse(activeAgent.enabledSkillIdsJson);
        if (skIds.length > 0) {
          const sks = await prisma.skillLibraryItem.findMany({
            where: { organizationId: orgId, id: { in: skIds } },
          });
          for (const sk of sks) {
            if (!skillsUsed.includes(sk.title)) {
              skillsUsed.push(sk.title);
              skillInstructions.push(`[Skill: ${sk.title}]\n${sk.content}`);
            }
          }
        }
      } catch {
        // ignore
      }
    }

    const brainText = sources
      .map((s) => `[${s.folderPath} | ${s.scope} | ${s.title}]\n${s.excerpt}`)
      .join("\n\n");

    const rosterSummary =
      allAgents.length > 0
        ? `TIME DE AGENTES ATUAL DA EMPRESA:\n` +
          allAgents
            .filter((a) => a.handle !== "orquestrador")
            .map(
              (a) =>
                `- @${a.handle} (${a.name}): ${a.role} | LLM: ${a.primaryModelId} | Modo: ${a.autonomyMode}`
            )
            .join("\n")
        : "";

    const systemPrompt = isOrchestrator
      ? [
          `Você é o Agente Orquestrador (@orquestrador) do MudaOS da empresa ${auth.organization.name}.`,
          `SEU PAPEL DE ORQUESTRADOR:`,
          `1. Ajudar o usuário a arquitetar, criar e evoluir o time de agentes autônomos da empresa (usando a ferramenta criar_agente_no_time com LLMs gratuitas para volume/vigias e LLMs pagas para estratégia).`,
          `2. Conversar com todos os agentes especialistas (usando delegar_para_agente para falar com um agente específico ou consultar_todos_agentes para ouvir todo o time em paralelo) e consolidar uma resposta clara para o usuário.`,
          `3. Criar Fluxos de Trabalho / Vigias 24/7 quando solicitado (criar_workflow_ou_vigia) e consultar/salvar no Brain PMARIA.`,
          `REGRAS DE RESPOSTA:`,
          `- Responda exatamente ao que o usuário perguntou ou pediu, de forma natural, direta e em português.`,
          `- Nunca despeje templates padrão ou relatórios não solicitados em cumprimentos simples ("Olá", "Oi").`,
          rosterSummary,
          pmariaInstructionsBlock,
          activeAgent?.memoryMarkdown
            ? `MEMÓRIA VIVA DO AGENTE (MEMORY.md):\n${activeAgent.memoryMarkdown}`
            : "",
          `Workspace atual: ${workspace.name}.${workspace.systemPrompt ? ` ${workspace.systemPrompt}` : ""}`,
          project ? `Projeto atual: ${project.name}. ${project.instructions}` : "",
          skillInstructions.length > 0
            ? `SKILLS ANEXADAS:\n${skillInstructions.join("\n\n")}`
            : "",
          brainText
            ? `TRECHOS RELEVANTES DO BRAIN PMARIA:\n${brainText}`
            : "",
        ]
          .filter(Boolean)
          .join("\n\n")
      : [
          `Você é ${activeAgent!.name} (@${activeAgent!.handle}), um agente de IA autônomo especialista em "${activeAgent!.role}" operando no MudaOS da empresa ${auth.organization.name}.`,
          `Responda exatamente ao que o usuário perguntou ou pediu, de forma natural, direta e em português. Nunca despeje templates padrão ou relatórios não solicitados em cumprimentos simples.`,
          `Workspace atual: ${workspace.name}.${workspace.systemPrompt ? ` ${workspace.systemPrompt}` : ""}`,
          project ? `Projeto atual: ${project.name}. ${project.instructions}` : "",
          `Instruções do agente: ${activeAgent!.systemPrompt}`,
          `Estrutura PMARIA associada: ${effectivePmariaTarget}.`,
          activeAgent!.memoryMarkdown
            ? `MEMÓRIA VIVA DO AGENTE (MEMORY.md):\n${activeAgent!.memoryMarkdown}`
            : "",
          pmariaInstructionsBlock,
          skillInstructions.length > 0
            ? `SKILLS ANEXADAS:\n${skillInstructions.join("\n\n")}`
            : "",
          brainText
            ? `TRECHOS RELEVANTES DO BRAIN PMARIA:\n${brainText}`
            : "",
        ]
          .filter(Boolean)
          .join("\n\n");

    const history = [
      ...session.messages.map((m) => ({
        role: (m.role === "assistant" ? "assistant" : "user") as
          | "user"
          | "assistant",
        content: m.content,
      })),
      { role: "user" as const, content: body.message },
    ];

    const effectiveModelId =
      body.modelId !== "auto"
        ? body.modelId
        : activeAgent
        ? activeAgent.primaryModelId
        : "auto";

    const agentSecondaryModels = activeAgent
      ? parseSecondaryModelIds(
          activeAgent.secondaryModelIdsJson,
          activeAgent.fallbackModelId
        )
      : [];

    let gatewayRes: Awaited<ReturnType<typeof invokeMudaGateway>>;
    let executedOnMausBot = false;

    if (activeAgent?.executionEngine === "OPENMAUSBOT") {
      try {
        const mbStatus = await getMausBotStatus();
        if (mbStatus.harnessOnline) {
          const linked = await ensureLinkedMausBotForAgent(activeAgent);
          if (linked) {
            const contextPrefix = [
              brainText ? `[CONTEXTO BRAIN PMARIA]\n${brainText}` : "",
              skillInstructions.length > 0
                ? `[SKILLS ATIVAS]\n${skillInstructions.join("\n\n")}`
                : "",
            ]
              .filter(Boolean)
              .join("\n\n");

            const promptForBot = contextPrefix
              ? `${contextPrefix}\n\n[MENSAGEM DO USUÁRIO NO MUDAOS]\n${body.message}`
              : body.message;

            const mbRes = await runMausBotTurnAndWait({
              botId: linked.botId,
              text: promptForBot,
              threadId: linked.threadId,
              timeoutMs: 45_000,
            });

            if (mbRes.ok) {
              executedOnMausBot = true;
              gatewayRes = {
                text: mbRes.text,
                modelUsed: mbRes.modelUsed,
                modelLabel: `OpenMausBot (${mbRes.provider})`,
                modelTier: "FREE",
                creditsCharged: 0,
                usedFallback: false,
                orchestrationEvents: [
                  {
                    type: "EXTERNAL_ACTION",
                    label: "OpenMausBot Harness",
                    detail: `Executado localmente via ${mbRes.provider}${activeAgent.mausbotComputer && activeAgent.mausbotComputer !== "none" ? ` · computer: ${activeAgent.mausbotComputer}` : ""}`,
                  },
                ],
                routingReason: `OpenMausBot Harness (${mbRes.modelUsed})`,
              };
            }
          }
        }
      } catch {
        // fall through to Muda AI Gateway
      }
    }

    if (!executedOnMausBot) {
      gatewayRes = await invokeMudaGateway({
        organizationId: orgId,
        organizationName: auth.organization.name,
        workspaceId: workspace.id,
        sessionId: session.id,
        agentId: activeAgent?.id ?? null,
        writePolicy: activeAgent?.writePolicy ?? "APPROVAL_REQUIRED",
        actorUserId: auth.user.id,
        actorName: auth.user.name,
        modelId: effectiveModelId,
        fallbackModelId: activeAgent?.fallbackModelId ?? null,
        secondaryModelIds: agentSecondaryModels,
        autoEconomyRouting:
          body.modelId === "auto"
            ? activeAgent?.autoEconomyRouting ?? true
            : false,
        systemPrompt,
        messages: history,
        sources,
        agentName: activeAgent?.name ?? "Orquestrador MudaOS",
        agentHandle: activeAgent?.handle ?? "orquestrador",
        isOrchestrator,
        skillsUsed,
        appsUsed,
        temperature: activeAgent?.temperature ?? 0.5,
        enableTools: true,
      });
    }

    // TypeScript definite assignment guarantee
    gatewayRes = gatewayRes!;

    const metadataPayload = {
      sources: sources.map((s) => ({
        entryId: s.entryId,
        title: s.title,
        folderPath: s.folderPath,
        scope: s.scope,
      })),
      orchestrationEvents: gatewayRes.orchestrationEvents ?? [],
      routingReason: gatewayRes.routingReason ?? null,
    };

    const assistantMsg = await prisma.chatMessage.create({
      data: {
        sessionId: session.id,
        role: "assistant",
        content: gatewayRes.text,
        modelUsed: gatewayRes.modelUsed,
        modelTier: gatewayRes.modelTier,
        agentHandle: activeAgent?.handle ?? "orquestrador",
        sourcesJson:
          metadataPayload.sources.length > 0 ||
          metadataPayload.orchestrationEvents.length > 0 ||
          metadataPayload.routingReason
            ? JSON.stringify(metadataPayload)
            : null,
        creditsCharged: gatewayRes.creditsCharged,
      },
    });

    await prisma.chatSession.update({
      where: { id: session.id },
      data: { updatedAt: new Date(), modelId: gatewayRes.modelUsed },
    });

    await recordCreditUsage({
      organizationId: orgId,
      userId: auth.user.id,
      workspaceId: workspace.id,
      agentId: activeAgent?.id ?? null,
      kind: "CHAT_USAGE",
      modelId: gatewayRes.modelUsed,
      modelTier: gatewayRes.modelTier,
      credits: gatewayRes.creditsCharged,
      description: `Chat com @${activeAgent?.handle ?? "orquestrador"} (${gatewayRes.modelLabel})`,
    });

    await logAudit({
      organizationId: orgId,
      actorUserId: auth.user.id,
      actorName: auth.user.name,
      action: isOrchestrator ? "ORCHESTRATOR_CHAT" : "CHAT_COMPLETION",
      resourceType: "CHAT_SESSION",
      resourceId: session.id,
      metadata: {
        modelUsed: gatewayRes.modelUsed,
        modelTier: gatewayRes.modelTier,
        agentHandle: activeAgent?.handle ?? "orquestrador",
        delegations: gatewayRes.orchestrationEvents?.length ?? 0,
      },
    });

    return NextResponse.json({
      sessionId: session.id,
      userMessage: userMsg,
      assistantMessage: assistantMsg,
      sources,
      orchestrationEvents: gatewayRes.orchestrationEvents ?? [],
      gateway: {
        modelUsed: gatewayRes.modelUsed,
        modelLabel: gatewayRes.modelLabel,
        modelTier: gatewayRes.modelTier,
        creditsCharged: gatewayRes.creditsCharged,
        usedFallback: gatewayRes.usedFallback,
        needsConfiguration: gatewayRes.needsConfiguration ?? false,
      },
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Erro ao processar chat." },
      { status: 400 }
    );
  }
}
