import { z } from "zod";
import { id } from "@/contracts";
import { jsonBody, respond, user } from "@/server/auth/http";
import { database, ServiceError } from "@/server/db/client";
import { enabledVenues } from "@/server/db/workflow";

export function GET(req:Request) {
  return respond(async()=>{
    const actor=await user(req);
    const db=database();
    const {data,error}=await db.from("profiles").select("role,consent_at").eq("id",actor).maybeSingle();
    if (error) throw new ServiceError("UNAVAILABLE");
    const operator=data?.role==="operator";
    const consent=Boolean(data?.consent_at);
    const venues=operator ? await enabledVenues() : [];
    if (!consent) return {consent,operator,venues,claims:[]};
    const claims=await db.from("assignments").select("assignmentId:id,taskId:task_id,tasks!inner(expires_at)")
      .eq("user_id",actor).eq("state","CLAIMED").gt("tasks.expires_at",new Date().toISOString());
    if (claims.error) throw new ServiceError("UNAVAILABLE");
    return {consent,operator,venues,claims:z.array(z.object({assignmentId:id,taskId:id})).parse(claims.data)};
  });
}

export function POST(req:Request) {
  return respond(async()=>{
    const actor=await user(req,true);
    z.strictObject({adult:z.literal(true),consent:z.literal(true)}).parse(await jsonBody(req));
    const {error}=await database().from("profiles").upsert({
      id:actor,consent_at:new Date().toISOString(),
    },{onConflict:"id",ignoreDuplicates:false});
    if (error) throw new ServiceError("UNAVAILABLE");
    return {consent:true};
  });
}
