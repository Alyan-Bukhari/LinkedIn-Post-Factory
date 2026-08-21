# Post Factory UI

Single-page Vite + React app — **one composition, four steps** to post on LinkedIn for Beta Works.

## Start

```bash
cd linkedin-post-factory
npm install
npm run dev
```

Open **http://127.0.0.1:5173** (API on **8787**; Vite proxies `/api`, `/output`, `/generated`).

## Workflow

| Step | Primary control | API |
|------|-----------------|-----|
| **1 Scout** | Analyze competitors → pick 1 of 3 angles | `POST /api/scout/recommend` |
| **2 Generate** | Generate post | `POST /api/generate` (`generateImages: true`, `publish: false`) |
| **3 Preview** | Caption + image; optional Copy caption | (client-only) |
| **4 Post** | Confirm “Post to Beta Works LinkedIn page” → Post to LinkedIn | `POST /api/generate` (`publish: true`, `publishVia: "ayrshare"`) |

Hidden from the primary surface (still available in code / Details):

- Eight specialist agent cards as main control
- Local / Hybrid / third-party generator selector
- Text / images / publish as three equal modes
- Canva MCP instruction walls, env dumps, loop counts

## Design

- Charcoal + lime accent, Syne + IBM Plex
- Brand-first **Beta Works** hero; stepper is the main UI signal
- Advanced pipeline notes under **Details** on Generate

## Scout recommend body

```http
POST /api/scout/recommend
Content-Type: application/json

{ "refresh": false, "count": 3 }
```

Returns `{ ok, angles: [{ id, topic, whyTrending, patternId, patternName, postType, postTypeLabel, peerSignal? }], refreshed, source }`.
