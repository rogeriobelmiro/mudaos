"use client";

import { useState } from "react";
import {
  Bot,
  Building2,
  FolderGit2,
  KeyRound,
  Lock,
  ShieldCheck,
  Sparkles,
  Workflow,
} from "lucide-react";
import { ThemeToggle } from "@/components/ui/ThemeToggle";

interface AuthViewProps {
  onSuccess: () => void;
}

export function AuthView({ onSuccess }: AuthViewProps) {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Login state
  const [email, setEmail] = useState("admin@mudalabs.com");
  const [password, setPassword] = useState("mudaos123");

  // Register company state
  const [name, setName] = useState("");
  const [companyName, setCompanyName] = useState("");
  const [cnpj, setCnpj] = useState("");
  const [industry, setIndustry] = useState("Tecnologia & Serviços");

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const endpoint =
        mode === "login" ? "/api/auth/login" : "/api/auth/register";
      const payload =
        mode === "login"
          ? { email, password }
          : { name, email, password, companyName, cnpj, industry };

      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Falha na autenticação.");
      onSuccess();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro inesperado.");
    } finally {
      setLoading(false);
    }
  }

  async function handleQuickDemo() {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: "admin@mudalabs.com",
          password: "mudaos123",
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      onSuccess();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro no acesso demo.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="relative flex min-h-dvh flex-col justify-center overflow-hidden bg-[#090b10] px-4 py-10">
      <div className="fixed top-4 right-4 z-20">
        <ThemeToggle variant="compact" />
      </div>
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top_left,rgba(16,185,129,0.14),transparent_48%),radial-gradient(ellipse_at_bottom_right,rgba(59,130,246,0.12),transparent_48%)]" />

      <div className="relative mx-auto grid w-full max-w-5xl gap-8 lg:grid-cols-12 lg:items-center">
        {/* Left Hero */}
        <section className="space-y-6 lg:col-span-6">
          <div className="inline-flex items-center gap-2 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-xs font-medium text-emerald-300">
            <Sparkles className="h-3.5 w-3.5" />
            Enterprise AI Operating System · Multi-Tenant SaaS
          </div>

          <div className="space-y-3">
            <h1 className="text-4xl font-bold tracking-tight text-white sm:text-5xl">
              Muda<span className="text-emerald-400">OS</span>
            </h1>
            <p className="text-base leading-relaxed text-zinc-400">
              Cada empresa com o seu próprio Sistema Operacional de IA:
              arquivos privados no seu{" "}
              <span className="text-zinc-200">Google Drive (PMARIA)</span>,{" "}
              <span className="text-zinc-200">Agentes Autônomos</span> com LLMs
              gratuitas e pagas, Apps, Fluxos, Biblioteca de equipe, Cofre
              AES-256 e Auditoria completa.
            </p>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            {[
              {
                icon: Bot,
                title: "Agentes Gratuitos + Pagos",
                desc: "OpenRouter Free, Groq, Ollama, OpenAI, Claude, Grok e Gemini.",
              },
              {
                icon: FolderGit2,
                title: "Drive PMARIA (BYOS)",
                desc: "Arquivos na nuvem da própria empresa sincronizados ao Brain.",
              },
              {
                icon: Workflow,
                title: "Apps, Fluxos & Vigias",
                desc: "Conectores, MCP, rotinas 24/7 e aprovação humana na escrita.",
              },
              {
                icon: ShieldCheck,
                title: "Cofre AES-256 & Auditoria",
                desc: "Segredos criptografados e trilha auditável com justificativa.",
              },
            ].map((item) => (
              <div
                key={item.title}
                className="rounded-xl border border-white/8 bg-[#0f131b]/90 p-3.5"
              >
                <item.icon className="mb-2 h-4 w-4 text-emerald-400" />
                <p className="text-sm font-medium text-white">{item.title}</p>
                <p className="mt-0.5 text-xs text-zinc-400">{item.desc}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Right Auth Card */}
        <section className="rounded-2xl border border-white/10 bg-[#0f131b]/95 p-6 shadow-2xl backdrop-blur lg:col-span-6">
          <div className="mb-5 grid grid-cols-2 rounded-xl bg-black/40 p-1">
            <button
              type="button"
              onClick={() => {
                setMode("login");
                setError(null);
              }}
              className={`rounded-lg py-2 text-xs font-semibold transition ${
                mode === "login"
                  ? "bg-emerald-500 text-zinc-950"
                  : "text-zinc-400 hover:text-white"
              }`}
            >
              Entrar no MudaOS
            </button>
            <button
              type="button"
              onClick={() => {
                setMode("register");
                setError(null);
              }}
              className={`rounded-lg py-2 text-xs font-semibold transition ${
                mode === "register"
                  ? "bg-emerald-500 text-zinc-950"
                  : "text-zinc-400 hover:text-white"
              }`}
            >
              Criar MudaOS da Empresa
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === "register" && (
              <>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-zinc-300">
                      Nome da Empresa
                    </label>
                    <div className="relative">
                      <Building2 className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-zinc-500" />
                      <input
                        required
                        value={companyName}
                        onChange={(e) => setCompanyName(e.target.value)}
                        placeholder="Ex.: Acme Industrial"
                        className="w-full rounded-lg border border-white/10 bg-black/40 py-2 pr-3 pl-9 text-sm text-white outline-none focus:border-emerald-500"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-zinc-300">
                      CNPJ (opcional)
                    </label>
                    <input
                      value={cnpj}
                      onChange={(e) => setCnpj(e.target.value)}
                      placeholder="00.000.000/0001-00"
                      className="w-full rounded-lg border border-white/10 bg-black/40 px-3 py-2 text-sm text-white outline-none focus:border-emerald-500"
                    />
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-zinc-300">
                      Seu Nome (Admin / Sócio)
                    </label>
                    <input
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Seu nome completo"
                      className="w-full rounded-lg border border-white/10 bg-black/40 px-3 py-2 text-sm text-white outline-none focus:border-emerald-500"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-zinc-300">
                      Segmento
                    </label>
                    <input
                      value={industry}
                      onChange={(e) => setIndustry(e.target.value)}
                      placeholder="Ex.: SaaS, Varejo, Indústria"
                      className="w-full rounded-lg border border-white/10 bg-black/40 px-3 py-2 text-sm text-white outline-none focus:border-emerald-500"
                    />
                  </div>
                </div>
              </>
            )}

            <div>
              <label className="mb-1 block text-xs font-medium text-zinc-300">
                E-mail corporativo
              </label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="voce@suaempresa.com.br"
                className="w-full rounded-lg border border-white/10 bg-black/40 px-3 py-2 text-sm text-white outline-none focus:border-emerald-500"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-zinc-300">
                Senha
              </label>
              <div className="relative">
                <Lock className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-zinc-500" />
                <input
                  type="password"
                  required
                  minLength={4}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full rounded-lg border border-white/10 bg-black/40 py-2 pr-3 pl-9 text-sm text-white outline-none focus:border-emerald-500"
                />
              </div>
            </div>

            {error && (
              <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-300">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-xl bg-emerald-500 py-2.5 text-sm font-semibold text-zinc-950 transition hover:bg-emerald-400 disabled:opacity-50"
            >
              {loading
                ? "Provisionando ambiente..."
                : mode === "login"
                ? "Acessar MudaOS"
                : "Provisionar MudaOS Isolado (5.000 créditos grátis)"}
            </button>
          </form>

          {mode === "login" && (
            <div className="mt-4 rounded-xl border border-white/8 bg-black/30 p-3.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs text-zinc-300">
                  <KeyRound className="h-3.5 w-3.5 text-emerald-400" />
                  <span>
                    Ambiente Demo pronto: <strong>Muda Labs</strong>
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleQuickDemo}
                  disabled={loading}
                  className="rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-3 py-1 text-xs font-medium text-emerald-300 transition hover:bg-emerald-500/25"
                >
                  Entrar em 1 clique
                </button>
              </div>
              <p className="mt-1.5 font-mono text-[11px] text-zinc-500">
                admin@mudalabs.com · mudaos123
              </p>
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
