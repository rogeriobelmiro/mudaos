import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthContext, setSessionCookie } from "@/lib/auth";

export async function POST(req: Request) {
  const auth = await getAuthContext();
  if (!auth) {
    return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  }
  const { organizationId } = (await req.json()) as { organizationId?: string };
  if (!organizationId) {
    return NextResponse.json({ error: "organizationId obrigatório." }, { status: 400 });
  }

  const membership = await prisma.organizationMember.findUnique({
    where: {
      organizationId_userId: {
        organizationId,
        userId: auth.user.id,
      },
    },
  });
  if (!membership) {
    return NextResponse.json({ error: "Sem acesso a esta empresa." }, { status: 403 });
  }

  await setSessionCookie(auth.user.id, organizationId);
  return NextResponse.json({ ok: true });
}
