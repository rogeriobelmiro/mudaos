import { useCallback, useEffect, useState } from "react";
import {
  Activity,
  Bot,
  CheckCircle2,
  Coins,
  Eye,
  MessageSquare,
  Package,
  SearchCheck,
  ShieldAlert,
  Sparkles,
  Swords,
  XCircle,
} from "lucide-react";
import { serverFetch } from "@/lib/relay-server";

export function MudaOSLabsPanel({
  workspaces = [],
  activeWorkspaceId,
}: {
  workspaces?: Array<{ id: string; name: string }>;
  activeWorkspaceId?: string | null;
}) {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<string | null>(null);

  const [warTopic, setWarTopic] = useState("");
  const [simHypothesis, setSimHypothesis] = useState("");
  const [groundingClaim, setGroundingClaim] = useState("");
  const [groundingResult, setGroundingResult] = useState<any>(null);
  const [lgpdInput, setLgpdInput] = useState("Cliente João CPF 123.456.789-00 e email joao@empresa.com.br");
  const [lgpdMasked, setLgpdMasked] = useState("");
  const [shadowPrompt, setShadowPrompt] = useState("");
  const [shadowResp, setShadowResp] = useState("");
  const [shadowRef, setShadowRef] = useState("");
  const [ceoDest, setCeoDest] = useState("");
  const [ceoTime, setCeoTime] = useState("08:30");
  const [ceoProvider, setCeoProvider] = useState<"none" | "evolution" | "cloud_api">("none");
  const [evolutionUrl, setEvolutionUrl] = useState("");
  const [evolutionInstance, setEvolutionInstance] = useState("");
  const [evolutionApiKey, setEvolutionApiKey] = useState("");
  const [cloudPhoneNumberId, setCloudPhoneNumberId] = useState("");
  const [cloudAccessToken, setCloudAccessToken] = useState("");
  const [ceoPreview, setCeoPreview] = useState<string | null>(null);
  const [selectedFinopsWs, setSelectedFinopsWs] = useState(
    () => activeWorkspaceId || workspaces[0]?.id || "ws_default",
  );
  const [finopsCap, setFinopsCap] = useState(1500);
  const [finopsAlert, setFinopsAlert] = useState(80);
  const [finopsFallback, setFinopsFallback] = useState("gemini-2.5-flash");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await serverFetch("/api/mudaos/labs/overview");
      if (res.ok) {
        const d = await res.json();
        setData(d);
        setCeoDest(d.labs?.directCeo?.destination ?? "");
        setCeoTime(d.labs?.directCeo?.dailyTime ?? "08:30");
        setCeoProvider(d.labs?.directCeo?.provider ?? "none");
        setEvolutionUrl(d.labs?.directCeo?.evolutionUrl ?? "");
        setEvolutionInstance(d.labs?.directCeo?.evolutionInstance ?? "");
        setCloudPhoneNumberId(d.labs?.directCeo?.cloudPhoneNumberId ?? "");
        const f = d.labs?.finops?.[selectedFinopsWs];
        setFinopsCap(f?.monthlyCapBrl ?? 1500);
        setFinopsAlert(f?.alertAtPercent ?? 80);
        setFinopsFallback(f?.autoFallbackModel ?? "gemini-2.5-flash");
      }
    } finally {
      setLoading(false);
    }
  }, [selectedFinopsWs]);

  useEffect(() => {
    void load();
  }, [load]);

  if (loading && !data) {
    return <div className="p-6 text-xs text-ink-secondary">Carregando Inovação &amp; AI Ops...</div>;
  }

  const labs = data?.labs ?? {};
  const health = data?.health ?? { score: 80, bottlenecks: [] };
  const packs = data?.packs ?? [];
  const finopsRule = labs.finops?.[selectedFinopsWs] ?? {
    monthlyCapBrl: 1500,
    spentBrl: selectedFinopsWs === "ws_default" ? 420 : 0,
    alertAtPercent: 80,
    autoFallbackModel: "gemini-2.5-flash",
  };
  const workspaceOptions = workspaces.length > 0 ? workspaces : [{ id: "ws_default", name: "Workspace Padrão" }];

  return (
    <div className="space-y-5">
      {notice && (
        <div className="rounded-xl border border-success/30 bg-success/15 px-4 py-2.5 text-xs text-success">
          {notice}
        </div>
      )}

      {/* 9. Radar de Gargalos (AI Ops Health Score) */}
      <div className="rounded-2xl border border-hairline bg-card p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Activity className="h-4 w-4 text-accent-text" />
            <h3 className="text-sm font-semibold text-ink">Radar de Gargalos · AI Ops Health Score</h3>
          </div>
          <span className="rounded-full bg-accent/15 px-3 py-1 text-xs font-bold text-accent-text">
            Score: {health.score}/100
          </span>
        </div>
        {health.bottlenecks?.length > 0 && (
          <ul className="mt-2 space-y-1 text-xs text-warning">
            {health.bottlenecks.map((b: string, i: number) => (
              <li key={i}>• {b}</li>
            ))}
          </ul>
        )}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        {/* 1. War Room */}
        <div className="rounded-2xl border border-hairline bg-card p-5 space-y-3">
          <div className="flex items-center gap-2">
            <Swords className="h-4 w-4 text-accent-text" />
            <h3 className="text-sm font-semibold text-ink">1. Sala de Guerra Multi-Agente (War Room)</h3>
          </div>
          <div className="flex gap-2">
            <input
              value={warTopic}
              onChange={(e) => setWarTopic(e.target.value)}
              placeholder="Tema da decisão (ex: Lançar plano anual com 20% off)"
              className="flex-1 rounded-xl border border-hairline bg-inset px-3 py-1.5 text-xs text-ink outline-none focus:border-focus transition"
            />
            <button
              type="button"
              onClick={async () => {
                if (!warTopic.trim()) return;
                await serverFetch("/api/mudaos/labs/war-room", {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({ topic: warTopic, agents: ["Financeiro", "Growth", "Operações"] }),
                });
                setWarTopic("");
                setNotice("War Room executada e ata salva no Brain PMARIA.");
                await load();
              }}
              className="cursor-pointer rounded-xl bg-accent px-3.5 py-2 text-xs font-medium text-accent-ink transition hover:opacity-90 active:opacity-80"
            >
              Debater
            </button>
          </div>
          {(labs.warRooms ?? []).slice(0, 2).map((wr: any) => (
            <div key={wr.id} className="rounded-xl border border-hairline bg-inset p-2.5 text-xs">
              <div className="font-medium text-ink">{wr.topic}</div>
              <div className="mt-1 text-ink-secondary">{wr.conclusion}</div>
            </div>
          ))}
        </div>

        {/* 2. Simulador de Decisão */}
        <div className="rounded-2xl border border-hairline bg-card p-5 space-y-3">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-accent-text" />
            <h3 className="text-sm font-semibold text-ink">2. Simulador de Decisão (Gêmeo Digital)</h3>
          </div>
          <div className="flex gap-2">
            <input
              value={simHypothesis}
              onChange={(e) => setSimHypothesis(e.target.value)}
              placeholder="Hipótese (ex: Contratar 2 SDRs para B2B)"
              className="flex-1 rounded-xl border border-hairline bg-inset px-3 py-1.5 text-xs text-ink outline-none focus:border-focus transition"
            />
            <button
              type="button"
              onClick={async () => {
                if (!simHypothesis.trim()) return;
                await serverFetch("/api/mudaos/labs/simulate", {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({ hypothesis: simHypothesis, workspaceId: "ws_default" }),
                });
                setSimHypothesis("");
                setNotice("Simulação de 3 cenários gerada.");
                await load();
              }}
              className="cursor-pointer rounded-xl bg-accent px-3.5 py-2 text-xs font-medium text-accent-ink transition hover:opacity-90 active:opacity-80"
            >
              Simular
            </button>
          </div>
          {(labs.simulations ?? []).slice(0, 1).map((sim: any) => (
            <div key={sim.id} className="grid grid-cols-3 gap-2">
              {sim.scenarios.map((sc: any) => (
                <div key={sc.label} className="rounded-lg border border-hairline bg-inset p-2 text-[11px]">
                  <div className="font-semibold text-ink">{sc.label}</div>
                  <div className="text-success">ROI +{sc.roiPercent}%</div>
                  <div className="text-ink-secondary">R$ {sc.cashImpactBrl}</div>
                </div>
              ))}
            </div>
          ))}
        </div>

        {/* 3. FinOps Automático */}
        <div className="rounded-2xl border border-hairline bg-card p-5 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Coins className="h-4 w-4 text-accent-text" />
              <h3 className="text-sm font-semibold text-ink">3. FinOps Automático por Workspace</h3>
            </div>
            <select
              value={selectedFinopsWs}
              onChange={(e) => {
                const wsId = e.target.value;
                setSelectedFinopsWs(wsId);
                const f = labs.finops?.[wsId];
                setFinopsCap(f?.monthlyCapBrl ?? 1500);
                setFinopsAlert(f?.alertAtPercent ?? 80);
                setFinopsFallback(f?.autoFallbackModel ?? "gemini-2.5-flash");
              }}
              aria-label="Selecionar Workspace para FinOps"
              className="rounded-xl border border-hairline bg-inset px-2.5 py-1 text-xs text-ink outline-none focus:border-focus transition"
            >
              {workspaceOptions.map((ws) => (
                <option key={ws.id} value={ws.id}>
                  {ws.name}
                </option>
              ))}
            </select>
          </div>
          <div className="text-xs text-ink-secondary">
            Gasto atual: <strong className="text-ink">R$ {finopsRule.spentBrl}</strong> / Teto: R$ {finopsRule.monthlyCapBrl} • Alerta: {finopsRule.alertAtPercent}% • Fallback:{" "}
            <code className="text-ink">{finopsRule.autoFallbackModel}</code>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-inset">
            <div
              className="h-full bg-accent transition-all"
              style={{ width: `${Math.min(100, Math.round((finopsRule.spentBrl / (finopsRule.monthlyCapBrl || 1)) * 100))}%` }}
            />
          </div>
          <div className="grid grid-cols-3 gap-2 pt-1">
            <div>
              <label className="mb-0.5 block text-[10px] text-ink-secondary">Teto Mensal (R$)</label>
              <input
                type="number"
                value={finopsCap}
                onChange={(e) => setFinopsCap(Number(e.target.value))}
                className="w-full rounded-lg border border-hairline bg-inset px-2.5 py-1 text-xs text-ink"
              />
            </div>
            <div>
              <label className="mb-0.5 block text-[10px] text-ink-secondary">Alerta (%)</label>
              <input
                type="number"
                min={10}
                max={100}
                value={finopsAlert}
                onChange={(e) => setFinopsAlert(Number(e.target.value))}
                className="w-full rounded-lg border border-hairline bg-inset px-2.5 py-1 text-xs text-ink"
              />
            </div>
            <div>
              <label className="mb-0.5 block text-[10px] text-ink-secondary">Modelo Fallback</label>
              <input
                type="text"
                value={finopsFallback}
                onChange={(e) => setFinopsFallback(e.target.value)}
                className="w-full rounded-lg border border-hairline bg-inset px-2.5 py-1 text-xs text-ink"
              />
            </div>
          </div>
          <button
            type="button"
            onClick={async () => {
              await serverFetch("/api/mudaos/labs/finops", {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  workspaceId: selectedFinopsWs,
                  monthlyCapBrl: finopsCap,
                  alertAtPercent: finopsAlert,
                  autoFallbackModel: finopsFallback,
                }),
              });
              setNotice("Regra de FinOps atualizada!");
              await load();
            }}
            className="cursor-pointer rounded-xl bg-accent px-3.5 py-2 text-xs font-medium text-accent-ink transition hover:opacity-90 active:opacity-80"
          >
            Salvar FinOps
          </button>
        </div>

        {/* 4. Aprovação em Duas Chaves */}
        <div className="rounded-2xl border border-hairline bg-card p-5 space-y-2.5">
          <div className="flex items-center gap-2">
            <ShieldAlert className="h-4 w-4 text-accent-text" />
            <h3 className="text-sm font-semibold text-ink">4. Aprovação em Duas Chaves (Human-in-the-Loop)</h3>
          </div>
          <div className="space-y-2">
            {(labs.approvals ?? []).slice(0, 3).map((apr: any) => (
              <div key={apr.id} className="flex items-center justify-between gap-2 rounded-xl border border-hairline bg-inset p-2.5 text-xs">
                <div>
                  <div className="font-medium text-ink">{apr.action}</div>
                  <div className="text-[11px] text-ink-secondary">
                    {apr.requestedBy} • Status: {apr.status}
                  </div>
                </div>
                {apr.status === "pending" && (
                  <div className="flex gap-1">
                    <button
                      type="button"
                      onClick={async () => {
                        await serverFetch(`/api/mudaos/labs/approvals/${apr.id}`, {
                          method: "PATCH",
                          headers: { "Content-Type": "application/json" },
                          body: JSON.stringify({ status: "approved" }),
                        });
                        await load();
                      }}
                      className="rounded-lg p-1 text-success hover:bg-success/10 transition"
                      title="Aprovar"
                    >
                      <CheckCircle2 className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await serverFetch(`/api/mudaos/labs/approvals/${apr.id}`, {
                          method: "PATCH",
                          headers: { "Content-Type": "application/json" },
                          body: JSON.stringify({ status: "rejected" }),
                        });
                        await load();
                      }}
                      className="rounded-lg p-1 text-danger hover:bg-danger/10 transition"
                      title="Rejeitar"
                    >
                      <XCircle className="h-4 w-4" />
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>

        {/* 5. Marketplace de Cápsulas */}
        <div className="rounded-2xl border border-hairline bg-card p-5 space-y-3">
          <div className="flex items-center gap-2">
            <Package className="h-4 w-4 text-accent-text" />
            <h3 className="text-sm font-semibold text-ink">5. Marketplace de Cápsulas de Empresa (1-Click)</h3>
          </div>
          <div className="grid gap-2.5 sm:grid-cols-2">
            {packs.map((p: any) => {
              const installed = (labs.installedPacks ?? []).includes(p.id);
              return (
                <div key={p.id} className="flex flex-col justify-between rounded-xl border border-hairline bg-inset p-3 text-xs">
                  <div>
                    <div className="font-semibold text-ink">{p.name}</div>
                    <div className="mt-1 text-[11px] text-ink-secondary">{p.description}</div>
                  </div>
                  <button
                    type="button"
                    disabled={installed}
                    onClick={async () => {
                      await serverFetch("/api/mudaos/labs/packs/install", {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({ packId: p.id }),
                      });
                      setNotice(`Cápsula "${p.name}" instalada com times, agentes e playbooks!`);
                      await load();
                    }}
                    className={`mt-2.5 w-fit rounded-xl px-3 py-1.5 text-[11px] font-medium transition ${
                      installed
                        ? "border border-success/30 bg-success/15 text-success opacity-80"
                        : "cursor-pointer bg-accent text-accent-ink hover:opacity-90 active:opacity-80"
                    }`}
                  >
                    {installed ? "Instalada" : "Instalar Pack"}
                  </button>
                </div>
              );
            })}
          </div>
        </div>

        {/* 6. Auditor de Alucinação (PMARIA Grounding) */}
        <div className="rounded-2xl border border-hairline bg-card p-5 space-y-2.5">
          <div className="flex items-center gap-2">
            <SearchCheck className="h-4 w-4 text-accent-text" />
            <h3 className="text-sm font-semibold text-ink">6. Auditor de Alucinação (PMARIA Grounding)</h3>
          </div>
          <div className="flex gap-2">
            <input
              value={groundingClaim}
              onChange={(e) => setGroundingClaim(e.target.value)}
              placeholder="Verificar afirmação contra o Brain PMARIA..."
              className="flex-1 rounded-xl border border-hairline bg-inset px-3 py-1.5 text-xs text-ink outline-none focus:border-focus transition"
            />
            <button
              type="button"
              onClick={async () => {
                const res = await serverFetch("/api/mudaos/labs/grounding-check", {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({ claim: groundingClaim }),
                });
                setGroundingResult(await res.json());
              }}
              className="cursor-pointer rounded-xl bg-accent px-3.5 py-2 text-xs font-medium text-accent-ink transition hover:opacity-90 active:opacity-80"
            >
              Auditar
            </button>
          </div>
          {groundingResult && (
            <div className="rounded-xl border border-hairline bg-inset p-2.5 text-xs">
              {groundingResult.grounded ? (
                <span className="text-success">
                  Comprovado em: {groundingResult.citations.map((c: any) => c.title).join(", ")}
                </span>
              ) : (
                <span className="text-warning">Sem evidência direta no Brain PMARIA (risco de alucinação).</span>
              )}
            </div>
          )}
        </div>

        {/* 7. Modo Sombra */}
        <div className="rounded-2xl border border-hairline bg-card p-5 space-y-2.5">
          <div className="flex items-center gap-2">
            <Bot className="h-4 w-4 text-accent-text" />
            <h3 className="text-sm font-semibold text-ink">7. Modo Sombra (Shadow Mode QA)</h3>
          </div>
          <input
            value={shadowPrompt}
            onChange={(e) => setShadowPrompt(e.target.value)}
            placeholder="Pergunta do cliente"
            className="w-full rounded-xl border border-hairline bg-inset px-3 py-1.5 text-xs text-ink outline-none focus:border-focus transition"
          />
          <div className="grid grid-cols-2 gap-2">
            <input
              value={shadowResp}
              onChange={(e) => setShadowResp(e.target.value)}
              placeholder="Resposta do agente sombra"
              className="rounded-xl border border-hairline bg-inset px-3 py-1.5 text-xs text-ink outline-none focus:border-focus transition"
            />
            <input
              value={shadowRef}
              onChange={(e) => setShadowRef(e.target.value)}
              placeholder="Resposta ideal (humana)"
              className="rounded-xl border border-hairline bg-inset px-3 py-1.5 text-xs text-ink outline-none focus:border-focus transition"
            />
          </div>
          <button
            type="button"
            onClick={async () => {
              await serverFetch("/api/mudaos/labs/shadow", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  agentName: "Agente Sombra",
                  prompt: shadowPrompt,
                  shadowResponse: shadowResp,
                  referenceResponse: shadowRef,
                }),
              });
              await load();
            }}
            className="cursor-pointer rounded-xl bg-accent px-3.5 py-2 text-xs font-medium text-accent-ink transition hover:opacity-90 active:opacity-80"
          >
            Calcular Aderência
          </button>
          {(labs.shadowEvaluations ?? []).slice(0, 1).map((ev: any) => (
            <div key={ev.id} className="text-xs text-success">
              Último score de aderência: <strong>{ev.adherenceScore}%</strong>
            </div>
          ))}
        </div>

        {/* 8. LGPD & Esquecimento Programado */}
        <div className="rounded-2xl border border-hairline bg-card p-5 space-y-2.5">
          <div className="flex items-center gap-2">
            <Eye className="h-4 w-4 text-accent-text" />
            <h3 className="text-sm font-semibold text-ink">8. LGPD &amp; Mascaramento Automático de PII</h3>
          </div>
          <input
            value={lgpdInput}
            onChange={(e) => setLgpdInput(e.target.value)}
            className="w-full rounded-xl border border-hairline bg-inset px-3 py-1.5 text-xs text-ink outline-none focus:border-focus transition"
          />
          <button
            type="button"
            onClick={async () => {
              const res = await serverFetch("/api/mudaos/labs/lgpd/mask", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ text: lgpdInput }),
              });
              const d = await res.json();
              setLgpdMasked(d.masked ?? "");
            }}
            className="cursor-pointer rounded-xl bg-accent px-3.5 py-2 text-xs font-medium text-accent-ink transition hover:opacity-90 active:opacity-80"
          >
            Testar Mascaramento LGPD
          </button>
          {lgpdMasked && <div className="rounded-xl bg-inset p-2.5 text-xs text-ink-secondary">{lgpdMasked}</div>}
        </div>
      </div>

      {/* 10. Direct-to-CEO */}
      <div className="rounded-2xl border border-hairline bg-card p-5 space-y-2.5">
        <div className="flex items-center gap-2">
          <MessageSquare className="h-4 w-4 text-accent-text" />
          <h3 className="text-sm font-semibold text-ink">10. Direct-to-CEO (Resumo Executivo &amp; Aprovação via WhatsApp)</h3>
        </div>
        <div className="flex flex-wrap gap-2">
          <select
            value={ceoProvider}
            onChange={(e) => setCeoProvider(e.target.value as "none" | "evolution" | "cloud_api")}
            className="rounded-xl border border-hairline bg-inset px-3 py-1.5 text-xs text-ink outline-none focus:border-focus transition"
          >
            <option value="none">Gateway: Preview Local</option>
            <option value="evolution">Evolution API</option>
            <option value="cloud_api">WhatsApp Cloud API (Meta)</option>
          </select>
          <input
            value={ceoDest}
            onChange={(e) => setCeoDest(e.target.value)}
            placeholder="WhatsApp do CEO (ex: 5511999999999)"
            className="flex-1 rounded-xl border border-hairline bg-inset px-3 py-1.5 text-xs text-ink outline-none focus:border-focus transition"
          />
          <input
            value={ceoTime}
            onChange={(e) => setCeoTime(e.target.value)}
            className="w-24 rounded-xl border border-hairline bg-inset px-3 py-1.5 text-xs text-ink outline-none focus:border-focus transition"
          />
          <button
            type="button"
            onClick={async () => {
              const res = await serverFetch("/api/mudaos/labs/direct-ceo", {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  enabled: true,
                  provider: ceoProvider,
                  destination: ceoDest,
                  dailyTime: ceoTime,
                  evolutionUrl,
                  evolutionInstance,
                  ...(evolutionApiKey.trim() ? { evolutionApiKey: evolutionApiKey.trim() } : {}),
                  cloudPhoneNumberId,
                  ...(cloudAccessToken.trim() ? { cloudAccessToken: cloudAccessToken.trim() } : {}),
                  sendTest: true,
                }),
              });
              const d = await res.json();
              setCeoPreview(d.preview ?? null);
              setNotice(d.reason ?? "Configuração Direct-to-CEO salva!");
              await load();
            }}
            className="cursor-pointer rounded-xl bg-accent px-3.5 py-2 text-xs font-medium text-accent-ink transition hover:opacity-90 active:opacity-80"
          >
            Salvar &amp; Enviar Teste
          </button>
        </div>
        {ceoProvider === "evolution" && (
          <div className="grid gap-2 md:grid-cols-3">
            <input
              value={evolutionUrl}
              onChange={(e) => setEvolutionUrl(e.target.value)}
              placeholder="URL da Evolution API (ex: https://evo.seudominio.com)"
              className="rounded-lg border border-hairline bg-inset px-3 py-1.5 text-xs text-ink"
            />
            <input
              value={evolutionInstance}
              onChange={(e) => setEvolutionInstance(e.target.value)}
              placeholder="Nome da Instância"
              className="rounded-lg border border-hairline bg-inset px-3 py-1.5 text-xs text-ink"
            />
            <input
              type="password"
              value={evolutionApiKey}
              onChange={(e) => setEvolutionApiKey(e.target.value)}
              placeholder="API Key (deixe vazio para manter)"
              className="rounded-lg border border-hairline bg-inset px-3 py-1.5 text-xs text-ink"
            />
          </div>
        )}
        {ceoProvider === "cloud_api" && (
          <div className="grid gap-2 md:grid-cols-2">
            <input
              value={cloudPhoneNumberId}
              onChange={(e) => setCloudPhoneNumberId(e.target.value)}
              placeholder="Phone Number ID (Meta)"
              className="rounded-lg border border-hairline bg-inset px-3 py-1.5 text-xs text-ink"
            />
            <input
              type="password"
              value={cloudAccessToken}
              onChange={(e) => setCloudAccessToken(e.target.value)}
              placeholder="Access Token permanente (deixe vazio para manter)"
              className="rounded-lg border border-hairline bg-inset px-3 py-1.5 text-xs text-ink"
            />
          </div>
        )}
        {ceoPreview && (
          <pre className="whitespace-pre-wrap rounded-lg border border-hairline bg-inset p-3 text-xs text-ink-secondary">
            {ceoPreview}
          </pre>
        )}
      </div>
    </div>
  );
}
