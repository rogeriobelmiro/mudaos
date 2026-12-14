import { createHash, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import { EventEmitter } from "node:events";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export interface LocalBotSummary {
  id: string;
  name: string;
  model?: string;
}

export interface LocalNodeRecord {
  id: string;
  name: string;
  localUrl: string;
  tokenHash: string;
  tokenPrefix: string;
  hostname?: string;
  platform?: string;
  version?: string;
  bots: LocalBotSummary[];
  createdAt: string;
  lastSeenAt: string | null;
}

export interface PublicLocalNode {
  id: string;
  name: string;
  localUrl: string;
  tokenPrefix: string;
  hostname?: string;
  platform?: string;
  version?: string;
  bots: LocalBotSummary[];
  online: boolean;
  createdAt: string;
  lastSeenAt: string | null;
}

export interface LocalNodeTask {
  id: string;
  nodeId: string;
  action: "bot_message" | "pmaria_scan";
  botId?: string;
  botName?: string;
  prompt: string;
  payload?: Record<string, unknown>;
  requestedBy: string;
  status: "queued" | "running" | "completed" | "failed";
  output?: string;
  error?: string;
  createdAt: string;
  startedAt?: string | null;
  completedAt?: string | null;
}

export interface LocalNodesState {
  nodes: LocalNodeRecord[];
  tasks: LocalNodeTask[];
}

const ONLINE_WINDOW_MS = 60_000;
const MAX_STORED_TASKS = 100;
const nodeEvents = new EventEmitter();
nodeEvents.setMaxListeners(100);

function hashNodeToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

function tokensMatch(token: string, expectedHash: string): boolean {
  const actual = Buffer.from(hashNodeToken(token), "hex");
  const expected = Buffer.from(expectedHash, "hex");
  if (actual.length !== expected.length) return false;
  return timingSafeEqual(actual, expected);
}

function getLocalNodesFile(tenantDir: string): string {
  return join(tenantDir, "local-nodes.json");
}

export function loadLocalNodesState(tenantDir: string): LocalNodesState {
  const file = getLocalNodesFile(tenantDir);
  if (!existsSync(file)) return { nodes: [], tasks: [] };
  try {
    const parsed = JSON.parse(readFileSync(file, "utf8")) as Partial<LocalNodesState>;
    return {
      nodes: Array.isArray(parsed.nodes) ? parsed.nodes : [],
      tasks: Array.isArray(parsed.tasks) ? parsed.tasks : [],
    };
  } catch {
    return { nodes: [], tasks: [] };
  }
}

function saveLocalNodesState(tenantDir: string, state: LocalNodesState): void {
  mkdirSync(tenantDir, { recursive: true });
  const trimmed: LocalNodesState = {
    nodes: state.nodes,
    tasks: state.tasks.slice(0, MAX_STORED_TASKS),
  };
  writeFileSync(getLocalNodesFile(tenantDir), JSON.stringify(trimmed, null, 2), "utf8");
}

function toPublicNode(node: LocalNodeRecord): PublicLocalNode {
  const lastMs = node.lastSeenAt ? new Date(node.lastSeenAt).getTime() : 0;
  const online = Number.isFinite(lastMs) && lastMs > 0 && Date.now() - lastMs <= ONLINE_WINDOW_MS;
  return {
    id: node.id,
    name: node.name,
    localUrl: node.localUrl,
    tokenPrefix: node.tokenPrefix,
    ...(node.hostname ? { hostname: node.hostname } : {}),
    ...(node.platform ? { platform: node.platform } : {}),
    ...(node.version ? { version: node.version } : {}),
    bots: Array.isArray(node.bots) ? node.bots : [],
    online,
    createdAt: node.createdAt,
    lastSeenAt: node.lastSeenAt,
  };
}

export function listPublicLocalNodes(tenantDir: string): {
  nodes: PublicLocalNode[];
  tasks: LocalNodeTask[];
} {
  const state = loadLocalNodesState(tenantDir);
  return {
    nodes: state.nodes.map(toPublicNode),
    tasks: state.tasks,
  };
}

export function createLocalNode(
  tenantDir: string,
  input: { name: string; localUrl?: string },
): { node: PublicLocalNode; nodeToken: string } {
  const state = loadLocalNodesState(tenantDir);
  const nodeToken = `mn_${randomBytes(24).toString("hex")}`;
  const cleanUrl = (input.localUrl?.trim() || "http://127.0.0.1:8799").replace(/\/+$/, "");
  const record: LocalNodeRecord = {
    id: `node_${randomUUID().slice(0, 8)}`,
    name: input.name.trim() || "Meu Computador",
    localUrl: cleanUrl,
    tokenHash: hashNodeToken(nodeToken),
    tokenPrefix: `${nodeToken.slice(0, 10)}...`,
    bots: [],
    createdAt: new Date().toISOString(),
    lastSeenAt: null,
  };
  state.nodes.unshift(record);
  saveLocalNodesState(tenantDir, state);
  return { node: toPublicNode(record), nodeToken };
}

export function deleteLocalNode(tenantDir: string, nodeId: string): boolean {
  const state = loadLocalNodesState(tenantDir);
  const before = state.nodes.length;
  state.nodes = state.nodes.filter((n) => n.id !== nodeId);
  if (state.nodes.length === before) return false;
  state.tasks = state.tasks.filter((t) => t.nodeId !== nodeId);
  saveLocalNodesState(tenantDir, state);
  return true;
}

export function findLocalNodeByToken(
  token: string,
  tenantDirs: Array<{ tenantId: string; dir: string }>,
): { tenantId: string; dir: string; node: LocalNodeRecord } | null {
  const clean = token.trim();
  if (!clean) return null;
  for (const entry of tenantDirs) {
    const state = loadLocalNodesState(entry.dir);
    for (const node of state.nodes) {
      if (node.tokenHash && tokensMatch(clean, node.tokenHash)) {
        return { tenantId: entry.tenantId, dir: entry.dir, node };
      }
    }
  }
  return null;
}

export function recordNodeHeartbeat(
  tenantDir: string,
  nodeId: string,
  payload: {
    hostname?: string;
    platform?: string;
    localUrl?: string;
    version?: string;
    bots?: LocalBotSummary[];
  },
): PublicLocalNode | null {
  const state = loadLocalNodesState(tenantDir);
  const idx = state.nodes.findIndex((n) => n.id === nodeId);
  if (idx === -1) return null;
  const current = state.nodes[idx]!;
  const updated: LocalNodeRecord = {
    ...current,
    ...(payload.hostname ? { hostname: payload.hostname.trim().slice(0, 120) } : {}),
    ...(payload.platform ? { platform: payload.platform.trim().slice(0, 60) } : {}),
    ...(payload.localUrl ? { localUrl: payload.localUrl.trim().replace(/\/+$/, "") } : {}),
    ...(payload.version ? { version: payload.version.trim().slice(0, 40) } : {}),
    ...(Array.isArray(payload.bots)
      ? {
          bots: payload.bots
            .filter((b) => b && typeof b.id === "string" && typeof b.name === "string")
            .map((b) => ({
              id: b.id,
              name: b.name,
              ...(typeof b.model === "string" ? { model: b.model } : {}),
            })),
        }
      : {}),
    lastSeenAt: new Date().toISOString(),
  };
  state.nodes[idx] = updated;
  saveLocalNodesState(tenantDir, state);
  return toPublicNode(updated);
}

export function enqueueLocalNodeTask(
  tenantDir: string,
  input: {
    nodeId: string;
    botId?: string;
    botName?: string;
    prompt: string;
    action?: "bot_message" | "pmaria_scan";
    payload?: Record<string, unknown>;
    requestedBy: string;
  },
): LocalNodeTask {
  const state = loadLocalNodesState(tenantDir);
  const task: LocalNodeTask = {
    id: `ntask_${randomUUID().slice(0, 8)}`,
    nodeId: input.nodeId,
    action: input.action ?? "bot_message",
    ...(input.botId ? { botId: input.botId } : {}),
    ...(input.botName ? { botName: input.botName } : {}),
    prompt: input.prompt,
    ...(input.payload ? { payload: input.payload } : {}),
    requestedBy: input.requestedBy,
    status: "queued",
    createdAt: new Date().toISOString(),
  };
  state.tasks.unshift(task);
  saveLocalNodesState(tenantDir, state);
  nodeEvents.emit(`task:${input.nodeId}`);
  return task;
}

export function claimNextLocalNodeTask(tenantDir: string, nodeId: string): LocalNodeTask | null {
  const state = loadLocalNodesState(tenantDir);
  // FIFO among queued tasks for this node
  for (let i = state.tasks.length - 1; i >= 0; i--) {
    const t = state.tasks[i]!;
    if (t.nodeId === nodeId && t.status === "queued") {
      t.status = "running";
      t.startedAt = new Date().toISOString();
      saveLocalNodesState(tenantDir, state);
      return t;
    }
  }
  return null;
}

export async function waitForNextNodeTask(
  tenantDir: string,
  nodeId: string,
  timeoutMs = 20_000,
): Promise<LocalNodeTask | null> {
  const immediate = claimNextLocalNodeTask(tenantDir, nodeId);
  if (immediate) return immediate;

  return new Promise((resolve) => {
    const eventKey = `task:${nodeId}`;
    let settled = false;
    const onWake = () => {
      if (settled) return;
      const claimed = claimNextLocalNodeTask(tenantDir, nodeId);
      if (claimed) {
        settled = true;
        cleanup();
        resolve(claimed);
      }
    };
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(null);
    }, timeoutMs);
    const cleanup = () => {
      clearTimeout(timer);
      nodeEvents.off(eventKey, onWake);
    };
    nodeEvents.on(eventKey, onWake);
  });
}

export function completeLocalNodeTask(
  tenantDir: string,
  nodeId: string,
  taskId: string,
  result: { ok: boolean; output?: string; error?: string },
): LocalNodeTask | null {
  const state = loadLocalNodesState(tenantDir);
  const idx = state.tasks.findIndex((t) => t.id === taskId && t.nodeId === nodeId);
  if (idx === -1) return null;
  const current = state.tasks[idx]!;
  const updated: LocalNodeTask = {
    ...current,
    status: result.ok ? "completed" : "failed",
    ...(result.output !== undefined ? { output: result.output.slice(0, 15_000) } : {}),
    ...(result.error !== undefined ? { error: result.error.slice(0, 2_000) } : {}),
    completedAt: new Date().toISOString(),
  };
  state.tasks[idx] = updated;
  saveLocalNodesState(tenantDir, state);
  return updated;
}
