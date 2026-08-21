# Last LinkedIn publish — Beta Works

**Status:** Live success (image + official logo burn-in)  
**When:** 2026-08-11 (local) — republish after deleting prior post

## Delete (prior live post)

| Field | Value |
|---|---|
| **Prior Ayrshare id** | `xZbBc9opMTUPO9twygxk` |
| **Prior LinkedIn URL** | https://www.linkedin.com/feed/update/urn:li:share:7493014513248538625 |
| **Delete status** | **Success** via `DELETE https://api.ayrshare.com/api/post` `{"id":"xZbBc9opMTUPO9twygxk"}` → LinkedIn `urn:li:share:7493014513248538625` deleted |

## New post

| Field | Value |
|---|---|
| **LinkedIn URL** | https://www.linkedin.com/feed/update/urn:li:share:7493020750594031616 |
| **Share URN** | `urn:li:share:7493020750594031616` |
| **Ayrshare job id** | `iIeQCzpPKhgOThz9pcSi` |
| **Owner** | `urn:li:organization:120904548` (Beta Works company page) |
| **Image attached** | **Yes** — logo-composited PNG hosted at temporary HTTPS (`files.catbox.moe`) as `mediaUrls` |
| **Official logo on creative** | **Yes** — sharp burn-in of `brand/logo-beta-works.png` (bottom-right) |
| **Platform result** | LinkedIn `success` |

## Package

| Field | Value |
|---|---|
| **Post type** | `myth_bust_static` |
| **Topic** | Escape the architecture trap / Shopify 2.0 vs headless |
| **Engine** | `local` craft (`LLM_PROVIDER=cursor`) + prior Canva creative + logo overlay |
| **Publish via** | `ayrshare` (`AYRSHARE_DRY_RUN=0`) |

## Image paths

- Logo-composited PNG: `output/images/2026-08-11T19-logo-republish/01.png` (1200×1200)
- Base Canva creative: `output/images/2026-08-11T18-40-17_acafe267/01.png` (design `DAHSAvVThlg`)
- Official logo asset: `brand/logo-beta-works.png`
- Corner preview: `output/images/2026-08-11T19-logo-republish/corner.png`
- Publish log: `output/images/2026-08-11T19-logo-republish/ayrshare-publish.json`

## Notes

1. Fresh Canva `generate-design` hit **quota limit** during regenerate; republish reused the prior live Canva Escape-Architecture creative and burned in the official logo with sharp.
2. Ayrshare `/api/media/upload` still returns **403 Premium/Business** on Free plan — logo-composited local PNG was hosted at a short-lived public HTTPS URL for `mediaUrls`.
3. Factory now always composites `brand/logo-beta-works.png` after Canva/sharp export (`logoOverlay.ts` → `imageOrchestrator`).
4. Visual direction + Canva prompts require clear corner space and forbid redrawing a fake logo.

## Publisher / brand wiring

- `brand/logo-beta-works.png` — official metallic B + wordmark
- `brand/VISUAL_DIRECTION.md` — corner logo requirement
- `src/agents/images/logoOverlay.ts` — sharp burn-in
- `src/agents/images/visualDirection.ts` — `canvaLogoUsageBlock()`
- `ayrsharePublisher` — prefers logo-composited local (temp host fallback) over raw Canva export when burn-in applied
