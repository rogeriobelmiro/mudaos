import { NextResponse } from "next/server";
import { clearSessionCookie, getAuthContext } from "@/lib/auth";
import { logAudit } from "@/lib/audit";

export async function POST() {
  const auth = await getAuthContext();
  if (auth) {
    await logAudit({
      organizationId: auth.organization.id,
      actorUserId: auth.user.id,
      actorName: auth.user.name,
      action: "USER_LOGOUT",
      resourceType: "SESSION",
    });
  }
  await clearSessionCookie();
  return NextResponse.json({ ok: true });
}
