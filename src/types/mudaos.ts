import type { ModelSpec } from "@/lib/models";
import type { AppCatalogEntry } from "@/lib/apps-catalog";
import type { PmariaFolder } from "@/lib/pmaria";

export type NavSection =
  | "chat"
  | "projects"
  | "brain"
  | "agents"
  | "mausbot"
  | "workflows"
  | "library"
  | "apps"
  | "vault"
  | "company"
  | "audit";

export interface BootstrapData {
  authenticated: true;
  user: {
    id: string;
    name: string;
    email: string;
    avatarColor: string;
  };
  organization: {
    id: string;
    name: string;
    slug: string;
    cnpj: string | null;
    industry: string;
    brandColor: string;
    plan: string;
    creditBalance: number;
    monthlyCreditLimit: number;
    privacyPolicy: string;
    driveProvider: string;
    driveRootFolderId: string | null;
    driveRootFolderUrl: string | null;
    driveConnected: boolean;
    pmariaConfigJson: string;
  };
  membership: {
    id: string;
    role: string;
    jobTitle: string;
    teamId: string | null;
    monthlyCreditCap: number | null;
    creditsUsedThisMonth: number;
  };
  userOrganizations: Array<{
    id: string;
    name: string;
    slug: string;
    plan: string;
    brandColor: string;
    role: string;
  }>;
  pmariaFolders: PmariaFolder[];
  pmariaStructures: Array<{
    id: string;
    kind: "COMPANY" | "PERSONAL" | string;
    ownerUserId: string | null;
    name: string;
    sourceType: string;
    rootPathOrUrl: string | null;
    driveFolderId: string | null;
    foldersJson: string;
    instructionSummary: string;
    importedFileCount: number;
    lastScannedAt: string | null;
  }>;
  teams: Array<{
    id: string;
    name: string;
    slug: string;
    description: string;
    color: string;
  }>;
  members: Array<{
    id: string;
    role: string;
    jobTitle: string;
    teamId: string | null;
    monthlyCreditCap: number | null;
    creditsUsedThisMonth: number;
    user: { id: string; name: string; email: string; avatarColor: string };
    team: { id: string; name: string; color: string } | null;
  }>;
  workspaces: Array<{
    id: string;
    teamId: string | null;
    name: string;
    slug: string;
    description: string;
    icon: string;
    color: string;
    systemPrompt: string;
  }>;
  projects: Array<{
    id: string;
    workspaceId: string;
    name: string;
    description: string;
    status: string;
    instructions: string;
    pmariaFolder: string;
    updatedAt: string;
  }>;
  brainEntries: Array<{
    id: string;
    pmariaStructureId: string | null;
    ownerUserId: string | null;
    workspaceId: string | null;
    projectId: string | null;
    scope: string;
    pmariaCode: string;
    folderPath: string;
    relativePath: string | null;
    title: string;
    sourceType: string;
    content: string;
    tags: string;
    updatedAt: string;
  }>;
  agents: Array<{
    id: string;
    workspaceId: string | null;
    teamId: string | null;
    name: string;
    handle: string;
    role: string;
    description: string;
    avatarColor: string;
    category: string;
    visibility: string;
    autonomyMode: string;
    writePolicy: string;
    primaryModelId: string;
    fallbackModelId: string | null;
    secondaryModelIdsJson: string;
    autoEconomyRouting: boolean;
    temperature: number;
    brainScope: string;
    pmariaTarget: string;
    pmariaStructureId: string | null;
    systemPrompt: string;
    enabledAppIdsJson: string;
    enabledSkillIdsJson: string;
    memoryMarkdown: string;
    executionEngine?: string;
    mausbotId?: string | null;
    mausbotComputer?: string | null;
    scheduleCron: string | null;
    heartbeatMinutes: number | null;
    lastHeartbeatAt: string | null;
    isActive: boolean;
  }>;
  agentRuns: Array<{
    id: string;
    agentId: string;
    objective: string;
    status: string;
    modelUsed: string;
    modelTier: string;
    creditsCharged: number;
    outputSummary: string;
    pendingActionJson: string | null;
    startedAt: string;
    completedAt: string | null;
    agent: { id: string; name: string; handle: string; avatarColor: string };
    steps: Array<{
      id: string;
      stepOrder: number;
      stepType: string;
      title: string;
      detail: string;
      status: string;
      createdAt: string;
    }>;
  }>;
  libraryItems: Array<{
    id: string;
    teamId: string | null;
    kind: string;
    title: string;
    slug: string;
    summary: string;
    content: string;
    tags: string;
    visibility: string;
    usageCount: number;
    team: { id: string; name: string; color: string } | null;
  }>;
  apps: Array<{
    id: string;
    providerKey: string;
    name: string;
    category: string;
    status: string;
    permissionMode: string;
    configJson: string;
    vaultSecretId: string | null;
    toolsJson: string;
    lastSyncedAt: string | null;
  }>;
  workflows: Array<{
    id: string;
    workspaceId: string | null;
    teamId: string | null;
    name: string;
    description: string;
    kind: string;
    visibility: string;
    triggerType: string;
    scheduleExpr: string | null;
    stepsJson: string;
    isActive: boolean;
    lastRunAt: string | null;
  }>;
  workflowRuns: Array<{
    id: string;
    workflowId: string;
    status: string;
    logsJson: string;
    creditsCharged: number;
    startedAt: string;
    completedAt: string | null;
    workflow: { id: string; name: string; kind: string };
  }>;
  vaultSecrets: Array<{
    id: string;
    name: string;
    keySlug: string;
    category: string;
    providerKey: string | null;
    maskedPreview: string;
    lastRotatedAt: string;
    lastUsedAt: string | null;
    createdAt: string;
  }>;
  chatSessions: Array<{
    id: string;
    workspaceId: string;
    projectId: string | null;
    agentId: string | null;
    title: string;
    modelId: string;
    updatedAt: string;
    messages: Array<{
      id: string;
      role: string;
      content: string;
      modelUsed: string | null;
      modelTier: string | null;
      agentHandle: string | null;
      sourcesJson: string | null;
      creditsCharged: number;
      createdAt: string;
    }>;
  }>;
  pendingApprovals: Array<{
    id: string;
    sessionId: string | null;
    agentHandle: string;
    appProviderKey: string;
    appName: string;
    toolName: string;
    actionSummary: string;
    payloadJson: string;
    status: string;
    executionLog: string | null;
    decidedByName: string | null;
    decidedAt: string | null;
    createdAt: string;
  }>;
  creditTransactions: Array<{
    id: string;
    kind: string;
    modelId: string | null;
    modelTier: string;
    amount: number;
    description: string;
    createdAt: string;
  }>;
  auditLogs: Array<{
    id: string;
    actorName: string;
    action: string;
    resourceType: string;
    resourceId: string | null;
    severity: string;
    justification: string | null;
    metadataJson: string | null;
    createdAt: string;
  }>;
  modelCatalog: ModelSpec[];
  appsCatalog: AppCatalogEntry[];
}
