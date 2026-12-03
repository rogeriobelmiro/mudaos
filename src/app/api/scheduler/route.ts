import { NextResponse } from "next/server";
import { getAuthContext } from "@/lib/auth";
import {
  ensureBackgroundHeartbeat,
  getSchedulerStatus,
  runOrganizationHeartbeat,
} from "@/lib/scheduler";

export async function GET() {
  const auth = await getAuthContext();
  if (!auth) {
    return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  }
  ensureBackgroundHeartbeat();
  return NextResponse.json({ ok: true, scheduler: getSchedulerStatus() });
}

export async function POST(req: Request) {
  const auth = await getAuthContext();
  if (!auth) {
    return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  }
  ensureBackgroundHeartbeat();

  const body = (await req.json().catch(() => ({}))) as { forceAll?: boolean };
  const result = await runOrganizationHeartbeat({
    organizationId: auth.organization.id,
    organizationName: auth.organization.name,
    actorUserId: auth.user.id,
    actorName: auth.user.name,
    forceAll: body.forceAll ?? true,
  });

  return NextResponse.json({ ok: true, ...result });
}
