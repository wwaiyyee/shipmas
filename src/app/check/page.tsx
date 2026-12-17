"use client";

import styles from "./check.module.css";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { z } from "zod";
import { assessment, id, inferenceMeta, standalone } from "@/contracts";

type Row = { count: string; observedAt: string };

const assessResult = z.object({
  assessment,
  meta: inferenceMeta.optional(),
  explanation: z.string().optional(),
});

const deepReport = assessment.and(z.object({
  median: z.number(),
  spread: z.number().int().nonnegative(),
  fresh: z.boolean(),
}));

const deepResult = z.discriminatedUnion("status", [
  z.object({ status: z.enum(["PENDING", "RUNNING"]), jobId: id }),
  z.object({
    status: z.literal("COMPLETED"),
    executionRef: z.string().min(1),
    durationMs: z.number().nonnegative(),
    report: deepReport,
  }),
  z.object({ status: z.literal("FAILED"), message: z.string().optional() }),
]);

function blankRow(observedAt = ""): Row {
  return { count: "", observedAt };
}

async function postJson(path: string, body: unknown, signal: AbortSignal, token?: string) {
  const response = await fetch(path, {
    method: "POST",
    cache: "no-store",
    signal,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { "Idempotency-Key": token } : {}),
    },
    body: JSON.stringify(body),
  });
  if (!response.ok) {
    throw new Error(response.status === 429 ? "Rate limited. Please wait and try again." : "Assessment service unavailable.");
  }
  return (await response.json()).data as unknown;
}

export default function CheckPage() {
  const [rows, setRows] = useState<Row[]>(() => [blankRow(), blankRow()]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<"assess" | "deep" | null>(null);
  const [assessed, setAssessed] = useState<z.infer<typeof assessResult> | null>(null);
  const [deep, setDeep] = useState<z.infer<typeof deepResult> | null>(null);
  const [jobId, setJobId] = useState<string | null>(null);
  const controller = useRef<AbortController | null>(null);

  useEffect(() => () => controller.current?.abort(), []);

  useEffect(() => {
    if (!jobId) return;
    let active = true;
    const poll = async () => {
      try {
        const res = await fetch(`/api/assessments/deep/${jobId}`, { cache: "no-store" });
        if (!res.ok) throw new Error("Unable to read deep analysis status.");
        const parsed = deepResult.parse((await res.json()).data);
        if (!active) return;
        setDeep(parsed);
        if (parsed.status === "COMPLETED" || parsed.status === "FAILED") {
          setJobId(null);
          setBusy(null);
        }
      } catch (err) {
        if (!active) return;
        setError(err instanceof Error ? err.message : "Deep analysis failed.");
        setJobId(null);
        setBusy(null);
      }
    };
    const timer = setInterval(poll, 3000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [jobId]);

  function parseReports() {
    const parsed = standalone.safeParse(
      rows.map(r => ({ count: Number(r.count), observedAt: r.observedAt.trim() })),
    );
    if (!parsed.success) {
      setError("Enter 2–3 valid records: integer count (0–10000) and UTC ISO timestamp (e.g. 2026-12-18T01:00:00Z).");
      return null;
    }
    return parsed.data;
  }

  async function runAssess(e: React.FormEvent) {
    e.preventDefault();
    const reports = parseReports();
    if (!reports) return;
    controller.current?.abort();
    const next = new AbortController();
    controller.current = next;
    setError(null);
    setBusy("assess");
    try {
      const raw = await postJson("/api/assessments", { reports }, next.signal);
      setAssessed(assessResult.parse(raw));
    } catch (err) {
      if ((err as Error).name !== "AbortError") {
        setError(err instanceof Error ? err.message : "Assessment unavailable.");
      }
    } finally {
      setBusy(null);
    }
  }

  async function runDeep() {
    const reports = parseReports();
    if (!reports) return;
    controller.current?.abort();
    const next = new AbortController();
    controller.current = next;
    setError(null);
    setDeep(null);
    setJobId(null);
    setBusy("deep");
    try {
      const token = crypto.randomUUID();
      const raw = await postJson("/api/assessments/deep", { reports }, next.signal, token);
      const parsed = deepResult.parse(raw);
      setDeep(parsed);
      if (parsed.status === "PENDING" || parsed.status === "RUNNING") {
        setJobId(parsed.jobId);
      } else {
        setBusy(null);
      }
    } catch (err) {
      if ((err as Error).name !== "AbortError") {
        setError(err instanceof Error ? err.message : "Luxor deep analysis unavailable.");
      }
      setBusy(null);
    }
  }

  function updateRow(index: number, patch: Partial<Row>) {
    setRows(prev => prev.map((row, i) => (i === index ? { ...row, ...patch } : row)));
  }

  return (
    <main className={styles.page}>
      <div>
        <Link href="/">← The Human API</Link>
        <h1>ProofLens</h1>
        <p>Independently assess 2–3 queue observations or run deterministic Python analysis in a Luxor sandbox.</p>
        <p className={styles.badge}>User-supplied evidence is unverified and self-reported</p>

        <form onSubmit={runAssess}>
          {rows.map((row, i) => (
            <fieldset key={i}>
              <legend>Observation {i + 1}</legend>
              <label htmlFor={`count-${i}`}>Queue count (0–10000)</label>
              <input
                id={`count-${i}`}
                type="number"
                min={0}
                max={10000}
                step={1}
                required
                value={row.count}
                onChange={e => updateRow(i, { count: e.target.value })}
              />
              <label htmlFor={`time-${i}`}>Observed at (UTC ISO)</label>
              <input
                id={`time-${i}`}
                type="text"
                placeholder="2026-12-18T01:00:00Z"
                required
                value={row.observedAt}
                onChange={e => updateRow(i, { observedAt: e.target.value })}
              />
            </fieldset>
          ))}

          <div className={styles.actions}>
            {rows.length < 3 && (
              <button
                type="button"
                className={styles.secondary}
                onClick={() => setRows(prev => [...prev, blankRow(new Date().toISOString().replace(/\.\d{3}Z$/, "Z"))])}
              >
                + Add 3rd observation
              </button>
            )}
            {rows.length === 3 && (
              <button
                type="button"
                className={styles.secondary}
                onClick={() => setRows(prev => prev.slice(0, 2))}
              >
                Remove 3rd
              </button>
            )}
            <button type="submit" disabled={busy !== null}>
              {busy === "assess" ? "Checking…" : "Assess evidence"}
            </button>
            <button
              type="button"
              className={styles.secondary}
              disabled={busy !== null}
              onClick={runDeep}
            >
              {busy === "deep" ? "Running Luxor…" : "Run deep analysis (Luxor)"}
            </button>
          </div>
        </form>

        {error && <section role="alert"><p>{error}</p></section>}

        {assessed && (
          <section>
            <h2>Deterministic Assessment: {assessed.assessment.verdict}</h2>
            {assessed.assessment.min !== null && assessed.assessment.max !== null && (
              <p>Reported range: {assessed.assessment.min}–{assessed.assessment.max} ({assessed.assessment.contributorCount} records)</p>
            )}
            <p className={styles.meta}>Observed at: {assessed.assessment.observedAt.join(", ")}</p>
            <p className={styles.meta}>Limitations: {assessed.assessment.limitations.join(" ")}</p>
            <p className={styles.meta}>Physical presence verified: false (self-reported / unverified input).</p>
            {assessed.explanation && <p>{assessed.explanation}</p>}
            {assessed.meta && (
              <p className={styles.meta}>
                Model: {assessed.meta.modelId} · Inference: {Math.round(assessed.meta.durationMs)} ms
              </p>
            )}
          </section>
        )}

        {deep && (
          <section>
            <h2>Luxor Deep Analysis: {deep.status}</h2>
            {deep.status === "COMPLETED" && (
              <>
                <p>
                  Verdict: <strong>{deep.report.verdict}</strong> · Median: {deep.report.median} · Spread: {deep.report.spread} · Fresh: {deep.report.fresh ? "Yes" : "No"}
                </p>
                {deep.report.min !== null && deep.report.max !== null && (
                  <p>Range: {deep.report.min}–{deep.report.max} ({deep.report.contributorCount} records)</p>
                )}
                <p className={styles.meta}>Execution ref: {deep.executionRef} · Sandbox duration: {Math.round(deep.durationMs)} ms</p>
                <p className={styles.meta}>Limitations: {deep.report.limitations.join(" ")}</p>
              </>
            )}
            {deep.status === "FAILED" && <p>{deep.message ?? "Luxor sandbox execution failed."}</p>}
            {(deep.status === "PENDING" || deep.status === "RUNNING") && <p>Sandbox job {deep.jobId} is running…</p>}
          </section>
        )}
      </div>
    </main>
  );
}
