import { prisma } from "./prisma";
import { decryptSecret } from "./crypto";

export interface ExternalExecutionResult {
  ok: boolean;
  mode: "LIVE" | "SANDBOX";
  statusCode?: number;
  summary: string;
  responsePreview?: string;
}

function parseJsonSafe(raw: string | null | undefined): Record<string, string> {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    return typeof parsed === "object" && parsed !== null ? parsed : {};
  } catch {
    return {};
  }
}

export async function executeExternalAppAction(params: {
  organizationId: string;
  providerKey: string;
  toolName: string;
  payload: Record<string, unknown>;
}): Promise<ExternalExecutionResult> {
  const conn = await prisma.appConnection.findFirst({
    where: {
      organizationId: params.organizationId,
      providerKey: params.providerKey,
    },
    orderBy: { updatedAt: "desc" },
  });

  if (!conn) {
    return {
      ok: false,
      mode: "SANDBOX",
      summary: `App "${params.providerKey}" não está conectado nesta empresa. Conecte-o em Apps & MCP.`,
    };
  }

  const config = parseJsonSafe(conn.configJson);
  const endpoint = config.target || config.endpoint || config.webhookUrl || "";

  let secretPlain: string | null = null;
  if (conn.vaultSecretId) {
    const sec = await prisma.vaultSecret.findFirst({
      where: {
        id: conn.vaultSecretId,
        organizationId: params.organizationId,
      },
    });
    if (sec) {
      try {
        secretPlain = decryptSecret(sec.encryptedValue, sec.iv, sec.authTag);
        await prisma.vaultSecret.update({
          where: { id: sec.id },
          data: { lastUsedAt: new Date() },
        });
      } catch {
        // ignore
      }
    }
  }

  // Also check if a VaultSecret matches providerKey directly (e.g. composio)
  if (!secretPlain) {
    const byProvider = await prisma.vaultSecret.findFirst({
      where: {
        organizationId: params.organizationId,
        providerKey: params.providerKey,
      },
      orderBy: { updatedAt: "desc" },
    });
    if (byProvider) {
      try {
        secretPlain = decryptSecret(
          byProvider.encryptedValue,
          byProvider.iv,
          byProvider.authTag
        );
      } catch {
        // ignore
      }
    }
  }

  // 1. Composio Gateway (500+ OAuth Apps — OpenMausBot pattern)
  if (params.providerKey === "composio" && secretPlain) {
    const actionName = String(
      params.payload.actionName || params.toolName || ""
    ).toUpperCase();
    try {
      const res = await fetch(
        `https://backend.composio.dev/api/v2/actions/${encodeURIComponent(actionName)}/execute`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-api-key": secretPlain,
          },
          body: JSON.stringify({
            input: params.payload.input ?? params.payload,
            connectedAccountId: config.connectedAccountId || undefined,
          }),
          signal: AbortSignal.timeout(15000),
        }
      );
      const text = await res.text();
      return {
        ok: res.ok,
        mode: "LIVE",
        statusCode: res.status,
        summary: res.ok
          ? `Ação Composio "${actionName}" executada com sucesso (HTTP ${res.status}).`
          : `Composio retornou HTTP ${res.status}.`,
        responsePreview: text.slice(0, 400),
      };
    } catch (err) {
      return {
        ok: false,
        mode: "LIVE",
        summary: `Falha ao chamar Composio: ${err instanceof Error ? err.message : "erro de rede"}`,
      };
    }
  }

  // 2. Remote MCP Server (JSON-RPC 2.0 tools/call over HTTP)
  if (
    params.providerKey === "mcp-server" &&
    endpoint.startsWith("http") &&
    !endpoint.includes(".internal")
  ) {
    try {
      const res = await fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(secretPlain ? { Authorization: `Bearer ${secretPlain}` } : {}),
        },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: Date.now(),
          method: "tools/call",
          params: {
            name: params.toolName,
            arguments: params.payload,
          },
        }),
        signal: AbortSignal.timeout(15000),
      });
      const text = await res.text();
      return {
        ok: res.ok,
        mode: "LIVE",
        statusCode: res.status,
        summary: res.ok
          ? `Tool MCP "${params.toolName}" executada em ${endpoint} (HTTP ${res.status}).`
          : `Servidor MCP retornou HTTP ${res.status}.`,
        responsePreview: text.slice(0, 400),
      };
    } catch (err) {
      return {
        ok: false,
        mode: "LIVE",
        summary: `Falha ao conectar no servidor MCP: ${err instanceof Error ? err.message : "erro de rede"}`,
      };
    }
  }

  // 3. Direct HTTP Webhook / Slack Webhook / WhatsApp Evolution API
  if (endpoint.startsWith("http")) {
    try {
      const bodyPayload =
        params.providerKey === "slack"
          ? {
              text: String(
                params.payload.message ||
                  params.payload.text ||
                  JSON.stringify(params.payload)
              ),
            }
          : params.providerKey === "whatsapp"
          ? {
              number: params.payload.to || params.payload.number || config.alertGroup,
              text: String(
                params.payload.message ||
                  params.payload.text ||
                  JSON.stringify(params.payload)
              ),
              ...params.payload,
            }
          : {
              source: "mudaos",
              tool: params.toolName,
              timestamp: new Date().toISOString(),
              payload: params.payload,
            };

      const res = await fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(secretPlain
            ? {
                Authorization: `Bearer ${secretPlain}`,
                apikey: secretPlain,
              }
            : {}),
        },
        body: JSON.stringify(bodyPayload),
        signal: AbortSignal.timeout(15000),
      });
      const text = await res.text();
      await prisma.appConnection.update({
        where: { id: conn.id },
        data: { lastSyncedAt: new Date() },
      });

      return {
        ok: res.ok,
        mode: "LIVE",
        statusCode: res.status,
        summary: res.ok
          ? `Disparo real executado em ${conn.name} (HTTP ${res.status}).`
          : `${conn.name} respondeu HTTP ${res.status}.`,
        responsePreview: text.slice(0, 400),
      };
    } catch (err) {
      return {
        ok: false,
        mode: "LIVE",
        summary: `Erro ao chamar ${conn.name}: ${err instanceof Error ? err.message : "erro de rede"}`,
      };
    }
  }

  // 4. Sandbox mode fallback when no real external URL/key is attached yet
  return {
    ok: true,
    mode: "SANDBOX",
    summary: `Ação "${params.toolName}" aprovada e registrada em modo SANDBOX para ${conn.name}. Informe a URL/Webhook ou chave OAuth/Composio em Apps & Cofre para disparo HTTP real.`,
    responsePreview: JSON.stringify(params.payload).slice(0, 300),
  };
}
