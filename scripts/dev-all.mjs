import { spawn } from "node:child_process";

const children = [
  spawn("pnpm", ["dev:server"], {
    env: { ...process.env, OMB_DEV_TRUST_LOCAL_BROWSER: "1" },
    stdio: "inherit",
  }),
  spawn("pnpm", ["dev"], {
    env: { ...process.env },
    stdio: "inherit",
  }),
];

function shutdown() {
  for (const child of children) {
    if (!child.killed) child.kill("SIGTERM");
  }
  process.exit(0);
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
