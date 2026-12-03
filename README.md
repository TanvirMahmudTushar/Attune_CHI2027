<p align="center"><img src="docs/screenshots/atti.webp" alt="Atti, the Attune robot guide" width="600"></p>

<h1 align="center">Attune</h1>
<p align="center"><b>CHI, tuned to you.</b> Plan the conference around your interests <i>and</i> your energy.<br>
Private, offline-capable, no login. An entry to the CHI 2027 Digital Experience Competition.</p>

---

Attune follows the official CHI programme feed live. It works out what each session is about, then
builds a day plan that fits what you care about and what you can sustain: crowds, walking between
floors, back-to-back talks and rest all count. Every suggestion explains itself. Nothing about you
is stored on a server.

## Screenshots

| Now | My plan |
|---|---|
| ![Now: conference clock, next stop and energy left](docs/screenshots/now.webp) | ![My plan: energy ring, day summary and check-in](docs/screenshots/plan.webp) |
| **Your energy** | **Explore** |
| ![Choosing an energy budget for the day](docs/screenshots/energy.webp) | ![Explained suggestions and search](docs/screenshots/explore.webp) |
| **Atti's guided tour** | **Atti says hello** |
| ![Atti's tour spotlighting the energy step](docs/screenshots/tour.webp) | ![Atti greeting a first-time visitor](docs/screenshots/atti-hello.webp) |
| **Plan timeline** | **Ask Attune** |
| ![Timeline with why-this and energy cost per session](docs/screenshots/plan-timeline.webp) | ![Ask Attune consent screen](docs/screenshots/ask.webp) |

<p align="center">
  <img src="docs/screenshots/phone-now.webp" alt="Now on a phone" width="270">
  &nbsp;&nbsp;
  <img src="docs/screenshots/phone-plan.webp" alt="My plan on a phone" width="270">
</p>

## What it does

- **Energy-aware day plans.** The best sessions for your interests within an energy budget, with
  rest and lunch kept free. Solved exactly (dynamic programming), not greedily. Each stop shows why
  it is there and what it costs.
- **Mid-day check-in.** Tell Attune how much energy is left and it re-plans the rest of the day.
- **Explained recommendations and search.** Hybrid search (BM25 + embeddings), topics discovered
  from abstracts, people presenting near your interests, and a daily "something different".
- **Atti, a robot guide.** A guided tour of every screen, spoken and on screen; "what's on next?";
  eyes that follow the pointer. Its antenna is a Pittsburgh bridge, for CHI 2027.
- **Ask Attune (optional).** Answers grounded in the real programme, with every session linked,
  using gpt-oss-120b on Groq. Off unless a key is set, and asks for consent first.
- **Accessible and calm.** WCAG 2.2 AA (checked with axe on every screen), Calm mode, larger text,
  more contrast, reduced motion, a legible font and full keyboard use.
- **Private and offline.** Plans and settings live only in the browser. A service worker keeps the
  app and your plan available without a connection.

## Run it

**With Docker** (both services):

```bash
docker compose up --build          # http://localhost:3000
```

**For development:**

```bash
# API (Python 3.12, uv)
cd backend
uv sync --extra ml
uv run attune fetch                 # download the programme feed
ATTUNE_SIMULATED_NOW=2026-04-14T10:45:00+02:00 uv run attune serve   # http://127.0.0.1:8000/docs

# App (Node 22)
cd frontend
npm install
cp .env.example .env.local          # optional: GROQ_API_KEY for Ask Attune
npm run dev                         # http://localhost:3000
```

`ATTUNE_SIMULATED_NOW` replays CHI 2026 as if it were happening live, for demos.

## Tests

```bash
cd backend  && uv run pytest
cd frontend && npm run lint && npm run typecheck && npm test
cd frontend && npm run e2e          # Playwright + axe, phone and desktop (needs the API running)
```

## Layout

```
backend/    FastAPI service: feed polling, embeddings, topics, search, exact planner, live updates (SSE)
frontend/   Next.js 16 + shadcn/ui app: screens, Atti, Ask Attune route, service worker
docs/       screenshots
```

Atti's voice: `frontend/scripts/atti-voice.py` records the scripted lines with the open Kokoro
model. Until recordings exist, Atti uses the device's own voice.

## Licence

Code: [MIT](LICENSE). Programme data © ACM CHI, [CC BY-NC-SA 4.0](LICENSE-DATA).
If you use Attune in research, see [CITATION.cff](CITATION.cff).
