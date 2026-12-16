import { z } from "zod";
import { assessment,id } from "@/contracts";
import { respond } from "@/server/auth/http";
import { requestOwner } from "@/server/auth/request-owner";
import { database,ServiceError } from "@/server/db/client";

const status=z.strictObject({
  id,state:z.enum(["PENDING","NEEDS_CLARIFICATION","WAITING_FOR_HUMANS","ASSESSING",
    "COMPLETED","INSUFFICIENT","FAILED","CANCELLED"]),
  version:z.int().nonnegative(),
  result:assessment.safeExtend({observedAt:z.array(z.iso.datetime({offset:true})
    .transform(value=>new Date(value).toISOString())).max(3)}).nullable(),
});

export function GET(req:Request,ctx:{params:Promise<{id:string}>}) {
  return respond(async()=>{
    const target=id.parse((await ctx.params).id);
    const {actor,digest}=await requestOwner(req);
    const query=database().from("requests").select("id,state,version,result").eq("id",target);
    const {data,error}=await (actor ? query.eq("owner_id",actor) : query.eq("guest_hash",digest)).maybeSingle();
    if (error) throw new ServiceError("UNAVAILABLE");
    if (!data) throw new ServiceError("NOT_FOUND");
    const parsed=status.safeParse(data);
    if (!parsed.success) throw new ServiceError("UNAVAILABLE");
    return parsed.data;
  });
}
