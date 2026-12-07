import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { randomInt, randomUUID } from "node:crypto";
import { hashPassword, maskSecret, signPayload, verifyPassword, verifySignedPayload } from "./crypto.ts";

export type MudaUserRole = "SUPER_ADMIN" | "ADMIN" | "MEMBER";
export type SubscriptionStatus = "trial" | "active" | "past_due" | "canceled";
export type SubscriptionPlan = "Starter" | "Pro" | "Enterprise";

export interface MudaUser {
  id: string;
  email: string;
  name: string;
  passwordHash: string;
  role: MudaUserRole;
  tenantId: string;
  createdAt: string;
  lastLoginAt: string | null;
}

export interface TenantSubscription {
  tenantId: string;
  tenantName: string;
  plan: SubscriptionPlan;
  status: SubscriptionStatus;
  provider: "hotmart" | "manual";
  hotmartSubscriberCode?: string;
  hotmartTransaction?: string;
  buyerEmail?: string;
  priceCents: number;
  currentPeriodEnd: string;
  updatedAt: string;
}

export interface SaasConfig {
  hotmartEnabled: boolean;
  hotmartHottok: string;
  hotmartProductId: string;
  hotmartCheckoutUrl: string;
  trialDays: number;
  plans: Record<SubscriptionPlan, number>;
  cloudServerUrl?: string;
  localAgentUrl?: string;
}

export interface AuthSaasState {
  users: MudaUser[];
  subscriptions: TenantSubscription[];
  config: SaasConfig;
}

const DEFAULT_SAAS_CONFIG: SaasConfig = {
  hotmartEnabled: false,
  hotmartHottok: "",
  hotmartProductId: "",
  hotmartCheckoutUrl: "https://pay.hotmart.com/",
  trialDays: 14,
  plans: {
    Starter: 197,
    Pro: 497,
    Enterprise: 1497,
  },
};

function authFilePath(mudaosDir: string): string {
  return join(mudaosDir, "auth-saas.json");
}

function defaultPeriodEnd(days = 14): string {
  return new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString();
}

export function loadAuthSaasState(mudaosDir: string, defaultTenantId = "default", defaultTenantName = "Muda Labs Tecnologia"): AuthSaasState {
  const file = authFilePath(mudaosDir);
  let state: AuthSaasState | null = null;
  if (existsSync(file)) {
    try {
      state = JSON.parse(readFileSync(file, "utf8")) as AuthSaasState;
    } catch {
      state = null;
    }
  }
  if (!state) {
    state = {
      users: [],
      subscriptions: [],
      config: { ...DEFAULT_SAAS_CONFIG, plans: { ...DEFAULT_SAAS_CONFIG.plans } },
    };
  }
  let dirty = false;
  const superEmail = "rogerio@mudadigital.com.br";
  if (!state.users.some((u) => u.email.toLowerCase() === superEmail)) {
    state.users.unshift({
      id: "user_super_admin",
      email: superEmail,
      name: "Rogério (Super Admin)",
      passwordHash: hashPassword("rbsccc2010"),
      role: "SUPER_ADMIN",
      tenantId: defaultTenantId,
      createdAt: new Date().toISOString(),
      lastLoginAt: null,
    });
    dirty = true;
  }
  if (!state.subscriptions.some((s) => s.tenantId === defaultTenantId)) {
    state.subscriptions.push({
      tenantId: defaultTenantId,
      tenantName: defaultTenantName,
      plan: "Enterprise",
      status: "active",
      provider: "manual",
      priceCents: (state.config?.plans?.Enterprise ?? 1497) * 100,
      currentPeriodEnd: defaultPeriodEnd(365),
      updatedAt: new Date().toISOString(),
    });
    dirty = true;
  }
  if (!state.config) {
    state.config = { ...DEFAULT_SAAS_CONFIG, plans: { ...DEFAULT_SAAS_CONFIG.plans } };
    dirty = true;
  }
  if (dirty) saveAuthSaasState(mudaosDir, state);
  return state;
}

export function saveAuthSaasState(mudaosDir: string, state: AuthSaasState): void {
  const file = authFilePath(mudaosDir);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify(state, null, 2), { mode: 0o600, encoding: "utf8" });
}

export function createMathCaptcha(mudaosDir: string): { question: string; captchaToken: string } {
  const a = randomInt(2, 25);
  const b = randomInt(2, 25);
  const captchaToken = signPayload(mudaosDir, {
    kind: "captcha",
    answer: a + b,
    exp: Date.now() + 5 * 60 * 1000,
  });
  return {
    question: `Quanto é ${a} + ${b}?`,
    captchaToken,
  };
}

export function verifyMathCaptcha(mudaosDir: string, captchaToken: string, answerInput: unknown): boolean {
  const parsed = verifySignedPayload<{ kind?: string; answer?: number; exp?: number }>(mudaosDir, captchaToken);
  if (!parsed || parsed.kind !== "captcha" || typeof parsed.answer !== "number" || typeof parsed.exp !== "number") {
    return false;
  }
  if (Date.now() > parsed.exp) return false;
  const numeric = Number(String(answerInput ?? "").trim());
  return Number.isFinite(numeric) && numeric === parsed.answer;
}

export interface AuthTokenPayload {
  kind: "auth";
  userId: string;
  email: string;
  role: MudaUserRole;
  tenantId: string;
  exp: number;
  [key: string]: unknown;
}

export function issueAuthToken(mudaosDir: string, user: MudaUser): string {
  const payload: AuthTokenPayload = {
    kind: "auth",
    userId: user.id,
    email: user.email,
    role: user.role,
    tenantId: user.tenantId,
    exp: Date.now() + 7 * 24 * 60 * 60 * 1000,
  };
  return signPayload(mudaosDir, payload);
}

export function verifyAuthToken(mudaosDir: string, token: string): AuthTokenPayload | null {
  const parsed = verifySignedPayload<AuthTokenPayload>(mudaosDir, token);
  if (!parsed || parsed.kind !== "auth" || typeof parsed.exp !== "number") return null;
  if (Date.now() > parsed.exp) return null;
  return parsed;
}

export function sanitizeUser(user: MudaUser) {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
    tenantId: user.tenantId,
    createdAt: user.createdAt,
    lastLoginAt: user.lastLoginAt,
  };
}

export function authenticateUser(mudaosDir: string, email: string, password: string): MudaUser | null {
  const state = loadAuthSaasState(mudaosDir);
  const normalized = email.trim().toLowerCase();
  const user = state.users.find((u) => u.email.toLowerCase() === normalized);
  if (!user) return null;
  if (!verifyPassword(password, user.passwordHash)) return null;
  user.lastLoginAt = new Date().toISOString();
  saveAuthSaasState(mudaosDir, state);
  return user;
}

export function registerCompanyUser(
  mudaosDir: string,
  params: {
    email: string;
    name: string;
    password: string;
    tenantId: string;
    tenantName: string;
    plan?: SubscriptionPlan;
  },
): { ok: true; user: MudaUser; subscription: TenantSubscription } | { ok: false; error: string } {
  const state = loadAuthSaasState(mudaosDir);
  const normalized = params.email.trim().toLowerCase();
  if (state.users.some((u) => u.email.toLowerCase() === normalized)) {
    return { ok: false, error: "Este e-mail já está cadastrado." };
  }
  const user: MudaUser = {
    id: `user_${randomUUID().slice(0, 8)}`,
    email: normalized,
    name: params.name.trim(),
    passwordHash: hashPassword(params.password),
    role: "ADMIN",
    tenantId: params.tenantId,
    createdAt: new Date().toISOString(),
    lastLoginAt: new Date().toISOString(),
  };
  const plan: SubscriptionPlan = params.plan ?? "Pro";
  const subscription: TenantSubscription = {
    tenantId: params.tenantId,
    tenantName: params.tenantName,
    plan,
    status: "trial",
    provider: "manual",
    buyerEmail: normalized,
    priceCents: (state.config.plans[plan] ?? 497) * 100,
    currentPeriodEnd: defaultPeriodEnd(state.config.trialDays || 14),
    updatedAt: new Date().toISOString(),
  };
  state.users.push(user);
  state.subscriptions.push(subscription);
  saveAuthSaasState(mudaosDir, state);
  return { ok: true, user, subscription };
}

export function ensureTenantSubscription(mudaosDir: string, tenantId: string, tenantName: string, plan: SubscriptionPlan = "Enterprise"): TenantSubscription {
  const state = loadAuthSaasState(mudaosDir);
  let sub = state.subscriptions.find((s) => s.tenantId === tenantId);
  if (!sub) {
    sub = {
      tenantId,
      tenantName,
      plan,
      status: "trial",
      provider: "manual",
      priceCents: (state.config.plans[plan] ?? 1497) * 100,
      currentPeriodEnd: defaultPeriodEnd(state.config.trialDays || 14),
      updatedAt: new Date().toISOString(),
    };
    state.subscriptions.push(sub);
    saveAuthSaasState(mudaosDir, state);
  }
  return sub;
}

export function publicSaasConfig(config: SaasConfig) {
  return {
    hotmartEnabled: config.hotmartEnabled,
    hotmartHottokConfigured: Boolean(config.hotmartHottok),
    hotmartHottokMasked: config.hotmartHottok ? maskSecret(config.hotmartHottok) : "",
    hotmartProductId: config.hotmartProductId,
    hotmartCheckoutUrl: config.hotmartCheckoutUrl,
    trialDays: config.trialDays,
    plans: config.plans,
    cloudServerUrl: config.cloudServerUrl ?? "",
    localAgentUrl: config.localAgentUrl ?? "http://localhost:8799",
  };
}
