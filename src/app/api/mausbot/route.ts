import { NextResponse } from "next/server";
import { z } from "zod";
import { getAuthContext } from "@/lib/auth";
import { logAudit } from "@/lib/audit";
import {
  createMausBotBot,
  getMausBotStatus,
  importMausBotBotsToMuda,
  interruptMausBotBot,
  sendMausBotMessage,
  startEmbeddedMausBot,
  stopEmbeddedMausBot,
  syncAllMudaAgentsToMausBot,
} from "@/lib/mausbot-bridge";

const actionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("start") }),
  z.object({ action: z.literal("stop") }),
  z.object({ action: z.literal("sync_to_mausbot") }),
  z.object({ action: z.literal("import_from_mausbot") }),
  z.object({
    action: z.literal("send_message"),
    botId: z.string().min(1),
    text: z.string().min(1).max(8000),
    threadId: z.string().optional().nullable(),
  }),
  z.object({
    action: z.literal("create_bot"),
    name: z.string().min(1).max(80),
    instructions: z.string().max(4000).optional(),
    computer: z.string().optional().nullable(),
  }),
  z.object({
    action: z.literal("interrupt"),
    botId: z.string().min(1),
    threadId: z.string().optional().nullable(),
  }),
]);

export async function GET() {
  const auth = await getAuthContext();
  if (!auth) {
    return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  }

  const status = await getMausBotStatus();
  return NextResponse.json(status);
}

export async function POST(req: Request) {
  const auth = await getAuthContext();
  if (!auth) {
    return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  }

  try {
    const body = actionSchema.parse(await req.json());

    if (body.action === "start") {
      const result = await startEmbeddedMausBot();
      await logAudit({
        organizationId: auth.organization.id,
        actorUserId: auth.user.id,
        actorName: auth.user.name,
        action: "MAUSBOT_START",
        resourceType: "MAUSBOT",
        metadata: {
          harnessOnline: result.status.harnessOnline,
          uiOnline: result.status.uiOnline,
        },
      });
      return NextResponse.json(result);
    }

    if (body.action === "stop") {
      const result = await stopEmbeddedMausBot();
      await logAudit({
        organizationId: auth.organization.id,
        actorUserId: auth.user.id,
        actorName: auth.user.name,
        action: "MAUSBOT_STOP",
        resourceType: "MAUSBOT",
        metadata: {
          stoppedHarness: result.stoppedHarness,
          stoppedUi: result.stoppedUi,
        },
      });
      return NextResponse.json(result);
    }

    if (body.action === "sync_to_mausbot") {
      const summary = await syncAllMudaAgentsToMausBot(auth.organization.id);
      await logAudit({
        organizationId: auth.organization.id,
        actorUserId: auth.user.id,
        actorName: auth.user.name,
        action: "MAUSBOT_SYNC_EXPORT",
        resourceType: "MAUSBOT",
        metadata: summary,
      });
      return NextResponse.json({ ok: true, summary });
    }

    if (body.action === "import_from_mausbot") {
      const summary = await importMausBotBotsToMuda({
        organizationId: auth.organization.id,
        userId: auth.user.id,
      });
      await logAudit({
        organizationId: auth.organization.id,
        actorUserId: auth.user.id,
        actorName: auth.user.name,
        action: "MAUSBOT_SYNC_IMPORT",
        resourceType: "MAUSBOT",
        metadata: summary,
      });
      return NextResponse.json({ ok: true, summary });
    }

    if (body.action === "send_message") {
      const result = await sendMausBotMessage({
        botId: body.botId,
        text: body.text,
        threadId: body.threadId,
      });
      if (!result.ok) {
        return NextResponse.json(
          {
            error: `Harness OpenMausBot retornou HTTP ${result.status}.`,
            detail: result.data,
          },
          { status: 502 }
        );
      }
      await logAudit({
        organizationId: auth.organization.id,
        actorUserId: auth.user.id,
        actorName: auth.user.name,
        action: "MAUSBOT_DISPATCH",
        resourceType: "MAUSBOT",
        resourceId: body.botId,
        metadata: {
          preview: body.text.slice(0, 120),
          threadId: body.threadId ?? null,
        },
      });
      return NextResponse.json({ ok: true, result: result.data });
    }

    if (body.action === "create_bot") {
      const result = await createMausBotBot({
        name: body.name,
        instructions: body.instructions,
        computer: body.computer,
      });
      if (!result.ok) {
        return NextResponse.json(
          {
            error: `Não foi possível criar bot no OpenMausBot (HTTP ${result.status}).`,
            detail: result.data,
          },
          { status: 502 }
        );
      }
      await logAudit({
        organizationId: auth.organization.id,
        actorUserId: auth.user.id,
        actorName: auth.user.name,
        action: "MAUSBOT_CREATE_BOT",
        resourceType: "MAUSBOT",
        metadata: { name: body.name, computer: body.computer ?? null },
      });
      return NextResponse.json({ ok: true, result: result.data });
    }

    if (body.action === "interrupt") {
      const result = await interruptMausBotBot({
        botId: body.botId,
        threadId: body.threadId,
      });
      return NextResponse.json(result);
    }

    return NextResponse.json({ error: "Ação inválida." }, { status: 400 });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Erro ao comunicar com OpenMausBot.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
