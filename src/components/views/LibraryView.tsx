"use client";

import { useState } from "react";
import { BookOpen, Plus, Share2, Trash2 } from "lucide-react";
import type { BootstrapData } from "@/types/mudaos";
import { ModalDialog } from "@/components/ui/ModalDialog";

interface LibraryViewProps {
  data: BootstrapData;
  onRefresh: () => Promise<void>;
}

export function LibraryView({ data, onRefresh }: LibraryViewProps) {
  const [modalOpen, setModalOpen] = useState(false);
  const [kindFilter, setKindFilter] = useState("ALL");
  const [saving, setSaving] = useState(false);

  const [kind, setKind] = useState<"SKILL" | "PLAYBOOK" | "ROUTINE_TEMPLATE" | "AGENT_TEMPLATE">("SKILL");
  const [title, setTitle] = useState("");
  const [summary, setSummary] = useState("");
  const [content, setContent] = useState("");
  const [tags, setTags] = useState("");
  const [visibility, setVisibility] = useState<"PRIVATE" | "TEAM" | "COMPANY">("COMPANY");
  const [teamId, setTeamId] = useState("");

  const filtered = data.libraryItems.filter((item) =>
    kindFilter === "ALL" ? true : item.kind === kindFilter
  );

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      await fetch("/api/library", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind,
          title,
          summary,
          content,
          tags,
          visibility,
          teamId: teamId || null,
        }),
      });
      setTitle("");
      setSummary("");
      setContent("");
      setTags("");
      setModalOpen(false);
      await onRefresh();
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(id: string) {
    await fetch(`/api/library?id=${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
    await onRefresh();
  }

  return (
    <div className="h-full overflow-y-auto p-6">
      <div className="mx-auto max-w-6xl space-y-6">
        <header className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/30 bg-amber-500/10 px-2.5 py-0.5 text-[11px] font-medium text-amber-300">
              <Share2 className="h-3 w-3" />
              Compartilhamento entre Colaboradores e Equipes
            </div>
            <h1 className="mt-2 text-xl font-bold text-white">
              Biblioteca da Equipe (Skills, Habilidades & Rotinas)
            </h1>
            <p className="mt-1 text-xs text-zinc-400">
              Padronize habilidades, playbooks e rotinas para que todo o time da{" "}
              <strong className="text-zinc-200">{data.organization.name}</strong>{" "}
              reutilize no Chat e nos Agentes Autônomos com 1 clique.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setModalOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-4 py-2 text-xs font-semibold text-zinc-950 transition hover:bg-emerald-400"
          >
            <Plus className="h-4 w-4" />
            Publicar Skill / Rotina
          </button>
        </header>

        <div className="flex flex-wrap gap-2">
          {[
            { id: "ALL", label: "Tudo" },
            { id: "SKILL", label: "Skills / Habilidades" },
            { id: "PLAYBOOK", label: "Playbooks" },
            { id: "ROUTINE_TEMPLATE", label: "Rotinas" },
            { id: "AGENT_TEMPLATE", label: "Templates de Agente" },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setKindFilter(tab.id)}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                kindFilter === tab.id
                  ? "bg-emerald-500 text-zinc-950"
                  : "bg-white/5 text-zinc-400 hover:text-white"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <section className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {filtered.map((item) => (
            <article
              key={item.id}
              className="flex flex-col justify-between rounded-2xl border border-white/8 bg-[#0f131b] p-5"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div className="flex flex-wrap gap-1.5 text-[10px]">
                    <span className="rounded bg-amber-500/15 px-2 py-0.5 font-bold text-amber-300">
                      {item.kind}
                    </span>
                    <span className="rounded bg-emerald-500/15 px-2 py-0.5 text-emerald-300">
                      {item.visibility}
                    </span>
                    {item.team && (
                      <span className="rounded bg-white/8 px-2 py-0.5 text-zinc-300">
                        {item.team.name}
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDelete(item.id)}
                    aria-label="Excluir item"
                    className="rounded p-1 text-zinc-500 hover:bg-red-500/15 hover:text-red-300"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>

                <h2 className="mt-3 flex items-center gap-2 text-sm font-semibold text-white">
                  <BookOpen className="h-4 w-4 shrink-0 text-amber-400" />
                  {item.title}
                </h2>
                <p className="mt-1.5 text-xs text-zinc-400">{item.summary}</p>
                <pre className="mt-3 max-h-28 overflow-y-auto whitespace-pre-wrap rounded-xl bg-black/40 p-2.5 text-[11px] text-zinc-300">
                  {item.content}
                </pre>
              </div>

              <div className="mt-3 flex items-center justify-between border-t border-white/8 pt-2.5 text-[11px] text-zinc-500">
                <span>Usado {item.usageCount}x pela equipe</span>
                <span className="font-mono text-[10px]">/{item.slug}</span>
              </div>
            </article>
          ))}
        </section>
      </div>

      <ModalDialog
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Publicar na Biblioteca da Equipe"
        subtitle="Crie uma Skill, Playbook ou Rotina compartilhável com seu time ou toda a empresa."
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs text-zinc-300">Tipo</label>
              <select
                value={kind}
                onChange={(e) =>
                  setKind(
                    e.target.value as
                      | "SKILL"
                      | "PLAYBOOK"
                      | "ROUTINE_TEMPLATE"
                      | "AGENT_TEMPLATE"
                  )
                }
                className="w-full rounded-lg border border-white/10 bg-black/40 px-3 py-2 text-xs text-white"
              >
                <option value="SKILL">Skill / Habilidade</option>
                <option value="PLAYBOOK">Playbook Operacional</option>
                <option value="ROUTINE_TEMPLATE">Template de Rotina</option>
                <option value="AGENT_TEMPLATE">Template de Agente</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs text-zinc-300">
                Compartilhamento
              </label>
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={visibility}
                  onChange={(e) =>
                    setVisibility(e.target.value as "PRIVATE" | "TEAM" | "COMPANY")
                  }
                  className="rounded-lg border border-white/10 bg-black/40 px-2 py-2 text-xs text-white"
                >
                  <option value="COMPANY">Toda Empresa</option>
                  <option value="TEAM">Apenas Equipe</option>
                  <option value="PRIVATE">Privado</option>
                </select>
                <select
                  value={teamId}
                  onChange={(e) => setTeamId(e.target.value)}
                  className="rounded-lg border border-white/10 bg-black/40 px-2 py-2 text-xs text-white"
                >
                  <option value="">Sem time</option>
                  {data.teams.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs text-zinc-300">Título</label>
            <input
              required
              autoFocus
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Ex.: Checklist de Revisão Jurídica de Contratos"
              className="w-full rounded-lg border border-white/10 bg-black/40 px-3 py-2 text-sm text-white"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs text-zinc-300">Resumo</label>
            <input
              required
              value={summary}
              onChange={(e) => setSummary(e.target.value)}
              placeholder="Breve descrição de quando a equipe deve aplicar."
              className="w-full rounded-lg border border-white/10 bg-black/40 px-3 py-2 text-xs text-white"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs text-zinc-300">
              Instruções / Conteúdo Reutilizável
            </label>
            <textarea
              required
              rows={5}
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder="Passo a passo, regras de conformidade, tom de voz ou formato de saída..."
              className="w-full rounded-lg border border-white/10 bg-black/40 px-3 py-2 text-xs text-white"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs text-zinc-300">Tags</label>
            <input
              value={tags}
              onChange={(e) => setTags(e.target.value)}
              placeholder="juridico,contratos,padrao"
              className="w-full rounded-lg border border-white/10 bg-black/40 px-3 py-2 text-xs text-white"
            />
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="rounded-lg border border-white/10 px-4 py-2 text-xs text-zinc-300"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-emerald-500 px-4 py-2 text-xs font-semibold text-zinc-950"
            >
              {saving ? "Publicando..." : "Publicar na Biblioteca"}
            </button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
