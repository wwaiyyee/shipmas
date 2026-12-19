// Adapted from Shelled Cloud QueueStatus, run-1797617049937-kdkih.
import { useEffect, useState } from "react";
import type { Assessment } from "@/contracts";
import "./queue.css";

const verdictCopy = {
  CONSISTENT: { label: "Reports agree", tone: "positive", description: "Recent counts differ by at most two people." },
  CONTRADICTORY: { label: "Reports conflict", tone: "warning", description: "Reports disagree. No reliable queue estimate." },
  INSUFFICIENT: { label: "Not enough reports", tone: "muted", description: "Too few recent reports for a queue estimate. Two fresh counts are needed. Try the sample below." },
  EXPIRED: { label: "Expired", tone: "muted", description: "Reports expired. Request a fresh check or try the sample below." },
};

function formatAge(age: number) {
  const minutes = Math.max(0, Math.floor(age / 60000));
  return minutes === 0 ? "just now" : minutes + " min ago";
}

type Props = { value: Assessment; disabled: boolean; onRequest: () => void };

export function QueueStatusCard({ value, disabled, onRequest }: Props) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const { verdict, min, max, contributorCount, observedAt } = value;
  const ages = observedAt.map(t => now - Date.parse(t));
  // An aggregate range cannot be recomputed after one contributor expires.
  const stale = ages.some(age => age > 900000) ||
    (!ages.length && value.limitations.includes("Reports outside the time window were excluded."));
  const copy = verdictCopy[stale ? "EXPIRED" : verdict];
  const rangeAvailable = verdict === "CONSISTENT" && !stale && min != null && max != null;
  return <section className="queue-card" aria-label="Queue status">
    <div className="venue-row">
      <h2>Queue status</h2>
      <span className={`verdict-pill ${copy.tone}`}>{copy.label}</span>
    </div>
    <div className={`signal-panel ${copy.tone}`}>
      <span className="range-label">Observed queue</span>
      {rangeAvailable ? <strong className="range">
        {min === max ? min : [min, max].join("–")}<small>{min === 1 && max === 1 ? " person" : " people"}</small>
      </strong> : <strong className="range muted-range">Unresolved</strong>}
      <p>{copy.description}</p>
    </div>
    <div className="trust-note"><span className="shield" aria-hidden="true">◌</span>
      <span><strong>Presence unverified.</strong> Counts are self-reported. Agreement cannot prove the count is accurate.</span>
    </div>
    <div className="observations">
      <div className="section-heading"><span>Report ages</span><span>{contributorCount} {contributorCount === 1 ? "contributor" : "contributors"}</span></div>
      <ul>{observedAt.map((timestamp, index) => <li key={index}>
        <span className="report-mark" /> Self-reported observation
        <time dateTime={timestamp}>{formatAge(ages[index])}</time>
      </li>)}</ul>
    </div>
    <button className="request-button" type="button" onClick={onRequest} disabled={disabled}>
      Request fresh observations <span aria-hidden="true">↗</span>
    </button>
  </section>;
}
