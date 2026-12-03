import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthContext } from "@/lib/auth";

/**
 * Creates a live PendingApproval Decision Card for the chosen agent so the user can
 * test the OpenMausBot-style Approval Card & real external execution flow immediately.
 */
export async function POST(req: Request) {
  const auth = await getAuthContext();
  if (!auth) {
    return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  }

  const body = (await req.json().catch(() => ({}))) as {
    agentHandle?: string;
    sessionId?: string | null;
  };
  const handle = body.agentHandle || "vigia-ops";

  const app =
    (await prisma.appConnection.findFirst({
      where: {
        organizationId: auth.organization.id,
        providerKey: { in: ["whatsapp", "slack", "webhook", "composio"] },
      },
    })) ?? null;

  const card = await prisma.pendingApproval.create({
    data: {
      organizationId: auth.organization.id,
      sessionId: body.sessionId ?? null,
      requestedById: auth.user.id,
      agentHandle: handle,
      appProviderKey: app?.providerKey ?? "whatsapp",
      appName: app?.name ?? "WhatsApp Business / Evolution API",
      toolName:
        app?.providerKey === "slack"
          ? "slack_post_message"
          : app?.providerKey === "webhook"
          ? "http_post_webhook"
          : "wa_send_alert",
      actionSummary: `O agente @${handle} preparou um alerta operacional para envio via ${app?.name ?? "WhatsApp"} e aguarda sua aprovação humana antes de executar.`,
      payloadJson: JSON.stringify(
        {
          canal: app?.providerKey ?? "whatsapp",
          agente: `@${handle}`,
          mensagem: `Resumo operacional gerado pelo @${handle} para ${auth.organization.name}.`,
        },
        null,
        2
      ),
      status: "PENDING",
    },
  });

  return NextResponse.json({ ok: true, approval: card });
}
