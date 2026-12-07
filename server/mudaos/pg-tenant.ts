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
      connectionTimeoutMillis: 3000,
      max: 3,
    });
  }
  return pool;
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
        [u.id, u.email, u.name, u.passwordHash, u.role, u.tenantId, u.createdAt, u.lastLoginAt],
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
          s.currentPeriodEnd,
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
