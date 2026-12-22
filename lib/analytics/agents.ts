import "server-only";
import { agentName, type Props } from "./events";
import { trackServer } from "./server";
import type { Verified } from "@/lib/license";

/**
 * Agent and installer use, which no browser event can see. Records the client's
 * product name, the tool and the component; never a search query, key, email or
 * address. Directories and scanners that identify themselves are left out;
 * command-line tools stay in, because agents install with them.
 */
const CRAWLER = /bot|crawl|spider|slurp|scanner|probe|harvest|measurement|discovery|agent-index/i;
const automated = (userAgent: string | null) => !userAgent || CRAWLER.test(userAgent);

/** A batch can hold any number of calls; a few are enough to show use. */
const MAX_PER_REQUEST = 10;
const SLUG = /^[a-z0-9-]{1,80}$/;

type Caller = { license: Verified; userId?: string | null };
type Message = { method?: unknown; params?: unknown };

const access = ({ license }: Caller): Props => ({ plan: license.ok ? license.license?.plan ?? "licensed" : "free" });

export async function trackMcp(req: Request, caller: Caller, messages: readonly unknown[], tools: ReadonlySet<string>) {
  const agent = req.headers.get("user-agent");
  if (automated(agent)) return;
  const base = { page_type: "mcp", path: new URL(req.url).pathname, label: agentName(agent), ...access(caller) };
  const events = messages.slice(0, MAX_PER_REQUEST).flatMap((item) => {
    const { method, params } = (item && typeof item === "object" ? item : {}) as Message;
    if (method === "initialize") return [trackServer("agent_connected", { userId: caller.userId }, base)];
    if (method !== "tools/call") return [];
    const { name, arguments: args } = (params && typeof params === "object" ? params : {}) as { name?: unknown; arguments?: unknown };
    if (typeof name !== "string" || !tools.has(name)) return [];
    const slug = args && typeof args === "object" ? (args as { slug?: unknown }).slug : undefined;
    return [trackServer("agent_tool_used", { userId: caller.userId }, { ...base, target: name, slug: typeof slug === "string" && SLUG.test(slug) ? slug : null })];
  });
  await Promise.all(events);
}

/** An MCP client met the sign-in wall. Compare with agent_connected on /mcp/pro. */
export async function trackSignInRequired(req: Request, reason: "missing" | "rejected") {
  const agent = req.headers.get("user-agent");
  if (automated(agent)) return;
  await trackServer("agent_sign_in_required", {}, { page_type: "mcp", path: new URL(req.url).pathname, label: agentName(agent), error: reason });
}

/** One component requested through the registry, by an installer, the CLI or an agent. */
export async function trackRegistry(req: Request, slug: string, license: Verified | null, served: boolean) {
  const agent = req.headers.get("user-agent");
  if (automated(agent)) return;
  await trackServer(served ? "registry_item_served" : "registry_item_refused", {}, {
    page_type: "registry", path: new URL(req.url).pathname.replace(/\/[^/]*$/, ""), label: agentName(agent), slug,
    ...(license ? access({ license }) : { plan: "free" }), ...(license && !license.ok ? { error: license.reason } : {}),
  });
}
