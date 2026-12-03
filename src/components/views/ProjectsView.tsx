"use client";

import { useState } from "react";
import {
  ArrowRight,
  Bot,
  FolderKanban,
  Layers,
  MessageSquare,
  Plus,
} from "lucide-react";
import type { BootstrapData } from "@/types/mudaos";
import { ModalDialog } from "@/components/ui/ModalDialog";

interface ProjectsViewProps {
  data: BootstrapData;
  activeWorkspaceId: string;
  onSelectWorkspace: (id: string) => void;
  onOpenProjectInChat: (projectId: string) => void;
  onOpenAgentInChat: (agentId: string) => void;
  onOpenNewWorkspace: () => void;
  onRefresh: () => Promise<void>;
}

export function ProjectsView({
  data,
  activeWorkspaceId,
  onSelectWorkspace,
  onOpenProjectInChat,
  onOpenAgentInChat,
  onOpenNewWorkspace,
  onRefresh,
}: ProjectsViewProps) {
  const [projectModal, setProjectModal] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [pName, setPName] = useState("");
  const [pDesc, setPDesc] = useState("");
  const [pInst, setPInst] = useState("");
  const [pFolder, setPFolder] = useState("01_Projetos");

  const workspaceProjects = data.projects.filter(
    (p) => p.workspaceId === activeWorkspaceId
  );

  // Show ALL agents available to this workspace (workspace-specific first, then company-wide shared agents)
  const orderedAgents = [...data.agents].sort((a, b) => {
    const aLocal = a.workspaceId === activeWorkspaceId ? 0 : 1;
    const bLocal = b.workspaceId === activeWorkspaceId ? 0 : 1;
    return aLocal - bLocal;
  });

  async function createProject(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const res = await fetch("/api/workspaces", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: "project",
          workspaceId: activeWorkspaceId,
          name: pName.trim(),
          description: pDesc.trim(),
          instructions: pInst.trim(),
          pmariaFolder: pFolder,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Erro ao criar projeto.");
      setPName("");
      setPDesc("");
      setPInst("");
      setProjectModal(false);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao salvar projeto.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="h-full overflow-y-auto p-6">
      <div className="mx-auto max-w-6xl space-y-6">
        <header className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-xl font-bold text-white">
              Workspaces, Projetos & Agentes
            </h1>
            <p className="mt-1 text-xs text-zinc-400">
              Isole contextos por departamento, visualize todos os agentes
              disponíveis e conecte projetos às pastas PMARIA do Drive.
            </p>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={onOpenNewWorkspace}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/12 bg-white/5 px-3.5 py-2 text-xs font-medium text-zinc-200 transition hover:bg-white/10"
            >
              <Layers className="h-3.5 w-3.5" />
              Novo Workspace
            </button>
            <button
              type="button"
              onClick={() => {
                setError(null);
                setProjectModal(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-3.5 py-2 text-xs font-semibold text-zinc-950 transition hover:bg-emerald-400"
            >
              <Plus className="h-3.5 w-3.5" />
              Novo Projeto
            </button>
          </div>
        </header>

        {/* Workspaces Strip */}
        <section className="grid gap-3 sm:grid-cols-3">
          {data.workspaces.map((ws) => {
            const count = data.projects.filter(
              (p) => p.workspaceId === ws.id
            ).length;
            const active = ws.id === activeWorkspaceId;
            return (
              <button
                key={ws.id}
                type="button"
                onClick={() => onSelectWorkspace(ws.id)}
                className={`rounded-2xl border p-4 text-left transition ${
                  active
                    ? "border-emerald-500/50 bg-emerald-500/10"
                    : "border-white/8 bg-[#0f131b] hover:border-white/20"
                }`}
              >
                <div className="flex items-center justify-between">
                  <span
                    className="h-2.5 w-2.5 rounded-full"
                    style={{ backgroundColor: ws.color }}
                  />
                  <span className="text-[11px] text-zinc-400">
                    {count} {count === 1 ? "projeto" : "projetos"}
                  </span>
                </div>
                <p className="mt-2 text-sm font-semibold text-white">
                  {ws.name}
                </p>
                <p className="mt-1 line-clamp-2 text-xs text-zinc-400">
                  {ws.description || "Ambiente operacional dedicado."}
                </p>
              </button>
            );
          })}
        </section>

        {/* All Agents Available in Workspace */}
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-zinc-200">
              <Bot className="h-4 w-4 text-violet-400" />
              Todos os Agentes Disponíveis no Workspace ({orderedAgents.length})
            </h2>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {orderedAgents.map((agent) => {
              const model = data.modelCatalog.find(
                (m) => m.id === agent.primaryModelId
              );
              const isFree = model?.tier === "FREE";
              const isDedicated = agent.workspaceId === activeWorkspaceId;
              return (
                <article
                  key={agent.id}
                  className="flex flex-col justify-between rounded-2xl border border-white/8 bg-[#0f131b] p-4"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="rounded bg-white/8 px-1.5 py-0.5 font-mono text-[10px] text-emerald-300">
                        @{agent.handle}
                      </span>
                      <span
                        className={`rounded px-1.5 py-0.5 text-[9px] font-bold ${
                          isFree
                            ? "bg-emerald-500/15 text-emerald-300"
                            : "bg-amber-500/15 text-amber-300"
                        }`}
                      >
                        {isFree ? "GRÁTIS" : "PAGO"}
                      </span>
                    </div>
                    <h3 className="mt-2 text-xs font-semibold text-white">
                      {agent.name}
                    </h3>
                    <p className="mt-0.5 line-clamp-2 text-[11px] text-zinc-400">
                      {agent.role}
                    </p>
                    <p className="mt-2 text-[10px] text-zinc-500">
                      {isDedicated
                        ? "Dedicado a este Workspace"
                        : "Compartilhado na Empresa"}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onOpenAgentInChat(agent.id)}
                    className="mt-3 inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-white/5 py-1.5 text-[11px] font-medium text-emerald-300 transition hover:bg-emerald-500/15"
                  >
                    <MessageSquare className="h-3 w-3" />
                    Conversar agora
                  </button>
                </article>
              );
            })}
          </div>
        </section>

        {/* Projects Grid */}
        <section className="space-y-3">
          <h2 className="text-sm font-semibold text-zinc-300">
            Projetos no Workspace Selecionado ({workspaceProjects.length})
          </h2>
          {workspaceProjects.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-white/12 p-8 text-center text-xs text-zinc-500">
              Nenhum projeto criado neste workspace. Clique em{" "}
              <strong className="text-zinc-300">Novo Projeto</strong> para
              começar.
            </div>
          ) : (
            <div className="grid gap-4 md:grid-cols-2">
              {workspaceProjects.map((proj) => {
                const docsCount = data.brainEntries.filter(
                  (b) => b.projectId === proj.id
                ).length;
                return (
                  <article
                    key={proj.id}
                    className="flex flex-col justify-between rounded-2xl border border-white/8 bg-[#0f131b] p-5"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 rounded-md bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                          <FolderKanban className="h-3 w-3" />
                          {proj.pmariaFolder}
                        </span>
                        <span className="text-[11px] text-zinc-500">
                          {docsCount} doc(s) no Brain
                        </span>
                      </div>
                      <h3 className="mt-3 text-base font-semibold text-white">
                        {proj.name}
                      </h3>
                      <p className="mt-1 text-xs leading-relaxed text-zinc-400">
                        {proj.description || "Sem descrição adicional."}
                      </p>
                      {proj.instructions && (
                        <div className="mt-3 rounded-xl bg-black/30 p-3 text-[11px] text-zinc-300">
                          <span className="font-semibold text-zinc-400">
                            Instruções do projeto:{" "}
                          </span>
                          {proj.instructions}
                        </div>
                      )}
                    </div>

                    <div className="mt-4 flex justify-end border-t border-white/8 pt-3">
                      <button
                        type="button"
                        onClick={() => onOpenProjectInChat(proj.id)}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-white/5 px-3 py-1.5 text-xs font-medium text-emerald-300 transition hover:bg-emerald-500/15"
                      >
                        Abrir no Chat com Contexto
                        <ArrowRight className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* Create Project Modal */}
      <ModalDialog
        open={projectModal}
        onClose={() => setProjectModal(false)}
        title="Novo Projeto"
        subtitle="Vincule um projeto ao workspace atual e à estrutura PMARIA do Drive."
      >
        <form onSubmit={createProject} className="space-y-4">
          <div>
            <label className="mb-1 block text-xs text-zinc-300">
              Nome do Projeto
            </label>
            <input
              required
              minLength={2}
              autoFocus
              value={pName}
              onChange={(e) => setPName(e.target.value)}
              placeholder="Ex.: Lançamento Produto X"
              className="w-full rounded-lg border border-white/10 bg-black/40 px-3 py-2 text-sm text-white outline-none focus:border-emerald-500"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs text-zinc-300">
              Pasta PMARIA no Drive
            </label>
            <select
              value={pFolder}
              onChange={(e) => setPFolder(e.target.value)}
              className="w-full rounded-lg border border-white/10 bg-black/40 px-3 py-2 text-sm text-white outline-none focus:border-emerald-500"
            >
              {data.pmariaFolders.map((f) => (
                <option key={f.code} value={f.folderName}>
                  {f.folderName} — {f.title}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs text-zinc-300">Descrição</label>
            <textarea
              rows={2}
              value={pDesc}
              onChange={(e) => setPDesc(e.target.value)}
              className="w-full rounded-lg border border-white/10 bg-black/40 px-3 py-2 text-sm text-white outline-none focus:border-emerald-500"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs text-zinc-300">
              Diretrizes / System Prompt do Projeto
            </label>
            <textarea
              rows={3}
              value={pInst}
              onChange={(e) => setPInst(e.target.value)}
              placeholder="Ex.: Sempre considerar a margem mínima de 35% e tom consultivo."
              className="w-full rounded-lg border border-white/10 bg-black/40 px-3 py-2 text-sm text-white outline-none focus:border-emerald-500"
            />
          </div>

          {error && (
            <p className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-300">
              {error}
            </p>
          )}

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setProjectModal(false)}
              className="rounded-lg border border-white/10 px-4 py-2 text-xs text-zinc-300"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-emerald-500 px-4 py-2 text-xs font-semibold text-zinc-950"
            >
              {saving ? "Salvando..." : "Criar Projeto"}
            </button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
