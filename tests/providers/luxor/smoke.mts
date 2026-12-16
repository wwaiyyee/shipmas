import { LuxorSandbox, stdoutText } from "@luxorai/sandbox";
import { z } from "zod";

// Opt-in infrastructure check. All inputs are synthetic, never live evidence.
if (process.argv[2] !== "--live" || !process.env.LUXOR_API_KEY) {
  throw new Error("Requires --live and a configured Luxor key");
}
const client = new LuxorSandbox({ timeoutMs: 15000 });
const start = performance.now();
const session = await client.create({
  cpuCores: 1, memoryMb: 512, maxDurationMs: 120000,
});
console.log("Synthetic test", new Date().toISOString(), session.id);
try {
  await session.waitReady(45000);
  const script = [
    "import json, statistics, sys",
    "counts = json.loads(sys.argv[1])",
    "print(json.dumps(dict(median=statistics.median(counts), spread=max(counts)-min(counts))))",
  ].join("\n");
  const result = await session.exec("python3", {
    args: ["-I", "-c", script, JSON.stringify([8, 10])],
    timeoutMs: 10000,
  });
  if (result.exitCode !== 0) throw new Error("Python exit " + result.exitCode);
  const output = z.strictObject({ median: z.literal(9), spread: z.literal(2) })
    .parse(JSON.parse(stdoutText(result)));
  console.log({ exitCode: result.exitCode, output, elapsedMs: Math.round(performance.now() - start) });
} finally {
  await session.close();
  console.log("Session closed");
}
const { status, totalUsd } = await client.getSessionCost(session.id);
console.log({ status, totalUsd });
