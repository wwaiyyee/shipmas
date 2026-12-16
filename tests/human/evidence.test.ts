import { expect, test } from "vitest";
import fc from "fast-check";
import { evaluate, evaluateStandalone } from "../../src/server/evidence/policy";

const now = Date.UTC(2026, 11, 17);
const iso = (age: number) => new Date(now - age).toISOString();
const row = (count: number, age = 0) => ({ count, observedAt: iso(age) });

test("report order cannot hide disagreement or change the visible range", () => {
  fc.assert(fc.property(fc.array(fc.integer({min:0,max:10000}), {minLength:2,maxLength:3}), counts => {
    const reports = counts.map(n => row(n));
    const result = evaluate(reports, now);
    expect(evaluate([...reports].reverse(), now)).toEqual(result);
    expect(result.assessment.verdict === "CONSISTENT")
      .toBe(counts.every(x => counts.every(y => Math.abs(x-y) <= 2)));
    expect(result.assessment.physicalPresenceVerified).toBe(false);
  }));
});

test("a shorter window cannot recover stale reports or expose private metadata", () => {
  fc.assert(fc.property(fc.integer({ min: 0, max: 900 }), seconds => {
    const reports = [{...row(2, seconds*1000), note:"hidden"}, row(1, seconds*1000+1)];
    const result = evaluate(reports, now, seconds);
    expect(result.assessment.verdict).toBe("INSUFFICIENT");
    expect(result.reports).toEqual([row(2, seconds*1000)]);
  }));
});

test("received and observed times both constrain freshness and skew", () => {
  expect(evaluate([{...row(3,899999),receivedAt:iso(900001)},row(0,-30000),row(1,-30001)],now)
    .reports).toEqual([row(0,-30000)]);
  expect(() => evaluateStandalone([row(1),{...row(2),note:"private"}],now)).toThrow();
  expect(evaluateStandalone([row(1),row(3)],now).assessment.limitations.join(" ")).toContain("unverified");
});
