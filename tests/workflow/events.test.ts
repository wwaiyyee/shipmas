import fc from "fast-check";
import { expect, it, vi } from "vitest";
import { processWorkflowEvent } from "../../src/agents/workflow";
import { assignmentId } from "../../src/contracts/fixtures.test-data";

function setup(counts: number[]) {
  const now = new Date().toISOString();
  const event = { eventId: "event", leaseId: "lease", attempts: 1, dueAt: now,
    dedupeKey: "dedupe", leaseUntil: new Date(Date.now() + 30000).toISOString(),
    type: "OBSERVATION_SUBMITTED" as const, taskId: assignmentId };
  const services = {
    listValidSubmissions: vi.fn().mockResolvedValue(counts.map((count, i) => ({
      count, submissionId: String(i), observedAt: now, receivedAt: now,
    }))),
    createTask: vi.fn(), finalizeAssessment: vi.fn(), requestAdditionalObservation: vi.fn(),
    completeEvent: vi.fn(), failEvent: vi.fn(),
  };
  return { services, event };
}

it.each([[ [8], 0, 0 ], [[8, 10], 0, 1], [[8, 11], 1, 0], [[8, 11, 9], 0, 1]] as const)(
  "handles counts %j", async (counts, additional, finalized) => {
    const { services, event } = setup([...counts]);
    await processWorkflowEvent(event, services, vi.fn());
    expect(services.requestAdditionalObservation).toHaveBeenCalledTimes(additional);
    expect(services.finalizeAssessment).toHaveBeenCalledTimes(finalized);
    expect(services.completeEvent).toHaveBeenCalledWith("event", "lease");
  });

it("delegates expiry even without reports and returns failures to the repository", async () => {
  const { services, event } = setup([]);
  services.finalizeAssessment.mockRejectedValueOnce(new Error("offline"));
  await expect(processWorkflowEvent({ ...event, type: "TASK_EXPIRY" }, services, vi.fn()))
    .rejects.toThrow("offline");
  expect(services.failEvent).toHaveBeenCalledWith("event", "lease");
  expect(services.completeEvent).not.toHaveBeenCalled();
});

it("reuses the draft and dedupe key across leases after an ambiguous ack", async () => {
  const { services, event } = setup([]);
  const request = { ...event, type: "REQUEST_CREATED" as const, requestId: assignmentId };
  const draft = { taskType: "QUEUE_COUNT" as const, locationId: assignmentId,
    title: "Queue", instructions: "Count only." };
  services.completeEvent.mockRejectedValueOnce(new Error("lost ack"));
  await expect(processWorkflowEvent(request, services, async () => draft)).rejects.toThrow("lost ack");
  await processWorkflowEvent({ ...request, leaseId: "retry" }, services, async () => draft);
  expect(services.createTask.mock.calls[0]).toEqual(services.createTask.mock.calls[1]);
  expect(services.createTask).toHaveBeenCalledWith({ requestId: assignmentId, draft, idempotencyKey: "dedupe" });
  expect(services.failEvent).not.toHaveBeenCalled();
});

it("handles delayed conflicting reports without losing the expiry or swallowing outages", async () => {
  await fc.assert(fc.asyncProperty(
    fc.integer({min:0,max:9997}), fc.integer({min:3,max:10000}), fc.boolean(),
    async (low, gap, closed) => {
      const {services,event} = setup([low, Math.min(10000, low + gap)]);
      const error = Object.assign(new Error("assessment"), {code:closed ? "CONFLICT" : "UNAVAILABLE"});
      services.requestAdditionalObservation.mockRejectedValueOnce(error);
      const work = processWorkflowEvent(event, services, vi.fn());
      if (closed) await work;
      else await expect(work).rejects.toBe(error);
      expect(services.finalizeAssessment).toHaveBeenCalledTimes(Number(closed));
      expect(services.completeEvent).toHaveBeenCalledTimes(Number(closed));
      expect(services.failEvent).toHaveBeenCalledTimes(Number(!closed));
    },
  ));
});
