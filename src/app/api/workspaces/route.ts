import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getAuthContext, slugify } from "@/lib/auth";
import { logAudit } from "@/lib/audit";

const createWorkspaceSchema = z.object({
  type: z.literal("workspace"),
  name: z.string().min(2),
  description: z.string().optional(),
  teamId: z.string().optional().nullable(),
  color: z.string().optional(),
  systemPrompt: z.string().optional(),
});

const createProjectSchema = z.object({
  type: z.literal("project"),
  workspaceId: z.string(),
  name: z.string().min(2),
  description: z.string().optional(),
  instructions: z.string().optional(),
  pmariaFolder: z.string().optional(),
});

export async function POST(req: Request) {
  const auth = await getAuthContext();
  if (!auth) {
    return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  }

  try {
    const raw = await req.json();
    if (raw.type === "workspace") {
      const body = createWorkspaceSchema.parse(raw);
      const baseSlug = slugify(body.name) || "workspace";
      const exists = await prisma.workspace.findFirst({
        where: { organizationId: auth.organization.id, slug: baseSlug },
      });
      const slug = exists ? `${baseSlug}-${Date.now().toString().slice(-4)}` : baseSlug;

      const ws = await prisma.workspace.create({
        data: {
          organizationId: auth.organization.id,
          teamId: body.teamId || null,
          name: body.name.trim(),
          slug,
          description: body.description?.trim() || "",
          color: body.color || "#10b981",
          systemPrompt: body.systemPrompt?.trim() || "",
        },
      });

      await logAudit({
        organizationId: auth.organization.id,
        actorUserId: auth.user.id,
        actorName: auth.user.name,
        action: "WORKSPACE_CREATED",
        resourceType: "WORKSPACE",
        resourceId: ws.id,
        metadata: { name: ws.name },
      });

      return NextResponse.json({ ok: true, workspace: ws });
    }

    const body = createProjectSchema.parse(raw);
    const project = await prisma.project.create({
      data: {
        organizationId: auth.organization.id,
        workspaceId: body.workspaceId,
        name: body.name.trim(),
        description: body.description?.trim() || "",
        instructions: body.instructions?.trim() || "",
        pmariaFolder: body.pmariaFolder || "01_Projetos",
      },
    });

    await logAudit({
      organizationId: auth.organization.id,
      actorUserId: auth.user.id,
      actorName: auth.user.name,
      action: "PROJECT_CREATED",
      resourceType: "PROJECT",
      resourceId: project.id,
      metadata: { name: project.name, pmariaFolder: project.pmariaFolder },
    });

    return NextResponse.json({ ok: true, project });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Erro ao salvar." },
      { status: 400 }
    );
  }
}
