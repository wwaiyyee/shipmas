import { beforeEach, expect, it, vi } from "vitest";
import { drainTaskEvents } from "@/agents/drain-task-events";
const { lease, processEvent } = vi.hoisted(() => ({ lease: vi.fn(), processEvent: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/server/tasks/services", () => ({ leaseTaskEvents: lease, workerServices: {} }));
vi.mock("@/agents/workflow", () => ({ processWorkflowEvent: processEvent }));
beforeEach(() => { vi.resetAllMocks(); });
it("stops on an empty queue after processing a leased task", async () => {
  const event = { type: "TASK_EXPIRY" };
  lease.mockResolvedValueOnce([event]).mockResolvedValue([]);
  await drainTaskEvents();
  expect(processEvent).toHaveBeenCalledWith(event, {}, expect.any(Function));
  expect(lease).toHaveBeenCalledTimes(2);
});
it("bounds work even with a backlog", async () => {
  lease.mockResolvedValue([{ type: "TASK_EXPIRY" }]);
  await drainTaskEvents();
  expect(processEvent).toHaveBeenCalledTimes(5);
});
it("leaves retry timing to the durable queue after failure", async () => {
  lease.mockResolvedValue([{ type: "TASK_EXPIRY" }]);
  processEvent.mockRejectedValue(new Error("failure"));
  await drainTaskEvents();
  expect(lease).toHaveBeenCalledTimes(1);
});
