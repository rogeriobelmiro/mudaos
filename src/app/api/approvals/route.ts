import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getAuthContext } from "@/lib/auth";
import { executeExternalAppAction } from "@/lib/tool-executor";
import { logAudit } from "@/lib/audit";

const decisionSchema = z.object({
  approvalId: z.string(),
  decision: z.enum(["APPROVE", "REJECT"]),
  note: z.string().optional(),
});

export async function POST(req: Request) {
  // Security rule (from OpenMausBot): ONLY an authenticated human session can approve/reject cards.
  const auth = await getAuthContext();
  if (!auth) {
    return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  }

  try {
    const body = decisionSchema.parse(await req.json());
    const card = await prisma.pendingApproval.findFirst({
      where: {
        id: body.approvalId,
        organizationId: auth.organization.id,
      },
    });
    if (!card) {
      return NextResponse.json(
        { error: "Cartão de aprovação não encontrado." },
        { status: 404 }
      );
    }
    if (card.status !== "PENDING") {
      return NextResponse.json(
        { error: `Este cartão já foi decidido (${card.status}).` },
        { status: 400 }
      );
    }

    if (body.decision === "REJECT") {
      const updated = await prisma.pendingApproval.update({
        where: { id: card.id },
        data: {
          status: "REJECTED",
          decidedByName: auth.user.name,
          decidedAt: new Date(),
          executionLog: body.note?.trim() || "Recusado pelo usuário no chat.",
        },
      });

      await logAudit({
        organizationId: auth.organization.id,
        actorUserId: auth.user.id,
        actorName: auth.user.name,
        action: "APPROVAL_CARD_REJECTED",
        resourceType: "PENDING_APPROVAL",
        resourceId: card.id,
        severity: "SENSITIVE",
        justification: body.note || card.actionSummary,
      });

      return NextResponse.json({ ok: true, approval: updated });
    }

    // APPROVE -> Execute real external action!
    let parsedPayload: Record<string, unknown> = {};
    try {
      parsedPayload = JSON.parse(card.payloadJson);
    } catch {
      parsedPayload = {};
    }

    const execRes = await executeExternalAppAction({
      organizationId: auth.organization.id,
      providerKey: card.appProviderKey,
      toolName: card.toolName,
      payload: parsedPayload,
    });

    const updated = await prisma.pendingApproval.update({
      where: { id: card.id },
      data: {
        status: execRes.ok ? "EXECUTED" : "FAILED",
        decidedByName: auth.user.name,
        decidedAt: new Date(),
        executionLog: `${execRes.summary}${execRes.responsePreview ? ` | Resposta: ${execRes.responsePreview}` : ""}`,
      },
    });

    if (card.sessionId) {
      await prisma.chatMessage.create({
        data: {
          sessionId: card.sessionId,
          role: "assistant",
          agentHandle: card.agentHandle,
          modelUsed: "approval-executor",
          modelTier: "FREE",
          content: `**Ação aprovada por ${auth.user.name} e executada (${execRes.mode}):**\n\n- **App:** ${card.appName} (\`${card.toolName}\`)\n- **Resultado:** ${execRes.summary}`,
        },
      });
    }

    await logAudit({
      organizationId: auth.organization.id,
      actorUserId: auth.user.id,
      actorName: auth.user.name,
      action: "APPROVAL_CARD_EXECUTED",
      resourceType: "PENDING_APPROVAL",
      resourceId: card.id,
      severity: "SENSITIVE",
      justification: body.note || card.actionSummary,
      metadata: {
        appProviderKey: card.appProviderKey,
        toolName: card.toolName,
        mode: execRes.mode,
        ok: execRes.ok,
      },
    });

    return NextResponse.json({
      ok: true,
      approval: updated,
      execution: execRes,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Erro ao processar aprovação." },
      { status: 400 }
    );
  }
}
