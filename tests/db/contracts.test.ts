import fc from "fast-check";
import { expect, test } from "vitest";
import { assessment, observation, standalone, intelligenceQuery } from "../../src/contracts";

import { observedAt, assignmentId, boundaryCases } from "../../src/contracts/fixtures.test-data";

const valid = fc.integer({ min: 0, max: 10000 });

test("only bounded integers are counts", () => {
  fc.assert(fc.property(fc.oneof(valid, fc.integer(), fc.double(), fc.string()), count => {
    const ok = typeof count === "number" && Number.isInteger(count) && count >= 0 && count <= 10000;
    expect(observation.safeParse({ observedAt, assignmentId, count }).success).toBe(ok);
  }));
});

test("standalone evidence has 2-3 records and never accepts private task fields", () => {
  fc.assert(fc.property(fc.array(valid, { maxLength: 6 }), counts => {
    const reports = counts.map(count => ({ count, observedAt }));
    expect(standalone.safeParse(reports).success).toBe([2, 3].includes(counts.length));
    expect(standalone.safeParse(reports.map(r => ({ ...r, assignmentId }))).success).toBe(false);
  }));
});

test("age requests cannot extend the freshness window", () => {
  fc.assert(fc.property(fc.integer({ min: -10, max: 1000 }), maxAgeSeconds => {
    const query = { locationId: assignmentId, observationType: "QUEUE_COUNT", maxAgeSeconds };
    expect(intelligenceQuery.safeParse(query).success).toBe(maxAgeSeconds >= 0 && maxAgeSeconds <= 900);
  }));
});

test("all reports constrain the range and agreement never verifies presence", () => {
  fc.assert(fc.property(fc.array(valid, { minLength: 2, maxLength: 3 }), counts => {
    const consistent = counts.every(x => counts.every(y => Math.abs(x - y) <= 2));
    const result = {
      min: Math.min(...counts), max: Math.max(...counts), contributorCount: counts.length,
      observedAt: counts.map(() => observedAt), limitations: ["Self-reported"],
      physicalPresenceVerified: false, verdict: consistent ? "CONSISTENT" : "CONTRADICTORY",
    };
    expect(assessment.safeParse(result).success).toBe(true);
    expect(assessment.safeParse({ ...result, physicalPresenceVerified: true }).success).toBe(false);
    expect(assessment.safeParse({ ...result, verdict: consistent ? "CONTRADICTORY" : "CONSISTENT" }).success).toBe(false);
  }), { examples: [[[8, 10]], [[8, 10, 11]]] });
});

test.each(boundaryCases)("accepts $verdict boundary", ({ counts, verdict }) => {
  expect(assessment.safeParse({
    min: Math.min(...counts), max: Math.max(...counts), contributorCount: counts.length,
    observedAt: counts.map(() => observedAt), limitations: ["Self-reported"],
    physicalPresenceVerified: false, verdict,
  }).success).toBe(true);
});
