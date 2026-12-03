export interface AppCatalogEntry {
  providerKey: string;
  name: string;
  category:
    | "STORAGE"
    | "COMMUNICATION"
    | "CRM"
    | "DEV"
    | "PRODUCTIVITY"
    | "MCP"
    | "WEBHOOK";
  description: string;
  defaultTools: Array<{
    name: string;
    label: string;
    access: "READ" | "WRITE";
  }>;
  requiredVaultHint: string;
}

export const APPS_CATALOG: AppCatalogEntry[] = [
  {
    providerKey: "composio",
    name: "Composio (500+ Apps OAuth — padrão OpenMausBot)",
    category: "PRODUCTIVITY",
    description:
      "Gateway unificado OAuth para conectar Gmail, Slack, Notion, HubSpot, Linear, GitHub e Google Calendar com 1 única chave no Cofre.",
    defaultTools: [
      { name: "composio_list_actions", label: "Listar ações OAuth", access: "READ" },
      { name: "composio_execute_action", label: "Executar ação OAuth", access: "WRITE" },
    ],
    requiredVaultHint: "Composio Project API Key (salva no Cofre AES-256)",
  },
  {
    providerKey: "google-drive",
    name: "Google Drive (BYOS PMARIA)",
    category: "STORAGE",
    description:
      "Hospeda todos os arquivos da empresa na nuvem privada sob estrutura PMARIA com sincronização para o Brain.",
    defaultTools: [
      { name: "drive_list_pmaria", label: "Listar pastas PMARIA", access: "READ" },
      { name: "drive_read_doc", label: "Ler documento no Drive", access: "READ" },
      {
        name: "drive_save_report",
        label: "Salvar relatório na pasta 05_IA",
        access: "WRITE",
      },
    ],
    requiredVaultHint: "Token OAuth2 ou Service Account JSON do Google Drive",
  },
  {
    providerKey: "google-workspace",
    name: "Google Workspace (Gmail & Agenda)",
    category: "PRODUCTIVITY",
    description:
      "Lê e-mails, resume threads, consulta reuniões da agenda e cria rascunhos com aprovação.",
    defaultTools: [
      { name: "gmail_search", label: "Buscar e-mails", access: "READ" },
      { name: "calendar_list", label: "Consultar agenda", access: "READ" },
      { name: "gmail_send", label: "Enviar e-mail", access: "WRITE" },
    ],
    requiredVaultHint: "Google Workspace OAuth Token",
  },
  {
    providerKey: "whatsapp",
    name: "WhatsApp Business / Evolution API",
    category: "COMMUNICATION",
    description:
      "Permite que Vigias e Agentes enviem alertas em tempo real para gestores ou atendam leads.",
    defaultTools: [
      { name: "wa_list_alerts", label: "Ler mensagens recentes", access: "READ" },
      { name: "wa_send_alert", label: "Disparar alerta WhatsApp", access: "WRITE" },
    ],
    requiredVaultHint: "API Key + Endpoint da instância WhatsApp / Evolution",
  },
  {
    providerKey: "slack",
    name: "Slack Corporativo",
    category: "COMMUNICATION",
    description:
      "Monitora canais de operação/suporte e publica resumos executivos e alertas de Vigias.",
    defaultTools: [
      { name: "slack_read_channel", label: "Ler canal", access: "READ" },
      { name: "slack_post_message", label: "Publicar aviso", access: "WRITE" },
    ],
    requiredVaultHint: "Slack Bot Token (xoxb-...) ou Incoming Webhook",
  },
  {
    providerKey: "hubspot",
    name: "HubSpot CRM",
    category: "CRM",
    description:
      "Consulta funil de vendas, leads parados, Health Score e registra notas comerciais.",
    defaultTools: [
      { name: "crm_list_deals", label: "Listar negócios/pipeline", access: "READ" },
      { name: "crm_update_deal", label: "Atualizar negócio/nota", access: "WRITE" },
    ],
    requiredVaultHint: "HubSpot Private App Token",
  },
  {
    providerKey: "notion",
    name: "Notion",
    category: "PRODUCTIVITY",
    description:
      "Sincroniza wikis, atas de reunião e bases de projetos com o Brain da equipe.",
    defaultTools: [
      { name: "notion_search", label: "Pesquisar páginas", access: "READ" },
      { name: "notion_create_page", label: "Criar página/ata", access: "WRITE" },
    ],
    requiredVaultHint: "Notion Integration Secret (secret_...)",
  },
  {
    providerKey: "github",
    name: "GitHub",
    category: "DEV",
    description:
      "Lê PRs, issues, releases e gera relatórios técnicos de engenharia.",
    defaultTools: [
      { name: "gh_list_prs", label: "Listar Pull Requests", access: "READ" },
      { name: "gh_create_issue", label: "Abrir Issue", access: "WRITE" },
    ],
    requiredVaultHint: "GitHub Personal Access Token (ghp_...)",
  },
  {
    providerKey: "mcp-server",
    name: "Servidor MCP (Model Context Protocol)",
    category: "MCP",
    description:
      "Conecta bancos internos, ERPs e ferramentas proprietárias via protocolo padrão MCP.",
    defaultTools: [
      { name: "mcp_discover", label: "Descobrir tools MCP", access: "READ" },
      { name: "mcp_call_tool", label: "Executar tool MCP", access: "WRITE" },
    ],
    requiredVaultHint: "Bearer Token + URL SSE/HTTP do servidor MCP",
  },
  {
    providerKey: "webhook",
    name: "Webhook / API REST Customizada",
    category: "WEBHOOK",
    description:
      "Integra qualquer ERP, n8n, Make ou sistema interno da empresa via HTTP POST/GET.",
    defaultTools: [
      { name: "http_get", label: "Consultar endpoint GET", access: "READ" },
      { name: "http_post_webhook", label: "Disparar Webhook POST", access: "WRITE" },
    ],
    requiredVaultHint: "Header Authorization / Signing Secret",
  },
];
