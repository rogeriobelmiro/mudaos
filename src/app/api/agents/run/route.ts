import { NextResponse } from "next/server";
import { z } from "zod";
import { getAuthContext } from "@/lib/auth";
import { approveAgentRun, executeAgentMission } from "@/lib/runtime";

const runSchema = z.object({
  action: z.enum(["execute", "approve", "reject"]).default("execute"),
  agentId: z.string().optional(),
  objective: z.string().optional(),
  runId: z.string().optional(),
  note: z.string().optional(),
});

export async function POST(req: Request) {
  const auth = await getAuthContext();
  if (!auth) {
    return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  }

  try {
    const body = runSchema.parse(await req.json());

    if (body.action === "approve" || body.action === "reject") {
      if (!body.runId) {
        return NextResponse.json({ error: "runId obrigatório." }, { status: 400 });
      }
      const updated = await approveAgentRun({
        organizationId: auth.organization.id,
        runId: body.runId,
        actorUserId: auth.user.id,
        actorName: auth.user.name,
        approved: body.action === "approve",
        note: body.note,
      });
      return NextResponse.json({ ok: true, run: updated });
    }

    if (!body.agentId || !body.objective?.trim()) {
      return NextResponse.json(
        { error: "Informe o agente e o objetivo da missão autônoma." },
        { status: 400 }
      );
    }

    const run = await executeAgentMission({
      organizationId: auth.organization.id,
      organizationName: auth.organization.name,
      agentId: body.agentId,
      actorUserId: auth.user.id,
      actorName: auth.user.name,
      objective: body.objective.trim(),
    });

    return NextResponse.json({ ok: true, run });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Erro ao executar agente." },
      { status: 400 }
    );
  }
}
