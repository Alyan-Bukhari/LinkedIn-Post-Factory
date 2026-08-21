# Connector health report — LinkedIn Post Factory

**Checked:** 2026-08-13 (local)  
**Workspace:** `linkedin-post-factory`  
**Secrets:** never printed (env presence only)

Live UI pill source: `GET /api/health/full?live=1` → `pill` / `overall`  
Lightweight: `GET /api/health` (includes `pill` + connector list, no Ayrshare network probe)

---

## Summary

| Connector | Status | One-line fix |
|-----------|--------|--------------|
| Local API | **OK** | — |
| Cursor LLM | **OK** | — |
| Canva MCP | **DEGRADED** (agent) | Wait for Canva AI quota reset, or export from existing designs |
| Ayrshare | **OK** | — |
| LinkedIn token (local) | **FAIL** | Remove WPL cookie; use Ayrshare (today) or CMA OAuth later |
| Taplio MCP | **DEGRADED** | Run `mcp_auth` on `user-taplio` if you want Taplio publish |
| Microsoft Learn MCP | **OK** | — |
| Scouting data | **OK** | — |
| Meta readiness | **DEGRADED** | Not implemented — gather FB Page + IG Business + Graph tokens later |

**One-click publish path (Cursor + Ayrshare → Beta Works Page):** `overall: OK`, pill **“All systems ready”** (`overallAll: FAIL` only because of the WPL LinkedIn cookie / optional Taplio).  
**Craft risk:** Canva `generate-design` hit quota in Agent chat (Express cannot see that).  
**Local LinkedIn CMA path:** not usable (invalid WPL cookie; CMA not approved).

---

## 1. Local API — OK

- Started `npm run dev` (API `:8787`, Vite `:5173`).
- `GET /api/health` → `ok: true`, `engineMode: "engine"`, 8 post types loaded.
- New: `GET /api/health/full?live=1` returns connector statuses + UI `pill`.

**Fix:** —

---

## 2. Cursor LLM — OK

- `CURSOR_API_KEY`: **SET** (length noted only; value not logged).
- `LLM_PROVIDER=cursor`, `DRY_RUN=0`.
- Smoke: `Agent.prompt("Reply with exactly: HEALTH_OK", { model: { id: "composer-2.5" }, … })` → `status=finished`, result `HEALTH_OK`.

**Fix:** —

---

## 3. Canva MCP — DEGRADED

- `GetMcpTools` `user-Canva`: **ready** (full tool catalog including `generate-design`).
- Smoke `list-brand-kits`: succeeded (`items: []` — auth OK, no kits required).
- Smoke `generate-design` (poster): **quota limit** — `User has reached their quota limit`.

**Fix:** Wait for Canva AI generation quota to reset, or reuse/export an existing design via `export-design` / factory Canva brief path.

---

## 4. Ayrshare — OK

- `AYRSHARE_API_KEY`: **SET**; `AYRSHARE_DRY_RUN=0`.
- REST `GET https://api.ayrshare.com/api/user` → **200**.
- LinkedIn connected: **yes**, `type: corporate` (Page), display **Beta Works**, company URL `/company/beta-workss`, org id `120904548`.
- Quota signal: monthly posts used vs quota present (Free/Basic plan).
- MCP `user-ayrshare`: server **ready**; `list_profiles` / `get_platform_history` return **403** Business/Premium — not required for Factory REST publish.
- Prior live publishes documented in `LAST_PUBLISH.md` (media upload Premium gate remains; Canva HTTPS / temp host fallback).

**Fix:** — (optional: upgrade plan to remove Free watermark / unlock media gallery upload)

---

## 5. LinkedIn token (local CMA) — FAIL

- `LINKEDIN_ACCESS_TOKEN`: present but **`WPL_*` browser cookie**, not Developer Portal OAuth.
- LinkedIn `GET /v2/userinfo` → **401** `INVALID_ACCESS_TOKEN`.
- `LINKEDIN_AUTHOR_URN=urn:li:organization:120904548` (correct Beta Works org).
- **CMA status:** not available / not approved on the current app path (Request access grayed / product exclusivity — see `LINKEDIN_TOKEN_SETUP.md`). Company Page posting via LinkedIn’s own APIs needs Community Management API + `w_organization_social`.
- **`canLiveLocalLinkedIn` meaning:** `true` only when a **real OAuth** token + org URN are set and `LINKEDIN_DRY_RUN=0`. It does **not** mean CMA is approved or that a live org post will succeed. As of this check, health logic treats WPL cookies as **not** live-ready (`canLiveLocalLinkedIn: false`).

**Fix:** Clear/replace the WPL value; keep publishing via **Ayrshare Page**. For native local later: empty-app CMA request → Token Generator with `w_organization_social`.

---

## 6. Taplio / Microsoft Learn MCP

| MCP | Status | Notes |
|-----|--------|-------|
| `user-taplio` | **DEGRADED** | `serverStatus: needsAuth` — OAuth required before tools work. `TAPLIO_MCP=0` so not on Factory publish path. |
| `user-microsoft-learn` | **OK** | `microsoft_docs_search` returned CMA overview docs successfully. |

**Fix (Taplio):** Authenticate Taplio MCP in Cursor if you want that publish lane; otherwise leave off.

---

## 7. Scouting data — OK

**Factory `data/`**

| File | Count |
|------|------:|
| `example_posts.json` | 24 posts |
| `patterns.json` | 38 patterns (36 static-suitable) |
| `post_types.json` | 8 types |
| `brief.json` | present |

**Sibling `../scouting/`**

| Artifact | Signal |
|----------|--------|
| `03_post_scouting.csv` | ~489 non-empty data rows (health API); ~741 raw lines if counting blanks) |
| `04_content_patterns.xlsx` | present (~104 KB) |
| Master Excel + peer CSVs | present |

**Fix:** —

---

## 8. Meta readiness — DEGRADED (not implemented)

For a future one-click Facebook / Instagram path (do **not** build yet):

1. Meta developer app + Facebook **Page** with role that can publish.
2. Instagram **Business** or **Creator** account linked to that Page.
3. Long-lived **Page access token** (or system user token) with Graph permissions such as `pages_manage_posts`, `pages_read_engagement`, and IG publish scopes (`instagram_content_publish`, etc.).
4. Pin a Graph API version; store tokens in `.env` the same “presence-only in health” pattern as Ayrshare.
5. Optional shortcut: connect Facebook + Instagram inside **Ayrshare** and extend `publishVia` platforms — same UX shape as LinkedIn Page today.

**Fix:** Revisit after LinkedIn Scout → Generate → Preview → Post is stable.

---

## UI / API additions from this check

- `src/lib/connectorHealth.ts` — connector statuses, scout counts, Meta checklist, Ayrshare probe.
- `GET /api/health` — adds `overall`, `pill`, `connectors` (no live probe).
- `GET /api/health/full?live=1` — live Ayrshare `/api/user` + full report.
- Simplified UI header pill: **“All systems ready”** / **“Fix Ayrshare”** / etc. via `fetchFullHealth`.
- `canLiveLocalLinkedIn` no longer true for WPL cookies.
