import { PrismaClient } from "@prisma/client";
import { hashPassword, encryptSecret } from "../src/lib/crypto";
import { DEFAULT_PMARIA_FOLDERS } from "../src/lib/pmaria";
import { APPS_CATALOG } from "../src/lib/apps-catalog";

const prisma = new PrismaClient();

async function main() {
  const existing = await prisma.organization.findUnique({
    where: { slug: "muda-labs" },
  });
  if (existing) {
    console.log("Seed já aplicado anteriormente (muda-labs).");
    return;
  }

  // 1. Users
  const founder = await prisma.user.create({
    data: {
      email: "admin@mudalabs.com",
      name: "Rogério Belmiro",
      passwordHash: hashPassword("mudaos123"),
      avatarColor: "#10b981",
    },
  });

  const headComercial = await prisma.user.create({
    data: {
      email: "camila@mudalabs.com",
      name: "Camila Duarte",
      passwordHash: hashPassword("mudaos123"),
      avatarColor: "#3b82f6",
    },
  });

  const opsAnalyst = await prisma.user.create({
    data: {
      email: "lucas@mudalabs.com",
      name: "Lucas Ferreira",
      passwordHash: hashPassword("mudaos123"),
      avatarColor: "#8b5cf6",
    },
  });

  // 2. Organization (Tenant isolado)
  const org = await prisma.organization.create({
    data: {
      name: "Muda Labs Tecnologia",
      slug: "muda-labs",
      cnpj: "42.819.304/0001-77",
      industry: "SaaS & Consultoria em IA",
      brandColor: "#10b981",
      plan: "ENTERPRISE",
      creditBalance: 8450,
      monthlyCreditLimit: 15000,
      privacyPolicy:
        "Todos os arquivos residem no Google Drive corporativo (estrutura PMARIA). Zero treinamento em LLMs externas. Escrita externa exige aprovação humana.",
      driveProvider: "GOOGLE_DRIVE",
      driveRootFolderId: "gdrive_muda_labs_root_pmaria",
      driveRootFolderUrl: "https://drive.google.com/drive/folders/muda-labs-pmaria",
      driveConnected: true,
      pmariaConfigJson: JSON.stringify(DEFAULT_PMARIA_FOLDERS),
    },
  });

  // 3. Teams
  const teamDiretoria = await prisma.team.create({
    data: {
      organizationId: org.id,
      name: "Diretoria & Estratégia",
      slug: "diretoria",
      description: "Liderança executiva, OKRs, finanças e governança.",
      color: "#10b981",
    },
  });

  const teamComercial = await prisma.team.create({
    data: {
      organizationId: org.id,
      name: "Comercial & Growth",
      slug: "comercial",
      description: "Pré-vendas, SDRs, pipeline CRM e campanhas de aquisição.",
      color: "#3b82f6",
    },
  });

  const teamOperacoes = await prisma.team.create({
    data: {
      organizationId: org.id,
      name: "Operações & CS",
      slug: "operacoes",
      description: "Onboarding, suporte ao cliente, SLAs e vigias operacionais.",
      color: "#8b5cf6",
    },
  });

  // 4. Organization Members
  await prisma.organizationMember.createMany({
    data: [
      {
        organizationId: org.id,
        userId: founder.id,
        teamId: teamDiretoria.id,
        jobTitle: "CEO / Fundador",
        role: "OWNER",
        monthlyCreditCap: 5000,
        creditsUsedThisMonth: 140,
      },
      {
        organizationId: org.id,
        userId: headComercial.id,
        teamId: teamComercial.id,
        jobTitle: "Head Comercial",
        role: "ADMIN",
        monthlyCreditCap: 3000,
        creditsUsedThisMonth: 92,
      },
      {
        organizationId: org.id,
        userId: opsAnalyst.id,
        teamId: teamOperacoes.id,
        jobTitle: "Coordenador de Operações",
        role: "MEMBER",
        monthlyCreditCap: 1500,
        creditsUsedThisMonth: 28,
      },
    ],
  });

  // 5. Workspaces
  const wsExecutivo = await prisma.workspace.create({
    data: {
      organizationId: org.id,
      teamId: teamDiretoria.id,
      name: "Comando Executivo",
      slug: "comando-executivo",
      description: "Decisões estratégicas, finanças, governança e conselho.",
      icon: "shield",
      color: "#10b981",
      systemPrompt:
        "Priorize objetividade executiva, métricas financeiras (MRR, churn, CAC/LTV) e riscos de governança.",
    },
  });

  const wsComercial = await prisma.workspace.create({
    data: {
      organizationId: org.id,
      teamId: teamComercial.id,
      name: "Máquina Comercial",
      slug: "maquina-comercial",
      description: "Prospecção B2B, propostas, CRM e acompanhamento de metas.",
      icon: "trending-up",
      color: "#3b82f6",
      systemPrompt:
        "Atue focado em conversão B2B, objeções de ticket alto e aderência ao playbook comercial da Muda Labs.",
    },
  });

  const wsOps = await prisma.workspace.create({
    data: {
      organizationId: org.id,
      teamId: teamOperacoes.id,
      name: "Operações & Vigias",
      slug: "operacoes-vigias",
      description: "Monitoramento 24/7 de SLAs, clientes e automações.",
      icon: "activity",
      color: "#8b5cf6",
      systemPrompt:
        "Foco em prevenção de churn, cumprimento de SLA e alertas acionáveis para o time.",
    },
  });

  // 6. Projects
  const projLancamento = await prisma.project.create({
    data: {
      organizationId: org.id,
      workspaceId: wsExecutivo.id,
      name: "Expansão B2B Q3 — MudaOS",
      description: "Meta de 40 empresas Enterprise operando no MudaOS até o final do trimestre.",
      status: "ACTIVE",
      pmariaFolder: "01_Projetos",
      instructions:
        "Cruzar sempre a meta de MRR com a capacidade do time de onboarding e privacidade via Google Drive PMARIA.",
    },
  });

  const projInbound = await prisma.project.create({
    data: {
      organizationId: org.id,
      workspaceId: wsComercial.id,
      name: "Playbook Outbound Enterprise",
      description: "Cadência de prospecção para diretores de operações e CEOs de PMEs.",
      status: "ACTIVE",
      pmariaFolder: "01_Projetos",
      instructions:
        "Usar linguagem executiva direta, destacando economia com LLMs gratuitas + governança do Cofre.",
    },
  });

  // 7. Brain Entries (3 Camadas + PMARIA)
  const brainSeeds = [
    {
      scope: "COMPANY",
      pmariaCode: "M",
      folderPath: "02_Metas_e_Manuais",
      title: "Manifesto, Cultura e OKRs 2026 — Muda Labs",
      sourceType: "GOOGLE_DRIVE",
      tags: "okrs,cultura,metas,icp",
      content:
        "Missão: entregar a cada PME seu próprio Sistema Operacional de IA privado e governável.\n\nOKR Q3 2026:\n- KR1: Atingir R$ 480.000 de MRR com churn mensal abaixo de 1,8%.\n- KR2: 100% dos clientes Enterprise operando com arquivos no próprio Google Drive (estrutura PMARIA).\n- KR3: Reduzir em 65% o gasto com APIs pagas usando LLMs gratuitas (OpenRouter Free, Groq, Ollama) nos agentes de triagem e vigias 24/7.\n\nICP: Empresas de 20 a 300 colaboradores com operação em CRM, WhatsApp, Google Workspace e ERP.",
    },
    {
      scope: "WORKSPACE",
      workspaceId: wsComercial.id,
      pmariaCode: "A",
      folderPath: "03_Areas",
      title: "Playbook Comercial B2B — Objeções e Precificação",
      sourceType: "GOOGLE_DRIVE",
      tags: "vendas,preco,objecoes,crm",
      content:
        "Planos MudaOS:\n- Starter: R$ 990/mês (até 10 colaboradores, 5.000 créditos inclusos + LLMs gratuitas ilimitadas).\n- Growth: R$ 2.490/mês (até 35 colaboradores, 15.000 créditos + Cofre + Apps/MCP).\n- Enterprise: R$ 5.900/mês (ilimitado, SSO, Google Drive BYOS PMARIA e Auditoria completa).\n\nPrincipal objeção de segurança: 'Meus dados vão treinar a IA?' -> Resposta: Não. Todos os documentos permanecem na nuvem Google Drive da própria empresa na estrutura PMARIA, segredos ficam criptografados em AES-256-GCM no Cofre e há trilha de auditoria imutável.",
    },
    {
      scope: "PROJECT",
      workspaceId: wsExecutivo.id,
      projectId: projLancamento.id,
      pmariaCode: "P",
      folderPath: "01_Projetos",
      title: "Plano de Expansão Q3 — Gargalos e Prioridades",
      sourceType: "NOTE",
      tags: "q3,expansao,onboarding,gargalos",
      content:
        "Status Atual da Expansão Q3:\n- 24 empresas ativas, 16 em fase de implantação.\n- Principal gargalo: tempo de configuração inicial das pastas PMARIA e das skills do time comercial (atualmente leva 4 dias; meta é reduzir para 2 horas usando Biblioteca Compartilhada).\n- Próximo marco: ativar Vigia de Health Score automático conectado ao HubSpot e WhatsApp dos gerentes de conta.",
    },
    {
      scope: "WORKSPACE",
      workspaceId: wsOps.id,
      pmariaCode: "R",
      folderPath: "04_Recursos_e_Rotinas",
      title: "Matriz de SLA e Critérios de Alerta de Churn",
      sourceType: "GOOGLE_DRIVE",
      tags: "sla,churn,suporte,vigia",
      content:
        "Critérios críticos para disparo de alerta imediato no WhatsApp/Slack:\n1. Ticket de cliente Enterprise sem primeira resposta há mais de 2 horas.\n2. Queda superior a 40% no uso semanal do workspace do cliente.\n3. Mais de 2 reclamações registradas no mesmo ciclo de 7 dias.\nAção padrão: o Vigia gera dossiê resumido com histórico do Brain e notifica o Coordenador de Operações pedindo aprovação antes de enviar mensagem ao cliente.",
    },
  ];

  for (const item of brainSeeds) {
    const entry = await prisma.brainEntry.create({
      data: {
        organizationId: org.id,
        workspaceId: item.workspaceId ?? null,
        projectId: item.projectId ?? null,
        createdById: founder.id,
        scope: item.scope,
        pmariaCode: item.pmariaCode,
        folderPath: item.folderPath,
        title: item.title,
        sourceType: item.sourceType,
        content: item.content,
        tags: item.tags,
      },
    });
    await prisma.brainChunk.create({
      data: {
        entryId: entry.id,
        organizationId: org.id,
        chunkIndex: 0,
        content: entry.content,
        keywords: item.tags,
      },
    });
  }

  // 8. Vault Secrets (Encrypted AES-256-GCM sample entries)
  const encDrive = encryptSecret("gdrive_oauth_sandbox_token_9481a2f8");
  const vaultDrive = await prisma.vaultSecret.create({
    data: {
      organizationId: org.id,
      createdById: founder.id,
      name: "Google Drive Corporativo (OAuth2 PMARIA)",
      keySlug: "google-drive-oauth-pmaria",
      category: "APP_OAUTH",
      providerKey: "google-drive",
      ...encDrive,
    },
  });

  const encWebhook = encryptSecret("whsec_mudaos_evolution_whatsapp_77c1");
  const vaultWa = await prisma.vaultSecret.create({
    data: {
      organizationId: org.id,
      createdById: founder.id,
      name: "WhatsApp Alertas (Evolution API)",
      keySlug: "whatsapp-evolution-token",
      category: "APP_OAUTH",
      providerKey: "whatsapp",
      ...encWebhook,
    },
  });

  // 9. App Connections
  const driveCatalog = APPS_CATALOG.find((a) => a.providerKey === "google-drive")!;
  const waCatalog = APPS_CATALOG.find((a) => a.providerKey === "whatsapp")!;
  const slackCatalog = APPS_CATALOG.find((a) => a.providerKey === "slack")!;
  const hubspotCatalog = APPS_CATALOG.find((a) => a.providerKey === "hubspot")!;
  const mcpCatalog = APPS_CATALOG.find((a) => a.providerKey === "mcp-server")!;

  const appDrive = await prisma.appConnection.create({
    data: {
      organizationId: org.id,
      providerKey: driveCatalog.providerKey,
      name: driveCatalog.name,
      category: driveCatalog.category,
      status: "CONNECTED",
      permissionMode: "ACTION_WITH_APPROVAL",
      vaultSecretId: vaultDrive.id,
      configJson: JSON.stringify({
        rootFolderId: "gdrive_muda_labs_root_pmaria",
        structure: "PMARIA",
        autoSyncBrain: true,
      }),
      toolsJson: JSON.stringify(driveCatalog.defaultTools),
      lastSyncedAt: new Date(),
    },
  });

  const appWa = await prisma.appConnection.create({
    data: {
      organizationId: org.id,
      providerKey: waCatalog.providerKey,
      name: waCatalog.name,
      category: waCatalog.category,
      status: "SANDBOX",
      permissionMode: "ACTION_WITH_APPROVAL",
      vaultSecretId: vaultWa.id,
      configJson: JSON.stringify({
        instance: "muda-labs-ops",
        alertGroup: "Diretoria & CS",
      }),
      toolsJson: JSON.stringify(waCatalog.defaultTools),
    },
  });

  const appHubspot = await prisma.appConnection.create({
    data: {
      organizationId: org.id,
      providerKey: hubspotCatalog.providerKey,
      name: hubspotCatalog.name,
      category: hubspotCatalog.category,
      status: "SANDBOX",
      permissionMode: "READ_ONLY",
      configJson: JSON.stringify({ pipeline: "Enterprise B2B" }),
      toolsJson: JSON.stringify(hubspotCatalog.defaultTools),
    },
  });

  await prisma.appConnection.createMany({
    data: [
      {
        organizationId: org.id,
        providerKey: slackCatalog.providerKey,
        name: slackCatalog.name,
        category: slackCatalog.category,
        status: "SANDBOX",
        permissionMode: "ACTION_WITH_APPROVAL",
        configJson: JSON.stringify({ defaultChannel: "#alertas-mudaos" }),
        toolsJson: JSON.stringify(slackCatalog.defaultTools),
      },
      {
        organizationId: org.id,
        providerKey: mcpCatalog.providerKey,
        name: "MCP ERP Interno (PostgreSQL Read-Only)",
        category: mcpCatalog.category,
        status: "SANDBOX",
        permissionMode: "READ_ONLY",
        configJson: JSON.stringify({ endpoint: "https://mcp.mudalabs.internal/sse" }),
        toolsJson: JSON.stringify(mcpCatalog.defaultTools),
      },
    ],
  });

  // 10. Shared Team Library (Skills, Playbooks, Routines)
  const skillExec = await prisma.skillLibraryItem.create({
    data: {
      organizationId: org.id,
      teamId: teamDiretoria.id,
      createdById: founder.id,
      kind: "SKILL",
      title: "Relatório Executivo em 1 Página (Formato Conselho)",
      slug: "relatorio-executivo-conselho",
      summary:
        "Padroniza qualquer análise em 4 blocos: Resumo de 3 linhas, KPIs, Riscos Críticos e Decisões Necessárias.",
      content:
        "Sempre estruture a resposta exatamente nestas 4 seções:\n1. Resumo Executivo (máximo 3 frases)\n2. Indicadores & Fatos (com fontes do Brain/Drive)\n3. Riscos e Gargalos\n4. Plano de Ação com Dono e Prazo.",
      tags: "diretoria,relatorio,padrao",
      visibility: "COMPANY",
      usageCount: 18,
    },
  });

  const skillComercial = await prisma.skillLibraryItem.create({
    data: {
      organizationId: org.id,
      teamId: teamComercial.id,
      createdById: headComercial.id,
      kind: "PLAYBOOK",
      title: "Diagnóstico SPIN + Proposta Enterprise",
      slug: "diagnostico-spin-enterprise",
      summary:
        "Guia para qualificação B2B, quebra de objeções de segurança/LGPD e montagem de proposta comercial.",
      content:
        "Ao montar abordagens ou propostas:\n- Destaque o isolamento de dados no Google Drive PMARIA.\n- Mostre a economia de até 65% combinando LLMs gratuitas em vigias e LLMs pagas em decisões.\n- Feche sempre com próximo passo de data/hora marcada.",
      tags: "comercial,vendas,spin,b2b",
      visibility: "TEAM",
      usageCount: 27,
    },
  });

  await prisma.skillLibraryItem.create({
    data: {
      organizationId: org.id,
      teamId: teamOperacoes.id,
      createdById: opsAnalyst.id,
      kind: "ROUTINE_TEMPLATE",
      title: "Rotina Matinal de Saúde da Operação (08h00)",
      slug: "rotina-matinal-operacao",
      summary:
        "Checklist diário executado por agente autônomo gratuito: verifica SLAs, churn e pendências do Drive.",
      content:
        "1. Ler matriz de SLA na pasta 04_Recursos_e_Rotinas.\n2. Checar alertas críticos de clientes Enterprise.\n3. Compilar boletim de 5 itens e solicitar aprovação para envio no WhatsApp da liderança.",
      tags: "operacoes,rotina,sla,vigia",
      visibility: "COMPANY",
      usageCount: 12,
    },
  });

  // 11. Autonomous Agents (Orchestrator + Managed + Custom, Free & Paid LLMs)
  await prisma.agent.create({
    data: {
      organizationId: org.id,
      teamId: teamDiretoria.id,
      createdById: founder.id,
      name: "Orquestrador MudaOS",
      handle: "orquestrador",
      role: "Arquiteto de Time de Agentes & Coordenação Geral",
      description:
        "Agente mestre que monta seu time de agentes (atribuindo LLMs gratuitas e pagas), conversa com todos os agentes e consolida respostas e missões.",
      avatarColor: "#f59e0b",
      category: "MANAGED",
      visibility: "COMPANY",
      autonomyMode: "AUTONOMOUS",
      writePolicy: "APPROVAL_REQUIRED",
      primaryModelId: "google/gemini-2.5-flash",
      fallbackModelId: "anthropic/claude-3-7-sonnet",
      brainScope: "COMPANY",
      systemPrompt:
        "Você é o Agente Orquestrador da Muda Labs. Ajude o usuário a montar e evoluir o time de agentes, delegue tarefas para @vigia-ops, @estrategista, @closer-b2b e @doc-reader, e coordene decisões complexas.",
      enabledAppIdsJson: JSON.stringify([appDrive.id]),
      enabledSkillIdsJson: JSON.stringify([skillExec.id]),
    },
  });

  const agentVigia = await prisma.agent.create({
    data: {
      organizationId: org.id,
      workspaceId: wsOps.id,
      teamId: teamOperacoes.id,
      createdById: founder.id,
      name: "Vigia de Operações & SLA",
      handle: "vigia-ops",
      role: "Monitoramento Proativo 24/7 (LLM Gratuita)",
      description:
        "Roda em LLM gratuita (0 créditos) monitorando SLAs, risco de churn e alertas no Brain/CRM com fallback automático.",
      avatarColor: "#8b5cf6",
      category: "CUSTOM",
      visibility: "COMPANY",
      autonomyMode: "SEMI_AUTONOMOUS",
      writePolicy: "APPROVAL_REQUIRED",
      primaryModelId: "openrouter/llama-3.3-70b-free",
      fallbackModelId: "groq/llama-3.3-70b-versatile",
      brainScope: "COMPANY",
      systemPrompt:
        "Você é o Vigia 24/7 da Muda Labs. Identifique riscos de SLA, queda de engajamento e gargalos operacionais. Classifique cada alerta em P0/P1/P2 e proponha ação imediata.",
      enabledAppIdsJson: JSON.stringify([appDrive.id, appWa.id]),
      enabledSkillIdsJson: JSON.stringify([skillExec.id]),
      scheduleCron: "0 */2 * * *",
    },
  });

  const agentCfo = await prisma.agent.create({
    data: {
      organizationId: org.id,
      workspaceId: wsExecutivo.id,
      teamId: teamDiretoria.id,
      createdById: founder.id,
      name: "Estrategista Executivo (Galt Conselho)",
      handle: "estrategista",
      role: "Análise Estratégica, OKRs e Finanças (LLM Paga)",
      description:
        "Usa Claude 3.7 Sonnet (fallback GPT-4o) para cruzar OKRs, MRR, margens e relatórios do Google Drive PMARIA.",
      avatarColor: "#10b981",
      category: "CUSTOM",
      visibility: "COMPANY",
      autonomyMode: "AUTONOMOUS",
      writePolicy: "AUTO_APPROVED",
      primaryModelId: "anthropic/claude-3-7-sonnet",
      fallbackModelId: "openai/gpt-4o",
      brainScope: "COMPANY",
      systemPrompt:
        "Você é o Estrategista da Diretoria. Entregue recomendações diretas embasadas em números dos OKRs e documentos do Brain PMARIA.",
      enabledAppIdsJson: JSON.stringify([appDrive.id]),
      enabledSkillIdsJson: JSON.stringify([skillExec.id]),
    },
  });

  await prisma.agent.create({
    data: {
      organizationId: org.id,
      workspaceId: wsComercial.id,
      teamId: teamComercial.id,
      createdById: headComercial.id,
      name: "SDR & Closer Enterprise (Grok Bot)",
      handle: "closer-b2b",
      role: "Prospecção, CRM e Propostas Comerciais",
      description:
        "Combina Grok 3 Mini (rápido e direto) com fallback em Gemini Flash Grátis, conectado ao HubSpot CRM e Playbook B2B.",
      avatarColor: "#3b82f6",
      category: "CUSTOM",
      visibility: "TEAM",
      autonomyMode: "COPILOT",
      writePolicy: "APPROVAL_REQUIRED",
      primaryModelId: "xai/grok-3-mini",
      fallbackModelId: "google/gemini-2.5-flash",
      brainScope: "WORKSPACE",
      systemPrompt:
        "Você é especialista em vendas B2B Enterprise. Crie cadências, respostas a objeções e rascunhos de proposta usando o Playbook Comercial.",
      enabledAppIdsJson: JSON.stringify([appHubspot.id, appDrive.id]),
      enabledSkillIdsJson: JSON.stringify([skillComercial.id]),
    },
  });

  await prisma.agent.create({
    data: {
      organizationId: org.id,
      createdById: founder.id,
      name: "Analista de Documentos PMARIA (Gerenciado)",
      handle: "doc-reader",
      role: "Agente Gerenciado de Leitura & Privacidade Local",
      description:
        "Agente nativo do MudaOS configurado para rodar em Gemini 2.5 Flash Grátis ou Ollama Local com custo zero.",
      avatarColor: "#f59e0b",
      category: "MANAGED",
      visibility: "COMPANY",
      autonomyMode: "COPILOT",
      writePolicy: "READ_ONLY",
      primaryModelId: "google/gemini-2.5-flash",
      fallbackModelId: "ollama/llama3.2",
      brainScope: "COMPANY",
      systemPrompt:
        "Extraia pontos-chave, tabelas, riscos e prazos de qualquer documento ou pasta PMARIA sem inventar dados.",
      enabledAppIdsJson: JSON.stringify([appDrive.id]),
      enabledSkillIdsJson: JSON.stringify([]),
    },
  });

  // 12. Workflows & Vigias
  await prisma.workflow.create({
    data: {
      organizationId: org.id,
      workspaceId: wsOps.id,
      teamId: teamOperacoes.id,
      createdById: founder.id,
      name: "Vigia 24/7 de Risco de Churn & SLA",
      description:
        "Monitora critérios de SLA no Brain PMARIA usando agente em LLM Gratuita e prepara alerta no WhatsApp.",
      kind: "VIGIA",
      visibility: "COMPANY",
      triggerType: "SCHEDULE",
      scheduleExpr: "A cada 2 horas (0 */2 * * *)",
      stepsJson: JSON.stringify([
        {
          id: "s1",
          type: "BRAIN_LOOKUP",
          title: "Consultar Matriz de SLA e Saúde de Contas",
          config: { query: "SLA churn alerta clientes Enterprise" },
        },
        {
          id: "s2",
          type: "RUN_AGENT",
          title: "Avaliar anomalias com @vigia-ops (LLM Gratuita)",
          config: {
            agentHandle: "vigia-ops",
            prompt:
              "Analise o status da operação e liste os 3 maiores riscos de SLA/churn agora.",
          },
        },
        {
          id: "s3",
          type: "APPROVAL",
          title: "Validação humana antes do disparo externo",
          config: { approverRole: "ADMIN" },
        },
        {
          id: "s4",
          type: "NOTIFY",
          title: "Enviar resumo acionável no WhatsApp da Diretoria",
          config: { providerKey: "whatsapp" },
        },
      ]),
    },
  });

  await prisma.workflow.create({
    data: {
      organizationId: org.id,
      workspaceId: wsExecutivo.id,
      teamId: teamDiretoria.id,
      createdById: founder.id,
      name: "Rotina Semanal de Briefing Executivo",
      description:
        "Compila OKRs, gargalos de Q3 e pipeline comercial em um relatório de 1 página salvo na pasta 05_IA.",
      kind: "ROUTINE",
      visibility: "COMPANY",
      triggerType: "SCHEDULE",
      scheduleExpr: "Segundas-feiras às 08h30",
      stepsJson: JSON.stringify([
        {
          id: "w1",
          type: "BRAIN_LOOKUP",
          title: "Coletar OKRs 2026 e gargalos do Q3",
          config: { query: "OKRs MRR expansão Q3 gargalos" },
        },
        {
          id: "w2",
          type: "RUN_AGENT",
          title: "Gerar briefing executivo com @estrategista",
          config: {
            agentHandle: "estrategista",
            prompt:
              "Gere o briefing executivo semanal com foco em MRR, onboarding PMARIA e redução de custo de IA.",
          },
        },
        {
          id: "w3",
          type: "APP_ACTION",
          title: "Arquivar na pasta 05_IA_Brain_e_Agentes do Google Drive",
          config: { providerKey: "google-drive" },
        },
      ]),
    },
  });

  // 13. Initial Chat Session
  const session = await prisma.chatSession.create({
    data: {
      organizationId: org.id,
      workspaceId: wsExecutivo.id,
      projectId: projLancamento.id,
      agentId: agentCfo.id,
      userId: founder.id,
      title: "Boas-vindas ao MudaOS — Diagnóstico Q3",
      modelId: "auto",
    },
  });

  await prisma.chatMessage.createMany({
    data: [
      {
        sessionId: session.id,
        role: "user",
        content:
          "Qual o principal gargalo da nossa expansão Q3 e como reduzir o custo de IA?",
      },
      {
        sessionId: session.id,
        role: "assistant",
        modelUsed: "anthropic/claude-3-7-sonnet",
        modelTier: "DEMO",
        agentHandle: "estrategista",
        creditsCharged: 0,
        sourcesJson: JSON.stringify([
          {
            title: "Plano de Expansão Q3 — Gargalos e Prioridades",
            folderPath: "01_Projetos",
            scope: "PROJECT",
          },
          {
            title: "Manifesto, Cultura e OKRs 2026 — Muda Labs",
            folderPath: "02_Metas_e_Manuais",
            scope: "COMPANY",
          },
        ]),
        content:
          "### Diagnóstico Executivo (baseado no Brain PMARIA)\n\n1. **Principal gargalo da Expansão Q3:** o tempo de implantação inicial das pastas PMARIA e skills comerciais está em **4 dias** (meta: reduzir para **2 horas** usando a **Biblioteca Compartilhada da Equipe**).\n2. **Redução de custo de IA (KR3 — meta de -65%):** mantenha o `@vigia-ops` e o `@doc-reader` rodando em **LLMs Gratuitas (`0 créditos`: OpenRouter Free / Groq / Gemini Flash / Ollama)** e reserve modelos pagos (**Claude 3.7 Sonnet / GPT-4o / Grok 3**) apenas para decisões executivas e fechamento Enterprise.",
      },
    ],
  });

  // 14. Seed Credit Ledger & Audit Logs
  await prisma.creditTransaction.createMany({
    data: [
      {
        organizationId: org.id,
        kind: "GRANT",
        modelId: "plan-enterprise",
        modelTier: "PAID",
        amount: 8500,
        description: "Créditos mensais do Plano Enterprise — Muda Labs",
      },
      {
        organizationId: org.id,
        userId: founder.id,
        workspaceId: wsExecutivo.id,
        agentId: agentCfo.id,
        kind: "AGENT_RUN",
        modelId: "anthropic/claude-3-7-sonnet",
        modelTier: "PAID",
        amount: -50,
        description: "Consumo consolidado — Estratégia Q3 (LLM Paga)",
      },
      {
        organizationId: org.id,
        userId: opsAnalyst.id,
        workspaceId: wsOps.id,
        agentId: agentVigia.id,
        kind: "AGENT_RUN",
        modelId: "openrouter/llama-3.3-70b-free",
        modelTier: "FREE",
        amount: 0,
        description: "14 ciclos de monitoramento do @vigia-ops (LLM Gratuita — 0 créditos)",
      },
    ],
  });

  await prisma.auditLog.createMany({
    data: [
      {
        organizationId: org.id,
        actorUserId: founder.id,
        actorName: founder.name,
        action: "TENANT_PROVISIONED",
        resourceType: "ORGANIZATION",
        resourceId: org.id,
        severity: "INFO",
        metadataJson: JSON.stringify({ slug: org.slug, driveStructure: "PMARIA" }),
      },
      {
        organizationId: org.id,
        actorUserId: founder.id,
        actorName: founder.name,
        action: "VAULT_SECRET_CREATED",
        resourceType: "VAULT",
        resourceId: vaultDrive.id,
        severity: "SENSITIVE",
        justification: "Provisionamento inicial do Google Drive Corporativo PMARIA",
        metadataJson: JSON.stringify({ keySlug: vaultDrive.keySlug }),
      },
      {
        organizationId: org.id,
        actorUserId: headComercial.id,
        actorName: headComercial.name,
        action: "LIBRARY_SKILL_SHARED",
        resourceType: "SKILL_LIBRARY",
        resourceId: skillComercial.id,
        severity: "INFO",
        metadataJson: JSON.stringify({ visibility: "TEAM", team: "Comercial & Growth" }),
      },
    ],
  });

  console.log("Seed do MudaOS concluído com sucesso! Login demo: admin@mudalabs.com / mudaos123");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
