import { NextResponse, type NextRequest } from "next/server";
import { authenticateBearer } from "@/lib/api-tokens";
import { todayIn } from "@/lib/dates";
import { handleMessage, PROTOCOL_VERSIONS, rpcError } from "@/lib/mcp/server";

export const dynamic = "force-dynamic";

const MAX_BODY_BYTES = 256 * 1024;

/**
 * Read-only MCP endpoint (Streamable HTTP). Authenticate with a personal
 * access token from Settings: `Authorization: Bearer bb_…`.
 */
export async function POST(req: NextRequest) {
  // A web page can't call this with someone's token, but reject cross-site
  // requests anyway, as the MCP spec asks, to rule out DNS rebinding.
  const origin = req.headers.get("origin");
  if (origin) {
    const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
    let originHost = "";
    try {
      originHost = new URL(origin).host;
    } catch {}
    if (originHost !== host) return NextResponse.json(rpcError(null, -32600, "Cross-origin requests aren't allowed."), { status: 403 });
  }

  const current = await authenticateBearer(req.headers.get("authorization"));
  if (!current) {
    return NextResponse.json(rpcError(null, -32001, "Add a valid BudgetBudie access token (Settings → Claude access)."), {
      status: 401,
      headers: { "WWW-Authenticate": 'Bearer realm="BudgetBudie"' },
    });
  }

  const version = req.headers.get("mcp-protocol-version");
  if (version && !PROTOCOL_VERSIONS.includes(version)) {
    return NextResponse.json(rpcError(null, -32600, `Unsupported MCP protocol version: ${version}`), { status: 400 });
  }

  const body = await req.text();
  if (body.length > MAX_BODY_BYTES) return NextResponse.json(rpcError(null, -32600, "Request too large."), { status: 413 });
  let msg: unknown;
  try {
    msg = JSON.parse(body);
  } catch {
    return NextResponse.json(rpcError(null, -32700, "Parse error"), { status: 400 });
  }
  if (!msg || typeof msg !== "object" || Array.isArray(msg)) {
    return NextResponse.json(rpcError(null, -32600, "Send one JSON-RPC message per request."), { status: 400 });
  }

  const reply = await handleMessage(msg, { ...current, today: todayIn(current.household.timezone) });
  if (!reply) return new NextResponse(null, { status: 202 });
  return NextResponse.json(reply);
}

// No server-sent event stream and no sessions to end.
function notAllowed() {
  return new NextResponse(null, { status: 405, headers: { Allow: "POST" } });
}
export { notAllowed as GET, notAllowed as DELETE };
