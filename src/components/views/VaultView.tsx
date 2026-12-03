"use client";

import { useState } from "react";
import {
  Eye,
  KeyRound,
  Lock,
  Plus,
  ShieldAlert,
  Trash2,
} from "lucide-react";
import type { BootstrapData } from "@/types/mudaos";
import { ModalDialog } from "@/components/ui/ModalDialog";

interface VaultViewProps {
  data: BootstrapData;
  onRefresh: () => Promise<void>;
}

const LLM_PROVIDERS = [
  { key: "openrouter", label: "OpenRouter (LLMs Gratuitas :free & Pagas)" },
  { key: "groq", label: "Groq (Llama 3.3 / DeepSeek Free Tier)" },
  { key: "google", label: "Google AI / Gemini (Flash Free & Pro)" },
  { key: "ollama", label: "Ollama Local (URL: http://localhost:11434/v1)" },
  { key: "openai", label: "OpenAI (GPT-4o / GPT-4o mini / o3-mini)" },
  { key: "anthropic", label: "Anthropic (Claude 3.7 Sonnet / Haiku)" },
  { key: "xai", label: "xAI (Grok 3 / Grok 3 Mini)" },
];

export function VaultView({ data, onRefresh }: VaultViewProps) {
  const [createOpen, setCreateOpen] = useState(false);
  const [revealSecretId, setRevealSecretId] = useState<string | null>(null);
  const [justification, setJustification] = useState("");
  const [revealedValue, setRevealedValue] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [name, setName] = useState("");
  const [category, setCategory] = useState<
    "LLM_PROVIDER" | "APP_OAUTH" | "WEBHOOK" | "MCP" | "CORPORATE"
  >("LLM_PROVIDER");
  const [providerKey, setProviderKey] = useState("openrouter");
  const [plainValue, setPlainValue] = useState("");
  const [createNote, setCreateNote] = useState("");

  const isAdmin =
    data.membership.role === "OWNER" || data.membership.role === "ADMIN";

  async function handleSaveSecret(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const res = await fetch("/api/vault", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "create",
          name,
          category,
          providerKey: category === "LLM_PROVIDER" ? providerKey : providerKey || null,
          plainValue,
          justification: createNote || "Cadastro no Cofre AES-256-GCM",
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error);
      setName("");
      setPlainValue("");
      setCreateNote("");
      setCreateOpen(false);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao salvar.");
    } finally {
      setSaving(false);
    }
  }

  async function handleReveal(e: React.FormEvent) {
    e.preventDefault();
    if (!revealSecretId) return;
    setSaving(true);
    setError(null);
    try {
      const res = await fetch("/api/vault", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "reveal",
          secretId: revealSecretId,
          justification,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error);
      setRevealedValue(json.plainValue);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Falha na abertura.");
    } finally {
      setSaving(false);
    }
  }

  async function handleRevoke(id: string) {
    await fetch(`/api/vault?id=${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
    await onRefresh();
  }

  return (
    <div className="h-full overflow-y-auto p-6">
      <div className="mx-auto max-w-6xl space-y-6">
        <header className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-medium text-emerald-300">
              <Lock className="h-3 w-3" />
              Criptografia AES-256-GCM · Isolado por Empresa
            </div>
            <h1 className="mt-2 text-xl font-bold text-white">
              Cofre de Segredos & Chaves de LLMs
            </h1>
            <p className="mt-1 text-xs text-zinc-400">
              Guarde chaves de API de{" "}
              <strong>LLMs Gratuitas e Pagas</strong> (OpenRouter, Groq, Gemini,
              Ollama, OpenAI, Claude, Grok) e tokens de Apps/MCP. Aberturas
              exigem justificativa gravada na <strong>Auditoria</strong>.
            </p>
          </div>
          {isAdmin && (
            <button
              type="button"
              onClick={() => {
                setError(null);
                setCreateOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-4 py-2 text-xs font-semibold text-zinc-950 transition hover:bg-emerald-400"
            >
              <Plus className="h-4 w-4" />
              Guardar Nova Chave / Segredo
            </button>
          )}
        </header>

        {/* Quick LLM Provider Status Strip */}
        <section className="rounded-2xl border border-white/8 bg-[#0f131b] p-4">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
            Status dos Provedores de IA no Cofre (BYOK)
          </h2>
          <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            {LLM_PROVIDERS.map((p) => {
              const configured = data.vaultSecrets.some(
                (s) => s.category === "LLM_PROVIDER" && s.providerKey === p.key
              );
              return (
                <button
                  key={p.key}
                  type="button"
                  disabled={!isAdmin}
                  onClick={() => {
                    setCategory("LLM_PROVIDER");
                    setProviderKey(p.key);
                    setName(`API Key — ${p.label.split(" (")[0]}`);
                    setCreateOpen(true);
                  }}
                  className={`rounded-xl border p-3 text-left transition ${
                    configured
                      ? "border-emerald-500/40 bg-emerald-500/10"
                      : "border-white/8 bg-black/30 hover:border-white/20"
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-xs font-semibold text-white">
                      {p.key}
                    </span>
                    <span
                      className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                        configured
                          ? "bg-emerald-500/20 text-emerald-300"
                          : "bg-white/6 text-zinc-400"
                      }`}
                    >
                      {configured ? "ATIVO" : "DEMO"}
                    </span>
                  </div>
                  <p className="mt-1 truncate text-[11px] text-zinc-400">
                    {p.label}
                  </p>
                </button>
              );
            })}
          </div>
        </section>

        {/* Secrets Table */}
        <div
          tabIndex={0}
          role="region"
          aria-label="Tabela de segredos criptografados no Cofre"
          className="table-wrapper"
        >
          <table>
            <thead>
              <tr>
                <th scope="col">Nome & Identificador</th>
                <th scope="col">Categoria</th>
                <th scope="col">Provedor</th>
                <th scope="col">Valor Mascarado</th>
                <th scope="col">Última Rotação</th>
                <th scope="col">Ações Auditadas</th>
              </tr>
            </thead>
            <tbody>
              {data.vaultSecrets.map((s) => (
                <tr key={s.id}>
                  <td>
                    <div className="flex items-center gap-2">
                      <KeyRound className="h-3.5 w-3.5 text-emerald-400" />
                      <div>
                        <p className="font-medium text-white">{s.name}</p>
                        <p className="font-mono text-[10px] text-zinc-500">
                          {s.keySlug}
                        </p>
                      </div>
                    </div>
                  </td>
                  <td>
                    <span className="rounded bg-white/8 px-2 py-0.5 text-[10px] font-medium text-zinc-300">
                      {s.category}
                    </span>
                  </td>
                  <td className="font-mono text-xs text-zinc-400">
                    {s.providerKey || "—"}
                  </td>
                  <td className="font-mono text-xs text-emerald-300">
                    {s.maskedPreview}
                  </td>
                  <td className="text-xs text-zinc-400">
                    {new Date(s.lastRotatedAt).toLocaleString("pt-BR")}
                  </td>
                  <td>
                    {isAdmin ? (
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setRevealSecretId(s.id);
                            setJustification("");
                            setRevealedValue(null);
                            setError(null);
                          }}
                          className="inline-flex items-center gap-1 rounded-lg border border-amber-500/35 bg-amber-500/10 px-2.5 py-1 text-[11px] font-medium text-amber-300 hover:bg-amber-500/20"
                        >
                          <Eye className="h-3 w-3" />
                          Abrir c/ Justificativa
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRevoke(s.id)}
                          aria-label="Revogar segredo"
                          className="rounded-lg p-1.5 text-zinc-500 hover:bg-red-500/15 hover:text-red-300"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ) : (
                      <span className="text-[11px] text-zinc-500">
                        Restrito a Admin
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Create / Rotate Secret Modal */}
      <ModalDialog
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Guardar Segredo no Cofre (AES-256-GCM)"
        subtitle="O valor é criptografado imediatamente no servidor e nunca trafega em texto claro."
      >
        <form onSubmit={handleSaveSecret} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs text-zinc-300">
                Categoria
              </label>
              <select
                value={category}
                onChange={(e) =>
                  setCategory(
                    e.target.value as
                      | "LLM_PROVIDER"
                      | "APP_OAUTH"
                      | "WEBHOOK"
                      | "MCP"
                      | "CORPORATE"
                  )
                }
                className="w-full rounded-lg border border-white/10 bg-black/40 px-3 py-2 text-xs text-white"
              >
                <option value="LLM_PROVIDER">Chave de Provedor LLM</option>
                <option value="APP_OAUTH">Token OAuth / API de App</option>
                <option value="MCP">Credencial Servidor MCP</option>
                <option value="WEBHOOK">Signing Secret / Webhook</option>
                <option value="CORPORATE">Segredo Corporativo</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs text-zinc-300">
                Provedor
              </label>
              {category === "LLM_PROVIDER" ? (
                <select
                  value={providerKey}
                  onChange={(e) => setProviderKey(e.target.value)}
                  className="w-full rounded-lg border border-white/10 bg-black/40 px-3 py-2 text-xs text-white"
                >
                  {LLM_PROVIDERS.map((p) => (
                    <option key={p.key} value={p.key}>
                      {p.label}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  value={providerKey}
                  onChange={(e) => setProviderKey(e.target.value)}
                  placeholder="ex: google-drive, slack, hubspot"
                  className="w-full rounded-lg border border-white/10 bg-black/40 px-3 py-2 text-xs text-white"
                />
              )}
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs text-zinc-300">
              Nome do Segredo
            </label>
            <input
              required
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ex.: OpenRouter Free Produção"
              className="w-full rounded-lg border border-white/10 bg-black/40 px-3 py-2 text-sm text-white"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs text-zinc-300">
              Valor Secreto (API Key, Token ou URL Ollama)
            </label>
            <input
              required
              type="password"
              value={plainValue}
              onChange={(e) => setPlainValue(e.target.value)}
              placeholder="sk-... ou http://localhost:11434/v1"
              className="w-full rounded-lg border border-white/10 bg-black/40 px-3 py-2 font-mono text-sm text-white"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs text-zinc-300">
              Nota de Auditoria
            </label>
            <input
              value={createNote}
              onChange={(e) => setCreateNote(e.target.value)}
              placeholder="Motivo do cadastro ou rotação"
              className="w-full rounded-lg border border-white/10 bg-black/40 px-3 py-2 text-xs text-white"
            />
          </div>

          {error && (
            <p className="rounded-lg bg-red-500/15 px-3 py-2 text-xs text-red-300">
              {error}
            </p>
          )}

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setCreateOpen(false)}
              className="rounded-lg border border-white/10 px-4 py-2 text-xs text-zinc-300"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-emerald-500 px-4 py-2 text-xs font-semibold text-zinc-950"
            >
              {saving ? "Criptografando..." : "Criptografar & Salvar"}
            </button>
          </div>
        </form>
      </ModalDialog>

      {/* Break-Glass Audited Reveal Modal */}
      <ModalDialog
        open={Boolean(revealSecretId)}
        onClose={() => {
          setRevealSecretId(null);
          setRevealedValue(null);
        }}
        title="Abertura Auditada de Segredo (Break-Glass)"
        subtitle="Inspirado na governança corporativa: exige justificativa formal gravada como evento CRITICAL na Auditoria."
      >
        <form onSubmit={handleReveal} className="space-y-4">
          <div className="flex items-start gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
            <span>
              Esta ação ficará registrada permanentemente em{" "}
              <strong>Auditoria & Créditos</strong> com seu nome, data/hora e
              justificativa.
            </span>
          </div>

          {!revealedValue ? (
            <>
              <div>
                <label className="mb-1 block text-xs text-zinc-300">
                  Justificativa formal (mínimo 8 caracteres)
                </label>
                <textarea
                  required
                  minLength={8}
                  autoFocus
                  rows={3}
                  value={justification}
                  onChange={(e) => setJustification(e.target.value)}
                  placeholder="Ex.: Conferência para rotação programada da credencial do Google Drive PMARIA."
                  className="w-full rounded-lg border border-white/10 bg-black/40 px-3 py-2 text-sm text-white"
                />
              </div>
              {error && (
                <p className="rounded-lg bg-red-500/15 px-3 py-2 text-xs text-red-300">
                  {error}
                </p>
              )}
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setRevealSecretId(null)}
                  className="rounded-lg border border-white/10 px-4 py-2 text-xs text-zinc-300"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-lg bg-amber-500 px-4 py-2 text-xs font-semibold text-zinc-950"
                >
                  {saving ? "Registrando auditoria..." : "Registrar & Revelar"}
                </button>
              </div>
            </>
          ) : (
            <div className="space-y-3">
              <p className="text-xs text-emerald-300">
                Evento CRITICAL gravado na Auditoria. Valor descriptografado:
              </p>
              <div className="break-all rounded-xl border border-emerald-500/30 bg-black/60 p-3 font-mono text-xs text-emerald-200">
                {revealedValue}
              </div>
            </div>
          )}
        </form>
      </ModalDialog>
    </div>
  );
}
