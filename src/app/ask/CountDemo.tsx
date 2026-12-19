import { useState } from "react";
import { evaluate } from "@/server/evidence/policy";
import styles from "./ask.module.css";

// Fixed scenario clock. Demo counts never enter the live query or task form.
const reference = Date.UTC(2026, 0, 1, 12);
export function CountDemo() {
  const [second, setSecond] = useState(7);
  const [age, setAge] = useState(5);
  const { assessment } = evaluate([
    { count: 6, observedAt: new Date(reference - 60000).toISOString() },
    { count: second, observedAt: new Date(reference - age * 60000).toISOString() },
  ], reference);
  return <details className={styles.demo}>
    <summary>Try a queue check with sample data</summary>
    <p><strong>Demo only.</strong> No live café data. Nothing is sent or saved.</p>
    <p>One person counted 6 people a minute ago. Adjust the second report.</p>
    <label>Second count · {second} people
      <input type="range" min="0" max="16" value={second}
        onChange={e => setSecond(e.target.valueAsNumber)} />
    </label>
    <label>Report age · {age} min
      <input type="range" min="1" max="30" value={age}
        onChange={e => setAge(e.target.valueAsNumber)} />
    </label>
    <output>{assessment.verdict === "INSUFFICIENT" ? "Only one fresh report. Two are needed."
      : assessment.verdict === "CONTRADICTORY" ? "Reports disagree. No reliable estimate."
      : `Reports agree · ${assessment.min === assessment.max ? assessment.min : assessment.min + "–" + assessment.max} people`}</output>
  </details>;
}
