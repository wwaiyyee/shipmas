// Synthetic examples for contract tests only.
export const observedAt = "2026-12-17T00:00:00Z";
export const assignmentId = "94f7854c-2fbf-48a2-90a6-b00534457d2a";
export const boundaryCases = [
  { counts: [8, 10], verdict: "CONSISTENT" },
  { counts: [8, 10, 11], verdict: "CONTRADICTORY" },
  { counts: [0], verdict: "INSUFFICIENT" },
] as const;
