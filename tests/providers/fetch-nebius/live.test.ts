import { expect, it, vi } from "vitest";
import { parseRequest } from "../../../src/agents/request";
import { assignmentId } from "../../../src/contracts/fixtures.test-data";

vi.mock("server-only", () => ({}));

// One explicitly authorized call, synthetic question only. Never enable in CI.
it.skipIf(process.env.RUN_NEBIUS_SMOKE !== "1" || !!process.env.CI)(
  "extracts a synthetic queue intent through Token Factory", async () => {
    expect(process.env.NEBIUS_MODEL).toBe("zai-org/GLM-5.4");
    expect(process.env.NEBIUS_MODEL_ID).toBe(process.env.NEBIUS_MODEL);
    const result = await parseRequest("How many people are in the queue at Example Café?", [
      { name: "Example Café", aliases: [], locationId: assignmentId },
    ]);
    if (result.meta) console.info("Inference metadata", result.meta);
    expect(result).toMatchObject({
      kind: "QUEUE_COUNT", query: { locationId: assignmentId, observationType: "QUEUE_COUNT" },
      meta: { provider: "nebius", modelId: process.env.NEBIUS_MODEL },
    });
  }, 10000,
);
