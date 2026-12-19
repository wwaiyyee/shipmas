import { afterEach, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/intelligence/query/route";
import { rpc } from "@/server/db/client";

vi.mock("server-only", () => ({}));
vi.mock("@/server/auth/request-owner", () => ({ requestOwner: vi.fn() }));
vi.mock("@/server/db/workflow", () => ({ enabledVenues: async () => [
  { locationId: "94f7854c-2fbf-48a2-90a6-b00534457d2a", name: "Fixture Café", aliases: [] },
] }));
vi.mock("@/server/db/client", async original => ({
  ...await original<typeof import("@/server/db/client")>(), rpc: vi.fn(),
}));

afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.resetAllMocks(); });
describe.each(["gemini", "nebius"])("%s budget", provider => {
  it.each([
    ["", 503], ["0", 503], ["10001", 503], ["1", 429],
  ] as const)("blocks inference when the cap is invalid or exhausted (%s)", async (cap, status) => {
    vi.stubEnv("AI_PROVIDER", provider);
    vi.stubEnv(provider.toUpperCase() + "_QUERY_DAILY_LIMIT", cap);
    vi.stubGlobal("fetch", vi.fn());
    vi.mocked(rpc).mockResolvedValue(false);
    const response = await POST(new Request("https://app.test/api/intelligence/query", {
      method: "POST", body: JSON.stringify({ question: "Queue at Fixture Café?" }),
    }));
    expect(response.status).toBe(status);
    if (cap === "1") expect(rpc).toHaveBeenCalledWith("human_query_slot", { daily: 1 }, expect.anything());
    else expect(rpc).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
  });
});
