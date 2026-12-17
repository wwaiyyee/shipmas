import type { Assessment, IntelligenceQuery, Observation, TaskDraft } from "./index";

type Id = string;
type Mutation = { idempotencyKey: string };
type Task = { taskId: Id; expiresAt: string };
type Evidence = { count: number; observedAt: string };
type Submission = Evidence & { submissionId: Id; receivedAt: string };
type EventKind = "REQUEST_CREATED" | "OBSERVATION_SUBMITTED" | "TASK_EXPIRY";
type WorkflowEvent = {
  dedupeKey: string; dueAt: string;
} & (
  | { type: "REQUEST_CREATED"; requestId: Id }
  | { type: Exclude<EventKind, "REQUEST_CREATED">; taskId: Id }
);
type Lease = WorkflowEvent & { eventId: Id; leaseId: Id; attempts: number; leaseUntil: string };

// Server-only. Bind user or worker authority when constructing services.
// IDs passed here are resource identifiers, never caller credentials.
export interface HumanServices {
  createTask(input: Mutation & { draft: TaskDraft; requestId?: Id }): Promise<Task>;
  claimTask(taskId: Id): Promise<{ assignmentId: Id }>;
  submitObservation(taskId: Id, observation: Observation): Promise<{ submissionId: Id }>;
  listValidSubmissions(taskId: Id): Promise<Submission[]>;
  findLatestEligibleEvidence(query: IntelligenceQuery): Promise<{
    taskId: Id; assessment: Assessment; reports: Evidence[];
  } | null>;
  requestAdditionalObservation(taskId: Id): Promise<Task>;
  finalizeAssessment(taskId: Id): Promise<Assessment>;
  enqueueEvent(event: WorkflowEvent): Promise<{ eventId: Id }>;
  leaseDueEvents(limit: number): Promise<Lease[]>;
  completeEvent(eventId: Id, leaseId: Id): Promise<void>;
  failEvent(eventId: Id, leaseId: Id): Promise<void>;
}

export interface SandboxService {
  runSandboxAnalysis(input: Mutation & { reports: Evidence[] }): Promise<{
    status: "COMPLETED"; executionRef: string; durationMs: number;
    report: Assessment & { median: number; spread: number; fresh: boolean };
  } | { status: "PENDING"; jobId: Id }>;
}
