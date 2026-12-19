"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { id, count, policy } from "@/contracts";
import s from "./join.module.css";

const task = z.object({taskId:id,title:z.string(),venue:z.string(),instructions:z.string(),
  remaining:z.int(),expiresAt:z.iso.datetime({offset:true})});
const profile = z.object({consent:z.boolean(),operator:z.boolean(),
  pending:id.array().default([]),created:id.array().default([]),
  claims:z.array(z.object({assignmentId:id,taskId:id})),
  venues:z.array(z.object({locationId:id,name:z.string()}))});
type Task = z.infer<typeof task> & {assignmentId?:string};

async function call<T>(path:string, schema:z.ZodType<T>, token="", body?:object, key?:string) {
  const response=await fetch("/api/"+path,{
    method:body?"POST":"GET",cache:"no-store",signal:AbortSignal.timeout(10000),
    headers:{"Content-Type":"application/json",...(token?{Authorization:"Bearer "+token}:{}),
      ...(key?{"Idempotency-Key":key}:{})},
    body:body?JSON.stringify(body):undefined,
  });
  if(!response.ok) throw new Error(({401:"Please sign in again.",403:"Check consent and account permissions.",
    409:"This task has changed or expired. Refresh the board.",429:"Please wait a minute before trying again."
  } as Record<number,string>)[response.status]??"Service unavailable. Please retry.");
  return schema.parse((await response.json()).data);
}

export default function Join(){
  const auth=useRef<SupabaseClient|null>(null);
  const [token,setToken]=useState("");
  const [person,setPerson]=useState<z.infer<typeof profile>>();
  const [tasks,setTasks]=useState<Task[]>();
  const [points,setPoints]=useState<number>();
  const [message,setMessage]=useState("");
  const [busy,setBusy]=useState(false);
  const [register,setRegister]=useState(false);
  const [now,setNow]=useState(0);
  const [refresh,reload]=useState(0);
  const mutation=useRef("");
  useEffect(()=>{
    const url=process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
    if(!url || !key) return;
    const client=auth.current??=createClient(url,key);
    const {data}=client.auth.onAuthStateChange((_,session)=>{
      setToken(session?.access_token??"");
      setPerson(undefined);setPoints(undefined);setTasks(undefined);
      reload(x=>x+1);
    });
    return ()=>data.subscription.unsubscribe();
  },[]);
  useEffect(()=>{
    const clock=setInterval(()=>setNow(Date.now()),1000);
    return ()=>clearInterval(clock);
  },[]);
  useEffect(()=>{
    let stopped=false;
    let timer:ReturnType<typeof setTimeout>;
    async function load(){
      try{
        const [board,me]=await Promise.all([call("tasks",task.array()),
          token?call("participant",profile,token):undefined]);
        const own=await Promise.all((me?.claims??[]).map(async claim=>({
          ...await call("tasks/"+claim.taskId,task,token),assignmentId:claim.assignmentId,
        })));
        const rewards=me?.consent?await call("rewards",z.array(z.object({points:z.literal(3)})),token):undefined;
        if(stopped)return;
        setNow(Date.now());setPerson(me);setPoints(rewards?.reduce((sum,r)=>sum+r.points,0));
        setTasks([...own,...board.filter(t=>!own.some(o=>o.taskId===t.taskId))]);
        if(own.length || me?.pending.length) timer=setTimeout(load,3000);
      }catch{
        if(!stopped)setMessage("Could not load the board. Please refresh.");
      }
    }
    void load();
    return ()=>{stopped=true;clearTimeout(timer);};
  },[token,refresh]);

  async function perform(action:()=>Promise<string>){
    setBusy(true);setMessage("");
    try {setMessage(await action());reload(x=>x+1);}
    catch(e){setMessage(e instanceof Error && !(e instanceof z.ZodError)?e.message:"Could not verify response.");}
    finally {setBusy(false);}
  }

  return <main className={s.page}><div>
    <nav><Link href="/">◉ The Human API</Link><Link href="/ask">Check a queue ↗</Link></nav>
    <header><small>VOLUNTEER BOARD</small><h1>SideQuest</h1>
      <p>Already at a café? Count the people in line. Earn {policy.rewardPoints} demo points per valid report after the task closes.</p>
    </header>
    <div className={s.grid}>
    <section><div className={s.row}><h2>Queue checks</h2>
      <button className={s.light} disabled={busy} onClick={()=>{setMessage("");reload(x=>x+1);}}>Refresh</button></div>
      <div role="status">{message}</div>
      {!tasks&&!message&&<p>Loading tasks…</p>}
      {tasks?.length===0&&<article><h3>No open tasks</h3><p>New requests appear here when an approved café needs a count.</p>
        <Link href="/ask">Request a queue check →</Link></article>}
      {tasks?.map(t=>{
        const left=Math.max(0,Math.ceil((Date.parse(t.expiresAt)-now)/1000));
        return <article key={t.taskId}><small>{t.venue}</small><h3>{t.title}</h3><p>{t.instructions}</p>
          <p>{left?Math.floor(left/60)+":"+String(left%60).padStart(2,"0")+" remaining":"Expired"} · {t.assignmentId?"Your claim":t.remaining+" open"}</p>
          {person?.pending.includes(t.taskId)?<strong>Report received · Awaiting finalization</strong>:
          person?.created.includes(t.taskId)?<strong>Your task · Awaiting volunteers</strong>:
          t.assignmentId?<form onSubmit={e=>{
            e.preventDefault();
            const value=count.parse(Number(new FormData(e.currentTarget).get("count")));
            void perform(async()=>{
              await call("tasks/"+t.taskId+"/submit",z.object({submissionId:id}),token,
                {assignmentId:t.assignmentId,count:value,observedAt:new Date().toISOString()});
              return "Report submitted. Points update automatically after the task closes.";
            });
          }}>
            <label>People in line now<input name="count" required type="number" min="0" max="10000" step="1"/></label>
            <button disabled={busy||!left}>Submit count</button>
          </form>:<button disabled={busy||!left||!person?.consent} onClick={()=>perform(async()=>{
            await call("tasks/"+t.taskId+"/claim",z.object({assignmentId:id}),token,{});
            return "Claimed. Enter your count before time runs out.";
          })}>{person?.consent?"Claim task":"Sign in and consent to claim"}</button>}
        </article>;
      })}
    </section>
    <aside>
      {!token?<form onSubmit={e=>{
        e.preventDefault();
        const form=new FormData(e.currentTarget);
        void perform(async()=>{
          if(!auth.current)throw new Error("Sign-in unavailable.");
          const credentials={email:String(form.get("email")),password:String(form.get("password"))};
          const result=register?await auth.current.auth.signUp(credentials):await auth.current.auth.signInWithPassword(credentials);
          if(result.error){
            const {code,status}=result.error;
            if(code==="over_email_send_rate_limit")
              throw new Error("Email limit reached. Wait up to an hour before registering again. If already confirmed, sign in.");
            if(status===429)throw new Error("Too many attempts. Please wait before trying again.");
            if(code==="email_address_not_authorized")
              throw new Error("Email delivery is restricted. Ask the organizer to configure email delivery.");
            if(code==="email_not_confirmed")throw new Error("Confirm your email before signing in. Check spam too.");
            if(register && (status??0)>=500)throw new Error("Registration is temporarily unavailable. Ask the organizer to check the sign-up logs.");
            throw new Error("Check your credentials or confirm your email and try again.");
          }
          return result.data.session?"Signed in.":"Check your inbox and spam for a confirmation link. Already confirmed? Sign in.";
        });
      }}>
        <h2>{register?"Create account":"Volunteer sign-in"}</h2>
        <label>Email<input required name="email" autoComplete="email" type="email"/></label>
        <label>Password<input required name="password" type="password" autoComplete={register?"new-password":"current-password"}/></label>
        <button disabled={busy}>{register?"Register":"Sign in"}</button>
        <button type="button" className={s.light} onClick={()=>setRegister(!register)}>{register?"Already registered? Sign in":"Create account"}</button>
      </form>:<>
        <h2>{points===undefined?"Account":points+" demo points"}</h2><p>Points have no cash value.</p>
        {!!person?.pending.length&&<p role="status">{person.pending.length * policy.rewardPoints} points pending · Waiting for task finalization.</p>}
        {person&&!person.consent&&<form onSubmit={e=>{
          e.preventDefault();
          void perform(async()=>{await call("participant",z.object({consent:z.literal(true)}),token,{adult:true,consent:true});return "Consent recorded.";});
        }}>
          <label><input type="checkbox" required/> I’m 18 or older and volunteer to share counts and timestamps for public queue summaries. My account is linked privately to my reports.</label>
          <button disabled={busy}>Agree and participate</button>
        </form>}
        <button className={s.light} disabled={busy} onClick={()=>perform(async()=>{
          const result=await auth.current?.auth.signOut({scope:"local"});
          if(result?.error)throw new Error("Could not sign out.");
          return "Signed out.";
        })}>Sign out</button>
      </>}
      <p>Count only from a safe spot. Don’t travel for a task, take photos or identify anyone.</p>
      {person?.operator&&<form onSubmit={e=>{
        e.preventDefault();
        const f=new FormData(e.currentTarget);
        void perform(async()=>{
          mutation.current ||= crypto.randomUUID();
          await call("tasks",z.object({taskId:id}),token,{taskType:"QUEUE_COUNT",locationId:f.get("venue"),
            title:"Count the café queue",instructions:"Count everyone waiting in line now. Exclude staff."},mutation.current);
          mutation.current="";return "Task created.";
        });
      }}><h2>Create task</h2><label>Approved café<select name="venue" required onChange={()=>{mutation.current="";}}>
        {person.venues.map(v=><option key={v.locationId} value={v.locationId}>{v.name}</option>)}</select></label>
        <button disabled={busy||!person.venues.length}>Open five-minute task</button>
      </form>}
    </aside></div>
  </div></main>;
}
