import { useCallback, useEffect, useState } from "react";
import { Building2, CreditCard, KeyRound, LogOut, RefreshCw, Settings, ShieldCheck, UserPlus, Users } from "lucide-react";
import { serverFetch } from "@/lib/relay-server";

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  role: "SUPER_ADMIN" | "ADMIN" | "MEMBER";
  tenantId: string;
  createdAt: string;
  lastLoginAt: string | null;
}

export interface TenantSubscriptionView {
  tenantId: string;
  tenantName: string;
  plan: "Starter" | "Pro" | "Enterprise";
  status: "trial" | "active" | "past_due" | "canceled";
  provider: "hotmart" | "manual";
  hotmartSubscriberCode?: string;
  hotmartTransaction?: string;
  buyerEmail?: string;
  priceCents: number;
  currentPeriodEnd: string;
  updatedAt: string;
}

export interface SaasOverview {
  config: {
    hotmartEnabled: boolean;
    hotmartHottokConfigured: boolean;
    hotmartHottokMasked: string;
    hotmartProductId: string;
    hotmartCheckoutUrl: string;
    trialDays: number;
    plans: { Starter: number; Pro: number; Enterprise: number };
    cloudServerUrl?: string;
    localAgentUrl?: string;
  };
  subscriptions: TenantSubscriptionView[];
  users: AuthUser[];
}

const TOKEN_KEY = "mudaos_auth_token";

export function getStoredAuthToken(): string {
  try {
    return localStorage.getItem(TOKEN_KEY) ?? "";
  } catch {
    return "";
  }
}

export function setStoredAuthToken(token: string): void {
  try {
    if (token) {
      localStorage.setItem(TOKEN_KEY, token);
    } else {
      localStorage.removeItem(TOKEN_KEY);
      void serverFetch("/api/mudaos/auth/logout", { method: "POST" }).catch(() => {});
    }
  } catch {
    // ignore
  }
}

export function MudaOSAuthScreen({
  onAuthenticated,
}: {
  onAuthenticated: (user: AuthUser, subscription: TenantSubscriptionView | null) => void;
}) {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [companyName, setCompanyName] = useState("");
  const [name, setName] = useState("");
  const [plan, setPlan] = useState<"Starter" | "Pro" | "Enterprise">("Pro");
  const [captchaQuestion, setCaptchaQuestion] = useState("Carregando...");
  const [captchaToken, setCaptchaToken] = useState("");
  const [captchaAnswer, setCaptchaAnswer] = useState("");
  const [backendUnavailable, setBackendUnavailable] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadCaptcha = useCallback(async () => {
    try {
      const res = await serverFetch("/api/mudaos/auth/captcha");
      const contentType = res.headers.get("content-type") ?? "";
      if (!contentType.includes("application/json")) {
        setCaptchaQuestion("Backend não conectado");
        setCaptchaToken("");
        setCaptchaAnswer("");
        setBackendUnavailable(true);
        return;
      }
      const data = (await res.json()) as { question?: string; captchaToken?: string; error?: string };
      if (!res.ok || !data.question || !data.captchaToken) {
        setCaptchaQuestion("Erro ao carregar captcha");
        setCaptchaToken("");
        setCaptchaAnswer("");
        setError(data.error ?? `Falha ao carregar captcha (HTTP ${res.status}).`);
        return;
      }
      setBackendUnavailable(false);
      setCaptchaQuestion(data.question);
      setCaptchaToken(data.captchaToken);
      setCaptchaAnswer("");
    } catch {
      setCaptchaQuestion("Erro ao carregar captcha");
      setCaptchaToken("");
      setBackendUnavailable(true);
      setError("Não foi possível contatar o servidor do MudaOS (rede/CORS). Verifique VITE_API_BASE_URL e a origem servida.");
    }
  }, []);

  useEffect(() => {
    void loadCaptcha();
  }, [loadCaptcha]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const endpoint = mode === "login" ? "/api/mudaos/auth/login" : "/api/mudaos/auth/register";
      const payload =
        mode === "login"
          ? { email, password, captchaToken, captchaAnswer }
          : { companyName, name, email, password, plan, captchaToken, captchaAnswer };
      const res = await serverFetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const contentType = res.headers.get("content-type") ?? "";
      if (!contentType.includes("application/json")) {
        setBackendUnavailable(true);
        setError("Servidor backend do MudaOS indisponível. Verifique a variável VITE_API_BASE_URL na Vercel e se o servidor Node está online.");
        return;
      }
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Falha na autenticação.");
        await loadCaptcha();
        return;
      }
      setStoredAuthToken(data.token ?? "");
      onAuthenticated(data.user, data.subscription ?? null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro de conexão.");
      await loadCaptcha();
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-[75vh] items-center justify-center p-6">
      <div className="w-full max-w-md rounded-2xl border border-hairline bg-card p-6 shadow-xl">
        <div className="mb-5 flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-accent/15 text-accent-text">
            <ShieldCheck className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-lg font-semibold text-ink">MudaOS SaaS</h2>
            <p className="text-xs text-ink-secondary">Acesso seguro com criptografia e verificação</p>
          </div>
        </div>

        <div className="mb-4 grid grid-cols-2 gap-1.5 rounded-xl border border-hairline bg-inset p-1">
          <button
            type="button"
            onClick={() => {
              setMode("login");
              setError(null);
            }}
            className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-medium transition ${
              mode === "login" ? "bg-raised text-ink shadow-sm" : "text-ink-secondary hover:text-ink"
            }`}
          >
            <KeyRound className="h-3.5 w-3.5" />
            Entrar
          </button>
          <button
            type="button"
            onClick={() => {
              setMode("register");
              setError(null);
            }}
            className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-medium transition ${
              mode === "register" ? "bg-raised text-ink shadow-sm" : "text-ink-secondary hover:text-ink"
            }`}
          >
            <UserPlus className="h-3.5 w-3.5" />
            Cadastrar Empresa
          </button>
        </div>

        {error && (
          <div className="mb-4 rounded-xl border border-danger/30 bg-danger/10 px-3 py-2 text-xs text-danger">
            {error}
          </div>
        )}

        {backendUnavailable && (
          <div className="mb-4 rounded-xl border border-warning/30 bg-warning/10 px-3 py-2.5 text-xs text-warning">
            API do MudaOS não respondeu JSON nesta origem. Em produção (Vercel), configure a variável{" "}
            <code className="font-mono">VITE_API_BASE_URL</code> apontando para o servidor Node.js 24h (VPS/Railway/Render) e faça um novo Redeploy.
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3">
          {mode === "register" && (
            <>
              <div>
                <label className="mb-1 block text-xs font-medium text-ink-secondary">Nome da Empresa</label>
                <input
                  type="text"
                  required
                  value={companyName}
                  onChange={(e) => setCompanyName(e.target.value)}
                  placeholder="Ex: Acme Tecnologia Ltda"
                  className="w-full rounded-xl border border-hairline bg-inset px-3 py-2 text-sm text-ink outline-none focus:border-focus transition"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-ink-secondary">Seu Nome</label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Nome completo"
                    className="w-full rounded-xl border border-hairline bg-inset px-3 py-2 text-sm text-ink outline-none focus:border-focus transition"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-ink-secondary">Plano</label>
                  <select
                    value={plan}
                    onChange={(e) => setPlan(e.target.value as "Starter" | "Pro" | "Enterprise")}
                    className="w-full rounded-xl border border-hairline bg-inset px-3 py-2 text-sm text-ink outline-none focus:border-focus transition"
                  >
                    <option value="Starter">Starter</option>
                    <option value="Pro">Pro</option>
                    <option value="Enterprise">Enterprise</option>
                  </select>
                </div>
              </div>
            </>
          )}

          <div>
            <label className="mb-1 block text-xs font-medium text-ink-secondary">E-mail</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="voce@empresa.com.br"
              className="w-full rounded-xl border border-hairline bg-inset px-3 py-2 text-sm text-ink outline-none focus:border-focus transition"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-ink-secondary">Senha</label>
            <input
              type="password"
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className="w-full rounded-xl border border-hairline bg-inset px-3 py-2 text-sm text-ink outline-none focus:border-focus transition"
            />
          </div>

          <div className="rounded-xl border border-hairline bg-inset p-3">
            <div className="mb-1.5 flex items-center justify-between">
              <span className="text-xs font-medium text-ink">Verificação de Segurança: {captchaQuestion}</span>
              <button
                type="button"
                onClick={() => void loadCaptcha()}
                className="text-xs text-ink-secondary hover:text-ink transition"
                title="Gerar nova soma"
              >
                <RefreshCw className="h-3.5 w-3.5" />
              </button>
            </div>
            <input
              type="number"
              required
              value={captchaAnswer}
              onChange={(e) => setCaptchaAnswer(e.target.value)}
              placeholder="Digite o resultado da soma"
              className="w-full rounded-xl border border-hairline bg-card px-3 py-1.5 text-sm text-ink outline-none focus:border-focus transition"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full cursor-pointer rounded-xl bg-accent px-4 py-2.5 text-sm font-medium text-accent-ink transition hover:opacity-90 active:opacity-80 disabled:opacity-50"
          >
            {loading ? "Processando..." : mode === "login" ? "Entrar no MudaOS" : "Criar Conta e Iniciar Trial"}
          </button>
        </form>
      </div>
    </div>
  );
}

export function MudaOSSaasSettingsPanel() {
  const [overview, setOverview] = useState<SaasOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [hotmartEnabled, setHotmartEnabled] = useState(false);
  const [hotmartHottok, setHotmartHottok] = useState("");
  const [hotmartProductId, setHotmartProductId] = useState("");
  const [hotmartCheckoutUrl, setHotmartCheckoutUrl] = useState("");
  const [trialDays, setTrialDays] = useState(14);
  const [priceStarter, setPriceStarter] = useState(197);
  const [pricePro, setPricePro] = useState(497);
  const [priceEnterprise, setPriceEnterprise] = useState(1497);
  const [cloudServerUrl, setCloudServerUrl] = useState("");
  const [localAgentUrl, setLocalAgentUrl] = useState("http://localhost:8799");
  const [serverTestMsg, setServerTestMsg] = useState<string | null>(null);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await serverFetch("/api/mudaos/saas/overview", {
        headers: { Authorization: `Bearer ${getStoredAuthToken()}` },
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Erro ao carregar configurações SaaS.");
        return;
      }
      setOverview(data);
      setHotmartEnabled(Boolean(data.config?.hotmartEnabled));
      setHotmartProductId(data.config?.hotmartProductId ?? "");
      setHotmartCheckoutUrl(data.config?.hotmartCheckoutUrl ?? "");
      setTrialDays(data.config?.trialDays ?? 14);
      setPriceStarter(data.config?.plans?.Starter ?? 197);
      setPricePro(data.config?.plans?.Pro ?? 497);
      setPriceEnterprise(data.config?.plans?.Enterprise ?? 1497);
      setCloudServerUrl(data.config?.cloudServerUrl ?? "");
      setLocalAgentUrl(data.config?.localAgentUrl ?? "http://localhost:8799");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao carregar.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setNotice(null);
    setError(null);
    try {
      const res = await serverFetch("/api/mudaos/saas/config", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${getStoredAuthToken()}`,
        },
        body: JSON.stringify({
          hotmartEnabled,
          ...(hotmartHottok.trim() ? { hotmartHottok: hotmartHottok.trim() } : {}),
          hotmartProductId,
          hotmartCheckoutUrl,
          trialDays: Number(trialDays),
          cloudServerUrl,
          localAgentUrl,
          plans: {
            Starter: Number(priceStarter),
            Pro: Number(pricePro),
            Enterprise: Number(priceEnterprise),
          },
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Erro ao salvar configurações.");
        return;
      }
      setHotmartHottok("");
      setNotice("Configurações Hotmart e SaaS salvas com sucesso.");
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao salvar.");
    } finally {
      setSaving(false);
    }
  };

  const handleUpdateSubscription = async (
    tenantId: string,
    patch: { plan?: TenantSubscriptionView["plan"]; status?: TenantSubscriptionView["status"] },
  ) => {
    setNotice(null);
    setError(null);
    try {
      const res = await serverFetch(`/api/mudaos/saas/subscriptions/${encodeURIComponent(tenantId)}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${getStoredAuthToken()}`,
        },
        body: JSON.stringify(patch),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Erro ao atualizar assinatura.");
        return;
      }
      setNotice(`Assinatura atualizada para ${data.subscription?.plan} (${data.subscription?.status}).`);
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao atualizar.");
    }
  };

  if (loading) {
    return <div className="p-6 text-sm text-ink-secondary">Carregando painel Super-Admin...</div>;
  }

  return (
    <div className="space-y-6">
      {notice && (
        <div className="rounded-xl border border-success/30 bg-success/15 px-4 py-2.5 text-xs text-success">
          {notice}
        </div>
      )}
      {error && (
        <div className="rounded-xl border border-danger/30 bg-danger/10 px-4 py-2.5 text-xs text-danger">
          {error}
        </div>
      )}

      <form onSubmit={handleSaveConfig} className="rounded-2xl border border-hairline bg-card p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <CreditCard className="h-4 w-4 text-accent-text" />
            <h3 className="text-sm font-semibold text-ink">Integração Hotmart &amp; Planos SaaS</h3>
          </div>
          <label className="flex items-center gap-2 text-xs text-ink">
            <input
              type="checkbox"
              checked={hotmartEnabled}
              onChange={(e) => setHotmartEnabled(e.target.checked)}
            />
            Hotmart Ativa
          </label>
        </div>

        <div className="grid gap-3 md:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs text-ink-secondary">
              Hottok (Token Webhook) {overview?.config.hotmartHottokConfigured ? `• Atual: ${overview.config.hotmartHottokMasked}` : ""}
            </label>
            <input
              type="password"
              value={hotmartHottok}
              onChange={(e) => setHotmartHottok(e.target.value)}
              placeholder="Cole o Hottok da Hotmart para alterar"
              className="w-full rounded-xl border border-hairline bg-inset px-3 py-2 text-xs text-ink outline-none focus:border-focus transition"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs text-ink-secondary">ID do Produto Hotmart</label>
            <input
              type="text"
              value={hotmartProductId}
              onChange={(e) => setHotmartProductId(e.target.value)}
              placeholder="Ex: 4123456"
              className="w-full rounded-xl border border-hairline bg-inset px-3 py-2 text-xs text-ink outline-none focus:border-focus transition"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs text-ink-secondary">URL de Checkout Hotmart</label>
            <input
              type="url"
              value={hotmartCheckoutUrl}
              onChange={(e) => setHotmartCheckoutUrl(e.target.value)}
              placeholder="https://pay.hotmart.com/..."
              className="w-full rounded-xl border border-hairline bg-inset px-3 py-2 text-xs text-ink outline-none focus:border-focus transition"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs text-ink-secondary">Endpoint Webhook (copie na Hotmart)</label>
            <input
              type="text"
              readOnly
              value={`${typeof window !== "undefined" ? window.location.origin : ""}/api/mudaos/webhooks/hotmart`}
              className="w-full rounded-xl border border-hairline bg-inset px-3 py-2 text-xs text-ink-secondary"
            />
          </div>
        </div>

        <div className="grid gap-3 md:grid-cols-4">
          <div>
            <label className="mb-1 block text-xs text-ink-secondary">Dias de Trial</label>
            <input
              type="number"
              min={1}
              max={90}
              value={trialDays}
              onChange={(e) => setTrialDays(Number(e.target.value))}
              className="w-full rounded-xl border border-hairline bg-inset px-3 py-2 text-xs text-ink outline-none focus:border-focus transition"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs text-ink-secondary">Starter (R$/mês)</label>
            <input
              type="number"
              value={priceStarter}
              onChange={(e) => setPriceStarter(Number(e.target.value))}
              className="w-full rounded-xl border border-hairline bg-inset px-3 py-2 text-xs text-ink outline-none focus:border-focus transition"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs text-ink-secondary">Pro (R$/mês)</label>
            <input
              type="number"
              value={pricePro}
              onChange={(e) => setPricePro(Number(e.target.value))}
              className="w-full rounded-xl border border-hairline bg-inset px-3 py-2 text-xs text-ink outline-none focus:border-focus transition"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs text-ink-secondary">Enterprise (R$/mês)</label>
            <input
              type="number"
              value={priceEnterprise}
              onChange={(e) => setPriceEnterprise(Number(e.target.value))}
              className="w-full rounded-xl border border-hairline bg-inset px-3 py-2 text-xs text-ink outline-none focus:border-focus transition"
            />
          </div>
        </div>

        <div className="grid gap-3 md:grid-cols-2 border-t border-hairline pt-3">
          <div>
            <label className="mb-1 block text-xs text-ink-secondary">URL do Servidor 24h (Cloud / Produção)</label>
            <div className="flex gap-2">
              <input
                type="url"
                value={cloudServerUrl}
                onChange={(e) => setCloudServerUrl(e.target.value)}
                placeholder="https://api.seudominio.com.br"
                className="flex-1 rounded-xl border border-hairline bg-inset px-3 py-2 text-xs text-ink outline-none focus:border-focus transition"
              />
              <button
                type="button"
                onClick={async () => {
                  const res = await serverFetch("/api/mudaos/saas/test-server", {
                    method: "POST",
                    headers: {
                      "Content-Type": "application/json",
                      Authorization: `Bearer ${getStoredAuthToken()}`,
                    },
                    body: JSON.stringify({ url: cloudServerUrl }),
                  });
                  const d = await res.json();
                  setServerTestMsg(
                    d.ok ? `Servidor 24h online (${d.latencyMs}ms)` : `Servidor 24h offline: ${d.error ?? d.status}`,
                  );
                }}
                className="rounded-xl border border-hairline bg-control px-3 py-2 text-xs text-ink hover:bg-ink/[0.06] transition"
              >
                Testar
              </button>
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs text-ink-secondary">URL do Agente Local (Desktop / MausBot)</label>
            <div className="flex gap-2">
              <input
                type="url"
                value={localAgentUrl}
                onChange={(e) => setLocalAgentUrl(e.target.value)}
                placeholder="http://localhost:8799"
                className="flex-1 rounded-xl border border-hairline bg-inset px-3 py-2 text-xs text-ink outline-none focus:border-focus transition"
              />
              <button
                type="button"
                onClick={async () => {
                  const res = await serverFetch("/api/mudaos/saas/test-server", {
                    method: "POST",
                    headers: {
                      "Content-Type": "application/json",
                      Authorization: `Bearer ${getStoredAuthToken()}`,
                    },
                    body: JSON.stringify({ url: localAgentUrl }),
                  });
                  const d = await res.json();
                  setServerTestMsg(
                    d.ok ? `Agente Local online (${d.latencyMs}ms)` : `Agente Local offline: ${d.error ?? d.status}`,
                  );
                }}
                className="rounded-xl border border-hairline bg-control px-3 py-2 text-xs text-ink hover:bg-ink/[0.06] transition"
              >
                Testar
              </button>
            </div>
          </div>
        </div>
        {serverTestMsg && <div className="text-xs text-ink-secondary">{serverTestMsg}</div>}

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="cursor-pointer rounded-xl bg-accent px-4 py-2 text-xs font-medium text-accent-ink transition hover:opacity-90 active:opacity-80 disabled:opacity-50"
          >
            {saving ? "Salvando..." : "Salvar Configurações SaaS"}
          </button>
        </div>
      </form>

      <div className="rounded-2xl border border-hairline bg-card p-5 space-y-3">
        <div className="flex items-center gap-2">
          <Building2 className="h-4 w-4 text-accent-text" />
          <h3 className="text-sm font-semibold text-ink">
            Gestão de Assinaturas ({overview?.subscriptions.length ?? 0} empresas)
          </h3>
        </div>
        <div className="space-y-2">
          {(overview?.subscriptions ?? []).map((sub) => (
            <div
              key={sub.tenantId}
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-hairline bg-inset p-3"
            >
              <div>
                <div className="text-sm font-medium text-ink">{sub.tenantName}</div>
                <div className="text-xs text-ink-secondary">
                  ID: {sub.tenantId} • Provedor: {sub.provider} • Vencimento:{" "}
                  {new Date(sub.currentPeriodEnd).toLocaleDateString("pt-BR")}
                </div>
              </div>
              <div className="flex items-center gap-2">
                <select
                  value={sub.plan}
                  onChange={(e) =>
                    void handleUpdateSubscription(sub.tenantId, {
                      plan: e.target.value as TenantSubscriptionView["plan"],
                    })
                  }
                  className="rounded-xl border border-hairline bg-card px-2.5 py-1.5 text-xs text-ink outline-none focus:border-focus transition"
                >
                  <option value="Starter">Starter</option>
                  <option value="Pro">Pro</option>
                  <option value="Enterprise">Enterprise</option>
                </select>
                <select
                  value={sub.status}
                  onChange={(e) =>
                    void handleUpdateSubscription(sub.tenantId, {
                      status: e.target.value as TenantSubscriptionView["status"],
                    })
                  }
                  className="rounded-xl border border-hairline bg-card px-2.5 py-1.5 text-xs text-ink outline-none focus:border-focus transition"
                >
                  <option value="trial">Trial</option>
                  <option value="active">Ativa</option>
                  <option value="past_due">Em atraso</option>
                  <option value="canceled">Cancelada</option>
                </select>
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="rounded-2xl border border-hairline bg-card p-5 space-y-3">
        <div className="flex items-center gap-2">
          <Users className="h-4 w-4 text-accent-text" />
          <h3 className="text-sm font-semibold text-ink">
            Usuários Cadastrados ({overview?.users.length ?? 0})
          </h3>
        </div>
        <div className="space-y-2">
          {(overview?.users ?? []).map((u) => (
            <div
              key={u.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-hairline bg-inset px-3 py-2 text-xs"
            >
              <div>
                <span className="font-medium text-ink">{u.name}</span>{" "}
                <span className="text-ink-secondary">({u.email})</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="rounded-md bg-accent/15 px-2 py-0.5 font-medium text-accent-text">{u.role}</span>
                <span className="text-ink-secondary">Tenant: {u.tenantId}</span>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export { LogOut, Settings };
