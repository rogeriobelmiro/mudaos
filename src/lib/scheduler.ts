import { prisma } from "./prisma";
import { executeWorkflow } from "./runtime";
import { invokeMudaGateway } from "./ai-gateway";
import { parseSecondaryModelIds } from "./models";
import { logAudit } from "./audit";

const globalForScheduler = globalThis as unknown as {
  mudaosHeartbeatStarted?: boolean;
  mudaosLastTickAt?: string;
};

export function getSchedulerStatus() {
  return {
    running: Boolean(globalForScheduler.mudaosHeartbeatStarted),
    lastTickAt: globalForScheduler.mudaosLastTickAt ?? null,
    intervalSeconds: 60,
  };
}

export function ensureBackgroundHeartbeat() {
  if (globalForScheduler.mudaosHeartbeatStarted) return;
  globalForScheduler.mudaosHeartbeatStarted = true;
  globalForScheduler.mudaosLastTickAt = new Date().toISOString();

  setInterval(async () => {
    globalForScheduler.mudaosLastTickAt = new Date().toISOString();
    try {
      const orgs = await prisma.organization.findMany({
        select: { id: true, name: true },
        take: 25,
      });
      for (const org of orgs) {
        await runOrganizationHeartbeat({
          organizationId: org.id,
          organizationName: org.name,
          actorName: "Scheduler 24/7 (Heartbeat)",
          forceAll: false,
        });
      }
    } catch {
      // keep background ticker resilient
    }
  }, 60_000);
}

export async function runOrganizationHeartbeat(params: {
  organizationId: string;
  organizationName: string;
  actorUserId?: string | null;
  actorName: string;
  forceAll?: boolean;
}) {
  const now = Date.now();
  const executed: Array<{ kind: string; name: string; summary: string }> = [];

  // 1. Agents with heartbeatMinutes configured
  const heartbeatAgents = await prisma.agent.findMany({
    where: {
      organizationId: params.organizationId,
      isActive: true,
      heartbeatMinutes: { not: null },
    },
  });

  for (const agent of heartbeatAgents) {
    const intervalMs = Math.max(1, agent.heartbeatMinutes ?? 60) * 60_000;
    const lastMs = agent.lastHeartbeatAt ? agent.lastHeartbeatAt.getTime() : 0;
    if (!params.forceAll && now - lastMs < intervalMs) continue;

    const res = await invokeMudaGateway({
      organizationId: params.organizationId,
      organizationName: params.organizationName,
      workspaceId: agent.workspaceId,
      actorUserId: params.actorUserId ?? null,
      actorName: params.actorName,
      modelId: agent.primaryModelId,
      fallbackModelId: agent.fallbackModelId,
      secondaryModelIds: parseSecondaryModelIds(
        agent.secondaryModelIdsJson,
        agent.fallbackModelId
      ),
      autoEconomyRouting: true,
      systemPrompt: `Você é ${agent.name} (@${agent.handle}) acordando em ciclo proativo de Heartbeat. Responda em 2 linhas objetivas confirmando o status da sua área.\n${agent.systemPrompt}`,
      messages: [{ role: "user", content: "Heartbeat check: status rápido." }],
      sources: [],
      agentName: agent.name,
      agentHandle: agent.handle,
      enableTools: false,
    });

    await prisma.agent.update({
      where: { id: agent.id },
      data: { lastHeartbeatAt: new Date() },
    });

    executed.push({
      kind: "AGENT_HEARTBEAT",
      name: `@${agent.handle}`,
      summary: `${res.modelLabel}: ${res.text.slice(0, 120)}`,
    });
  }

  // 2. Scheduled Vigias / Routines (when forceAll or overdue > 60 min)
  const scheduledWorkflows = await prisma.workflow.findMany({
    where: {
      organizationId: params.organizationId,
      isActive: true,
      triggerType: "SCHEDULE",
    },
  });

  for (const wf of scheduledWorkflows) {
    const lastMs = wf.lastRunAt ? wf.lastRunAt.getTime() : 0;
    if (!params.forceAll && now - lastMs < 60 * 60_000) continue;

    const run = await executeWorkflow({
      organizationId: params.organizationId,
      organizationName: params.organizationName,
      workflowId: wf.id,
      actorUserId: params.actorUserId || "system-scheduler",
      actorName: params.actorName,
      inputNote: "Ciclo automático Heartbeat 24/7",
    });

    executed.push({
      kind: wf.kind,
      name: wf.name,
      summary: `Status ${run.status} (${run.creditsCharged} cr.)`,
    });
  }

  if (executed.length > 0) {
    await logAudit({
      organizationId: params.organizationId,
      actorUserId: params.actorUserId ?? null,
      actorName: params.actorName,
      action: "HEARTBEAT_CYCLE_EXECUTED",
      resourceType: "SCHEDULER",
      metadata: { count: executed.length, items: executed.map((e) => e.name) },
    });
  }

  return {
    executedCount: executed.length,
    executed,
    scheduler: getSchedulerStatus(),
  };
}
