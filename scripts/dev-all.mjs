import { spawn } from "node:child_process";
import { join } from "node:path";

const root = process.cwd();
const mausbotDir = join(root, "openmausbot");

const children = [
  spawn("pnpm", ["dev:server"], {
    cwd: mausbotDir,
    env: { ...process.env, OMB_DEV_TRUST_LOCAL_BROWSER: "1" },
    stdio: "inherit",
  }),
  spawn("pnpm", ["dev"], {
    cwd: mausbotDir,
    env: { ...process.env },
    stdio: "inherit",
  }),
  spawn("pnpm", ["dev"], {
    cwd: root,
    env: { ...process.env },
    stdio: "inherit",
  }),
];

function shutdown() {
  for (const child of children) {
    if (!child.killed) {
      child.kill("SIGTERM");
    }
  }
  process.exit(0);
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
