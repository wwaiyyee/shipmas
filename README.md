# The Human API — How many people are in line?

Ask an AI agent about a café queue and get a range based on recent human observations. When reports disagree or expire, The Human API explains why it cannot give a reliable count. You can request a fresh check without signing in.

[Check a queue](https://the-human-api-nine.vercel.app/ask) · [Ask @thehumanapi](https://asi1.ai/ai/thehumanapi) · [Contribute a count](https://the-human-api-nine.vercel.app/join) · [Compare reports](https://the-human-api-nine.vercel.app/check)

> **Try it** — “How many people are waiting at 103 Coffee @ Sri Petaling?” Coverage depends on enabled venues. Even a covered café may have no recent reports.

## Table of contents

1. [Problem statement](#1-problem-statement)
2. [Solution and features](#2-solution-and-features)
3. [Architecture](#3-architecture)
4. [Tech stack](#4-tech-stack) and [installation](#getting-started)
5. [System overview](#5-system-overview)
6. [RealityCheck](#6-realitycheck)
7. [SideQuest](#7-sidequest)
8. [ProofLens](#8-prooflens)
9. [AI and sponsor integrations](#9-ai-and-sponsor-integrations)
10. [API example](#10-api-example)
11. [Challenges faced](#11-challenges-faced)
12. [Roadmap](#12-roadmap)

## 1. Problem statement

A café's opening hours are easy to look up. The number of people waiting outside can change while you walk there. A single report may be old or mistaken, and two people may count differently. A useful answer needs to show where the numbers came from, how recently they were observed and whether they agree.

## 2. Solution and features

- **RealityCheck** shows a queue range, contributor count and report ages when the evidence supports an estimate.
- **SideQuest** lets consenting volunteers claim a task, submit a count and earn points.
- **ProofLens** lets anyone compare two or three supplied observations and inspect the calculation.
- **ASI:One** brings the same queue check to chat through a Fetch.ai agent.

## 3. Architecture

```mermaid
flowchart TD
  Chat[ASI:One] --> Agent[Fetch.ai Python agent]
  Agent --> Query[Next.js intelligence service]
  Web[RealityCheck] --> Query
  Query -->|Interpret when needed| Gemini
  Query --> Evidence[Evidence rules]
  Evidence --> DB[(Supabase)]
  Web -->|Request fresh counts| Tasks[Observation tasks]
  Tasks --> SideQuest
  SideQuest -->|Submit count| DB
  SideQuest --> Worker[Workflow worker]
  Schedule[GitHub Actions] --> Worker
  Worker -->|Results and rewards| DB
  ProofLens --> Evidence
  ProofLens -->|Deep analysis| Luxor[Luxor sandbox]
```

The agent and web app share a deployment. The Python agent handles signed messages and calls the intelligence service with a server-side credential. The web application keeps participant authentication and task ownership checks on the server.

## 4. Tech stack

| Layer | Tools |
|---|---|
| Web and API | Next.js, React, TypeScript, Zod |
| Agent | Python, Fetch.ai uAgents, HTTPX, Pydantic |
| Natural language | Gemini 3.1 Flash-Lite |
| Authentication and storage | Supabase Auth, PostgreSQL |
| Analysis | Luxor AI Sandbox, Python |
| Interface development | Shelled AI |
| Deployment and automation | Vercel, GitHub Actions |
| Tests | Vitest, Playwright, Python unittest |

## Getting started

Use Node.js 22 and npm. The Python agent requires its own environment. To explore the product without configuring providers, use the live links above.

```bash
git clone https://github.com/wwaiyyee/shipmas.git
cd shipmas
npm ci
cp .env.example .env
```

1. Create a separate Supabase development project. Apply [the migrations](supabase/migrations) in filename order and enable a test venue in the venues table.
2. Set `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` and the server-only `SUPABASE_SERVICE_ROLE_KEY`. Use development credentials only.
3. For language queries, set `AI_PROVIDER=gemini`, `GEMINI_API_KEY` and a positive `GEMINI_QUERY_DAILY_LIMIT`. Enable `GEMINI_WORKER_ENABLED` only when the development worker is configured.
4. Use separate random values for `FETCH_BACKEND_SECRET` and `INTERNAL_WORKER_SECRET`. Configure Luxor credentials and a daily job limit only for deep analysis. Keep private values out of Git and client code.

```bash
npm run dev
```

Open [localhost:3000](http://localhost:3000). The Next.js development server runs the web application. It does not register a public agent or run GitHub Actions.

### Optional agent and tests

From the repository root, using Python 3.11 and a POSIX shell:

```bash
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -r integrations/fetch-agent/requirements.txt
python -m unittest discover -s tests/providers/fetch-nebius
```

For a live integration, use a separate agent identity and HTTPS endpoint. See the [agent source](integrations/fetch-agent) and [Vercel service bindings](vercel.json). Never reuse the production seed for local testing.

```bash
npm run typecheck
npm run lint
npm test
npm run build
npx playwright install chromium
npm run test:e2e
```

Live provider tests require credentials and quota. Isolated tests use labeled fixtures.

## 5. System overview

**Check now.** The service resolves an approved venue, retrieves eligible observations and returns an assessment immediately. The query never waits for a new volunteer.

**Ask for fresh counts.** A separate request opens a task. Submissions trigger background processing. A scheduled worker can pick up pending events, and repeat processing is guarded against duplicate rewards.

**Inspect the evidence.** ProofLens evaluates records you supply separately from the live task workflow. Its results do not become public café reports.

## 6. RealityCheck

The [evidence policy](src/server/evidence/policy.ts) uses a 15-minute window. With two or more eligible reports, it calculates the spread by subtracting the smallest count from the largest.

| Illustrative counts | Verdict | What the user sees |
|---|---|---|
| 6 and 7 | CONSISTENT | A range of 6–7 people |
| 3 and 12 | CONTRADICTORY | Reports disagree, so the estimate is hidden |
| One fresh count | INSUFFICIENT | More observations are needed |
| All reports older than 15 minutes | No fresh evidence | The previous range is hidden |

A spread of up to two people qualifies as consistent. A count cannot establish a wait time. Reports are self-reported, and agreement cannot verify physical presence or accuracy.

## 7. SideQuest

Volunteers sign in, consent, claim an eligible task and submit a count. Eligible contributions earn three points apiece. Contributors can disagree, and repeated processing must not award duplicate points. Public queue results omit participant identities and individual reliability scores.

## 8. ProofLens

Enter two or three counts with observation times to compare freshness and consistency. Deep analysis runs a fixed Python workload in a Luxor sandbox and returns statistics including the median and spread. The application validates the result and cleans up the sandbox. Manually entered records cannot establish whether distinct people supplied them.

## 9. AI and sponsor integrations

### Fetch.ai

Ask [@thehumanapi](https://asi1.ai/ai/thehumanapi) a queue question. The [agent](integrations/fetch-agent/main.py) handles delivery and acknowledgements. Its [backend adapter](integrations/fetch-agent/backend_client.py) turns validated results into a concise answer.

### Gemini

The [inference client](src/integrations/inference.ts) uses `gemini-3.1-flash-lite` to interpret natural-language requests. Recognised agent questions can resolve directly. Application rules determine numerical verdicts, access and rewards.

### Shelled AI

We adapted the React component and styling generated in Shelled into RealityCheck's interactive QueueStatus card. The card connects to live assessment data, displays report ages and agreement, hides unsupported ranges and lets users request fresh observations.

[Integration commit](https://github.com/wwaiyyee/shipmas/commit/0ebec870aa2901a5211e1b13d3faf3c3bdada49e) · [Component](src/app/ask/QueueStatusCard.tsx) · [Styles](src/app/ask/queue.css) · [Browser tests](tests/e2e/queue-status.spec.ts)

### Luxor AI

[ProofLens](https://the-human-api-nine.vercel.app/check) uses the [Luxor integration](src/integrations/luxor) for isolated computation. Deep analysis runs separately so a chat query does not wait for sandbox startup.

## 10. API example

The RealityCheck form sends a same-origin request to `POST /api/intelligence/query`. An example request body is shown below.

```json
{"question":"How many people are waiting at 103 Coffee @ Sri Petaling?"}
```

An illustrative response excerpt for a café with no eligible reports:

```json
{
  "data": {
    "kind": "RESULT",
    "assessment": {
      "verdict": "INSUFFICIENT",
      "min": null,
      "max": null,
      "contributorCount": 0,
      "physicalPresenceVerified": false
    }
  }
}
```

Zero contributors means the queue size is unknown. It does not mean that nobody is waiting.

## 11. Challenges faced

- **Changing conditions.** Expiring old reports keeps yesterday’s count out of today’s answer.
- **Conflicting reports.** Showing disagreement avoids hiding uncertainty behind an average.
- **Slow human responses.** Separating lookup from task creation keeps conversation responsive.
- **Unclear coverage.** An example drawn from enabled venues helps visitors enter a supported café name and branch.
- **Repeated background work.** Durable events and database constraints protect against duplicate rewards.

## 12. Roadmap

- Expand coverage where regular contributors are available.
- Support more languages and branch-name variations.
- Offer opt-in alerts when fresh reports arrive.
- Improve monitoring of delayed tasks and provider availability.
