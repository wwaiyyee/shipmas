"use client";

import { CountDemo } from "./CountDemo";
import styles from "./ask.module.css";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { z } from "zod";
import { assessment, id, inferenceMeta, question, type Assessment } from "@/contracts";
import { QueueStatusCard } from "./QueueStatusCard";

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

function example(name: string) {
  return name ? `How many people are waiting at ${name}?` : "";
}

export default function AskForm({ cafes, selected }: { cafes: string[] | null; selected: string }) {
  const [text, setText] = useState(example(selected));
  function edit(value: string) {
    setText(value);
    setAnswer(undefined);
    setFinal(undefined);
    setMessage("");
    token.current = "";
  }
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
        ? "Live request limit reached. Try the sample below or check back later."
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
  const reports = final ?? (answer?.kind === "RESULT" ? answer.assessment : undefined);
  return <main className={styles.page}>
    <div>
      <Link href="/">The Human API</Link>
      <h1>RealityCheck</h1>
      <p>Check reports from the last 15 minutes. No sign-in required.</p>
      <form onSubmit={e => { e.preventDefault(); void submit(false); }}>
        <fieldset disabled={locked} className={styles.coverage}>
          <legend>Approved cafés</legend>
          {cafes?.length ? <>
            <p>Choose a café to fill in the question. Recent reports may be unavailable.</p>
            {cafes.map(name => <button key={name} type="button" aria-pressed={text === example(name)}
              onClick={() => edit(example(name))}>{name}</button>)}
          </> : <p>{cafes ? "No cafés are covered right now." : "We couldn’t load the café list."} Try the sample below.</p>}
        </fieldset>
        <label htmlFor="question">Which queue do you want to check?</label>
        <p id="queue-help">Use the café name and branch. No street address or Maps link needed.{cafes?.[0] && <> Example: {example(cafes[0])}</>}</p>
        <textarea aria-describedby="queue-help" id="question" required maxLength={1000} disabled={locked} value={text}
          placeholder="Include the café name in your question"

          onChange={e => edit(e.target.value)} />
        <button disabled={locked || !text.trim()}>Check reports</button>
      </form>
      <div aria-live="polite">
        {message && <p>{message}</p>}
        {answer?.kind === "CLARIFY" && <p>Include one approved café name and branch in your question.</p>}
        {answer?.kind === "REJECT" && <p>Only public queue counts are supported.</p>}
        {reports && <QueueStatusCard value={reports} disabled={locked} onRequest={() => void submit(true)} />}
        {answer && <p>
          {answer.meta && <>{answer.meta.provider === "gemini" ? "Gemini" : "Nebius"} · {answer.meta.modelId} · Inference {Math.round(answer.meta.durationMs)} ms · </>}
          Total server time {Math.round(answer.totalMs)} ms
        </p>}
      </div>
      <CountDemo />
    </div>
  </main>;
}
