# Jarvis — multi-agent AI assistant

One request goes in, an **Orchestrator** breaks it into tasks, and four specialist agents (Researcher, Memory, Planner, Writer) work on them — in parallel where they can — while you watch them orbit the core in real time.

**Live app:** https://jarvis-psi-nine-19.vercel.app · **Landing page (Wix):** https://stutishah1507.wixsite.com/jarvis

![Jarvis orbital core](docs/screenshot.png)

## Features

- Orbital "mission control" UI: agents orbit the core, light up while working, and draw a beam to the orchestrator
- Real web search for the Researcher (Wikipedia with no key, Tavily when `TAVILY_API_KEY` is set); every answer lists its sources
- Google sign-in, written from scratch (OAuth 2.0 code flow, CSRF state check, HMAC-signed HttpOnly session cookie)
- Missions saved to Postgres per user when signed in; saved in the browser otherwise
- Motion: floating geometric shapes, sliding transitions, staggered answer reveal (all off for reduced-motion users)
- Orchestrator returns a JSON plan, validated with Zod (retry once, then a safe fallback plan)
- Independent tasks run in parallel; dependent ones wait for their inputs
- Live streaming of every step with Server-Sent Events
- Voice input (Web Speech API) and spoken replies (`speechSynthesis`)
- Demo mode with no API key; real answers from any OpenAI-compatible LLM when a key is set
- Guard rails: max-steps limit, dependency-loop detection, per-IP daily rate limit, input validation

## Tech stack

Next.js (App Router) · TypeScript · Tailwind CSS · Zod · Server-Sent Events · Postgres (`postgres` driver) · Google OAuth · Web Speech API · deployed on Vercel

## Architecture

```
Browser ──POST /api/mission──▶ Orchestrator LLM ──▶ JSON plan (Zod-validated)
   ▲                                   │
   │  SSE: plan, agent_status,         ▼
   │  agent_log, final           run ready tasks in parallel
   └──────────────────────────── Researcher · Memory · Planner · Writer
                                 (same LLM, different system prompt each)
```

Key files: `src/lib/orchestrator.ts` (plan → run → merge), `src/lib/search.ts` (Researcher's web search), `src/app/api/mission/route.ts` (SSE stream + saving), `src/lib/session.ts` + `src/app/api/auth/*` (Google sign-in), `src/lib/db.ts` (Postgres), `src/components/Orbit.tsx` (UI).

Every optional feature switches on by itself when its environment variables exist, so the app always deploys and runs, even with none set.

## Hardest problem I solved

_Write this yourself once you've built it further — e.g. keeping agents from looping forever, or getting reliable JSON plans from the LLM._

## Run it locally

```bash
npm install
cp .env.example .env.local   # optional: add LLM_API_KEY for real answers
npm run dev
```

Open http://localhost:3000.

## Environment variables

| Name | Needed | What it is |
| --- | --- | --- |
| `LLM_API_KEY` | optional | Key for an OpenAI-compatible API. Without it, Jarvis runs in demo mode. |
| `LLM_BASE_URL` | optional | Defaults to Groq: `https://api.groq.com/openai/v1` |
| `LLM_MODEL` | optional | Defaults to `llama-3.3-70b-versatile` |
| `TAVILY_API_KEY` | optional | Better web search for the Researcher. Without it, Jarvis searches Wikipedia. |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | for login | Google Cloud OAuth client (web). Redirect URI: `https://<your-domain>/api/auth/callback/google` |
| `AUTH_SECRET` | optional | Signs session cookies. If unset, a key is derived from the database password. |
| `DATABASE_URL` | for saved missions | Postgres connection string (Supabase, Neon or Vercel Postgres). Tables are created automatically. |
| `DATABASE_SSL` | optional | Set to `false` only for a local Postgres without SSL |

The key is only read on the server and is never sent to the browser.

## Roadmap

- [x] Google login and saved conversations (Postgres)
- [x] Web search tool for the Researcher
- [x] Mission history (browser)
- [ ] Long-term memory with pgvector (Memory agent)
- [ ] Reminders
