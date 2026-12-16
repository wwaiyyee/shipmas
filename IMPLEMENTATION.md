# The Human API — IMPLEMENTATION.md

**Version 2.0 | Proposed final baseline | 17–18 December 2026 (MYT)**

## 0. Authority
This replaces v1.1 in full. Both human owners approve before coding; thereafter neither coding agents nor scripts may change this file or AGENTS.md. Amendments require both owners' approval in a dedicated PR. MUST means mandatory for the intended full release. Only these two root Markdown files are allowed, including all case variants and Markdown extensions. No README, STATUS, nested instructions or generated Markdown. Progress and evidence belong in GitHub issues/PR comments or supervisor reports. Do not delete existing unrelated files without approval. No implementation or eligibility is asserted by this plan.

## 1. Final product
**Tagline:** Giving AI agents access to the physical world.

**Description (within 140 characters):** The Human API gives AI agents access to the physical world by collecting human observations and delivering reliable, evidence-based answers.

Problem: digital AI cannot independently observe many physical-world conditions. Solution: a callable human observation network with bounded voluntary tasks, structured evidence and transparent limitations. Target users: AI developers, event visitors and people seeking recent local information. Commercial hypothesis: customers would pay to avoid wasted trips or waiting; no payments required or implemented.

One product, one public repository, one shared backend, three standalone modules:

| Module | Route | User capability | Owner |
|---|---|---|---|
| RealityCheck | /ask | Ask for latest observations; optionally request a new observation task; track result | P1 |
| SideQuest | /join | Browse, consent, claim, submit, view demo points; operator creates independent task | P2 |
| ProofLens | /check | Independently assess 2–3 supplied observations; run deep analysis on Luxor | P1 |

MVP only QUEUE_COUNT at an approved public venue with consenting adult contributors. No private surveillance, photos, continuous GPS, facial recognition, dangerous errands, real money, model training, Linq or Shelled AI integration. Demo points have no monetary value. Agreement does not establish truth or physical presence. Never fabricate observations or claim verified presence. Public examples must clearly distinguish actual observations from fixtures.

## 2. Official competition requirements and evidence
Source: challenge requirements supplied by the project owner in this conversation. Provider APIs, account access and platform behavior still require live verification. Deadline: 19 Dec 2026 23:59 PT = 20 Dec 15:59 MYT. Target submission 18 Dec 21:00 MYT, with remaining time for corrections/feedback.

| ID | Mandatory requirement | Owner | Evidence |
|---|---|---|---|
| F1 | Register on Agentverse; valid agent1q... address verified in Merry Shipmas from profile URL | P1 | actual profile, address, verification |
| F2 | Direct https://asi1.ai/ai/<handle> link and one-line prompt | P1 | tested public link and prompt |
| F3 | Real external tool/data job completed in strictly under 20 seconds | Both | actual ASI:One end-to-end timing and correct fresh result |
| F4 | Official fetch_users_ping.py client-side HMAC-SHA256 telemetry, channel fetch, hashed_person_id u_<24 hex> | P1 | redacted actual ping and official integration verification |
| N1 | Current open model on Nebius Token Factory, real feature, check pricing and pay actual usage | P1 | model ID, approved spend, real inference |
| N2 | Verify recorded token usage in Token Factory | P1 | dashboard evidence correlated with test |
| N3 | Show live model name and actual inference duration alongside result | P1 | live RealityCheck/ProofLens result |
| N4 | Public GitHub source showing Token Factory integration and model ID | P2 | public URL, commit, non-secret model config |
| L1 | Active Luxor workspace, real commands via @luxorai/sandbox SDK or luxor CLI | P2 | sandbox execution ID/status, command and output |
| L2 | Return actual sandbox result in app; public repo or live proof submitted in Merry Shipmas | Both | ProofLens result and proof URL |
| L3 | Main product HTTP 200, no forced login wall | P2 | anonymous browser and HTTP test |
| S1 | Give two reviews, receive two, publish one change based on feedback | Both | platform records, feedback-linked commit and deployed change |
| S2 | Submit same project for main and both power-ups before deadline | Both | submission confirmation |

Verify whether one feedback cycle satisfies both tracks; complete additional records if platform requires. No screenshots required for Luxor submission, but redacted logs may help. Cash prize advertised $1,500 Fetch + $400 Luxor; Nebius $1,500 credits split $1,000/$500, not cash; no awards guaranteed. Fetch is first priority if schedule slips; do not claim full power-up eligibility if blocked.

## 3. Architecture and stack
Next.js App Router, TypeScript strict, npm, Tailwind/shadcn, Zod, Supabase Postgres/Auth, OpenAI-compatible Nebius SDK (verify endpoint), Vitest, Playwright, GitHub, Vercel. Fetch adapter may be Python/uAgents on Agentverse or compatible separate host; confirm official deployment method. Luxor SDK or CLI runs approved Python analysis in remote Linux. No training. Use simple typed orchestration with durable DB events; LangGraph.js is optional only if already available and does not delay core work. No long-lived HTTP request waiting for humans. Poll status every 3 seconds while active. Use scheduled worker supported by actual host; prove expiry runs even with browser closed.

```mermaid
flowchart TD
  ASI[ASI:One] --> F[Fetch agent]
  F --> API[Shared Next.js API]
  R[RealityCheck] --> API
  S[SideQuest] --> API
  P[ProofLens] --> API
  API --> AI[Nebius-backed agents]
  API --> H[Human services and deterministic policy]
  H --> DB[(Supabase)]
  DB --> W[Durable workflow worker]
  W --> AI
  API --> L[Luxor sandbox adapter]
  L --> X[Approved Python analysis]
```

Three runtime roles: Request Understanding (extract approved venue and intent); Human Coordination (generate bounded task instructions); Evidence Assessment (explain deterministic evidence verdict). They are logical roles, not three required model calls per request. Server decides permissions, counts, freshness, expiry, points and verdicts. AI cannot override policy.

## 4. Three execution workflows
### A. Instant Intelligence (mandatory Fetch demo)
1. ASI:One receives: “Check the latest human-reported queue at the demo café and tell me how consistent the reports are.”
2. Fetch agent calls real backend /api/intelligence/query with authenticated service credential; public web uses same service with anonymous rate limit. Resolve approved venue; Nebius structured extraction for natural-language web requests (and Fetch when latency allows). No invented locations.
3. Retrieve latest completed eligible task for venue, with distinct consenting contributors and actual submissions; filter freshness at query time. Do not combine unrelated tasks or standalone ProofLens inputs.
4. Deterministic verdict and range; return observation timestamps, contributor count, provenance and limitations. If fresh consistent reports exist, complete answer. If missing, stale or contradictory, explicitly return insufficient/contradictory, offer new task through web. A task acknowledgement is NOT a completed Fetch demo.
5. Render concise answer in ASI:One. Target <10s, strict acceptance <20s measured from sending prompt to final visible answer. No Luxor startup, human waiting or sequential multi-agent chain on this path. Proposed budget routing 3s, parse 2s, DB/policy 1s, response 3s, buffer 11s. Bound network timeouts; no unbounded retries. Record actual end-to-end latency, not just backend duration. Test 5 successful fresh-data runs including cold start; each <20s is internal release target, official requirement at least one real completed job.

Demo venue must be a real named permitted café; configure canonical ID and aliases. Recruit contributors to refresh genuine reports before judging/testing. Display age and do not keep stale data artificially fresh. If judges test later, explain insufficiency honestly; arrange ongoing voluntary refresh during demo window. No guarantee of fresh evidence outside that window; this is a real eligibility risk.

### B. On-demand Intelligence (core innovation)
Anonymous requester submits question and explicitly requests new observations. Persist request + event; return 202 and opaque owner token/session. Worker validates AI task draft, creates task; SideQuest board shows available tasks. Two distinct signed-in consenting contributors claim and submit. Persist each event. Worker assesses once enough submissions or expiry; if contradictory, allow one additional contributor before original deadline. Finalize atomically and award points once. Browser polls until terminal. Never promise completion in 20s for this workflow.

### C. Deep Evidence Analysis (Luxor)
ProofLens accepts 2–3 standalone records or redacted task evidence. Validate schema; Nebius selects approved analysis operation or explains returned report. P2 adapter starts/connects real sandbox, passes numeric counts and UTC timestamps as JSON, executes fixed versioned Python script via verified SDK/CLI, captures exit code/stdout, validates output and cleans up. Script calculates count, min/max, median, spread, freshness and consistency flags using same policy. No arbitrary user/LLM shell, network destinations or secrets in sandbox. Return actual output, duration and execution status; label user-supplied evidence unverified. Use durable job/status if sandbox exceeds HTTP budget; bounded timeout and cleanup. Local test execution is not Luxor proof. Failure visible; no fake success.

## 5. Shared policy and contracts (freeze before parallel coding)
UUIDs, UTC ISO timestamps, integer counts 0–10000, question <=1000 chars, note <=500, approved venue ID, title <=120, instructions <=500. JSON {data:...} or {error:{code,message,requestId}}. HTTP 400 invalid, 401 unauthenticated, 403 forbidden, 404 absent, 409 conflict, 429 limited, 503 unavailable. No stack traces.

```ts
type TaskDraft = {taskType:'QUEUE_COUNT'; locationId:string; title:string; instructions:string};
type TaskPolicy = {requiredParticipants:2; expirySeconds:300; rewardPoints:3; maxAdditionalParticipants:1};
type Observation = {assignmentId:string; count:number; observedAt:string; note?:string};
type Verdict = 'CONSISTENT'|'CONTRADICTORY'|'INSUFFICIENT';
type Assessment = {verdict:Verdict; min:number|null; max:number|null; contributorCount:number; observedAt:string[]; limitations:string[]; physicalPresenceVerified:false};
type InferenceMeta = {provider:'nebius'; modelId:string; durationMs:number; inputTokens?:number; outputTokens?:number};
type IntelligenceQuery = {locationId:string; observationType:'QUEUE_COUNT'; maxAgeSeconds?:number};
```
Policy: 300s task expiry (deliberate revision from initial 120s concept), 3 points per valid submission, freshness <=900s (caller may request shorter), timestamps within task lifetime and not future beyond 30s clock skew. Use server received time and claimed observed time, label self-reported. Two distinct contributors and spread <=2 => consistent; otherwise contradictory. With third report, use all valid reports; do not silently discard disagreement; if spread still >2, contradictory. Fewer than two => insufficient. Contradictory/insufficient report may display raw reported values but no confident queue estimate. Never claim independent presence verification. Example 8 and 10 is fixture only, not required live counts.

P2 exposes createTask, claimTask, submitObservation, listValidSubmissions, findLatestEligibleEvidence, requestAdditionalObservation, finalizeAssessment, enqueueEvent, leaseDueEvents and runSandboxAnalysis. P1 exposes parseRequest, generateTask, explainAssessment, queryIntelligence and processWorkflowEvent. P2 owns schemas; P1 approves. Freeze exact signatures and fixtures in src/contracts before coding. P1 uses service interfaces, not direct cross-module SQL. Nebius metadata measured monotonic clock around real inference, model ID from provider response/config verified, token counts from actual usage only; show unavailable if absent. Do not silently substitute another provider.

## 6. Persistence, security and lifecycle
| Table | Required data / constraints |
|---|---|
| profiles | auth user FK, server-managed role, consent timestamp |
| venues | canonical ID, public name, aliases, enabled |
| requests | owner user or hashed guest session, question, state, result, version |
| tasks | request nullable, venue FK, instructions, expiry, capacity, state, version |
| assignments | task/user FK, claimed time, state, unique task/user |
| submissions | unique assignment FK, count, observed/received time, note |
| assessments | task nullable, owner, verdict, report, unique final task assessment |
| reward_ledger | unique submission FK, participant, points |
| workflow_events | unique dedupe key, type, payload, state, attempts, due time, lease |
| sandbox_jobs | owner, status, redacted input, validated output, execution reference, expiry |
| rate_limits | durable scoped counters/expiry |

Requests PENDING -> NEEDS_CLARIFICATION or WAITING_FOR_HUMANS -> ASSESSING -> COMPLETED/INSUFFICIENT/FAILED; CANCELLED before terminal. Tasks OPEN -> COLLECTING -> ASSESSING -> COMPLETED/EXPIRED/FAILED; CANCELLED before terminal. Assignment CLAIMED -> SUBMITTED/EXPIRED/CANCELLED. Terminal immutable. Atomic row-lock/RPC claim, capacity 2 then at most 3, no duplicate participant or submission. Finalization and points atomic; 3 points once per valid submission even honest disagreement; cancelled tasks no points. Event lease, dedupe, bounded retry (3 attempts), recover expired leases, terminal failure visible. Worker processes expiry even without submissions. RLS, FK/check constraints, indexed due times. No public participant identities, notes or private task ownership. Public evidence is aggregate/redacted only. Guest session uses cryptographically random opaque token, hashed server-side, secure HttpOnly cookie; protect CSRF and ownership. Operator role server-managed. Auth required for claims, submissions, points and operator operations; public /ask, /check and task summaries work without sign-in. Rate limits durable: proposed 5 public AI queries/min/session and IP, 2 sandbox jobs/min/session, 10 authenticated mutations/min, global daily cost cap and concurrency cap (owners set budget before launch). No unrestricted commands or prompt injection trust. Consent and deletion/retention policy agreed before live collection.

## 7. API routes (P2 handlers except worker P1)
| Method / path | Purpose | Access |
|---|---|---|
| POST /api/intelligence/query | question or typed venue query -> immediate verdict/result/meta | public limited or Fetch service |
| POST /api/requests | explicit new task request -> 202 ID | guest session or user |
| GET /api/requests/:id | progress/result | owner |
| GET /api/tasks | redacted open task list | public |
| GET /api/tasks/:id | task and own assignment | public redacted / owner |
| POST /api/tasks | independent task creation | operator |
| POST /api/tasks/:id/claim | atomic claim | consenting user |
| POST /api/tasks/:id/submit | numeric observation | assignment owner |
| POST /api/assessments | standalone evidence -> report/meta | public limited |
| POST /api/assessments/deep | real sandbox job -> result or 202 ID | public limited |
| GET /api/assessments/deep/:id | sandbox job result | owner session |
| GET /api/rewards | own ledger | participant |
| POST /api/internal/workflow | bounded event processing | internal secret |
| GET /api/health | minimal HTTP health | public |

Use idempotency keys/natural unique keys for mutations. Public routes must never expose service credentials. Fetch service auth is separate from telemetry. Verify official telemetry script and client placement; use channel fetch and HMAC-SHA256 identifier u_ plus 24 hex, follow official canonicalization/key handling, never transmit raw identity or expose privileged secrets. If official client-side instructions conflict with security, escalate rather than invent protocol. No telemetry fabrication.

## 8. Ownership and coding sessions
Both people backend Day 1, frontend Day 2. P1 AI + Fetch/Nebius; P2 human backend + Luxor (redistributed to balance sponsor workload). Six logical coding assignments, not six required concurrent agents. Each uses isolated branch/worktree, small PRs, human review.

| Assignment | Supervisor | Backend ownership | Day 2 ownership |
|---|---|---|---|
| A1 | P1 | src/agents/request.ts, coordination.ts, evidence.ts; tests/ai | src/app/ask, src/components/ask |
| A2 | P1 | src/agents/workflow.ts, src/ai, src/app/api/internal/workflow, tests/workflow | src/app/check, src/components/check |
| A3 | P1 | src/integrations/nebius, fetch-ai, integrations/fetch-agent, tests/providers/fetch-nebius | Fetch live tests, CI/deployment |
| A4 | P2 | supabase, src/contracts, src/server/db, auth, src/app/api except internal workflow, tests/db | src/app/page.tsx, layout.tsx, globals.css, src/components/shared, src/app/auth |
| A5 | P2 | src/server/tasks, evidence, rewards, events, intelligence, tests/human | src/app/join, src/components/join |
| A6 | P2 | src/integrations/luxor, integrations/luxor-analysis, tests/providers/luxor, tests/integration | tests/e2e, Luxor proof, browser QA |

P2 scaffold/package lock custodian; P1 .github and deployment config custodian. A4 handlers call A1/A2/A5/A6 services. A6 owns sandbox execution, A2 owns ProofLens UI. Shared changes one writer, both approve contract amendments. No overlapping edits. Assign actual names at kickoff.

## 9. Provider setup and environment
First hour: P1 verifies Agentverse account, ASI direct link feasibility, official telemetry script, Nebius current model/pricing and real call. P2 verifies Luxor workspace and actual command, Supabase migration/auth, public repository and hosting. Record docs URL, timestamp, actual model/SDK, result and blocker. No invented API paths. Obtain owner approval for provider charges. .env.example placeholders only: NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY (or verified publishable key), SUPABASE_SERVICE_ROLE_KEY, NEBIUS_API_KEY, NEBIUS_BASE_URL, NEBIUS_MODEL, INTERNAL_WORKER_SECRET, FETCH_BACKEND_SECRET; provider-specific Fetch/Luxor/telemetry names only after official verification. Public model ID may be committed; secrets never. Verify no secrets in Git history before public release. No fallback counted as sponsor proof.

## 10. UI acceptance
Shared mobile-first accessible navigation, loading/error/empty states. /ask shows instant result, age, contributor count, consistency, limitations, real Nebius model and measured inference duration when used, total request time separately; new task button and progress. /join shows consent, task list, claim, count, expiry, points, operator create. /check accepts independent records, labels provenance, shows deterministic report and real Luxor deep analysis status/output; show actual model metrics when used. No login wall on public routes. No hardcoded provider badges, times or usage. Landing links all three modules and direct ASI link once verified.

## 11. Two-day execution schedule (MYT)
10 productive hours/person/day, 40 combined. Lunch 13–14, dinner 18–19. Times are targets, not evidence. Start immediately if kickoff already passed; preserve dependency order and reduce polish.

| Window | P1 | P2 | Exit |
|---|---|---|---|
| D1 09–10 | Fetch/Nebius/telemetry smoke | Luxor/Supabase smoke, scaffold | real provider checks or blockers |
| 10–11 | approve AI contracts | freeze schemas/API | G0 baseline |
| 11–13 | Fetch agent registration, Nebius client | migrations/auth, Luxor adapter smoke | actual calls and DB |
| 14–15 | request/coordination roles | task create/claim | typed handoff |
| 15–16 | evidence explanation and instant service | submission/reward/retrieval | deterministic results |
| 16–17 | durable worker, expiry | API handlers and guest access | backend vertical slice |
| 17–18 | ASI link, telemetry | sandbox script/output validation | provider proof |
| 19–20 | integrate and time ASI | integrate real DB/Luxor | live backend |
| 20–21 | joint regression | joint regression | G1 |
| D2 09–10 | RealityCheck form | shared layout/public access | routes |
| 10–11 | instant result/model metrics | SideQuest list | live reads |
| 11–12 | ProofLens form | claim/submit | live writes |
| 12–13 | ProofLens sandbox report | points/operator UI | three modules |
| 14–15 | joint integration | joint integration | G2 feature freeze |
| 15–16 | latency and provider regression | browser/mobile/security | evidence |
| 16–17 | ASI real tests and reviews | real contributors and reviews | fresh data/feedback |
| 17–18 | deploy and verify telemetry | public repo, HTTP 200, Luxor proof | production |
| 19–20 | implement feedback change | demo and submission evidence | published update |
| 20–21 | joint sign-off/submission | joint sign-off/submission | G3 |

Start peer review outreach Day 1 after first usable slice; do not wait until final hour. Both give/receive genuine feedback as platform requires; publish change after feedback. Escalate blockers within 30 min. If G1 slips, first hour Day 2 fixes mandatory backend; cut styling, optional features, not safety or sponsor tests. If feedback pending, use deadline buffer. No new features after G2 except required fixes/feedback update. If mandatory gaps persist, report partial readiness, do not falsely certify full release.

## 12. Acceptance tests and gates
| ID | Owner | Required check |
|---|---|---|
| T01 | P1 | real Nebius structured inference; malformed output rejected; actual model/time displayed; dashboard usage verified |
| T02 | P1 | ambiguous/unsafe request clarified/rejected |
| T03 | P2 | real DB/auth/RLS, cross-user denial, guest isolation |
| T04 | P2 | concurrent claims capacity and duplicate prevention |
| T05 | P2 | invalid/late/duplicate/unauthorized submission rejected |
| T06 | Both | real participant workflow, correct range and limitations |
| T07 | Both | stale, contradictory, third observation, insufficient expiry paths |
| T08 | Both | restart/replay no duplicate task, reward, final answer; expiry without browser |
| T09 | P1 | verified Agentverse address, actual direct ASI link, real external query |
| T10 | Both | 5 timed ASI fresh-data runs including cold start; all <20s internal target |
| T11 | P1 | official telemetry real ping, correct hash format/channel, no raw identity |
| T12 | P2 | standalone SideQuest operator task, claim, submit, points |
| T13 | Both | standalone ProofLens real Luxor execution, validated output, cleanup, unverified provenance |
| T14 | Both | provider failure/timeouts, rate limits, no silent mocks, sandbox injection rejected |
| T15 | P2 | Playwright public routes, mobile, HTTP 200 no login wall, private operations protected |
| T16 | Both | npm ci, lint, typecheck, tests, production build, Markdown guard, secret scan |
| T17 | Both | deployed HTTPS workflow with consenting contributors; actual fresh data |
| T18 | P2 | public GitHub contains real integrations/model ID; no secrets |
| T19 | Both | 2 reviews given, 2 received, feedback-linked deployed update and proof |
| T20 | Both | actual submission links/address/prompt/proof and confirmation before deadline |

G0 D1 11: approved contracts, provider checks/blockers, repo protections. G1 D1 21: backend T01–08, T09–14 backend portions exercised; record gaps. G2 D2 15: three integrated routes, freeze. G3 D2 21 target: all mandatory tests passed and both owners approve; T20 after approval. Record command, exit code, timestamp, commit, environment, redacted proof, reviewer. NOT RUN/FAIL/BLOCKED are not PASS. Full sponsor readiness requires F1–F4,N1–N4,L1–L3,S1; submission requires S2. No claim based solely on code inspection.

## 13. Demo and submission
90–120 second video or live sequence: (1) show real contributors submitting current café counts in SideQuest; (2) open ASI direct link, send one-line prompt, show completed answer and measured time; (3) show RealityCheck live Nebius model/time and Token Factory usage; (4) run ProofLens actual Luxor analysis, show result and limitations; (5) show new observation request workflow separately; (6) show public repo and feedback-driven update. Prepare actual Agentverse address/profile, ASI link, prompt, public GitHub URL, live web URL, Luxor proof, telemetry evidence, review records and submission confirmation. Keep private data redacted. Setup commands and deployment notes in GitHub issue/PR comments or this approved specification only; no extra Markdown. Both owners approve public release and submission.
