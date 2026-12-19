import { z } from "zod";

export const id = z.uuid();
export const utc = z.iso.datetime();
export const count = z.int().min(0).max(10000);
const text = (limit: number) => z.string().trim().min(1).max(limit);
export const question = text(1000);
export const taskDraft = z.strictObject({
  taskType: z.literal("QUEUE_COUNT"), locationId: id,
  title: text(120), instructions: text(500),
});
export const policy = {
  requiredParticipants: 2, expirySeconds: 300,
  rewardPoints: 3, maxAdditionalParticipants: 1,
} as const;
export const recordSchema = z.strictObject({ count, observedAt: utc });
export const standalone = z.array(recordSchema).min(2).max(3);
export const observation = recordSchema.extend({
  assignmentId: id, note: z.string().max(500).optional(),
});
export const intelligenceQuery = z.strictObject({
  locationId: id, observationType: z.literal("QUEUE_COUNT"),
  maxAgeSeconds: z.int().min(0).max(900).optional(),
});
export const inferenceMeta = z.strictObject({
  provider: z.enum(["gemini", "nebius"]), modelId: text(256),
  durationMs: z.number().nonnegative(),
  inputTokens: z.int().nonnegative().optional(),
  outputTokens: z.int().nonnegative().optional(),
});
export const assessment = z.strictObject({
  verdict: z.enum(["CONSISTENT", "CONTRADICTORY", "INSUFFICIENT"]),
  min: count.nullable(), max: count.nullable(),
  contributorCount: z.int().min(0).max(3),
  observedAt: z.array(utc).max(3), limitations: z.array(text(500)).min(1),
  physicalPresenceVerified: z.literal(false),
}).refine(a => {
  if (a.observedAt.length !== a.contributorCount) return false;
  if ((a.min === null) !== (a.max === null)) return false;
  if (a.min !== null && a.max !== null && a.min > a.max) return false;
  if (a.contributorCount < 2) {
    return a.verdict === "INSUFFICIENT" && a.min === a.max &&
      (a.contributorCount === 1 || a.min === null);
  }
  if (a.min === null || a.max === null) return a.verdict === "CONTRADICTORY";
  return a.verdict === (a.max - a.min <= 2 ? "CONSISTENT" : "CONTRADICTORY");
});

export type TaskDraft = z.infer<typeof taskDraft>;
export type TaskPolicy = typeof policy;
export type Observation = z.infer<typeof observation>;
export type Assessment = z.infer<typeof assessment>;
export type Verdict = Assessment["verdict"];
export type IntelligenceQuery = z.infer<typeof intelligenceQuery>;
export type InferenceMeta = z.infer<typeof inferenceMeta>;
