import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { z } from "zod";
import { infer } from "../../../src/integrations/nebius/client";

vi.mock("server-only", () => ({}));
const call = vi.fn();
const schema = z.strictObject({ intent: z.literal("QUEUE_COUNT") });
const run = () => infer("Extract intent", "Queue?", schema);
beforeEach(() => {
  vi.stubGlobal("fetch", call.mockReset());
  vi.stubEnv("NEBIUS_BASE_URL", "https://api.tokenfactory.eu-south1.nebius.com/v1/");
  vi.stubEnv("NEBIUS_API_KEY", "fixture");
  vi.stubEnv("NEBIUS_MODEL", "fixture-model");
  vi.stubEnv("NEBIUS_MODEL_ID", undefined);
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });
function fixture(content: string, usage?: unknown) {
  return Response.json({ model: "fixture-model", usage,
    choices: [{ finish_reason: "stop", message: { content } }] });
}
it("uses the sponsor model ID and blocks divergent worker configuration", async () => {
  vi.stubEnv("NEBIUS_MODEL_ID", "fixture-model");
  vi.stubEnv("NEBIUS_MODEL", undefined);
  call.mockResolvedValueOnce(fixture('{"intent":"QUEUE_COUNT"}'));
  expect((await run()).meta.modelId).toBe("fixture-model");
  expect(JSON.parse(call.mock.calls[0][1].body).model).toBe("fixture-model");
  vi.stubEnv("NEBIUS_MODEL", "different");
  await expect(run()).rejects.toThrow("CONFIG");
  expect(call).toHaveBeenCalledOnce();
});
it("records only reported usage and measures elapsed time", async () => {
  const json = '{"intent":"QUEUE_COUNT"}';
  call.mockResolvedValueOnce(fixture(json, { prompt_tokens: 10, completion_tokens: 0 }))
      .mockResolvedValueOnce(fixture(json));
  const result = await run();
  expect(result.meta).toMatchObject({ inputTokens: 10, outputTokens: 0, modelId: "fixture-model" });
  expect(result.meta.durationMs).toBeGreaterThanOrEqual(0);
  expect((await run()).meta.inputTokens).toBeUndefined();
});
it.each(["broken", '{"intent":"QUEUE_COUNT","reward":100}', '{}'])("rejects %s", async content => {
  call.mockResolvedValueOnce(fixture(content));
  await expect(run()).rejects.toThrow("INVALID_OUTPUT");
});
it("never forwards keys to an unapproved host", async () => {
  vi.stubEnv("NEBIUS_BASE_URL", "https://example.org/v1");
  await expect(run()).rejects.toThrow("CONFIG");
  expect(call).not.toHaveBeenCalled();
});
it("does not retry or leak a failed provider response", async () => {
  call.mockResolvedValueOnce(new Response("private", { status: 429 }));
  await expect(run()).rejects.toThrow(/^UNAVAILABLE$/);
  expect(call).toHaveBeenCalledTimes(1);
});
it("distinguishes a credit failure without retrying or logging provider details", async () => {
  const log = vi.spyOn(console, "warn").mockImplementation(() => {});
  try {
    call.mockResolvedValueOnce(new Response("private", { status: 402 }));
    await expect(run()).rejects.toThrow(/^PAYMENT_REQUIRED$/);
    expect(call).toHaveBeenCalledTimes(1);
    expect(log).toHaveBeenCalledWith(expect.stringContaining("credits"));
    expect(JSON.stringify(log.mock.calls)).not.toContain("private");
  } finally { log.mockRestore(); }
});
it("stops a stalled inference without retries", async () => {
  const controller = new AbortController();
  const timeout = vi.spyOn(AbortSignal, "timeout").mockReturnValue(controller.signal);
  try {
    call.mockImplementationOnce(() => {
      controller.abort();
      return Promise.reject(controller.signal.reason);
    });
    await expect(run()).rejects.toThrow("TIMEOUT");
    expect(call).toHaveBeenCalledTimes(1);
  } finally {
    timeout.mockRestore();
  }
});
