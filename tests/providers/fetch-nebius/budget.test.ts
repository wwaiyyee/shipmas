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

it("routes an authenticated exact queue question through rate limiting and real evidence lookup without inference", async () => {
  const key="w".repeat(32);
  vi.stubEnv("FETCH_BACKEND_SECRET", key);
  vi.stubEnv("GEMINI_QUERY_DAILY_LIMIT","");
  vi.stubGlobal("fetch",vi.fn());
  vi.mocked(rpc).mockResolvedValueOnce(true).mockResolvedValueOnce(null);
  const response=await POST(new Request("https://app.test/api/intelligence/query",{
    method:"POST", headers:{authorization:"Bearer "+key},
    body:JSON.stringify({question:"@thehumanapi How many people are in the queue at Fixture Caf\u00e9?"}),
  }));
  expect(response.status).toBe(200);
  expect((await response.json()).data.assessment.verdict).toBe("INSUFFICIENT");
  expect(vi.mocked(rpc).mock.calls.map(c=>c[0])).toEqual(["human_rate","human_latest"]);
  expect(fetch).not.toHaveBeenCalled();
});
