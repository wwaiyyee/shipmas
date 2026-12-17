import { assessment } from "../contracts";

export function explainAssessment(input: unknown): string {
  const a = assessment.parse(input);
  const summary = a.verdict === "CONSISTENT"
    ? "Consistent reports: " + (a.min === a.max ? a.min : a.min + "–" + a.max) + " people in the queue."
    : a.verdict === "CONTRADICTORY"
      ? "Reports disagree. No reliable queue estimate."
      : "Too few recent reports for a queue estimate.";
  return [summary, ...a.limitations].join(" ");
}
