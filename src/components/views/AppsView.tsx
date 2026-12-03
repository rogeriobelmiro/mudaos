"use client";

import { useState } from "react";
import {
  CheckCircle2,
  Plug,
  Plus,
  Shield,
  Trash2,
  Wrench,
} from "lucide-react";
import type { BootstrapData } from "@/types/mudaos";
import { ModalDialog } from "@/components/ui/ModalDialog";

interface AppsViewProps {
  data: BootstrapData;
  onRefresh: () => Promise<void>;
}

export function AppsView({ data, onRefresh }: AppsViewProps) {
  const [connectModal, setConnectModal] = useState(false);
  const [saving, setSaving] = useState(false);

  const [providerKey, setProviderKey] = useState(
    data.appsCatalog[0]?.providerKey ?? "google-drive"
  );
  const [name, setName] = useState(data.appsCatalog[0]?.name ?? "");
  const [permissionMode, setPermissionMode] = useState<
    "READ_ONLY" | "ACTION_WITH_APPROVAL" | "FULL_AUTO"
  >("ACTION_WITH_APPROVAL");
  const [status, setStatus] = useState<"CONNECTED" | "SANDBOX">("CONNECTED");
  const [vaultSecretId, setVaultSecretId] = useState("");
  const [endpointOrFolder, setEndpointOrFolder] = useState("");

  function openCatalogItem(key: string) {
    const found = data.appsCatalog.find((c) => c.providerKey === key);
    setProviderKey(key);
    setName(found?.name ?? key);
    setConnectModal(true);
  }

  async function handleConnect(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      await fetch("/api/apps", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          providerKey,
          name,
          permissionMode,
          status,
          vaultSecretId: vaultSecretId || null,
          endpointOrFolder,
        }),
      });
      setConnectModal(false);
      setEndpointOrFolder("");
      await onRefresh();
    } finally {
      setSaving(false);
    }
  }

  async function handleRemove(id: string) {
    await fetch(`/api/apps?id=${encodeURIComponent(id)}`, { method: "DELETE" });
    await onRefresh();
  }

  return (
    <div className="h-full overflow-y-auto p-6">
      <div className="mx-auto max-w-6xl space-y-6">
        <header className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-1.5 rounded-full border border-sky-500/30 bg-sky-500/10 px-2.5 py-0.5 text-[11px] font-medium text-sky-300">
              <Plug className="h-3 w-3" />
              Ferramentas de Terceiros, Webhooks & Servidores MCP
            </div>
            <h1 className="mt-2 text-xl font-bold text-white">
              Apps & Conectores dos Agentes
            </h1>
            <p className="mt-1 text-xs text-zinc-400">
              Conecte sistemas externos usando credenciais do{" "}
              <strong>Cofre AES-256</strong> e defina se os agentes têm{" "}
              <strong>Leitura Livre</strong> ou{" "}
              <strong>Escrita com Aprovação</strong>.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setConnectModal(true)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-4 py-2 text-xs font-semibold text-zinc-950 transition hover:bg-emerald-400"
          >
            <Plus className="h-4 w-4" />
            Conectar Novo App / MCP
          </button>
        </header>

        {/* Built-in MudaOS MCP Server Banner (OpenMausBot pattern) */}
        <section className="rounded-2xl border border-sky-500/30 bg-sky-500/[0.08] p-4 text-xs">
          <p className="font-semibold text-sky-300">
            Servidor MCP Nativo do MudaOS (JSON-RPC 2.0)
          </p>
          <p className="mt-1 text-zinc-300">
            Conecte clientes externos (Claude Desktop, Cursor, n8n ou scripts)
            ao seu time de agentes via{" "}
            <code className="rounded bg-black/35 px-1.5 py-0.5 font-mono text-emerald-300">
              POST /api/mcp
            </code>{" "}
            usando um token da categoria <strong>MCP</strong> salvo no{" "}
            <strong>Cofre (AES-256)</strong>. Barreira de segurança ativa:
            clientes MCP externos podem listar agentes, consultar o Brain e
            disparar missões, mas nunca podem auto-aprovar Approval Cards.
          </p>
        </section>

        {/* Connected Apps */}
        <section className="space-y-3">
          <h2 className="text-sm font-semibold text-white">
            Apps Conectados na Empresa ({data.apps.length})
          </h2>
          <div className="grid gap-4 md:grid-cols-2">
            {data.apps.map((app) => {
              let tools: Array<{ name: string; label: string; access: string }> =
                [];
              try {
                tools = JSON.parse(app.toolsJson);
              } catch {
                tools = [];
              }
              return (
                <article
                  key={app.id}
                  className="rounded-2xl border border-white/8 bg-[#0f131b] p-5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <span
                          className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[10px] font-bold ${
                            app.status === "CONNECTED"
                              ? "bg-emerald-500/20 text-emerald-300"
                              : "bg-amber-500/20 text-amber-300"
                          }`}
                        >
                          <CheckCircle2 className="h-3 w-3" />
                          {app.status}
                        </span>
                        <span className="rounded bg-white/8 px-2 py-0.5 text-[10px] text-zinc-400">
                          {app.category}
                        </span>
                      </div>
                      <h3 className="mt-2 text-sm font-semibold text-white">
                        {app.name}
                      </h3>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleRemove(app.id)}
                      aria-label="Desconectar app"
                      className="rounded p-1 text-zinc-500 hover:bg-red-500/15 hover:text-red-300"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  <div className="mt-3 flex items-center gap-1.5 text-[11px] text-sky-300">
                    <Shield className="h-3.5 w-3.5" />
                    Permissão: <strong>{app.permissionMode}</strong>
                  </div>

                  {tools.length > 0 && (
                    <div className="mt-3 space-y-1.5 rounded-xl bg-black/35 p-3">
                      <p className="flex items-center gap-1 text-[10px] font-semibold uppercase text-zinc-500">
                        <Wrench className="h-3 w-3" />
                        Ferramentas expostas para Agentes
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {tools.map((t) => (
                          <span
                            key={t.name}
                            className={`rounded-md px-2 py-0.5 text-[10px] ${
                              t.access === "READ"
                                ? "bg-emerald-500/12 text-emerald-300"
                                : "bg-amber-500/12 text-amber-300"
                            }`}
                          >
                            {t.label} ({t.access})
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        </section>

        {/* Catalog */}
        <section className="space-y-3">
          <h2 className="text-sm font-semibold text-zinc-300">
            Catálogo de Integrações Nativas & MCP
          </h2>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {data.appsCatalog.map((item) => (
              <div
                key={item.providerKey}
                className="flex flex-col justify-between rounded-2xl border border-white/8 bg-[#0c1017] p-4"
              >
                <div>
                  <span className="rounded bg-white/6 px-2 py-0.5 text-[10px] text-zinc-400">
                    {item.category}
                  </span>
                  <h3 className="mt-2 text-sm font-semibold text-white">
                    {item.name}
                  </h3>
                  <p className="mt-1 text-xs text-zinc-400">
                    {item.description}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => openCatalogItem(item.providerKey)}
                  className="mt-4 w-full rounded-lg border border-white/12 bg-white/5 py-1.5 text-xs font-medium text-zinc-200 transition hover:border-emerald-500/40 hover:bg-emerald-500/10 hover:text-emerald-300"
                >
                  Configurar Conexão
                </button>
              </div>
            ))}
          </div>
        </section>
      </div>

      <ModalDialog
        open={connectModal}
        onClose={() => setConnectModal(false)}
        title="Conectar App / Servidor MCP"
        subtitle="Vincule uma credencial criptografada do Cofre e defina a política de acesso dos agentes."
      >
        <form onSubmit={handleConnect} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs text-zinc-300">
                Conector / Provedor
              </label>
              <select
                value={providerKey}
                onChange={(e) => {
                  setProviderKey(e.target.value);
                  const found = data.appsCatalog.find(
                    (c) => c.providerKey === e.target.value
                  );
                  if (found) setName(found.name);
                }}
                className="w-full rounded-lg border border-white/10 bg-black/40 px-3 py-2 text-xs text-white"
              >
                {data.appsCatalog.map((c) => (
                  <option key={c.providerKey} value={c.providerKey}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs text-zinc-300">
                Nome da Conexão
              </label>
              <input
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full rounded-lg border border-white/10 bg-black/40 px-3 py-2 text-xs text-white"
              />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs text-zinc-300">
                Política de Permissão
              </label>
              <select
                value={permissionMode}
                onChange={(e) =>
                  setPermissionMode(
                    e.target.value as
                      | "READ_ONLY"
                      | "ACTION_WITH_APPROVAL"
                      | "FULL_AUTO"
                  )
                }
                className="w-full rounded-lg border border-white/10 bg-black/40 px-3 py-2 text-xs text-white"
              >
                <option value="READ_ONLY">Somente Leitura (Seguro)</option>
                <option value="ACTION_WITH_APPROVAL">
                  Leitura Livre + Escrita com Aprovação
                </option>
                <option value="FULL_AUTO">Autonomia Total (Escrita Auto)</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs text-zinc-300">
                Credencial no Cofre (AES-256)
              </label>
              <select
                value={vaultSecretId}
                onChange={(e) => setVaultSecretId(e.target.value)}
                className="w-full rounded-lg border border-white/10 bg-black/40 px-3 py-2 text-xs text-white"
              >
                <option value="">Sem segredo (Modo Sandbox)</option>
                {data.vaultSecrets.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.maskedPreview})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs text-zinc-300">
                Endpoint / URL MCP / ID Pasta (opcional)
              </label>
              <input
                value={endpointOrFolder}
                onChange={(e) => setEndpointOrFolder(e.target.value)}
                placeholder="https://... ou ID da pasta"
                className="w-full rounded-lg border border-white/10 bg-black/40 px-3 py-2 text-xs text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-zinc-300">Status</label>
              <select
                value={status}
                onChange={(e) =>
                  setStatus(e.target.value as "CONNECTED" | "SANDBOX")
                }
                className="w-full rounded-lg border border-white/10 bg-black/40 px-3 py-2 text-xs text-white"
              >
                <option value="CONNECTED">Conectado (Ativo)</option>
                <option value="SANDBOX">Sandbox (Testes)</option>
              </select>
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setConnectModal(false)}
              className="rounded-lg border border-white/10 px-4 py-2 text-xs text-zinc-300"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-emerald-500 px-4 py-2 text-xs font-semibold text-zinc-950"
            >
              {saving ? "Conectando..." : "Salvar Conexão"}
            </button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
