"use client";

import { useMemo, useState } from "react";
import {
  Bot,
  Building2,
  CheckCircle2,
  Cloud,
  Crown,
  Database,
  FileText,
  Folder,
  FolderInput,
  FolderSearch,
  Lock,
  Plus,
  Settings2,
  Trash2,
  Upload,
  User,
} from "lucide-react";
import type { BootstrapData } from "@/types/mudaos";
import { parsePmariaConfig, type PmariaFolder } from "@/lib/pmaria";
import { ModalDialog } from "@/components/ui/ModalDialog";

interface BrainDriveViewProps {
  data: BootstrapData;
  activeWorkspaceId: string;
  onLaunchOrchestratorWithPmaria?: (prompt: string) => void;
  onRefresh: () => Promise<void>;
}

const ALLOWED_EXT = /\.(md|mdx|txt|json|csv|yaml|yml)$/i;

export function BrainDriveView({
  data,
  activeWorkspaceId,
  onLaunchOrchestratorWithPmaria,
  onRefresh,
}: BrainDriveViewProps) {
  const companyStructure =
    data.pmariaStructures.find((s) => s.kind === "COMPANY") ??
    data.pmariaStructures[0];
  const personalStructure = data.pmariaStructures.find(
    (s) => s.kind === "PERSONAL"
  );

  const [activeKind, setActiveKind] = useState<"COMPANY" | "PERSONAL">("COMPANY");
  const activeStructure =
    activeKind === "PERSONAL" && personalStructure
      ? personalStructure
      : companyStructure;

  const activeFolders = useMemo(
    () => parsePmariaConfig(activeStructure?.foldersJson),
    [activeStructure?.foldersJson]
  );

  const [selectedFolder, setSelectedFolder] = useState<string>("ALL");
  const [scopeFilter, setScopeFilter] = useState<string>("ALL");
  const [addModal, setAddModal] = useState(false);
  const [driveModal, setDriveModal] = useState(false);
  const [importModal, setImportModal] = useState(false);
  const [importTab, setImportTab] = useState<"browser" | "local">("browser");
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // New document state
  const [title, setTitle] = useState("");
  const [scope, setScope] = useState<"COMPANY" | "WORKSPACE" | "PROJECT" | "PERSONAL">("COMPANY");
  const [pmariaCode, setPmariaCode] = useState("P");
  const [sourceType, setSourceType] = useState<"NOTE" | "UPLOAD" | "GOOGLE_DRIVE">("GOOGLE_DRIVE");
  const [tags, setTags] = useState("");
  const [content, setContent] = useState("");

  // Import existing PMARIA state
  const [localPath, setLocalPath] = useState("");
  const [stagedFiles, setStagedFiles] = useState<
    Array<{ relativePath: string; content: string; mimeType: string }>
  >([]);
  const [stagedRootLabel, setStagedRootLabel] = useState("");

  // Structure config state
  const [structName, setStructName] = useState(activeStructure?.name ?? "");
  const [driveUrl, setDriveUrl] = useState(activeStructure?.rootPathOrUrl ?? "");
  const [driveId, setDriveId] = useState(activeStructure?.driveFolderId ?? "");
  const [pmariaDraft, setPmariaDraft] = useState<PmariaFolder[]>(activeFolders);

  // Filter brain entries belonging to the active PMARIA structure (Company vs Personal!)
  const structureEntries = useMemo(() => {
    return data.brainEntries.filter((entry) => {
      if (activeKind === "PERSONAL") {
        return (
          entry.ownerUserId === data.user.id ||
          (personalStructure && entry.pmariaStructureId === personalStructure.id)
        );
      }
      return entry.ownerUserId === null;
    });
  }, [data.brainEntries, activeKind, data.user.id, personalStructure]);

  const filtered = structureEntries.filter((entry) => {
    if (selectedFolder !== "ALL" && entry.pmariaCode !== selectedFolder) return false;
    if (
      activeKind === "COMPANY" &&
      scopeFilter !== "ALL" &&
      entry.scope !== scopeFilter
    ) {
      return false;
    }
    return true;
  });

  const associatedAgents = useMemo(
    () =>
      data.agents.filter((a) =>
        activeKind === "PERSONAL"
          ? a.pmariaTarget === "PERSONAL" || a.pmariaTarget === "BOTH"
          : a.pmariaTarget === "COMPANY" || a.pmariaTarget === "BOTH"
      ),
    [data.agents, activeKind]
  );

  const companyDocsCount = data.brainEntries.filter(
    (b) => b.ownerUserId === null
  ).length;
  const personalDocsCount = data.brainEntries.filter(
    (b) => b.ownerUserId === data.user.id
  ).length;

  function handleSingleFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      setTitle(file.name.replace(/\.[^.]+$/, ""));
      setContent(String(reader.result || ""));
      setSourceType("UPLOAD");
    };
    reader.readAsText(file);
  }

  async function handleFolderSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const fileList = e.target.files;
    if (!fileList || fileList.length === 0) return;
    setErrorMsg(null);

    const parsed: Array<{
      relativePath: string;
      content: string;
      mimeType: string;
    }> = [];
    let rootName = "";

    const filesArray = Array.from(fileList).slice(0, 180);
    for (const file of filesArray) {
      const relRaw =
        (file as File & { webkitRelativePath?: string }).webkitRelativePath ||
        file.name;
      const parts = relRaw.split("/").filter(Boolean);
      if (!rootName && parts.length > 1) rootName = parts[0];
      // Strip top root folder name so subfolders like 01_Projetos/... map directly
      const rel = parts.length > 1 ? parts.slice(1).join("/") : relRaw;
      if (
        !ALLOWED_EXT.test(file.name) ||
        rel.includes("node_modules/") ||
        rel.includes(".git/") ||
        file.size > 260_000
      ) {
        continue;
      }
      try {
        const text = await file.text();
        if (text.trim()) {
          parsed.push({
            relativePath: rel,
            content: text,
            mimeType: file.type || "text/markdown",
          });
        }
      } catch {
        // skip unreadable file
      }
    }

    setStagedRootLabel(rootName || "PMARIA Existente");
    setStagedFiles(parsed);
    if (parsed.length === 0) {
      setErrorMsg(
        "Nenhum arquivo de texto/instruções (.md, .txt, .json, .csv, .yaml) encontrado na pasta selecionada."
      );
    }
  }

  async function handleConfirmBrowserImport(e: React.FormEvent) {
    e.preventDefault();
    if (!activeStructure || stagedFiles.length === 0) return;
    setSaving(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const res = await fetch("/api/pmaria", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "import_files",
          structureId: activeStructure.id,
          rootLabel: stagedRootLabel,
          files: stagedFiles,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Erro ao importar PMARIA.");
      setStatusMsg(
        `Leitura concluída! ${json.importedCount} arquivo(s) de instruções indexados em "${activeStructure.name}".`
      );
      setStagedFiles([]);
      setImportModal(false);
      await onRefresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Erro ao importar.");
    } finally {
      setSaving(false);
    }
  }

  async function handleScanLocalPath(e: React.FormEvent) {
    e.preventDefault();
    if (!activeStructure || !localPath.trim()) return;
    setSaving(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const res = await fetch("/api/pmaria", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "scan_local_path",
          structureId: activeStructure.id,
          localPath: localPath.trim(),
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Erro ao ler pasta local.");
      setStatusMsg(
        `Pasta PMARIA lida com sucesso! ${json.importedCount} arquivo(s) e instruções indexados.`
      );
      setImportModal(false);
      await onRefresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Erro ao ler pasta.");
    } finally {
      setSaving(false);
    }
  }

  async function handleSaveDoc(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const folderObj = activeFolders.find((f) => f.code === pmariaCode);
      await fetch("/api/brain", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title,
          content,
          scope: activeKind === "PERSONAL" ? "PERSONAL" : scope,
          pmariaStructureId: activeStructure?.id ?? null,
          workspaceId:
            activeKind === "COMPANY" && scope !== "COMPANY"
              ? activeWorkspaceId
              : null,
          pmariaCode,
          folderPath: folderObj?.folderName || "01_Projetos",
          sourceType,
          tags,
        }),
      });
      setTitle("");
      setContent("");
      setTags("");
      setAddModal(false);
      await onRefresh();
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(id: string) {
    await fetch(`/api/brain?id=${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
    await onRefresh();
  }

  async function handleSaveStructureConfig(e: React.FormEvent) {
    e.preventDefault();
    if (!activeStructure) return;
    setSaving(true);
    try {
      await fetch("/api/pmaria", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "update_structure",
          structureId: activeStructure.id,
          name: structName,
          rootPathOrUrl: driveUrl,
          driveFolderId: driveId,
          folders: pmariaDraft,
        }),
      });
      setDriveModal(false);
      await onRefresh();
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="h-full overflow-y-auto p-6">
      <div className="mx-auto max-w-6xl space-y-6">
        <header className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-medium text-emerald-300">
              <Cloud className="h-3 w-3" />
              Dupla PMARIA · Empresa + Pessoal (BYOS Google Drive & Pasta Local)
            </div>
            <h1 className="mt-2 text-xl font-bold text-white">
              Brain & Estruturas PMARIA
            </h1>
            <p className="mt-1 text-xs text-zinc-400">
              Indique uma estrutura <strong>PMARIA existente</strong> para o
              MudaOS ler todas as instruções antes de construir a empresa
              agêntica, e mantenha sua <strong>PMARIA Pessoal</strong> separada
              com seus próprios agentes.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => {
                setErrorMsg(null);
                setStagedFiles([]);
                setLocalPath(activeStructure?.rootPathOrUrl ?? "");
                setImportModal(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-3.5 py-2 text-xs font-bold text-zinc-950 transition hover:bg-amber-300"
            >
              <FolderInput className="h-3.5 w-3.5" />
              Ler PMARIA Existente
            </button>
            <button
              type="button"
              onClick={() => {
                setStructName(activeStructure?.name ?? "");
                setDriveUrl(activeStructure?.rootPathOrUrl ?? "");
                setDriveId(activeStructure?.driveFolderId ?? "");
                setPmariaDraft(activeFolders);
                setDriveModal(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/12 bg-white/5 px-3.5 py-2 text-xs font-medium text-zinc-200 transition hover:bg-white/10"
            >
              <Settings2 className="h-3.5 w-3.5" />
              Configurar Pastas
            </button>
            <button
              type="button"
              onClick={() => {
                setScope(activeKind === "PERSONAL" ? "PERSONAL" : "COMPANY");
                setAddModal(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-3.5 py-2 text-xs font-semibold text-zinc-950 transition hover:bg-emerald-400"
            >
              <Plus className="h-3.5 w-3.5" />
              Adicionar Nota / Doc
            </button>
          </div>
        </header>

        {/* Dual PMARIA Switcher: Company PMARIA vs User's Personal PMARIA */}
        <section className="grid gap-3 md:grid-cols-2">
          <button
            type="button"
            onClick={() => {
              setActiveKind("COMPANY");
              setSelectedFolder("ALL");
            }}
            className={`rounded-2xl border p-4 text-left transition ${
              activeKind === "COMPANY"
                ? "border-emerald-500/60 bg-emerald-500/12"
                : "border-white/8 bg-[#0f131b] hover:border-white/20"
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-2 text-xs font-bold text-emerald-300">
                <Building2 className="h-4 w-4" />
                PMARIA DA EMPRESA
              </span>
              <span className="rounded bg-white/8 px-2 py-0.5 text-[10px] text-zinc-300">
                {companyDocsCount} docs · Compartilhada
              </span>
            </div>
            <p className="mt-1.5 text-sm font-semibold text-white">
              {companyStructure?.name || data.organization.name}
            </p>
            <p className="mt-0.5 truncate font-mono text-[11px] text-zinc-400">
              {companyStructure?.rootPathOrUrl ||
                "Clique em 'Ler PMARIA Existente' para conectar a pasta da empresa"}
            </p>
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveKind("PERSONAL");
              setSelectedFolder("ALL");
            }}
            className={`rounded-2xl border p-4 text-left transition ${
              activeKind === "PERSONAL"
                ? "border-violet-500/60 bg-violet-500/12"
                : "border-white/8 bg-[#0f131b] hover:border-white/20"
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-2 text-xs font-bold text-violet-300">
                <User className="h-4 w-4" />
                MINHA PMARIA PESSOAL
              </span>
              <span className="inline-flex items-center gap-1 rounded bg-violet-500/15 px-2 py-0.5 text-[10px] text-violet-200">
                <Lock className="h-2.5 w-2.5" />
                {personalDocsCount} docs · Privada
              </span>
            </div>
            <p className="mt-1.5 text-sm font-semibold text-white">
              {personalStructure?.name || `PMARIA Pessoal — ${data.user.name}`}
            </p>
            <p className="mt-0.5 truncate font-mono text-[11px] text-zinc-400">
              {personalStructure?.rootPathOrUrl ||
                "100% privada — somente você e seus agentes pessoais enxergam"}
            </p>
          </button>
        </section>

        {statusMsg && (
          <div className="flex items-center gap-2 rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-4 py-3 text-xs text-emerald-200">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
            <span>{statusMsg}</span>
          </div>
        )}

        {/* Read Instructions Banner + Build Agentic Company CTA */}
        {activeStructure?.instructionSummary && (
          <section className="rounded-2xl border border-amber-500/35 bg-gradient-to-r from-amber-500/10 via-[#0f131b] to-emerald-500/10 p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <Crown className="h-4 w-4 text-amber-400" />
                  <h2 className="text-sm font-bold text-white">
                    Instruções da PMARIA Lidas ({activeStructure.importedFileCount}{" "}
                    arquivo(s))
                  </h2>
                </div>
                <p className="text-xs text-zinc-300">
                  O <strong>@orquestrador</strong> já tem acesso completo a
                  estas instruções para estruturar os agentes conforme a sua
                  realidade.
                </p>
              </div>
              {onLaunchOrchestratorWithPmaria && (
                <button
                  type="button"
                  onClick={() =>
                    onLaunchOrchestratorWithPmaria(
                      activeKind === "PERSONAL"
                        ? "Acabei de importar minha PMARIA Pessoal. Leia todas as instruções que estão nela e me ajude a montar meus agentes pessoais associados à minha PMARIA Pessoal (usando LLMs gratuitas e pagas)."
                        : "Acabei de importar nossa estrutura PMARIA da Empresa. Leia todas as instruções que estão lá e me ajude a construir a empresa agêntica: proponha e monte o time de agentes especialistas (atribuindo LLMs gratuitas e pagas)."
                    )
                  }
                  className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-3.5 py-2 text-xs font-bold text-zinc-950 transition hover:bg-amber-300"
                >
                  <Crown className="h-3.5 w-3.5" />
                  {activeKind === "PERSONAL"
                    ? "Montar Agentes Pessoais com @orquestrador"
                    : "Construir Empresa Agêntica com @orquestrador"}
                </button>
              )}
            </div>
            <details className="mt-3 rounded-xl bg-black/35 p-3">
              <summary className="cursor-pointer text-xs font-medium text-amber-300">
                Ver resumo das instruções lidas desta PMARIA
              </summary>
              <pre className="mt-2 max-h-48 overflow-y-auto whitespace-pre-wrap text-[11px] leading-relaxed text-zinc-300">
                {activeStructure.instructionSummary}
              </pre>
            </details>
          </section>
        )}

        {/* Associated Agents Bar */}
        <section className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/8 bg-[#0f131b] px-4 py-2.5 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 font-medium text-zinc-300">
              <Bot className="h-3.5 w-3.5 text-violet-400" />
              Agentes associados à{" "}
              {activeKind === "PERSONAL" ? "PMARIA Pessoal" : "PMARIA da Empresa"}
              :
            </span>
            {associatedAgents.length === 0 ? (
              <span className="text-zinc-500">
                Nenhum agente associado ainda (edite um agente no Studio para
                vincular).
              </span>
            ) : (
              associatedAgents.map((a) => (
                <span
                  key={a.id}
                  className="rounded-md bg-white/8 px-2 py-0.5 font-mono text-[11px] text-emerald-300"
                >
                  @{a.handle}
                  {a.pmariaTarget === "BOTH" ? " (Ambas)" : ""}
                </span>
              ))
            )}
          </div>
        </section>

        {/* PMARIA Cloud Folder Grid */}
        <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {activeFolders.map((folder) => {
            const count = structureEntries.filter(
              (b) => b.pmariaCode === folder.code
            ).length;
            const active = selectedFolder === folder.code;
            return (
              <button
                key={folder.code}
                type="button"
                onClick={() =>
                  setSelectedFolder(active ? "ALL" : folder.code)
                }
                className={`rounded-2xl border p-4 text-left transition ${
                  active
                    ? "border-emerald-500/60 bg-emerald-500/10"
                    : "border-white/8 bg-[#0f131b] hover:border-white/20"
                }`}
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span
                      className="flex h-7 w-7 items-center justify-center rounded-lg text-xs font-bold text-zinc-950"
                      style={{ backgroundColor: folder.color }}
                    >
                      {folder.letter}
                    </span>
                    <span className="font-mono text-xs text-zinc-300">
                      /{folder.folderName}
                    </span>
                  </div>
                  <span className="rounded-md bg-white/5 px-2 py-0.5 text-[11px] text-zinc-400">
                    {count} {count === 1 ? "item" : "itens"}
                  </span>
                </div>
                <p className="mt-2.5 text-sm font-semibold text-white">
                  {folder.title}
                </p>
                <p className="mt-1 text-xs text-zinc-400">
                  {folder.description}
                </p>
              </button>
            );
          })}
        </section>

        {/* Filter Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/8 pb-3">
          {activeKind === "COMPANY" ? (
            <div className="flex flex-wrap items-center gap-2">
              {["ALL", "COMPANY", "WORKSPACE", "PROJECT"].map((sc) => (
                <button
                  key={sc}
                  type="button"
                  onClick={() => setScopeFilter(sc)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                    scopeFilter === sc
                      ? "bg-emerald-500 text-zinc-950"
                      : "bg-white/5 text-zinc-400 hover:text-white"
                  }`}
                >
                  {sc === "ALL"
                    ? "Todas as camadas"
                    : sc === "COMPANY"
                    ? "Company Brain"
                    : sc === "WORKSPACE"
                    ? "Workspace Brain"
                    : "Project Brain"}
                </button>
              ))}
            </div>
          ) : (
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-violet-300">
              <Lock className="h-3.5 w-3.5" />
              Documentos privados da sua PMARIA Pessoal
            </span>
          )}
          <span className="text-xs text-zinc-500">
            Exibindo {filtered.length} documento(s) indexado(s)
          </span>
        </div>

        {/* Entries List */}
        {filtered.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-white/12 p-8 text-center text-xs text-zinc-400">
            Nenhum documento nesta{" "}
            {activeKind === "PERSONAL" ? "PMARIA Pessoal" : "pasta PMARIA"}{" "}
            ainda. Clique em{" "}
            <strong className="text-amber-300">Ler PMARIA Existente</strong>{" "}
            para importar sua pasta completa ou em{" "}
            <strong className="text-emerald-300">Adicionar Nota / Doc</strong>.
          </div>
        ) : (
          <section className="grid gap-4 md:grid-cols-2">
            {filtered.map((entry) => (
              <article
                key={entry.id}
                className="rounded-2xl border border-white/8 bg-[#0f131b] p-4"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                    <span className="inline-flex items-center gap-1 rounded bg-white/8 px-2 py-0.5 font-mono text-zinc-200">
                      <Folder className="h-3 w-3 text-emerald-400" />
                      {entry.relativePath || entry.folderPath}
                    </span>
                    <span
                      className={`rounded px-2 py-0.5 font-semibold ${
                        entry.scope === "PERSONAL"
                          ? "bg-violet-500/20 text-violet-300"
                          : "bg-sky-500/15 text-sky-300"
                      }`}
                    >
                      {entry.scope}
                    </span>
                    <span className="rounded bg-white/6 px-2 py-0.5 text-zinc-300">
                      {entry.sourceType}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDelete(entry.id)}
                    aria-label="Remover documento"
                    className="rounded-lg p-1 text-zinc-500 transition hover:bg-red-500/15 hover:text-red-300"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>

                <h3 className="mt-2.5 flex items-center gap-2 text-sm font-semibold text-white">
                  <FileText className="h-4 w-4 shrink-0 text-emerald-400" />
                  {entry.title}
                </h3>

                <p className="mt-2 line-clamp-4 whitespace-pre-wrap text-xs leading-relaxed text-zinc-400">
                  {entry.content}
                </p>

                {entry.tags && (
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {entry.tags.split(",").map((t) => (
                      <span
                        key={t}
                        className="rounded bg-black/40 px-2 py-0.5 text-[10px] text-zinc-400"
                      >
                        #{t.trim()}
                      </span>
                    ))}
                  </div>
                )}
              </article>
            ))}
          </section>
        )}
      </div>

      {/* Import / Read Existing PMARIA Structure Modal */}
      <ModalDialog
        open={importModal}
        onClose={() => setImportModal(false)}
        title={`Ler Estrutura PMARIA Existente (${activeKind === "PERSONAL" ? "Pessoal" : "Empresa"})`}
        subtitle="O MudaOS lê todas as subpastas e arquivos de instruções (.md, .txt, .json, .csv, .yaml) e alimenta o @orquestrador."
      >
        <div className="space-y-4">
          <div className="grid grid-cols-2 rounded-xl bg-black/40 p-1">
            <button
              type="button"
              onClick={() => {
                setImportTab("browser");
                setErrorMsg(null);
              }}
              className={`rounded-lg py-2 text-xs font-semibold transition ${
                importTab === "browser"
                  ? "bg-amber-400 text-zinc-950"
                  : "text-zinc-400 hover:text-white"
              }`}
            >
              Selecionar Pasta (Navegador)
            </button>
            <button
              type="button"
              onClick={() => {
                setImportTab("local");
                setErrorMsg(null);
              }}
              className={`rounded-lg py-2 text-xs font-semibold transition ${
                importTab === "local"
                  ? "bg-amber-400 text-zinc-950"
                  : "text-zinc-400 hover:text-white"
              }`}
            >
              Caminho Local / Google Drive Desktop
            </button>
          </div>

          {importTab === "browser" ? (
            <form onSubmit={handleConfirmBrowserImport} className="space-y-4">
              <div className="rounded-xl border border-dashed border-amber-400/40 bg-amber-500/5 p-5 text-center">
                <label className="flex cursor-pointer flex-col items-center gap-2 text-xs text-amber-200">
                  <FolderSearch className="h-7 w-7 text-amber-400" />
                  <span className="font-semibold">
                    Clique para escolher sua pasta PMARIA existente
                  </span>
                  <span className="text-[11px] text-zinc-400">
                    Funciona com pastas do Google Drive Desktop, iCloud ou disco
                    local. Lê automaticamente todas as subpastas e arquivos
                    `.md`, `.txt`, `.json`, `.csv`, `.yaml`.
                  </span>
                  <input
                    type="file"
                    multiple
                    onChange={handleFolderSelect}
                    className="sr-only"
                    {...({
                      webkitdirectory: "",
                      directory: "",
                    } as Record<string, string>)}
                  />
                </label>
              </div>

              {stagedFiles.length > 0 && (
                <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs">
                  <p className="font-semibold text-emerald-300">
                    Pasta &ldquo;{stagedRootLabel}&rdquo; pronta: {stagedFiles.length}{" "}
                    arquivo(s) de instruções encontrados!
                  </p>
                  <ul className="mt-2 max-h-32 space-y-1 overflow-y-auto font-mono text-[10px] text-zinc-300">
                    {stagedFiles.slice(0, 20).map((f) => (
                      <li key={f.relativePath}>• {f.relativePath}</li>
                    ))}
                    {stagedFiles.length > 20 && (
                      <li className="text-zinc-400">
                        ... e mais {stagedFiles.length - 20} arquivo(s)
                      </li>
                    )}
                  </ul>
                </div>
              )}

              {errorMsg && (
                <p className="rounded-lg bg-red-500/15 px-3 py-2 text-xs text-red-300">
                  {errorMsg}
                </p>
              )}

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setImportModal(false)}
                  className="rounded-lg border border-white/10 px-4 py-2 text-xs text-zinc-300"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving || stagedFiles.length === 0}
                  className="rounded-lg bg-amber-400 px-4 py-2 text-xs font-bold text-zinc-950 disabled:opacity-40"
                >
                  {saving
                    ? "Lendo e indexando..."
                    : `Importar & Ler ${stagedFiles.length} Arquivo(s)`}
                </button>
              </div>
            </form>
          ) : (
            <form onSubmit={handleScanLocalPath} className="space-y-4">
              <div>
                <label className="mb-1 block text-xs text-zinc-300">
                  Caminho completo da pasta PMARIA (local ou Google Drive
                  sincronizado)
                </label>
                <input
                  required
                  autoFocus
                  value={localPath}
                  onChange={(e) => setLocalPath(e.target.value)}
                  placeholder="/Users/voce/Library/CloudStorage/GoogleDrive-.../Meu Drive/PMARIA"
                  className="w-full rounded-lg border border-white/10 bg-black/40 px-3 py-2 font-mono text-xs text-white outline-none focus:border-amber-400"
                />
                <p className="mt-1.5 text-[11px] text-zinc-500">
                  O servidor faz a leitura recursiva de todas as subpastas e
                  indexa automaticamente as instruções para o{" "}
                  <strong>@orquestrador</strong>.
                </p>
              </div>

              {errorMsg && (
                <p className="rounded-lg bg-red-500/15 px-3 py-2 text-xs text-red-300">
                  {errorMsg}
                </p>
              )}

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setImportModal(false)}
                  className="rounded-lg border border-white/10 px-4 py-2 text-xs text-zinc-300"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-lg bg-amber-400 px-4 py-2 text-xs font-bold text-zinc-950 disabled:opacity-40"
                >
                  {saving ? "Lendo instruções..." : "Ler Pasta PMARIA Agora"}
                </button>
              </div>
            </form>
          )}
        </div>
      </ModalDialog>

      {/* Add Single Document Modal */}
      <ModalDialog
        open={addModal}
        onClose={() => setAddModal(false)}
        title={`Adicionar Documento — ${activeKind === "PERSONAL" ? "PMARIA Pessoal" : "PMARIA da Empresa"}`}
        subtitle="Crie uma nota ou faça upload de arquivo (.md, .txt, .csv, .json) indexado automaticamente."
      >
        <form onSubmit={handleSaveDoc} className="space-y-4">
          <div className="rounded-xl border border-dashed border-white/15 bg-black/30 p-3">
            <label className="flex cursor-pointer items-center justify-center gap-2 text-xs text-emerald-300">
              <Upload className="h-4 w-4" />
              <span>Carregar arquivo local (.md, .txt, .csv, .json)</span>
              <input
                type="file"
                accept=".md,.txt,.csv,.json"
                onChange={handleSingleFileUpload}
                className="sr-only"
              />
            </label>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs text-zinc-300">Título</label>
              <input
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Ex.: Manual de Operações"
                className="w-full rounded-lg border border-white/10 bg-black/40 px-3 py-2 text-sm text-white outline-none focus:border-emerald-500"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-zinc-300">
                Pasta PMARIA
              </label>
              <select
                value={pmariaCode}
                onChange={(e) => setPmariaCode(e.target.value)}
                className="w-full rounded-lg border border-white/10 bg-black/40 px-3 py-2 text-sm text-white outline-none focus:border-emerald-500"
              >
                {activeFolders.map((f) => (
                  <option key={f.code} value={f.code}>
                    {f.folderName} ({f.title})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            {activeKind === "COMPANY" ? (
              <div>
                <label className="mb-1 block text-xs text-zinc-300">
                  Camada do Brain
                </label>
                <select
                  value={scope}
                  onChange={(e) =>
                    setScope(
                      e.target.value as "COMPANY" | "WORKSPACE" | "PROJECT"
                    )
                  }
                  className="w-full rounded-lg border border-white/10 bg-black/40 px-3 py-2 text-sm text-white outline-none focus:border-emerald-500"
                >
                  <option value="COMPANY">Company Brain (Toda a empresa)</option>
                  <option value="WORKSPACE">
                    Workspace Brain (Departamento)
                  </option>
                  <option value="PROJECT">Project Brain (Projeto)</option>
                </select>
              </div>
            ) : (
              <div>
                <label className="mb-1 block text-xs text-zinc-300">
                  Privacidade
                </label>
                <input
                  disabled
                  value="Privado — Apenas sua PMARIA Pessoal"
                  className="w-full rounded-lg border border-violet-500/30 bg-violet-500/10 px-3 py-2 text-xs text-violet-200"
                />
              </div>
            )}
            <div>
              <label className="mb-1 block text-xs text-zinc-300">
                Tags (separadas por vírgula)
              </label>
              <input
                value={tags}
                onChange={(e) => setTags(e.target.value)}
                placeholder="ex: instrucoes,metas,rotina"
                className="w-full rounded-lg border border-white/10 bg-black/40 px-3 py-2 text-sm text-white outline-none focus:border-emerald-500"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs text-zinc-300">
              Conteúdo / Instruções
            </label>
            <textarea
              required
              rows={6}
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder="Cole aqui o documento, SOP, instrução ou nota..."
              className="w-full rounded-lg border border-white/10 bg-black/40 px-3 py-2 text-sm text-white outline-none focus:border-emerald-500"
            />
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setAddModal(false)}
              className="rounded-lg border border-white/10 px-4 py-2 text-xs text-zinc-300"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-4 py-2 text-xs font-semibold text-zinc-950"
            >
              <Database className="h-3.5 w-3.5" />
              {saving ? "Indexando..." : "Salvar & Indexar"}
            </button>
          </div>
        </form>
      </ModalDialog>

      {/* Configure PMARIA Structure & Subfolders Modal */}
      <ModalDialog
        open={driveModal}
        onClose={() => setDriveModal(false)}
        title={`Configurar Pastas — ${activeKind === "PERSONAL" ? "PMARIA Pessoal" : "PMARIA da Empresa"}`}
        subtitle="Personalize os nomes das pastas PMARIA e o vínculo com o Google Drive."
      >
        <form onSubmit={handleSaveStructureConfig} className="space-y-4">
          <div>
            <label className="mb-1 block text-xs text-zinc-300">
              Nome desta Estrutura PMARIA
            </label>
            <input
              required
              value={structName}
              onChange={(e) => setStructName(e.target.value)}
              className="w-full rounded-lg border border-white/10 bg-black/40 px-3 py-2 text-xs text-white"
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs text-zinc-300">
                ID da Pasta Raiz (Google Drive)
              </label>
              <input
                value={driveId}
                onChange={(e) => setDriveId(e.target.value)}
                placeholder="Ex.: 1A2b3C4d5E..."
                className="w-full rounded-lg border border-white/10 bg-black/40 px-3 py-2 text-xs text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-zinc-300">
                URL do Drive ou Caminho Raiz
              </label>
              <input
                value={driveUrl}
                onChange={(e) => setDriveUrl(e.target.value)}
                placeholder="https://drive.google.com/drive/folders/..."
                className="w-full rounded-lg border border-white/10 bg-black/40 px-3 py-2 text-xs text-white"
              />
            </div>
          </div>

          <div className="space-y-2 border-t border-white/10 pt-3">
            <p className="text-xs font-semibold text-zinc-300">
              Personalizar Pastas PMARIA
            </p>
            {pmariaDraft.map((folder, idx) => (
              <div
                key={folder.code}
                className="grid grid-cols-12 items-center gap-2"
              >
                <span className="col-span-1 text-center font-mono text-xs font-bold text-emerald-400">
                  {folder.letter}
                </span>
                <input
                  value={folder.folderName}
                  onChange={(e) => {
                    const next = [...pmariaDraft];
                    next[idx] = { ...folder, folderName: e.target.value };
                    setPmariaDraft(next);
                  }}
                  className="col-span-5 rounded-lg border border-white/10 bg-black/40 px-2.5 py-1.5 font-mono text-xs text-white"
                />
                <input
                  value={folder.title}
                  onChange={(e) => {
                    const next = [...pmariaDraft];
                    next[idx] = { ...folder, title: e.target.value };
                    setPmariaDraft(next);
                  }}
                  className="col-span-6 rounded-lg border border-white/10 bg-black/40 px-2.5 py-1.5 text-xs text-zinc-200"
                />
              </div>
            ))}
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setDriveModal(false)}
              className="rounded-lg border border-white/10 px-4 py-2 text-xs text-zinc-300"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-emerald-500 px-4 py-2 text-xs font-semibold text-zinc-950"
            >
              {saving ? "Salvando..." : "Salvar Estrutura"}
            </button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
