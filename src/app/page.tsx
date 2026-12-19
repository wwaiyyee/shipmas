import { Suspense } from "react";
import { coveredCafes } from "./ask/coverage";
import Link from "next/link";
import s from "./home.module.css";

async function Coverage() {
  const cafes = await coveredCafes();
  return <aside className={s.coverage} aria-label="Café coverage">
    <strong>Approved cafés</strong>
    {cafes?.length ? cafes.map(name => <Link key={name} href={{ pathname: "/ask", query: { cafe: name } }}>
      {name} ↗
    </Link>) : <span>{cafes ? "No cafés covered right now." : "Café list unavailable."}</span>}
    <span>Coverage doesn’t guarantee recent reports.</span>
  </aside>;
}

export default function Home(){
  return <main className={s.page}>
    <header><strong>◉ &nbsp;The Human API</strong><Link href="/join">Volunteer ↗</Link></header>
    <section>
      <article>
      <p>PUBLIC QUEUES &nbsp; / &nbsp; COMMUNITY REPORTS</p>
      <h1>How long is<br/>the <em>line?</em></h1>
      <div>Check what people saw in the past 15 minutes, or share a count from a café you’re already visiting.</div>
      <Link href="/ask">Check a queue &nbsp; →</Link>
      <Suspense fallback={<p>Loading café coverage…</p>}><Coverage /></Suspense>
      </article>
      <svg viewBox="0 0 300 300" aria-hidden="true">
        <path d="M20 55H242a42 42 0 0 1 0 84H58a42 42 0 1 0 0 84H266" fill="none" stroke="#a7c5b9" strokeWidth="3" strokeDasharray="4 6"/>
        {[[43,55],[111,55],[179,55],[247,55],[207,139],[139,139],[71,139],[90,223],[158,223]].map(([x,y],i)=>
          <g key={i} transform={`translate(${x} ${y})`} fill={i===0?"#d65a31":"#075e54"}>
            <path d="M-23 18 Q-23 -8 0 -8 Q23 -8 23 18 Z"/><circle cy="-11" r="14" stroke="#f8f8f4" strokeWidth="4"/>
          </g>)}
        <circle cx="241" cy="223" r="26" fill="#d7ee9b"/><path d="M230 223h22m-11-11 11 11-11 11" stroke="#192822" strokeWidth="3" fill="none"/>
      </svg>
    </section>
    <nav>
      <Link href="/ask"><small>01 / ASK</small><h2>RealityCheck ↗</h2>See recent counts and whether they agree.</Link>
      <Link href="/join"><small>02 / JOIN</small><h2>SideQuest ↗</h2>Report a count and earn demo points.</Link>
      <Link href="/check"><small>03 / CHECK</small><h2>ProofLens ↗</h2>Compare two or three observations.</Link>
    </nav>
    <footer>Self-reported counts can change quickly. Agreement cannot verify physical presence or accuracy.</footer>
  </main>;
}
