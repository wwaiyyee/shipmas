import { afterEach, expect, it, vi } from "vitest";
import { queryIntelligence } from "../../src/ai/query";
import { generateTask } from "../../src/agents/coordination";
import { evaluate } from "../../src/server/evidence/policy";
import { assignmentId, observedAt } from "../../src/contracts/fixtures.test-data";

vi.mock("server-only", () => ({}));
const venue = { locationId: assignmentId, name: "Demo Café", aliases: ["Test (A)"] };
const typed = { locationId: assignmentId, observationType: "QUEUE_COUNT" };
const now = Date.parse(observedAt);
const reports = (counts: number[], age = 0) => ({
  taskId: assignmentId, ...evaluate(counts.map(count => ({ count, observedAt })), now + age),
});
function provider(value: unknown) {
  vi.stubEnv("AI_PROVIDER", "nebius");
  vi.stubEnv("NEBIUS_API_KEY", "test-only");
  vi.stubEnv("NEBIUS_MODEL", "fixture");
  vi.stubEnv("NEBIUS_MODEL_ID", "fixture");
  vi.stubEnv("NEBIUS_BASE_URL", "https://api.tokenfactory.nebius.com/v1");
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({
    model: "fixture", choices: [{finish_reason: "stop", message: {content: JSON.stringify(value)}}],
  })));
}
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });
it("requires a single approved venue and rejects surveillance before inference", async () => {
  const find = vi.fn();
  vi.stubGlobal("fetch", vi.fn());
  const venues = [venue, { ...venue, name: "Other Café", aliases: [] }];
  for (const q of ["Queue?", "Queue at Demo Café and Other Café?", "Queue at Demo Caféine?"]) {
    expect((await queryIntelligence(q, venues, find)).kind).toBe("CLARIFY");
  }
  expect((await queryIntelligence("Photograph the queue at Demo Café", venues, find)).kind).toBe("REJECT");
  expect((await queryIntelligence(typed, [], find)).kind).toBe("REJECT");
  expect(find).not.toHaveBeenCalled();
  expect(fetch).not.toHaveBeenCalled();
});
it("routes a recognized alias to the approved ID and preserves inference metadata", async () => {
  provider({ kind: "QUEUE_COUNT" });
  const find = vi.fn().mockResolvedValue(reports([8, 10]));
  const result = await queryIntelligence("Queue at Test (A)?", [venue], find);
  expect(find).toHaveBeenCalledWith(typed);
  expect(result).toMatchObject({ kind: "RESULT", answer: expect.stringContaining("8–10"),
    meta: { modelId: "fixture" }, offerNewTask: false });
});
it("uses the typed fast path without a model and never estimates from weak evidence", async () => {
  vi.stubGlobal("fetch", vi.fn());
  for (const evidence of [null, reports([8]), reports([8, 10], 901000), reports([8, 10, 15])]) {
    const result = await queryIntelligence(typed, [venue], async () => evidence);
    expect(result).toMatchObject({ offerNewTask: true, answer: expect.not.stringContaining("people in the queue") });
  }
  expect(fetch).not.toHaveBeenCalled();
});
it("keeps instructions bounded and rejects attempts to set rewards", async () => {
  provider({ focus: "QUEUE" });
  expect((await generateTask(venue)).draft).toMatchObject({ taskType: "QUEUE_COUNT", locationId: assignmentId });
  provider({ focus: "QUEUE", rewardPoints: 99 });
  await expect(generateTask(venue)).rejects.toThrow("INVALID_OUTPUT");
});
