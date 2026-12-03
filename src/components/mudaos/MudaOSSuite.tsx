import { useCallback, useEffect, useState } from "react";
import {
  Building2,
  Database,
  Download,
  Eye,
  EyeOff,
  FolderOpen,
  Layers,
  Loader2,
  Lock,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  X,
} from "lucide-react";
import { serverFetch } from "@/lib/relay-server";

interface PmariaFolderDef {
  code: string;
  path: string;
  label: string;
  description: string;
}

interface PmariaEntry {
  id: string;
  kind: "COMPANY" | "PERSONAL";
  folderPath: string;
  title: string;
  content: string;
  tags: string[];
  sourceType: string;
  relativePath?: string;
  updatedAt: string;
}

interface MudaCompany {
  name: string;
  cnpj: string;
  industry: string;
  plan: string;
  monthlyCreditLimit: number;
  privacyPolicy: string;
  teams: Array<{ id: string; name: string; description: string; lead: string }>;
  workspaces: Array<{ id: string; name: string; teamId: string | null; description: string; instructions: string }>;
}

interface PublicVaultSecret {
  id: string;
  name: string;
  category: "LLM" | "APP" | "MCP" | "WEBHOOK" | "CORPORATE";
  providerKey: string;
  maskedPreview: string;
  createdAt: string;
  lastRevealedAt: string | null;
  revealCount: number;
}

interface AuditRecord {
  id: string;
  timestamp: string;
  actor: string;
  action: string;
  resourceType: string;
  resourceId?: string;
  severity: "INFO" | "SENSITIVE" | "CRITICAL";
  justification?: string;
  detail: string;
}

interface OverviewPayload {
  company: MudaCompany;
  pmaria: {
    companyRootPath: string;
    personalRootPath: string;
    driveUrl: string;
    lastScannedAt: string | null;
    entries: PmariaEntry[];
  };
  pmariaFolders: PmariaFolderDef[];
  vaultSecrets: PublicVaultSecret[];
  auditLogs: AuditRecord[];
}

type TabId = "pmaria" | "vault" | "company" | "audit";

export function MudaOSSuite() {
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<TabId>("pmaria");
  const [data, setData] = useState<OverviewPayload | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // PMARIA states
  const [pmariaKind, setPmariaKind] = useState<"COMPANY" | "PERSONAL">("COMPANY");
  const [selectedFolder, setSelectedFolder] = useState<string>("ALL");
  const [pmariaSearch, setPmariaSearch] = useState("");
  const [scanPath, setScanPath] = useState("");
  const [scanning, setScanning] = useState(false);
  const [docTitle, setDocTitle] = useState("");
  const [docFolder, setDocFolder] = useState("01_Projetos");
  const [docContent, setDocContent] = useState("");
  const [docTags, setDocTags] = useState("");
  const [savingDoc, setSavingDoc] = useState(false);

  // Vault states
  const [secretName, setSecretName] = useState("");
  const [secretCategory, setSecretCategory] = useState<PublicVaultSecret["category"]>("LLM");
  const [secretProvider, setSecretProvider] = useState("");
  const [secretValue, setSecretValue] = useState("");
  const [savingSecret, setSavingSecret] = useState(false);
  const [revealId, setRevealId] = useState<string | null>(null);
  const [revealJustification, setRevealJustification] = useState("");
  const [revealedMap, setRevealedMap] = useState<Record<string, string>>({});

  // Company states
  const [companyName, setCompanyName] = useState("");
  const [companyCnpj, setCompanyCnpj] = useState("");
  const [companyIndustry, setCompanyIndustry] = useState("");
  const [companyBudget, setCompanyBudget] = useState("50000");
  const [companyPrivacy, setCompanyPrivacy] = useState("");
  const [newTeamName, setNewTeamName] = useState("");
  const [newTeamLead, setNewTeamLead] = useState("");
  const [newWsName, setNewWsName] = useState("");
  const [newWsDesc, setNewWsDesc] = useState("");

  const loadOverview = useCallback(async () => {
    setLoading(true);
    try {
      const res = await serverFetch("/api/mudaos/overview", { cache: "no-store" });
      if (!res.ok) throw new Error("Falha ao carregar módulos do MudaOS.");
      const json = (await res.json()) as OverviewPayload;
      setData(json);
      setCompanyName(json.company.name);
      setCompanyCnpj(json.company.cnpj);
      setCompanyIndustry(json.company.industry);
      setCompanyBudget(String(json.company.monthlyCreditLimit));
      setCompanyPrivacy(json.company.privacyPolicy);
      setScanPath(pmariaKind === "COMPANY" ? json.pmaria.companyRootPath : json.pmaria.personalRootPath);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao carregar MudaOS.");
    } finally {
      setLoading(false);
    }
  }, [pmariaKind]);

  useEffect(() => {
    if (open) void loadOverview();
  }, [open, loadOverview]);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key.toLowerCase() === "m") {
        e.preventDefault();
        setOpen((prev) => !prev);
      } else if (e.key === "Escape" && open) {
        setOpen(false);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open]);

  async function handleSavePmariaDoc(e: React.FormEvent) {
    e.preventDefault();
    if (!docTitle.trim()) return;
    setSavingDoc(true);
    setError(null);
    setNotice(null);
    try {
      const res = await serverFetch("/api/mudaos/pmaria/entries", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: pmariaKind,
          folderPath: docFolder,
          title: docTitle.trim(),
          content: docContent,
          tags: docTags,
        }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error || "Erro ao salvar documento.");
      setDocTitle("");
      setDocContent("");
      setDocTags("");
      setNotice("Documento salvo no Brain PMARIA e auditado.");
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao salvar documento.");
    } finally {
      setSavingDoc(false);
    }
  }

  async function handleScanFolder(e: React.FormEvent) {
    e.preventDefault();
    if (!scanPath.trim()) return;
    setScanning(true);
    setError(null);
    setNotice(null);
    try {
      const res = await serverFetch("/api/mudaos/pmaria/scan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rootPath: scanPath.trim(), kind: pmariaKind }),
      });
      const json = (await res.json()) as { error?: string; summary?: { imported: number; updated: number } };
      if (!res.ok) throw new Error(json.error || "Erro ao escanear pasta.");
      setNotice(`Varredura PMARIA concluída: ${json.summary?.imported ?? 0} novos, ${json.summary?.updated ?? 0} atualizados.`);
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao escanear pasta.");
    } finally {
      setScanning(false);
    }
  }

  async function handleDeletePmaria(id: string) {
    await serverFetch(`/api/mudaos/pmaria/entries?id=${encodeURIComponent(id)}`, { method: "DELETE" });
    await loadOverview();
  }

  async function handleCreateSecret(e: React.FormEvent) {
    e.preventDefault();
    if (!secretName.trim() || !secretValue.trim()) return;
    setSavingSecret(true);
    setError(null);
    setNotice(null);
    try {
      const res = await serverFetch("/api/mudaos/vault", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: secretName.trim(),
          category: secretCategory,
          providerKey: secretProvider.trim() || "custom",
          value: secretValue.trim(),
        }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error || "Erro ao salvar segredo.");
      setSecretName("");
      setSecretProvider("");
      setSecretValue("");
      setNotice("Segredo criptografado com AES-256-GCM e salvo no Cofre.");
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao salvar segredo.");
    } finally {
      setSavingSecret(false);
    }
  }

  async function handleBreakGlassReveal(e: React.FormEvent) {
    e.preventDefault();
    if (!revealId) return;
    setError(null);
    setNotice(null);
    try {
      const res = await serverFetch("/api/mudaos/vault/reveal", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: revealId, justification: revealJustification.trim() }),
      });
      const json = (await res.json()) as { error?: string; value?: string };
      if (!res.ok) throw new Error(json.error || "Falha na abertura break-glass.");
      if (json.value) {
        setRevealedMap((prev) => ({ ...prev, [revealId]: json.value! }));
      }
      setRevealId(null);
      setRevealJustification("");
      setNotice("Segredo revelado em modo Break-Glass. Evento CRÍTICO registrado na Auditoria.");
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao revelar segredo.");
    }
  }

  async function handleDeleteSecret(id: string) {
    await serverFetch(`/api/mudaos/vault?id=${encodeURIComponent(id)}`, { method: "DELETE" });
    setRevealedMap((prev) => {
      const next = { ...prev };
      delete next[id];
      return next;
    });
    await loadOverview();
  }

  async function handleSaveCompany(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    const res = await serverFetch("/api/mudaos/company", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: companyName,
        cnpj: companyCnpj,
        industry: companyIndustry,
        monthlyCreditLimit: Number(companyBudget) || 50000,
        privacyPolicy: companyPrivacy,
      }),
    });
    if (res.ok) {
      setNotice("Dados corporativos atualizados.");
      await loadOverview();
    }
  }

  async function handleAddTeam(e: React.FormEvent) {
    e.preventDefault();
    if (!newTeamName.trim()) return;
    const res = await serverFetch("/api/mudaos/company", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ addTeam: { name: newTeamName.trim(), lead: newTeamLead.trim() } }),
    });
    if (res.ok) {
      setNewTeamName("");
      setNewTeamLead("");
      setNotice("Time adicionado.");
      await loadOverview();
    }
  }

  async function handleAddWorkspace(e: React.FormEvent) {
    e.preventDefault();
    if (!newWsName.trim()) return;
    const res = await serverFetch("/api/mudaos/company", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ addWorkspace: { name: newWsName.trim(), description: newWsDesc.trim() } }),
    });
    if (res.ok) {
      setNewWsName("");
      setNewWsDesc("");
      setNotice("Workspace criado.");
      await loadOverview();
    }
  }

  const filteredEntries = (data?.pmaria.entries ?? []).filter((e) => {
    if (e.kind !== pmariaKind) return false;
    if (selectedFolder !== "ALL" && e.folderPath !== selectedFolder) return false;
    if (pmariaSearch.trim()) {
      const q = pmariaSearch.toLowerCase();
      return (
        e.title.toLowerCase().includes(q) ||
        e.content.toLowerCase().includes(q) ||
        e.tags.some((t) => t.toLowerCase().includes(q))
      );
    }
    return true;
  });

  return (
    <>
      {/* Persistent MudaOS Launcher Pill */}
      <button
        type="button"
        onClick={() => setOpen(true)}
        title="Abrir módulos corporativos MudaOS (Cmd/Ctrl+Shift+M)"
        className="fixed bottom-4 right-4 z-40 inline-flex items-center gap-2 rounded-full border border-emerald-500/40 bg-zinc-950/90 px-3.5 py-2 text-xs font-semibold text-emerald-300 shadow-lg backdrop-blur transition hover:border-emerald-400 hover:bg-zinc-900"
      >
        <Layers className="h-3.5 w-3.5" />
        MudaOS
      </button>

      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 backdrop-blur-sm sm:p-6">
          <div className="flex h-[90vh] w-full max-w-6xl flex-col overflow-hidden rounded-2xl border border-white/15 bg-zinc-950 text-zinc-100 shadow-2xl">
            {/* Top Bar */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 bg-zinc-900/80 px-5 py-3.5">
              <div className="flex items-center gap-3">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-400">
                  <Layers className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="text-sm font-semibold text-white">
                    MudaOS · Camada Corporativa sobre MudaBot
                  </h2>
                  <p className="text-[11px] text-zinc-400">
                    {data?.company.name ?? "Carregando..."} · Brain PMARIA, Cofre AES-256-GCM, Empresa & Auditoria Imutável
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void loadOverview()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1.5 text-xs text-zinc-200 hover:bg-white/10"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
                  Atualizar
                </button>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="rounded-lg border border-white/10 bg-white/5 p-1.5 text-zinc-300 hover:bg-white/10"
                  aria-label="Fechar MudaOS"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Module Tabs */}
            <div className="flex flex-wrap gap-1.5 border-b border-white/10 bg-zinc-950 px-5 py-2.5">
              {[
                { id: "pmaria" as const, label: "Brain PMARIA", icon: Database },
                { id: "vault" as const, label: "Cofre (AES-256)", icon: Lock },
                { id: "company" as const, label: "Empresa & Times", icon: Building2 },
                { id: "audit" as const, label: "Auditoria Imutável", icon: ShieldCheck },
              ].map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setTab(item.id);
                      setError(null);
                      setNotice(null);
                    }}
                    className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-medium transition ${
                      tab === item.id
                        ? "bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-500/40"
                        : "text-zinc-400 hover:bg-white/5 hover:text-zinc-200"
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    {item.label}
                  </button>
                );
              })}
            </div>

            {error && (
              <div className="mx-5 mt-3 rounded-xl border border-red-500/30 bg-red-500/10 px-3.5 py-2 text-xs text-red-300">
                {error}
              </div>
            )}
            {notice && (
              <div className="mx-5 mt-3 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2 text-xs text-emerald-300">
                {notice}
              </div>
            )}

            {/* Tab Content */}
            <div className="flex-1 overflow-y-auto p-5">
              {tab === "pmaria" && (
                <div className="space-y-4">
                  {/* Company vs Personal + Local Scanner */}
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-zinc-900/60 p-3.5">
                    <div className="flex items-center gap-2">
                      {(["COMPANY", "PERSONAL"] as const).map((k) => (
                        <button
                          key={k}
                          type="button"
                          onClick={() => {
                            setPmariaKind(k);
                            setScanPath(
                              k === "COMPANY"
                                ? data?.pmaria.companyRootPath ?? ""
                                : data?.pmaria.personalRootPath ?? "",
                            );
                          }}
                          className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                            pmariaKind === k
                              ? "bg-emerald-500 text-zinc-950"
                              : "bg-white/5 text-zinc-300 hover:bg-white/10"
                          }`}
                        >
                          {k === "COMPANY" ? "PMARIA da Empresa" : "PMARIA Pessoal"}
                        </button>
                      ))}
                    </div>

                    <form onSubmit={handleScanFolder} className="flex flex-1 flex-wrap items-center justify-end gap-2">
                      <input
                        value={scanPath}
                        onChange={(e) => setScanPath(e.target.value)}
                        placeholder="/Users/.../Google Drive/PMARIA"
                        className="min-w-[260px] flex-1 rounded-lg border border-white/10 bg-black/50 px-3 py-1.5 text-xs text-white outline-none focus:border-emerald-500"
                      />
                      <button
                        type="submit"
                        disabled={scanning || !scanPath.trim()}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500/20 px-3 py-1.5 text-xs font-medium text-emerald-300 hover:bg-emerald-500/30 disabled:opacity-40"
                      >
                        {scanning ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FolderOpen className="h-3.5 w-3.5" />}
                        Escanear Pasta Local / Drive
                      </button>
                    </form>
                  </div>

                  {/* 6 PMARIA Folder Pills */}
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => setSelectedFolder("ALL")}
                      className={`rounded-lg px-2.5 py-1 text-xs ${
                        selectedFolder === "ALL" ? "bg-emerald-500/20 text-emerald-300" : "bg-white/5 text-zinc-400"
                      }`}
                    >
                      Todas ({(data?.pmaria.entries ?? []).filter((e) => e.kind === pmariaKind).length})
                    </button>
                    {(data?.pmariaFolders ?? []).map((f) => {
                      const count = (data?.pmaria.entries ?? []).filter(
                        (e) => e.kind === pmariaKind && e.folderPath === f.path,
                      ).length;
                      return (
                        <button
                          key={f.path}
                          type="button"
                          onClick={() => setSelectedFolder(f.path)}
                          className={`rounded-lg px-2.5 py-1 text-xs ${
                            selectedFolder === f.path ? "bg-emerald-500/20 text-emerald-300" : "bg-white/5 text-zinc-400"
                          }`}
                        >
                          {f.path} ({count})
                        </button>
                      );
                    })}
                  </div>

                  <div className="grid gap-4 lg:grid-cols-3">
                    {/* Entries List */}
                    <div className="space-y-3 lg:col-span-2">
                      <div className="relative">
                        <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-zinc-500" />
                        <input
                          value={pmariaSearch}
                          onChange={(e) => setPmariaSearch(e.target.value)}
                          placeholder="Pesquisar no Brain PMARIA por título, conteúdo ou tag..."
                          className="w-full rounded-xl border border-white/10 bg-black/40 py-2 pl-9 pr-3 text-xs text-white outline-none focus:border-emerald-500"
                        />
                      </div>

                      <div className="space-y-2">
                        {filteredEntries.length === 0 ? (
                          <p className="rounded-xl border border-white/10 bg-zinc-900/40 p-6 text-center text-xs text-zinc-400">
                            Nenhum documento nesta pasta ainda. Crie um ao lado ou escaneie sua pasta PMARIA.
                          </p>
                        ) : (
                          filteredEntries.map((entry) => (
                            <div
                              key={entry.id}
                              className="rounded-xl border border-white/10 bg-zinc-900/60 p-3.5"
                            >
                              <div className="flex items-start justify-between gap-2">
                                <div>
                                  <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-medium text-emerald-300">
                                    {entry.folderPath}
                                  </span>
                                  <h4 className="mt-1 text-xs font-semibold text-white">{entry.title}</h4>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => void handleDeletePmaria(entry.id)}
                                  className="rounded p-1 text-zinc-500 hover:bg-red-500/15 hover:text-red-300"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </div>
                              <p className="mt-2 line-clamp-3 whitespace-pre-wrap text-[11px] text-zinc-300">
                                {entry.content}
                              </p>
                            </div>
                          ))
                        )}
                      </div>
                    </div>

                    {/* New PMARIA Document Form */}
                    <form
                      onSubmit={handleSavePmariaDoc}
                      className="space-y-3 rounded-xl border border-white/10 bg-zinc-900/60 p-4"
                    >
                      <h3 className="text-xs font-semibold text-white">Novo Documento PMARIA</h3>
                      <select
                        value={docFolder}
                        onChange={(e) => setDocFolder(e.target.value)}
                        className="w-full rounded-lg border border-white/10 bg-black/50 px-2.5 py-2 text-xs text-white"
                      >
                        {(data?.pmariaFolders ?? []).map((f) => (
                          <option key={f.path} value={f.path}>
                            {f.path} — {f.label}
                          </option>
                        ))}
                      </select>
                      <input
                        required
                        value={docTitle}
                        onChange={(e) => setDocTitle(e.target.value)}
                        placeholder="Título do documento"
                        className="w-full rounded-lg border border-white/10 bg-black/50 px-3 py-2 text-xs text-white outline-none focus:border-emerald-500"
                      />
                      <textarea
                        rows={6}
                        value={docContent}
                        onChange={(e) => setDocContent(e.target.value)}
                        placeholder="Conteúdo Markdown, playbook, regras ou memória corporativa..."
                        className="w-full rounded-lg border border-white/10 bg-black/50 px-3 py-2 text-xs text-white outline-none focus:border-emerald-500"
                      />
                      <input
                        value={docTags}
                        onChange={(e) => setDocTags(e.target.value)}
                        placeholder="Tags separadas por vírgula"
                        className="w-full rounded-lg border border-white/10 bg-black/50 px-3 py-2 text-xs text-white outline-none focus:border-emerald-500"
                      />
                      <button
                        type="submit"
                        disabled={savingDoc}
                        className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-emerald-500 px-3 py-2 text-xs font-semibold text-zinc-950 hover:bg-emerald-400 disabled:opacity-50"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        Salvar no Brain PMARIA
                      </button>
                    </form>
                  </div>
                </div>
              )}

              {tab === "vault" && (
                <div className="grid gap-4 lg:grid-cols-3">
                  <div className="space-y-2.5 lg:col-span-2">
                    <h3 className="text-xs font-semibold text-white">
                      Segredos Criptografados (AES-256-GCM · Abertura Break-Glass)
                    </h3>
                    {(data?.vaultSecrets ?? []).length === 0 ? (
                      <p className="rounded-xl border border-white/10 bg-zinc-900/40 p-6 text-center text-xs text-zinc-400">
                        Nenhum segredo cadastrado no Cofre ainda.
                      </p>
                    ) : (
                      (data?.vaultSecrets ?? []).map((sec) => (
                        <div
                          key={sec.id}
                          className="rounded-xl border border-white/10 bg-zinc-900/60 p-3.5"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div>
                              <div className="flex items-center gap-2">
                                <span className="text-xs font-semibold text-white">{sec.name}</span>
                                <span className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] text-zinc-300">
                                  {sec.category}
                                </span>
                              </div>
                              <p className="mt-1 font-mono text-[11px] text-emerald-300">
                                {revealedMap[sec.id] ? revealedMap[sec.id] : sec.maskedPreview}
                              </p>
                              <p className="mt-0.5 text-[10px] text-zinc-500">
                                Aberturas break-glass: {sec.revealCount}
                              </p>
                            </div>
                            <div className="flex items-center gap-1.5">
                              {revealedMap[sec.id] ? (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setRevealedMap((prev) => {
                                      const next = { ...prev };
                                      delete next[sec.id];
                                      return next;
                                    })
                                  }
                                  className="inline-flex items-center gap-1 rounded-lg border border-white/10 px-2.5 py-1.5 text-[11px] text-zinc-300 hover:bg-white/10"
                                >
                                  <EyeOff className="h-3.5 w-3.5" />
                                  Ocultar
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setRevealId(sec.id);
                                    setRevealJustification("");
                                  }}
                                  className="inline-flex items-center gap-1 rounded-lg border border-amber-500/30 bg-amber-500/10 px-2.5 py-1.5 text-[11px] font-medium text-amber-300 hover:bg-amber-500/20"
                                >
                                  <Eye className="h-3.5 w-3.5" />
                                  Break-Glass
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => void handleDeleteSecret(sec.id)}
                                className="rounded-lg p-1.5 text-zinc-500 hover:bg-red-500/15 hover:text-red-300"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>

                          {revealId === sec.id && (
                            <form
                              onSubmit={handleBreakGlassReveal}
                              className="mt-3 space-y-2 rounded-lg border border-amber-500/30 bg-amber-500/5 p-3"
                            >
                              <p className="flex items-center gap-1.5 text-[11px] font-medium text-amber-300">
                                <ShieldAlert className="h-3.5 w-3.5" />
                                Abertura Auditada — Justificativa obrigatória (registrada como CRÍTICA)
                              </p>
                              <div className="flex gap-2">
                                <input
                                  required
                                  minLength={5}
                                  value={revealJustification}
                                  onChange={(e) => setRevealJustification(e.target.value)}
                                  placeholder="Ex.: Rotação de credencial do webhook de produção"
                                  className="flex-1 rounded-lg border border-white/10 bg-black/50 px-2.5 py-1.5 text-xs text-white outline-none focus:border-amber-400"
                                />
                                <button
                                  type="submit"
                                  className="rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-semibold text-zinc-950 hover:bg-amber-400"
                                >
                                  Confirmar
                                </button>
                              </div>
                            </form>
                          )}
                        </div>
                      ))
                    )}
                  </div>

                  {/* New Secret Form */}
                  <form
                    onSubmit={handleCreateSecret}
                    className="space-y-3 rounded-xl border border-white/10 bg-zinc-900/60 p-4"
                  >
                    <h3 className="text-xs font-semibold text-white">Novo Segredo no Cofre</h3>
                    <input
                      required
                      value={secretName}
                      onChange={(e) => setSecretName(e.target.value)}
                      placeholder="Nome (ex.: OpenRouter API Key)"
                      className="w-full rounded-lg border border-white/10 bg-black/50 px-3 py-2 text-xs text-white outline-none focus:border-emerald-500"
                    />
                    <select
                      value={secretCategory}
                      onChange={(e) => setSecretCategory(e.target.value as PublicVaultSecret["category"])}
                      className="w-full rounded-lg border border-white/10 bg-black/50 px-2.5 py-2 text-xs text-white"
                    >
                      <option value="LLM">LLM / Provedor de IA</option>
                      <option value="APP">App / Conector</option>
                      <option value="MCP">Token MCP</option>
                      <option value="WEBHOOK">Webhook</option>
                      <option value="CORPORATE">Credencial Corporativa</option>
                    </select>
                    <input
                      value={secretProvider}
                      onChange={(e) => setSecretProvider(e.target.value)}
                      placeholder="Slug do provedor (ex.: openrouter, whatsapp)"
                      className="w-full rounded-lg border border-white/10 bg-black/50 px-3 py-2 text-xs text-white outline-none focus:border-emerald-500"
                    />
                    <input
                      required
                      type="password"
                      value={secretValue}
                      onChange={(e) => setSecretValue(e.target.value)}
                      placeholder="Valor do segredo (criptografado em AES-256-GCM)"
                      className="w-full rounded-lg border border-white/10 bg-black/50 px-3 py-2 text-xs text-white outline-none focus:border-emerald-500"
                    />
                    <button
                      type="submit"
                      disabled={savingSecret}
                      className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-emerald-500 px-3 py-2 text-xs font-semibold text-zinc-950 hover:bg-emerald-400 disabled:opacity-50"
                    >
                      <Lock className="h-3.5 w-3.5" />
                      Criptografar & Salvar
                    </button>
                  </form>
                </div>
              )}

              {tab === "company" && (
                <div className="grid gap-4 lg:grid-cols-2">
                  <form
                    onSubmit={handleSaveCompany}
                    className="space-y-3 rounded-xl border border-white/10 bg-zinc-900/60 p-4"
                  >
                    <h3 className="text-xs font-semibold text-white">Perfil Corporativo & Governança</h3>
                    <input
                      value={companyName}
                      onChange={(e) => setCompanyName(e.target.value)}
                      placeholder="Nome da Empresa"
                      className="w-full rounded-lg border border-white/10 bg-black/50 px-3 py-2 text-xs text-white"
                    />
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        value={companyCnpj}
                        onChange={(e) => setCompanyCnpj(e.target.value)}
                        placeholder="CNPJ"
                        className="rounded-lg border border-white/10 bg-black/50 px-3 py-2 text-xs text-white"
                      />
                      <input
                        value={companyIndustry}
                        onChange={(e) => setCompanyIndustry(e.target.value)}
                        placeholder="Setor"
                        className="rounded-lg border border-white/10 bg-black/50 px-3 py-2 text-xs text-white"
                      />
                    </div>
                    <input
                      type="number"
                      value={companyBudget}
                      onChange={(e) => setCompanyBudget(e.target.value)}
                      placeholder="Limite Mensal de Créditos"
                      className="w-full rounded-lg border border-white/10 bg-black/50 px-3 py-2 text-xs text-white"
                    />
                    <textarea
                      rows={3}
                      value={companyPrivacy}
                      onChange={(e) => setCompanyPrivacy(e.target.value)}
                      placeholder="Política de Privacidade e Governança de IA"
                      className="w-full rounded-lg border border-white/10 bg-black/50 px-3 py-2 text-xs text-white"
                    />
                    <button
                      type="submit"
                      className="rounded-lg bg-emerald-500 px-4 py-2 text-xs font-semibold text-zinc-950 hover:bg-emerald-400"
                    >
                      Salvar Perfil da Empresa
                    </button>
                  </form>

                  <div className="space-y-4">
                    <div className="space-y-2 rounded-xl border border-white/10 bg-zinc-900/60 p-4">
                      <h3 className="text-xs font-semibold text-white">Times ({data?.company.teams.length ?? 0})</h3>
                      <div className="space-y-1.5">
                        {(data?.company.teams ?? []).map((t) => (
                          <div key={t.id} className="rounded-lg bg-black/40 px-3 py-2 text-xs">
                            <span className="font-medium text-white">{t.name}</span>
                            <span className="ml-2 text-zinc-400">· {t.lead}</span>
                          </div>
                        ))}
                      </div>
                      <form onSubmit={handleAddTeam} className="flex gap-2 pt-1">
                        <input
                          value={newTeamName}
                          onChange={(e) => setNewTeamName(e.target.value)}
                          placeholder="Novo time"
                          className="flex-1 rounded-lg border border-white/10 bg-black/50 px-2.5 py-1.5 text-xs text-white"
                        />
                        <input
                          value={newTeamLead}
                          onChange={(e) => setNewTeamLead(e.target.value)}
                          placeholder="Líder"
                          className="w-32 rounded-lg border border-white/10 bg-black/50 px-2.5 py-1.5 text-xs text-white"
                        />
                        <button type="submit" className="rounded-lg bg-emerald-500/20 px-3 py-1.5 text-xs font-medium text-emerald-300">
                          Adicionar
                        </button>
                      </form>
                    </div>

                    <div className="space-y-2 rounded-xl border border-white/10 bg-zinc-900/60 p-4">
                      <h3 className="text-xs font-semibold text-white">Workspaces ({data?.company.workspaces.length ?? 0})</h3>
                      <div className="space-y-1.5">
                        {(data?.company.workspaces ?? []).map((w) => (
                          <div key={w.id} className="rounded-lg bg-black/40 px-3 py-2 text-xs">
                            <p className="font-medium text-white">{w.name}</p>
                            {w.description && <p className="text-[11px] text-zinc-400">{w.description}</p>}
                          </div>
                        ))}
                      </div>
                      <form onSubmit={handleAddWorkspace} className="flex gap-2 pt-1">
                        <input
                          value={newWsName}
                          onChange={(e) => setNewWsName(e.target.value)}
                          placeholder="Novo workspace"
                          className="flex-1 rounded-lg border border-white/10 bg-black/50 px-2.5 py-1.5 text-xs text-white"
                        />
                        <input
                          value={newWsDesc}
                          onChange={(e) => setNewWsDesc(e.target.value)}
                          placeholder="Descrição"
                          className="flex-1 rounded-lg border border-white/10 bg-black/50 px-2.5 py-1.5 text-xs text-white"
                        />
                        <button type="submit" className="rounded-lg bg-emerald-500/20 px-3 py-1.5 text-xs font-medium text-emerald-300">
                          Criar
                        </button>
                      </form>
                    </div>
                  </div>
                </div>
              )}

              {tab === "audit" && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-semibold text-white">
                      Trilha de Auditoria Imutável (NDJSON · últimos {data?.auditLogs.length ?? 0} eventos)
                    </h3>
                    <a
                      href="/api/mudaos/audit/csv"
                      download="mudaos-audit.csv"
                      className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/30 bg-emerald-500/15 px-3 py-1.5 text-xs font-medium text-emerald-300 hover:bg-emerald-500/25"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Exportar CSV
                    </a>
                  </div>

                  <div className="space-y-1.5">
                    {(data?.auditLogs ?? []).length === 0 ? (
                      <p className="rounded-xl border border-white/10 bg-zinc-900/40 p-6 text-center text-xs text-zinc-400">
                        Nenhum evento auditado ainda.
                      </p>
                    ) : (
                      (data?.auditLogs ?? []).map((log) => (
                        <div
                          key={log.id}
                          className="flex flex-wrap items-start justify-between gap-2 rounded-xl border border-white/10 bg-zinc-900/60 px-3.5 py-2.5 text-xs"
                        >
                          <div className="space-y-0.5">
                            <div className="flex items-center gap-2">
                              <span
                                className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                                  log.severity === "CRITICAL"
                                    ? "bg-red-500/20 text-red-300"
                                    : log.severity === "SENSITIVE"
                                      ? "bg-amber-500/20 text-amber-300"
                                      : "bg-emerald-500/15 text-emerald-300"
                                }`}
                              >
                                {log.severity}
                              </span>
                              <span className="font-mono text-[11px] text-white">{log.action}</span>
                              <span className="text-[11px] text-zinc-400">por {log.actor}</span>
                            </div>
                            <p className="text-[11px] text-zinc-300">{log.detail}</p>
                            {log.justification && (
                              <p className="text-[11px] text-amber-300">
                                Justificativa Break-Glass: “{log.justification}”
                              </p>
                            )}
                          </div>
                          <span className="font-mono text-[10px] text-zinc-500">
                            {new Date(log.timestamp).toLocaleString("pt-BR")}
                          </span>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
