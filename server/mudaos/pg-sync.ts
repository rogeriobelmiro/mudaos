import { join } from "node:path";
import { loadAuthSaasState } from "./auth-store.ts";
import { loadLabsState } from "./labs-store.ts";
import {
  getPostgresStatus,
  listPostgresTables,
  syncSaasToPostgres,
  syncSupportTicketsToPostgres,
  syncTenantModulesToPostgres,
  syncTenantToPostgres,
} from "./pg-tenant.ts";
import { loadSquadHubState } from "./squados-store.ts";
import { getTenantDataDir, getTenantRegistry, readTenantSnapshotData } from "./store.ts";
import { listSupportTickets } from "./support.ts";
import { loadWhatsAppConnectors } from "./whatsapp-connectors.ts";

export interface FullPostgresSyncResult {
  synced: boolean;
  saasSynced: boolean;
  supportSynced: boolean;
  tenantsSynced: number;
  usersCount: number;
  subscriptionsCount: number;
  supportTicketsCount: number;
  pmariaCount: number;
  attendantsCount: number;
  conversationsCount: number;
  tables: string[];
  errors: string[];
  error?: string;
  saasError?: string;
  postgres: ReturnType<typeof getPostgresStatus>;
}

export async function syncAllMudaosToPostgres(
  mudaosDir = join(process.cwd(), ".mudaos"),
): Promise<FullPostgresSyncResult> {
  const reg = getTenantRegistry();
  const active = reg.tenants.find((t) => t.id === reg.activeTenantId) ?? reg.tenants[0]!;
  const errors: string[] = [];

  let tenantsSynced = 0;
  let pmariaCount = 0;
  let attendantsCount = 0;
  let conversationsCount = 0;

  for (const tenant of reg.tenants) {
    const snapshot = readTenantSnapshotData(tenant.id);
    const tenantRes = await syncTenantToPostgres({
      tenant,
      company: snapshot.company as unknown as Record<string, unknown>,
      members: snapshot.company.members ?? [],
      counts: snapshot.counts,
    });
    if (!tenantRes.synced) {
      errors.push(`tenant:${tenant.id}: ${tenantRes.error ?? "erro desconhecido"}`);
      continue;
    }

    const tenantDir = getTenantDataDir(tenant.id);
    const labs = loadLabsState(tenantDir);
    const hub = loadSquadHubState(tenantDir);
    const whatsapp = loadWhatsAppConnectors(tenantDir);

    const modRes = await syncTenantModulesToPostgres({
      tenantId: tenant.id,
      pmariaEntries: snapshot.pmaria.entries,
      labs: labs as unknown as Record<string, unknown> & {
        installedPacks?: unknown[];
        finops?: Record<string, unknown>;
      },
      hub: {
        ...hub,
        conversations: hub.conversations,
        attendants: hub.attendants.map((att) => ({
          ...att,
          role: att.pmariaFolder,
          channels: att.channel ? [att.channel] : [],
        })),
        campaigns: hub.campaigns,
        meetings: hub.meetings,
        connectors: hub.connectors,
        studio: hub.studioArtifacts,
        passkeys: hub.passkeys,
      },
      whatsapp: {
        activeProvider: whatsapp.activeProvider ?? "evolution",
        providers: whatsapp.providers as unknown as Record<string, unknown>,
        humanizedFlow: whatsapp.humanizedFlow as unknown as Record<string, unknown>,
      },
    });

    if (!modRes.synced) {
      errors.push(`modules:${tenant.id}: ${modRes.error ?? "erro desconhecido"}`);
    } else {
      tenantsSynced += 1;
      pmariaCount += modRes.counts?.pmaria ?? 0;
      attendantsCount += modRes.counts?.attendants ?? 0;
      conversationsCount += modRes.counts?.conversations ?? 0;
    }
  }

  const saas = loadAuthSaasState(mudaosDir, active.id, active.name);
  const saasRes = await syncSaasToPostgres({
    users: saas.users,
    subscriptions: saas.subscriptions,
    config: saas.config as unknown as Record<string, unknown>,
  });
  if (!saasRes.synced) {
    errors.push(`saas: ${saasRes.error ?? "erro desconhecido"}`);
  }

  const tickets = listSupportTickets(mudaosDir);
  const supportRes = await syncSupportTicketsToPostgres(tickets);
  if (!supportRes.synced) {
    errors.push(`support: ${supportRes.error ?? "erro desconhecido"}`);
  }

  const tables = await listPostgresTables();
  const synced = errors.length === 0 && saasRes.synced && supportRes.synced;

  return {
    synced,
    saasSynced: saasRes.synced,
    supportSynced: supportRes.synced,
    tenantsSynced,
    usersCount: saas.users.length,
    subscriptionsCount: saas.subscriptions.length,
    supportTicketsCount: supportRes.count,
    pmariaCount,
    attendantsCount,
    conversationsCount,
    tables,
    errors,
    ...(errors[0] ? { error: errors[0] } : {}),
    ...(saasRes.error ? { saasError: saasRes.error } : {}),
    postgres: getPostgresStatus(),
  };
}
