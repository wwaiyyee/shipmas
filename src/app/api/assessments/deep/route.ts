import { after } from "next/server";
import { id } from "@/contracts";
import { jsonBody,respond } from "@/server/auth/http";
import { requestOwner } from "@/server/auth/request-owner";
import { executeJob,proofBody,reserve } from "@/server/evidence/prooflens";

export function POST(req:Request) {
  return respond(async()=>{
    const {reports}=proofBody.parse(await jsonBody(req));
    const token=id.parse(req.headers.get("idempotency-key"));
    const owner=await requestOwner(req,true);
    const {jobId,launch}=await reserve(owner,token,reports);
    if (launch) after(()=>executeJob(jobId,reports));
    return {status:"PENDING",jobId};
  },202);
}
