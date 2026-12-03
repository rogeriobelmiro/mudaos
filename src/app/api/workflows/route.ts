import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getAuthContext } from "@/lib/auth";
import { executeWorkflow } from "@/lib/runtime";
import { logAudit } from "@/lib/audit";

const createWorkflowSchema = z.object({
  action: z.literal("create"),
  name: z.string().min(2),
  description: z.string().optional(),
  kind: z.enum(["WORKFLOW", "ROUTINE", "VIGIA"]).default("WORKFLOW"),
  visibility: z.enum(["PRIVATE", "TEAM", "COMPANY"]).default("COMPANY"),
  triggerType: z.enum(["MANUAL", "SCHEDULE", "WEBHOOK", "EVENT"]).default("MANUAL"),
  scheduleExpr: z.string().optional().nullable(),
  workspaceId: z.string().optional().nullable(),
  teamId: z.string().optional().nullable(),
  brainQuery: z.string().optional(),
  agentHandle: z.string().optional(),
  agentPrompt: z.string().optional(),
  notifyProvider: z.string().optional(),
  requireApproval: z.boolean().default(true),
});

const runWorkflowSchema = z.object({
  action: z.literal("run"),
  workflowId: z.string(),
  inputNote: z.string().optional(),
});

export async function POST(req: Request) {
  const auth = await getAuthContext();
  if (!auth) {
    return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  }

  try {
    const raw = await req.json();
    if (raw.action === "run") {
      const body = runWorkflowSchema.parse(raw);
      const run = await executeWorkflow({
        organizationId: auth.organization.id,
        organizationName: auth.organization.name,
        workflowId: body.workflowId,
        actorUserId: auth.user.id,
        actorName: auth.user.name,
        inputNote: body.inputNote,
      });
      return NextResponse.json({ ok: true, run });
    }

    const body = createWorkflowSchema.parse(raw);
    const steps = [
      {
        id: "step-1",
        type: "BRAIN_LOOKUP",
        title: "Consultar Brain & Drive PMARIA",
        config: { query: body.brainQuery || body.name },
      },
      {
        id: "step-2",
        type: "RUN_AGENT",
        title: `Executar agente @${body.agentHandle || "vigia-ops"}`,
        config: {
          agentHandle: body.agentHandle || "vigia-ops",
          prompt: body.agentPrompt || body.description || body.name,
        },
      },
      ...(body.requireApproval
        ? [
            {
              id: "step-3",
              type: "APPROVAL",
              title: "Validação humana (Human-in-the-loop)",
              config: { approverRole: "ADMIN" },
            },
          ]
        : []),
      {
        id: "step-4",
        type: "NOTIFY",
        title: `Despachar saída via ${body.notifyProvider || "whatsapp"}`,
        config: { providerKey: body.notifyProvider || "whatsapp" },
      },
    ];

    const wf = await prisma.workflow.create({
      data: {
        organizationId: auth.organization.id,
        workspaceId: body.workspaceId || null,
        teamId: body.teamId || null,
        createdById: auth.user.id,
        name: body.name.trim(),
        description: body.description?.trim() || "",
        kind: body.kind,
        visibility: body.visibility,
        triggerType: body.triggerType,
        scheduleExpr: body.scheduleExpr || null,
        stepsJson: JSON.stringify(steps),
      },
    });

    await logAudit({
      organizationId: auth.organization.id,
      actorUserId: auth.user.id,
      actorName: auth.user.name,
      action: "WORKFLOW_CREATED",
      resourceType: wf.kind,
      resourceId: wf.id,
      metadata: { name: wf.name, triggerType: wf.triggerType },
    });

    return NextResponse.json({ ok: true, workflow: wf });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Erro no fluxo." },
      { status: 400 }
    );
  }
}
