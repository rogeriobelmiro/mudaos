import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { Pool } from "pg";

let pool: Pool | null = null;
let schemaReady = false;
let lastSyncedAt: string | null = null;
let lastError: string | null = null;

function resolveDatabaseUrl(): string | null {
  if (process.env.DATABASE_URL?.trim()) return process.env.DATABASE_URL.trim();
  const envFile = join(process.cwd(), ".env");
  if (!existsSync(envFile)) return null;
  try {
    const lines = readFileSync(envFile, "utf8").split("\n");
    for (const line of lines) {
      const m = /^DATABASE_URL\s*=\s*"?([^"\r\n]+)"?/.exec(line.trim());
      if (m?.[1]) return m[1].trim();
    }
  } catch {
    // ignore
  }
  return null;
}

function getPool(): Pool | null {
  const url = resolveDatabaseUrl();
  if (!url) return null;
  if (!pool) {
    pool = new Pool({
      connectionString: url,
      connectionTimeoutMillis: 10000,
      max: 3,
    });
  }
  return pool;
}

function toNullableTimestamp(value?: string | null): string | null {
  if (!value || typeof value !== "string" || !value.trim()) return null;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
}

function toRequiredTimestamp(value?: string | null): string {
  return toNullableTimestamp(value) ?? new Date().toISOString();
}

async function ensureSchema(p: Pool): Promise<void> {
  if (schemaReady) return;
  await p.query(`
    CREATE TABLE IF NOT EXISTS mudaos_tenants (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      slug TEXT NOT NULL,
      plan TEXT NOT NULL DEFAULT 'Enterprise',
      company_json JSONB NOT NULL DEFAULT '{}'::jsonb,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS mudaos_members (
      id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL REFERENCES mudaos_tenants(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      email TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'MEMBER',
      team_id TEXT,
      monthly_credit_cap INTEGER NOT NULL DEFAULT 5000,
      credits_used INTEGER NOT NULL DEFAULT 0,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS mudaos_snapshots (
      tenant_id TEXT PRIMARY KEY REFERENCES mudaos_tenants(id) ON DELETE CASCADE,
      pmaria_count INTEGER NOT NULL DEFAULT 0,
      vault_count INTEGER NOT NULL DEFAULT 0,
      library_count INTEGER NOT NULL DEFAULT 0,
      watcher_count INTEGER NOT NULL DEFAULT 0,
      synced_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS mudaos_users (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'MEMBER',
      tenant_id TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      last_login_at TIMESTAMPTZ
    );
    CREATE TABLE IF NOT EXISTS mudaos_subscriptions (
      tenant_id TEXT PRIMARY KEY,
      tenant_name TEXT NOT NULL,
      plan TEXT NOT NULL DEFAULT 'Enterprise',
      status TEXT NOT NULL DEFAULT 'trial',
      provider TEXT NOT NULL DEFAULT 'manual',
      hotmart_subscriber_code TEXT,
      hotmart_transaction TEXT,
      buyer_email TEXT,
      price_cents INTEGER NOT NULL DEFAULT 0,
      current_period_end TIMESTAMPTZ,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS mudaos_saas_config (
      id TEXT PRIMARY KEY,
      config_json JSONB NOT NULL DEFAULT '{}'::jsonb,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS mudaos_pmaria_entries (
      id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL REFERENCES mudaos_tenants(id) ON DELETE CASCADE,
      kind TEXT NOT NULL DEFAULT 'COMPANY',
      folder_path TEXT NOT NULL,
      relative_path TEXT,
      title TEXT NOT NULL,
      content TEXT NOT NULL DEFAULT '',
      tags_json JSONB NOT NULL DEFAULT '[]'::jsonb,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS idx_mudaos_pmaria_tenant_folder ON mudaos_pmaria_entries (tenant_id, folder_path);
    CREATE TABLE IF NOT EXISTS mudaos_labs_state (
      tenant_id TEXT PRIMARY KEY REFERENCES mudaos_tenants(id) ON DELETE CASCADE,
      installed_packs_json JSONB NOT NULL DEFAULT '[]'::jsonb,
      finops_json JSONB NOT NULL DEFAULT '{}'::jsonb,
      labs_json JSONB NOT NULL DEFAULT '{}'::jsonb,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS mudaos_hub_state (
      tenant_id TEXT PRIMARY KEY REFERENCES mudaos_tenants(id) ON DELETE CASCADE,
      conversations_count INTEGER NOT NULL DEFAULT 0,
      attendants_count INTEGER NOT NULL DEFAULT 0,
      campaigns_count INTEGER NOT NULL DEFAULT 0,
      meetings_count INTEGER NOT NULL DEFAULT 0,
      connectors_count INTEGER NOT NULL DEFAULT 0,
      studio_count INTEGER NOT NULL DEFAULT 0,
      passkeys_count INTEGER NOT NULL DEFAULT 0,
      hub_json JSONB NOT NULL DEFAULT '{}'::jsonb,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS mudaos_ai_attendants (
      id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL REFERENCES mudaos_tenants(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT '',
      department TEXT NOT NULL DEFAULT 'triagem',
      channels_json JSONB NOT NULL DEFAULT '[]'::jsonb,
      active BOOLEAN NOT NULL DEFAULT TRUE,
      system_prompt TEXT NOT NULL DEFAULT '',
      welcome_message TEXT NOT NULL DEFAULT '',
      handoff_rule TEXT NOT NULL DEFAULT '',
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS idx_mudaos_attendants_tenant ON mudaos_ai_attendants (tenant_id);
    CREATE TABLE IF NOT EXISTS mudaos_whatsapp_connectors (
      tenant_id TEXT PRIMARY KEY REFERENCES mudaos_tenants(id) ON DELETE CASCADE,
      active_provider TEXT NOT NULL DEFAULT 'evolution',
      providers_json JSONB NOT NULL DEFAULT '{}'::jsonb,
      humanized_flow_json JSONB NOT NULL DEFAULT '{}'::jsonb,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS mudaos_support_tickets (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      category TEXT NOT NULL DEFAULT 'bug',
      status TEXT NOT NULL DEFAULT 'aberto',
      author_name TEXT NOT NULL,
      author_email TEXT NOT NULL,
      workspace_name TEXT,
      admin_reply TEXT,
      calling_user BOOLEAN NOT NULL DEFAULT FALSE,
      called_at TIMESTAMPTZ,
      messages_json JSONB NOT NULL DEFAULT '[]'::jsonb,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);
  schemaReady = true;
}

export async function syncTenantToPostgres(params: {
  tenant: { id: string; name: string; slug: string; plan: string };
  company: Record<string, unknown>;
  members: Array<{
    id: string;
    name: string;
    email: string;
    role: string;
    teamId: string | null;
    monthlyCreditCap: number;
    creditsUsed: number;
  }>;
  counts: { pmaria: number; vault: number; library: number; watchers: number };
}): Promise<{ synced: boolean; error?: string }> {
  const p = getPool();
  if (!p) return { synced: false, error: "DATABASE_URL não configurada." };
  try {
    await ensureSchema(p);
    await p.query(
      `INSERT INTO mudaos_tenants (id, name, slug, plan, company_json, updated_at)
       VALUES ($1, $2, $3, $4, $5::jsonb, NOW())
       ON CONFLICT (id) DO UPDATE SET
         name = EXCLUDED.name,
         slug = EXCLUDED.slug,
         plan = EXCLUDED.plan,
         company_json = EXCLUDED.company_json,
         updated_at = NOW()`,
      [params.tenant.id, params.tenant.name, params.tenant.slug, params.tenant.plan, JSON.stringify(params.company)],
    );

    for (const m of params.members) {
      await p.query(
        `INSERT INTO mudaos_members (id, tenant_id, name, email, role, team_id, monthly_credit_cap, credits_used, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, NOW())
         ON CONFLICT (id) DO UPDATE SET
           name = EXCLUDED.name,
           email = EXCLUDED.email,
           role = EXCLUDED.role,
           team_id = EXCLUDED.team_id,
           monthly_credit_cap = EXCLUDED.monthly_credit_cap,
           credits_used = EXCLUDED.credits_used,
           updated_at = NOW()`,
        [m.id, params.tenant.id, m.name, m.email, m.role, m.teamId, m.monthlyCreditCap, m.creditsUsed],
      );
    }

    await p.query(
      `INSERT INTO mudaos_snapshots (tenant_id, pmaria_count, vault_count, library_count, watcher_count, synced_at)
       VALUES ($1, $2, $3, $4, $5, NOW())
       ON CONFLICT (tenant_id) DO UPDATE SET
         pmaria_count = EXCLUDED.pmaria_count,
         vault_count = EXCLUDED.vault_count,
         library_count = EXCLUDED.library_count,
         watcher_count = EXCLUDED.watcher_count,
         synced_at = NOW()`,
      [params.tenant.id, params.counts.pmaria, params.counts.vault, params.counts.library, params.counts.watchers],
    );

    lastSyncedAt = new Date().toISOString();
    lastError = null;
    return { synced: true };
  } catch (err) {
    lastError = err instanceof Error ? err.message : String(err);
    return { synced: false, error: lastError };
  }
}

export function getPostgresStatus() {
  return {
    configured: Boolean(resolveDatabaseUrl()),
    connected: lastSyncedAt !== null && lastError === null,
    lastSyncedAt,
    ...(lastError ? { error: lastError } : {}),
  };
}

export async function syncSaasToPostgres(params: {
  users: Array<{
    id: string;
    email: string;
    name: string;
    passwordHash: string;
    role: string;
    tenantId: string;
    createdAt: string;
    lastLoginAt: string | null;
  }>;
  subscriptions: Array<{
    tenantId: string;
    tenantName: string;
    plan: string;
    status: string;
    provider: string;
    hotmartSubscriberCode?: string;
    hotmartTransaction?: string;
    buyerEmail?: string;
    priceCents: number;
    currentPeriodEnd: string;
    updatedAt: string;
  }>;
  config: Record<string, unknown>;
}): Promise<{ synced: boolean; error?: string }> {
  const p = getPool();
  if (!p) return { synced: false, error: "DATABASE_URL não configurada." };
  try {
    await ensureSchema(p);
    for (const u of params.users) {
      await p.query(
        `INSERT INTO mudaos_users (id, email, name, password_hash, role, tenant_id, created_at, last_login_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         ON CONFLICT (id) DO UPDATE SET
           email = EXCLUDED.email,
           name = EXCLUDED.name,
           password_hash = EXCLUDED.password_hash,
           role = EXCLUDED.role,
           tenant_id = EXCLUDED.tenant_id,
           last_login_at = EXCLUDED.last_login_at`,
        [
          u.id,
          u.email,
          u.name,
          u.passwordHash,
          u.role,
          u.tenantId,
          toRequiredTimestamp(u.createdAt),
          toNullableTimestamp(u.lastLoginAt),
        ],
      );
    }
    for (const s of params.subscriptions) {
      await p.query(
        `INSERT INTO mudaos_subscriptions (tenant_id, tenant_name, plan, status, provider, hotmart_subscriber_code, hotmart_transaction, buyer_email, price_cents, current_period_end, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, NOW())
         ON CONFLICT (tenant_id) DO UPDATE SET
           tenant_name = EXCLUDED.tenant_name,
           plan = EXCLUDED.plan,
           status = EXCLUDED.status,
           provider = EXCLUDED.provider,
           hotmart_subscriber_code = EXCLUDED.hotmart_subscriber_code,
           hotmart_transaction = EXCLUDED.hotmart_transaction,
           buyer_email = EXCLUDED.buyer_email,
           price_cents = EXCLUDED.price_cents,
           current_period_end = EXCLUDED.current_period_end,
           updated_at = NOW()`,
        [
          s.tenantId,
          s.tenantName,
          s.plan,
          s.status,
          s.provider,
          s.hotmartSubscriberCode ?? null,
          s.hotmartTransaction ?? null,
          s.buyerEmail ?? null,
          s.priceCents,
          toNullableTimestamp(s.currentPeriodEnd),
        ],
      );
    }
    await p.query(
      `INSERT INTO mudaos_saas_config (id, config_json, updated_at)
       VALUES ('default', $1::jsonb, NOW())
       ON CONFLICT (id) DO UPDATE SET
         config_json = EXCLUDED.config_json,
         updated_at = NOW()`,
      [JSON.stringify(params.config)],
    );
    lastSyncedAt = new Date().toISOString();
    lastError = null;
    return { synced: true };
  } catch (err) {
    lastError = err instanceof Error ? err.message : String(err);
    return { synced: false, error: lastError };
  }
}

export async function syncTenantModulesToPostgres(params: {
  tenantId: string;
  pmariaEntries: Array<{
    id: string;
    kind: string;
    folderPath: string;
    relativePath?: string;
    title: string;
    content: string;
    tags: string[];
    updatedAt: string;
  }>;
  labs: Record<string, unknown> & {
    installedPacks?: unknown[];
    finops?: Record<string, unknown>;
  };
  hub: {
    conversations: unknown[];
    attendants: Array<{
      id: string;
      name: string;
      role?: string;
      department: string;
      channel?: string;
      channels?: string[];
      pmariaFolder?: string;
      active: boolean;
      systemPrompt: string;
      welcomeMessage?: string;
      handoffRule?: string;
      updatedAt: string;
    }>;
    campaigns: unknown[];
    meetings: unknown[];
    connectors: Record<string, unknown>;
    studio: unknown[];
    passkeys: unknown[];
    [k: string]: unknown;
  };
  whatsapp: {
    activeProvider: string | null;
    providers: Record<string, unknown>;
    humanizedFlow: Record<string, unknown>;
  };
}): Promise<{
  synced: boolean;
  counts?: {
    pmaria: number;
    attendants: number;
    conversations: number;
    campaigns: number;
    meetings: number;
    studio: number;
  };
  error?: string;
}> {
  const p = getPool();
  if (!p) return { synced: false, error: "DATABASE_URL não configurada." };
  try {
    await ensureSchema(p);

    for (const entry of params.pmariaEntries) {
      const rowId = `${params.tenantId}::${entry.id}`;
      await p.query(
        `INSERT INTO mudaos_pmaria_entries (id, tenant_id, kind, folder_path, relative_path, title, content, tags_json, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9)
         ON CONFLICT (id) DO UPDATE SET
           kind = EXCLUDED.kind,
           folder_path = EXCLUDED.folder_path,
           relative_path = EXCLUDED.relative_path,
           title = EXCLUDED.title,
           content = EXCLUDED.content,
           tags_json = EXCLUDED.tags_json,
           updated_at = EXCLUDED.updated_at`,
        [
          rowId,
          params.tenantId,
          entry.kind || "COMPANY",
          entry.folderPath,
          entry.relativePath ?? null,
          entry.title,
          entry.content ?? "",
          JSON.stringify(entry.tags ?? []),
          toRequiredTimestamp(entry.updatedAt),
        ],
      );
    }

    await p.query(
      `INSERT INTO mudaos_labs_state (tenant_id, installed_packs_json, finops_json, labs_json, updated_at)
       VALUES ($1, $2::jsonb, $3::jsonb, $4::jsonb, NOW())
       ON CONFLICT (tenant_id) DO UPDATE SET
         installed_packs_json = EXCLUDED.installed_packs_json,
         finops_json = EXCLUDED.finops_json,
         labs_json = EXCLUDED.labs_json,
         updated_at = NOW()`,
      [
        params.tenantId,
        JSON.stringify(params.labs.installedPacks ?? []),
        JSON.stringify(params.labs.finops ?? {}),
        JSON.stringify(params.labs),
      ],
    );

    const conversations = Array.isArray(params.hub.conversations) ? params.hub.conversations : [];
    const attendants = Array.isArray(params.hub.attendants) ? params.hub.attendants : [];
    const campaigns = Array.isArray(params.hub.campaigns) ? params.hub.campaigns : [];
    const meetings = Array.isArray(params.hub.meetings) ? params.hub.meetings : [];
    const studio = Array.isArray(params.hub.studio) ? params.hub.studio : [];
    const passkeys = Array.isArray(params.hub.passkeys) ? params.hub.passkeys : [];
    const connectorsCount = Object.keys(params.hub.connectors ?? {}).length;
    await p.query(
      `INSERT INTO mudaos_hub_state (tenant_id, conversations_count, attendants_count, campaigns_count, meetings_count, connectors_count, studio_count, passkeys_count, hub_json, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, NOW())
       ON CONFLICT (tenant_id) DO UPDATE SET
         conversations_count = EXCLUDED.conversations_count,
         attendants_count = EXCLUDED.attendants_count,
         campaigns_count = EXCLUDED.campaigns_count,
         meetings_count = EXCLUDED.meetings_count,
         connectors_count = EXCLUDED.connectors_count,
         studio_count = EXCLUDED.studio_count,
         passkeys_count = EXCLUDED.passkeys_count,
         hub_json = EXCLUDED.hub_json,
         updated_at = NOW()`,
      [
        params.tenantId,
        conversations.length,
        attendants.length,
        campaigns.length,
        meetings.length,
        connectorsCount,
        studio.length,
        passkeys.length,
        JSON.stringify(params.hub),
      ],
    );

    for (const att of attendants) {
      const attRowId = `${params.tenantId}::${att.id}`;
      const channels = Array.isArray(att.channels) ? att.channels : att.channel ? [att.channel] : [];
      await p.query(
        `INSERT INTO mudaos_ai_attendants (id, tenant_id, name, role, department, channels_json, active, system_prompt, welcome_message, handoff_rule, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7, $8, $9, $10, $11)
         ON CONFLICT (id) DO UPDATE SET
           name = EXCLUDED.name,
           role = EXCLUDED.role,
           department = EXCLUDED.department,
           channels_json = EXCLUDED.channels_json,
           active = EXCLUDED.active,
           system_prompt = EXCLUDED.system_prompt,
           welcome_message = EXCLUDED.welcome_message,
           handoff_rule = EXCLUDED.handoff_rule,
           updated_at = EXCLUDED.updated_at`,
        [
          attRowId,
          params.tenantId,
          att.name,
          att.role ?? att.pmariaFolder ?? "",
          att.department ?? "triagem",
          JSON.stringify(channels),
          Boolean(att.active),
          att.systemPrompt ?? "",
          att.welcomeMessage ?? "",
          att.handoffRule ?? "",
          toRequiredTimestamp(att.updatedAt),
        ],
      );
    }

    await p.query(
      `INSERT INTO mudaos_whatsapp_connectors (tenant_id, active_provider, providers_json, humanized_flow_json, updated_at)
       VALUES ($1, $2, $3::jsonb, $4::jsonb, NOW())
       ON CONFLICT (tenant_id) DO UPDATE SET
         active_provider = EXCLUDED.active_provider,
         providers_json = EXCLUDED.providers_json,
         humanized_flow_json = EXCLUDED.humanized_flow_json,
         updated_at = NOW()`,
      [
        params.tenantId,
        params.whatsapp.activeProvider || "evolution",
        JSON.stringify(params.whatsapp.providers ?? {}),
        JSON.stringify(params.whatsapp.humanizedFlow ?? {}),
      ],
    );

    lastSyncedAt = new Date().toISOString();
    lastError = null;
    return {
      synced: true,
      counts: {
        pmaria: params.pmariaEntries.length,
        attendants: attendants.length,
        conversations: conversations.length,
        campaigns: campaigns.length,
        meetings: meetings.length,
        studio: studio.length,
      },
    };
  } catch (err) {
    lastError = err instanceof Error ? err.message : String(err);
    return { synced: false, error: lastError };
  }
}

export async function syncSupportTicketsToPostgres(
  tickets: Array<{
    id: string;
    title: string;
    description: string;
    category: string;
    status: string;
    authorName: string;
    authorEmail: string;
    workspaceName?: string;
    adminReply?: string;
    callingUser?: boolean;
    calledAt?: string;
    messages?: unknown[];
    createdAt: string;
    updatedAt: string;
  }>,
): Promise<{ synced: boolean; count: number; error?: string }> {
  const p = getPool();
  if (!p) return { synced: false, count: 0, error: "DATABASE_URL não configurada." };
  try {
    await ensureSchema(p);
    for (const t of tickets) {
      await p.query(
        `INSERT INTO mudaos_support_tickets (id, title, description, category, status, author_name, author_email, workspace_name, admin_reply, calling_user, called_at, messages_json, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12::jsonb, $13, $14)
         ON CONFLICT (id) DO UPDATE SET
           title = EXCLUDED.title,
           description = EXCLUDED.description,
           category = EXCLUDED.category,
           status = EXCLUDED.status,
           author_name = EXCLUDED.author_name,
           author_email = EXCLUDED.author_email,
           workspace_name = EXCLUDED.workspace_name,
           admin_reply = EXCLUDED.admin_reply,
           calling_user = EXCLUDED.calling_user,
           called_at = EXCLUDED.called_at,
           messages_json = EXCLUDED.messages_json,
           updated_at = EXCLUDED.updated_at`,
        [
          t.id,
          t.title,
          t.description ?? "",
          t.category ?? "bug",
          t.status ?? "aberto",
          t.authorName,
          t.authorEmail,
          t.workspaceName ?? null,
          t.adminReply ?? null,
          Boolean(t.callingUser),
          toNullableTimestamp(t.calledAt),
          JSON.stringify(t.messages ?? []),
          toRequiredTimestamp(t.createdAt),
          toRequiredTimestamp(t.updatedAt),
        ],
      );
    }
    lastSyncedAt = new Date().toISOString();
    lastError = null;
    return { synced: true, count: tickets.length };
  } catch (err) {
    lastError = err instanceof Error ? err.message : String(err);
    return { synced: false, count: 0, error: lastError };
  }
}

export async function listPostgresTables(): Promise<string[]> {
  const p = getPool();
  if (!p) return [];
  try {
    await ensureSchema(p);
    const result = await p.query<{ table_name: string }>(
      `SELECT table_name
       FROM information_schema.tables
       WHERE table_schema = 'public' AND table_name LIKE 'mudaos_%'
       ORDER BY table_name`,
    );
    return result.rows.map((r) => r.table_name);
  } catch {
    return [];
  }
}

export async function closePostgresPool(): Promise<void> {
  if (!pool) return;
  const current = pool;
  pool = null;
  await current.end();
}
