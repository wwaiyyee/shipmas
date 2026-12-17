import { z } from "zod";
import { consented,respond } from "@/server/auth/http";
import { database,ServiceError } from "@/server/db/client";

export function GET(req:Request) {
  return respond(async()=>{
    const actor=await consented(req);
    const {data,error}=await database().from("reward_ledger").select("submission_id,points,awarded_at")
      .eq("participant_id",actor).order("awarded_at",{ascending:false});
    const result=z.array(z.strictObject({submission_id:z.uuid(),points:z.literal(3),
      awarded_at:z.iso.datetime({offset:true})})).safeParse(data);
    if (error || !result.success) throw new ServiceError("UNAVAILABLE");
    return result.data.map(row=>({submissionId:row.submission_id,points:row.points,awardedAt:row.awarded_at}));
  });
}
