"use client";

import { useState } from "react";
import { Coins, Download, ShieldCheck, Zap } from "lucide-react";
import type { BootstrapData } from "@/types/mudaos";

interface AuditViewProps {
  data: BootstrapData;
}

export function AuditView({ data }: AuditViewProps) {
  const [severityFilter, setSeverityFilter] = useState("ALL");

  const filteredLogs = data.auditLogs.filter((l) =>
    severityFilter === "ALL" ? true : l.severity === severityFilter
  );

  const freeRunsCount = data.creditTransactions.filter(
    (t) => t.modelTier === "FREE" || t.modelTier === "DEMO"
  ).length;
  const paidSpent = data.creditTransactions
    .filter((t) => t.amount < 0)
    .reduce((acc, t) => acc + Math.abs(t.amount), 0);

  return (
    <div className="h-full overflow-y-auto p-6">
      <div className="mx-auto max-w-6xl space-y-6">
        <header className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-medium text-emerald-300">
              <ShieldCheck className="h-3 w-3" />
              Governança Corporativa & Trilha Imutável
            </div>
            <h1 className="mt-2 text-xl font-bold text-white">
              Auditoria & Governança de Créditos
            </h1>
            <p className="mt-1 text-xs text-zinc-400">
              Rastreie cada abertura no Cofre, aprovação humana, execução de
              Agentes/Vigias e a economia gerada com LLMs Gratuitas vs. Pagas.
            </p>
          </div>
          <a
            href={`/api/audit?format=csv&severity=${severityFilter}`}
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/12 bg-white/5 px-4 py-2 text-xs font-semibold text-zinc-200 transition hover:bg-white/10"
          >
            <Download className="h-3.5 w-3.5" />
            Exportar Auditoria (CSV)
          </a>
        </header>

        {/* KPI Cards */}
        <section className="grid gap-3 sm:grid-cols-3">
          <div className="rounded-2xl border border-white/8 bg-[#0f131b] p-4">
            <div className="flex items-center gap-2 text-xs text-zinc-400">
              <Coins className="h-4 w-4 text-amber-400" />
              Saldo de Créditos da Empresa
            </div>
            <p className="mt-2 text-2xl font-bold text-white">
              {data.organization.creditBalance.toLocaleString("pt-BR")}
            </p>
            <p className="mt-1 text-[11px] text-zinc-500">
              Limite mensal do plano: {data.organization.monthlyCreditLimit.toLocaleString("pt-BR")}
            </p>
          </div>

          <div className="rounded-2xl border border-white/8 bg-[#0f131b] p-4">
            <div className="flex items-center gap-2 text-xs text-zinc-400">
              <Zap className="h-4 w-4 text-emerald-400" />
              Execuções Custo Zero (LLMs Gratuitas)
            </div>
            <p className="mt-2 text-2xl font-bold text-emerald-400">
              {freeRunsCount}
            </p>
            <p className="mt-1 text-[11px] text-zinc-500">
              OpenRouter Free, Groq, Gemini Flash, Ollama & Demo
            </p>
          </div>

          <div className="rounded-2xl border border-white/8 bg-[#0f131b] p-4">
            <div className="flex items-center gap-2 text-xs text-zinc-400">
              <ShieldCheck className="h-4 w-4 text-sky-400" />
              Créditos Consumidos (LLMs Pagas)
            </div>
            <p className="mt-2 text-2xl font-bold text-white">{paidSpent}</p>
            <p className="mt-1 text-[11px] text-zinc-500">
              {data.auditLogs.length} eventos auditados registrados
            </p>
          </div>
        </section>

        {/* Audit Logs */}
        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-white">
              Trilha de Auditoria ({filteredLogs.length})
            </h2>
            <div className="flex gap-1.5">
              {["ALL", "INFO", "SENSITIVE", "CRITICAL"].map((sev) => (
                <button
                  key={sev}
                  type="button"
                  onClick={() => setSeverityFilter(sev)}
                  className={`rounded-lg px-2.5 py-1 text-xs font-medium ${
                    severityFilter === sev
                      ? "bg-emerald-500 text-zinc-950"
                      : "bg-white/5 text-zinc-400 hover:text-white"
                  }`}
                >
                  {sev}
                </button>
              ))}
            </div>
          </div>

          <div
            tabIndex={0}
            role="region"
            aria-label="Tabela de trilha de auditoria"
            className="table-wrapper"
          >
            <table>
              <thead>
                <tr>
                  <th scope="col">Data/Hora</th>
                  <th scope="col">Ator</th>
                  <th scope="col">Ação</th>
                  <th scope="col">Recurso</th>
                  <th scope="col">Severidade</th>
                  <th scope="col">Justificativa / Detalhes</th>
                </tr>
              </thead>
              <tbody>
                {filteredLogs.map((log) => (
                  <tr key={log.id}>
                    <td className="whitespace-nowrap font-mono text-[11px] text-zinc-400">
                      {new Date(log.createdAt).toLocaleString("pt-BR")}
                    </td>
                    <td className="text-xs font-medium text-white">
                      {log.actorName}
                    </td>
                    <td className="font-mono text-xs text-emerald-300">
                      {log.action}
                    </td>
                    <td className="text-xs text-zinc-300">
                      {log.resourceType}
                    </td>
                    <td>
                      <span
                        className={`rounded px-2 py-0.5 text-[10px] font-bold ${
                          log.severity === "CRITICAL"
                            ? "bg-red-500/20 text-red-300"
                            : log.severity === "SENSITIVE"
                            ? "bg-amber-500/20 text-amber-300"
                            : "bg-white/8 text-zinc-300"
                        }`}
                      >
                        {log.severity}
                      </span>
                    </td>
                    <td className="max-w-xs truncate text-xs text-zinc-400">
                      {log.justification || log.metadataJson || "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* Credit Ledger */}
        <section className="space-y-3">
          <h2 className="text-sm font-semibold text-white">
            Extrato de Créditos (Gratuitas vs. Pagas)
          </h2>
          <div
            tabIndex={0}
            role="region"
            aria-label="Extrato de transações de créditos"
            className="table-wrapper"
          >
            <table>
              <thead>
                <tr>
                  <th scope="col">Data</th>
                  <th scope="col">Descrição</th>
                  <th scope="col">Modelo</th>
                  <th scope="col">Tier</th>
                  <th scope="col">Créditos</th>
                </tr>
              </thead>
              <tbody>
                {data.creditTransactions.map((tx) => (
                  <tr key={tx.id}>
                    <td className="whitespace-nowrap font-mono text-[11px] text-zinc-400">
                      {new Date(tx.createdAt).toLocaleString("pt-BR")}
                    </td>
                    <td className="text-xs text-zinc-200">{tx.description}</td>
                    <td className="font-mono text-xs text-zinc-400">
                      {tx.modelId || "—"}
                    </td>
                    <td>
                      <span
                        className={`rounded px-2 py-0.5 text-[10px] font-bold ${
                          tx.modelTier === "FREE"
                            ? "bg-emerald-500/20 text-emerald-300"
                            : tx.modelTier === "PAID"
                            ? "bg-amber-500/20 text-amber-300"
                            : "bg-sky-500/20 text-sky-300"
                        }`}
                      >
                        {tx.modelTier}
                      </span>
                    </td>
                    <td
                      className={`font-mono text-xs font-semibold ${
                        tx.amount > 0
                          ? "text-emerald-400"
                          : tx.amount < 0
                          ? "text-amber-300"
                          : "text-zinc-400"
                      }`}
                    >
                      {tx.amount > 0 ? `+${tx.amount}` : tx.amount}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  );
}
