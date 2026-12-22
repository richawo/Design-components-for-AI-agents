import { beforeEach, describe, expect, it, vi } from "vitest";
const f = vi.hoisted(() => ({ track: vi.fn(async (..._args: unknown[]) => {}) }));
vi.mock("@/lib/analytics/server", () => ({ trackServer: f.track }));
import { trackMcp, trackRegistry, trackSignInRequired } from "@/lib/analytics/agents";
import { mcpPost } from "@/lib/mcp-http";

const TOOLS = new Set(["get_component", "search_components"]);
const free = { ok: false as const, reason: "missing" as const };
const request = (path: string, agent: string | null = "claude-code/2.1", body?: unknown) => new Request(`https://design.yaps.ai${path}`, {
  ...(body ? { method: "POST", body: JSON.stringify(body) } : {}), headers: agent ? { "user-agent": agent } : {},
});
const call = (name: string, args: Record<string, unknown>) => ({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } });
beforeEach(() => f.track.mockClear());

describe("agent use", () => {
  it("records connections and tool calls without the search text", async () => {
    await trackMcp(request("/mcp"), { license: free, userId: "user-1" }, [{ method: "initialize" }, call("get_component", { slug: "chart-waffle" }), call("search_components", { query: "private words" })], TOOLS);
    expect(f.track.mock.calls.map(([name]) => name)).toEqual(["agent_connected", "agent_tool_used", "agent_tool_used"]);
    expect(f.track).toHaveBeenNthCalledWith(2, "agent_tool_used", { userId: "user-1" }, expect.objectContaining({ page_type: "mcp", path: "/mcp", label: "claude-code", plan: "free", target: "get_component", slug: "chart-waffle" }));
    expect(JSON.stringify(f.track.mock.calls)).not.toContain("private words");
  });

  it("ignores crawlers, unknown tools, unsafe slugs and oversized batches", async () => {
    await trackMcp(request("/mcp", "mcpregistry-bot/1.0"), { license: free }, [{ method: "initialize" }], TOOLS);
    await trackMcp(request("/mcp", null), { license: free }, [{ method: "initialize" }], TOOLS);
    await trackMcp(request("/mcp"), { license: free }, [null, 4, { method: "tools/list" }, call("anything", {})], TOOLS);
    expect(f.track).not.toHaveBeenCalled();
    await trackMcp(request("/mcp"), { license: free }, [call("get_component", { slug: "Not a slug <b>" })], TOOLS);
    expect(f.track).toHaveBeenCalledWith("agent_tool_used", expect.anything(), expect.objectContaining({ slug: null }));
    f.track.mockClear();
    await trackMcp(request("/mcp"), { license: free }, Array.from({ length: 500 }, () => ({ method: "initialize" })), TOOLS);
    expect(f.track).toHaveBeenCalledTimes(10);
  });

  it("records registry results, keeping command-line installs", async () => {
    await trackRegistry(request("/api/registry/chart-waffle", "curl/8.7.1"), "chart-waffle", null, true);
    expect(f.track).toHaveBeenLastCalledWith("registry_item_served", {}, { page_type: "registry", path: "/api/registry", label: "curl", slug: "chart-waffle", plan: "free" });
    await trackRegistry(request("/r/pro/hero-prism.json"), "hero-prism", { ok: false, reason: "expired" }, false);
    expect(f.track).toHaveBeenLastCalledWith("registry_item_refused", {}, expect.objectContaining({ slug: "hero-prism", error: "expired" }));
  });

  it("reports the sign-in wall and still answers normally", async () => {
    const refused = await mcpPost(request("/mcp/pro", undefined, { jsonrpc: "2.0", id: 1, method: "initialize" }), "signed-in");
    expect(refused.status).toBe(401);
    expect(f.track).toHaveBeenCalledWith("agent_sign_in_required", {}, expect.objectContaining({ path: "/mcp/pro", label: "claude-code", error: "missing" }));
    f.track.mockClear();
    const open = await mcpPost(request("/mcp", undefined, { jsonrpc: "2.0", id: 1, method: "initialize" }), "open");
    expect(open.status).toBe(200);
    expect(f.track).toHaveBeenCalledWith("agent_connected", { userId: undefined }, expect.objectContaining({ path: "/mcp" }));
    await trackSignInRequired(request("/mcp/pro", "agent-evidence-scanner/1"), "missing");
    expect(f.track).toHaveBeenCalledTimes(1);
  });
});
