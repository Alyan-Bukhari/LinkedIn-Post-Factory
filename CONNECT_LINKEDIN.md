# Connect LinkedIn — Post Factory / Cursor MCP

> **API key tip:** Never put the Ayrshare API key in `ANTHROPIC_API_KEY` (or `OPENAI_API_KEY`); Anthropic/OpenAI need their own keys.

Three separate paths. Pick **one** for today unless you need both chat and Factory UI.

| Path | Surface | Auth model |
|------|---------|------------|
| **A) Taplio MCP** | Cursor Agent chat | OAuth in Cursor + LinkedIn in Taplio dashboard |
| **B) Ayrshare** | Factory UI (Third-party / Hybrid) + optional Cursor MCP | API key in `.env` (+ LinkedIn in Ayrshare) |
| **C) Direct LinkedIn API** | Local `LinkedInPublisher` | LinkedIn Developer app + token + author URN |

Factory UI never reads Taplio MCP. Cursor chat never reads the UI Generator dropdown. See [CURSOR_MCP_CONNECT.md](./CURSOR_MCP_CONNECT.md).

**Do not post live until credentials are confirmed.** Prefer dry-run flags first.

---

## Publishing target (this workspace)

**Target: Beta Works LinkedIn company page (organization), not a personal profile.**

| Path | What must match |
|------|-----------------|
| **Ayrshare (B)** | In [app.ayrshare.com](https://app.ayrshare.com) → Social Accounts → LinkedIn, link the **LinkedIn Page** (company / organization), not only a personal Profile. Posts from Third-party go to that linked page. |
| **Local publisher (C / Hybrid publish)** | `LINKEDIN_AUTHOR_URN=urn:li:organization:…` (never `urn:li:person:…` for company-page posts). Token needs `w_organization_social`. |
| **Taplio (A)** | In Taplio dashboard, connect the **Beta Works** company page (same org target). |

User report (2026-08-11): LinkedIn is linked with the **Beta Works** company page. Factory `.env` still needs keys pasted (see Status check below) before UI/CLI live publish.

---

## A) Taplio MCP (Cursor chat) — fastest for Agent chat

**Goal:** Generate / schedule / post LinkedIn from Cursor chat via `user-taplio`.

1. Open **Cursor Settings → MCP** and confirm `taplio` (`https://mcp.taplio.com`) is listed.
2. Authenticate:
   - Click **Connect / Authenticate** on the Taplio server, **or**
   - Ask the agent to run Taplio `mcp_auth` with `{}`.
3. Complete the Taplio OAuth / login prompt in the browser (sign up or trial at [taplio.com](https://taplio.com/) if needed).
4. In the **Taplio dashboard**, connect **LinkedIn** (personal profile and/or company page).
5. Back in Cursor: refresh MCP if needed. Confirm Taplio tools appear (not only `mcp_auth`).
6. Smoke-test in Agent chat: list Taplio tools → draft a LinkedIn post. Publish only when you intend to.

**Status note:** If discovery shows `user-taplio` as `error` / `loading`, finish OAuth and refresh. Tools stay unavailable until auth succeeds.

---

## B) Ayrshare (Factory UI third-party)

**Goal:** Use Generator **Third-party** / **Hybrid** in the Factory UI, or Ayrshare MCP tools in chat.

### B1 — Dashboard + LinkedIn

1. Sign up at [ayrshare.com](https://www.ayrshare.com/).
2. Open [app.ayrshare.com](https://app.ayrshare.com) → **API Key** → copy the primary key.
3. Under **Social Accounts**, connect **LinkedIn** as a **Page** (Beta Works company / organization) — not only a personal Profile. Required for live company-page publish.
4. (Optional, Business) Create a sub-profile and copy its **Profile Key**.

#### LinkedIn linking URL (this session)

**No JWT linking URL obtained.** `user-ayrshare` reports `ready` and tool schemas load, but every tool **execution** (`list_profiles`, `get_platform_history`, `generate_jwt_social_linking_url`, …) fails with: `Timed out waiting for connection to "user-ayrshare::mcpScope:profile:…"`.

`generate_jwt_social_linking_url` also needs a **Profile Key** (argument or `Profile-Key` header). `~/.cursor/mcp.json` currently has the Ayrshare URL **without** `Authorization` / `Profile-Key` headers.

**Exact clicks to connect LinkedIn Page (Beta Works):**

1. Open [app.ayrshare.com](https://app.ayrshare.com) and sign in.
2. Sidebar → **Social Accounts** (or **Link Social Accounts**).
3. Click **LinkedIn**.
4. Complete LinkedIn OAuth and choose the **Beta Works company Page** (organization), not a personal profile-only link.
5. Confirm LinkedIn **Page** shows as connected on Social Accounts.
6. Settings → **API Key** → copy primary key → paste into Factory `.env` as `AYRSHARE_API_KEY=…` (and optionally `Authorization: Bearer …` under `ayrshare` in `~/.cursor/mcp.json` — never commit). Optional Business: also set `AYRSHARE_PROFILE_KEY` / `Profile-Key`.

### B2 — Factory `.env`

```bash
cd "/Users/alizain/.cursor/ai agent/linkedin-post-factory"
cp .env.example .env
```

Set at least:

```bash
AYRSHARE_API_KEY=your_primary_api_key
AYRSHARE_DRY_RUN=1          # keep 1 until a dry-run post succeeds; then 0 for live
GENERATOR_ENGINE=hybrid     # recommended without Max Pack; or third_party for Ayrshare publish default
PUBLISH_VIA=auto
```

Optional: `AYRSHARE_PROFILE_KEY=...` (Business sub-profile that owns the Beta Works LinkedIn Page link).

**Max Pack:** Required only for Ayrshare **AI generate** (`/api/generate/post`). Basic LinkedIn **posting** via Ayrshare often works without Max Pack. Post Factory auto-falls back to local specialist copy when Max Pack is missing — you do not need to buy Max Pack to unblock.

**Dry-run guidance:** Keep `AYRSHARE_DRY_RUN=1` (and run with that flag) until generate + “Post to LinkedIn” returns a mock success. Only then set `AYRSHARE_DRY_RUN=0` and restart `npm run dev` for a real company-page post.

### B3 — UI (company page via Ayrshare)

1. `npm run dev` (with `AYRSHARE_DRY_RUN=1` first)
2. Generator → **Hybrid** (recommended without Max Pack) **or** **Third-party** (Ayrshare publish default; copy auto-falls back to local if Max Pack is missing)
3. For Ayrshare → Beta Works Page without Max Pack: **Third-party** + **Post to LinkedIn** (local copy fallback + Ayrshare publish), or use the UI CTA **Continue with Local generate + Ayrshare publish**
4. Generate; confirm dry-run mock first. Live only after key is set and dry-run is off.

Full detail: [THIRD_PARTY_SETUP.md](./THIRD_PARTY_SETUP.md).

### B4 — Ayrshare MCP in Cursor (optional)

`user-ayrshare` → `https://api.ayrshare.com/mcp`. Tool list works when the server is **ready**; tool **execution** needs a Bearer key in `~/.cursor/mcp.json` (never commit secrets):

```json
"ayrshare": {
  "url": "https://api.ayrshare.com/mcp",
  "headers": {
    "Authorization": "Bearer YOUR_AYRSHARE_API_KEY"
  }
}
```

Same API key as `.env` is fine. Restart / refresh MCP after editing headers.

---

## C) Direct LinkedIn API (local LinkedInPublisher)

**Goal:** Publish via `src/agents/publish/linkedinPublisher.ts` (Images + Posts APIs) without Taplio/Ayrshare.

1. Create an app at [LinkedIn Developers](https://www.linkedin.com/developers/apps).
2. Request products that expose sharing / community APIs (e.g. Share on LinkedIn, Community Management).
3. OAuth scopes:
   - Personal: `w_member_social` → `LINKEDIN_AUTHOR_URN=urn:li:person:{id}`
   - **Beta Works company page (this workspace):** `w_organization_social` → `LINKEDIN_AUTHOR_URN=urn:li:organization:{id}`
4. Put in `.env`:

```bash
LINKEDIN_ACCESS_TOKEN=...
LINKEDIN_AUTHOR_URN=urn:li:organization:...   # REQUIRED for Beta Works page (not urn:li:person:...)
LINKEDIN_DRY_RUN=1                            # set 0 only for live
```

5. Live publish only with `publish: true` / CLI `--publish` and dry-run off. If `LINKEDIN_AUTHOR_URN` is a person URN, posts go to the personal profile — wrong target for Beta Works.

Full detail: [PUBLISH.md](./PUBLISH.md).

---

## Shortest path today (Beta Works company page)

| If you want… | Do this now |
|--------------|-------------|
| **Post from Cursor chat ASAP** | Finish **A**: approve Taplio OAuth → connect **Beta Works Page** in Taplio → refresh MCP |
| **Factory UI → company page** | Path **B**: confirm Ayrshare LinkedIn **Page** = Beta Works → paste `AYRSHARE_API_KEY` into `.env` → keep `AYRSHARE_DRY_RUN=1` → UI Generator **Third-party** or **Hybrid** + Post to LinkedIn → then set dry-run `0` |
| **Local / Hybrid publish** | Path **C**: `LINKEDIN_ACCESS_TOKEN` + `LINKEDIN_AUTHOR_URN=urn:li:organization:…` + `LINKEDIN_DRY_RUN=1` first |

**Recommended today:** Path **B** with Generator **Hybrid** (or **Third-party** for Ayrshare publish) once the Ayrshare API key is in `.env`. Max Pack is optional — without it, copy falls back to local specialists automatically.

## Status check (2026-08-11 — auth re-check)

| Check | Result |
|-------|--------|
| Target | **Beta Works** company page (organization) — linked in Ayrshare as LinkedIn **corporate** |
| `.env` `AYRSHARE_API_KEY` | **SET** (Primary key; Bearer auth verified **HTTP 200** on `/api/user`) |
| `.env` `AYRSHARE_PROFILE_KEY` | **EMPTY** (OK on non-Business / primary profile) |
| `.env` `AYRSHARE_DRY_RUN` | **`0`** |
| `.env` `GENERATOR_ENGINE` | Prefer **`hybrid`** (or **`third_party`** for Ayrshare publish default) |
| Ayrshare Max Pack | Needed **only** for Ayrshare AI generate — **not** required for LinkedIn posting; Factory auto-falls back to local copy |
| Auth header | Factory sends **`Authorization: Bearer`** (correct). **`x-api-key` is wrong** for Ayrshare and returns 403/102. |
| `user-ayrshare` MCP | Still needs `"Authorization": "Bearer …"` in `~/.cursor/mcp.json` or tool calls fail/timeout |
| Live Factory publish | Possible when server restarted with this `.env` and UI uses **Third-party** / Local+Ayrshare publish + Post to LinkedIn |

If `/api/user` later returns 403/102 after a key rotate, paste a fresh **Primary** API Key from the dashboard (do not invent).

---

## Why my post didn't publish (troubleshooting)

If the UI shows a LinkedIn URL but the **Beta Works company page** has nothing new, it was almost certainly a **dry-run / mock** success — not a live post.

### Quick diagnosis

```bash
cd "/Users/alizain/.cursor/ai agent/linkedin-post-factory"
curl -s http://127.0.0.1:8787/api/health | python3 -m json.tool
```

Inspect `publishReadiness`:

| Field | Need for live company-page post (Ayrshare) |
|-------|--------------------------------------------|
| `env.AYRSHARE_API_KEY` | **SET** |
| `env.AYRSHARE_DRY_RUN` | `0` (not `1`) |
| `env.DRY_RUN` | `0` |
| `canLiveAyrshare` | `true` |
| `blockers` | should be empty for the path you use |

### Common causes (this workspace)

1. **`AYRSHARE_API_KEY` empty** — Ayrshare client returns `ok: true` with a *fake* `linkedin_post_url`. Nothing hits LinkedIn.
2. **`AYRSHARE_DRY_RUN=1` or `DRY_RUN=1`** — same mock path, even when the key is set.
3. **Generator still `local` without Ayrshare key** — with `publishVia: auto` and no `AYRSHARE_API_KEY`, publish uses **local `LinkedInPublisher`**. Local needs `LINKEDIN_ACCESS_TOKEN` + `LINKEDIN_AUTHOR_URN=urn:li:organization:…`. Empty token → mock success. With Ayrshare key set, Hybrid/Third-party/auto prefer Ayrshare.
4. **`LINKEDIN_DRY_RUN=1`** — local publisher mocks even with a token.
5. **Wrong LinkedIn target in Ayrshare** — Social Accounts linked a *personal* Profile only. Re-link the **Beta Works Page** (organization).
6. **Wrong UI mode** — Mode must be **Post to LinkedIn** and the confirm checkbox must be checked so the API receives `publish: true`. Text-only / Images-only never publish.
7. **Hybrid + Ayrshare** — Hybrid defaults publish via Ayrshare when the API key is set (Max Pack not required for posting). Explicit `publishVia: local` still uses LinkedInPublisher.
8. **Images / media** — Ayrshare `mediaUrls` must be public HTTPS URLs. Factory prefers **Canva `export-design` HTTPS URLs** from image/`canvaDesign` metadata when present (skips local gallery upload). Otherwise it uploads local PNGs via `POST /api/media/upload`. On Free/Basic, that upload often returns **HTTP 403 Premium/Business** — the publisher then **automatically falls back** to any Canva export HTTPS URL on the image/`canvaDesign` metadata. If neither path yields media, publish is blocked (no text-only). Prefer mode **Text + images** or **Post to LinkedIn**.
9. **`[Sent with Free Plan]` watermark** — Ayrshare Free/Basic plans prepend this to the LinkedIn post body. **Paid plans remove branding.** Factory does not fail publish for this; results show a warning. Upgrade at [app.ayrshare.com](https://app.ayrshare.com) / pricing. Media gallery upload (`/api/media/upload`) is a separate Premium/Business gate from the post watermark — use Canva export URLs on Free/Basic (see #8).
10. **Weak mock copy live-posted** — Without `OPENAI_API_KEY` or `ANTHROPIC_API_KEY`, local specialists use dry-run mocks. Live Ayrshare publish is blocked unless Max Pack AI generate succeeded or `ALLOW_MOCK_PUBLISH=1`.

### “invalid x-api-key” / “API Key not valid” (Ayrshare)

Ayrshare does **not** use an `x-api-key` header. Official auth (2025/2026) is:

```http
Authorization: Bearer <Primary API Key>
Content-Type: application/json
```

Optional (Business sub-profile only):

```http
Profile-Key: <sub-profile key>
```

| Symptom | Likely cause | Fix |
|---------|--------------|-----|
| `API Key not valid` / code **102** / “invalid x-api-key” | Request sent `x-api-key` (or omitted Bearer) | Use `Authorization: Bearer …` only. Factory `ayrshareClient.ts` already does this. |
| Same error after Bearer is correct | Wrong / revoked / truncated key, or a **Profile Key** pasted into `AYRSHARE_API_KEY` | In [app.ayrshare.com](https://app.ayrshare.com) switch to **Primary Profile** → **API Key** → copy Primary key → paste into `.env` (no quotes, no spaces). Regenerate if unsure. Do not invent a key. |
| MCP tools fail / timeout | `~/.cursor/mcp.json` has Ayrshare URL but **no** `Authorization` header | Add `"Authorization": "Bearer YOUR_AYRSHARE_API_KEY"` under `ayrshare.headers`, then refresh MCP. |
| `.env` looks set but API still 403 | Wrapped quotes (`"KEY"`), trailing spaces, CRLF, or truncated paste | `AYRSHARE_API_KEY=KEY` on one line, no quotes. Restart `npm run dev` after edits. |

**Smoke-test (redact the key in any logs):**

```bash
cd "/Users/alizain/.cursor/ai agent/linkedin-post-factory"
# Loads key from .env without printing it
node -e '
import "dotenv/config";
const key = process.env.AYRSHARE_API_KEY?.trim();
if (!key) { console.log("AYRSHARE_API_KEY empty"); process.exit(1); }
const res = await fetch("https://api.ayrshare.com/api/user", {
  headers: { Authorization: "Bearer " + key, Accept: "application/json" },
});
const body = await res.text();
console.log("status", res.status, "len", key.length, "body", body.slice(0, 200).replaceAll(key, "[REDACTED]"));
'
```

Expect **HTTP 200** and JSON with `activeSocialAccounts` (should include `linkedin` for Beta Works). If you get 403/102, regenerate the **Primary** API Key at the dashboard — do not paste a Profile Key into `AYRSHARE_API_KEY`.

**Note:** Anthropic’s API uses a real `x-api-key` header. If `ANTHROPIC_API_KEY` accidentally contains your Ayrshare key (or vice versa), local LLM calls can say “invalid x-api-key” even while Ayrshare Bearer auth is fine. Keep those env vars distinct.

### FIX checklist (live Beta Works Page via Ayrshare)

1. Open [app.ayrshare.com](https://app.ayrshare.com) → **API Key** → copy primary key.
2. **Social Accounts → LinkedIn** → connect **Beta Works company Page** (not personal-only).
3. Edit `.env` (never invent keys):

```bash
AYRSHARE_API_KEY=paste_from_dashboard
# Optional Business sub-profile that owns the Page link:
# AYRSHARE_PROFILE_KEY=paste_if_needed
AYRSHARE_DRY_RUN=0
DRY_RUN=0
GENERATOR_ENGINE=hybrid
PUBLISH_VIA=auto
```

4. Restart Factory:

```bash
cd "/Users/alizain/.cursor/ai agent/linkedin-post-factory"
# stop old listeners if needed, then:
npm run dev
```

5. Confirm readiness: `curl -s http://127.0.0.1:8787/api/health` → `canLiveAyrshare: true`.
6. UI: Generator **Hybrid** or **Third-party** → Mode **Post to LinkedIn** → confirm → run. Banner must say **Posted to LinkedIn**, not **Not posted (dry-run / mock)**. Without Max Pack, copy uses local specialists automatically; publish can still go through Ayrshare on Third-party.

### Controlled CLI dry-run (safe; no live post)

```bash
cd "/Users/alizain/.cursor/ai agent/linkedin-post-factory"
AYRSHARE_DRY_RUN=1 DRY_RUN=1 npm run generate -- \
  --type myth_bust_static \
  --engine third_party \
  --publish-via ayrshare \
  --publish \
  --topic "Dry-run pipeline check"
```

Expect `publishResult.dryRun: true` and a mock `linkedin_post_url`.

### Controlled live test (only after key is SET and dry-run off)

```bash
cd "/Users/alizain/.cursor/ai agent/linkedin-post-factory"
# Requires AYRSHARE_API_KEY set and AYRSHARE_DRY_RUN=0 in .env
npm run generate -- \
  --type soft_cta_authority_static \
  --engine third_party \
  --publish-via ayrshare \
  --publish \
  --topic "Beta Works test — safe to delete"
```

Or raw Ayrshare REST (text-only):

```bash
# Replace KEY; optional Profile-Key header for Business sub-profiles
curl -s https://api.ayrshare.com/api/post \
  -H "Authorization: Bearer KEY" \
  -H "Content-Type: application/json" \
  -d '{"post":"Beta Works test post — safe to delete","platforms":["linkedin"]}'
```

If key is still **EMPTY**, live post is impossible from this Factory — paste the key from the dashboard first. Do not invent credentials.

---

## Related

- [CURSOR_MCP_CONNECT.md](./CURSOR_MCP_CONNECT.md) — MCP vs UI wiring
- [THIRD_PARTY_SETUP.md](./THIRD_PARTY_SETUP.md) — Ayrshare REST + MCP
- [PUBLISH.md](./PUBLISH.md) — Direct LinkedInPublisher
- `.env.example` — all env keys
