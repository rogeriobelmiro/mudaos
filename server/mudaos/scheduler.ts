import { appendAudit, listWatchers, markWatcherRun, searchPmaria } from "./store.ts";

let timer: ReturnType<typeof setInterval> | null = null;
let lastTickAt: string | null = null;
let ticking = false;

export function getMudaosSchedulerStatus() {
  return {
    running: timer !== null,
    lastTickAt,
    intervalSeconds: 60,
  };
}

async function runDueWatchers(port: number) {
  if (ticking) return;
  ticking = true;
  lastTickAt = new Date().toISOString();
  try {
    const watchers = listWatchers().filter((w) => w.isActive);
    const now = Date.now();
    const base = `http://127.0.0.1:${port}`;

    for (const w of watchers) {
      const intervalMs = Math.max(5, w.intervalMinutes) * 60_000;
      const lastMs = w.lastRunAt ? Date.parse(w.lastRunAt) : 0;
      if (lastMs && now - lastMs < intervalMs) continue;

      const listRes = await fetch(`${base}/api/bots?messages=0`, { signal: AbortSignal.timeout(4000) });
      if (!listRes.ok) continue;
      const listData = (await listRes.json()) as { bots?: Array<{ id: string; name: string; threadId?: string }> };
      const bots = listData.bots ?? [];
      const target = (w.botId ? bots.find((b) => b.id === w.botId) : undefined) ?? bots[0];
      if (!target) continue;

      const pmariaMatches = searchPmaria("", "COMPANY")
        .filter((e) => e.folderPath === w.pmariaFolder)
        .slice(0, 3)
        .map((e) => `- ${e.title}: ${e.content.slice(0, 300)}`)
        .join("\n");

      const prompt = [
        `[MudaOS Vigia 24/7 (Agendado): ${w.name}]`,
        `Pasta PMARIA monitorada: ${w.pmariaFolder}`,
        pmariaMatches ? `Contexto PMARIA:\n${pmariaMatches}` : "",
        `Objetivo: ${w.objective}`,
      ]
        .filter(Boolean)
        .join("\n\n");

      const sendRes = await fetch(`${base}/api/bots/${encodeURIComponent(target.id)}/messages`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: prompt, ...(target.threadId ? { threadId: target.threadId } : {}) }),
        signal: AbortSignal.timeout(8000),
      });

      if (sendRes.ok) {
        const detail = `Execução automática enviada ao bot "${target.name}".`;
        markWatcherRun(w.id, "DISPATCHED", detail);
        appendAudit({
          actor: "Scheduler 24/7 (MudaOS)",
          action: "WATCHER_SCHEDULED_RUN",
          resourceType: "WATCHER",
          resourceId: w.id,
          severity: "INFO",
          detail: `Vigia "${w.name}": ${detail}`,
        });
      } else {
        const detail = `Falha HTTP ${sendRes.status} ao acionar "${target.name}".`;
        markWatcherRun(w.id, "ERROR", detail);
        appendAudit({
          actor: "Scheduler 24/7 (MudaOS)",
          action: "WATCHER_SCHEDULED_ERROR",
          resourceType: "WATCHER",
          resourceId: w.id,
          severity: "SENSITIVE",
          detail: `Vigia "${w.name}": ${detail}`,
        });
      }
    }
  } catch {
    // keep background ticker resilient
  } finally {
    ticking = false;
  }
}

export function startMudaosScheduler(port: number): void {
  if (timer) return;
  lastTickAt = new Date().toISOString();
  timer = setInterval(() => {
    void runDueWatchers(port);
  }, 60_000);
  timer.unref?.();
}
