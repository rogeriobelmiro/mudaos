import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthContext } from "@/lib/auth";
import { decryptSecret } from "@/lib/crypto";
import { retrieveBrainContext } from "@/lib/brain";
import { executeAgentMission } from "@/lib/runtime";

/**
 * Built-in MudaOS MCP Server (JSON-RPC 2.0) — inspired by OpenMausBot's `openmausbot mcp`.
 * Allows external MCP clients (Claude Desktop, Cursor, n8n, scripts) to inspect the
 * company's agents, query Company Brain PMARIA, and dispatch missions.
 * Security barrier: external MCP clients CANNOT approve PendingApproval cards.
 */
async function authenticateMcp(req: Request): Promise<{
  organizationId: string;
  organizationName: string;
  actorUserId: string;
  actorName: string;
} | null> {
  const auth = await getAuthContext();
  if (auth) {
    return {
      organizationId: auth.organization.id,
      organizationName: auth.organization.name,
      actorUserId: auth.user.id,
      actorName: auth.user.name,
    };
  }

  const header = req.headers.get("authorization") || "";
  const token = header.replace(/^Bearer\s+/i, "").trim();
  if (!token) return null;

  const mcpSecrets = await prisma.vaultSecret.findMany({
    where: { category: "MCP" },
    include: { organization: { select: { id: true, name: true } } },
  });

  for (const sec of mcpSecrets) {
    try {
      const plain = decryptSecret(sec.encryptedValue, sec.iv, sec.authTag);
      if (plain === token) {
        return {
          organizationId: sec.organization.id,
          organizationName: sec.organization.name,
          actorUserId: sec.createdById || "mcp-client",
          actorName: `MCP Client (${sec.name})`,
        };
      }
    } catch {
      // ignore
    }
  }
  return null;
}

const MCP_TOOLS = [
  {
    name: "mudaos_list_agents",
    description: "Lista os agentes autônomos configurados na empresa no MudaOS.",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "mudaos_search_brain",
    description: "Pesquisa documentos e instruções na PMARIA da Empresa.",
    inputSchema: {
      type: "object",
      properties: { query: { type: "string" } },
      required: ["query"],
    },
  },
  {
    name: "mudaos_dispatch_agent",
    description:
      "Dispara uma missão para um agente do MudaOS pelo @handle (ações de escrita continuam exigindo aprovação humana na UI).",
    inputSchema: {
      type: "object",
      properties: {
        agentHandle: { type: "string" },
        objective: { type: "string" },
      },
      required: ["agentHandle", "objective"],
    },
  },
];

export async function POST(req: Request) {
  const ctx = await authenticateMcp(req);
  if (!ctx) {
    return NextResponse.json(
      {
        jsonrpc: "2.0",
        error: {
          code: -32001,
          message:
            "Não autorizado. Envie cookie de sessão ou Authorization: Bearer <segredo MCP do Cofre>.",
        },
      },
      { status: 401 }
    );
  }

  try {
    const body = (await req.json()) as {
      id?: string | number;
      method?: string;
      params?: Record<string, unknown>;
    };
    const id = body.id ?? 1;

    if (body.method === "initialize") {
      return NextResponse.json({
        jsonrpc: "2.0",
        id,
        result: {
          protocolVersion: "2024-11-05",
          serverInfo: { name: "MudaOS-MCP-Server", version: "1.0.0" },
          capabilities: { tools: {} },
        },
      });
    }

    if (body.method === "tools/list") {
      return NextResponse.json({
        jsonrpc: "2.0",
        id,
        result: { tools: MCP_TOOLS },
      });
    }

    if (body.method === "tools/call") {
      const toolName = String(body.params?.name || "");
      const args = (body.params?.arguments || {}) as Record<string, string>;

      if (toolName === "mudaos_list_agents") {
        const agents = await prisma.agent.findMany({
          where: { organizationId: ctx.organizationId },
          select: {
            handle: true,
            name: true,
            role: true,
            primaryModelId: true,
            pmariaTarget: true,
            autonomyMode: true,
          },
        });
        return NextResponse.json({
          jsonrpc: "2.0",
          id,
          result: { content: [{ type: "text", text: JSON.stringify(agents, null, 2) }] },
        });
      }

      if (toolName === "mudaos_search_brain") {
        const hits = await retrieveBrainContext({
          organizationId: ctx.organizationId,
          pmariaTarget: "COMPANY",
          query: args.query || "",
          limit: 5,
          requireMatch: true,
        });
        return NextResponse.json({
          jsonrpc: "2.0",
          id,
          result: { content: [{ type: "text", text: JSON.stringify(hits, null, 2) }] },
        });
      }

      if (toolName === "mudaos_dispatch_agent") {
        const handle = String(args.agentHandle || "").replace(/^@/, "").toLowerCase();
        const agent = await prisma.agent.findFirst({
          where: { organizationId: ctx.organizationId, handle },
        });
        if (!agent) {
          return NextResponse.json({
            jsonrpc: "2.0",
            id,
            error: { code: -32602, message: `Agente @${handle} não encontrado.` },
          });
        }
        const run = await executeAgentMission({
          organizationId: ctx.organizationId,
          organizationName: ctx.organizationName,
          agentId: agent.id,
          actorUserId: ctx.actorUserId,
          actorName: ctx.actorName,
          objective: String(args.objective || "Diagnóstico"),
        });
        return NextResponse.json({
          jsonrpc: "2.0",
          id,
          result: {
            content: [
              {
                type: "text",
                text: JSON.stringify({
                  runId: run.id,
                  status: run.status,
                  output: run.outputSummary,
                }),
              },
            ],
          },
        });
      }

      return NextResponse.json({
        jsonrpc: "2.0",
        id,
        error: { code: -32601, message: `Tool desconhecida: ${toolName}` },
      });
    }

    return NextResponse.json({
      jsonrpc: "2.0",
      id,
      error: { code: -32601, message: `Método MCP não suportado: ${body.method}` },
    });
  } catch (err) {
    return NextResponse.json(
      {
        jsonrpc: "2.0",
        error: {
          code: -32000,
          message: err instanceof Error ? err.message : "Erro MCP",
        },
      },
      { status: 400 }
    );
  }
}
