import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, statSync, writeFileSync } from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import { join } from "node:path";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);
import {
  completeLocalNodeTask,
  createLocalNode,
  deleteLocalNode,
  enqueueLocalNodeTask,
  findLocalNodeByToken,
  listPublicLocalNodes,
  recordNodeHeartbeat,
  waitForNextNodeTask,
} from "./local-nodes.ts";
import { PASS, type RouteContext, type RouteHandler } from "../routes/pass.ts";
import { getMudaosSchedulerStatus } from "./scheduler.ts";
import { syncGoogleDrivePmaria } from "./gdrive.ts";
import { syncAllMudaosToPostgres } from "./pg-sync.ts";
import { getPostgresStatus, syncTenantToPostgres } from "./pg-tenant.ts";
import {
  addSupportMessage,
  createSupportTicket,
  listSupportTickets,
  setSupportTicketCall,
  updateSupportTicket,
  type SupportCategory,
  type SupportStatus,
} from "./support.ts";
import {
  addOmniMessage,
  buildPersonalizedMessage,
  createAiAttendant,
  createCampaign,
  createMeetingMinute,
  createOmniConversation,
  deleteAiAttendant,
  evaluateConversationForLearning,
  generateHumanizedReply,
  generateStudioArtifact,
  loadSquadHubState,
  markCampaignSent,
  removeUserPasskey,
  routeDepartment,
  SAAS_CONNECTORS_CATALOG,
  saveUserPasskey,
  setConnectorState,
  updateAiAttendant,
  updateOmniConversation,
  updatePromptSuggestion,
  type OmniChannel,
  type OmniDepartment,
  type OmniStatus,
  type StudioTemplateType,
} from "./squados-store.ts";
import {
  DEFAULT_HUMANIZED_PROMPT,
  isWhatsAppProviderId,
  loadWhatsAppConnectors,
  maskWhatsAppConnectors,
  parseInboundWhatsAppWebhook,
  saveHumanizedFlowConfig,
  saveWhatsAppConnector,
  sendHumanizedWhatsAppReply,
  sendViaWhatsAppConnector,
  WHATSAPP_PROVIDERS_CATALOG,
} from "./whatsapp-connectors.ts";
import {
  BUSINESS_PACKS,
  evaluateShadowResponse,
  loadLabsState,
  maskPiiText,
  runDecisionSimulation,
  runWarRoomSession,
  saveLabsState,
  sendWhatsAppMessage,
} from "./labs-store.ts";
import {
  authenticateUser,
  createMathCaptcha,
  ensureTenantSubscription,
  issueAuthToken,
  loadAuthSaasState,
  publicSaasConfig,
  registerCompanyUser,
  sanitizeUser,
  saveAuthSaasState,
  verifyAuthToken,
  verifyMathCaptcha,
  type SubscriptionPlan,
  type SubscriptionStatus,
} from "./auth-store.ts";
import {
  appendAudit,
  clearPmariaByKind,
  createOrSwitchTenant,
  createPmariaProject,
  createVaultSecret,
  deleteLibraryItem,
  deletePmariaEntry,
  deleteVaultSecret,
  deleteWatcher,
  exportAuditCsv,
  getCompany,
  getPmaria,
  getTenantDataDir,
  getTenantRegistry,
  incrementLibraryUsage,
  initBlankTenantCompany,
  listAuditLogs,
  listLibraryItems,
  listVaultSecrets,
  listWatchers,
  markWatcherRun,
  PMARIA_FOLDERS,
  revealVaultSecret,
  saveCompany,
  savePmaria,
  scanLocalPmariaFolder,
  searchPmaria,
  seedMoreLibraryItems,
  toggleWatcher,
  upsertLibraryItem,
  upsertPmariaEntry,
  upsertWatcher,
} from "./store.ts";

function localOrigin(ctx: RouteContext): string {
  const host = ctx.req.headers.host;
  if (host) return `http://${host}`;
  return `http://127.0.0.1:${process.env.OMB_PORT || 8799}`;
}

async function readWebhookBody(req: RouteContext["req"]): Promise<Record<string, unknown>> {
  return new Promise((resolve) => {
    const chunks: Buffer[] = [];
    req.on("data", (c) => chunks.push(typeof c === "string" ? Buffer.from(c) : c));
    req.on("end", () => {
      const raw = Buffer.concat(chunks).toString("utf8").trim();
      if (!raw) return resolve({});
      try {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === "object") return resolve(parsed as Record<string, unknown>);
      } catch {
        // Fallback to form-urlencoded (e.g. Twilio)
      }
      const params = new URLSearchParams(raw);
      const out: Record<string, unknown> = {};
      for (const [k, v] of params.entries()) out[k] = v;
      resolve(out);
    });
    req.on("error", () => resolve({}));
  });
}

async function dispatchToMudaBot(ctx: RouteContext, botId: string, text: string): Promise<{ ok: boolean; botName: string; detail: string }> {
  const base = localOrigin(ctx);
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (ctx.req.headers.cookie) headers.cookie = String(ctx.req.headers.cookie);
  if (ctx.req.headers.authorization) headers.authorization = String(ctx.req.headers.authorization);

  let targetBotId = botId.trim();
  let targetBotName = "MudaBot";
  let targetThreadId: string | undefined;

  const listRes = await fetch(`${base}/api/bots?messages=0`, { headers, signal: AbortSignal.timeout(4000) });
  if (listRes.ok) {
    const listData = (await listRes.json()) as { bots?: Array<{ id: string; name: string; threadId?: string }> };
    const bots = listData.bots ?? [];
    const chosen = (targetBotId ? bots.find((b) => b.id === targetBotId) : undefined) ?? bots[0];
    if (chosen) {
      targetBotId = chosen.id;
      targetBotName = chosen.name;
      targetThreadId = chosen.threadId;
    }
  }

  if (!targetBotId) {
    return { ok: false, botName: targetBotName, detail: "Nenhum bot disponível no MudaBot." };
  }

  const sendRes = await fetch(`${base}/api/bots/${encodeURIComponent(targetBotId)}/messages`, {
    method: "POST",
    headers,
    body: JSON.stringify({ text, ...(targetThreadId ? { threadId: targetThreadId } : {}) }),
    signal: AbortSignal.timeout(8000),
  });

  if (!sendRes.ok) {
    const errText = await sendRes.text().catch(() => "");
    return { ok: false, botName: targetBotName, detail: `HTTP ${sendRes.status}${errText ? `: ${errText.slice(0, 120)}` : ""}` };
  }

  return { ok: true, botName: targetBotName, detail: `Missão enviada ao bot "${targetBotName}".` };
}

function actorLabel(ctx: RouteContext): string {
  const memberHeader = ctx.req.headers["x-mudaos-member"];
  if (typeof memberHeader === "string" && memberHeader.trim()) {
    return memberHeader.trim().toLowerCase();
  }
  if (ctx.auth.kind === "session") {
    return ctx.auth.session.email || ctx.auth.session.label || "Usuário";
  }
  return "Admin Local (MudaBot)";
}

function activeMemberEmail(ctx: RouteContext): string {
  const memberHeader = ctx.req.headers["x-mudaos-member"];
  if (typeof memberHeader === "string" && memberHeader.trim()) {
    return memberHeader.trim().toLowerCase();
  }
  if (ctx.auth.kind === "session" && ctx.auth.session.email) {
    return ctx.auth.session.email.trim().toLowerCase();
  }
  const members = getCompany().members ?? [];
  return members[0]?.email?.toLowerCase() || "admin@mudalabs.com";
}

function resolveMudaosDir(): string {
  return process.env.MUDAOS_DATA_DIR?.trim() || join(process.cwd(), ".mudaos");
}

function allRegisteredTenantDirs(): Array<{ tenantId: string; dir: string }> {
  const reg = getTenantRegistry();
  const seen = new Set<string>();
  const out: Array<{ tenantId: string; dir: string }> = [];
  for (const t of reg.tenants) {
    if (seen.has(t.id)) continue;
    seen.add(t.id);
    out.push({ tenantId: t.id, dir: getTenantDataDir(t.id) });
  }
  return out;
}

function extractNodeBridgeToken(req: IncomingMessage): string {
  return String(req.headers["x-mudaos-node-token"] ?? "").trim();
}

function readCookieValue(req: IncomingMessage, name: string): string {
  const rawCookie = typeof req.headers.cookie === "string" ? req.headers.cookie : "";
  if (!rawCookie) return "";
  for (const part of rawCookie.split(";")) {
    const eq = part.indexOf("=");
    if (eq === -1) continue;
    const key = part.slice(0, eq).trim();
    if (key !== name) continue;
    const rawVal = part.slice(eq + 1).trim();
    try {
      return decodeURIComponent(rawVal);
    } catch {
      return rawVal;
    }
  }
  return "";
}

function isHttpsRequest(req: IncomingMessage): boolean {
  const proto = String(req.headers["x-forwarded-proto"] ?? "").split(",")[0]?.trim().toLowerCase();
  if (proto === "https") return true;
  const origin = typeof req.headers.origin === "string" ? req.headers.origin.trim().toLowerCase() : "";
  return origin.startsWith("https://");
}

function setMudaosAuthCookie(req: IncomingMessage, res: ServerResponse, token: string): void {
  const secure = isHttpsRequest(req) ? "; Secure" : "";
  res.setHeader(
    "Set-Cookie",
    `mudaos_auth_token=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=604800${secure}`,
  );
}

function clearMudaosAuthCookie(req: IncomingMessage, res: ServerResponse): void {
  const secure = isHttpsRequest(req) ? "; Secure" : "";
  res.setHeader(
    "Set-Cookie",
    `mudaos_auth_token=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure}`,
  );
}

function extractMudaosBearerToken(req: IncomingMessage): string {
  const authHeader = String(req.headers.authorization ?? "");
  if (authHeader.startsWith("Bearer ")) {
    return authHeader.slice(7).trim();
  }
  const headerToken = String(req.headers["x-mudaos-token"] ?? "").trim();
  if (headerToken) return headerToken;
  return readCookieValue(req, "mudaos_auth_token");
}

export function hasValidMudaosSession(req: IncomingMessage): boolean {
  const token = extractMudaosBearerToken(req);
  if (!token) return false;
  return Boolean(verifyAuthToken(resolveMudaosDir(), token));
}

export function applyMudaosCors(req: IncomingMessage, res: ServerResponse): boolean {
  const configured = process.env.MUDAOS_CORS_ORIGIN?.trim() || "*";
  const reqOrigin = typeof req.headers.origin === "string" ? req.headers.origin.trim() : "";
  // The public auth endpoints are the entry door from every origin the app is served from (the production domain,
  // Vercel, localhost dev and the desktop shell): a restrictive MUDAOS_CORS_ORIGIN allowlist must not leave them
  // without Access-Control-Allow-Origin, or the browser blocks the captcha/login responses and sign-in is impossible.
  let pathname = "";
  try {
    pathname = new URL(req.url ?? "", "http://internal.invalid").pathname;
  } catch {
    pathname = "";
  }
  const isPublicAuthPath =
    pathname === "/api/mudaos/auth/captcha" ||
    pathname === "/api/mudaos/auth/login" ||
    pathname === "/api/mudaos/auth/register" ||
    pathname === "/api/mudaos/auth/logout";

  if (configured === "*") {
    if (reqOrigin) {
      res.setHeader("Access-Control-Allow-Origin", reqOrigin);
      res.setHeader("Vary", "Origin");
      res.setHeader("Access-Control-Allow-Credentials", "true");
    } else {
      res.setHeader("Access-Control-Allow-Origin", "*");
    }
  } else {
    const allowed = configured
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean);
    if (reqOrigin && (allowed.includes(reqOrigin) || isPublicAuthPath)) {
      res.setHeader("Access-Control-Allow-Origin", reqOrigin);
      res.setHeader("Vary", "Origin");
      res.setHeader("Access-Control-Allow-Credentials", "true");
    }
  }

  res.setHeader("Access-Control-Allow-Methods", "GET, POST, PATCH, PUT, DELETE, OPTIONS");
  res.setHeader(
    "Access-Control-Allow-Headers",
    "Content-Type, Authorization, X-MudaOS-Token, X-MudaOS-Member, X-MudaOS-Node-Token",
  );
  res.setHeader("Access-Control-Allow-Private-Network", "true");

  if ((req.method ?? "").toUpperCase() === "OPTIONS") {
    res.writeHead(204);
    res.end();
    return true;
  }
  return false;
}

export function canBypassMausBotAuthForMudaos(
  req: IncomingMessage,
  method: string,
  path: string,
): boolean {
  if (!path.startsWith("/api/mudaos")) return false;
  if (method === "GET" && path === "/api/mudaos/auth/captcha") return true;
  if (
    method === "POST" &&
    (path === "/api/mudaos/auth/login" ||
      path === "/api/mudaos/auth/register" ||
      path === "/api/mudaos/auth/logout")
  ) {
    return true;
  }
  if (method === "POST" && path === "/api/mudaos/hotmart/webhook") return true;
  if ((method === "GET" || method === "POST") && path.startsWith("/api/mudaos/webhooks/whatsapp/")) {
    return true;
  }
  if (path.startsWith("/api/mudaos/local-nodes/bridge/")) {
    const nodeToken = extractNodeBridgeToken(req);
    return Boolean(nodeToken && findLocalNodeByToken(nodeToken, allRegisteredTenantDirs()));
  }
  const token = extractMudaosBearerToken(req);
  if (!token) return false;
  return Boolean(verifyAuthToken(resolveMudaosDir(), token));
}

export const mudaosRoutes: RouteHandler = async (ctx) => {
  const { path, method, res, json, readBody, url } = ctx;
  if (path.startsWith("/api") && applyMudaosCors(ctx.req, ctx.res)) {
    return;
  }
  if (!path.startsWith("/api/mudaos")) return PASS;

  try {
    if (method === "GET" && path === "/api/mudaos/overview") {
      const company = getCompany();
      const memberEmail = activeMemberEmail(ctx);
      const pmariaRaw = getPmaria();
      const pmaria = {
        ...pmariaRaw,
        personalRootPath: pmariaRaw.personalPaths?.[memberEmail] ?? pmariaRaw.personalRootPath,
        entries: pmariaRaw.entries.filter(
          (e) => e.kind === "COMPANY" || !e.ownerEmail || e.ownerEmail.toLowerCase() === memberEmail,
        ),
      };
      const vaultSecrets = listVaultSecrets();
      const auditLogs = listAuditLogs(100);
      const libraryItems = listLibraryItems();
      const watchers = listWatchers();
      const scheduler = getMudaosSchedulerStatus();
      const tenants = getTenantRegistry();
      const postgres = getPostgresStatus();
      return json(res, 200, {
        company,
        pmaria,
        pmariaFolders: PMARIA_FOLDERS,
        vaultSecrets,
        auditLogs,
        libraryItems,
        watchers,
        scheduler,
        tenants,
        postgres,
        activeMemberEmail: memberEmail,
      });
    }

    if (method === "PATCH" && path === "/api/mudaos/company") {
      const body = (await readBody(ctx.req)) as Record<string, unknown>;
      const current = getCompany();

      if (body.addTeam && typeof body.addTeam === "object") {
        const t = body.addTeam as Record<string, unknown>;
        const name = String(t.name ?? "").trim();
        if (!name) return json(res, 400, { error: "Nome do time obrigatório." });
        current.teams.push({
          id: randomUUID(),
          name,
          description: String(t.description ?? "").trim(),
          lead: String(t.lead ?? "").trim() || "A definir",
        });
        const saved = saveCompany(current);
        appendAudit({ actor: actorLabel(ctx), action: "TEAM_CREATED", resourceType: "COMPANY", severity: "INFO", detail: `Time "${name}" criado.` });
        return json(res, 200, { company: saved });
      }

      if (body.updateTeam && typeof body.updateTeam === "object") {
        const t = body.updateTeam as Record<string, unknown>;
        const teamId = String(t.id ?? "").trim();
        const team = current.teams.find((x) => x.id === teamId);
        if (!team) return json(res, 404, { error: "Time não encontrado." });
        if (typeof t.name === "string" && t.name.trim()) team.name = t.name.trim();
        if (typeof t.lead === "string") team.lead = t.lead.trim() || "A definir";
        if (typeof t.description === "string") team.description = t.description.trim();
        const saved = saveCompany(current);
        appendAudit({ actor: actorLabel(ctx), action: "TEAM_UPDATED", resourceType: "COMPANY", resourceId: team.id, severity: "INFO", detail: `Time "${team.name}" atualizado.` });
        return json(res, 200, { company: saved });
      }

      if (typeof body.deleteTeamId === "string" && body.deleteTeamId.trim()) {
        const teamId = body.deleteTeamId.trim();
        const before = current.teams.length;
        current.teams = current.teams.filter((x) => x.id !== teamId);
        if (current.teams.length === before) return json(res, 404, { error: "Time não encontrado." });
        const saved = saveCompany(current);
        appendAudit({ actor: actorLabel(ctx), action: "TEAM_DELETED", resourceType: "COMPANY", resourceId: teamId, severity: "SENSITIVE", detail: `Time ${teamId} removido.` });
        return json(res, 200, { company: saved });
      }

      if (body.addWorkspace && typeof body.addWorkspace === "object") {
        const w = body.addWorkspace as Record<string, unknown>;
        const name = String(w.name ?? "").trim();
        if (!name) return json(res, 400, { error: "Nome do workspace obrigatório." });
        const teamIds = Array.isArray(w.teamIds) ? w.teamIds.map(String) : [];
        current.workspaces.push({
          id: randomUUID(),
          name,
          teamId: typeof w.teamId === "string" && w.teamId ? w.teamId : (teamIds[0] ?? null),
          teamIds,
          description: String(w.description ?? "").trim(),
          instructions: String(w.instructions ?? "").trim(),
        });
        const saved = saveCompany(current);
        appendAudit({ actor: actorLabel(ctx), action: "WORKSPACE_CREATED", resourceType: "COMPANY", severity: "INFO", detail: `Workspace "${name}" criado.` });
        return json(res, 200, { company: saved });
      }

      if (body.updateWorkspace && typeof body.updateWorkspace === "object") {
        const w = body.updateWorkspace as Record<string, unknown>;
        const wsId = String(w.id ?? "").trim();
        const ws = current.workspaces.find((x) => x.id === wsId);
        if (!ws) return json(res, 404, { error: "Workspace não encontrado." });
        if (typeof w.name === "string" && w.name.trim()) ws.name = w.name.trim();
        if (typeof w.description === "string") ws.description = w.description.trim();
        if (typeof w.instructions === "string") ws.instructions = w.instructions.trim();
        if (Array.isArray(w.teamIds)) {
          ws.teamIds = w.teamIds.map(String);
          ws.teamId = ws.teamIds[0] ?? null;
        }
        const saved = saveCompany(current);
        appendAudit({ actor: actorLabel(ctx), action: "WORKSPACE_UPDATED", resourceType: "COMPANY", resourceId: ws.id, severity: "INFO", detail: `Workspace "${ws.name}" atualizado.` });
        return json(res, 200, { company: saved });
      }

      if (typeof body.deleteWorkspaceId === "string" && body.deleteWorkspaceId.trim()) {
        const wsId = body.deleteWorkspaceId.trim();
        if (current.workspaces.length <= 1) {
          return json(res, 400, { error: "A empresa precisa manter pelo menos 1 workspace." });
        }
        current.workspaces = current.workspaces.filter((x) => x.id !== wsId);
        if (current.activeWorkspaceId === wsId) {
          current.activeWorkspaceId = current.workspaces[0]?.id;
        }
        const saved = saveCompany(current);
        appendAudit({ actor: actorLabel(ctx), action: "WORKSPACE_DELETED", resourceType: "COMPANY", resourceId: wsId, severity: "SENSITIVE", detail: `Workspace ${wsId} removido.` });
        return json(res, 200, { company: saved });
      }

      if (body.addMember && typeof body.addMember === "object") {
        const m = body.addMember as Record<string, unknown>;
        const name = String(m.name ?? "").trim();
        const email = String(m.email ?? "").trim().toLowerCase();
        if (!name || !email) return json(res, 400, { error: "Nome e e-mail do colaborador são obrigatórios." });
        const role = (["OWNER", "ADMIN", "MEMBER", "AUDITOR"].includes(String(m.role))
          ? String(m.role)
          : "MEMBER") as "OWNER" | "ADMIN" | "MEMBER" | "AUDITOR";
        current.members = current.members ?? [];
        current.members.push({
          id: randomUUID(),
          name,
          email,
          role,
          teamId: typeof m.teamId === "string" && m.teamId ? m.teamId : null,
          monthlyCreditCap: Number(m.monthlyCreditCap ?? 5000) || 5000,
          creditsUsed: 0,
        });
        const saved = saveCompany(current);
        appendAudit({ actor: actorLabel(ctx), action: "MEMBER_ADDED", resourceType: "COMPANY", severity: "SENSITIVE", detail: `Colaborador "${name}" (${email}) adicionado com papel ${role}.` });
        return json(res, 200, { company: saved });
      }

      if (body.updateTeamBots && typeof body.updateTeamBots === "object") {
        const u = body.updateTeamBots as Record<string, unknown>;
        const teamId = String(u.teamId ?? "").trim();
        const team = current.teams.find((t) => t.id === teamId);
        if (!team) return json(res, 404, { error: "Time não encontrado." });
        team.allowedBotIds = Array.isArray(u.allowedBotIds) ? u.allowedBotIds.map(String) : [];
        const saved = saveCompany(current);
        appendAudit({
          actor: actorLabel(ctx),
          action: "TEAM_BOTS_UPDATED",
          resourceType: "COMPANY",
          resourceId: team.id,
          severity: "SENSITIVE",
          detail: `Agentes do time "${team.name}" atualizados (${team.allowedBotIds.length ? `${team.allowedBotIds.length} selecionados` : "todos liberados"}).`,
        });
        return json(res, 200, { company: saved });
      }

      const updated = saveCompany({
        ...current,
        name: typeof body.name === "string" && body.name.trim() ? body.name.trim() : current.name,
        cnpj: typeof body.cnpj === "string" ? body.cnpj.trim() : current.cnpj,
        industry: typeof body.industry === "string" ? body.industry.trim() : current.industry,
        plan: typeof body.plan === "string" ? body.plan.trim() : current.plan,
        monthlyCreditLimit: typeof body.monthlyCreditLimit === "number" && body.monthlyCreditLimit > 0 ? body.monthlyCreditLimit : current.monthlyCreditLimit,
        privacyPolicy: typeof body.privacyPolicy === "string" ? body.privacyPolicy.trim() : current.privacyPolicy,
        activeWorkspaceId: typeof body.activeWorkspaceId === "string" ? body.activeWorkspaceId : current.activeWorkspaceId,
      });
      appendAudit({ actor: actorLabel(ctx), action: "COMPANY_UPDATED", resourceType: "COMPANY", severity: "INFO", detail: `Dados corporativos de "${updated.name}" atualizados.` });
      return json(res, 200, { company: updated });
    }

    if (method === "POST" && path === "/api/mudaos/tenants") {
      const body = (await readBody(ctx.req)) as Record<string, unknown>;
      const reg = createOrSwitchTenant({
        id: typeof body.id === "string" ? body.id : undefined,
        name: typeof body.name === "string" ? body.name : undefined,
        plan: typeof body.plan === "string" ? body.plan : undefined,
      });
      const active = reg.tenants.find((t) => t.id === reg.activeTenantId) ?? reg.tenants[0]!;
      const company = getCompany();
      const pgSync = await syncTenantToPostgres({
        tenant: active,
        company: company as unknown as Record<string, unknown>,
        members: company.members ?? [],
        counts: {
          pmaria: getPmaria().entries.length,
          vault: listVaultSecrets().length,
          library: listLibraryItems().length,
          watchers: listWatchers().length,
        },
      });
      appendAudit({
        actor: actorLabel(ctx),
        action: body.id ? "TENANT_SWITCHED" : "TENANT_CREATED",
        resourceType: "COMPANY",
        resourceId: active.id,
        severity: "INFO",
        detail: `Empresa ativa: "${active.name}" (${active.id}). PostgreSQL: ${pgSync.synced ? "sincronizado" : pgSync.error ?? "local"}.`,
      });
      return json(res, 200, { ok: true, tenants: reg, postgres: getPostgresStatus(), pgSync });
    }

    if (method === "POST" && path === "/api/mudaos/postgres/sync") {
      const result = await syncAllMudaosToPostgres(resolveMudaosDir());
      return json(res, result.synced ? 200 : 502, result);
    }

    // --- Auth, Captcha, SaaS & Hotmart ---
    const mudaosDir = resolveMudaosDir();
    const getAuthUser = () => {
      const token = extractMudaosBearerToken(ctx.req);
      if (!token) return null;
      const payload = verifyAuthToken(mudaosDir, token);
      if (!payload) return null;
      const state = loadAuthSaasState(mudaosDir);
      return state.users.find((u) => u.id === payload.userId) ?? null;
    };

    const getScopedTenantDir = (): string => {
      const user = getAuthUser();
      if (user && user.role !== "SUPER_ADMIN" && user.tenantId) {
        return getTenantDataDir(user.tenantId);
      }
      return getTenantDataDir();
    };

    if (method === "GET" && path === "/api/mudaos/auth/captcha") {
      return json(res, 200, createMathCaptcha(mudaosDir));
    }

    if (method === "GET" && path === "/api/mudaos/auth/me") {
      const user = getAuthUser();
      if (!user) return json(res, 401, { error: "Não autenticado." });
      const reg = getTenantRegistry();
      const sub = ensureTenantSubscription(
        mudaosDir,
        user.tenantId,
        reg.tenants.find((t) => t.id === user.tenantId)?.name ?? "Empresa",
      );
      return json(res, 200, { user: sanitizeUser(user), subscription: sub });
    }

    if (method === "POST" && path === "/api/mudaos/auth/login") {
      const body = (await readBody(ctx.req)) as Record<string, unknown>;
      const email = String(body.email ?? "").trim();
      const password = String(body.password ?? "");
      const captchaToken = String(body.captchaToken ?? "");
      const captchaAnswer = body.captchaAnswer;
      if (!verifyMathCaptcha(mudaosDir, captchaToken, captchaAnswer)) {
        return json(res, 400, { error: "Captcha de somatória incorreto ou expirado." });
      }
      const user = authenticateUser(mudaosDir, email, password);
      if (!user) {
        return json(res, 401, { error: "E-mail ou senha inválidos." });
      }
      const token = issueAuthToken(mudaosDir, user);
      const reg = createOrSwitchTenant({ id: user.tenantId });
      const sub = ensureTenantSubscription(
        mudaosDir,
        user.tenantId,
        reg.tenants.find((t) => t.id === user.tenantId)?.name ?? "Empresa",
      );
      appendAudit({
        actor: user.email,
        action: "AUTH_LOGIN",
        resourceType: "COMPANY",
        severity: "INFO",
        detail: `Login realizado (${user.role}).`,
      });
      setMudaosAuthCookie(ctx.req, res, token);
      return json(res, 200, { token, user: sanitizeUser(user), subscription: sub });
    }

    if (method === "POST" && path === "/api/mudaos/auth/register") {
      const body = (await readBody(ctx.req)) as Record<string, unknown>;
      const companyName = String(body.companyName ?? "").trim();
      const name = String(body.name ?? "").trim();
      const email = String(body.email ?? "").trim();
      const password = String(body.password ?? "");
      const planRaw = String(body.plan ?? "Pro");
      const plan: SubscriptionPlan =
        planRaw === "Starter" || planRaw === "Enterprise" ? planRaw : "Pro";
      const captchaToken = String(body.captchaToken ?? "");
      const captchaAnswer = body.captchaAnswer;
      if (!verifyMathCaptcha(mudaosDir, captchaToken, captchaAnswer)) {
        return json(res, 400, { error: "Captcha de somatória incorreto ou expirado." });
      }
      if (!companyName || !name || !email || password.length < 6) {
        return json(res, 400, { error: "Preencha empresa, nome, e-mail e senha (mín. 6 caracteres)." });
      }
      const reg = createOrSwitchTenant({ name: companyName, plan });
      const activeTenant = reg.tenants.find((t) => t.id === reg.activeTenantId)!;
      const created = registerCompanyUser(mudaosDir, {
        email,
        name,
        password,
        tenantId: activeTenant.id,
        tenantName: activeTenant.name,
        plan,
      });
      if (!created.ok) {
        return json(res, 400, { error: created.error });
      }
      initBlankTenantCompany(activeTenant.id, activeTenant.name, plan);
      const token = issueAuthToken(mudaosDir, created.user);
      appendAudit({
        actor: created.user.email,
        action: "SAAS_REGISTER",
        resourceType: "COMPANY",
        severity: "INFO",
        detail: `Nova empresa cadastrada: "${activeTenant.name}" (plano ${plan}).`,
      });
      setMudaosAuthCookie(ctx.req, res, token);
      return json(res, 201, {
        token,
        user: sanitizeUser(created.user),
        subscription: created.subscription,
        tenant: activeTenant,
      });
    }

    if (method === "POST" && path === "/api/mudaos/auth/logout") {
      clearMudaosAuthCookie(ctx.req, res);
      return json(res, 200, { ok: true });
    }

    if (method === "GET" && path === "/api/mudaos/saas/overview") {
      const user = getAuthUser();
      if (!user || user.role !== "SUPER_ADMIN") {
        return json(res, 403, { error: "Acesso restrito ao Super-Admin." });
      }
      const reg = getTenantRegistry();
      loadAuthSaasState(mudaosDir);
      for (const t of reg.tenants) {
        ensureTenantSubscription(mudaosDir, t.id, t.name, (t.plan as SubscriptionPlan) || "Enterprise");
      }
      const updated = loadAuthSaasState(mudaosDir);
      return json(res, 200, {
        config: publicSaasConfig(updated.config),
        subscriptions: updated.subscriptions,
        users: updated.users.map(sanitizeUser),
      });
    }

    if (method === "PATCH" && path === "/api/mudaos/saas/config") {
      const user = getAuthUser();
      if (!user || user.role !== "SUPER_ADMIN") {
        return json(res, 403, { error: "Acesso restrito ao Super-Admin." });
      }
      const body = (await readBody(ctx.req)) as Record<string, unknown>;
      const state = loadAuthSaasState(mudaosDir);
      if (typeof body.hotmartEnabled === "boolean") state.config.hotmartEnabled = body.hotmartEnabled;
      if (typeof body.hotmartHottok === "string" && body.hotmartHottok.trim()) {
        state.config.hotmartHottok = body.hotmartHottok.trim();
      }
      if (typeof body.hotmartProductId === "string") state.config.hotmartProductId = body.hotmartProductId.trim();
      if (typeof body.hotmartCheckoutUrl === "string") state.config.hotmartCheckoutUrl = body.hotmartCheckoutUrl.trim();
      if (typeof body.cloudServerUrl === "string") state.config.cloudServerUrl = body.cloudServerUrl.trim();
      if (typeof body.localAgentUrl === "string") state.config.localAgentUrl = body.localAgentUrl.trim();
      if (typeof body.trialDays === "number" && Number.isFinite(body.trialDays)) {
        state.config.trialDays = Math.max(1, Math.min(90, Math.round(body.trialDays)));
      }
      if (body.plans && typeof body.plans === "object") {
        const p = body.plans as Record<string, unknown>;
        if (typeof p.Starter === "number") state.config.plans.Starter = p.Starter;
        if (typeof p.Pro === "number") state.config.plans.Pro = p.Pro;
        if (typeof p.Enterprise === "number") state.config.plans.Enterprise = p.Enterprise;
      }
      saveAuthSaasState(mudaosDir, state);
      appendAudit({
        actor: user.email,
        action: "SAAS_CONFIG_UPDATED",
        resourceType: "COMPANY",
        severity: "INFO",
        detail: `Configurações SaaS/Hotmart atualizadas.`,
      });
      return json(res, 200, { ok: true, config: publicSaasConfig(state.config) });
    }

    if (method === "POST" && path === "/api/mudaos/saas/test-server") {
      const user = getAuthUser();
      if (!user || user.role !== "SUPER_ADMIN") {
        return json(res, 403, { error: "Acesso restrito ao Super-Admin." });
      }
      const body = (await readBody(ctx.req)) as Record<string, unknown>;
      const targetUrl = String(body.url ?? "").trim().replace(/\/+$/, "");
      if (!targetUrl) return json(res, 400, { ok: false, error: "Informe a URL do servidor." });
      const started = Date.now();
      try {
        const resp = await fetch(`${targetUrl}/api/mudaos/auth/captcha`);
        return json(res, 200, { ok: resp.ok, status: resp.status, latencyMs: Date.now() - started });
      } catch (err) {
        return json(res, 200, {
          ok: false,
          latencyMs: Date.now() - started,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }

    if (method === "PATCH" && path.startsWith("/api/mudaos/saas/subscriptions/")) {
      const user = getAuthUser();
      if (!user || user.role !== "SUPER_ADMIN") {
        return json(res, 403, { error: "Acesso restrito ao Super-Admin." });
      }
      const tenantId = decodeURIComponent(path.slice("/api/mudaos/saas/subscriptions/".length));
      const body = (await readBody(ctx.req)) as Record<string, unknown>;
      const state = loadAuthSaasState(mudaosDir);
      const sub = state.subscriptions.find((s) => s.tenantId === tenantId);
      if (!sub) return json(res, 404, { error: "Assinatura não encontrada." });
      if (body.plan === "Starter" || body.plan === "Pro" || body.plan === "Enterprise") {
        sub.plan = body.plan;
        sub.priceCents = (state.config.plans[body.plan] ?? 497) * 100;
      }
      if (
        body.status === "trial" ||
        body.status === "active" ||
        body.status === "past_due" ||
        body.status === "canceled"
      ) {
        sub.status = body.status as SubscriptionStatus;
      }
      if (typeof body.currentPeriodEnd === "string" && body.currentPeriodEnd.trim()) {
        sub.currentPeriodEnd = body.currentPeriodEnd.trim();
      }
      sub.provider = "manual";
      sub.updatedAt = new Date().toISOString();
      saveAuthSaasState(mudaosDir, state);
      appendAudit({
        actor: user.email,
        action: "SAAS_SUBSCRIPTION_UPDATED",
        resourceType: "COMPANY",
        severity: "INFO",
        detail: `Assinatura ${sub.tenantName}: ${sub.plan} (${sub.status}).`,
      });
      return json(res, 200, { ok: true, subscription: sub });
    }

    if (method === "POST" && path === "/api/mudaos/webhooks/hotmart") {
      const state = loadAuthSaasState(mudaosDir);
      const hottokHeader = String(ctx.req.headers["x-hotmart-hottok"] ?? "").trim();
      if (state.config.hotmartHottok && hottokHeader !== state.config.hotmartHottok) {
        return json(res, 401, { error: "Hottok inválido." });
      }
      const body = (await readBody(ctx.req)) as Record<string, unknown>;
      const event = String(body.event ?? "");
      const data = (body.data && typeof body.data === "object" ? body.data : {}) as Record<string, unknown>;
      const buyer = (data.buyer && typeof data.buyer === "object" ? data.buyer : {}) as Record<string, unknown>;
      const purchase = (data.purchase && typeof data.purchase === "object" ? data.purchase : {}) as Record<string, unknown>;
      const subscriber = (data.subscriber && typeof data.subscriber === "object" ? data.subscriber : {}) as Record<string, unknown>;
      const buyerEmail = String(buyer.email ?? "").trim().toLowerCase();
      const sub = state.subscriptions.find((s) => s.buyerEmail?.toLowerCase() === buyerEmail);
      if (sub) {
        if (event === "PURCHASE_APPROVED" || event === "PURCHASE_COMPLETE") {
          sub.status = "active";
          sub.provider = "hotmart";
          sub.hotmartTransaction = String(purchase.transaction ?? sub.hotmartTransaction ?? "");
          sub.hotmartSubscriberCode = String(subscriber.code ?? sub.hotmartSubscriberCode ?? "");
          sub.currentPeriodEnd = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
        } else if (event === "SUBSCRIPTION_CANCELLATION" || event === "PURCHASE_REFUNDED") {
          sub.status = "canceled";
        } else if (event === "PURCHASE_DELAYED") {
          sub.status = "past_due";
        }
        sub.updatedAt = new Date().toISOString();
        saveAuthSaasState(mudaosDir, state);
      }
      appendAudit({
        actor: "hotmart-webhook",
        action: "HOTMART_WEBHOOK",
        resourceType: "COMPANY",
        severity: "INFO",
        detail: `Evento Hotmart: ${event || "desconhecido"}.`,
      });
      return json(res, 200, { ok: true, received: event });
    }

    // --- 10 Labs / AI Ops Features ---
    if (method === "GET" && path === "/api/mudaos/labs/overview") {
      const tenantDir = getScopedTenantDir();
      const labs = loadLabsState(tenantDir);
      const pmariaCount = getPmaria().entries.length;
      const watchersCount = listWatchers().length;
      const pendingApprovals = labs.approvals.filter((a) => a.status === "pending").length;
      const healthScore = Math.max(
        35,
        Math.min(100, 72 + (pmariaCount > 0 ? 12 : 0) + (watchersCount > 0 ? 8 : 0) - pendingApprovals * 5),
      );
      return json(res, 200, {
        labs,
        packs: BUSINESS_PACKS,
        health: {
          score: healthScore,
          pendingApprovals,
          pmariaCount,
          watchersCount,
          bottlenecks: [
            ...(pendingApprovals > 0 ? [`${pendingApprovals} ação(ões) crítica(s) aguardando aprovação em duas chaves.`] : []),
            ...(pmariaCount < 3 ? ["Poucos documentos no Brain PMARIA para grounding estrito."] : []),
          ],
        },
      });
    }

    if (method === "POST" && path === "/api/mudaos/labs/war-room") {
      const tenantDir = getScopedTenantDir();
      const body = (await readBody(ctx.req)) as Record<string, unknown>;
      const topic = String(body.topic ?? "").trim();
      const agents = Array.isArray(body.agents) ? body.agents.map(String) : [];
      if (!topic) return json(res, 400, { error: "Informe o tema da Sala de Guerra." });
      const session = runWarRoomSession(tenantDir, topic, agents);
      upsertPmariaEntry({
        kind: "COMPANY",
        folderPath: "01_Projetos",
        title: `Ata War Room: ${topic}`,
        content: `${session.conclusion}\n\n${session.messages.map((m) => `- ${m.agent} (${m.stance}): ${m.argument}`).join("\n")}`,
        tags: ["war-room", "ata"],
      });
      return json(res, 201, { ok: true, session });
    }

    if (method === "POST" && path === "/api/mudaos/labs/simulate") {
      const tenantDir = getScopedTenantDir();
      const body = (await readBody(ctx.req)) as Record<string, unknown>;
      const hypothesis = String(body.hypothesis ?? "").trim();
      const workspaceId = String(body.workspaceId ?? "ws_default");
      if (!hypothesis) return json(res, 400, { error: "Informe a hipótese de decisão." });
      const simulation = runDecisionSimulation(tenantDir, hypothesis, workspaceId);
      return json(res, 201, { ok: true, simulation });
    }

    if (method === "PATCH" && path === "/api/mudaos/labs/finops") {
      const tenantDir = getScopedTenantDir();
      const body = (await readBody(ctx.req)) as Record<string, unknown>;
      const workspaceId = String(body.workspaceId ?? "ws_default");
      const labs = loadLabsState(tenantDir);
      const current = labs.finops[workspaceId] ?? {
        workspaceId,
        monthlyCapBrl: 1500,
        spentBrl: 0,
        alertAtPercent: 80,
        autoFallbackModel: "gemini-2.5-flash",
      };
      if (typeof body.monthlyCapBrl === "number") current.monthlyCapBrl = body.monthlyCapBrl;
      if (typeof body.alertAtPercent === "number") current.alertAtPercent = body.alertAtPercent;
      if (typeof body.autoFallbackModel === "string") current.autoFallbackModel = body.autoFallbackModel;
      labs.finops[workspaceId] = current;
      saveLabsState(tenantDir, labs);
      return json(res, 200, { ok: true, rule: current });
    }

    if (method === "GET" && path === "/api/mudaos/saas/brain-zip") {
      const zipFile = join(mudaosDir, "brain-template.zip");
      if (!existsSync(zipFile)) return json(res, 200, { exists: false });
      const st = statSync(zipFile);
      return json(res, 200, { exists: true, sizeBytes: st.size, updatedAt: st.mtime.toISOString() });
    }

    if (method === "POST" && path === "/api/mudaos/saas/brain-zip") {
      const body = (await readBody(ctx.req)) as Record<string, unknown>;
      const base64 = String(body.base64 ?? "").trim();
      if (!base64) return json(res, 400, { error: "Arquivo ZIP vazio." });
      const cleanB64 = base64.includes(",") ? base64.split(",")[1]! : base64;
      const buf = Buffer.from(cleanB64, "base64");
      mkdirSync(mudaosDir, { recursive: true });
      const zipFile = join(mudaosDir, "brain-template.zip");
      writeFileSync(zipFile, buf);
      return json(res, 200, { ok: true, sizeBytes: buf.length });
    }

    if (method === "POST" && path === "/api/mudaos/pmaria/init-brain") {
      const body = (await readBody(ctx.req)) as Record<string, unknown>;
      const targetDir = String(body.targetDir ?? "").trim();
      const kind = body.kind === "PERSONAL" ? "PERSONAL" : "COMPANY";
      const explicitZip = body.zipPath ? String(body.zipPath).trim() : "";
      const defaultZip = join(mudaosDir, "brain-template.zip");
      const zipPath = explicitZip || (existsSync(defaultZip) ? defaultZip : "");
      if (!targetDir) {
        return json(res, 400, { error: "Informe o caminho da pasta local do Google Drive." });
      }
      mkdirSync(targetDir, { recursive: true });
      if (zipPath) {
        if (!existsSync(zipPath)) {
          return json(res, 404, { error: `Arquivo ZIP não encontrado: ${zipPath}` });
        }
        await execFileAsync("unzip", ["-o", zipPath, "-d", targetDir]);
      } else {
        const folders = ["1 Projetos", "2 Memória", "3 Áreas", "4 Recursos", "5 Inbox", "6 Arquivo"];
        for (const f of folders) {
          mkdirSync(join(targetDir, f), { recursive: true });
        }
        const routerContent =
          "# Br[AI]n — Roteador PMARIA\n\nEstrutura padrão PMARIA: 1 Projetos, 2 Memória, 3 Áreas, 4 Recursos, 5 Inbox, 6 Arquivo.\n";
        if (!existsSync(join(targetDir, "CLAUDE.md"))) {
          writeFileSync(join(targetDir, "CLAUDE.md"), routerContent, "utf-8");
        }
        if (!existsSync(join(targetDir, "AGENTS.md"))) {
          writeFileSync(join(targetDir, "AGENTS.md"), routerContent, "utf-8");
        }
        if (!existsSync(join(targetDir, "2 Memória", "me.md"))) {
          writeFileSync(join(targetDir, "2 Memória", "me.md"), "# Identidade & Contexto\n\nDescreva aqui o contexto da empresa.\n", "utf-8");
        }
        if (!existsSync(join(targetDir, "2 Memória", "memory.md"))) {
          writeFileSync(join(targetDir, "2 Memória", "memory.md"), "# Memória Operacional\n\nRegistro contínuo de decisões e projetos.\n", "utf-8");
        }
      }
      const summary = scanLocalPmariaFolder(targetDir, kind);
      return json(res, 200, { ok: true, targetDir, usedZip: Boolean(zipPath), summary, pmaria: getPmaria() });
    }

    // --- Suporte Técnico (Chamados para Super-Admin) ---
    if (method === "GET" && path === "/api/mudaos/support/tickets") {
      const user = getAuthUser();
      const allTickets = listSupportTickets(mudaosDir);
      const tickets =
        user && user.role !== "SUPER_ADMIN"
          ? allTickets.filter((t) => !t.authorEmail || t.authorEmail.toLowerCase() === user.email.toLowerCase())
          : allTickets;
      return json(res, 200, { tickets });
    }

    if (method === "POST" && path === "/api/mudaos/support/tickets") {
      const body = (await readBody(ctx.req)) as Record<string, unknown>;
      const title = String(body.title ?? "").trim();
      const description = String(body.description ?? "").trim();
      const category = String(body.category ?? "ajuste") as SupportCategory;
      const authorName = String(body.authorName ?? "Usuário").trim();
      const authorEmail = String(body.authorEmail ?? "").trim();
      const workspaceName = body.workspaceName ? String(body.workspaceName).trim() : undefined;
      if (!title || !description) {
        return json(res, 400, { error: "Informe título e descrição do chamado." });
      }
      const ticket = createSupportTicket(mudaosDir, {
        title,
        description,
        category,
        authorName,
        authorEmail,
        workspaceName,
      });
      return json(res, 201, { ok: true, ticket });
    }

    if (method === "POST" && path.startsWith("/api/mudaos/support/tickets/") && path.endsWith("/messages")) {
      const id = path.slice("/api/mudaos/support/tickets/".length, -"/messages".length);
      const body = (await readBody(ctx.req)) as Record<string, unknown>;
      const text = String(body.text ?? "").trim();
      const senderName = String(body.senderName ?? "Usuário").trim();
      const senderRole = body.senderRole === "admin" ? "admin" : "user";
      if (!text) return json(res, 400, { error: "Mensagem vazia." });
      const updated = addSupportMessage(mudaosDir, id, { senderName, senderRole, text });
      if (!updated) return json(res, 404, { error: "Chamado não encontrado." });
      return json(res, 200, { ok: true, ticket: updated });
    }

    if (method === "POST" && path.startsWith("/api/mudaos/support/tickets/") && path.endsWith("/call")) {
      const id = path.slice("/api/mudaos/support/tickets/".length, -"/call".length);
      const body = (await readBody(ctx.req)) as Record<string, unknown>;
      const calling = body.calling !== false;
      const updated = setSupportTicketCall(mudaosDir, id, calling);
      if (!updated) return json(res, 404, { error: "Chamado não encontrado." });
      return json(res, 200, { ok: true, ticket: updated });
    }

    if (method === "PATCH" && path.startsWith("/api/mudaos/support/tickets/")) {
      const id = path.slice("/api/mudaos/support/tickets/".length);
      const body = (await readBody(ctx.req)) as Record<string, unknown>;
      const status = body.status ? (String(body.status) as SupportStatus) : undefined;
      const adminReply = body.adminReply !== undefined ? String(body.adminReply) : undefined;
      const updated = updateSupportTicket(mudaosDir, id, { status, adminReply });
      if (!updated) return json(res, 404, { error: "Chamado não encontrado." });
      return json(res, 200, { ok: true, ticket: updated });
    }

    if (method === "POST" && path === "/api/mudaos/labs/approvals") {
      const tenantDir = getScopedTenantDir();
      const body = (await readBody(ctx.req)) as Record<string, unknown>;
      const action = String(body.action ?? "").trim();
      if (!action) return json(res, 400, { error: "Descreva a ação." });
      const labs = loadLabsState(tenantDir);
      const item = {
        id: `apr_${randomUUID().slice(0, 8)}`,
        action,
        requestedBy: String(body.requestedBy ?? "Agente"),
        risk: (body.risk === "SENSITIVE" ? "SENSITIVE" : "CRITICAL") as "SENSITIVE" | "CRITICAL",
        status: "pending" as const,
        createdAt: new Date().toISOString(),
      };
      labs.approvals.unshift(item);
      saveLabsState(tenantDir, labs);
      return json(res, 201, { ok: true, approval: item });
    }

    if (method === "PATCH" && path.startsWith("/api/mudaos/labs/approvals/")) {
      const tenantDir = getScopedTenantDir();
      const id = decodeURIComponent(path.slice("/api/mudaos/labs/approvals/".length));
      const body = (await readBody(ctx.req)) as Record<string, unknown>;
      const status = body.status === "approved" ? "approved" : "rejected";
      const labs = loadLabsState(tenantDir);
      const item = labs.approvals.find((a) => a.id === id);
      if (!item) return json(res, 404, { error: "Aprovação não encontrada." });
      item.status = status;
      item.resolvedAt = new Date().toISOString();
      item.resolvedBy = getAuthUser()?.email ?? "admin";
      saveLabsState(tenantDir, labs);
      appendAudit({
        actor: item.resolvedBy,
        action: `TWO_KEY_${status.toUpperCase()}`,
        resourceType: "COMPANY",
        severity: "SENSITIVE",
        detail: `Aprovação em duas chaves (${status}): ${item.action}`,
      });
      return json(res, 200, { ok: true, approval: item });
    }

    if (method === "POST" && path === "/api/mudaos/labs/packs/install") {
      const tenantDir = getScopedTenantDir();
      const body = (await readBody(ctx.req)) as Record<string, unknown>;
      const packId = String(body.packId ?? "");
      const pack = BUSINESS_PACKS.find((p) => p.id === packId);
      if (!pack) return json(res, 404, { error: "Cápsula não encontrada." });
      const labs = loadLabsState(tenantDir);
      if (!labs.installedPacks.includes(pack.id)) {
        labs.installedPacks.push(pack.id);
        saveLabsState(tenantDir, labs);
      }
      const company = getCompany();
      const base = `http://127.0.0.1:${ctx.req.socket.localPort || 3000}`;
      const headers: Record<string, string> = ctx.req.headers.authorization
        ? { Authorization: String(ctx.req.headers.authorization) }
        : {};
      let existingBots: Array<{ id: string; name: string }> = [];
      try {
        const botsRes = await fetch(`${base}/api/bots?messages=0`, { headers, signal: AbortSignal.timeout(4000) });
        if (botsRes.ok) {
          const botsData = (await botsRes.json()) as { bots?: Array<{ id: string; name: string }> };
          existingBots = botsData.bots ?? [];
        }
      } catch {
        // ignore
      }

      const createdBots: string[] = [];
      for (const teamName of pack.teams) {
        let team = company.teams.find((t) => t.name === teamName);
        if (!team) {
          team = {
            id: `team_${randomUUID().slice(0, 8)}`,
            name: teamName,
            lead: "Líder Operacional",
            description: pack.description,
            allowedBotIds: [],
          };
          company.teams.push(team);
        }

        const botName = `Agente ${teamName}`;
        let bot = existingBots.find((b) => b.name.toLowerCase() === botName.toLowerCase());
        if (!bot) {
          try {
            const createRes = await fetch(`${base}/api/bots`, {
              method: "POST",
              headers: { "Content-Type": "application/json", ...headers },
              body: JSON.stringify({
                name: botName,
                systemPrompt: `Você é o agente especialista do time "${teamName}" na cápsula "${pack.name}". ${pack.description}`,
              }),
              signal: AbortSignal.timeout(4000),
            });
            if (createRes.ok) {
              const created = (await createRes.json()) as { bot?: { id: string; name: string }; id?: string };
              const newId = created.bot?.id ?? created.id;
              if (newId) {
                bot = { id: newId, name: botName };
                existingBots.push(bot);
                createdBots.push(botName);
              }
            }
          } catch {
            // ignore
          }
        }
        if (bot) {
          team.allowedBotIds = team.allowedBotIds ?? [];
          if (!team.allowedBotIds.includes(bot.id)) {
            team.allowedBotIds.push(bot.id);
          }
        }
      }
      saveCompany(company);
      upsertPmariaEntry({
        kind: "COMPANY",
        folderPath: "04_Recursos",
        title: `Cápsula Instalada: ${pack.name}`,
        content: `${pack.description}\n\nTimes: ${pack.teams.join(", ")}\nAgentes criados: ${createdBots.length > 0 ? createdBots.join(", ") : "já existentes mantidos"}`,
        tags: ["pack", pack.id],
      });
      return json(res, 200, { ok: true, pack, createdBots });
    }

    if (method === "POST" && path === "/api/mudaos/labs/grounding-check") {
      const body = (await readBody(ctx.req)) as Record<string, unknown>;
      const claim = String(body.claim ?? "").trim();
      const hits = searchPmaria(claim).slice(0, 3);
      return json(res, 200, {
        grounded: hits.length > 0,
        citations: hits.map((h) => ({ id: h.id, title: h.title, folder: h.folderPath })),
      });
    }

    if (method === "POST" && path === "/api/mudaos/labs/shadow") {
      const tenantDir = getScopedTenantDir();
      const body = (await readBody(ctx.req)) as Record<string, unknown>;
      const evaluation = evaluateShadowResponse(
        tenantDir,
        String(body.agentName ?? "Agente Sombra"),
        String(body.prompt ?? ""),
        String(body.shadowResponse ?? ""),
        String(body.referenceResponse ?? ""),
      );
      return json(res, 201, { ok: true, evaluation });
    }

    if (method === "POST" && path === "/api/mudaos/labs/lgpd/mask") {
      const body = (await readBody(ctx.req)) as Record<string, unknown>;
      return json(res, 200, { masked: maskPiiText(String(body.text ?? "")) });
    }

    if (method === "PATCH" && path === "/api/mudaos/labs/lgpd") {
      const tenantDir = getScopedTenantDir();
      const body = (await readBody(ctx.req)) as Record<string, unknown>;
      const labs = loadLabsState(tenantDir);
      if (typeof body.autoMaskPii === "boolean") labs.lgpd.autoMaskPii = body.autoMaskPii;
      saveLabsState(tenantDir, labs);
      return json(res, 200, { ok: true, lgpd: labs.lgpd });
    }

    if (method === "PATCH" && path === "/api/mudaos/labs/direct-ceo") {
      const tenantDir = getScopedTenantDir();
      const body = (await readBody(ctx.req)) as Record<string, unknown>;
      const labs = loadLabsState(tenantDir);
      if (typeof body.enabled === "boolean") labs.directCeo.enabled = body.enabled;
      if (body.channel === "whatsapp" || body.channel === "telegram") labs.directCeo.channel = body.channel;
      if (body.provider === "none" || body.provider === "evolution" || body.provider === "cloud_api") {
        labs.directCeo.provider = body.provider;
      }
      if (typeof body.destination === "string") labs.directCeo.destination = body.destination.trim();
      if (typeof body.dailyTime === "string") labs.directCeo.dailyTime = body.dailyTime;
      if (typeof body.evolutionUrl === "string") labs.directCeo.evolutionUrl = body.evolutionUrl.trim();
      if (typeof body.evolutionInstance === "string") labs.directCeo.evolutionInstance = body.evolutionInstance.trim();
      if (typeof body.evolutionApiKey === "string" && body.evolutionApiKey.trim()) {
        labs.directCeo.evolutionApiKey = body.evolutionApiKey.trim();
      }
      if (typeof body.cloudPhoneNumberId === "string") labs.directCeo.cloudPhoneNumberId = body.cloudPhoneNumberId.trim();
      if (typeof body.cloudAccessToken === "string" && body.cloudAccessToken.trim()) {
        labs.directCeo.cloudAccessToken = body.cloudAccessToken.trim();
      }
      let preview: string | undefined;
      let delivery: { sent: boolean; error?: string } | undefined;
      if (body.sendTest === true) {
        labs.directCeo.lastSentAt = new Date().toISOString();
        const pending = labs.approvals.filter((a) => a.status === "pending").length;
        preview = `[MudaOS Direct-to-CEO • ${labs.directCeo.dailyTime}]\nDestino: ${labs.directCeo.destination || "não informado"}\n• Aprovações pendentes (2 chaves): ${pending}\n• Documentos no Brain PMARIA: ${getPmaria().entries.length}\n• Vigias 24/7 ativos: ${listWatchers().length}\nResponda APROVAR para liberar pendências.`;
        delivery = await sendWhatsAppMessage(labs.directCeo, preview);
      }
      saveLabsState(tenantDir, labs);
      return json(res, 200, {
        ok: true,
        directCeo: {
          ...labs.directCeo,
          evolutionApiKey: labs.directCeo.evolutionApiKey ? "••••••" : "",
          cloudAccessToken: labs.directCeo.cloudAccessToken ? "••••••" : "",
        },
        ...(preview
          ? {
              delivered: delivery?.sent ?? false,
              preview,
              reason: delivery?.sent
                ? "Mensagem enviada com sucesso para o WhatsApp!"
                : delivery?.error ?? "Resumo gerado em modo preview.",
            }
          : {}),
      });
    }

    if (method === "GET" && path === "/api/mudaos/pmaria/search") {
      const q = url.searchParams.get("q") ?? "";
      const rawKind = url.searchParams.get("kind");
      const kind = rawKind === "COMPANY" || rawKind === "PERSONAL" ? rawKind : undefined;
      return json(res, 200, { entries: searchPmaria(q, kind) });
    }

    if (method === "POST" && path === "/api/mudaos/pmaria/entries") {
      const body = (await readBody(ctx.req)) as Record<string, unknown>;
      const title = String(body.title ?? "").trim();
      const content = String(body.content ?? "");
      if (!title) return json(res, 400, { error: "Título obrigatório." });
      const kind = body.kind === "PERSONAL" ? "PERSONAL" : "COMPANY";
      const folderPath = String(body.folderPath ?? "01_Projetos");
      const tags = Array.isArray(body.tags) ? body.tags.map(String) : String(body.tags ?? "").split(",").map((s) => s.trim()).filter(Boolean);
      const entry = upsertPmariaEntry({
        id: typeof body.id === "string" ? body.id : undefined,
        kind,
        ownerEmail: kind === "PERSONAL" ? activeMemberEmail(ctx) : undefined,
        workspaceId: typeof body.workspaceId === "string" && body.workspaceId ? body.workspaceId : null,
        teamId: typeof body.teamId === "string" && body.teamId ? body.teamId : null,
        folderPath,
        title,
        content,
        tags,
      });
      appendAudit({
        actor: actorLabel(ctx),
        action: body.id ? "PMARIA_ENTRY_UPDATED" : "PMARIA_ENTRY_CREATED",
        resourceType: "PMARIA",
        resourceId: entry.id,
        severity: "INFO",
        detail: `[${kind}/${folderPath}] ${entry.title}`,
      });
      return json(res, 200, { entry, pmaria: getPmaria() });
    }

    if (method === "POST" && path === "/api/mudaos/pmaria/projects") {
      const body = (await readBody(ctx.req)) as Record<string, unknown>;
      const title = String(body.title ?? "").trim();
      if (!title) return json(res, 400, { error: "Título do projeto é obrigatório." });
      const client = typeof body.client === "string" ? body.client : undefined;
      const description = typeof body.description === "string" ? body.description : undefined;
      const objectives = Array.isArray(body.objectives)
        ? body.objectives.map(String)
        : typeof body.objectives === "string"
          ? String(body.objectives).split("\n").map((s) => s.trim()).filter(Boolean)
          : undefined;
      const deliverables = Array.isArray(body.deliverables)
        ? body.deliverables.map(String)
        : typeof body.deliverables === "string"
          ? String(body.deliverables).split("\n").map((s) => s.trim()).filter(Boolean)
          : undefined;
      const content = typeof body.content === "string" ? body.content : undefined;
      const tags = Array.isArray(body.tags)
        ? body.tags.map(String)
        : typeof body.tags === "string"
          ? String(body.tags).split(",").map((s) => s.trim()).filter(Boolean)
          : undefined;
      const kind = body.kind === "PERSONAL" ? "PERSONAL" : "COMPANY";

      const created = createPmariaProject({
        title,
        client,
        description,
        objectives,
        deliverables,
        content,
        tags,
        kind,
        actor: actorLabel(ctx),
      });

      return json(res, 200, {
        ok: true,
        entry: created.entry,
        fullPath: created.fullPath,
        relativePath: created.relativePath,
        pmaria: getPmaria(),
      });
    }

    if (method === "DELETE" && path === "/api/mudaos/pmaria/entries") {
      const id = url.searchParams.get("id") ?? "";
      if (!id) return json(res, 400, { error: "ID obrigatório." });
      const ok = deletePmariaEntry(id);
      if (ok) {
        appendAudit({ actor: actorLabel(ctx), action: "PMARIA_ENTRY_DELETED", resourceType: "PMARIA", resourceId: id, severity: "SENSITIVE", detail: `Documento PMARIA ${id} removido.` });
      }
      return json(res, 200, { ok, pmaria: getPmaria() });
    }

    if (method === "POST" && path === "/api/mudaos/pmaria/clear") {
      const body = (await readBody(ctx.req)) as Record<string, unknown>;
      const kind = body.kind === "PERSONAL" ? "PERSONAL" : "COMPANY";
      const clearPaths = body.clearPaths !== false;
      const result = clearPmariaByKind(kind, {
        clearPaths,
        ownerEmail: kind === "PERSONAL" ? activeMemberEmail(ctx) : undefined,
      });
      appendAudit({
        actor: actorLabel(ctx),
        action: "PMARIA_CLEARED",
        resourceType: "PMARIA",
        severity: "SENSITIVE",
        detail: `PMARIA (${kind}) limpo: ${result.removed} registro(s) removido(s)${clearPaths ? " e caminhos redefinidos" : ""}.`,
      });
      return json(res, 200, { ok: true, removed: result.removed, pmaria: getPmaria() });
    }

    if (method === "POST" && path === "/api/mudaos/pmaria/scan") {
      const body = (await readBody(ctx.req)) as Record<string, unknown>;
      const rootPath = String(body.rootPath ?? "").trim();
      const kind = body.kind === "PERSONAL" ? "PERSONAL" : "COMPANY";
      if (typeof body.driveUrl === "string") {
        const st = getPmaria();
        st.driveUrl = body.driveUrl.trim();
        savePmaria(st);
      }
      if (!rootPath) return json(res, 400, { error: "Informe o caminho local da pasta PMARIA / Google Drive." });
      if (/^https?:\/\/(?:drive|docs)\.google\.com\//i.test(rootPath)) {
        const summary = await syncGoogleDrivePmaria({
          folderUrlOrId: rootPath,
          kind,
          replaceExisting: body.replaceExisting !== false,
          ownerEmail: kind === "PERSONAL" ? activeMemberEmail(ctx) : undefined,
        });
        appendAudit({
          actor: actorLabel(ctx),
          action: "PMARIA_GDRIVE_SYNCED",
          resourceType: "PMARIA",
          resourceId: summary.folderId,
          severity: "INFO",
          detail: `Google Drive (${kind}, ${summary.authMode}) sincronizado em ${summary.foldersScanned} pasta(s): ${summary.imported} novos, ${summary.updated} atualizados, ${summary.skipped} ignorados.`,
        });
        return json(res, 200, { ok: true, summary, pmaria: getPmaria() });
      }
      const summary = scanLocalPmariaFolder(rootPath, kind, {
        replaceExisting: body.replaceExisting === true,
      });
      appendAudit({
        actor: actorLabel(ctx),
        action: "PMARIA_FOLDER_SCANNED",
        resourceType: "PMARIA",
        severity: "INFO",
        detail: `Varredura PMARIA (${kind}) em ${rootPath}: ${summary.imported} novos, ${summary.updated} atualizados.`,
      });
      return json(res, 200, { ok: true, summary, pmaria: getPmaria() });
    }

    if (method === "POST" && path === "/api/mudaos/pmaria/gdrive") {
      const body = (await readBody(ctx.req)) as Record<string, unknown>;
      const folderUrlOrId = String(body.folderUrlOrId ?? "").trim();
      const kind = body.kind === "PERSONAL" ? "PERSONAL" : "COMPANY";
      const accessTokenOverride =
        typeof body.accessTokenOverride === "string" && body.accessTokenOverride.trim()
          ? body.accessTokenOverride.trim()
          : undefined;
      const summary = await syncGoogleDrivePmaria({
        folderUrlOrId,
        kind,
        replaceExisting: body.replaceExisting !== false,
        ownerEmail: kind === "PERSONAL" ? activeMemberEmail(ctx) : undefined,
        ...(accessTokenOverride ? { accessTokenOverride } : {}),
      });
      appendAudit({
        actor: actorLabel(ctx),
        action: "PMARIA_GDRIVE_SYNCED",
        resourceType: "PMARIA",
        resourceId: summary.folderId,
        severity: "INFO",
        detail: `Google Drive (${kind}, ${summary.authMode}) sincronizado em ${summary.foldersScanned} pasta(s): ${summary.imported} novos, ${summary.updated} atualizados, ${summary.skipped} ignorados.`,
      });
      return json(res, 200, { ok: true, summary, pmaria: getPmaria() });
    }

    if (method === "POST" && path === "/api/mudaos/vault") {
      const body = (await readBody(ctx.req)) as Record<string, unknown>;
      const name = String(body.name ?? "").trim();
      const plaintext = String(body.value ?? "").trim();
      const category = (["LLM", "APP", "MCP", "WEBHOOK", "CORPORATE"].includes(String(body.category))
        ? String(body.category)
        : "CORPORATE") as "LLM" | "APP" | "MCP" | "WEBHOOK" | "CORPORATE";
      if (!name || !plaintext) return json(res, 400, { error: "Nome e valor do segredo são obrigatórios." });
      const secret = createVaultSecret({
        name,
        category,
        providerKey: String(body.providerKey ?? "custom"),
        plaintext,
      });
      appendAudit({
        actor: actorLabel(ctx),
        action: "VAULT_SECRET_CREATED",
        resourceType: "VAULT",
        resourceId: secret.id,
        severity: "SENSITIVE",
        detail: `Segredo "${secret.name}" (${secret.category}) criptografado com AES-256-GCM.`,
      });
      return json(res, 200, { secret });
    }

    if (method === "POST" && path === "/api/mudaos/vault/reveal") {
      const body = (await readBody(ctx.req)) as Record<string, unknown>;
      const id = String(body.id ?? "").trim();
      const justification = String(body.justification ?? "").trim();
      if (!id) return json(res, 400, { error: "ID do segredo obrigatório." });
      if (justification.length < 5) {
        return json(res, 400, { error: "Informe uma justificativa formal (mínimo 5 caracteres) para abertura break-glass." });
      }
      const revealed = revealVaultSecret(id);
      if (!revealed) return json(res, 404, { error: "Segredo não encontrado." });
      appendAudit({
        actor: actorLabel(ctx),
        action: "VAULT_BREAK_GLASS_REVEAL",
        resourceType: "VAULT",
        resourceId: id,
        severity: "CRITICAL",
        justification,
        detail: `Abertura auditada (break-glass) do segredo "${revealed.name}".`,
      });
      return json(res, 200, { name: revealed.name, value: revealed.plaintext });
    }

    if (method === "DELETE" && path === "/api/mudaos/vault") {
      const id = url.searchParams.get("id") ?? "";
      if (!id) return json(res, 400, { error: "ID obrigatório." });
      const ok = deleteVaultSecret(id);
      if (ok) {
        appendAudit({ actor: actorLabel(ctx), action: "VAULT_SECRET_DELETED", resourceType: "VAULT", resourceId: id, severity: "SENSITIVE", detail: `Segredo ${id} excluído do Cofre.` });
      }
      return json(res, 200, { ok });
    }

    if (method === "GET" && path === "/api/mudaos/audit/csv") {
      const csv = exportAuditCsv();
      appendAudit({ actor: actorLabel(ctx), action: "AUDIT_CSV_EXPORTED", resourceType: "AUDIT", severity: "INFO", detail: "Relatório de Auditoria exportado em CSV." });
      res.writeHead(200, {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": 'attachment; filename="mudaos-audit.csv"',
      });
      res.end(csv);
      return;
    }

    if (method === "POST" && path === "/api/mudaos/library") {
      const body = (await readBody(ctx.req)) as Record<string, unknown>;
      const title = String(body.title ?? "").trim();
      const content = String(body.content ?? "").trim();
      if (!title || !content) return json(res, 400, { error: "Título e conteúdo são obrigatórios." });
      const kind = (["SKILL", "PLAYBOOK", "ROUTINE_TEMPLATE"].includes(String(body.kind))
        ? String(body.kind)
        : "SKILL") as "SKILL" | "PLAYBOOK" | "ROUTINE_TEMPLATE";
      const tags = Array.isArray(body.tags)
        ? body.tags.map(String)
        : String(body.tags ?? "").split(",").map((s) => s.trim()).filter(Boolean);
      const item = upsertLibraryItem({
        id: typeof body.id === "string" ? body.id : undefined,
        kind,
        title,
        description: String(body.description ?? ""),
        content,
        tags,
      });
      appendAudit({
        actor: actorLabel(ctx),
        action: body.id ? "LIBRARY_ITEM_UPDATED" : "LIBRARY_ITEM_CREATED",
        resourceType: "LIBRARY",
        resourceId: item.id,
        severity: "INFO",
        detail: `[${item.kind}] ${item.title}`,
      });
      return json(res, 200, { item });
    }

    if (method === "DELETE" && path === "/api/mudaos/library") {
      const id = url.searchParams.get("id") ?? "";
      if (!id) return json(res, 400, { error: "ID obrigatório." });
      const ok = deleteLibraryItem(id);
      if (ok) {
        appendAudit({ actor: actorLabel(ctx), action: "LIBRARY_ITEM_DELETED", resourceType: "LIBRARY", resourceId: id, severity: "SENSITIVE", detail: `Item de biblioteca ${id} removido.` });
      }
      return json(res, 200, { ok });
    }

    if (method === "POST" && path === "/api/mudaos/library/seed") {
      const result = seedMoreLibraryItems();
      appendAudit({
        actor: actorLabel(ctx),
        action: "LIBRARY_SEEDED",
        resourceType: "LIBRARY",
        severity: "INFO",
        detail: `Biblioteca populada com ${result.added} novos exemplos (total: ${result.total}).`,
      });
      return json(res, 200, { ok: true, ...result });
    }

    if (method === "POST" && path === "/api/mudaos/library/apply") {
      const body = (await readBody(ctx.req)) as Record<string, unknown>;
      const id = String(body.id ?? "").trim();
      const target = body.target === "BOT" ? "BOT" : "PMARIA";
      const item = incrementLibraryUsage(id);
      if (!item) return json(res, 404, { error: "Item da biblioteca não encontrado." });

      if (target === "PMARIA") {
        const entry = upsertPmariaEntry({
          kind: "COMPANY",
          folderPath: "04_Recursos_e_Rotinas",
          title: item.title,
          content: item.content,
          tags: item.tags,
        });
        appendAudit({ actor: actorLabel(ctx), action: "LIBRARY_APPLIED_PMARIA", resourceType: "LIBRARY", resourceId: item.id, severity: "INFO", detail: `Skill "${item.title}" copiada para PMARIA 04_Recursos_e_Rotinas.` });
        return json(res, 200, { ok: true, entry });
      }

      const dispatch = await dispatchToMudaBot(
        ctx,
        String(body.botId ?? ""),
        `[MudaOS Skill: ${item.title}]\n${item.content}`,
      );
      if (!dispatch.ok) return json(res, 502, { error: dispatch.detail });
      appendAudit({ actor: actorLabel(ctx), action: "LIBRARY_DISPATCHED_BOT", resourceType: "LIBRARY", resourceId: item.id, severity: "INFO", detail: `Skill "${item.title}" enviada ao bot "${dispatch.botName}".` });
      return json(res, 200, { ok: true, detail: dispatch.detail });
    }

    if (method === "POST" && path === "/api/mudaos/watchers") {
      const body = (await readBody(ctx.req)) as Record<string, unknown>;
      const name = String(body.name ?? "").trim();
      const objective = String(body.objective ?? "").trim();
      if (!name || !objective) return json(res, 400, { error: "Nome e objetivo do vigia são obrigatórios." });
      const item = upsertWatcher({
        id: typeof body.id === "string" ? body.id : undefined,
        name,
        objective,
        intervalMinutes: Number(body.intervalMinutes ?? 60),
        pmariaFolder: String(body.pmariaFolder ?? "04_Recursos_e_Rotinas"),
        botId: String(body.botId ?? ""),
        botName: String(body.botName ?? "MudaBot"),
        isActive: typeof body.isActive === "boolean" ? body.isActive : true,
      });
      appendAudit({ actor: actorLabel(ctx), action: "WATCHER_SAVED", resourceType: "WATCHER", resourceId: item.id, severity: "INFO", detail: `Vigia 24/7 "${item.name}" configurado (${item.intervalMinutes} min).` });
      return json(res, 200, { watcher: item });
    }

    if (method === "PATCH" && path === "/api/mudaos/watchers") {
      const body = (await readBody(ctx.req)) as Record<string, unknown>;
      const id = String(body.id ?? "").trim();
      const updated = toggleWatcher(id, Boolean(body.isActive));
      if (!updated) return json(res, 404, { error: "Vigia não encontrado." });
      appendAudit({ actor: actorLabel(ctx), action: updated.isActive ? "WATCHER_RESUMED" : "WATCHER_PAUSED", resourceType: "WATCHER", resourceId: id, severity: "INFO", detail: `Vigia "${updated.name}" ${updated.isActive ? "ativado" : "pausado"}.` });
      return json(res, 200, { watcher: updated });
    }

    if (method === "DELETE" && path === "/api/mudaos/watchers") {
      const id = url.searchParams.get("id") ?? "";
      if (!id) return json(res, 400, { error: "ID obrigatório." });
      const ok = deleteWatcher(id);
      if (ok) {
        appendAudit({ actor: actorLabel(ctx), action: "WATCHER_DELETED", resourceType: "WATCHER", resourceId: id, severity: "SENSITIVE", detail: `Vigia ${id} removido.` });
      }
      return json(res, 200, { ok });
    }

    if (method === "POST" && path === "/api/mudaos/watchers/run") {
      const body = (await readBody(ctx.req)) as Record<string, unknown>;
      const id = String(body.id ?? "").trim();
      const watcher = listWatchers().find((w) => w.id === id);
      if (!watcher) return json(res, 404, { error: "Vigia não encontrado." });

      const pmariaMatches = searchPmaria("", "COMPANY")
        .filter((e) => e.folderPath === watcher.pmariaFolder)
        .slice(0, 3)
        .map((e) => `- ${e.title}: ${e.content.slice(0, 300)}`)
        .join("\n");

      const prompt = [
        `[MudaOS Vigia 24/7: ${watcher.name}]`,
        `Pasta PMARIA monitorada: ${watcher.pmariaFolder}`,
        pmariaMatches ? `Contexto PMARIA:\n${pmariaMatches}` : "",
        `Objetivo: ${watcher.objective}`,
      ]
        .filter(Boolean)
        .join("\n\n");

      const dispatch = await dispatchToMudaBot(ctx, watcher.botId, prompt);
      const updated = markWatcherRun(
        watcher.id,
        dispatch.ok ? "DISPATCHED" : "ERROR",
        dispatch.detail,
      );
      appendAudit({
        actor: actorLabel(ctx),
        action: dispatch.ok ? "WATCHER_DISPATCHED" : "WATCHER_ERROR",
        resourceType: "WATCHER",
        resourceId: watcher.id,
        severity: dispatch.ok ? "INFO" : "SENSITIVE",
        detail: `Vigia "${watcher.name}": ${dispatch.detail}`,
      });
      if (!dispatch.ok) return json(res, 502, { error: dispatch.detail, watcher: updated });
      return json(res, 200, { ok: true, watcher: updated, detail: dispatch.detail });
    }

    // --- SquadOS Parity Hub (/api/mudaos/hub/*) ---
    if (method === "GET" && path === "/api/mudaos/hub/overview") {
      const tenantDir = getScopedTenantDir();
      return json(res, 200, {
        hub: loadSquadHubState(tenantDir),
        catalog: SAAS_CONNECTORS_CATALOG,
      });
    }

    if (method === "POST" && path === "/api/mudaos/hub/attendants") {
      const tenantDir = getScopedTenantDir();
      const body = (await readBody(ctx.req)) as Record<string, unknown>;
      const name = String(body.name ?? "").trim();
      const systemPrompt = String(body.systemPrompt ?? "").trim();
      const channel = (["whatsapp", "instagram", "webchat"].includes(String(body.channel))
        ? String(body.channel)
        : "whatsapp") as OmniChannel;
      const department = (["triagem", "vendas", "suporte", "cs", "financeiro"].includes(String(body.department))
        ? String(body.department)
        : "triagem") as OmniDepartment;
      const pmariaFolder = String(body.pmariaFolder ?? "03_Areas").trim();
      if (!name || !systemPrompt) {
        return json(res, 400, { error: "Informe o nome e as instruções do Atendente de IA." });
      }
      const attendant = createAiAttendant(tenantDir, {
        name,
        department,
        channel,
        pmariaFolder,
        systemPrompt,
      });
      return json(res, 201, { ok: true, attendant });
    }

    if (method === "PATCH" && path.startsWith("/api/mudaos/hub/attendants/")) {
      const tenantDir = getScopedTenantDir();
      const id = decodeURIComponent(path.slice("/api/mudaos/hub/attendants/".length));
      const body = (await readBody(ctx.req)) as Record<string, unknown>;
      const attendant = updateAiAttendant(tenantDir, id, {
        ...(body.name !== undefined ? { name: String(body.name) } : {}),
        ...(body.department !== undefined ? { department: String(body.department) as OmniDepartment } : {}),
        ...(body.channel !== undefined ? { channel: String(body.channel) as OmniChannel } : {}),
        ...(body.pmariaFolder !== undefined ? { pmariaFolder: String(body.pmariaFolder) } : {}),
        ...(body.systemPrompt !== undefined ? { systemPrompt: String(body.systemPrompt) } : {}),
        ...(typeof body.active === "boolean" ? { active: body.active } : {}),
      });
      if (!attendant) return json(res, 404, { error: "Atendente não encontrado." });
      return json(res, 200, { ok: true, attendant });
    }

    if (method === "DELETE" && path.startsWith("/api/mudaos/hub/attendants/")) {
      const tenantDir = getScopedTenantDir();
      const id = decodeURIComponent(path.slice("/api/mudaos/hub/attendants/".length));
      const ok = deleteAiAttendant(tenantDir, id);
      if (!ok) return json(res, 404, { error: "Atendente não encontrado." });
      return json(res, 200, { ok: true });
    }

    if (method === "POST" && path === "/api/mudaos/hub/omni/conversations") {
      const tenantDir = getScopedTenantDir();
      const body = (await readBody(ctx.req)) as Record<string, unknown>;
      const customerName = String(body.customerName ?? "").trim();
      const customerContact = String(body.customerContact ?? "").trim();
      const initialMessage = String(body.initialMessage ?? "").trim();
      const channel = (["whatsapp", "instagram", "webchat"].includes(String(body.channel))
        ? String(body.channel)
        : "whatsapp") as OmniChannel;
      if (!customerName || !initialMessage) {
        return json(res, 400, { error: "Informe nome do cliente e mensagem inicial." });
      }
      const conversation = createOmniConversation(tenantDir, {
        customerName,
        customerContact: customerContact || "Sem contato",
        channel,
        initialMessage,
      });
      return json(res, 201, { ok: true, conversation });
    }

    if (method === "POST" && path.startsWith("/api/mudaos/hub/omni/conversations/") && path.endsWith("/messages")) {
      const tenantDir = getScopedTenantDir();
      const id = decodeURIComponent(
        path.slice("/api/mudaos/hub/omni/conversations/".length, -"/messages".length),
      );
      const body = (await readBody(ctx.req)) as Record<string, unknown>;
      const text = String(body.text ?? "").trim();
      const senderRole = body.senderRole === "lead" || body.senderRole === "bot" ? body.senderRole : "human";
      const senderName = String(body.senderName ?? (senderRole === "human" ? actorLabel(ctx) : "Agente IA")).trim();
      if (!text) return json(res, 400, { error: "Mensagem vazia." });
      const conversation = addOmniMessage(tenantDir, id, { senderRole, senderName, text });
      if (!conversation) return json(res, 404, { error: "Conversa não encontrada." });
      let delivery: { sent: boolean; provider?: string; error?: string } | undefined;
      if (senderRole === "human" && conversation.channel === "whatsapp") {
        const waState = loadWhatsAppConnectors(tenantDir);
        if (waState.activeProvider) {
          delivery = await sendViaWhatsAppConnector(tenantDir, conversation.customerContact, text);
        }
      }
      return json(res, 200, { ok: true, conversation, ...(delivery ? { delivery } : {}) });
    }

    if (method === "PATCH" && path.startsWith("/api/mudaos/hub/omni/conversations/")) {
      const tenantDir = getScopedTenantDir();
      const id = decodeURIComponent(path.slice("/api/mudaos/hub/omni/conversations/".length));
      const body = (await readBody(ctx.req)) as Record<string, unknown>;
      const status = body.status ? (String(body.status) as OmniStatus) : undefined;
      const department = body.department ? (String(body.department) as OmniDepartment) : undefined;
      const assignedHuman = body.assignedHuman !== undefined ? String(body.assignedHuman) : undefined;
      const unreadCount = typeof body.unreadCount === "number" ? body.unreadCount : undefined;
      const conversation = updateOmniConversation(tenantDir, id, {
        status,
        department,
        assignedHuman,
        unreadCount,
      });
      if (!conversation) return json(res, 404, { error: "Conversa não encontrada." });
      return json(res, 200, { ok: true, conversation });
    }

    if (method === "POST" && path === "/api/mudaos/hub/learning/evaluate") {
      const tenantDir = getScopedTenantDir();
      const body = (await readBody(ctx.req)) as Record<string, unknown>;
      const conversationId = String(body.conversationId ?? "").trim();
      const suggestion = evaluateConversationForLearning(tenantDir, conversationId);
      if (!suggestion) return json(res, 404, { error: "Conversa não encontrada para avaliação." });
      return json(res, 201, { ok: true, suggestion });
    }

    if (method === "PATCH" && path.startsWith("/api/mudaos/hub/learning/")) {
      const tenantDir = getScopedTenantDir();
      const id = decodeURIComponent(path.slice("/api/mudaos/hub/learning/".length));
      const body = (await readBody(ctx.req)) as Record<string, unknown>;
      const status = body.status === "applied" ? "applied" : "dismissed";
      const suggestion = updatePromptSuggestion(tenantDir, id, status);
      if (!suggestion) return json(res, 404, { error: "Sugestão não encontrada." });
      if (status === "applied") {
        upsertPmariaEntry({
          kind: "COMPANY",
          folderPath: "02_Memoria",
          title: `Auto-Learning (${suggestion.department}): Regra Aplicada`,
          content: `Lacuna detectada: ${suggestion.gapDetected}\n\nRegra incorporada ao agente: ${suggestion.suggestedRule}`,
          tags: ["auto-learning", suggestion.department],
          sourceType: "AGENT_REPORT",
        });
      }
      return json(res, 200, { ok: true, suggestion });
    }

    if (method === "POST" && path === "/api/mudaos/hub/campaigns") {
      const tenantDir = getScopedTenantDir();
      const body = (await readBody(ctx.req)) as Record<string, unknown>;
      const name = String(body.name ?? "").trim();
      const channel = body.channel === "email" ? "email" : "whatsapp";
      const basePrompt = String(body.basePrompt ?? "").trim();
      const rawRecipients = Array.isArray(body.recipients) ? body.recipients : [];
      const recipients = rawRecipients
        .map((r: any) => ({
          name: String(r?.name ?? "").trim(),
          contact: String(r?.contact ?? "").trim(),
          context: r?.context ? String(r.context).trim() : undefined,
        }))
        .filter((r) => r.name && r.contact);
      if (!name || !basePrompt || recipients.length === 0) {
        return json(res, 400, { error: "Informe nome da campanha, mensagem base e ao menos 1 destinatário." });
      }
      const campaign = createCampaign(tenantDir, { name, channel, basePrompt, recipients });
      return json(res, 201, { ok: true, campaign });
    }

    if (method === "POST" && path.startsWith("/api/mudaos/hub/campaigns/") && path.endsWith("/send")) {
      const tenantDir = getScopedTenantDir();
      const id = decodeURIComponent(path.slice("/api/mudaos/hub/campaigns/".length, -"/send".length));
      const hub = loadSquadHubState(tenantDir);
      const campaign = hub.campaigns.find((c) => c.id === id);
      if (!campaign) return json(res, 404, { error: "Campanha não encontrada." });
      const labs = loadLabsState(tenantDir);
      const waState = loadWhatsAppConnectors(tenantDir);
      const updatedRecipients = [];
      for (const r of campaign.recipients) {
        const msg = r.personalizedMessage || buildPersonalizedMessage(campaign.basePrompt, r);
        if (campaign.channel === "whatsapp" && waState.activeProvider) {
          const resWa = await sendViaWhatsAppConnector(tenantDir, r.contact, msg);
          updatedRecipients.push({
            ...r,
            personalizedMessage: msg,
            status: resWa.sent ? ("sent" as const) : ("failed" as const),
            error: resWa.error,
          });
        } else if (campaign.channel === "whatsapp" && labs.directCeo.provider !== "none") {
          const resWa = await sendWhatsAppMessage({ ...labs.directCeo, destination: r.contact }, msg);
          updatedRecipients.push({
            ...r,
            personalizedMessage: msg,
            status: resWa.sent ? ("sent" as const) : ("failed" as const),
            error: resWa.error,
          });
        } else {
          updatedRecipients.push({ ...r, personalizedMessage: msg, status: "sent" as const });
        }
      }
      const updated = markCampaignSent(tenantDir, id, updatedRecipients);
      return json(res, 200, { ok: true, campaign: updated });
    }

    if (method === "POST" && path === "/api/mudaos/hub/meetings") {
      const tenantDir = getScopedTenantDir();
      const body = (await readBody(ctx.req)) as Record<string, unknown>;
      const title = String(body.title ?? "").trim();
      const transcript = String(body.transcript ?? "").trim();
      const participants = Array.isArray(body.participants)
        ? body.participants.map(String)
        : String(body.participants ?? "")
            .split(",")
            .map((p) => p.trim())
            .filter(Boolean);
      if (!title || !transcript) {
        return json(res, 400, { error: "Informe título e transcrição da reunião." });
      }
      const minute = createMeetingMinute(tenantDir, { title, participants, transcript });
      upsertPmariaEntry({
        kind: "COMPANY",
        folderPath: "01_Projetos",
        title: `Ata de Reunião: ${minute.title}`,
        content: `Participantes: ${minute.participants.join(", ") || "Equipe"}\n\nResumo:\n${minute.summary}\n\nPróximas Ações:\n${minute.actionItems.map((a) => `- ${a}`).join("\n")}`,
        tags: ["ata-reuniao", "reuniao"],
        sourceType: "AGENT_REPORT",
      });
      return json(res, 201, { ok: true, minute });
    }

    if (method === "POST" && path.startsWith("/api/mudaos/hub/connectors/") && path.endsWith("/connect")) {
      const tenantDir = getScopedTenantDir();
      const id = decodeURIComponent(path.slice("/api/mudaos/hub/connectors/".length, -"/connect".length));
      const body = (await readBody(ctx.req)) as Record<string, unknown>;
      const accountLabel = String(body.accountLabel ?? "Conta Conectada").trim();
      const endpointUrl = body.endpointUrl ? String(body.endpointUrl).trim() : undefined;
      const secretValue = body.secretValue ? String(body.secretValue).trim() : "";
      let vaultSecretKey: string | undefined;
      if (secretValue) {
        vaultSecretKey = `connector-${id}`;
        createVaultSecret({
          name: `Conector ${id} (${accountLabel})`,
          category: "APP",
          providerKey: vaultSecretKey,
          plaintext: secretValue,
        });
      }
      const connectors = setConnectorState(tenantDir, id, {
        connectorId: id,
        connected: true,
        accountLabel,
        endpointUrl,
        vaultSecretKey,
        updatedAt: new Date().toISOString(),
      });
      return json(res, 200, { ok: true, connectors });
    }

    if (method === "DELETE" && path.startsWith("/api/mudaos/hub/connectors/")) {
      const tenantDir = getScopedTenantDir();
      const id = decodeURIComponent(path.slice("/api/mudaos/hub/connectors/".length));
      const connectors = setConnectorState(tenantDir, id, null);
      return json(res, 200, { ok: true, connectors });
    }

    if (method === "POST" && path === "/api/mudaos/hub/studio/generate") {
      const tenantDir = getScopedTenantDir();
      const body = (await readBody(ctx.req)) as Record<string, unknown>;
      const title = String(body.title ?? "").trim();
      const prompt = String(body.prompt ?? "").trim();
      const templateType = (["landing_page", "web_app", "spreadsheet_csv", "proposal_doc"].includes(
        String(body.templateType),
      )
        ? String(body.templateType)
        : "landing_page") as StudioTemplateType;
      if (!title || !prompt) {
        return json(res, 400, { error: "Informe título e briefing para gerar no Studio." });
      }
      const artifact = generateStudioArtifact(tenantDir, { templateType, title, prompt });
      if (body.saveToPmaria) {
        upsertPmariaEntry({
          kind: "COMPANY",
          folderPath: "04_Recursos",
          title: `Studio (${templateType}): ${artifact.title}`,
          content: artifact.outputContent,
          tags: ["studio", templateType],
          sourceType: "AGENT_REPORT",
        });
      }
      return json(res, 201, { ok: true, artifact });
    }

    if (method === "POST" && path === "/api/mudaos/hub/biometrics/register") {
      const tenantDir = getScopedTenantDir();
      const body = (await readBody(ctx.req)) as Record<string, unknown>;
      const email = String(getAuthUser()?.email ?? body.email ?? "usuario@mudaos.local").trim();
      const credentialId = String(body.credentialId ?? `passkey_${randomUUID().slice(0, 12)}`).trim();
      const deviceLabel = String(body.deviceLabel ?? "Dispositivo Mobile / Biometria").trim();
      const passkeys = saveUserPasskey(tenantDir, { email, credentialId, deviceLabel });
      return json(res, 201, { ok: true, passkeys });
    }

    if (method === "DELETE" && path === "/api/mudaos/hub/biometrics") {
      const tenantDir = getScopedTenantDir();
      const email = String(getAuthUser()?.email ?? url.searchParams.get("email") ?? "").trim();
      if (!email) return json(res, 400, { error: "E-mail obrigatório." });
      const passkeys = removeUserPasskey(tenantDir, email);
      return json(res, 200, { ok: true, passkeys });
    }

    // --- Conectores WhatsApp (7 provedores pré-configurados + Webhooks) ---
    if (method === "GET" && path === "/api/mudaos/hub/whatsapp") {
      const tenantDir = getScopedTenantDir();
      const masked = maskWhatsAppConnectors(loadWhatsAppConnectors(tenantDir));
      return json(res, 200, {
        catalog: WHATSAPP_PROVIDERS_CATALOG,
        defaultHumanizedPrompt: DEFAULT_HUMANIZED_PROMPT,
        ...masked,
      });
    }

    if (method === "PATCH" && path === "/api/mudaos/hub/whatsapp/humanized-flow") {
      const tenantDir = getScopedTenantDir();
      const body = (await readBody(ctx.req)) as Record<string, unknown>;
      const updated = saveHumanizedFlowConfig(tenantDir, {
        ...(typeof body.enabled === "boolean" ? { enabled: body.enabled } : {}),
        ...(typeof body.autoReplyWebhook === "boolean" ? { autoReplyWebhook: body.autoReplyWebhook } : {}),
        ...(typeof body.splitMessages === "boolean" ? { splitMessages: body.splitMessages } : {}),
        ...(typeof body.maxChunkChars === "number" ? { maxChunkChars: body.maxChunkChars } : {}),
        ...(typeof body.typingDelayMs === "number" ? { typingDelayMs: body.typingDelayMs } : {}),
        ...(typeof body.chunkDelayMs === "number" ? { chunkDelayMs: body.chunkDelayMs } : {}),
        ...(typeof body.debounceSeconds === "number" ? { debounceSeconds: body.debounceSeconds } : {}),
        ...(typeof body.humanizedPrompt === "string" ? { humanizedPrompt: body.humanizedPrompt } : {}),
      });
      return json(res, 200, { ok: true, ...maskWhatsAppConnectors(updated) });
    }

    if (method === "POST" && path.startsWith("/api/mudaos/hub/whatsapp/") && path.endsWith("/test")) {
      const tenantDir = getScopedTenantDir();
      const provider = decodeURIComponent(
        path.slice("/api/mudaos/hub/whatsapp/".length, -"/test".length),
      );
      if (!isWhatsAppProviderId(provider)) {
        return json(res, 400, { error: "Provedor WhatsApp inválido." });
      }
      const body = (await readBody(ctx.req)) as Record<string, unknown>;
      const destination = String(body.destination ?? "").trim();
      const text = String(body.text ?? "Oi! Tudo bem?\nAqui é o atendimento do MudaOS testando sua conexão.").trim();
      if (!destination) return json(res, 400, { error: "Informe o número de destino para testar." });
      const result = await sendHumanizedWhatsAppReply(tenantDir, destination, text, provider);
      return json(res, result.sent ? 200 : 400, { ok: result.sent, ...result });
    }

    if (method === "PATCH" && path.startsWith("/api/mudaos/hub/whatsapp/")) {
      const tenantDir = getScopedTenantDir();
      const provider = decodeURIComponent(path.slice("/api/mudaos/hub/whatsapp/".length));
      if (!isWhatsAppProviderId(provider)) {
        return json(res, 400, { error: "Provedor WhatsApp inválido." });
      }
      const body = (await readBody(ctx.req)) as Record<string, unknown>;
      const setAsActive = body.setActive === true;
      const updated = saveWhatsAppConnector(tenantDir, provider, body, setAsActive);
      const secretCandidates = ["apiKey", "accessToken", "token", "clientToken", "authToken"];
      for (const sk of secretCandidates) {
        const val = typeof body[sk] === "string" ? String(body[sk]).trim() : "";
        if (val && val !== "••••••") {
          createVaultSecret({
            name: `WhatsApp ${provider} (${sk})`,
            category: "APP",
            providerKey: `whatsapp-${provider}-${sk.toLowerCase()}`,
            plaintext: val,
          });
        }
      }
      return json(res, 200, {
        ok: true,
        ...maskWhatsAppConnectors(updated),
      });
    }

    if (method === "GET" && path === "/api/mudaos/webhooks/whatsapp/cloud_api") {
      const tenantDir = getScopedTenantDir();
      const wa = loadWhatsAppConnectors(tenantDir);
      const expected = wa.providers.cloud_api?.verifyToken?.trim() || "mudaos_verify_token";
      const mode = url.searchParams.get("hub.mode");
      const token = url.searchParams.get("hub.verify_token");
      const challenge = url.searchParams.get("hub.challenge") ?? "";
      if (mode === "subscribe" && token === expected) {
        res.writeHead(200, { "Content-Type": "text/plain" });
        res.end(challenge);
        return;
      }
      return json(res, 403, { error: "Verify token inválido." });
    }

    if (method === "POST" && path.startsWith("/api/mudaos/webhooks/whatsapp/")) {
      const tenantDir = getScopedTenantDir();
      const provider = decodeURIComponent(path.slice("/api/mudaos/webhooks/whatsapp/".length));
      if (!isWhatsAppProviderId(provider)) {
        return json(res, 400, { error: "Provedor WhatsApp inválido." });
      }
      const body = await readWebhookBody(ctx.req);
      const parsed = parseInboundWhatsAppWebhook(provider, body);
      if (!parsed) {
        return json(res, 200, { ok: true, ignored: true });
      }
      const hub = loadSquadHubState(tenantDir);
      const digits = parsed.from.replace(/\D/g, "");
      const existing = hub.conversations.find(
        (c) =>
          c.channel === "whatsapp" &&
          c.status !== "resolved" &&
          c.customerContact.replace(/\D/g, "") === digits,
      );
      let conv = existing
        ? addOmniMessage(tenantDir, existing.id, {
            senderRole: "lead",
            senderName: parsed.name,
            text: parsed.text,
          })
        : createOmniConversation(tenantDir, {
            customerName: parsed.name,
            customerContact: parsed.from,
            channel: "whatsapp",
            initialMessage: parsed.text,
          });

      const wa = loadWhatsAppConnectors(tenantDir);
      if (conv && conv.status === "bot" && wa.humanizedFlow.enabled && wa.humanizedFlow.autoReplyWebhook && wa.activeProvider) {
        let replyText = conv.messages[conv.messages.length - 1]?.senderRole === "bot"
          ? conv.messages[conv.messages.length - 1]!.text
          : "";
        if (existing) {
          const dept = conv.department || routeDepartment(parsed.text);
          const activeAttendants = hub.attendants.filter((a) => a.active);
          const att =
            activeAttendants.find((a) => a.channel === "whatsapp" && a.department === dept) ??
            activeAttendants.find((a) => a.department === dept) ??
            activeAttendants.find((a) => a.channel === "whatsapp");
          const pmariaHits = searchPmaria(parsed.text, "COMPANY")
            .slice(0, 2)
            .map((h) => h.title);
          replyText = generateHumanizedReply(att, parsed.name, parsed.text, dept, pmariaHits);
          conv = addOmniMessage(tenantDir, existing.id, {
            senderRole: "bot",
            senderName: att?.name ?? "Atendimento MudaOS",
            text: replyText,
          });
        }
        if (replyText) {
          void sendHumanizedWhatsAppReply(tenantDir, parsed.from, replyText, provider);
        }
      }
      return json(res, 200, { ok: true, received: parsed });
    }

    // --- Camada 2: Ponte Reversa para Computadores & Agentes Locais ---
    if (method === "GET" && path === "/api/mudaos/local-nodes") {
      const tenantDir = getScopedTenantDir();
      return json(res, 200, listPublicLocalNodes(tenantDir));
    }

    if (method === "POST" && path === "/api/mudaos/local-nodes") {
      const tenantDir = getScopedTenantDir();
      const body = (await readBody(ctx.req)) as Record<string, unknown>;
      const name = String(body.name ?? "").trim();
      const localUrl = String(body.localUrl ?? "http://127.0.0.1:8799").trim();
      if (!name) return json(res, 400, { error: "Informe o nome do computador local." });
      const created = createLocalNode(tenantDir, { name, localUrl });
      const proto = String(ctx.req.headers["x-forwarded-proto"] ?? "").split(",")[0]?.trim() || "https";
      const host = String(ctx.req.headers.host ?? "mudaos.mudadigital.net").trim();
      const cloudOrigin = `${proto}://${host}`;
      const bridgeCommand = `node --experimental-strip-types scripts/mudaos-local-bridge.ts --cloud=${cloudOrigin} --token=${created.nodeToken} --local=${created.node.localUrl}`;
      appendAudit({
        actor: actorLabel(ctx),
        action: "LOCAL_NODE_CREATED",
        resourceType: "COMPANY",
        resourceId: created.node.id,
        severity: "SENSITIVE",
        detail: `Computador local "${created.node.name}" cadastrado para ponte reversa.`,
      });
      return json(res, 201, { ok: true, ...created, bridgeCommand });
    }

    if (method === "DELETE" && path.startsWith("/api/mudaos/local-nodes/") && !path.startsWith("/api/mudaos/local-nodes/bridge/")) {
      const tenantDir = getScopedTenantDir();
      const nodeId = decodeURIComponent(path.slice("/api/mudaos/local-nodes/".length));
      const deleted = deleteLocalNode(tenantDir, nodeId);
      if (!deleted) return json(res, 404, { error: "Computador local não encontrado." });
      appendAudit({
        actor: actorLabel(ctx),
        action: "LOCAL_NODE_DELETED",
        resourceType: "COMPANY",
        resourceId: nodeId,
        severity: "SENSITIVE",
        detail: `Computador local ${nodeId} removido.`,
      });
      return json(res, 200, { ok: true });
    }

    if (method === "POST" && /^\/api\/mudaos\/local-nodes\/[^/]+\/dispatch$/.test(path)) {
      const tenantDir = getScopedTenantDir();
      const parts = path.split("/");
      const nodeId = decodeURIComponent(parts[4] ?? "");
      const body = (await readBody(ctx.req)) as Record<string, unknown>;
      const prompt = String(body.prompt ?? "").trim();
      const botId = typeof body.botId === "string" && body.botId.trim() ? body.botId.trim() : undefined;
      const botName = typeof body.botName === "string" && body.botName.trim() ? body.botName.trim() : undefined;
      const action = body.action === "pmaria_scan" ? "pmaria_scan" : "bot_message";
      if (!prompt && action === "bot_message") {
        return json(res, 400, { error: "Informe a tarefa ou prompt para o agente local." });
      }
      const state = listPublicLocalNodes(tenantDir);
      if (!state.nodes.some((n) => n.id === nodeId)) {
        return json(res, 404, { error: "Computador local não encontrado." });
      }
      const task = enqueueLocalNodeTask(tenantDir, {
        nodeId,
        botId,
        botName,
        prompt: prompt || "Sincronizar PMARIA local",
        action,
        ...(body.payload && typeof body.payload === "object" ? { payload: body.payload as Record<string, unknown> } : {}),
        requestedBy: actorLabel(ctx),
      });
      appendAudit({
        actor: actorLabel(ctx),
        action: "LOCAL_NODE_TASK_DISPATCHED",
        resourceType: "COMPANY",
        resourceId: task.id,
        severity: "INFO",
        detail: `Tarefa remota enviada para computador ${nodeId}${botName ? ` (bot ${botName})` : ""}.`,
      });
      return json(res, 201, { ok: true, task });
    }

    if (method === "POST" && path === "/api/mudaos/local-nodes/bridge/heartbeat") {
      const match = findLocalNodeByToken(extractNodeBridgeToken(ctx.req), allRegisteredTenantDirs());
      if (!match) return json(res, 401, { error: "Token do computador local inválido." });
      const body = (await readBody(ctx.req)) as Record<string, unknown>;
      const node = recordNodeHeartbeat(match.dir, match.node.id, {
        hostname: typeof body.hostname === "string" ? body.hostname : undefined,
        platform: typeof body.platform === "string" ? body.platform : undefined,
        localUrl: typeof body.localUrl === "string" ? body.localUrl : undefined,
        version: typeof body.version === "string" ? body.version : undefined,
        bots: Array.isArray(body.bots)
          ? (body.bots as Array<{ id: string; name: string; model?: string }>)
          : undefined,
      });
      return json(res, 200, { ok: true, node });
    }

    if (method === "GET" && path === "/api/mudaos/local-nodes/bridge/poll") {
      const match = findLocalNodeByToken(extractNodeBridgeToken(ctx.req), allRegisteredTenantDirs());
      if (!match) return json(res, 401, { error: "Token do computador local inválido." });
      const task = await waitForNextNodeTask(match.dir, match.node.id, 20_000);
      if (res.writableEnded) return;
      if (!task) {
        res.writeHead(204);
        res.end();
        return;
      }
      return json(res, 200, { ok: true, task });
    }

    if (method === "POST" && /^\/api\/mudaos\/local-nodes\/bridge\/tasks\/[^/]+\/complete$/.test(path)) {
      const match = findLocalNodeByToken(extractNodeBridgeToken(ctx.req), allRegisteredTenantDirs());
      if (!match) return json(res, 401, { error: "Token do computador local inválido." });
      const parts = path.split("/");
      const taskId = decodeURIComponent(parts[6] ?? "");
      const body = (await readBody(ctx.req)) as Record<string, unknown>;
      const task = completeLocalNodeTask(match.dir, match.node.id, taskId, {
        ok: body.ok !== false,
        output: typeof body.output === "string" ? body.output : undefined,
        error: typeof body.error === "string" ? body.error : undefined,
      });
      if (!task) return json(res, 404, { error: "Tarefa não encontrada." });
      return json(res, 200, { ok: true, task });
    }

    return json(res, 404, { error: "Endpoint MudaOS não encontrado." });
  } catch (err) {
    return json(res, 400, { error: err instanceof Error ? err.message : "Erro no módulo MudaOS." });
  }
};
