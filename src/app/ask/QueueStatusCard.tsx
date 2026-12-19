import { useEffect, useState } from "react";
import type { Assessment } from "@/contracts";
import { explainAssessment } from "@/agents/evidence";

const badges = {
  CONSISTENT: ["Consistent", "#D1FAE5", "#065F46"],
  CONTRADICTORY: ["Reports disagree", "#FEF3C7", "#92400E"],
  INSUFFICIENT: ["Insufficient reports", "#F3F4F6", "#374151"],
  EXPIRED: ["Expired", "#F3F4F6", "#374151"],
};

type Props = { value: Assessment; disabled: boolean; onRequest: () => void };

export function QueueStatusCard({ value, disabled, onRequest }: Props) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const ages = value.observedAt.map(t => Math.max(0, now - Date.parse(t)));
  // A range cannot be recomputed when one source expires without the individual counts.
  const expired = ages.some(age => age > 900000) ||
    (!ages.length && value.limitations.includes("Reports outside the time window were excluded."));
  const [label, background, color] = badges[expired ? "EXPIRED" : value.verdict];
  return <section aria-label="Queue status" style={{
    background: "#FDF6EC", color: "#3B1F0C", border: "1px solid #E8D5B7",
    maxWidth: 390, borderRadius: 16, padding: 20, boxSizing: "border-box",
  }}>
    <strong style={{ background, color, padding: "4px 10px", borderRadius: 16 }}>{label}</strong>
    <h2 style={{ marginTop: 14 }}>{expired ? "Reports expired. Check again." : explainAssessment(value)}</h2>
    <p>Self-reported · Presence unverified</p>
    <p>{value.contributorCount} {value.contributorCount === 1 ? "contributor" : "contributors"}</p>
    {value.observedAt.map((stamp, i) => <p key={i}>
      <time dateTime={stamp}>{new Date(stamp).toLocaleTimeString()}</time>
      {" · "}{ages[i] < 60000 ? "Under 1 min ago" : Math.floor(ages[i] / 60000) + " min ago"}
    </p>)}
    <button type="button" disabled={disabled} onClick={onRequest}
      style={{ margin: "12px 0", width: "100%", border: "2px solid #0D9488" }}>
      Request fresh observations
    </button>
    <small>The Human API · RealityCheck · Queue data only</small>
  </section>;
}
