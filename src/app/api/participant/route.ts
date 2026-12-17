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
    const [claims,created]=await Promise.all([
      db.from("assignments").select("assignmentId:id,taskId:task_id,state,tasks!inner(expires_at,state)")
        .eq("user_id",actor).in("state",["CLAIMED","SUBMITTED"])
        .in("tasks.state",["OPEN","COLLECTING","ASSESSING"]),
      operator?db.from("tasks").select("id").eq("created_by",actor)
        .in("state",["OPEN","COLLECTING"]):Promise.resolve({data:[],error:null}),
    ]);
    if (claims.error || created.error) throw new ServiceError("UNAVAILABLE");
    const active=z.array(z.object({assignmentId:id,taskId:id,state:z.enum(["CLAIMED","SUBMITTED"]),
      tasks:z.object({expires_at:z.iso.datetime({offset:true})})})).parse(claims.data);
    return {consent,operator,venues,created:created.data.map(t=>t.id),
      pending:active.filter(a=>a.state==="SUBMITTED").map(a=>a.taskId),
      claims:active.filter(a=>a.state==="CLAIMED" && Date.parse(a.tasks.expires_at)>Date.now())
        .map(({assignmentId,taskId})=>({assignmentId,taskId}))};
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
