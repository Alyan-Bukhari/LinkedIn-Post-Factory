# LinkedIn Post Factory — Beta Works

TypeScript multi-agent factory that turns **scouting patterns** into original, publish-ready **LinkedIn static** post packages for [Beta Works](https://www.beta-works.com/).

Patterns and brand voice come from the scouting pack (`data/brief.json`, `data/patterns.json` sourced from `scouting/BETA_WORKS_SCOUTING_MASTER.xlsx`). Patterns are **structure inspiration only** — never copy peer captions or visuals.

## UI workflow (4 steps)

Open **http://127.0.0.1:5173** after `npm run dev`. One composition — not a dashboard:

1. **Scout** — *Find what’s working*  
   Click **Analyze competitors**. Reads local scouting under `../scouting/` (patterns + posts). Optional **Refresh peers** does a light reachability check on top studios. Pick **one** of three recommended angles (topic + why trending + pattern id).

2. **Generate** — **Generate post**  
   Runs FieldGenerator → pattern specialist → craft → Canva images (visual DNA + logo). Engine/jargon stays under **Details**.

3. **Preview** — Caption + image thumbnail (hook + full post). Optional **Copy caption**.

4. **Post** — Confirm **Post to Beta Works LinkedIn page**, then **Post to LinkedIn** (Ayrshare publish-only). Success shows the LinkedIn URL.

## Quick start

```bash
cd linkedin-post-factory
npm install
cp .env.example .env   # optional — without keys, generation stays DRY_RUN
npm run dev
```

| Surface | URL |
|---------|-----|
| UI | http://127.0.0.1:5173 |
| API | http://127.0.0.1:8787 |

`npm run dev` starts API + Vite together. Preferred craft LLM is **Cursor** (`LLM_PROVIDER=cursor` + `CURSOR_API_KEY`). Omit keys (or set `DRY_RUN=1`) for mock packages.

## API

| Endpoint | Role |
|----------|------|
| `POST /api/scout/recommend` | Returns 3 angles from scouting data (`{ refresh?, count? }`) |
| `POST /api/generate` | Generate (and optional publish) — used by Generate + Post steps |
| `POST /api/generate-fields` | FieldGenerator (also runs inside generate) |
| `GET /api/post-types` | Specialist registry (internal / advanced) |
| `GET /api/health` | Readiness |

## Architecture

See [INTEGRATION.md](./INTEGRATION.md). Short path:

**UI (4 steps) → Orchestrator → Specialist → Critic loop → Images → Ayrshare publish**

| Module | Role |
|--------|------|
| `web/` | Vite + React — Scout → Generate → Preview → Post |
| `server.ts` | Express API |
| `src/api/scoutRecommend.ts` | Angle recommendations from scouting pack |
| `src/agents/orchestrator.ts` | Validate, route, run loops |
| `src/agents/registry.ts` | `postType → specialist` |
| `src/agents/specialists/*` | One engine per static post type |
| `src/agents/critic.ts` | Hook / voice / LinkedIn fit / originality / completeness |

Specialist agents still run under the hood (myth bust, metric case, etc.) — they are not the primary UI control.

## CLI

```bash
npm run generate -- --list-types
DRY_RUN=1 npm run generate -- --type myth_bust_static --topic "You need a big agency bench to ship"
npm run smoke
```

## Data (from scouting)

| Path | Purpose |
|------|---------|
| `../scouting/` | Source Excel/CSV/JSON peer posts + patterns |
| `data/brief.json` | Beta Works voice, lanes, ICP, visual cues |
| `data/patterns.json` | Scouted pattern structures |
| `data/post_types.json` | Engines + mapped pattern IDs |
| `schemas/linkedin_static_post.json` | Publish package contract |

## Scripts

| Script | What |
|--------|------|
| `npm run dev` | API + UI |
| `npm run smoke` | DRY_RUN all specialists |
| `npm run generate` | CLI entry |
| `npm run typecheck` | Engine + web `tsc` |
| `npm run build` | Engine `dist/` + Vite `dist-web/` |

## Publish to LinkedIn

Default UI path: **Ayrshare Page publish-only** (`AYRSHARE_API_KEY`, `AYRSHARE_DRY_RUN=0`). See [PUBLISH.md](./PUBLISH.md) and [THIRD_PARTY_SETUP.md](./THIRD_PARTY_SETUP.md).

## Specs

- [UI.md](./UI.md) — frontend notes (4-step flow)
- [INTEGRATION.md](./INTEGRATION.md) — wiring diagram
- [AGENTS_SPEC.md](./AGENTS_SPEC.md) — agent responsibilities
- [PUBLISH.md](./PUBLISH.md) — LinkedIn / Ayrshare publish
