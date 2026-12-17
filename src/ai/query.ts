import { intelligenceQuery } from "../contracts";
import type { HumanServices } from "../contracts/services";
import { explainAssessment } from "../agents/evidence";
import { parseRequest, type Venue } from "../agents/request";
import { evaluate } from "../server/evidence/policy";

export async function queryIntelligence(input: unknown, venues: readonly Venue[],
  find: HumanServices["findLatestEligibleEvidence"]) {
  const start = performance.now();
  const elapsed = () => performance.now() - start;
  const parsed = typeof input === "string" ? await parseRequest(input, venues)
    : { kind: "QUEUE_COUNT" as const, query: intelligenceQuery.parse(input) };
  if (!("query" in parsed) || !parsed.query) return { ...parsed, totalMs: elapsed() };
  const query = parsed.query;
  if (!venues.some(v => v.locationId === query.locationId)) {
    return { kind: "REJECT" as const, totalMs: elapsed() };
  }
  const evidence = await find(query);
  const result = evidence?.assessment ?? evaluate([], Date.now()).assessment;
  return {
    kind: "RESULT" as const, assessment: result, answer: explainAssessment(result),
    provenance: evidence ? "SELF_REPORTED" : "NO_ELIGIBLE_TASK",
    offerNewTask: result.verdict !== "CONSISTENT",
    meta: "meta" in parsed ? parsed.meta : undefined, totalMs: elapsed(),
  };
}
