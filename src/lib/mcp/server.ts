import "server-only";
import { z } from "zod";
import { INSTRUCTIONS, TOOLS, ToolInputError, type ToolContext } from "./tools";

// A minimal MCP server over Streamable HTTP, without sessions: each POST
// carries one JSON-RPC message and gets a JSON reply. Only tools are offered.

/** Newest first; a client asking for another version gets the newest. */
export const PROTOCOL_VERSIONS = ["2025-11-25", "2025-06-18", "2025-03-26"];

type JsonRpcId = string | number;
type Message = { jsonrpc?: unknown; id?: unknown; method?: unknown; params?: unknown };

export function rpcError(id: JsonRpcId | null, code: number, message: string) {
  return { jsonrpc: "2.0" as const, id, error: { code, message } };
}

function rpcResult(id: JsonRpcId, result: unknown) {
  return { jsonrpc: "2.0" as const, id, result };
}

function describeZodError(error: z.ZodError): string {
  return error.issues.map((i) => (i.path.length ? `${i.path.join(".")}: ${i.message}` : i.message)).join("; ");
}

/** Handles one JSON-RPC message. Returns null for notifications, which get no reply. */
export async function handleMessage(msg: Message, ctx: ToolContext) {
  const isRequest = typeof msg.id === "string" || typeof msg.id === "number";
  if (msg.jsonrpc !== "2.0" || typeof msg.method !== "string") {
    return rpcError(isRequest ? (msg.id as JsonRpcId) : null, -32600, "Invalid request");
  }
  if (!isRequest) return null;
  const id = msg.id as JsonRpcId;
  const params = (msg.params && typeof msg.params === "object" ? msg.params : {}) as Record<string, unknown>;

  switch (msg.method) {
    case "initialize": {
      const asked = typeof params.protocolVersion === "string" ? params.protocolVersion : "";
      return rpcResult(id, {
        protocolVersion: PROTOCOL_VERSIONS.includes(asked) ? asked : PROTOCOL_VERSIONS[0],
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: "budgetbudie", title: "BudgetBudie", version: process.env.APP_VERSION ?? "dev" },
        instructions: INSTRUCTIONS,
      });
    }
    case "ping":
      return rpcResult(id, {});
    case "tools/list":
      return rpcResult(id, {
        tools: TOOLS.map((t) => ({
          name: t.name,
          title: t.title,
          description: t.description,
          inputSchema: t.inputSchema,
          annotations: { title: t.title, readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
        })),
      });
    case "tools/call": {
      const tool = TOOLS.find((t) => t.name === params.name);
      if (!tool) return rpcError(id, -32602, `Unknown tool: ${String(params.name)}`);
      try {
        const data = await tool.call(params.arguments, ctx);
        return rpcResult(id, { content: [{ type: "text", text: JSON.stringify(data) }] });
      } catch (error) {
        // Mistakes in the arguments go back to the caller so it can fix them.
        const text =
          error instanceof z.ZodError
            ? `Invalid arguments: ${describeZodError(error)}`
            : error instanceof ToolInputError
              ? error.message
              : "Something went wrong reading BudgetBudie. Try again.";
        if (!(error instanceof z.ZodError || error instanceof ToolInputError)) console.error(`[mcp] ${tool.name} failed`, error);
        return rpcResult(id, { content: [{ type: "text", text }], isError: true });
      }
    }
    default:
      return rpcError(id, -32601, `Method not found: ${msg.method}`);
  }
}
