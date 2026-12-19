"use client";

import styles from "./ask.module.css";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { z } from "zod";
import { assessment, id, inferenceMeta, question, type Assessment } from "@/contracts";
import { explainAssessment } from "@/agents/evidence";

const result = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("RESULT"), assessment }),
  z.object({ kind: z.enum(["CLARIFY", "REJECT"]) }),
]).and(z.object({ totalMs: z.number().nonnegative(), meta: inferenceMeta.optional() }));
const states = {
  PENDING: "Preparing your request…", WAITING_FOR_HUMANS: "Waiting for volunteers…",
  ASSESSING: "Comparing observations…", COMPLETED: "Observation complete",
  INSUFFICIENT: "Not enough observations arrived.", FAILED: "The request failed.",
  CANCELLED: "Request cancelled.", NEEDS_CLARIFICATION: "Please clarify the venue and try again.",
};
const status = z.object({ state: z.enum(Object.keys(states) as (keyof typeof states)[]), result: assessment.nullable() });

async function read(path: string, signal: AbortSignal, text?: string, token?: string) {
  const response = await fetch(path, {
    method: text ? "POST" : "GET", cache: "no-store", signal,
    headers: { "Content-Type": "application/json", ...(token ? { "Idempotency-Key": token } : {}) },
    body: text ? JSON.stringify({ question: text }) : undefined,
  });
  if (!response.ok) throw new Error(response.status === 429 ? "Limited" : "Unavailable");
  return (await response.json()).data as unknown;
}

function Reports({ value }: { value: Assessment }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const ages = value.observedAt.map(t => Math.max(0, now - Date.parse(t)));
  const stale = ages.some(age => age > 900000);
  return <section>
    <h2>{stale ? "Reports expired. Check again." : explainAssessment(value)}</h2>
    <p>{value.contributorCount} contributors · Self-reported</p>
    {value.observedAt.map((t, i) => <p key={i}>
      <time dateTime={t}>{new Date(t).toLocaleString()}</time> · {Math.floor(ages[i] / 60000)} min ago
    </p>)}
  </section>;
}

export default function Ask() {
  const [text, setText] = useState("");
  const [answer, setAnswer] = useState<z.infer<typeof result>>();
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [requestId, setId] = useState("");
  const [final, setFinal] = useState<Assessment>();
  const token = useRef("");

  async function submit(fresh: boolean) {
    if (busy || !question.safeParse(text).success) return;
    setBusy(true);
    setMessage(fresh ? "Sending request…" : "Checking reports…");
    if (!fresh) { setAnswer(undefined); setFinal(undefined); }
    try {
      const signal = AbortSignal.timeout(15000);
      if (fresh) {
        token.current ||= crypto.randomUUID();
        const data = await read("/api/requests", signal, text, token.current);
        setId(z.object({ requestId: id }).parse(data).requestId);
        setMessage(states.PENDING);
      } else {
        setAnswer(result.parse(await read("/api/intelligence/query", signal, text)));
        setMessage("");
      }
    } catch (error) {
      setMessage(error instanceof Error && error.message === "Limited"
        ? "Too many requests. Try again in a minute."
        : fresh ? "We couldn't confirm your request. Retry the same question."
        : "The queue check is unavailable. No estimate was returned. Try again later.");
    } finally { setBusy(false); }
  }

  useEffect(() => {
    if (!requestId) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    let failures = 0;
    async function poll() {
      try {
        const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(10000)]);
        const update = status.parse(await read("/api/requests/" + requestId, signal));
        if (controller.signal.aborted) return;
        failures = 0;
        setMessage(states[update.state]);
        if (!["PENDING", "WAITING_FOR_HUMANS", "ASSESSING"].includes(update.state)) {
          setFinal(update.result ?? undefined);
          setAnswer(undefined);
          setId("");
          token.current = "";
          return;
        }
      } catch {
        if (controller.signal.aborted) return;
        if (++failures >= 3) {
          setMessage("Status unavailable. Retry the same request to resume.");
          setId("");
          return;
        }
      }
      timer = setTimeout(poll, 3000);
    }
    timer = setTimeout(poll, 3000);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [requestId]);

  const locked = busy || Boolean(requestId);
  return <main className={styles.page}>
    <div>
      <Link href="/">The Human API</Link>
      <h1>RealityCheck</h1>
      <p>Check the last 15 minutes of queue reports at an approved public venue.</p>
      <form onSubmit={e => { e.preventDefault(); void submit(false); }}>
        <label htmlFor="question">Which queue do you want to check?</label>
        <textarea id="question" required maxLength={1000} disabled={locked} value={text}
          placeholder="Include the café name in your question"
         
          onChange={e => { setText(e.target.value); setAnswer(undefined); setFinal(undefined);
            setMessage(""); token.current = ""; }} />
        <button disabled={locked || !text.trim()}>Check reports</button>
      </form>
      <div aria-live="polite">
        {message && <p>{message}</p>}
        {answer?.kind === "CLARIFY" && <p>Please name one approved café.</p>}
        {answer?.kind === "REJECT" && <p>Only public queue counts are supported.</p>}
        {answer?.kind === "RESULT" && <Reports value={answer.assessment} />}
        {final && <Reports value={final} />}
        {answer && <p>
          {answer.meta && <>{answer.meta.provider === "gemini" ? "Gemini" : "Nebius"} · {answer.meta.modelId} · Inference {Math.round(answer.meta.durationMs)} ms · </>}
          Total server time {Math.round(answer.totalMs)} ms
        </p>}
      </div>
      {answer?.kind === "RESULT" && !locked && <button onClick={() => submit(true)}
       >Request new observations</button>}
    </div>
  </main>;
}
