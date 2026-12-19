import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { queryIntelligence } from "@/ai/query";
import { generateTask } from "@/agents/coordination";
import { assignmentId } from "@/contracts/fixtures.test-data";
import { inferenceSettings } from "@/integrations/inference";

vi.mock("server-only", () => ({}));
const venue = { locationId: assignmentId, name: "103 Coffee @ Sri Petaling", aliases: ["103 Coffee"] };
const model = "gemini-3.1-flash-lite";
function fixture(value: unknown, finishReason = "STOP") {
  return Response.json({
    modelVersion: model,
    candidates: [{ finishReason, content: { parts: [{ text: JSON.stringify(value) }] } }],
    usageMetadata: { promptTokenCount: 31, candidatesTokenCount: 6 },
  });
}
beforeEach(() => {
  vi.stubEnv("AI_PROVIDER", undefined);
  vi.stubEnv("GEMINI_API_KEY", "fixture");
  vi.stubGlobal("fetch", vi.fn());
});
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

it("classifies the question without inventing a wait time", async () => {
  vi.mocked(fetch).mockResolvedValueOnce(fixture({ kind: "QUEUE_COUNT" }));
  const result = await queryIntelligence("how long i need to queue for the cafe 103 coffee",
    [venue], async () => null);
  expect(result).toMatchObject({
    kind: "RESULT", provenance: "NO_ELIGIBLE_TASK", assessment: { verdict: "INSUFFICIENT" },
    meta: { provider: "gemini", modelId: model, inputTokens: 31, outputTokens: 6 },
  });
  const [url, init] = vi.mocked(fetch).mock.calls[0];
  expect(url).toBe(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`);
  expect(init?.headers).toMatchObject({ "x-goog-api-key": "fixture" });
  expect(JSON.parse(String(init?.body)).generationConfig.responseJsonSchema.required).toEqual(["kind"]);
});

it("accepts bounded task wording and rejects injected rewards or incomplete output", async () => {
  vi.mocked(fetch).mockResolvedValueOnce(fixture({ focus: "QUEUE" }))
    .mockResolvedValueOnce(fixture({ focus: "QUEUE", rewardPoints: 50 }))
    .mockResolvedValueOnce(fixture({ focus: "QUEUE" }, "MAX_TOKENS"));
  expect((await generateTask(venue)).draft.locationId).toBe(assignmentId);
  await expect(generateTask(venue)).rejects.toThrow("INVALID_OUTPUT");
  await expect(generateTask(venue)).rejects.toThrow("INVALID_OUTPUT");
});

it("does not retry, expose provider errors or fall back to Nebius", async () => {
  vi.mocked(fetch).mockResolvedValueOnce(new Response("private", { status: 429 }));
  await expect(generateTask(venue)).rejects.toThrow(/^UNAVAILABLE$/);
  vi.stubEnv("GEMINI_API_KEY", "");
  vi.stubEnv("NEBIUS_WORKER_ENABLED", "true");
  vi.stubEnv("GEMINI_WORKER_ENABLED", undefined);
  expect(inferenceSettings()).toMatchObject({ enabled: false, configured: false });
  await expect(generateTask(venue)).rejects.toThrow("CONFIG");
  expect(fetch).toHaveBeenCalledTimes(1);
});
