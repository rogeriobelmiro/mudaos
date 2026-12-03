import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { spawn, type ChildProcess } from "node:child_process";
import { prisma } from "@/lib/prisma";
import { slugify } from "@/lib/auth";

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

export interface MausBotConnectorSummary {
  slug: string;
  name: string;
  connected: boolean;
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
  connectors: MausBotConnectorSummary[];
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

export async function getMausBotConnectors(): Promise<
  MausBotConnectorSummary[]
> {
  try {
    const res = await fetch(`${MAUSBOT_HARNESS_URL}/api/connectors`, {
      method: "GET",
      signal: AbortSignal.timeout(2500),
      cache: "no-store",
    });
    if (!res.ok) return [];
    const data = (await res.json()) as {
      connectors?: Array<Record<string, unknown>>;
      apps?: Array<Record<string, unknown>>;
    };
    const list = Array.isArray(data.connectors)
      ? data.connectors
      : Array.isArray(data.apps)
        ? data.apps
        : [];
    return list
      .map((c) => ({
        slug: String(c.slug ?? c.id ?? ""),
        name: String(c.name ?? c.slug ?? "App"),
        connected: Boolean(
          c.connected ||
            c.status === "connected" ||
            (Array.isArray(c.accounts) && c.accounts.length > 0)
        ),
      }))
      .filter((c) => Boolean(c.slug))
      .slice(0, 30);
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

  const [bots, connectors] = harnessOnline
    ? await Promise.all([listMausBotBots(), getMausBotConnectors()])
    : [[], []];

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
    connectors,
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
  computer?: string | null;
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
  let parsed: Record<string, unknown> | string = raw;
  try {
    parsed = JSON.parse(raw) as Record<string, unknown>;
  } catch {
    // keep text
  }

  // Apply computer setting if requested and bot was created
  if (
    res.ok &&
    params.computer &&
    params.computer !== "none" &&
    typeof parsed === "object" &&
    parsed !== null &&
    parsed.bot &&
    typeof (parsed.bot as Record<string, unknown>).id === "string"
  ) {
    const newBotId = String((parsed.bot as Record<string, unknown>).id);
    await updateMausBotBot({ botId: newBotId, computer: params.computer }).catch(
      () => {}
    );
  }

  return { ok: res.ok, status: res.status, data: parsed };
}

export async function updateMausBotBot(params: {
  botId: string;
  name?: string;
  instructions?: string;
  computer?: string | null;
}) {
  const patch: Record<string, unknown> = {};
  if (params.name) patch.name = params.name;
  if (params.instructions !== undefined) patch.instructions = params.instructions;
  if (params.computer !== undefined) {
    patch.computer =
      !params.computer || params.computer === "none" ? null : params.computer;
  }

  const res = await fetch(
    `${MAUSBOT_HARNESS_URL}/api/bots/${encodeURIComponent(params.botId)}`,
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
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

function extractMessageText(msg: Record<string, unknown>): string {
  if (typeof msg.text === "string" && msg.text.trim()) return msg.text.trim();
  if (typeof msg.content === "string" && msg.content.trim()) {
    return msg.content.trim();
  }
  if (Array.isArray(msg.content)) {
    const parts = msg.content
      .map((p) => {
        if (typeof p === "string") return p;
        if (p && typeof p === "object" && typeof (p as Record<string, unknown>).text === "string") {
          return String((p as Record<string, unknown>).text);
        }
        return "";
      })
      .filter(Boolean);
    if (parts.length > 0) return parts.join("\n").trim();
  }
  return "";
}

async function fetchRawBotWithMessages(
  botId: string
): Promise<Record<string, unknown> | null> {
  try {
    const res = await fetch(`${MAUSBOT_HARNESS_URL}/api/bots`, {
      method: "GET",
      signal: AbortSignal.timeout(4000),
      cache: "no-store",
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { bots?: Array<Record<string, unknown>> };
    if (!Array.isArray(data.bots)) return null;
    return data.bots.find((b) => String(b.id) === botId) ?? null;
  } catch {
    return null;
  }
}

export async function ensureLinkedMausBotForAgent(agent: {
  id: string;
  name: string;
  handle: string;
  role: string;
  systemPrompt: string;
  mausbotId: string | null;
  mausbotComputer: string | null;
}): Promise<{ botId: string; threadId: string | null; created: boolean } | null> {
  const bots = await listMausBotBots();

  if (agent.mausbotId) {
    const existing = bots.find((b) => b.id === agent.mausbotId);
    if (existing) {
      return {
        botId: existing.id,
        threadId: existing.threadId,
        created: false,
      };
    }
  }

  // Try matching by exact name before creating a duplicate
  const byName = bots.find(
    (b) => b.name.toLowerCase() === agent.name.toLowerCase()
  );
  if (byName) {
    await prisma.agent.update({
      where: { id: agent.id },
      data: { mausbotId: byName.id },
    });
    return { botId: byName.id, threadId: byName.threadId, created: false };
  }

  const created = await createMausBotBot({
    name: agent.name,
    instructions: `[Agente MudaOS @${agent.handle} — ${agent.role}]\n\n${agent.systemPrompt}`,
    computer: agent.mausbotComputer,
  });

  if (
    !created.ok ||
    typeof created.data !== "object" ||
    created.data === null ||
    !created.data.bot
  ) {
    return null;
  }

  const botObj = created.data.bot as Record<string, unknown>;
  const newBotId = String(botObj.id ?? "");
  if (!newBotId) return null;

  await prisma.agent.update({
    where: { id: agent.id },
    data: { mausbotId: newBotId },
  });

  return {
    botId: newBotId,
    threadId: typeof botObj.threadId === "string" ? botObj.threadId : null,
    created: true,
  };
}

export async function runMausBotTurnAndWait(params: {
  botId: string;
  text: string;
  threadId?: string | null;
  timeoutMs?: number;
}): Promise<{
  ok: boolean;
  text: string;
  modelUsed: string;
  provider: string;
  threadId: string | null;
  timedOut?: boolean;
}> {
  const beforeRaw = await fetchRawBotWithMessages(params.botId);
  const beforeMsgs = Array.isArray(beforeRaw?.messages)
    ? (beforeRaw.messages as Array<Record<string, unknown>>)
    : [];
  const beforeCount = beforeMsgs.length;
  const effectiveThreadId =
    params.threadId ??
    (typeof beforeRaw?.threadId === "string" ? beforeRaw.threadId : null);

  const sendRes = await sendMausBotMessage({
    botId: params.botId,
    text: params.text,
    threadId: effectiveThreadId,
  });

  if (!sendRes.ok) {
    return {
      ok: false,
      text: `OpenMausBot Harness retornou HTTP ${sendRes.status}.`,
      modelUsed: "openmausbot/harness",
      provider: "openmausbot",
      threadId: effectiveThreadId,
    };
  }

  const deadline = Date.now() + (params.timeoutMs ?? 45_000);
  let sawBusy = false;

  while (Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, 750));
    const current = await fetchRawBotWithMessages(params.botId);
    if (!current) continue;

    const busy = Boolean(current.busy);
    if (busy) sawBusy = true;

    const msgs = Array.isArray(current.messages)
      ? (current.messages as Array<Record<string, unknown>>)
      : [];
    const newAssistantMsgs = msgs
      .slice(beforeCount)
      .filter((m) => m.role === "assistant" || m.sender === "bot" || m.from === "bot");

    if (!busy && (sawBusy || newAssistantMsgs.length > 0)) {
      const lastAssistant =
        newAssistantMsgs[newAssistantMsgs.length - 1] ??
        [...msgs].reverse().find((m) => m.role === "assistant");
      const replyText = lastAssistant ? extractMessageText(lastAssistant) : "";
      const norm = normalizeBot(current);
      return {
        ok: true,
        text:
          replyText ||
          `Missão concluída pelo bot **${norm.name}** no OpenMausBot. Abra a aba **OpenMausBot** para ver o histórico detalhado e eventuais cards de aprovação.`,
        modelUsed: norm.model ? `openmausbot/${norm.model}` : "openmausbot/local",
        provider: norm.provider || "openmausbot",
        threadId: norm.threadId ?? effectiveThreadId,
      };
    }
  }

  return {
    ok: true,
    timedOut: true,
    text: "O bot do **OpenMausBot** recebeu a missão e continua trabalhando em segundo plano (ou aguardando um card de aprovação). Acompanhe em tempo real na aba **OpenMausBot**.",
    modelUsed: "openmausbot/async",
    provider: "openmausbot",
    threadId: effectiveThreadId,
  };
}

export async function syncAllMudaAgentsToMausBot(organizationId: string) {
  const agents = await prisma.agent.findMany({
    where: { organizationId, isActive: true },
    orderBy: { createdAt: "asc" },
  });

  let created = 0;
  let linked = 0;
  let failed = 0;

  for (const agent of agents) {
    const res = await ensureLinkedMausBotForAgent(agent);
    if (!res) {
      failed++;
    } else if (res.created) {
      created++;
    } else {
      linked++;
    }
  }

  return { total: agents.length, created, linked, failed };
}

export async function importMausBotBotsToMuda(params: {
  organizationId: string;
  userId: string;
}) {
  const bots = await listMausBotBots();
  const existingAgents = await prisma.agent.findMany({
    where: { organizationId: params.organizationId },
    select: { id: true, handle: true, mausbotId: true, name: true },
  });

  let imported = 0;
  let skipped = 0;

  for (const bot of bots) {
    const already = existingAgents.find(
      (a) =>
        a.mausbotId === bot.id ||
        a.name.toLowerCase() === bot.name.toLowerCase()
    );
    if (already) {
      if (!already.mausbotId) {
        await prisma.agent.update({
          where: { id: already.id },
          data: { mausbotId: bot.id },
        });
      }
      skipped++;
      continue;
    }

    const baseHandle = slugify(bot.name) || "mausbot";
    const handleExists = existingAgents.some((a) => a.handle === baseHandle);
    const finalHandle = handleExists
      ? `${baseHandle}-${bot.id.slice(0, 4).toLowerCase()}`
      : baseHandle;

    await prisma.agent.create({
      data: {
        organizationId: params.organizationId,
        createdById: params.userId,
        name: bot.name,
        handle: finalHandle,
        role: bot.chiefOfStaff
          ? "Chief of Staff (OpenMausBot)"
          : "Agente Local OpenMausBot",
        description: `Bot importado do OpenMausBot (${[bot.provider, bot.model].filter(Boolean).join(" · ") || "CLI local"}).`,
        avatarColor: "#06b6d4",
        category: "CUSTOM",
        visibility: "COMPANY",
        autonomyMode: "AUTONOMOUS",
        writePolicy: "APPROVAL_REQUIRED",
        primaryModelId: "openrouter/llama-3.3-70b-free",
        executionEngine: "OPENMAUSBOT",
        mausbotId: bot.id,
        mausbotComputer: bot.computer ?? "none",
        systemPrompt: `Agente sincronizado com o bot "${bot.name}" no OpenMausBot Harness.`,
      },
    });
    imported++;
  }

  return { total: bots.length, imported, skipped };
}
