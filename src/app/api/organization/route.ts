import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getAuthContext, isAdminRole, slugify } from "@/lib/auth";
import { hashPassword } from "@/lib/crypto";
import { logAudit, recordCreditUsage } from "@/lib/audit";

const actionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("update_company"),
    name: z.string().min(2),
    cnpj: z.string().optional().nullable(),
    industry: z.string().optional(),
    privacyPolicy: z.string().optional(),
    driveRootFolderUrl: z.string().optional().nullable(),
    driveRootFolderId: z.string().optional().nullable(),
    driveConnected: z.boolean().optional(),
    pmariaFolders: z.array(z.any()).optional(),
  }),
  z.object({
    action: z.literal("create_team"),
    name: z.string().min(2),
    description: z.string().optional(),
    color: z.string().optional(),
  }),
  z.object({
    action: z.literal("add_member"),
    name: z.string().min(2),
    email: z.string().email(),
    password: z.string().min(6).optional(),
    jobTitle: z.string().min(2),
    role: z.enum(["OWNER", "ADMIN", "MANAGER", "MEMBER", "VIEWER"]).default("MEMBER"),
    teamId: z.string().optional().nullable(),
    monthlyCreditCap: z.number().int().min(0).optional().nullable(),
  }),
  z.object({
    action: z.literal("topup_credits"),
    amount: z.number().int().min(100).max(1000000),
    note: z.string().optional(),
  }),
]);

export async function POST(req: Request) {
  const auth = await getAuthContext();
  if (!auth) {
    return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  }
  if (!isAdminRole(auth.membership.role)) {
    return NextResponse.json(
      { error: "Apenas OWNER ou ADMIN podem alterar dados da empresa e equipe." },
      { status: 403 }
    );
  }

  try {
    const body = actionSchema.parse(await req.json());
    const orgId = auth.organization.id;

    if (body.action === "update_company") {
      const updated = await prisma.organization.update({
        where: { id: orgId },
        data: {
          name: body.name.trim(),
          cnpj: body.cnpj ?? null,
          industry: body.industry || auth.organization.industry,
          privacyPolicy: body.privacyPolicy || auth.organization.privacyPolicy,
          driveRootFolderUrl:
            body.driveRootFolderUrl !== undefined
              ? body.driveRootFolderUrl
              : auth.organization.driveRootFolderUrl,
          driveRootFolderId:
            body.driveRootFolderId !== undefined
              ? body.driveRootFolderId
              : auth.organization.driveRootFolderId,
          driveConnected:
            body.driveConnected !== undefined
              ? body.driveConnected
              : auth.organization.driveConnected,
          ...(body.pmariaFolders
            ? { pmariaConfigJson: JSON.stringify(body.pmariaFolders) }
            : {}),
        },
      });

      await logAudit({
        organizationId: orgId,
        actorUserId: auth.user.id,
        actorName: auth.user.name,
        action: "COMPANY_SETTINGS_UPDATED",
        resourceType: "ORGANIZATION",
        resourceId: orgId,
        severity: "SENSITIVE",
        metadata: {
          name: updated.name,
          driveConnected: updated.driveConnected,
        },
      });

      return NextResponse.json({ ok: true, organization: updated });
    }

    if (body.action === "create_team") {
      const baseSlug = slugify(body.name) || "time";
      const exists = await prisma.team.findUnique({
        where: { organizationId_slug: { organizationId: orgId, slug: baseSlug } },
      });
      const slug = exists ? `${baseSlug}-${Date.now().toString().slice(-3)}` : baseSlug;

      const team = await prisma.team.create({
        data: {
          organizationId: orgId,
          name: body.name.trim(),
          slug,
          description: body.description?.trim() || "",
          color: body.color || "#3b82f6",
        },
      });

      await logAudit({
        organizationId: orgId,
        actorUserId: auth.user.id,
        actorName: auth.user.name,
        action: "TEAM_CREATED",
        resourceType: "TEAM",
        resourceId: team.id,
        metadata: { name: team.name },
      });

      return NextResponse.json({ ok: true, team });
    }

    if (body.action === "add_member") {
      const email = body.email.toLowerCase().trim();
      let user = await prisma.user.findUnique({ where: { email } });
      if (!user) {
        user = await prisma.user.create({
          data: {
            email,
            name: body.name.trim(),
            passwordHash: hashPassword(body.password || "mudaos123"),
            avatarColor: "#3b82f6",
          },
        });
      }

      const member = await prisma.organizationMember.upsert({
        where: {
          organizationId_userId: { organizationId: orgId, userId: user.id },
        },
        create: {
          organizationId: orgId,
          userId: user.id,
          teamId: body.teamId || null,
          jobTitle: body.jobTitle.trim(),
          role: body.role,
          monthlyCreditCap: body.monthlyCreditCap ?? 2000,
        },
        update: {
          teamId: body.teamId || null,
          jobTitle: body.jobTitle.trim(),
          role: body.role,
          monthlyCreditCap: body.monthlyCreditCap ?? 2000,
        },
      });

      await logAudit({
        organizationId: orgId,
        actorUserId: auth.user.id,
        actorName: auth.user.name,
        action: "MEMBER_ADDED_OR_UPDATED",
        resourceType: "MEMBER",
        resourceId: member.id,
        severity: "SENSITIVE",
        metadata: { email, role: body.role, jobTitle: body.jobTitle },
      });

      return NextResponse.json({ ok: true, member });
    }

    // topup_credits
    await recordCreditUsage({
      organizationId: orgId,
      userId: auth.user.id,
      kind: "GRANT",
      modelId: "manual-topup",
      modelTier: "PAID",
      credits: body.amount,
      description: body.note?.trim() || `Recarga administrativa (+${body.amount} créditos)`,
    });

    await logAudit({
      organizationId: orgId,
      actorUserId: auth.user.id,
      actorName: auth.user.name,
      action: "CREDITS_TOPPED_UP",
      resourceType: "BILLING",
      severity: "SENSITIVE",
      metadata: { amount: body.amount },
    });

    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Erro ao atualizar organização." },
      { status: 400 }
    );
  }
}
