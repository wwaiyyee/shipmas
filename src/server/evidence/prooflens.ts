import "server-only";
import { z } from "zod";
import { assessment, id, standalone } from "@/contracts";
import { database, rpc, ServiceError } from "../db/client";
import { runSandboxAnalysis } from "@/integrations/luxor/analysis";
import { evaluateStandalone } from "./policy";

export const proofBody = z.strictObject({reports:standalone});
type Reports = z.infer<typeof standalone>;
type Owner = {actor:string|null;digest:string|null};
const completed = z.strictObject({
  status:z.literal("COMPLETED"), executionRef:z.string().min(1), durationMs:z.number().nonnegative(),
  report:assessment.safeExtend({
    median:z.number().min(0).max(10000),spread:z.int().min(0).max(10000),fresh:z.boolean(),
  }),
});
export async function reserve(owner:Owner, token:string, reports:Reports) {
  const daily=z.coerce.number().int().min(1).max(100).safeParse(process.env.LUXOR_DAILY_JOB_LIMIT);
  if (!daily.success || !process.env.LUXOR_API_KEY) throw new ServiceError("UNAVAILABLE");
  const now=Date.now();
  if (reports.some(r=>Date.parse(r.observedAt)>now+30000) ||
      !evaluateStandalone(reports,now).reports.length) throw new ServiceError("INVALID");
  return rpc("prooflens_reserve",{...owner,token,records:reports,daily:daily.data},
    z.strictObject({jobId:id,launch:z.boolean()}));
}

export async function executeJob(jobId:string, reports:Reports) {
  const db=database();
  try {
    const output=completed.parse(await runSandboxAnalysis({idempotencyKey:jobId,reports}));
    const {error}=await db.from("sandbox_jobs").update({
      status:"COMPLETED",output,execution_ref:output.executionRef,
    }).eq("id",jobId).eq("status","RUNNING").gt("expires_at",new Date().toISOString())
      .select("id").single();
    if (error) throw new ServiceError("UNAVAILABLE");
  } catch {
    // Never persist provider exceptions, credentials or raw stderr.
    const {error}=await db.from("sandbox_jobs").update({status:"FAILED"})
      .eq("id",jobId).eq("status","RUNNING");
    if (error) throw new ServiceError("UNAVAILABLE");
    console.error("ProofLens execution failed",jobId);
  }
}

export async function readJob({actor,digest}:Owner, jobId:string) {
  if (!actor && !digest) throw new ServiceError("NOT_FOUND");
  const query=database().from("sandbox_jobs").select("status,output,expires_at").eq("id",jobId);
  const {data,error}=await (actor?query.eq("owner_id",actor):query.eq("guest_hash",digest)).maybeSingle();
  if (error) throw new ServiceError("UNAVAILABLE");
  if (!data) throw new ServiceError("NOT_FOUND");
  if (data.status==="COMPLETED") {
    const result=completed.safeParse(data.output);
    if (!result.success) throw new ServiceError("UNAVAILABLE");
    return result.data;
  }
  if (data.status==="RUNNING" && Date.parse(data.expires_at)>Date.now()) return {status:"RUNNING",jobId};
  return {status:"FAILED",message:"Luxor analysis failed or expired. Please try again."};
}
