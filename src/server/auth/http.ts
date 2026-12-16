import "server-only";
import { z } from "zod";
import { createClient } from "@supabase/supabase-js";
import { database, rpc, ServiceError } from "../db/client";
import { allowsBrowserMutation } from "./guest";

const codes = {INVALID:400,UNAUTHENTICATED:401,FORBIDDEN:403,NOT_FOUND:404,CONFLICT:409,LIMITED:429,UNAVAILABLE:503};
const headers = {"Cache-Control":"private, no-store"};

export async function respond(action:()=>Promise<unknown>, status=200) {
  try {
    return Response.json({data:await action()},{status,headers});
  } catch (error) {
    const code=error instanceof ServiceError ? error.code :
      error instanceof z.ZodError ? "INVALID" : "UNAVAILABLE";
    return Response.json({error:{code,message:code.replaceAll("_"," ").toLowerCase(),
      requestId:crypto.randomUUID()}},{status:codes[code],headers});
  }
}

export async function user(req:Request, mutation=false) {
  const token=/^Bearer ([^\s]+)$/i.exec(req.headers.get("authorization")??"")?.[1];
  if (!token) throw new ServiceError("UNAUTHENTICATED");
  if (mutation && !allowsBrowserMutation(req.headers,req.url)) throw new ServiceError("FORBIDDEN");
  const url=process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) throw new ServiceError("UNAVAILABLE");
  const client=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false},
    global:{fetch:(input,init)=>fetch(input,{...init,cache:"no-store",signal:AbortSignal.timeout(5000)})}});
  const {data,error}=await client.auth.getUser(token);
  if (error || !data.user) throw new ServiceError(error?.status && error.status<500 ? "UNAUTHENTICATED":"UNAVAILABLE");
  const actor=data.user.id;
  if (mutation && !await rpc("human_rate",{bucket:"mutation:"+actor,ceiling:10},z.boolean()))
    throw new ServiceError("LIMITED");
  return actor;
}

export async function consented(req:Request) {
  const actor=await user(req);
  const {data,error}=await database().from("profiles").select("consent_at").eq("id",actor).maybeSingle();
  if (error) throw new ServiceError("UNAVAILABLE");
  if (!data?.consent_at) throw new ServiceError("FORBIDDEN");
  return actor;
}

export async function jsonBody(req:Request) {
  const reader=req.body?.getReader();
  if (!reader) throw new ServiceError("INVALID");
  const decoder=new TextDecoder();
  let text="",length=0;
  for (;;) {
    const {value,done}=await reader.read();
    if (done) break;
    length+=value.length;
    if (length>8192) {
      await reader.cancel();
      throw new ServiceError("INVALID");
    }
    text+=decoder.decode(value,{stream:true});
  }
  try { return JSON.parse(text+decoder.decode()) as unknown; }
  catch { throw new ServiceError("INVALID"); }
}
