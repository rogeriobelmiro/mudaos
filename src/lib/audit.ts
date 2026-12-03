import { prisma } from "./prisma";

export interface AuditInput {
  organizationId: string;
  actorUserId?: string | null;
  actorName: string;
  action: string;
  resourceType: string;
  resourceId?: string | null;
  severity?: "INFO" | "SENSITIVE" | "CRITICAL";
  justification?: string | null;
  metadata?: Record<string, unknown>;
}

export async function logAudit(input: AuditInput) {
  return prisma.auditLog.create({
    data: {
      organizationId: input.organizationId,
      actorUserId: input.actorUserId ?? null,
      actorName: input.actorName,
      action: input.action,
      resourceType: input.resourceType,
      resourceId: input.resourceId ?? null,
      severity: input.severity ?? "INFO",
      justification: input.justification ?? null,
      metadataJson: input.metadata ? JSON.stringify(input.metadata) : null,
    },
  });
}

export async function recordCreditUsage(params: {
  organizationId: string;
  userId?: string | null;
  workspaceId?: string | null;
  agentId?: string | null;
  kind: "GRANT" | "CHAT_USAGE" | "AGENT_RUN" | "WORKFLOW_RUN";
  modelId: string;
  modelTier: "FREE" | "PAID" | "DEMO";
  credits: number; // positive number to charge (or grant if kind === GRANT)
  description: string;
}) {
  const signedAmount =
    params.kind === "GRANT"
      ? Math.abs(params.credits)
      : -Math.abs(params.modelTier === "PAID" ? params.credits : 0);

  await prisma.$transaction(async (tx) => {
    await tx.creditTransaction.create({
      data: {
        organizationId: params.organizationId,
        userId: params.userId ?? null,
        workspaceId: params.workspaceId ?? null,
        agentId: params.agentId ?? null,
        kind: params.kind,
        modelId: params.modelId,
        modelTier: params.modelTier,
        amount: signedAmount,
        description: params.description,
      },
    });

    if (signedAmount !== 0) {
      await tx.organization.update({
        where: { id: params.organizationId },
        data: {
          creditBalance: { increment: signedAmount },
        },
      });

      if (signedAmount < 0 && params.userId) {
        await tx.organizationMember.updateMany({
          where: {
            organizationId: params.organizationId,
            userId: params.userId,
          },
          data: {
            creditsUsedThisMonth: { increment: Math.abs(signedAmount) },
          },
        });
      }
    }
  });
}
