import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { spawn, type ChildProcess } from "node:child_process";

export const MAUSBOT_DIR = join(process.cwd(), "openmausbot");
export const MAUSBOT_HARNESS_URL =
  process.env.MAUSBOT_HARNESS_URL?.replace(/\/$/, "") || "http://127.0.0.1:8799";
export const MAUSBOT_UI_URL =
  process.env.MAUSBOT_UI_URL?.replace(/\/$/, "") || "http://127.0.0.1:5199";

export interface MausBotSummary {
  id: string;
  name: string;
  busy: boolean;
  threadId: string | null;
  chiefOfStaff: boolean;
  model: string | null;
  provider: string | null;
  computer: string | null;
}

export interface MausBotStatus {
  installed: boolean;
  version: string | null;
  harnessUrl: string;
  uiUrl: string;
  harnessOnline: boolean;
  uiOnline: boolean;
  managedPids: {
    harness: number | null;
    ui: number | null;
  };
  bots: MausBotSummary[];
  error?: string;
}

const globalForMausBot = globalThis as unknown as {
  mausbotHarnessProc?: ChildProcess | null;
  mausbotUiProc?: ChildProcess | null;
};

function isAlive(proc: ChildProcess | null | undefined): proc is ChildProcess {
  return Boolean(proc && proc.pid && proc.exitCode === null && !proc.killed);
}

export function getInstalledMausBotInfo(): {
  installed: boolean;
  version: string | null;
} {
  const pkgPath = join(MAUSBOT_DIR, "package.json");
  if (!existsSync(pkgPath)) {
    return { installed: false, version: null };
  }
  try {
    const pkg = JSON.parse(readFileSync(pkgPath, "utf8")) as {
      version?: string;
    };
    return { installed: true, version: pkg.version ?? null };
  } catch {
    return { installed: true, version: null };
  }
}

async function checkEndpoint(url: string, timeoutMs = 1500): Promise<boolean> {
  try {
    const res = await fetch(url, {
      method: "GET",
      signal: AbortSignal.timeout(timeoutMs),
      cache: "no-store",
    });
    return res.ok || res.status < 500;
  } catch {
    return false;
  }
}

function normalizeBot(raw: Record<string, unknown>): MausBotSummary {
  const modelSel =
    raw.modelSelection && typeof raw.modelSelection === "object"
      ? (raw.modelSelection as Record<string, unknown>)
      : null;

  return {
    id: String(raw.id ?? ""),
    name: String(raw.name ?? "Bot sem nome"),
    busy: Boolean(raw.busy),
    threadId:
      typeof raw.threadId === "string"
        ? raw.threadId
        : typeof raw.activeTaskId === "string"
          ? raw.activeTaskId
          : null,
    chiefOfStaff: Boolean(raw.chiefOfStaff),
    model:
      typeof modelSel?.model === "string"
        ? modelSel.model
        : typeof raw.model === "string"
          ? raw.model
          : null,
    provider:
      typeof modelSel?.instanceId === "string"
        ? modelSel.instanceId
        : typeof raw.provider === "string"
          ? raw.provider
          : null,
    computer: typeof raw.computer === "string" ? raw.computer : null,
  };
}

export async function listMausBotBots(): Promise<MausBotSummary[]> {
  try {
    const res = await fetch(`${MAUSBOT_HARNESS_URL}/api/bots?messages=0`, {
      method: "GET",
      signal: AbortSignal.timeout(2500),
      cache: "no-store",
    });
    if (!res.ok) return [];
    const data = (await res.json()) as { bots?: Array<Record<string, unknown>> };
    if (!Array.isArray(data.bots)) return [];
    return data.bots.map(normalizeBot).filter((b) => Boolean(b.id));
  } catch {
    return [];
  }
}

export async function getMausBotStatus(): Promise<MausBotStatus> {
  const { installed, version } = getInstalledMausBotInfo();
  const [harnessOnline, uiOnline] = await Promise.all([
    checkEndpoint(`${MAUSBOT_HARNESS_URL}/api/health`),
    checkEndpoint(MAUSBOT_UI_URL),
  ]);

  const bots = harnessOnline ? await listMausBotBots() : [];

  return {
    installed,
    version,
    harnessUrl: MAUSBOT_HARNESS_URL,
    uiUrl: MAUSBOT_UI_URL,
    harnessOnline,
    uiOnline,
    managedPids: {
      harness: isAlive(globalForMausBot.mausbotHarnessProc)
        ? (globalForMausBot.mausbotHarnessProc?.pid ?? null)
        : null,
      ui: isAlive(globalForMausBot.mausbotUiProc)
        ? (globalForMausBot.mausbotUiProc?.pid ?? null)
        : null,
    },
    bots,
  };
}

export async function startEmbeddedMausBot(): Promise<{
  startedHarness: boolean;
  startedUi: boolean;
  status: MausBotStatus;
}> {
  const { installed } = getInstalledMausBotInfo();
  if (!installed) {
    throw new Error(
      "Diretório openmausbot/ não encontrado dentro do projeto MudaOS."
    );
  }

  const before = await getMausBotStatus();
  let startedHarness = false;
  let startedUi = false;

  if (!before.harnessOnline && !isAlive(globalForMausBot.mausbotHarnessProc)) {
    const harness = spawn("pnpm", ["dev:server"], {
      cwd: MAUSBOT_DIR,
      env: {
        ...process.env,
        OMB_DEV_TRUST_LOCAL_BROWSER: "1",
      },
      stdio: "ignore",
      detached: true,
    });
    harness.unref();
    globalForMausBot.mausbotHarnessProc = harness;
    startedHarness = true;
  }

  if (!before.uiOnline && !isAlive(globalForMausBot.mausbotUiProc)) {
    const ui = spawn("pnpm", ["dev"], {
      cwd: MAUSBOT_DIR,
      env: { ...process.env },
      stdio: "ignore",
      detached: true,
    });
    ui.unref();
    globalForMausBot.mausbotUiProc = ui;
    startedUi = true;
  }

  // Wait briefly (up to 4s) for health endpoints to come up
  for (let i = 0; i < 8; i++) {
    await new Promise((r) => setTimeout(r, 500));
    const current = await getMausBotStatus();
    if (current.harnessOnline && current.uiOnline) {
      return { startedHarness, startedUi, status: current };
    }
  }

  return {
    startedHarness,
    startedUi,
    status: await getMausBotStatus(),
  };
}

export async function stopEmbeddedMausBot(): Promise<{
  stoppedHarness: boolean;
  stoppedUi: boolean;
  status: MausBotStatus;
}> {
  let stoppedHarness = false;
  let stoppedUi = false;

  if (isAlive(globalForMausBot.mausbotHarnessProc)) {
    try {
      process.kill(-globalForMausBot.mausbotHarnessProc.pid!, "SIGTERM");
    } catch {
      try {
        globalForMausBot.mausbotHarnessProc.kill("SIGTERM");
      } catch {
        // ignore
      }
    }
    globalForMausBot.mausbotHarnessProc = null;
    stoppedHarness = true;
  }

  if (isAlive(globalForMausBot.mausbotUiProc)) {
    try {
      process.kill(-globalForMausBot.mausbotUiProc.pid!, "SIGTERM");
    } catch {
      try {
        globalForMausBot.mausbotUiProc.kill("SIGTERM");
      } catch {
        // ignore
      }
    }
    globalForMausBot.mausbotUiProc = null;
    stoppedUi = true;
  }

  await new Promise((r) => setTimeout(r, 400));
  return {
    stoppedHarness,
    stoppedUi,
    status: await getMausBotStatus(),
  };
}

export async function sendMausBotMessage(params: {
  botId: string;
  text: string;
  threadId?: string | null;
}) {
  const res = await fetch(
    `${MAUSBOT_HARNESS_URL}/api/bots/${encodeURIComponent(params.botId)}/messages`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        text: params.text,
        ...(params.threadId ? { threadId: params.threadId } : {}),
      }),
      signal: AbortSignal.timeout(10000),
    }
  );
  const raw = await res.text();
  let parsed: unknown = raw;
  try {
    parsed = JSON.parse(raw);
  } catch {
    // keep text
  }
  return { ok: res.ok, status: res.status, data: parsed };
}

export async function createMausBotBot(params: {
  name: string;
  instructions?: string;
}) {
  const res = await fetch(`${MAUSBOT_HARNESS_URL}/api/bots`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      name: params.name,
      ...(params.instructions ? { instructions: params.instructions } : {}),
    }),
    signal: AbortSignal.timeout(10000),
  });
  const raw = await res.text();
  let parsed: unknown = raw;
  try {
    parsed = JSON.parse(raw);
  } catch {
    // keep text
  }
  return { ok: res.ok, status: res.status, data: parsed };
}

export async function interruptMausBotBot(params: {
  botId: string;
  threadId?: string | null;
}) {
  const res = await fetch(
    `${MAUSBOT_HARNESS_URL}/api/bots/${encodeURIComponent(params.botId)}/interrupt`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(
        params.threadId ? { threadId: params.threadId } : {}
      ),
      signal: AbortSignal.timeout(8000),
    }
  );
  return { ok: res.ok, status: res.status };
}
