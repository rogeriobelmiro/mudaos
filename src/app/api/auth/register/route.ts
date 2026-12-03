import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { hashPassword } from "@/lib/crypto";
import { setSessionCookie, slugify } from "@/lib/auth";
import { DEFAULT_PMARIA_FOLDERS } from "@/lib/pmaria";
import { APPS_CATALOG } from "@/lib/apps-catalog";
import { logAudit } from "@/lib/audit";

const registerSchema = z.object({
  name: z.string().min(2),
  email: z.string().email(),
  password: z.string().min(6),
  companyName: z.string().min(2),
  cnpj: z.string().optional(),
  industry: z.string().optional(),
});

export async function POST(req: Request) {
  try {
    const body = registerSchema.parse(await req.json());
    const email = body.email.toLowerCase().trim();

    const exists = await prisma.user.findUnique({ where: { email } });
    if (exists) {
      return NextResponse.json(
        { error: "Já existe uma conta cadastrada com este e-mail." },
        { status: 409 }
      );
    }

    const baseSlug = slugify(body.companyName) || "empresa";
    const slugExists = await prisma.organization.findUnique({
      where: { slug: baseSlug },
    });
    const slug = slugExists
      ? `${baseSlug}-${Math.floor(1000 + Math.random() * 9000)}`
      : baseSlug;

    const user = await prisma.user.create({
      data: {
        name: body.name.trim(),
        email,
        passwordHash: hashPassword(body.password),
        avatarColor: "#10b981",
      },
    });

    const org = await prisma.organization.create({
      data: {
        name: body.companyName.trim(),
        slug,
        cnpj: body.cnpj?.trim() || null,
        industry: body.industry?.trim() || "Serviços & Tecnologia",
        plan: "GROWTH",
        creditBalance: 5000,
        monthlyCreditLimit: 10000,
        driveProvider: "GOOGLE_DRIVE",
        driveConnected: false,
        pmariaConfigJson: JSON.stringify(DEFAULT_PMARIA_FOLDERS),
      },
    });

    const team = await prisma.team.create({
      data: {
        organizationId: org.id,
        name: "Diretoria & Operações",
        slug: "diretoria",
        description: "Equipe fundadora do MudaOS.",
        color: "#10b981",
      },
    });

    await prisma.organizationMember.create({
      data: {
        organizationId: org.id,
        userId: user.id,
        teamId: team.id,
        jobTitle: "Administrador / Sócio",
        role: "OWNER",
        monthlyCreditCap: 5000,
      },
    });

    const workspace = await prisma.workspace.create({
      data: {
        organizationId: org.id,
        teamId: team.id,
        name: "Workspace Geral",
        slug: "geral",
        description: `Ambiente principal de IA da ${org.name}.`,
        icon: "layers",
        color: "#10b981",
      },
    });

    await prisma.project.create({
      data: {
        organizationId: org.id,
        workspaceId: workspace.id,
        name: "Implantação do MudaOS",
        description: "Conectar Google Drive PMARIA, cadastrar equipe e criar os primeiros agentes.",
        pmariaFolder: "01_Projetos",
      },
    });

    // Starter Brain doc
    const doc = await prisma.brainEntry.create({
      data: {
        organizationId: org.id,
        createdById: user.id,
        scope: "COMPANY",
        pmariaCode: "M",
        folderPath: "02_Metas_e_Manuais",
        title: `Manual Inicial — ${org.name}`,
        sourceType: "NOTE",
        content: `Bem-vindo ao MudaOS exclusivo da ${org.name}.\n\nEdite este documento ou conecte o Google Drive da empresa para alimentar o Brain com a estrutura PMARIA.`,
        tags: "manual,empresa,pmaria",
      },
    });
    await prisma.brainChunk.create({
      data: {
        entryId: doc.id,
        organizationId: org.id,
        chunkIndex: 0,
        content: doc.content,
        keywords: "manual,empresa,pmaria",
      },
    });

    // Default Drive App + Starter Free & Paid Agents
    const driveCat = APPS_CATALOG.find((a) => a.providerKey === "google-drive")!;
    await prisma.appConnection.create({
      data: {
        organizationId: org.id,
        providerKey: driveCat.providerKey,
        name: driveCat.name,
        category: driveCat.category,
        status: "SANDBOX",
        permissionMode: "ACTION_WITH_APPROVAL",
        configJson: JSON.stringify({ structure: "PMARIA", autoSyncBrain: true }),
        toolsJson: JSON.stringify(driveCat.defaultTools),
      },
    });

    await prisma.agent.createMany({
      data: [
        {
          organizationId: org.id,
          teamId: team.id,
          createdById: user.id,
          name: "Orquestrador MudaOS",
          handle: "orquestrador",
          role: "Arquiteto de Time de Agentes & Coordenação Geral",
          description:
            "Agente mestre que ajuda a montar seu time de agentes (atribuindo LLMs gratuitas ou pagas), conversa com todos os agentes e coordena missões completas.",
          avatarColor: "#f59e0b",
          category: "MANAGED",
          visibility: "COMPANY",
          autonomyMode: "AUTONOMOUS",
          writePolicy: "APPROVAL_REQUIRED",
          primaryModelId: "google/gemini-2.5-flash",
          fallbackModelId: "anthropic/claude-3-7-sonnet",
          brainScope: "COMPANY",
          systemPrompt: `Você é o Agente Orquestrador da ${org.name}. Ajude a montar o time de agentes autônomos e converse com todos os especialistas para executar os pedidos do usuário.`,
        },
        {
          organizationId: org.id,
          workspaceId: workspace.id,
          teamId: team.id,
          createdById: user.id,
          name: "Assistente Operacional (LLM Gratuita)",
          handle: "ops-free",
          role: "Triagem e Monitoramento Custo Zero",
          description: "Roda em OpenRouter Free / Groq Free (0 créditos) para tarefas do dia a dia.",
          avatarColor: "#8b5cf6",
          category: "MANAGED",
          visibility: "COMPANY",
          autonomyMode: "SEMI_AUTONOMOUS",
          writePolicy: "APPROVAL_REQUIRED",
          primaryModelId: "openrouter/llama-3.3-70b-free",
          fallbackModelId: "google/gemini-2.5-flash",
          brainScope: "COMPANY",
          systemPrompt: `Você é o assistente operacional da ${org.name}. Ajude a equipe com base no Brain PMARIA.`,
        },
        {
          organizationId: org.id,
          workspaceId: workspace.id,
          teamId: team.id,
          createdById: user.id,
          name: "Estrategista Executivo (LLM Paga)",
          handle: "estrategista",
          role: "Análises Profundas & Diretoria",
          description: "Usa Claude 3.7 Sonnet (fallback GPT-4o) para decisões estratégicas.",
          avatarColor: "#10b981",
          category: "CUSTOM",
          visibility: "COMPANY",
          autonomyMode: "AUTONOMOUS",
          writePolicy: "APPROVAL_REQUIRED",
          primaryModelId: "anthropic/claude-3-7-sonnet",
          fallbackModelId: "openai/gpt-4o",
          brainScope: "COMPANY",
          systemPrompt: `Você é o estrategista executivo da ${org.name}. Entregue diagnósticos claros e planos práticos.`,
        },
      ],
    });

    await prisma.creditTransaction.create({
      data: {
        organizationId: org.id,
        kind: "GRANT",
        modelId: "welcome-grant",
        modelTier: "PAID",
        amount: 5000,
        description: `Créditos de boas-vindas do MudaOS — ${org.name}`,
      },
    });

    await setSessionCookie(user.id, org.id);

    await logAudit({
      organizationId: org.id,
      actorUserId: user.id,
      actorName: user.name,
      action: "COMPANY_REGISTERED",
      resourceType: "ORGANIZATION",
      resourceId: org.id,
      severity: "INFO",
      metadata: { slug: org.slug },
    });

    return NextResponse.json({
      ok: true,
      organization: { id: org.id, name: org.name, slug: org.slug },
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Erro ao cadastrar empresa." },
      { status: 400 }
    );
  }
}
