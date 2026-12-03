import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getAuthContext, slugify } from "@/lib/auth";
import { logAudit } from "@/lib/audit";

const librarySchema = z.object({
  kind: z.enum(["SKILL", "PLAYBOOK", "ROUTINE_TEMPLATE", "AGENT_TEMPLATE"]).default("SKILL"),
  title: z.string().min(2),
  summary: z.string().min(4),
  content: z.string().min(6),
  tags: z.string().optional(),
  visibility: z.enum(["PRIVATE", "TEAM", "COMPANY"]).default("COMPANY"),
  teamId: z.string().optional().nullable(),
});

export async function POST(req: Request) {
  const auth = await getAuthContext();
  if (!auth) {
    return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  }

  try {
    const body = librarySchema.parse(await req.json());
    const baseSlug = slugify(body.title) || "skill";
    const exists = await prisma.skillLibraryItem.findUnique({
      where: {
        organizationId_slug: {
          organizationId: auth.organization.id,
          slug: baseSlug,
        },
      },
    });
    const slug = exists ? `${baseSlug}-${Date.now().toString().slice(-4)}` : baseSlug;

    const item = await prisma.skillLibraryItem.create({
      data: {
        organizationId: auth.organization.id,
        teamId: body.teamId || null,
        createdById: auth.user.id,
        kind: body.kind,
        title: body.title.trim(),
        slug,
        summary: body.summary.trim(),
        content: body.content,
        tags: body.tags?.trim() || "",
        visibility: body.visibility,
      },
    });

    await logAudit({
      organizationId: auth.organization.id,
      actorUserId: auth.user.id,
      actorName: auth.user.name,
      action: "LIBRARY_ITEM_CREATED",
      resourceType: "SKILL_LIBRARY",
      resourceId: item.id,
      metadata: { title: item.title, kind: item.kind, visibility: item.visibility },
    });

    return NextResponse.json({ ok: true, item });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Erro ao salvar na biblioteca." },
      { status: 400 }
    );
  }
}

export async function DELETE(req: Request) {
  const auth = await getAuthContext();
  if (!auth) {
    return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  }
  const id = new URL(req.url).searchParams.get("id");
  if (!id) return NextResponse.json({ error: "ID obrigatório." }, { status: 400 });

  await prisma.skillLibraryItem.deleteMany({
    where: { id, organizationId: auth.organization.id },
  });

  await logAudit({
    organizationId: auth.organization.id,
    actorUserId: auth.user.id,
    actorName: auth.user.name,
    action: "LIBRARY_ITEM_DELETED",
    resourceType: "SKILL_LIBRARY",
    resourceId: id,
  });

  return NextResponse.json({ ok: true });
}
