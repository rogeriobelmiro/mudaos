import os from "node:os";

interface BridgeArgs {
  cloudUrl: string;
  nodeToken: string;
  localUrl: string;
}

interface LocalBot {
  id: string;
  name: string;
  threadId?: string;
  model?: string;
}

interface BridgeTask {
  id: string;
  action: "bot_message" | "pmaria_scan";
  botId?: string;
  botName?: string;
  prompt: string;
  payload?: Record<string, unknown>;
}

function parseArgs(): BridgeArgs {
  const args = process.argv.slice(2);
  let cloudUrl = process.env.MUDAOS_CLOUD_URL?.trim() || "https://mudaos.mudadigital.net";
  let nodeToken = process.env.MUDAOS_NODE_TOKEN?.trim() || "";
  let localUrl = process.env.MUDAOS_LOCAL_URL?.trim() || "http://127.0.0.1:8799";

  for (const arg of args) {
    if (arg.startsWith("--cloud=")) cloudUrl = arg.slice(8).trim();
    else if (arg.startsWith("--token=")) nodeToken = arg.slice(8).trim();
    else if (arg.startsWith("--local=")) localUrl = arg.slice(8).trim();
  }

  return {
    cloudUrl: cloudUrl.replace(/\/+$/, ""),
    nodeToken,
    localUrl: localUrl.replace(/\/+$/, ""),
  };
}

async function fetchLocalBots(localUrl: string): Promise<LocalBot[]> {
  try {
    const res = await fetch(`${localUrl}/api/bots?messages=0`, {
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return [];
    const data = (await res.json()) as { bots?: LocalBot[] };
    return Array.isArray(data.bots) ? data.bots : [];
  } catch {
    return [];
  }
}

async function sendHeartbeat(cfg: BridgeArgs): Promise<void> {
  const bots = await fetchLocalBots(cfg.localUrl);
  const res = await fetch(`${cfg.cloudUrl}/api/mudaos/local-nodes/bridge/heartbeat`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-MudaOS-Node-Token": cfg.nodeToken,
    },
    body: JSON.stringify({
      hostname: os.hostname(),
      platform: `${os.platform()}/${os.arch()}`,
      localUrl: cfg.localUrl,
      version: "1.0.0",
      bots: bots.map((b) => ({
        id: b.id,
        name: b.name,
        ...(b.model ? { model: b.model } : {}),
      })),
    }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    console.warn(`[MudaOS Bridge] Heartbeat HTTP ${res.status}: ${errText.slice(0, 120)}`);
  }
}

async function executeTask(cfg: BridgeArgs, task: BridgeTask): Promise<{ ok: boolean; output?: string; error?: string }> {
  if (task.action === "pmaria_scan") {
    const res = await fetch(`${cfg.localUrl}/api/mudaos/pmaria/scan`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(task.payload ?? {}),
      signal: AbortSignal.timeout(20_000),
    });
    const text = await res.text().catch(() => "");
    if (!res.ok) return { ok: false, error: `PMARIA scan HTTP ${res.status}: ${text.slice(0, 200)}` };
    return { ok: true, output: text.slice(0, 1000) || "Varredura PMARIA local concluída." };
  }

  const bots = await fetchLocalBots(cfg.localUrl);
  const target =
    (task.botId ? bots.find((b) => b.id === task.botId) : undefined) ??
    (task.botName ? bots.find((b) => b.name.toLowerCase() === task.botName!.toLowerCase()) : undefined) ??
    bots[0];

  if (!target) {
    return {
      ok: false,
      error: `Nenhum agente local encontrado em ${cfg.localUrl}. Verifique se o servidor local está rodando.`,
    };
  }

  const res = await fetch(`${cfg.localUrl}/api/bots/${encodeURIComponent(target.id)}/messages`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      text: task.prompt,
      ...(target.threadId ? { threadId: target.threadId } : {}),
    }),
    signal: AbortSignal.timeout(15_000),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    return { ok: false, error: `Bot local HTTP ${res.status}: ${errText.slice(0, 200)}` };
  }

  return {
    ok: true,
    output: `Tarefa entregue ao agente local "${target.name}" (${target.id}) em ${os.hostname()}.`,
  };
}

async function completeTask(
  cfg: BridgeArgs,
  taskId: string,
  result: { ok: boolean; output?: string; error?: string },
): Promise<void> {
  await fetch(`${cfg.cloudUrl}/api/mudaos/local-nodes/bridge/tasks/${encodeURIComponent(taskId)}/complete`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-MudaOS-Node-Token": cfg.nodeToken,
    },
    body: JSON.stringify(result),
    signal: AbortSignal.timeout(10_000),
  });
}

async function main() {
  const cfg = parseArgs();
  if (!cfg.nodeToken) {
    console.error("Uso: node --experimental-strip-types scripts/mudaos-local-bridge.ts --cloud=https://mudaos.mudadigital.net --token=mn_... --local=http://127.0.0.1:8799");
    process.exit(1);
  }

  console.log(`[MudaOS Bridge] Conectando ${os.hostname()} (${cfg.localUrl}) -> ${cfg.cloudUrl}`);
  let stopped = false;
  const stop = () => {
    stopped = true;
    console.log("\n[MudaOS Bridge] Encerrando ponte local...");
  };
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);

  await sendHeartbeat(cfg).catch((err) => console.warn("[MudaOS Bridge] Erro no heartbeat inicial:", err));
  const hbTimer = setInterval(() => {
    if (!stopped) {
      void sendHeartbeat(cfg).catch((err) => console.warn("[MudaOS Bridge] Heartbeat falhou:", err));
    }
  }, 15_000);
  hbTimer.unref();

  while (!stopped) {
    try {
      const pollRes = await fetch(`${cfg.cloudUrl}/api/mudaos/local-nodes/bridge/poll`, {
        headers: { "X-MudaOS-Node-Token": cfg.nodeToken },
        signal: AbortSignal.timeout(30_000),
      });
      if (pollRes.status === 204) continue;
      if (!pollRes.ok) {
        const body = await pollRes.text().catch(() => "");
        console.warn(`[MudaOS Bridge] Poll HTTP ${pollRes.status}: ${body.slice(0, 120)}`);
        await new Promise((r) => setTimeout(r, 4000));
        continue;
      }
      const data = (await pollRes.json()) as { task?: BridgeTask };
      if (!data.task) continue;
      console.log(`[MudaOS Bridge] Executando tarefa ${data.task.id}: ${data.task.prompt.slice(0, 80)}`);
      const result = await executeTask(cfg, data.task);
      await completeTask(cfg, data.task.id, result);
      await sendHeartbeat(cfg).catch(() => {});
    } catch (err) {
      if (!stopped) {
        console.warn("[MudaOS Bridge] Reconectando em 4s:", err instanceof Error ? err.message : String(err));
        await new Promise((r) => setTimeout(r, 4000));
      }
    }
  }
}

void main();
