import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getAuthContext, isAdminRole, slugify } from "@/lib/auth";
import { decryptSecret, encryptSecret } from "@/lib/crypto";
import { logAudit } from "@/lib/audit";

const createSecretSchema = z.object({
  action: z.enum(["create", "reveal"]).default("create"),
  name: z.string().min(2).optional(),
  category: z
    .enum(["LLM_PROVIDER", "APP_OAUTH", "WEBHOOK", "MCP", "CORPORATE"])
    .default("LLM_PROVIDER"),
  providerKey: z.string().optional().nullable(),
  plainValue: z.string().min(3).optional(),
  secretId: z.string().optional(),
  justification: z.string().optional(),
});

export async function POST(req: Request) {
  const auth = await getAuthContext();
  if (!auth) {
    return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  }
  if (!isAdminRole(auth.membership.role)) {
    return NextResponse.json(
      { error: "Apenas OWNER ou ADMIN podem gerenciar o Cofre." },
      { status: 403 }
    );
  }

  try {
    const body = createSecretSchema.parse(await req.json());

    // Audited Break-Glass Reveal (requires mandatory justification, logged as CRITICAL)
    if (body.action === "reveal") {
      if (!body.secretId || !body.justification || body.justification.trim().length < 8) {
        return NextResponse.json(
          {
            error:
              "Justificativa formal obrigatória (mínimo 8 caracteres) para abertura auditada de segredo no Cofre.",
          },
          { status: 400 }
        );
      }

      const secret = await prisma.vaultSecret.findFirst({
        where: { id: body.secretId, organizationId: auth.organization.id },
      });
      if (!secret) {
        return NextResponse.json({ error: "Segredo não encontrado." }, { status: 404 });
      }

      const plainValue = decryptSecret(
        secret.encryptedValue,
        secret.iv,
        secret.authTag
      );

      await logAudit({
        organizationId: auth.organization.id,
        actorUserId: auth.user.id,
        actorName: auth.user.name,
        action: "VAULT_BREAK_GLASS_REVEAL",
        resourceType: "VAULT",
        resourceId: secret.id,
        severity: "CRITICAL",
        justification: body.justification.trim(),
        metadata: { keySlug: secret.keySlug, category: secret.category },
      });

      return NextResponse.json({ ok: true, plainValue });
    }

    if (!body.name || !body.plainValue) {
      return NextResponse.json(
        { error: "Informe o nome e o valor do segredo." },
        { status: 400 }
      );
    }

    const baseSlug = slugify(body.name) || "segredo";
    const enc = encryptSecret(body.plainValue.trim());

    const existing = await prisma.vaultSecret.findUnique({
      where: {
        organizationId_keySlug: {
          organizationId: auth.organization.id,
          keySlug: baseSlug,
        },
      },
    });

    if (existing) {
      const rotated = await prisma.vaultSecret.update({
        where: { id: existing.id },
        data: {
          ...enc,
          category: body.category,
          providerKey: body.providerKey || null,
          lastRotatedAt: new Date(),
        },
        select: {
          id: true,
          name: true,
          keySlug: true,
          category: true,
          providerKey: true,
          maskedPreview: true,
          lastRotatedAt: true,
        },
      });

      await logAudit({
        organizationId: auth.organization.id,
        actorUserId: auth.user.id,
        actorName: auth.user.name,
        action: "VAULT_SECRET_ROTATED",
        resourceType: "VAULT",
        resourceId: rotated.id,
        severity: "SENSITIVE",
        justification: body.justification || "Rotação de credencial no Cofre",
        metadata: { keySlug: rotated.keySlug, providerKey: rotated.providerKey },
      });

      return NextResponse.json({ ok: true, secret: rotated });
    }

    const created = await prisma.vaultSecret.create({
      data: {
        organizationId: auth.organization.id,
        createdById: auth.user.id,
        name: body.name.trim(),
        keySlug: baseSlug,
        category: body.category,
        providerKey: body.providerKey || null,
        ...enc,
      },
      select: {
        id: true,
        name: true,
        keySlug: true,
        category: true,
        providerKey: true,
        maskedPreview: true,
        lastRotatedAt: true,
      },
    });

    await logAudit({
      organizationId: auth.organization.id,
      actorUserId: auth.user.id,
      actorName: auth.user.name,
      action: "VAULT_SECRET_CREATED",
      resourceType: "VAULT",
      resourceId: created.id,
      severity: "SENSITIVE",
      justification: body.justification || "Cadastro seguro AES-256-GCM",
      metadata: { keySlug: created.keySlug, providerKey: created.providerKey },
    });

    return NextResponse.json({ ok: true, secret: created });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Erro no Cofre." },
      { status: 400 }
    );
  }
}

export async function DELETE(req: Request) {
  const auth = await getAuthContext();
  if (!auth) {
    return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  }
  if (!isAdminRole(auth.membership.role)) {
    return NextResponse.json({ error: "Acesso negado." }, { status: 403 });
  }
  const id = new URL(req.url).searchParams.get("id");
  if (!id) return NextResponse.json({ error: "ID obrigatório." }, { status: 400 });

  await prisma.vaultSecret.deleteMany({
    where: { id, organizationId: auth.organization.id },
  });

  await logAudit({
    organizationId: auth.organization.id,
    actorUserId: auth.user.id,
    actorName: auth.user.name,
    action: "VAULT_SECRET_REVOKED",
    resourceType: "VAULT",
    resourceId: id,
    severity: "CRITICAL",
  });

  return NextResponse.json({ ok: true });
}
