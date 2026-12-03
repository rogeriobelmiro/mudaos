import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthContext } from "@/lib/auth";
import { MODEL_CATALOG } from "@/lib/models";
import { APPS_CATALOG } from "@/lib/apps-catalog";
import { parsePmariaConfig } from "@/lib/pmaria";
import { ensureUserPmariaStructures } from "@/lib/pmaria-scanner";
import { ensureBackgroundHeartbeat } from "@/lib/scheduler";

export async function GET() {
  const auth = await getAuthContext();
  if (!auth) {
    return NextResponse.json({ authenticated: false }, { status: 401 });
  }

  const orgId = auth.organization.id;
  ensureBackgroundHeartbeat();

  // Ensure both Company PMARIA and current user's private Personal PMARIA exist
  const { company: companyPmaria, personal: personalPmaria } =
    await ensureUserPmariaStructures({
      organizationId: orgId,
      organizationName: auth.organization.name,
      userId: auth.user.id,
      userName: auth.user.name,
      driveRootFolderId: auth.organization.driveRootFolderId,
      driveRootFolderUrl: auth.organization.driveRootFolderUrl,
      pmariaConfigJson: auth.organization.pmariaConfigJson,
    });

  // Ensure every company tenant always has the master @orquestrador agent (access to BOTH PMARIAs)
  await prisma.agent.upsert({
    where: {
      organizationId_handle: {
        organizationId: orgId,
        handle: "orquestrador",
      },
    },
    create: {
      organizationId: orgId,
      createdById: auth.user.id,
      name: "Orquestrador MudaOS",
      handle: "orquestrador",
      role: "Arquiteto de Time de Agentes & Coordenação Geral",
      description:
        "Agente mestre que lê todas as instruções da PMARIA existente, ajuda a montar seu time de agentes (LLMs gratuitas e pagas) e conversa com todos os agentes.",
      avatarColor: "#f59e0b",
      category: "MANAGED",
      visibility: "COMPANY",
      autonomyMode: "AUTONOMOUS",
      writePolicy: "APPROVAL_REQUIRED",
      primaryModelId: "google/gemini-2.5-flash",
      fallbackModelId: "anthropic/claude-3-7-sonnet",
      pmariaTarget: "BOTH",
      pmariaStructureId: companyPmaria.id,
      brainScope: "COMPANY",
      systemPrompt: `Você é o Agente Orquestrador da ${auth.organization.name}. Leia todas as instruções da estrutura PMARIA antes de construir a empresa agêntica, monte times de agentes especialistas sob demanda e converse com todos os agentes.`,
    },
    update: {},
  });

  const [
    userOrganizations,
    teams,
    members,
    workspaces,
    projects,
    brainEntries,
    agents,
    agentRuns,
    libraryItems,
    apps,
    workflows,
    workflowRuns,
    vaultSecrets,
    chatSessions,
    pendingApprovals,
    creditTransactions,
    auditLogs,
  ] = await Promise.all([
    prisma.organizationMember.findMany({
      where: { userId: auth.user.id },
      include: {
        organization: {
          select: { id: true, name: true, slug: true, plan: true, brandColor: true },
        },
      },
    }),
    prisma.team.findMany({
      where: { organizationId: orgId },
      orderBy: { createdAt: "asc" },
    }),
    prisma.organizationMember.findMany({
      where: { organizationId: orgId },
      include: {
        user: { select: { id: true, name: true, email: true, avatarColor: true } },
        team: { select: { id: true, name: true, color: true } },
      },
      orderBy: { createdAt: "asc" },
    }),
    prisma.workspace.findMany({
      where: { organizationId: orgId },
      orderBy: { createdAt: "asc" },
    }),
    prisma.project.findMany({
      where: { organizationId: orgId },
      orderBy: { updatedAt: "desc" },
    }),
    prisma.brainEntry.findMany({
      where: {
        organizationId: orgId,
        OR: [{ ownerUserId: null }, { ownerUserId: auth.user.id }],
      },
      orderBy: { updatedAt: "desc" },
      take: 160,
    }),
    prisma.agent.findMany({
      where: { organizationId: orgId },
      orderBy: [{ category: "asc" }, { createdAt: "asc" }],
    }),
    prisma.agentRun.findMany({
      where: { organizationId: orgId },
      include: {
        agent: { select: { id: true, name: true, handle: true, avatarColor: true } },
        steps: { orderBy: { stepOrder: "asc" } },
      },
      orderBy: { startedAt: "desc" },
      take: 30,
    }),
    prisma.skillLibraryItem.findMany({
      where: { organizationId: orgId },
      include: { team: { select: { id: true, name: true, color: true } } },
      orderBy: { usageCount: "desc" },
    }),
    prisma.appConnection.findMany({
      where: { organizationId: orgId },
      orderBy: { createdAt: "asc" },
    }),
    prisma.workflow.findMany({
      where: { organizationId: orgId },
      orderBy: { createdAt: "asc" },
    }),
    prisma.workflowRun.findMany({
      where: { organizationId: orgId },
      include: { workflow: { select: { id: true, name: true, kind: true } } },
      orderBy: { startedAt: "desc" },
      take: 30,
    }),
    prisma.vaultSecret.findMany({
      where: { organizationId: orgId },
      select: {
        id: true,
        name: true,
        keySlug: true,
        category: true,
        providerKey: true,
        maskedPreview: true,
        lastRotatedAt: true,
        lastUsedAt: true,
        createdAt: true,
      },
      orderBy: { createdAt: "desc" },
    }),
    prisma.chatSession.findMany({
      where: { organizationId: orgId },
      include: {
        messages: { orderBy: { createdAt: "asc" } },
      },
      orderBy: { updatedAt: "desc" },
      take: 30,
    }),
    prisma.pendingApproval.findMany({
      where: { organizationId: orgId },
      orderBy: { createdAt: "desc" },
      take: 30,
    }),
    prisma.creditTransaction.findMany({
      where: { organizationId: orgId },
      orderBy: { createdAt: "desc" },
      take: 50,
    }),
    prisma.auditLog.findMany({
      where: { organizationId: orgId },
      orderBy: { createdAt: "desc" },
      take: 80,
    }),
  ]);

  return NextResponse.json({
    authenticated: true,
    user: auth.user,
    organization: auth.organization,
    membership: auth.membership,
    userOrganizations: userOrganizations.map((m) => ({
      ...m.organization,
      role: m.role,
    })),
    pmariaFolders: parsePmariaConfig(companyPmaria.foldersJson),
    pmariaStructures: [companyPmaria, personalPmaria],
    teams,
    members,
    workspaces,
    projects,
    brainEntries,
    agents,
    agentRuns,
    libraryItems,
    apps,
    workflows,
    workflowRuns,
    vaultSecrets,
    chatSessions,
    pendingApprovals,
    creditTransactions,
    auditLogs,
    modelCatalog: MODEL_CATALOG,
    appsCatalog: APPS_CATALOG,
  });
}
