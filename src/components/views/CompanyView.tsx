"use client";

import { useState } from "react";
import { Building2, Coins, Plus, UserPlus, Users } from "lucide-react";
import type { BootstrapData } from "@/types/mudaos";
import { ModalDialog } from "@/components/ui/ModalDialog";
import { ThemeToggle } from "@/components/ui/ThemeToggle";

interface CompanyViewProps {
  data: BootstrapData;
  onRefresh: () => Promise<void>;
}

export function CompanyView({ data, onRefresh }: CompanyViewProps) {
  const [teamModal, setTeamModal] = useState(false);
  const [memberModal, setMemberModal] = useState(false);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  // Company form
  const [compName, setCompName] = useState(data.organization.name);
  const [cnpj, setCnpj] = useState(data.organization.cnpj ?? "");
  const [industry, setIndustry] = useState(data.organization.industry);
  const [privacyPolicy, setPrivacyPolicy] = useState(
    data.organization.privacyPolicy
  );

  // Team form
  const [tName, setTName] = useState("");
  const [tDesc, setTDesc] = useState("");

  // Member form
  const [mName, setMName] = useState("");
  const [mEmail, setMEmail] = useState("");
  const [mJob, setMJob] = useState("");
  const [mRole, setMRole] = useState<"ADMIN" | "MANAGER" | "MEMBER" | "VIEWER">("MEMBER");
  const [mTeamId, setMTeamId] = useState(data.teams[0]?.id ?? "");
  const [mCap, setMCap] = useState(2000);

  const isAdmin =
    data.membership.role === "OWNER" || data.membership.role === "ADMIN";

  async function saveCompany(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setMsg(null);
    try {
      await fetch("/api/organization", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "update_company",
          name: compName,
          cnpj,
          industry,
          privacyPolicy,
        }),
      });
      setMsg("Dados da empresa atualizados e registrados na Auditoria.");
      await onRefresh();
    } finally {
      setSaving(false);
    }
  }

  async function createTeam(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      await fetch("/api/organization", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "create_team",
          name: tName,
          description: tDesc,
        }),
      });
      setTName("");
      setTDesc("");
      setTeamModal(false);
      await onRefresh();
    } finally {
      setSaving(false);
    }
  }

  async function addMember(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      await fetch("/api/organization", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "add_member",
          name: mName,
          email: mEmail,
          jobTitle: mJob,
          role: mRole,
          teamId: mTeamId || null,
          monthlyCreditCap: Number(mCap),
        }),
      });
      setMName("");
      setMEmail("");
      setMJob("");
      setMemberModal(false);
      await onRefresh();
    } finally {
      setSaving(false);
    }
  }

  async function topUpCredits() {
    await fetch("/api/organization", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "topup_credits",
        amount: 2500,
        note: "Recarga rápida de +2.500 créditos corporativos",
      }),
    });
    await onRefresh();
  }

  return (
    <div className="h-full overflow-y-auto p-6">
      <div className="mx-auto max-w-6xl space-y-6">
        <header className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-medium text-emerald-300">
              <Building2 className="h-3 w-3" />
              Tenant Isolado: /{data.organization.slug} · Plano{" "}
              {data.organization.plan}
            </div>
            <h1 className="mt-2 text-xl font-bold text-white">
              Empresa, Times & Colaboradores
            </h1>
            <p className="mt-1 text-xs text-zinc-400">
              Gerencie o cadastro da empresa, departamentos, colaboradores com
              RBAC e cotas de créditos para compartilhar Skills, Agentes e
              Rotinas.
            </p>
          </div>
          {isAdmin && (
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={topUpCredits}
                className="inline-flex items-center gap-1.5 rounded-xl border border-amber-500/35 bg-amber-500/10 px-3.5 py-2 text-xs font-medium text-amber-300 hover:bg-amber-500/20"
              >
                <Coins className="h-3.5 w-3.5" />
                +2.500 Créditos
              </button>
              <button
                type="button"
                onClick={() => setTeamModal(true)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-white/12 bg-white/5 px-3.5 py-2 text-xs font-medium text-zinc-200 hover:bg-white/10"
              >
                <Plus className="h-3.5 w-3.5" />
                Novo Time
              </button>
              <button
                type="button"
                onClick={() => setMemberModal(true)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-3.5 py-2 text-xs font-semibold text-zinc-950 hover:bg-emerald-400"
              >
                <UserPlus className="h-3.5 w-3.5" />
                Cadastrar Colaborador
              </button>
            </div>
          )}
        </header>

        {/* Appearance / Theme Preference Card */}
        <section className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-white/8 bg-[#0f131b] p-5">
          <div>
            <h2 className="text-sm font-semibold text-white">
              Aparência da Interface (Modo Claro / Escuro)
            </h2>
            <p className="mt-0.5 text-xs text-zinc-400">
              Siga automaticamente o tema do sistema operacional ou fixe o
              MudaOS em Modo Claro ou Modo Escuro.
            </p>
          </div>
          <ThemeToggle variant="full" />
        </section>

        {/* Company Profile Card */}
        <form
          onSubmit={saveCompany}
          className="space-y-4 rounded-2xl border border-white/8 bg-[#0f131b] p-5"
        >
          <h2 className="text-sm font-semibold text-white">
            Cadastro da Empresa & Política de Privacidade
          </h2>
          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs text-zinc-400">
                Razão Social / Nome
              </label>
              <input
                value={compName}
                onChange={(e) => setCompName(e.target.value)}
                disabled={!isAdmin}
                className="w-full rounded-lg border border-white/10 bg-black/40 px-3 py-2 text-sm text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-zinc-400">CNPJ</label>
              <input
                value={cnpj}
                onChange={(e) => setCnpj(e.target.value)}
                disabled={!isAdmin}
                className="w-full rounded-lg border border-white/10 bg-black/40 px-3 py-2 text-sm text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-zinc-400">
                Segmento
              </label>
              <input
                value={industry}
                onChange={(e) => setIndustry(e.target.value)}
                disabled={!isAdmin}
                className="w-full rounded-lg border border-white/10 bg-black/40 px-3 py-2 text-sm text-white"
              />
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs text-zinc-400">
              Política de Privacidade & Custódia de Dados (LGPD / BYOS)
            </label>
            <textarea
              rows={2}
              value={privacyPolicy}
              onChange={(e) => setPrivacyPolicy(e.target.value)}
              disabled={!isAdmin}
              className="w-full rounded-lg border border-white/10 bg-black/40 px-3 py-2 text-xs text-zinc-200"
            />
          </div>
          <div className="flex items-center justify-between">
            {msg ? (
              <span className="text-xs text-emerald-300">{msg}</span>
            ) : (
              <span className="text-xs text-zinc-500">
                Saldo atual: {data.organization.creditBalance.toLocaleString("pt-BR")}{" "}
                créditos
              </span>
            )}
            {isAdmin && (
              <button
                type="submit"
                disabled={saving}
                className="rounded-lg bg-white/10 px-4 py-1.5 text-xs font-semibold text-white hover:bg-white/15"
              >
                {saving ? "Salvando..." : "Salvar Cadastro"}
              </button>
            )}
          </div>
        </form>

        {/* Teams Grid */}
        <section className="space-y-3">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
            <Users className="h-4 w-4 text-emerald-400" />
            Times / Departamentos ({data.teams.length})
          </h2>
          <div className="grid gap-3 sm:grid-cols-3">
            {data.teams.map((t) => {
              const count = data.members.filter((m) => m.teamId === t.id).length;
              return (
                <div
                  key={t.id}
                  className="rounded-2xl border border-white/8 bg-[#0f131b] p-4"
                >
                  <div className="flex items-center justify-between">
                    <span
                      className="h-2.5 w-2.5 rounded-full"
                      style={{ backgroundColor: t.color }}
                    />
                    <span className="text-[11px] text-zinc-400">
                      {count} colaborador(es)
                    </span>
                  </div>
                  <p className="mt-2 text-sm font-semibold text-white">
                    {t.name}
                  </p>
                  <p className="mt-1 text-xs text-zinc-400">{t.description}</p>
                </div>
              );
            })}
          </div>
        </section>

        {/* Members Table */}
        <section className="space-y-3">
          <h2 className="text-sm font-semibold text-white">
            Colaboradores Cadastrados ({data.members.length})
          </h2>
          <div
            tabIndex={0}
            role="region"
            aria-label="Lista de colaboradores da empresa"
            className="table-wrapper"
          >
            <table>
              <thead>
                <tr>
                  <th scope="col">Colaborador</th>
                  <th scope="col">Cargo</th>
                  <th scope="col">Time</th>
                  <th scope="col">Papel (RBAC)</th>
                  <th scope="col">Consumo / Teto Mensal</th>
                </tr>
              </thead>
              <tbody>
                {data.members.map((m) => (
                  <tr key={m.id}>
                    <td>
                      <p className="font-medium text-white">{m.user.name}</p>
                      <p className="text-xs text-zinc-500">{m.user.email}</p>
                    </td>
                    <td className="text-xs text-zinc-300">{m.jobTitle}</td>
                    <td>
                      {m.team ? (
                        <span className="rounded bg-white/8 px-2 py-0.5 text-xs text-zinc-200">
                          {m.team.name}
                        </span>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td>
                      <span className="rounded bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                        {m.role}
                      </span>
                    </td>
                    <td className="font-mono text-xs text-zinc-300">
                      {m.creditsUsedThisMonth} /{" "}
                      {m.monthlyCreditCap ?? "Ilimitado"} cr.
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      {/* Team Modal */}
      <ModalDialog
        open={teamModal}
        onClose={() => setTeamModal(false)}
        title="Criar Time / Departamento"
        subtitle="Permite compartilhar Skills, Agentes e Rotinas entre colaboradores da mesma área."
      >
        <form onSubmit={createTeam} className="space-y-4">
          <div>
            <label className="mb-1 block text-xs text-zinc-300">
              Nome do Time
            </label>
            <input
              required
              autoFocus
              value={tName}
              onChange={(e) => setTName(e.target.value)}
              placeholder="Ex.: Financeiro & Jurídico"
              className="w-full rounded-lg border border-white/10 bg-black/40 px-3 py-2 text-sm text-white"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs text-zinc-300">Descrição</label>
            <input
              value={tDesc}
              onChange={(e) => setTDesc(e.target.value)}
              className="w-full rounded-lg border border-white/10 bg-black/40 px-3 py-2 text-xs text-white"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setTeamModal(false)}
              className="rounded-lg border border-white/10 px-4 py-2 text-xs text-zinc-300"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-emerald-500 px-4 py-2 text-xs font-semibold text-zinc-950"
            >
              Criar Time
            </button>
          </div>
        </form>
      </ModalDialog>

      {/* Member Modal */}
      <ModalDialog
        open={memberModal}
        onClose={() => setMemberModal(false)}
        title="Cadastrar Colaborador na Empresa"
        subtitle="Senha inicial padrão para novos usuários: mudaos123"
      >
        <form onSubmit={addMember} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs text-zinc-300">Nome</label>
              <input
                required
                autoFocus
                value={mName}
                onChange={(e) => setMName(e.target.value)}
                className="w-full rounded-lg border border-white/10 bg-black/40 px-3 py-2 text-sm text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-zinc-300">E-mail</label>
              <input
                required
                type="email"
                value={mEmail}
                onChange={(e) => setMEmail(e.target.value)}
                className="w-full rounded-lg border border-white/10 bg-black/40 px-3 py-2 text-sm text-white"
              />
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs text-zinc-300">Cargo</label>
              <input
                required
                value={mJob}
                onChange={(e) => setMJob(e.target.value)}
                placeholder="Ex.: Analista Comercial"
                className="w-full rounded-lg border border-white/10 bg-black/40 px-3 py-2 text-xs text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-zinc-300">Time</label>
              <select
                value={mTeamId}
                onChange={(e) => setMTeamId(e.target.value)}
                className="w-full rounded-lg border border-white/10 bg-black/40 px-3 py-2 text-xs text-white"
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
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs text-zinc-300">
                Papel (RBAC)
              </label>
              <select
                value={mRole}
                onChange={(e) =>
                  setMRole(
                    e.target.value as "ADMIN" | "MANAGER" | "MEMBER" | "VIEWER"
                  )
                }
                className="w-full rounded-lg border border-white/10 bg-black/40 px-3 py-2 text-xs text-white"
              >
                <option value="ADMIN">ADMIN (Acesso Cofre & Equipe)</option>
                <option value="MANAGER">MANAGER (Gestor de Área)</option>
                <option value="MEMBER">MEMBER (Operação & Agentes)</option>
                <option value="VIEWER">VIEWER (Somente Leitura)</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs text-zinc-300">
                Teto Mensal de Créditos
              </label>
              <input
                type="number"
                value={mCap}
                onChange={(e) => setMCap(Number(e.target.value))}
                className="w-full rounded-lg border border-white/10 bg-black/40 px-3 py-2 text-xs text-white"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setMemberModal(false)}
              className="rounded-lg border border-white/10 px-4 py-2 text-xs text-zinc-300"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-emerald-500 px-4 py-2 text-xs font-semibold text-zinc-950"
            >
              Adicionar Colaborador
            </button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
