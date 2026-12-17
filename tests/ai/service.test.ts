import { afterEach, expect, it, vi } from "vitest";
import { assignmentId } from "../../src/contracts/fixtures.test-data";
import { isFetchCaller, runIntelligenceQuery } from "../../src/ai/service";
import { createDraftResolver } from "../../src/ai/resolve";
import { findLatestEligibleEvidence } from "../../src/server/tasks/services";

vi.mock("server-only", () => ({}));
vi.mock("../../src/server/tasks/services", () => ({ findLatestEligibleEvidence: vi.fn() }));
const venue = { name: "Sample Café", locationId: assignmentId, aliases: [] };
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.clearAllMocks(); });

it("distinguishes guests from Fetch and refuses an invalid service key", () => {
  const key = "k".repeat(32);
  vi.stubEnv("FETCH_BACKEND_SECRET", key);
  const req = (value?: string) => new Request("https://example.org", {
    headers: value ? { authorization: "Bearer " + value } : {},
  });
  expect(isFetchCaller(req())).toBe(false);
  expect(isFetchCaller(req(key))).toBe(true);
  expect(() => isFetchCaller(req("a".repeat(32)))).toThrow("UNAUTHENTICATED");
});

it("calls P2 retrieval for approved typed queries and excludes caller-supplied venue lists", async () => {
  vi.mocked(findLatestEligibleEvidence).mockResolvedValue(null);
  const input = { locationId: assignmentId, observationType: "QUEUE_COUNT" };
  await expect(runIntelligenceQuery(input, [venue])).resolves.toMatchObject({
    kind: "RESULT", assessment: { verdict: "INSUFFICIENT" }, provenance: "NO_ELIGIBLE_TASK",
  });
  await expect(runIntelligenceQuery({ ...input, venues: [venue] }, [venue])).rejects.toThrow();
  expect(findLatestEligibleEvidence).toHaveBeenCalledTimes(1);
});

it("records clarification before ack and reuses a stored draft without new inference", async () => {
  vi.stubGlobal("fetch", vi.fn());
  const draft = { taskType: "QUEUE_COUNT", locationId: assignmentId, title: "Queue", instructions: "Count" };
  const store = {
    load: vi.fn().mockResolvedValueOnce({ kind: "PENDING", question: "Which queue?" })
      .mockResolvedValueOnce({ kind: "DRAFT", draft }),
    saveOnce: vi.fn().mockResolvedValue({ kind: "CLARIFY" }),
  };
  const resolve = createDraftResolver(store, [venue]);
  expect(await resolve(assignmentId)).toBeNull();
  expect(store.saveOnce).toHaveBeenCalledWith(assignmentId, { kind: "CLARIFY" });
  expect(await resolve(assignmentId)).toEqual(draft);
  expect(fetch).not.toHaveBeenCalled();
});
