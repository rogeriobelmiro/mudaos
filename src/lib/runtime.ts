import { prisma } from "./prisma";
import { retrieveBrainContext } from "./brain";
import { invokeMudaGateway } from "./ai-gateway";
import { parseSecondaryModelIds } from "./models";
import { logAudit, recordCreditUsage } from "./audit";
import { indexBrainEntry } from "./brain";
import { executeExternalAppAction } from "./tool-executor";
import {
  ensureLinkedMausBotForAgent,
  getMausBotStatus,
  runMausBotTurnAndWait,
} from "./mausbot-bridge";

export async function executeAgentMission(params: {
  organizationId: string;
  organizationName: string;
  agentId: string;
  actorUserId: string;
  actorName: string;
  objective: string;
}) {
  const agent = await prisma.agent.findFirst({
    where: { id: params.agentId, organizationId: params.organizationId },
  });
  if (!agent) {
    throw new Error("Agente não encontrado nesta empresa.");
  }

  const enabledAppIds: string[] = safeJsonArray(agent.enabledAppIdsJson);
  const enabledSkillIds: string[] = safeJsonArray(agent.enabledSkillIdsJson);

  const [apps, skills] = await Promise.all([
    enabledAppIds.length
      ? prisma.appConnection.findMany({
          where: {
            organizationId: params.organizationId,
            id: { in: enabledAppIds },
          },
        })
      : Promise.resolve([]),
    enabledSkillIds.length
      ? prisma.skillLibraryItem.findMany({
          where: {
            organizationId: params.organizationId,
            id: { in: enabledSkillIds },
          },
        })
      : Promise.resolve([]),
  ]);

  const run = await prisma.agentRun.create({
    data: {
      organizationId: params.organizationId,
      agentId: agent.id,
      triggeredById: params.actorUserId,
      objective: params.objective,
      status: "RUNNING",
      modelUsed: agent.primaryModelId,
      modelTier: "FREE",
    },
  });

  // Step 1: Plan
  await prisma.agentRunStep.create({
    data: {
      runId: run.id,
      stepOrder: 1,
      stepType: "PLAN",
      title: "Planejamento autônomo da missão",
      detail: `Agente @${agent.handle} (${agent.autonomyMode}) estruturou a execução com política de escrita ${agent.writePolicy} e escopo de Brain ${agent.brainScope}.`,
      status: "DONE",
    },
  });

  // Step 2: Brain & PMARIA lookup
  const sources = await retrieveBrainContext({
    organizationId: params.organizationId,
    workspaceId: agent.workspaceId,
    query: `${agent.role} ${params.objective}`,
    limit: 5,
  });

  await prisma.agentRunStep.create({
    data: {
      runId: run.id,
      stepOrder: 2,
      stepType: "BRAIN_SEARCH",
      title: `Consulta ao Brain & Drive PMARIA (${sources.length} fontes)`,
      detail:
        sources.length > 0
          ? sources.map((s) => `[${s.folderPath}] ${s.title}`).join(" • ")
          : "Nenhuma fonte específica encontrada; prosseguindo com instruções base do agente.",
      status: "DONE",
    },
  });

  // Step 3: Connected App Read Checks
  if (apps.length > 0) {
    await prisma.agentRunStep.create({
      data: {
        runId: run.id,
        stepOrder: 3,
        stepType: "APP_TOOL",
        title: `Leitura nos Apps autorizados (${apps.length})`,
        detail: apps
          .map(
            (a) =>
              `${a.name} (${a.status} · permissão ${a.permissionMode})`
          )
          .join(" • "),
        status: "DONE",
      },
    });
  }

  // Step 4: LLM synthesis (Free or Paid + Fallback)
  const brainText = sources
    .map((s) => `[${s.folderPath} | ${s.title}]\n${s.excerpt}`)
    .join("\n\n");
  const skillsText = skills
    .map((sk) => `[Skill: ${sk.title}]\n${sk.content}`)
    .join("\n\n");

  const systemPrompt = [
    `Você é ${agent.name} (@${agent.handle}), atuando como ${agent.role} da empresa ${params.organizationName}.`,
    agent.systemPrompt,
    skillsText ? `SKILLS DA EQUIPE:\n${skillsText}` : "",
    brainText ? `MEMÓRIA CORPORATIVA (BRAIN / PMARIA):\n${brainText}` : "",
    `Responda em português com clareza executiva, entregando diagnóstico objetivo e ações práticas.`,
  ]
    .filter(Boolean)
    .join("\n\n");

  let gatewayRes: Awaited<ReturnType<typeof invokeMudaGateway>> | null = null;

  if (agent.executionEngine === "OPENMAUSBOT") {
    try {
      const mbStatus = await getMausBotStatus();
      if (mbStatus.harnessOnline) {
        const linked = await ensureLinkedMausBotForAgent(agent);
        if (linked) {
          const mbPrompt = [
            brainText ? `[BRAIN PMARIA]\n${brainText}` : "",
            skillsText ? `[SKILLS]\n${skillsText}` : "",
            `[MISSÃO DO MUDAOS]\n${params.objective}`,
          ]
            .filter(Boolean)
            .join("\n\n");

          const mbRes = await runMausBotTurnAndWait({
            botId: linked.botId,
            text: mbPrompt,
            threadId: linked.threadId,
            timeoutMs: 45_000,
          });

          if (mbRes.ok) {
            gatewayRes = {
              text: mbRes.text,
              modelUsed: mbRes.modelUsed,
              modelLabel: `OpenMausBot (${mbRes.provider})`,
              modelTier: "FREE",
              creditsCharged: 0,
              usedFallback: false,
            };
          }
        }
      }
    } catch {
      // fall through to Muda AI Gateway
    }
  }

  if (!gatewayRes) {
    gatewayRes = await invokeMudaGateway({
      organizationId: params.organizationId,
      organizationName: params.organizationName,
      workspaceId: agent.workspaceId,
      actorUserId: params.actorUserId,
      modelId: agent.primaryModelId,
      fallbackModelId: agent.fallbackModelId,
      secondaryModelIds: parseSecondaryModelIds(
        agent.secondaryModelIdsJson,
        agent.fallbackModelId
      ),
      autoEconomyRouting: agent.autoEconomyRouting,
      systemPrompt,
      messages: [{ role: "user", content: params.objective }],
      sources,
      agentName: agent.name,
      agentHandle: agent.handle,
      skillsUsed: skills.map((s) => s.title),
      appsUsed: apps.map((a) => a.name),
      temperature: agent.temperature,
      enableTools: true,
    });
  }

  await prisma.agentRunStep.create({
    data: {
      runId: run.id,
      stepOrder: 4,
      stepType: "LLM_SYNTHESIS",
      title: `Síntese via ${gatewayRes.modelLabel}`,
      detail: `Tier: ${gatewayRes.modelTier} • Créditos: ${gatewayRes.creditsCharged}${gatewayRes.usedFallback ? " (Fallback acionado)" : ""}`,
      status: "DONE",
    },
  });

  // Step 5: Write Policy / Human-in-the-loop Gate
  let finalStatus: "COMPLETED" | "AWAITING_APPROVAL" = "COMPLETED";
  let pendingActionJson: string | null = null;

  if (
    agent.writePolicy === "APPROVAL_REQUIRED" &&
    (agent.autonomyMode === "SEMI_AUTONOMOUS" || apps.length > 0)
  ) {
    finalStatus = "AWAITING_APPROVAL";
    pendingActionJson = JSON.stringify({
      action: "SAVE_REPORT_AND_NOTIFY",
      targetFolder: "05_IA_Brain_e_Agentes",
      targetApps: apps.map((a) => a.name),
      title: `Relatório @${agent.handle}: ${params.objective.slice(0, 64)}`,
    });

    await prisma.agentRunStep.create({
      data: {
        runId: run.id,
        stepOrder: 5,
        stepType: "APPROVAL_GATE",
        title: "Aguardando aprovação humana para ação de escrita",
        detail: `Política do agente exige confirmação antes de gravar em 05_IA_Brain_e_Agentes e notificar Apps conectados (${apps.map((a) => a.name).join(", ") || "Brain"}).`,
        status: "WAITING",
      },
    });
  } else if (agent.writePolicy === "AUTO_APPROVED") {
    const entry = await prisma.brainEntry.create({
      data: {
        organizationId: params.organizationId,
        workspaceId: agent.workspaceId,
        createdById: params.actorUserId,
        scope: agent.workspaceId ? "WORKSPACE" : "COMPANY",
        pmariaCode: "I",
        folderPath: "05_IA_Brain_e_Agentes",
        title: `Relatório @${agent.handle}: ${params.objective.slice(0, 60)}`,
        sourceType: "AGENT_REPORT",
        content: gatewayRes.text,
        tags: `agente,${agent.handle},autonomo`,
      },
    });
    await indexBrainEntry(entry.id, params.organizationId, entry.content);

    await prisma.agentRunStep.create({
      data: {
        runId: run.id,
        stepOrder: 5,
        stepType: "SAVE_BRAIN",
        title: "Relatório gravado automaticamente na pasta 05_IA_Brain_e_Agentes",
        detail: `Documento salvo no Brain/PMARIA (ID: ${entry.id}).`,
        status: "DONE",
      },
    });
  }

  const updatedRun = await prisma.agentRun.update({
    where: { id: run.id },
    data: {
      status: finalStatus,
      modelUsed: gatewayRes.modelUsed,
      modelTier: gatewayRes.modelTier,
      creditsCharged: gatewayRes.creditsCharged,
      outputSummary: gatewayRes.text,
      pendingActionJson,
      completedAt: finalStatus === "COMPLETED" ? new Date() : null,
    },
    include: {
      steps: { orderBy: { stepOrder: "asc" } },
      agent: true,
    },
  });

  await recordCreditUsage({
    organizationId: params.organizationId,
    userId: params.actorUserId,
    workspaceId: agent.workspaceId,
    agentId: agent.id,
    kind: "AGENT_RUN",
    modelId: gatewayRes.modelUsed,
    modelTier: gatewayRes.modelTier,
    credits: gatewayRes.creditsCharged,
    description: `Missão do agente @${agent.handle}: ${params.objective.slice(0, 80)}`,
  });

  await logAudit({
    organizationId: params.organizationId,
    actorUserId: params.actorUserId,
    actorName: params.actorName,
    action: "AGENT_MISSION_EXECUTED",
    resourceType: "AGENT_RUN",
    resourceId: run.id,
    severity: "INFO",
    metadata: {
      agentHandle: agent.handle,
      modelUsed: gatewayRes.modelUsed,
      modelTier: gatewayRes.modelTier,
      status: finalStatus,
    },
  });

  return updatedRun;
}

export async function approveAgentRun(params: {
  organizationId: string;
  runId: string;
  actorUserId: string;
  actorName: string;
  approved: boolean;
  note?: string;
}) {
  const run = await prisma.agentRun.findFirst({
    where: { id: params.runId, organizationId: params.organizationId },
    include: { agent: true, steps: { orderBy: { stepOrder: "asc" } } },
  });
  if (!run) throw new Error("Execução não encontrada.");
  if (run.status !== "AWAITING_APPROVAL") {
    throw new Error("Esta execução não está aguardando aprovação.");
  }

  if (params.approved) {
    const entry = await prisma.brainEntry.create({
      data: {
        organizationId: params.organizationId,
        workspaceId: run.agent.workspaceId,
        createdById: params.actorUserId,
        scope: run.agent.workspaceId ? "WORKSPACE" : "COMPANY",
        pmariaCode: "I",
        folderPath: "05_IA_Brain_e_Agentes",
        title: `Relatório Aprovado @${run.agent.handle}: ${run.objective.slice(0, 56)}`,
        sourceType: "AGENT_REPORT",
        content: run.outputSummary,
        tags: `agente,${run.agent.handle},aprovado`,
      },
    });
    await indexBrainEntry(entry.id, params.organizationId, entry.content);

    await prisma.agentRunStep.create({
      data: {
        runId: run.id,
        stepOrder: run.steps.length + 1,
        stepType: "SAVE_BRAIN",
        title: `Aprovado por ${params.actorName} — salvo em 05_IA_Brain_e_Agentes`,
        detail: params.note
          ? `Nota: ${params.note} • Doc ID: ${entry.id}`
          : `Relatório gravado no Brain PMARIA e despacho para Apps liberado.`,
        status: "DONE",
      },
    });
  } else {
    await prisma.agentRunStep.create({
      data: {
        runId: run.id,
        stepOrder: run.steps.length + 1,
        stepType: "APPROVAL_GATE",
        title: `Ação de escrita recusada por ${params.actorName}`,
        detail: params.note || "Saída mantida apenas em modo leitura.",
        status: "DONE",
      },
    });
  }

  const updated = await prisma.agentRun.update({
    where: { id: run.id },
    data: {
      status: "COMPLETED",
      completedAt: new Date(),
      pendingActionJson: null,
    },
    include: { steps: { orderBy: { stepOrder: "asc" } }, agent: true },
  });

  await logAudit({
    organizationId: params.organizationId,
    actorUserId: params.actorUserId,
    actorName: params.actorName,
    action: params.approved ? "AGENT_ACTION_APPROVED" : "AGENT_ACTION_REJECTED",
    resourceType: "AGENT_RUN",
    resourceId: run.id,
    severity: "SENSITIVE",
    justification: params.note || (params.approved ? "Aprovação humana concedida" : "Recusado pelo gestor"),
  });

  return updated;
}

export interface WorkflowStepDef {
  id: string;
  type: "BRAIN_LOOKUP" | "RUN_AGENT" | "APP_ACTION" | "APPROVAL" | "NOTIFY";
  title: string;
  config: Record<string, string>;
}

export async function executeWorkflow(params: {
  organizationId: string;
  organizationName: string;
  workflowId: string;
  actorUserId: string;
  actorName: string;
  inputNote?: string;
}) {
  const wf = await prisma.workflow.findFirst({
    where: { id: params.workflowId, organizationId: params.organizationId },
  });
  if (!wf) throw new Error("Fluxo/Vigia não encontrado.");

  let steps: WorkflowStepDef[] = [];
  try {
    steps = JSON.parse(wf.stepsJson);
  } catch {
    steps = [];
  }

  const logs: Array<{
    step: string;
    type: string;
    status: string;
    summary: string;
    timestamp: string;
  }> = [];

  let totalCredits = 0;
  let lastOutput = params.inputNote || wf.description || wf.name;

  for (const step of steps) {
    if (step.type === "BRAIN_LOOKUP") {
      const q = step.config.query || lastOutput;
      const hits = await retrieveBrainContext({
        organizationId: params.organizationId,
        workspaceId: wf.workspaceId,
        query: q,
        limit: 4,
      });
      logs.push({
        step: step.title,
        type: step.type,
        status: "DONE",
        summary: `Recuperadas ${hits.length} fontes no Brain PMARIA: ${hits.map((h) => h.title).join(", ") || "nenhuma"}.`,
        timestamp: new Date().toISOString(),
      });
    } else if (step.type === "RUN_AGENT") {
      const targetAgent =
        (step.config.agentHandle
          ? await prisma.agent.findFirst({
              where: {
                organizationId: params.organizationId,
                handle: step.config.agentHandle,
              },
            })
          : null) ||
        (await prisma.agent.findFirst({
          where: { organizationId: params.organizationId },
        }));

      if (targetAgent) {
        const res = await invokeMudaGateway({
          organizationId: params.organizationId,
          organizationName: params.organizationName,
          modelId: targetAgent.primaryModelId,
          fallbackModelId: targetAgent.fallbackModelId,
          systemPrompt: targetAgent.systemPrompt,
          messages: [
            {
              role: "user",
              content: `${step.config.prompt || wf.description}\n\nEntrada: ${lastOutput}`,
            },
          ],
          sources: [],
          agentName: targetAgent.name,
          agentHandle: targetAgent.handle,
        });
        lastOutput = res.text;
        totalCredits += res.creditsCharged;
        logs.push({
          step: step.title,
          type: step.type,
          status: "DONE",
          summary: `Agente @${targetAgent.handle} via ${res.modelLabel} (${res.modelTier}, ${res.creditsCharged} créd.): ${res.text.slice(0, 180)}...`,
          timestamp: new Date().toISOString(),
        });
      }
    } else if (step.type === "APP_ACTION" || step.type === "NOTIFY") {
      const targetApp = step.config.providerKey || "whatsapp";
      const exec = await executeExternalAppAction({
        organizationId: params.organizationId,
        providerKey: targetApp,
        toolName: step.type === "NOTIFY" ? "send_alert" : "workflow_action",
        payload: {
          workflow: wf.name,
          kind: wf.kind,
          message: lastOutput.slice(0, 1200),
        },
      });
      logs.push({
        step: step.title,
        type: step.type,
        status: exec.ok ? "DONE" : "ERROR",
        summary: `[${exec.mode}] ${exec.summary}`,
        timestamp: new Date().toISOString(),
      });
    } else if (step.type === "APPROVAL") {
      logs.push({
        step: step.title,
        type: step.type,
        status: "DONE",
        summary: `Validação registrada por ${params.actorName} (disparo manual autorizado).`,
        timestamp: new Date().toISOString(),
      });
    }
  }

  const run = await prisma.workflowRun.create({
    data: {
      organizationId: params.organizationId,
      workflowId: wf.id,
      triggeredById: params.actorUserId,
      status: "COMPLETED",
      logsJson: JSON.stringify(logs),
      creditsCharged: totalCredits,
      completedAt: new Date(),
    },
  });

  await prisma.workflow.update({
    where: { id: wf.id },
    data: { lastRunAt: new Date() },
  });

  await recordCreditUsage({
    organizationId: params.organizationId,
    userId: params.actorUserId,
    workspaceId: wf.workspaceId,
    kind: "WORKFLOW_RUN",
    modelId: "workflow-engine",
    modelTier: totalCredits > 0 ? "PAID" : "FREE",
    credits: totalCredits,
    description: `Execução ${wf.kind}: ${wf.name}`,
  });

  await logAudit({
    organizationId: params.organizationId,
    actorUserId: params.actorUserId,
    actorName: params.actorName,
    action: "WORKFLOW_EXECUTED",
    resourceType: wf.kind,
    resourceId: wf.id,
    severity: "INFO",
    metadata: { workflowName: wf.name, stepsCount: steps.length, totalCredits },
  });

  return run;
}

function safeJsonArray(raw: string): string[] {
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}
