import { id } from "@/contracts";
import { respond } from "@/server/auth/http";
import { requestOwner } from "@/server/auth/request-owner";
import { readJob } from "@/server/evidence/prooflens";

export function GET(req:Request,ctx:{params:Promise<{id:string}>}) {
  return respond(async()=>{
    const jobId=id.parse((await ctx.params).id);
    return readJob(await requestOwner(req),jobId);
  });
}
