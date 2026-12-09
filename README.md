# Triangle Homes — AI lead-qualification chatbot

A portfolio demo built for a **Chatbot & AI Agent Developer** role: a real estate agency website (fictional *Triangle Homes*, Raleigh NC) with a hybrid chatbot that qualifies leads, answers questions **only** from the agency's own data, hands off to a human, pushes leads to a Google Sheet / Follow Up Boss, and feeds an admin dashboard used to test and refine the bot.

> React + Vite + TypeScript + Tailwind · one Vercel serverless function · Groq (`openai/gpt-oss-120b`) · Google Apps Script · Follow Up Boss

| | |
|---|---|
| ![Landing page](docs/screenshots/landing.png) | ![Chat widget](docs/screenshots/chat.png) |
| *Landing page — screenshot placeholder* | *Chat widget (Luxury vs Friendly voice) — placeholder* |
| ![Admin funnel](docs/screenshots/admin-funnel.png) | ![Lead transcript](docs/screenshots/admin-transcript.png) |
| *Admin funnel & weakest question — placeholder* | *Lead + full transcript — placeholder* |

---

## What this project demonstrates

| Job responsibility | How the demo shows it | Where to look |
|---|---|---|
| **Brand voice** | Every scripted message is written twice (Luxury / Friendly). A dropdown in the widget switches voice and **re-renders the whole conversation live**; the LLM system prompt switches tone too. | [`src/chat/templates.ts`](src/chat/templates.ts), [`api/_lib/knowledge.ts`](api/_lib/knowledge.ts) |
| **Lead qualification** | Button-driven flows for buyers (area → budget → beds → timeline → pre-approval), sellers (address → type → timeline → valuation) and browsers. Typed answers like `400k`, `$400,000`, `around 400`, `asap` are parsed. Leads are scored HOT / WARM / COLD. | [`src/chat/engine.ts`](src/chat/engine.ts), [`parsers.ts`](src/chat/parsers.ts), [`scoring.ts`](src/chat/scoring.ts) |
| **Answering from agency data** | Free-text questions at any step go to the LLM, grounded in `listings.json` + `faq.json` only, returning JSON (`answer`, `listingIds`, `confident`, `wantsHuman`). Listing ids are validated, invented dollar figures are blocked, and the visitor is returned to the step they were on. | [`api/chat.ts`](api/chat.ts), [`src/data/`](src/data) |
| **Human handoff** | Always-visible **Talk to an agent** button + intent detection ("real person", "call me", "human"…). Name and phone are captured first; the confirmation depends on office hours (Mon–Sat 9–6 ET). | [`src/chat/handoff.ts`](src/chat/handoff.ts) |
| **CRM / lead tracking** | Finished leads get a one-line AI summary and are POSTed to a Google Apps Script web app (upserts a row in a Sheet) and, optionally, the Follow Up Boss Events API. Everything is also saved to `localStorage`. | [`api/_lib/crm.ts`](api/_lib/crm.ts), [`docs/apps-script.gs`](docs/apps-script.gs) |
| **Testing & refining from conversation data** | `/admin`: lead table with score filters and transcripts, a monotonic funnel with drop-off %, **question-by-question drop-off that names the weakest question and suggests the next test**, and the list of questions the bot couldn't answer (the FAQ backlog). Plus 39 automated tests. | [`src/pages/AdminPage.tsx`](src/pages/AdminPage.tsx), [`src/lib/analytics.ts`](src/lib/analytics.ts), [`tests/`](tests), [`src/chat/__tests__/`](src/chat/__tests__) |

### 60-second demo script

1. Open the site — after 5 s the chat opens with a greeting (on phones, a small greeting bubble appears instead).
2. **Buying → Cary →** type **`around 400`** → **3+ → 0–3 months → Yes**. Matching listing cards appear in the chat.
3. Before giving your name, type **`What are your buyer agent fees?`** — it answers from the FAQ and returns you to the name question. (Note it does *not* trigger a handoff even though it contains "agent".)
4. Flip **Brand voice** to *Luxury* — every scripted message re-renders in the other voice.
5. Finish with a name and a phone number (try an invalid one first), skip email → a **HOT** lead.
6. Type **`can a real person call me?`** → handoff confirmation (office-hours aware).
7. Ask **`Do you have 3-bed homes under $400k in Cary?`** and **`Do you allow pets in the condos?`** (the second isn't in the data — the bot says so and offers an agent).
8. Open **/admin**: your lead sits among 15 seeded leads; the pets question appears under "Questions the bot couldn't answer".

---

## Architecture

```mermaid
flowchart LR
  subgraph Browser
    W[Chat widget<br/>ChatEngine state machine] -->|save every chat & lead| LS[(localStorage)]
    LS --> A[/admin dashboard/]
  end
  W -- "free-text question<br/>{action: answer}" --> F[/api/chat<br/>Vercel function/]
  W -- "finished lead<br/>{action: lead}" --> F
  F -- grounded prompt<br/>JSON mode --> G[Groq · Llama 3.3 70B]
  F -- one-line summary --> G
  F -- POST lead --> S[Google Apps Script] --> GS[(Google Sheet)]
  F -. optional .-> FUB[Follow Up Boss<br/>Events API]
```

**Hybrid by design.** The parts that decide lead quality (questions, buttons, validation, scoring) are deterministic and testable; the LLM is used only where it adds value — understanding free-text questions and writing summaries. If the LLM is unavailable, an offline answerer serves the same JSON data, so the bot never breaks.

### Conversation flow

```
Greeting ─► Buying ─► area ─► budget ─► beds ─► timeline ─► pre-approved ─► listing cards ─► name ─► phone ─► email (skippable) ─► scored lead
        ├─► Selling ─► address ─► type ─► timeline ─► valuation ─► homes we market nearby ─► name ─► phone ─► email ─► scored lead
        └─► Browsing ─► area ─► listing cards ─► "send me new listings?" ─► name ─► phone ─► email ─► lead

At any step:  free-text question ─► LLM answer (+ listing cards) ─► back to the same step
              "Talk to an agent" / "call me" ─► name + phone (if missing) ─► office-hours confirmation ─► offer to resume
              "Book a viewing" (chat card or website) ─► name + phone ─► confirmation ─► offer to resume
              SSN / card number typed ─► redacted before storage or the LLM, warning shown, question re-asked
```

### Lead scoring

| Score | Rule |
|---|---|
| 🔥 **HOT** | Buyer: timeline 0–3 months **and** pre-approved or paying cash · Seller: listing within 3 months |
| 🌤 **WARM** | Timeline 3–6 months, or 0–3 months but not pre-approved |
| ❄️ **COLD** | 6+ months, or just browsing |

*Judgment call not in the brief:* a visitor who asks for an agent or books a viewing before giving a timeline is scored WARM, not COLD.

### Guardrails ("never invent")

- System prompt restricts answers to the listings + FAQ, with JSON output and `temperature 0.2`.
- Server drops any `listingIds` that don't exist, so the bot can't show an invented home.
- **Price grounding check:** any `$` figure in an answer that isn't a real listing price, in the FAQ, or said by the visitor causes the answer to be withheld and replaced with an honest "I'd rather not guess — want an agent?".
- Questions the bot can't answer are logged for the admin FAQ backlog.
- The bot never asks for sensitive data; SSNs and card numbers (Luhn-checked) are redacted client-side **and** server-side.
- Visitor text is length-limited; the prompt tells the model to ignore attempts to change its rules.

---

## Tech stack & structure

```
api/
  chat.ts              # the one Vercel function: answer · lead · GET status
  _lib/llm.ts          # swappable provider (Groq default, any OpenAI-compatible API)
  _lib/knowledge.ts    # loads JSON data, builds the grounded system prompt, price check
  _lib/crm.ts          # Google Sheet webhook + Follow Up Boss Events API
docs/
  apps-script.gs       # Google Apps Script web app (upserts leads into a Sheet)
scripts/
  seed.mjs             # generates src/data/seed.json (15 leads + abandoned chats)
src/
  chat/                # framework-agnostic bot logic
    engine.ts          #   state machine, handoff/viewing detours, persistence
    templates.ts       #   every bot message in both brand voices
    parsers.ts         #   budget / beds / timeline / phone / email / name parsing
    scoring.ts, matching.ts, handoff.ts, sensitive.ts, localAnswer.ts, leads.ts, api.ts
  components/chat/     # widget: launcher, panel, messages, listing cards
  components/site/     # landing page: header, hero + search, listings, about, footer
  components/admin/    # funnel, score badge, transcript drawer
  pages/               # HomePage, AdminPage (code-split)
  lib/                 # localStorage, seeding, funnel analytics, formatting
  data/                # listings.json, faq.json, seed.json
tests/api.test.ts      # serverless function with mocked Groq / Sheet / FUB
```

---

## Running locally

Requires Node 20+.

```bash
npm install
cp .env.example .env      # optional — the app works without any keys
npm run dev               # http://localhost:5173  (also serves /api/chat)
```

`npm run dev` runs the Vercel function inside the Vite dev server (a small plugin in `vite.config.ts`), so you don't need the Vercel CLI. **With no keys** the bot runs in offline mode: free-text questions are answered from the same JSON by a keyword/criteria matcher, and leads are saved to `localStorage` only. `/admin` shows which integrations are connected.

| Script | What it does |
|---|---|
| `npm run dev` | Dev server + API |
| `npm test` | 39 tests: parsers, scoring, handoff detection, guardrails, full conversation flows, and the API with mocked Groq / Sheet / Follow Up Boss |
| `npm run build` | Type-check (app, API, config) and production build |
| `npm run seed` | Regenerate `src/data/seed.json` |

### Environment variables

All are **server-side only** (never prefix them with `VITE_`).

| Variable | Required | Purpose |
|---|---|---|
| `GROQ_API_KEY` | for AI answers | Groq API key. Without it the bot answers offline from the JSON data. |
| `LLM_PROVIDER` | no | `groq` (default) or `openai`. |
| `LLM_MODEL` | no | Override the model (default `openai/gpt-oss-120b`; Groq retired Llama 3.3 70B in Aug 2026). |
| `LLM_BASE_URL`, `OPENAI_API_KEY` | no | Point at any OpenAI-compatible API (OpenAI, OpenRouter, Together, Ollama…). |
| `SHEET_WEBHOOK_URL` | for Sheets | The Apps Script web app URL (ends in `/exec`). |
| `SHEET_WEBHOOK_SECRET` | no | Shared secret; must match the script's `WEBHOOK_SECRET` property. |
| `FUB_API_KEY` | no | If set, leads are also sent to Follow Up Boss with source **"Website Chatbot"**. |
| `FUB_SYSTEM`, `FUB_SYSTEM_KEY` | no | Only if you registered a system with Follow Up Boss. |

### Google Sheets setup

1. Create a new Google Sheet → **Extensions → Apps Script**.
2. Replace the editor contents with [`docs/apps-script.gs`](docs/apps-script.gs) and save.
3. *(Optional but recommended)* **Project Settings → Script properties →** add `WEBHOOK_SECRET` with a random string. Use the same value for `SHEET_WEBHOOK_SECRET`.
4. Select `testDoPost` and click **Run** once; approve the permissions. A `Leads` tab with headers and a test row appears.
5. **Deploy → New deployment →** type **Web app**, *Execute as:* **Me**, *Who has access:* **Anyone** → **Deploy**.
6. Copy the web app URL into `SHEET_WEBHOOK_URL` (locally in `.env`, and in Vercel).

The script upserts by lead id (a visitor who qualifies and later asks for a call updates one row), colours the score cell, and prefixes cells starting with `= + - @` so a visitor can't inject a spreadsheet formula through the chat. After editing the script, deploy a **new version** (Deploy → Manage deployments → Edit → New version) — the URL stays the same.

Columns: Timestamp, Name, Phone, Email, Intent, Area, Budget, Beds, Timeline, Pre-approved, Score, Source, Handoff requested, AI summary, Transcript, then Property address, Property type, Had valuation, Viewing request, Brand voice, Lead ID.

### Follow Up Boss (optional)

Set `FUB_API_KEY` (Admin → API in Follow Up Boss). Each lead is sent to `POST https://api.followupboss.com/v1/events` with Basic auth (API key as username, empty password), source `Website Chatbot`, an event type of *Seller Inquiry*, *Property Inquiry* (viewing requests) or *General Inquiry*, the AI summary as the message, qualification details + transcript as the description, and tags such as `HOT` and `Call requested`. Follow Up Boss de-duplicates people by phone/email.

---

## Deploying to Vercel

**Dashboard:** push the repo to GitHub → **Add New → Project** in Vercel → import it. The Vite preset is detected (build `npm run build`, output `dist`). Add the environment variables under **Settings → Environment Variables**, then deploy.

**CLI:**

```bash
npm i -g vercel
vercel                    # link + preview deploy
vercel env add GROQ_API_KEY
vercel env add SHEET_WEBHOOK_URL
vercel --prod
```

[`vercel.json`](vercel.json) rewrites every non-API path to `index.html` (so `/admin` works on refresh) and ships `src/data/*.json` with the function via `includeFiles`. The function uses the Web-standard `export function POST(request: Request)` handler signature.

---

## Admin dashboard & seed data

`/admin` reads from `localStorage`, so it works on a static deploy with no backend. On first visit it loads [`src/data/seed.json`](src/data/seed.json): **15 leads** (5 HOT, 6 WARM, 4 COLD — buyers, sellers, browsers, one handoff-first visitor) with full transcripts, **13 abandoned chats** so the funnel shows real drop-off, and a backlog of unanswered questions. Timestamps are stored as "minutes ago" and resolved at load time, so the demo never looks stale. Your own test chats appear alongside the seed; **Reset demo data** restores the seed.

- **Funnel** — chats started → intent chosen → budget answered → contact captured, with drop-off % per step and a segment switch (all / buyers / sellers / browsing). A step only counts visitors who passed every earlier step, so the numbers always narrow.
- **Drop-off by question** — every question in the buyer or seller flow, with the weakest one called out and a suggested next experiment (in the seed data: *"What's your budget?"* loses about 1 in 5 buyers).
- **Leads** — score badges (icon + label, not colour alone), filters by score and intent, search, CSV export, and a drawer with the AI summary, every field and the full transcript.
- **Unanswered questions** — grouped and counted, most-asked first, ready to add to `faq.json`.

---

## Design notes & judgment calls

- **Auto-open:** desktop opens the panel after 5 s (once per session, without stealing keyboard focus). On phones the panel is full-screen, so a greeting bubble appears next to the launcher instead of covering the page.
- **Honest call-back promises:** outside office hours the bot says "first thing tomorrow" — or "first thing Monday" on Saturday evening and Sunday, since the office is closed Sundays.
- **"Agent" is not a handoff keyword on its own.** "What are your buyer agent fees?" is an FAQ question; handoff needs phrasing like "talk to an agent", "real person" or "call me". There's a regression test for it.
- **Matching is honest:** if nothing fits exactly, the bot relaxes price → area → beds and says "these come closest" rather than presenting a near-miss as a match.
- **Accessibility:** keyboard-navigable throughout, visible gold focus ring, `role="log"` live region for new messages, labelled controls, Esc closes the chat and the lead drawer, `prefers-reduced-motion` respected, and colour choices checked for contrast (gold text uses a darker `#8C6D12` on white; navy on gold is 6:1).

## Before taking this to production

- Protect `/admin` with auth and store chats in a database instead of `localStorage`.
- Add rate limiting and bot protection (e.g. Vercel firewall rules or Turnstile) on `/api/chat`, since the lead action writes to your Sheet/CRM.
- Apps Script web apps have daily quotas; for high volume, write to a database or the Sheets API directly.
- Add a consent line / privacy link next to the contact questions, and keep a retention policy for transcripts.

---

*Triangle Homes is fictional; listings, people and phone numbers (555-01xx) in the demo are made up. Photos from [Unsplash](https://unsplash.com).*
