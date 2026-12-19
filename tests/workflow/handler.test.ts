import { afterEach, expect, it, vi } from "vitest";
import { workflowHandler } from "../../src/app/api/internal/workflow/handler";
import { POST } from "../../src/app/api/internal/workflow/route";
import { leaseTaskEvents, workerServices } from "../../src/server/tasks/services";
import { assignmentId } from "../../src/contracts/fixtures.test-data";

vi.mock("server-only", () => ({}));
vi.mock("../../src/server/tasks/services", () => ({
  leaseTaskEvents: vi.fn(),
  workerServices: { leaseDueEvents: vi.fn(), completeEvent: vi.fn(), finalizeAssessment: vi.fn() },
}));
afterEach(() => { vi.unstubAllEnvs(); vi.clearAllMocks(); });

const key = "w".repeat(32);
function request(token: string) {
  return new Request("https://example.org/api/internal/workflow", {
    method: "POST", headers: { authorization: "Bearer " + token },
  });
}
it("does not lease events with missing storage or invalid credentials", async () => {
  vi.stubEnv("INTERNAL_WORKER_SECRET", key);
  vi.mocked(leaseTaskEvents).mockRejectedValueOnce(new Error("missing storage"));
  expect((await POST(request("x".repeat(32)))).status).toBe(401);
  expect(leaseTaskEvents).not.toHaveBeenCalled();
  expect((await POST(request(key))).status).toBe(503);
  expect(workerServices.leaseDueEvents).not.toHaveBeenCalled();
});

it("handles one leased expiry through P2 and acknowledges its exact lease", async () => {
  vi.stubEnv("INTERNAL_WORKER_SECRET", key);
  vi.mocked(workerServices.leaseDueEvents).mockResolvedValue([{
    type: "TASK_EXPIRY", taskId: assignmentId, eventId: "event", leaseId: "lease",
    attempts: 1, dueAt: new Date().toISOString(), dedupeKey: "expiry",
    leaseUntil: new Date(Date.now() + 30000).toISOString(),
  }]);
  const post = workflowHandler(async () => [
    { load: vi.fn(), saveOnce: vi.fn() }, [{ locationId: assignmentId, name: "Fixture", aliases: [] }],
  ]);
  expect(await (await post(request(key))).json()).toEqual({ data: { processed: 1 } });
  expect(workerServices.leaseDueEvents).toHaveBeenCalledWith(1);
  expect(workerServices.finalizeAssessment).toHaveBeenCalledWith(assignmentId);
  expect(workerServices.completeEvent).toHaveBeenCalledWith("event", "lease");
});

it.each(["gemini", "nebius"])("finalizes expiry without %s or consuming draft retries", async provider => {
  vi.stubEnv("INTERNAL_WORKER_SECRET", key);
  vi.stubEnv("AI_PROVIDER", provider);
  vi.stubEnv(provider.toUpperCase() + "_WORKER_ENABLED", "false");
  vi.mocked(leaseTaskEvents).mockResolvedValueOnce([{
    type: "TASK_EXPIRY", taskId: assignmentId, eventId: "expiry", leaseId: "token",
    attempts: 1, dueAt: new Date().toISOString(), dedupeKey: "expiry",
    leaseUntil: new Date(Date.now() + 30000).toISOString(),
  }]).mockResolvedValueOnce([]);
  expect(await (await POST(request(key))).json()).toEqual({data:{processed:1,inference:"disabled"}});
  expect(workerServices.finalizeAssessment).toHaveBeenCalledWith(assignmentId);
  expect(workerServices.completeEvent).toHaveBeenCalledWith("expiry","token");
  expect(await (await POST(request(key))).json()).toEqual({data:{processed:0,inference:"disabled"}});
  expect(workerServices.leaseDueEvents).not.toHaveBeenCalled();
});
