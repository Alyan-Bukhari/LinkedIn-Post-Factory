# LinkedIn Post Factory — Status

**Architecture (current):** Cursor craft → Canva MCP images → Taplio / LinkedIn local / download package.  
**Ayrshare is off the default path** (`AYRSHARE_AI_GENERATE=0`; only if `publishVia: "ayrshare"`).

## Canonical post type IDs

1. `myth_bust_static`
2. `metric_case_static`
3. `process_ladder_static`
4. `opinion_hot_take_static`
5. `before_after_static`
6. `field_guide_static`
7. `carousel_static`
8. `soft_cta_authority_static`

## Dev

```bash
npm run dev
```

- **UI:** http://127.0.0.1:5173  
- **API:** http://127.0.0.1:8787  
- **Images:** `/output/images/<jobId>/*.png`

## UI

| Generator | Role |
|-----------|------|
| **Local (Cursor + Canva)** (default) | Cursor/local caption + Canva MCP PNGs |
| **Hybrid** | Same craft/images; publish Taplio → LinkedIn → download |

| Output mode | Flags |
|-------------|-------|
| Text only | — |
| Generate with images | `generateImages: true` |
| Post to LinkedIn | `generateImages` + `publish` → Taplio / local / download |

## Images (Canva)

1. Cursor builds `canvaPrompt` per slide (`src/agents/images/canvaImageAgent.ts`).
2. `CanvaMcpClient` (`src/agents/images/canvaMcpClient.ts`) runs stdio `mcp-remote` → Canva tools.
3. Fallback: `npm run canva:mcp -- <jobId>` or Cursor Agent + `user-Canva`.

See [CANVA_WORKFLOW.md](./CANVA_WORKFLOW.md).

## Publish priority

1. Taplio when `TAPLIO_MCP=1`
2. Local `LinkedInPublisher` when `LINKEDIN_*` set
3. Download package (`publishResult.mode: "download"`)

## Env (defaults)

```
GENERATOR_ENGINE=local
IMAGE_PROVIDER=canva
PUBLISH_VIA=auto
AYRSHARE_AI_GENERATE=0
TAPLIO_MCP=0
LLM_PROVIDER=cursor
```

## CLI

```bash
DRY_RUN=1 npm run generate -- --type myth_bust_static --images
npm run canva:mcp -- <jobId>
npm run typecheck
```

## Related docs

- [CANVA_WORKFLOW.md](./CANVA_WORKFLOW.md)
- [CANVA_MCP_CONNECT.md](./CANVA_MCP_CONNECT.md)
- [CONNECT_LINKEDIN.md](./CONNECT_LINKEDIN.md)
