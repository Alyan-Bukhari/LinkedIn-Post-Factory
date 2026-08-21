# Third-party generator setup (Ayrshare)

Post Factory can generate LinkedIn captions via **Ayrshare** instead of (or alongside) local specialist agents.

## Two surfaces (read this first)

| Where | Config | Role |
|-------|--------|------|
| **Factory UI** (Generator: Local / Third-party / Hybrid) | `AYRSHARE_API_KEY` in `.env` | Server-side REST: `/api/generate/post` + optional `/api/post` |
| **Cursor Agent chat** | MCP in `~/.cursor/mcp.json` | **Taplio** (OAuth) and/or **Ayrshare MCP** (`https://api.ayrshare.com/mcp` + Bearer header) to generate/post from chat |

UI third-party mode does **not** use Taplio MCP. Cursor MCP does **not** use the UI Generator dropdown. See [CURSOR_MCP_CONNECT.md](./CURSOR_MCP_CONNECT.md).

| Engine | Copy | Images | Publish |
|--------|------|--------|---------|
| **Local agents** | Specialists in `src/agents/specialists/` | Local image agents | `LinkedInPublisher` (or Ayrshare if `publishVia=ayrshare`) |
| **Third-party** | Cursor/local craft (`AYRSHARE_AI_GENERATE=0`) | Canva MCP brief (`IMAGE_PROVIDER=canva`) or local/OpenAI | Ayrshare `/api/post` → LinkedIn |
| **Hybrid** (recommended) | Same as third-party craft path | Canva / local / OpenAI | Ayrshare `/api/post` (auto when key set) |

### Max Pack vs posting

- **Ayrshare AI generate** (`POST /api/generate/post`) requires **Max Pack** on the Ayrshare account.
- **Ayrshare LinkedIn posting** (`POST /api/post`) often works **without** Max Pack once LinkedIn is connected and you have a valid API key.
- You do **not** need to buy Max Pack to unblock Post Factory: use **Hybrid** (recommended), or **Third-party** (auto local-copy fallback + Ayrshare publish), or **Local** + Ayrshare publish.

When Third-party/Hybrid copy hits a Max Pack / HTTP 401 generate error, the orchestrator **automatically falls back to local specialist agents** for caption packages, then continues images/publish as configured.

## 1. Sign up and connect LinkedIn

1. Create an account at [ayrshare.com](https://www.ayrshare.com/).
2. Open the [Ayrshare dashboard](https://app.ayrshare.com) → **API Key** → copy the primary profile key.
3. Connect a LinkedIn profile or company page under **Social Accounts** (required for live publish).
4. (Optional, Business plan) Create a user/sub-profile and copy its **Profile Key**.
5. Max Pack is **optional** — only if you want Ayrshare-hosted AI generate. Skip it and use Hybrid / local fallback.

## 2. Env vars (Factory UI / CLI)

Copy from `.env.example`:

```bash
AYRSHARE_API_KEY=your_primary_api_key
AYRSHARE_PROFILE_KEY=          # optional sub-profile
AYRSHARE_DRY_RUN=1             # mock until you're ready to go live
GENERATOR_ENGINE=hybrid        # recommended without Max Pack (or local | third_party)
PUBLISH_VIA=auto               # local | ayrshare | auto
```

- With `AYRSHARE_DRY_RUN=1` or no API key, the client returns structured mocks (smoke / UI dry-run works offline).
- Live **publish** needs `AYRSHARE_API_KEY`, `AYRSHARE_DRY_RUN=0`, LinkedIn linked in the dashboard — Max Pack not required.
- Live **Ayrshare AI generate** additionally needs Max Pack; without it, Factory falls back to local specialists.

## 3. Enable in the UI

1. Run `npm run dev`.
2. On the form, under **Generator**, pick:
   - **Hybrid** — **recommended** without Max Pack (Ayrshare copy if available, else local; local images/publisher)
   - **Third-party** — Ayrshare copy when Max Pack is active; otherwise auto local copy + Ayrshare LinkedIn publish
   - **Local agents** — specialists only (use the Max Pack error CTA for Local + Ayrshare publish)
3. Generate as usual (Text / Text + images / Post to LinkedIn).
4. If you still see a Max Pack error, click **Continue with Local generate + Ayrshare publish**.

## 4. CLI

```bash
# Dry-run third-party copy (no keys required)
DRY_RUN=1 npm run generate -- --type myth_bust_static --engine third_party

# Hybrid dry-run with images
DRY_RUN=1 npm run generate -- --type myth_bust_static --engine hybrid --generate-images

# Live generate (needs AYRSHARE_API_KEY)
AYRSHARE_DRY_RUN=0 DRY_RUN=0 npm run generate -- --type myth_bust_static --engine third_party

# Publish via Ayrshare connector
AYRSHARE_DRY_RUN=0 npm run generate -- --type myth_bust_static --engine third_party --publish --publish-via ayrshare
```

## 5. Cursor MCP (chat) — Taplio + Ayrshare

Configured in user-level `~/.cursor/mcp.json` (not the factory `.env`):

- **`taplio`** → `https://mcp.taplio.com` — OAuth in Cursor; connect LinkedIn in Taplio; then generate/post from Agent chat.
- **`ayrshare`** → `https://api.ayrshare.com/mcp` — Action MCP (Streamable HTTP). URL is merged into `mcp.json` **without** a real secret.

**Bearer header (required for Ayrshare MCP tool calls)** — document only; paste the real key locally, never commit:

```json
"ayrshare": {
  "url": "https://api.ayrshare.com/mcp",
  "headers": {
    "Authorization": "Bearer YOUR_AYRSHARE_API_KEY",
    "Profile-Key": "OPTIONAL_PROFILE_KEY"
  }
}
```

Optional: `"Authorization": "Bearer ${env:AYRSHARE_API_KEY}"` if Cursor resolves env in `headers`. Restart MCP after editing.

**Docs MCP** (read-only API docs search — separate from Action MCP):

```json
"Ayrshare Docs": {
  "url": "https://www.ayrshare.com/docs/mcp"
}
```

Claude Code (optional):

```bash
claude mcp add --transport http ayrshare https://api.ayrshare.com/mcp \
  --header "Authorization: Bearer YOUR_API_KEY"
```

Official refs:

- Generate post text: https://www.ayrshare.com/docs/apis/generate/post-text
- Create post (LinkedIn): https://www.ayrshare.com/docs/apis/post/post
- MCP connect: https://www.ayrshare.com/docs/additional/mcp-action-connect
- Cursor wiring / Taplio OAuth: [CURSOR_MCP_CONNECT.md](./CURSOR_MCP_CONNECT.md)

## 6. Media notes

Ayrshare `mediaUrls` must be **public http(s) URLs**. Prefer **Canva `export-design` HTTPS URLs** from image/`canvaDesign` metadata when present (works on Free/Basic). Otherwise the factory uploads local PNGs via `POST /api/media/upload`, then attaches the returned URLs on `/api/post` (multi-image for carousels). If `/api/media/upload` returns **403 Premium/Business**, the publisher falls back to Canva export HTTPS URLs automatically. Free/Basic plans may also prepend `[Sent with Free Plan]` — paid plans remove branding; publish still succeeds.

## 7. Code map

| Path | Role |
|------|------|
| `src/agents/thirdParty/ayrshareClient.ts` | REST client + DRY_RUN mocks + Max Pack detection |
| `src/agents/thirdParty/thirdPartyPostGenerator.ts` | Agent → `linkedin_static_post` package |
| `src/agents/thirdParty/ayrsharePublisher.ts` | LinkedIn publish via Ayrshare |
| `src/agents/orchestrator.ts` | Max Pack → local specialist copy fallback |
| `generatorEngine` / `publishVia` on `/api/generate` | Pipeline switches |

Smoke Max Pack fallback without buying Max Pack:

```bash
AYRSHARE_FORCE_MAX_PACK=1 DRY_RUN=1 npm run generate -- --type myth_bust_static --engine third_party
```

Expect `meta.copyFallbackFrom: "ayrshare_max_pack"` and a local specialist as `agentsInvolved.copy`.
