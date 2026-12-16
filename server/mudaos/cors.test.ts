import type { IncomingMessage, ServerResponse } from "node:http";
import { afterEach, describe, expect, it } from "vitest";

import { applyMudaosCors } from "./routes.ts";

const ORIGINAL_CORS_ORIGIN = process.env.MUDAOS_CORS_ORIGIN;

afterEach(() => {
  if (ORIGINAL_CORS_ORIGIN === undefined) delete process.env.MUDAOS_CORS_ORIGIN;
  else process.env.MUDAOS_CORS_ORIGIN = ORIGINAL_CORS_ORIGIN;
});

function runCors(method: string, url: string, origin: string): { handled: boolean; headers: Map<string, string>; status: number | undefined } {
  const headers = new Map<string, string>();
  let status: number | undefined;
  const req = { method, url, headers: { origin } } as unknown as IncomingMessage;
  const res = {
    setHeader(name: string, value: string) {
      headers.set(name.toLowerCase(), value);
    },
    writeHead(code: number) {
      status = code;
    },
    end() {},
  } as unknown as ServerResponse;
  const handled = applyMudaosCors(req, res);
  return { handled, headers, status };
}

describe("applyMudaosCors", () => {
  it("reflects any origin on the public captcha endpoint even under a restrictive allowlist", () => {
    process.env.MUDAOS_CORS_ORIGIN = "https://mudaos.mudadigital.net";
    const { handled, headers } = runCors("GET", "/api/mudaos/auth/captcha", "https://example.vercel.app");
    expect(handled).toBe(false);
    expect(headers.get("access-control-allow-origin")).toBe("https://example.vercel.app");
    expect(headers.get("access-control-allow-credentials")).toBe("true");
  });

  it("answers the login preflight from an unlisted origin instead of leaving it without Allow-Origin", () => {
    process.env.MUDAOS_CORS_ORIGIN = "https://mudaos.mudadigital.net";
    const { handled, headers, status } = runCors("OPTIONS", "/api/mudaos/auth/login", "http://localhost:5173");
    expect(handled).toBe(true);
    expect(status).toBe(204);
    expect(headers.get("access-control-allow-origin")).toBe("http://localhost:5173");
  });

  it("still withholds Allow-Origin from unlisted origins outside the public auth endpoints", () => {
    process.env.MUDAOS_CORS_ORIGIN = "https://mudaos.mudadigital.net";
    const { headers } = runCors("GET", "/api/mudaos/overview", "https://example.vercel.app");
    expect(headers.has("access-control-allow-origin")).toBe(false);
  });

  it("matches a listed origin on protected paths, query string included", () => {
    process.env.MUDAOS_CORS_ORIGIN = "https://mudaos.mudadigital.net";
    const { headers } = runCors("GET", "/api/mudaos/overview?x=1", "https://mudaos.mudadigital.net");
    expect(headers.get("access-control-allow-origin")).toBe("https://mudaos.mudadigital.net");
  });
});
