import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getAuthContext } from "@/lib/auth";
import { indexBrainEntry } from "@/lib/brain";
import { logAudit } from "@/lib/audit";

const createEntrySchema = z.object({
  title: z.string().min(2),
  content: z.string().min(4),
  scope: z.enum(["COMPANY", "WORKSPACE", "PROJECT", "PERSONAL"]).default("COMPANY"),
  pmariaStructureId: z.string().optional().nullable(),
  workspaceId: z.string().optional().nullable(),
  projectId: z.string().optional().nullable(),
  pmariaCode: z.string().default("P"),
  folderPath: z.string().default("01_Projetos"),
  sourceType: z
    .enum(["NOTE", "UPLOAD", "GOOGLE_DRIVE", "AGENT_REPORT", "PMARIA_IMPORT"])
    .default("NOTE"),
  tags: z.string().optional(),
});

export async function POST(req: Request) {
  const auth = await getAuthContext();
  if (!auth) {
    return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  }

  try {
    const body = createEntrySchema.parse(await req.json());
    let isPersonal = body.scope === "PERSONAL";
    if (body.pmariaStructureId) {
      const st = await prisma.pmariaStructure.findFirst({
        where: {
          id: body.pmariaStructureId,
          organizationId: auth.organization.id,
        },
      });
      if (st?.kind === "PERSONAL") {
        if (st.ownerUserId !== auth.user.id) {
          return NextResponse.json(
            { error: "Sem permissão nesta PMARIA pessoal." },
            { status: 403 }
          );
        }
        isPersonal = true;
      }
    }

    const entry = await prisma.brainEntry.create({
      data: {
        organizationId: auth.organization.id,
        pmariaStructureId: body.pmariaStructureId || null,
        ownerUserId: isPersonal ? auth.user.id : null,
        workspaceId: isPersonal ? null : body.workspaceId || null,
        projectId: isPersonal ? null : body.projectId || null,
        createdById: auth.user.id,
        scope: isPersonal ? "PERSONAL" : body.scope,
        pmariaCode: body.pmariaCode,
        folderPath: body.folderPath,
        title: body.title.trim(),
        sourceType: body.sourceType,
        content: body.content,
        tags: body.tags?.trim() || "",
      },
    });

    await indexBrainEntry(entry.id, auth.organization.id, entry.content);

    await logAudit({
      organizationId: auth.organization.id,
      actorUserId: auth.user.id,
      actorName: auth.user.name,
      action: "BRAIN_DOCUMENT_ADDED",
      resourceType: "BRAIN_ENTRY",
      resourceId: entry.id,
      metadata: {
        title: entry.title,
        scope: entry.scope,
        folderPath: entry.folderPath,
        sourceType: entry.sourceType,
      },
    });

    return NextResponse.json({ ok: true, entry });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Erro ao salvar no Brain." },
      { status: 400 }
    );
  }
}

export async function DELETE(req: Request) {
  const auth = await getAuthContext();
  if (!auth) {
    return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  }
  const { searchParams } = new URL(req.url);
  const id = searchParams.get("id");
  if (!id) {
    return NextResponse.json({ error: "ID obrigatório." }, { status: 400 });
  }

  const deleted = await prisma.brainEntry.deleteMany({
    where: { id, organizationId: auth.organization.id },
  });
  if (deleted.count === 0) {
    return NextResponse.json({ error: "Documento não encontrado." }, { status: 404 });
  }

  await logAudit({
    organizationId: auth.organization.id,
    actorUserId: auth.user.id,
    actorName: auth.user.name,
    action: "BRAIN_DOCUMENT_DELETED",
    resourceType: "BRAIN_ENTRY",
    resourceId: id,
    severity: "SENSITIVE",
  });

  return NextResponse.json({ ok: true });
}
