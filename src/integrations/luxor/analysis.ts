import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { LuxorSandbox, stdoutText } from "@luxorai/sandbox";
import { z } from "zod";
import { count, standalone } from "../../contracts";
import type { SandboxService } from "../../contracts/services";
import { evaluateStandalone } from "../../server/evidence/policy";

const output = z.strictObject({
  count: z.int().min(0).max(3), min: count.nullable(), max: count.nullable(),
  median: z.number().min(0).max(10000).nullable(), spread: count.nullable(),
  fresh: z.boolean(), verdict: z.enum(["CONSISTENT","CONTRADICTORY","INSUFFICIENT"]),
});

export function prepare(input: unknown, now: number) {
  const reports = standalone.parse(input).map(r => ({
    count:r.count, observedAt:new Date(r.observedAt).toISOString(),
  }));
  if (reports.some(r => Date.parse(r.observedAt) > now + 30000)) throw new Error("Future report");
  const expected = evaluateStandalone(reports, now);
  // The approved deep report requires numeric median and spread, even for insufficient evidence.
  if (!expected.reports.length) throw new Error("No fresh evidence for numeric analysis");
  const counts = expected.reports.map(r => r.count).sort((a,b)=>a-b);
  const median = (counts[Math.floor((counts.length-1)/2)] + counts[Math.floor(counts.length/2)]) / 2;
  const payload = JSON.stringify({reports,asOf:new Date(now).toISOString()});
  return {payload, validate(raw:string) {
    if (raw.length > 1024) throw new Error("Oversized sandbox output");
    const r = output.parse(JSON.parse(raw));
    const a = expected.assessment;
    if (r.verdict!==a.verdict || r.min!==a.min || r.max!==a.max ||
        r.count!==counts.length || r.median!==median ||
        r.spread!==counts[counts.length-1]-counts[0] || r.fresh!==(reports.length===counts.length)) {
      throw new Error("Sandbox result failed policy validation");
    }
    return {...a,verdict:r.verdict,min:r.min,max:r.max,contributorCount:r.count,
      median:r.median,spread:r.spread,fresh:r.fresh};
  }};
}

// Invoke only after a trusted caller reserves a unique job and its budget.
export const runSandboxAnalysis: SandboxService["runSandboxAnalysis"] = async input => {
  z.string().trim().min(1).max(180).parse(input.idempotencyKey);
  const {payload,validate} = prepare(input.reports,Date.now());
  const key = process.env.LUXOR_API_KEY;
  if (!key) throw new Error("Luxor unavailable");
  const script = await readFile(join(process.cwd(),"integrations/luxor-analysis/v1.py"),"utf8");
  const client = new LuxorSandbox({timeoutMs:15000});
  const start = performance.now();
  const session = await client.create({cpuCores:1,memoryMb:512,maxDurationMs:120000});
  try {
    await session.waitReady(45000);
    const result = await session.exec("python3",{
      args:["-I","-c",script,payload],timeoutMs:10000,
    });
    if (result.exitCode!==0) throw new Error("Luxor analysis failed");
    const report = validate(stdoutText(result));
    return {status:"COMPLETED",executionRef:session.id,durationMs:Math.round(performance.now()-start),report};
  } finally {
    await session.close();
  }
};
