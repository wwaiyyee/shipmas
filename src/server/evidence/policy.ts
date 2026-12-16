import { assessment, standalone, type Assessment } from "../../contracts";

type Report = { count: number; observedAt: string; receivedAt?: string };

export function evaluate(reports: Report[], now: number, maxAge = 900) {
  if (!Number.isFinite(now) || !Number.isInteger(maxAge) || maxAge < 0 || maxAge > 900 ||
      reports.length > 3) throw new RangeError("Invalid assessment bounds");
  const cutoff = now - maxAge * 1000;
  const fresh = reports.filter(r => {
    const observed = Date.parse(r.observedAt);
    const received = r.receivedAt === undefined ? now : Date.parse(r.receivedAt);
    return received >= cutoff && received <= now && observed >= cutoff && observed <= received + 30000;
  }).map(({ count, observedAt }) => ({ count, observedAt }))
    .sort((a,b) => Date.parse(a.observedAt) - Date.parse(b.observedAt) || a.count - b.count);
  const counts = fresh.map(r => r.count);
  const min = Math.min(...counts);
  const max = Math.max(...counts);
  const verdict: Assessment["verdict"] = counts.length < 2 ? "INSUFFICIENT" :
    max - min <= 2 ? "CONSISTENT" : "CONTRADICTORY";
  const limitations = ["Self-reported. Agreement cannot verify presence or truth."];
  if (reports.length !== fresh.length) limitations.push("Reports outside the time window were excluded.");
  return { reports: fresh, assessment: assessment.parse({
    verdict, min: counts.length ? min : null, max: counts.length ? max : null,
    contributorCount: counts.length, observedAt: fresh.map(r => r.observedAt),
    limitations, physicalPresenceVerified: false,
  }) };
}

export function evaluateStandalone(input: unknown, now: number) {
  const result = evaluate(standalone.parse(input), now);
  result.assessment.limitations.push("User-supplied records. Distinct contributors are unverified.");
  return result;
}
