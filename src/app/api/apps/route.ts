import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getAuthContext } from "@/lib/auth";
import { APPS_CATALOG } from "@/lib/apps-catalog";
import { logAudit } from "@/lib/audit";

const appSchema = z.object({
  id: z.string().optional(),
  providerKey: z.string(),
  name: z.string().min(2),
  permissionMode: z
    .enum(["READ_ONLY", "ACTION_WITH_APPROVAL", "FULL_AUTO"])
    .default("ACTION_WITH_APPROVAL"),
  status: z.enum(["CONNECTED", "SANDBOX", "DISCONNECTED"]).default("CONNECTED"),
  vaultSecretId: z.string().optional().nullable(),
  endpointOrFolder: z.string().optional(),
});

export async function POST(req: Request) {
  const auth = await getAuthContext();
  if (!auth) {
    return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  }

  try {
    const body = appSchema.parse(await req.json());
    const catalogItem = APPS_CATALOG.find((a) => a.providerKey === body.providerKey);

    const configObj: Record<string, string> = {};
    if (body.endpointOrFolder?.trim()) {
      configObj.target = body.endpointOrFolder.trim();
    }

    if (body.id) {
      const updated = await prisma.appConnection.updateMany({
        where: { id: body.id, organizationId: auth.organization.id },
        data: {
          name: body.name.trim(),
          permissionMode: body.permissionMode,
          status: body.status,
          vaultSecretId: body.vaultSecretId || null,
          configJson: JSON.stringify(configObj),
          lastSyncedAt: new Date(),
        },
      });
      if (updated.count === 0) {
        return NextResponse.json({ error: "App não encontrado." }, { status: 404 });
      }
      await logAudit({
        organizationId: auth.organization.id,
        actorUserId: auth.user.id,
        actorName: auth.user.name,
        action: "APP_CONNECTION_UPDATED",
        resourceType: "APP_CONNECTION",
        resourceId: body.id,
        severity: "SENSITIVE",
        metadata: {
          providerKey: body.providerKey,
          permissionMode: body.permissionMode,
          status: body.status,
        },
      });
      return NextResponse.json({ ok: true });
    }

    const conn = await prisma.appConnection.create({
      data: {
        organizationId: auth.organization.id,
        providerKey: body.providerKey,
        name: body.name.trim(),
        category: catalogItem?.category ?? "WEBHOOK",
        status: body.status,
        permissionMode: body.permissionMode,
        vaultSecretId: body.vaultSecretId || null,
        configJson: JSON.stringify(configObj),
        toolsJson: JSON.stringify(catalogItem?.defaultTools ?? []),
        lastSyncedAt: new Date(),
      },
    });

    await logAudit({
      organizationId: auth.organization.id,
      actorUserId: auth.user.id,
      actorName: auth.user.name,
      action: "APP_CONNECTED",
      resourceType: "APP_CONNECTION",
      resourceId: conn.id,
      severity: "SENSITIVE",
      metadata: {
        providerKey: conn.providerKey,
        permissionMode: conn.permissionMode,
      },
    });

    return NextResponse.json({ ok: true, app: conn });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Erro ao conectar app." },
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

  await prisma.appConnection.deleteMany({
    where: { id, organizationId: auth.organization.id },
  });

  await logAudit({
    organizationId: auth.organization.id,
    actorUserId: auth.user.id,
    actorName: auth.user.name,
    action: "APP_DISCONNECTED",
    resourceType: "APP_CONNECTION",
    resourceId: id,
    severity: "SENSITIVE",
  });

  return NextResponse.json({ ok: true });
}
