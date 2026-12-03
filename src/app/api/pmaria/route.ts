import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getAuthContext } from "@/lib/auth";
import {
  ingestPmariaFiles,
  scanLocalPmariaDirectory,
} from "@/lib/pmaria-scanner";
import { logAudit } from "@/lib/audit";

const actionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("import_files"),
    structureId: z.string(),
    rootLabel: z.string().optional(),
    files: z
      .array(
        z.object({
          relativePath: z.string().min(1),
          content: z.string(),
          mimeType: z.string().optional(),
        })
      )
      .min(1),
  }),
  z.object({
    action: z.literal("scan_local_path"),
    structureId: z.string(),
    localPath: z.string().min(2),
  }),
  z.object({
    action: z.literal("update_structure"),
    structureId: z.string(),
    name: z.string().min(2).optional(),
    rootPathOrUrl: z.string().optional().nullable(),
    driveFolderId: z.string().optional().nullable(),
    folders: z.array(z.any()).optional(),
  }),
]);

export async function POST(req: Request) {
  const auth = await getAuthContext();
  if (!auth) {
    return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  }

  try {
    const body = actionSchema.parse(await req.json());

    if (body.action === "import_files") {
      const result = await ingestPmariaFiles({
        organizationId: auth.organization.id,
        userId: auth.user.id,
        userName: auth.user.name,
        structureId: body.structureId,
        sourceType: "BROWSER_IMPORT",
        rootPathOrUrl: body.rootLabel || "Pasta PMARIA importada via navegador",
        files: body.files,
      });
      return NextResponse.json({ ok: true, ...result });
    }

    if (body.action === "scan_local_path") {
      const { files } = scanLocalPmariaDirectory(body.localPath);
      if (files.length === 0) {
        return NextResponse.json(
          {
            error:
              "Nenhum arquivo legível (.md, .txt, .json, .csv, .yaml) foi encontrado nesta pasta.",
          },
          { status: 400 }
        );
      }

      const result = await ingestPmariaFiles({
        organizationId: auth.organization.id,
        userId: auth.user.id,
        userName: auth.user.name,
        structureId: body.structureId,
        sourceType: "LOCAL_SYNCED_FOLDER",
        rootPathOrUrl: body.localPath.trim(),
        files,
      });
      return NextResponse.json({ ok: true, ...result });
    }

    // update_structure
    const existing = await prisma.pmariaStructure.findFirst({
      where: {
        id: body.structureId,
        organizationId: auth.organization.id,
      },
    });
    if (!existing) {
      return NextResponse.json(
        { error: "Estrutura PMARIA não encontrada." },
        { status: 404 }
      );
    }
    if (existing.kind === "PERSONAL" && existing.ownerUserId !== auth.user.id) {
      return NextResponse.json(
        { error: "Sem permissão para alterar a PMARIA pessoal de outro usuário." },
        { status: 403 }
      );
    }

    const updated = await prisma.pmariaStructure.update({
      where: { id: existing.id },
      data: {
        name: body.name?.trim() || existing.name,
        rootPathOrUrl:
          body.rootPathOrUrl !== undefined
            ? body.rootPathOrUrl
            : existing.rootPathOrUrl,
        driveFolderId:
          body.driveFolderId !== undefined
            ? body.driveFolderId
            : existing.driveFolderId,
        ...(body.folders ? { foldersJson: JSON.stringify(body.folders) } : {}),
      },
    });

    if (existing.kind === "COMPANY") {
      await prisma.organization.update({
        where: { id: auth.organization.id },
        data: {
          driveRootFolderUrl: updated.rootPathOrUrl,
          driveRootFolderId: updated.driveFolderId,
          driveConnected: Boolean(updated.rootPathOrUrl || updated.driveFolderId),
          ...(body.folders
            ? { pmariaConfigJson: JSON.stringify(body.folders) }
            : {}),
        },
      });
    }

    await logAudit({
      organizationId: auth.organization.id,
      actorUserId: auth.user.id,
      actorName: auth.user.name,
      action: "PMARIA_STRUCTURE_UPDATED",
      resourceType: "PMARIA_STRUCTURE",
      resourceId: updated.id,
      metadata: { kind: updated.kind, name: updated.name },
    });

    return NextResponse.json({ ok: true, structure: updated });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Erro na leitura da PMARIA." },
      { status: 400 }
    );
  }
}
