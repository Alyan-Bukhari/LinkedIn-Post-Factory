# Integration — LinkedIn Post Factory

How the UI, orchestrator, specialists, and critic loop fit together for **Beta Works LinkedIn static posts** (single image, text, document/carousel). Video/reels are out of scope.

## Architecture

```mermaid
flowchart LR
  UI["Web UI<br/>Vite + React<br/>:5173"]
  API["API server<br/>server.ts<br/>:8787"]
  ORCH["Orchestrator<br/>src/agents/orchestrator.ts"]
  REG["Registry<br/>postType → specialist"]
  SPEC["Specialist Agent<br/>src/agents/specialists/*"]
  CRIT["Critic / QA<br/>src/agents/critic.ts"]
  LOOP["Critique loop<br/>min 2 · max 3"]
  PKG["Final package<br/>LinkedInStaticPostPackage"]
  DATA["Scout data<br/>data/brief.json<br/>data/patterns.json<br/>data/post_types.json"]

  UI -->|"POST /api/generate"| API
  API --> ORCH
  DATA --> ORCH
  ORCH --> REG
  REG --> SPEC
  SPEC --> LOOP
  LOOP --> CRIT
  CRIT -->|"revise notes"| SPEC
  CRIT -->|"pass after min loops"| PKG
  PKG --> API
  API --> UI
```

## Runtime path

1. **UI** — pick a specialist (`postType` registry ID), topic, optional inputs.
2. **API** (`server.ts`) — validates `postType`, wires `src/api/generate.ts`.
3. **Orchestrator** — loads brief + patterns, selects specialist from registry.
4. **Specialist** — drafts (or revises) a full static post package.
5. **Critic loop** — scores hook, voice, LinkedIn static fit, originality, minute details; revises until pass or max loops.
6. **Final package** — returned to UI (caption, visual brief, alt text, hashtags, publish minutiae).

## Canonical post type IDs (registry = UI)

| ID | Specialist |
|----|------------|
| `myth_bust_static` | Myth bust |
| `metric_case_static` | Metric case sandwich |
| `process_ladder_static` | Process ladder |
| `opinion_hot_take_static` | Opinion / hot take |
| `before_after_static` | Before / after proof |
| `field_guide_static` | Field guide definition |
| `carousel_static` | Carousel / document slides |
| `soft_cta_authority_static` | Soft CTA authority |

`data/post_types.json` uses the same IDs. `server.ts` still maps legacy aliases (e.g. `metric_case_sandwich` → `metric_case_static`).

## One-command local run

```bash
cd linkedin-post-factory
npm install
npm run dev
```

- UI: http://127.0.0.1:5173  
- API: http://127.0.0.1:8787  

## Smoke (DRY_RUN)

```bash
npm run smoke
```

Runs every registered specialist with `dryRun: true` and writes `output/smoke-results.json`.
