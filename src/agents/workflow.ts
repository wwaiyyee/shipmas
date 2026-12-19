import { policy, taskDraft, type TaskDraft } from "../contracts";
import type { HumanServices } from "../contracts/services";
import { evaluate } from "../server/evidence/policy";

type Lease = Awaited<ReturnType<HumanServices["leaseDueEvents"]>>[number];
type Services = Pick<HumanServices, "createTask" | "listValidSubmissions" |
  "requestAdditionalObservation" | "finalizeAssessment" | "completeEvent" | "failEvent">;

// On replay the caller must return the persisted draft, or null only after
// durably recording a clarification/rejection. Never rerun generation on replay.
type ResolveDraft = (requestId: string) => Promise<TaskDraft | null>;

export async function processWorkflowEvent(
  event: Lease, services: Services, resolveDraft: ResolveDraft,
) {
  const { eventId, leaseId } = event;
  function checkLease() {
    if (!(Date.parse(event.leaseUntil) > Date.now())) throw new Error("LEASE_EXPIRED");
  }
  checkLease();
  try {
    if (event.type === "REQUEST_CREATED") {
      const draft = await resolveDraft(event.requestId);
      checkLease();
      if (draft) {
        await services.createTask({
          requestId: event.requestId, draft: taskDraft.parse(draft), idempotencyKey: event.dedupeKey,
        });
      }
    } else if (event.type === "TASK_EXPIRY") {
      await services.finalizeAssessment(event.taskId);
    } else {
      const reports = await services.listValidSubmissions(event.taskId);
      checkLease();
      const { assessment } = evaluate(reports, Date.now());
      if (assessment.contributorCount === policy.requiredParticipants &&
          assessment.verdict === "CONTRADICTORY") {
        try {
          await services.requestAdditionalObservation(event.taskId);
        } catch (error) {
          // The task may have closed between reading reports and requesting a third.
          // The database rechecks eligibility under lock and returns prior results on replay.
          if (!(error instanceof Error && "code" in error && error.code === "CONFLICT")) throw error;
          checkLease();
          await services.finalizeAssessment(event.taskId);
        }
      } else if (assessment.contributorCount >= policy.requiredParticipants) {
        await services.finalizeAssessment(event.taskId);
      }
    }
  } catch (error) {
    // The repository owns retries and the terminal attempt limit.
    await services.failEvent(eventId, leaseId);
    throw error;
  }
  // An ambiguous acknowledgement must recover via lease expiry, not a second ack.
  await services.completeEvent(eventId, leaseId);
}
