"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { z } from "zod";
import { assessment, count, standalone } from "@/contracts";
import { evaluateStandalone } from "@/server/evidence/policy";
import { explainAssessment } from "@/agents/evidence";
import styles from "../ask/ask.module.css";

const job = z.discriminatedUnion("status", [
  z.object({ status: z.literal("PENDING"), jobId: z.string().min(1).max(180) }),
  z.object({ status: z.literal("COMPLETED"), executionRef: z.string().min(1),
    durationMs: z.number().nonnegative(), report: assessment.safeExtend({
      median: z.number().min(0).max(10000).nullable(), spread: count.nullable(), fresh: z.boolean(),
    }) }),
]);
type Completed = Extract<z.infer<typeof job>, { status: "COMPLETED" }>;
const blank = () => ({ count: "", time: "" });

export default function Check() {
  const [rows, setRows] = useState([blank(), blank()]);
  const [local, setLocal] = useState<ReturnType<typeof evaluateStandalone>>();
  const [deep, setDeep] = useState<Completed>();
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const active = useRef<AbortController | null>(null);
  const key = useRef("");
  useEffect(() => () => active.current?.abort(), []);

  function edit(next: typeof rows) {
    setRows(next); setLocal(undefined); setDeep(undefined); setMessage(""); key.current = "";
  }

  function reports() {
    const now = Date.now();
    return standalone.parse(rows.map(row => {
      const time = new Date(row.time).getTime();
      if (!/^\d+$/.test(row.count) || !Number.isFinite(time) || time > now + 30000) {
        throw new Error("Invalid report");
      }
      return { count: Number(row.count), observedAt: new Date(time).toISOString() };
    }));
  }

  function compare() {
    try {
      setLocal(evaluateStandalone(reports(), Date.now()));
      setMessage("");
    } catch {
      setMessage("Enter whole counts from 0 to 10,000 and valid observation times in the past.");
    }
  }

  async function analyze() {
    const controller = new AbortController();
    active.current = controller;
    setBusy(true);
    setMessage("Waiting for sandbox analysis…");
    key.current ||= crypto.randomUUID();
    try {
      const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(60000)]);
      const url = "/api/assessments/deep";
      let response = await fetch(url, {
        method: "POST", signal, headers: { "Content-Type": "application/json", "Idempotency-Key": key.current },
        body: JSON.stringify({ reports: reports() }),
      });
      while (response.ok) {
        const data = job.parse((await response.json()).data);
        if (data.status === "COMPLETED") {
          setDeep(data); setMessage(""); return;
        }
        await new Promise(resolve => setTimeout(resolve, 3000));
        response = await fetch(url + "/" + encodeURIComponent(data.jobId), { signal, cache: "no-store" });
      }
      setMessage(response.status === 429 ? "Analysis limit reached." : "Sandbox analysis is unavailable. Your local comparison is still visible.");
    } catch {
      if (!controller.signal.aborted) setMessage("Could not verify a sandbox result. Try again later.");
    } finally {
      if (!controller.signal.aborted) setBusy(false);
    }
  }

  return <main className={styles.page}><div>
    <Link href="/">The Human API</Link> · <Link href="/ask">RealityCheck</Link>
    <h1>ProofLens</h1>
    <p>Compare two or three self-reported queue counts. The local check excludes reports older than 15 minutes.</p>
    <p>These records are unverified. They do not establish who was there or enter the live queue results.</p>
    <form onSubmit={e => { e.preventDefault(); compare(); }}>
      <fieldset disabled={busy}>
        {rows.map((row, i) => <section key={i}>
          <h2>Report {i + 1}</h2>
          <label>People in line <input required type="number" min="0" max="10000" step="1"
            value={row.count} onChange={e => edit(rows.map((r,j) => j === i ? {...r,count:e.target.value} : r))} /></label>
          <label>Observed at (local time) <input required type="datetime-local" step="1"
            value={row.time} onChange={e => edit(rows.map((r,j) => j === i ? {...r,time:e.target.value} : r))} /></label>
        </section>)}
        <button type="button" onClick={() => edit(rows.length === 2 ? [...rows,blank()] : rows.slice(0,2))}>
          {rows.length === 2 ? "Add third report" : "Remove third report"}</button>{" "}
        <button>Compare reports</button>
      </fieldset>
    </form>
    <div aria-live="polite">
      {local && <section><h2>Local comparison · {local.assessment.verdict.toLowerCase()}</h2>
        <p>{explainAssessment(local.assessment)}</p>
        <p>{local.reports.length} of {rows.length} reports in the time window at comparison.</p>
      </section>}
      {message && <p>{message}</p>}
      {deep && <section><h2>Luxor · Completed in {deep.durationMs} ms</h2>
        <p>{explainAssessment(deep.report)}</p>
        <p>Median {deep.report.median ?? "unavailable"} · Spread {deep.report.spread ?? "unavailable"}</p>
        <p>Execution {deep.executionRef}</p></section>}
    </div>
    {local && !deep && <button disabled={busy} onClick={analyze}>Run deep analysis</button>}
  </div></main>;
}
