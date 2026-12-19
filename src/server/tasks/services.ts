import "server-only";
import { z } from "zod";
import { assessment, count, id, intelligenceQuery, observation, taskDraft } from "../../contracts";
import type { HumanServices } from "../../contracts/services";
import { rpc, ServiceError } from "../db/client";
import { evaluate } from "../evidence/policy";

const timestamp = z.iso.datetime({offset:true}).transform(s => new Date(s).toISOString());
const task = z.strictObject({taskId:id, expiresAt:timestamp});
const submission = z.strictObject({submissionId:id, count, observedAt:timestamp, receivedAt:timestamp});
const result = assessment.safeExtend({observedAt:z.array(timestamp).max(3)});
const key = z.string().trim().min(1).max(180);
const event = z.discriminatedUnion("type", [
  z.strictObject({type:z.literal("REQUEST_CREATED"),requestId:id}),
  z.strictObject({type:z.enum(["TASK_EXPIRY","OBSERVATION_SUBMITTED"]),taskId:id}),
]);
const lease = z.object({eventId:id,leaseId:id,leaseUntil:timestamp,attempts:z.int().min(1).max(3),
  dueAt:timestamp,dedupeKey:key,type:z.string(),taskId:id.optional(),requestId:id.optional()})
  .transform(({eventId,leaseId,leaseUntil,attempts,dueAt,dedupeKey,...payload},ctx) => {
    const parsed=event.safeParse(payload);
    if (!parsed.success) {
      ctx.addIssue({code:"custom",message:"Invalid event"});
      return z.NEVER;
    }
    return {eventId,leaseId,leaseUntil,attempts,dueAt,dedupeKey,...parsed.data};
  });

// Only construct this from a verified auth user. Operator and consent checks run under the task lock.
export function participantServices(userId:string): Pick<HumanServices,"claimTask"|"submitObservation"|"createTask"> {
  const actor=id.parse(userId);
  return {
    async createTask(input) {
      if (input.requestId !== undefined) throw new ServiceError("FORBIDDEN");
      return create(actor,null,input);
    },
    async claimTask(taskId) {
      return {assignmentId:await rpc("human_claim",{actor,target:id.parse(taskId)},id)};
    },
    async submitObservation(taskId,input) {
      const o=observation.parse(input);
      return {submissionId:await rpc("human_submit",{actor,target:id.parse(taskId),assignment:o.assignmentId,
        amount:o.count,observed:o.observedAt,memo:o.note??null},id)};
    },
  };
}

function create(actor:string|null, request:string|null, input:Parameters<HumanServices["createTask"]>[0]) {
  const draft=taskDraft.parse(input.draft);
  return rpc("human_create",{actor,request,venue:draft.locationId,heading:draft.title,
    body:draft.instructions,token:key.parse(input.idempotencyKey)},task);
}

export const findLatestEligibleEvidence: HumanServices["findLatestEligibleEvidence"] = async input => {
  const query=intelligenceQuery.parse(input);
  const row=await rpc("human_latest",{venue:query.locationId},z.strictObject({
    taskId:id,asOf:timestamp,reports:z.array(submission).max(3),
  }).nullable());
  if (!row) return null;
  return {taskId:row.taskId,...evaluate(row.reports,Date.parse(row.asOf),query.maxAgeSeconds)};
};

async function ack(eventId:string,leaseId:string,success:boolean) {
  await rpc("human_ack",{target:id.parse(eventId),lease:id.parse(leaseId),success},z.literal(true));
}

// For P1's authenticated internal workflow handler only.
export function leaseTaskEvents() {
  return rpc("human_lease_filtered", {batch:1, tasks_only:true},
    z.array(lease.refine(event => event.type !== "REQUEST_CREATED")).max(1));
}

export const workerServices: Omit<HumanServices,"claimTask"|"submitObservation"> = {
  createTask: input => create(null,id.parse(input.requestId),input),
  listValidSubmissions: target => rpc("human_reports",{target:id.parse(target)},z.array(submission).max(3)),
  findLatestEligibleEvidence,
  requestAdditionalObservation: target => rpc("human_assess",{target:id.parse(target),additional:true},task),
  finalizeAssessment: target => rpc("human_assess",{target:id.parse(target),additional:false},result),
  async enqueueEvent({dedupeKey,dueAt,...payload}) {
    const {type,...body}=event.parse(payload);
    return {eventId:await rpc("human_enqueue",{token:key.parse(dedupeKey),kind:type,body,due:timestamp.parse(dueAt)},id)};
  },
  leaseDueEvents: limit => rpc("human_lease",{batch:z.int().min(1).max(50).parse(limit)},z.array(lease).max(50)),
  completeEvent: (target,token) => ack(target,token,true),
  failEvent: (target,token) => ack(target,token,false),
};
