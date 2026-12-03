import { randomUUID } from "node:crypto";
import { PASS, type RouteContext, type RouteHandler } from "../routes/pass.ts";
import {
  appendAudit,
  createVaultSecret,
  deletePmariaEntry,
  deleteVaultSecret,
  exportAuditCsv,
  getCompany,
  getPmaria,
  listAuditLogs,
  listVaultSecrets,
  PMARIA_FOLDERS,
  revealVaultSecret,
  saveCompany,
  savePmaria,
  scanLocalPmariaFolder,
  searchPmaria,
  upsertPmariaEntry,
} from "./store.ts";

function actorLabel(ctx: RouteContext): string {
  if (ctx.auth.kind === "session") {
    return ctx.auth.session.email || ctx.auth.session.label || "Usuário";
  }
  return "Admin Local (MudaBot)";
}

export const mudaosRoutes: RouteHandler = async (ctx) => {
  const { path, method, res, json, readBody, url } = ctx;
  if (!path.startsWith("/api/mudaos")) return PASS;

  try {
    if (method === "GET" && path === "/api/mudaos/overview") {
      const company = getCompany();
      const pmaria = getPmaria();
      const vaultSecrets = listVaultSecrets();
      const auditLogs = listAuditLogs(100);
      return json(res, 200, {
        company,
        pmaria,
        pmariaFolders: PMARIA_FOLDERS,
        vaultSecrets,
        auditLogs,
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

      if (body.addWorkspace && typeof body.addWorkspace === "object") {
        const w = body.addWorkspace as Record<string, unknown>;
        const name = String(w.name ?? "").trim();
        if (!name) return json(res, 400, { error: "Nome do workspace obrigatório." });
        current.workspaces.push({
          id: randomUUID(),
          name,
          teamId: typeof w.teamId === "string" && w.teamId ? w.teamId : null,
          description: String(w.description ?? "").trim(),
          instructions: String(w.instructions ?? "").trim(),
        });
        const saved = saveCompany(current);
        appendAudit({ actor: actorLabel(ctx), action: "WORKSPACE_CREATED", resourceType: "COMPANY", severity: "INFO", detail: `Workspace "${name}" criado.` });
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
      });
      appendAudit({ actor: actorLabel(ctx), action: "COMPANY_UPDATED", resourceType: "COMPANY", severity: "INFO", detail: `Dados corporativos de "${updated.name}" atualizados.` });
      return json(res, 200, { company: updated });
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
      return json(res, 200, { entry });
    }

    if (method === "DELETE" && path === "/api/mudaos/pmaria/entries") {
      const id = url.searchParams.get("id") ?? "";
      if (!id) return json(res, 400, { error: "ID obrigatório." });
      const ok = deletePmariaEntry(id);
      if (ok) {
        appendAudit({ actor: actorLabel(ctx), action: "PMARIA_ENTRY_DELETED", resourceType: "PMARIA", resourceId: id, severity: "SENSITIVE", detail: `Documento PMARIA ${id} removido.` });
      }
      return json(res, 200, { ok });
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
      const summary = scanLocalPmariaFolder(rootPath, kind);
      appendAudit({
        actor: actorLabel(ctx),
        action: "PMARIA_FOLDER_SCANNED",
        resourceType: "PMARIA",
        severity: "INFO",
        detail: `Varredura PMARIA (${kind}) em ${rootPath}: ${summary.imported} novos, ${summary.updated} atualizados.`,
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

    return json(res, 404, { error: "Endpoint MudaOS não encontrado." });
  } catch (err) {
    return json(res, 400, { error: err instanceof Error ? err.message : "Erro no módulo MudaOS." });
  }
};
