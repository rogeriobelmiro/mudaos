import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { verifyPassword } from "@/lib/crypto";
import { setSessionCookie } from "@/lib/auth";
import { logAudit } from "@/lib/audit";

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(4),
});

export async function POST(req: Request) {
  try {
    const body = loginSchema.parse(await req.json());
    const user = await prisma.user.findUnique({
      where: { email: body.email.toLowerCase().trim() },
      include: {
        memberships: {
          include: { organization: true },
          orderBy: { createdAt: "asc" },
        },
      },
    });

    if (!user || !verifyPassword(body.password, user.passwordHash)) {
      return NextResponse.json(
        { error: "E-mail ou senha inválidos." },
        { status: 401 }
      );
    }

    const firstMembership = user.memberships[0];
    if (!firstMembership) {
      return NextResponse.json(
        { error: "Usuário sem empresa vinculada." },
        { status: 403 }
      );
    }

    await setSessionCookie(user.id, firstMembership.organizationId);

    await logAudit({
      organizationId: firstMembership.organizationId,
      actorUserId: user.id,
      actorName: user.name,
      action: "USER_LOGIN",
      resourceType: "SESSION",
      severity: "INFO",
    });

    return NextResponse.json({
      ok: true,
      user: { id: user.id, name: user.name, email: user.email },
      organization: {
        id: firstMembership.organization.id,
        name: firstMembership.organization.name,
        slug: firstMembership.organization.slug,
      },
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Erro ao autenticar." },
      { status: 400 }
    );
  }
}
