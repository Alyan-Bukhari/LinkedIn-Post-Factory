# Canva workflow — Cursor → Canva MCP → PNG

**Happy path (no Ayrshare):**

```
Cursor LLM → caption + canvaPrompt(s)
     ↓
Canva MCP (generate-design → create-design-from-candidate → export-design)
     ↓
PNG files in output/images/<jobId>/
     ↓
Publish: Taplio MCP | local LinkedIn | download package
```

Ayrshare is **not** on this path. Legacy only if you explicitly pass `publishVia: "ayrshare"`.

---

## 0. One-time setup

1. **Cursor Settings → MCP** → Canva / `user-Canva` connected (OAuth).
2. `linkedin-post-factory/.env`:
   - `GENERATOR_ENGINE=local`
   - `IMAGE_PROVIDER=canva`
   - `PUBLISH_VIA=auto`
   - `AYRSHARE_AI_GENERATE=0`
   - Craft: `LLM_PROVIDER=cursor` + `CURSOR_API_KEY`
3. Restart: `npm run dev`
4. Health: [http://127.0.0.1:8787/api/health](http://127.0.0.1:8787/api/health) → `imageProvider: "canva"`, `GENERATOR_ENGINE: local`

**Node Canva MCP auth:** Express uses `@modelcontextprotocol/sdk` + `npx mcp-remote https://mcp.canva.com/mcp`. Tokens land in `~/.mcp-auth/mcp-remote-*`. If the first Node call opens a browser, finish OAuth once. Cursor’s `user-Canva` OAuth is the same remote URL and usually shares that cache.

---

## 1. Generate in the UI

1. Open [http://127.0.0.1:5173](http://127.0.0.1:5173).
2. Generator → **Local (Cursor + Canva)** (default).
3. Mode → **Generate with images** (or **Post to LinkedIn**).
4. Fill fields (or **Generate fields with AI**) → generate.
5. Results show:
   - Caption + critic scores
   - PNG thumbnails (`/output/images/<jobId>/…`)
   - **Canva design** block: design URL (when live), brief, **Copy canvaPrompt**

---

## 2. How images are produced

1. Factory (Cursor/local) writes a **canvaPrompt** per slide into `canva-design-brief.json`.
2. With `IMAGE_PROVIDER=canva`, Express calls **CanvaMcpClient**:
   - `generate-design` with that Cursor prompt (`design_type` ≈ `instagram_post` — Canva has no `linkedin_post`)
   - `create-design-from-candidate` (first candidate by default)
   - `get-export-formats` → `export-design` PNG → download into `output/images/<jobId>/0N.png`
3. If Node OAuth fails: layered sharp PNGs stay as placeholders + brief. Then either:
   ```bash
   npm run canva:mcp -- <jobId>
   # or
   npx tsx scripts/run-canva-mcp-job.mts <jobId>
   ```
   or paste **Copy canvaPrompt** into Cursor Agent (user-Canva tools).

Working `generate-design` args shape:

```json
{
  "query": "<Cursor-written canvaPrompt>",
  "design_type": "instagram_post",
  "user_intent": "Create LinkedIn creative for Beta Works…"
}
```

---

## 3. Publish (no Ayrshare)

| Priority | When | Result |
|----------|------|--------|
| 1. Taplio | `TAPLIO_MCP=1` after user-taplio OAuth | Package + Taplio hint (chat MCP schedules) |
| 2. LinkedIn local | `LINKEDIN_ACCESS_TOKEN` + `LINKEDIN_AUTHOR_URN` | `LinkedInPublisher` |
| 3. Download | otherwise | `publishResult.mode: "download"` — caption file + PNGs; UI: “Download images + copy caption” |

---

## API helpers

- `GET /api/canva/brief/:jobId` — brief JSON (includes `canvaPrompt` / `mcpToolArgs`)
- `POST /api/canva/design` — write/return brief
- `GET /api/health` — `imageProvider`, `GENERATOR_ENGINE`, `PUBLISH_VIA`, `AYRSHARE_AI_GENERATE`

---

## Related

- [CANVA_MCP_CONNECT.md](./CANVA_MCP_CONNECT.md) — MCP install / OAuth  
- [CONNECT_LINKEDIN.md](./CONNECT_LINKEDIN.md) — local LinkedIn page linking  
- [STATUS.md](./STATUS.md) — current factory status  
