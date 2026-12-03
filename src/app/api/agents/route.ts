import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getAuthContext, slugify } from "@/lib/auth";
import { logAudit } from "@/lib/audit";
import {
  ensureLinkedMausBotForAgent,
  getMausBotStatus,
  updateMausBotBot,
} from "@/lib/mausbot-bridge";

const agentSchema = z.object({
  id: z.string().optional(),
  name: z.string().min(2),
  handle: z.string().min(2),
  role: z.string().min(2),
  description: z.string().optional(),
  avatarColor: z.string().optional(),
  category: z.enum(["MANAGED", "CUSTOM"]).default("CUSTOM"),
  visibility: z.enum(["PRIVATE", "TEAM", "COMPANY"]).default("COMPANY"),
  autonomyMode: z.enum(["COPILOT", "SEMI_AUTONOMOUS", "AUTONOMOUS"]).default("AUTONOMOUS"),
  writePolicy: z.enum(["READ_ONLY", "APPROVAL_REQUIRED", "AUTO_APPROVED"]).default("APPROVAL_REQUIRED"),
  primaryModelId: z.string(),
  fallbackModelId: z.string().optional().nullable(),
  secondaryModelIds: z.array(z.string()).optional(),
  autoEconomyRouting: z.boolean().optional(),
  temperature: z.number().min(0).max(1.5).optional(),
  brainScope: z.enum(["COMPANY", "WORKSPACE", "PROJECT"]).default("COMPANY"),
  pmariaTarget: z.enum(["COMPANY", "PERSONAL", "BOTH"]).default("COMPANY"),
  pmariaStructureId: z.string().optional().nullable(),
  workspaceId: z.string().optional().nullable(),
  teamId: z.string().optional().nullable(),
  systemPrompt: z.string().min(4),
  enabledAppIds: z.array(z.string()).default([]),
  enabledSkillIds: z.array(z.string()).default([]),
  memoryMarkdown: z.string().optional(),
  executionEngine: z.enum(["MUDA_GATEWAY", "OPENMAUSBOT"]).optional(),
  mausbotId: z.string().optional().nullable(),
  mausbotComputer: z
    .enum(["none", "local", "vm", "cloud", "browser"])
    .optional()
    .nullable(),
  scheduleCron: z.string().optional().nullable(),
  heartbeatMinutes: z.number().int().min(1).max(10080).optional().nullable(),
});

export async function POST(req: Request) {
  const auth = await getAuthContext();
  if (!auth) {
    return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  }

  try {
    const body = agentSchema.parse(await req.json());
    const cleanHandle = slugify(body.handle.replace(/^@/, "")) || "agente";

    const normalizedSecondary = (
      body.secondaryModelIds ?? (body.fallbackModelId ? [body.fallbackModelId] : [])
    ).filter((id) => id && id !== body.primaryModelId);
    const firstFallback = normalizedSecondary[0] ?? null;

    if (body.id) {
      const existing = await prisma.agent.findFirst({
        where: { id: body.id, organizationId: auth.organization.id },
      });
      if (!existing) {
        return NextResponse.json({ error: "Agente não encontrado." }, { status: 404 });
      }

      // Preserve @orquestrador handle so system orchestration routing never breaks
      const nextHandle =
        existing.handle === "orquestrador" ? "orquestrador" : cleanHandle;

      const updated = await prisma.agent.update({
        where: { id: existing.id },
        data: {
          name: body.name.trim(),
          handle: nextHandle,
          role: body.role.trim(),
          description: body.description?.trim() || "",
          avatarColor: body.avatarColor || existing.avatarColor,
          visibility: body.visibility,
          autonomyMode: body.autonomyMode,
          writePolicy: body.writePolicy,
          primaryModelId: body.primaryModelId,
          fallbackModelId: firstFallback,
          secondaryModelIdsJson: JSON.stringify(normalizedSecondary),
          autoEconomyRouting:
            body.autoEconomyRouting ?? existing.autoEconomyRouting,
          temperature: body.temperature ?? existing.temperature,
          brainScope: body.brainScope,
          pmariaTarget: body.pmariaTarget,
          pmariaStructureId: body.pmariaStructureId || null,
          workspaceId: body.workspaceId || null,
          teamId: body.teamId || null,
          systemPrompt: body.systemPrompt,
          enabledAppIdsJson: JSON.stringify(body.enabledAppIds),
          enabledSkillIdsJson: JSON.stringify(body.enabledSkillIds),
          ...(body.memoryMarkdown !== undefined
            ? { memoryMarkdown: body.memoryMarkdown }
            : {}),
          ...(body.executionEngine !== undefined
            ? { executionEngine: body.executionEngine }
            : {}),
          ...(body.mausbotId !== undefined
            ? { mausbotId: body.mausbotId || null }
            : {}),
          ...(body.mausbotComputer !== undefined
            ? { mausbotComputer: body.mausbotComputer || null }
            : {}),
          scheduleCron: body.scheduleCron || null,
          heartbeatMinutes: body.heartbeatMinutes ?? null,
        },
      });

      await logAudit({
        organizationId: auth.organization.id,
        actorUserId: auth.user.id,
        actorName: auth.user.name,
        action: "AGENT_UPDATED",
        resourceType: "AGENT",
        resourceId: updated.id,
        metadata: {
          handle: updated.handle,
          primaryModelId: updated.primaryModelId,
          secondaryModelIds: normalizedSecondary,
          autoEconomyRouting: updated.autoEconomyRouting,
          autonomyMode: updated.autonomyMode,
        },
      });

      // Sync to OpenMausBot Harness if engine is OPENMAUSBOT and Harness is online
      if (updated.executionEngine === "OPENMAUSBOT") {
        try {
          const mb = await getMausBotStatus();
          if (mb.harnessOnline) {
            const linked = await ensureLinkedMausBotForAgent(updated);
            if (linked && !linked.created) {
              await updateMausBotBot({
                botId: linked.botId,
                name: updated.name,
                instructions: `[Agente MudaOS @${updated.handle} — ${updated.role}]\n\n${updated.systemPrompt}`,
                computer: updated.mausbotComputer,
              });
            }
          }
        } catch {
          // keep agent update resilient if Harness is offline
        }
      }

      return NextResponse.json({ ok: true, agent: updated });
    }

    const exists = await prisma.agent.findUnique({
      where: {
        organizationId_handle: {
          organizationId: auth.organization.id,
          handle: cleanHandle,
        },
      },
    });
    const finalHandle = exists
      ? `${cleanHandle}-${Date.now().toString().slice(-3)}`
      : cleanHandle;

    const created = await prisma.agent.create({
      data: {
        organizationId: auth.organization.id,
        workspaceId: body.workspaceId || null,
        teamId: body.teamId || null,
        createdById: auth.user.id,
        name: body.name.trim(),
        handle: finalHandle,
        role: body.role.trim(),
        description: body.description?.trim() || "",
        avatarColor: body.avatarColor || "#10b981",
        category: body.category,
        visibility: body.visibility,
        autonomyMode: body.autonomyMode,
        writePolicy: body.writePolicy,
        primaryModelId: body.primaryModelId,
        fallbackModelId: firstFallback,
        secondaryModelIdsJson: JSON.stringify(normalizedSecondary),
        autoEconomyRouting: body.autoEconomyRouting ?? true,
        temperature: body.temperature ?? 0.4,
        brainScope: body.brainScope,
        pmariaTarget: body.pmariaTarget,
        pmariaStructureId: body.pmariaStructureId || null,
        systemPrompt: body.systemPrompt,
        enabledAppIdsJson: JSON.stringify(body.enabledAppIds),
        enabledSkillIdsJson: JSON.stringify(body.enabledSkillIds),
        memoryMarkdown: body.memoryMarkdown || "",
        executionEngine: body.executionEngine ?? "MUDA_GATEWAY",
        mausbotId: body.mausbotId || null,
        mausbotComputer: body.mausbotComputer || null,
        scheduleCron: body.scheduleCron || null,
        heartbeatMinutes: body.heartbeatMinutes ?? null,
      },
    });

    await logAudit({
      organizationId: auth.organization.id,
      actorUserId: auth.user.id,
      actorName: auth.user.name,
      action: "AGENT_CREATED",
      resourceType: "AGENT",
      resourceId: created.id,
      metadata: {
        handle: created.handle,
        primaryModelId: created.primaryModelId,
        fallbackModelId: created.fallbackModelId,
      },
    });

    if (created.executionEngine === "OPENMAUSBOT") {
      try {
        const mb = await getMausBotStatus();
        if (mb.harnessOnline) {
          await ensureLinkedMausBotForAgent(created);
        }
      } catch {
        // keep agent creation resilient if Harness is offline
      }
    }

    return NextResponse.json({ ok: true, agent: created });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Erro ao salvar agente." },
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
  if (!id) {
    return NextResponse.json({ error: "ID obrigatório." }, { status: 400 });
  }

  await prisma.agent.deleteMany({
    where: { id, organizationId: auth.organization.id },
  });

  await logAudit({
    organizationId: auth.organization.id,
    actorUserId: auth.user.id,
    actorName: auth.user.name,
    action: "AGENT_DELETED",
    resourceType: "AGENT",
    resourceId: id,
    severity: "SENSITIVE",
  });

  return NextResponse.json({ ok: true });
}
