# Audit: Multi-Image Generation & LinkedIn API Publishing

**Scope:** End-to-end review of `linkedin-post-factory` for (1) actual image file generation (not just briefs) and (2) LinkedIn API publish.  
**Date:** 2026-08-11  
**Verdict:** Text + visual-brief factory is solid; **image pixels and LinkedIn publish are explicit non-goals today** and unimplemented.

---

## 1. What exists today (CURRENT)

### Pipeline

```
UI (Vite :5173) → POST /api/generate (Express :8787)
  → generatePost → orchestrator → specialist (registry)
  → critic loop (min 2 / max 3) → LinkedInStaticPostPackage JSON
```

Surfaces: CLI (`npm run generate`), smoke (`npm run smoke`), web UI. DRY_RUN / missing LLM keys → structured mocks.

### Capabilities that work

| Area | Status |
|------|--------|
| 8 text/package specialists | Implemented (`src/agents/specialists/*` + registry) |
| Critic QA loop | Implemented (`critic.ts`, `generateWithCritique.ts`) |
| Scout data loaders | `brief.json`, `patterns.json`, `post_types.json`, examples |
| Publish **package** contract | Caption, hook, hashtags, CTA, media **specs**, visual **brief**, alt text, carousel **slide briefs**, posting window, compliance |
| API | `GET /api/health`, `GET /api/post-types`, `POST /api/generate` only |
| UI | Pick post type + topic/inputs → generate → copy caption / JSON |
| LLM text providers | OpenAI / Anthropic via AI SDK (`OPENAI_API_KEY` / `ANTHROPIC_API_KEY`) |

### Image-related (briefs only)

- Schema (`schemas/linkedin_static_post.json`) and runtime Zod (`src/types.ts`) describe **how** an image/carousel *should* look:
  - `visual_asset_brief` / `visualBrief` — layout, colors, composition, headline-on-image
  - `document_carousel_slides` / `carouselSlides` — per-slide title/body/`visual_note`
  - `media.format` includes `single_image`, `multi_image`, `carousel_pdf`, `document`, `text_only` (Zod); JSON Schema formats: `single_image_static` \| `text_post` \| `document_carousel`
- Specialists (e.g. `carousel_static`, `before_after_static`) emit **text briefs**, not files.
- Scouting patterns mention `linkedin_static_or_multi_image` as content types — inspiration only; no renderer consumes them into assets.
- Critic checks brief completeness / alt text presence, not pixel QA.
- UI `ResultsPanel` shows visual brief + slide notes as text; no image preview, download, or gallery.
- `.env.example` has **no** image-provider or LinkedIn credentials.
- `AGENTS_SPEC.md` §5 Non-goals (v1): **Auto-publishing to LinkedIn** and no image-agent layer.

### LinkedIn posting

- Status enum includes `approved_for_publish` / `published` (schema) but nothing sets `published` via API.
- Company LinkedIn URL appears in brief data; no OAuth, token store, or UGC upload client.
- No `/api/publish` (or similar) route; UI has no Post button.

---

## 2. Gaps

### 2.1 Multi-image generation (actual files)

| Gap | Detail |
|-----|--------|
| No image provider | No DALL·E / gpt-image / Flux / Stability / Ideogram / HTML→PNG pipeline |
| No image specialist agents | Text specialists own copy; nothing turns brief → PNG/JPG/PDF |
| No asset fields on package | No `assets[]` with `url` / `path` / `mime` / `width` / `height` / `slide_index` |
| `multi_image` unused | Enum exists in Zod; no specialist systematically emits multi-image packages or N files |
| Carousel = slide copy only | `carousel_static` produces slide briefs; no PDF/PNG slide renders, no zip of slides |
| Before/after = one brief | Split composition described in prose; no pair of images or single composite file |
| No storage | No `output/assets/`, R2/S3, or signed URLs |
| No UI mode | Single “Generate” → text package; cannot opt into “also render images” |
| Schema drift | JSON Schema (`visual_asset_brief`, `document_carousel_slides`) vs runtime Zod (`visualBrief`, `carouselSlides`) — unify before attaching binary assets |

### 2.2 LinkedIn API publish

| Gap | Detail |
|-----|--------|
| Explicit non-goal | Spec forbids auto-publish in v1 |
| No LinkedIn client | No Marketing / Community Management / UGC helpers |
| No auth env | No `LINKEDIN_ACCESS_TOKEN`, person/org URN, refresh flow |
| No upload → UGC → share flow | Required for image and multi-image posts |
| No document/carousel upload | LinkedIn document posts need PDF (or native multi-image); factory only has slide JSON |
| No first-comment automation | Package prepares first comment; API does not post it |
| No publish UI / confirmation | Human still copy-pastes |
| Compliance gate unused | `pending_permission_do_not_publish` etc. are package fields only |

---

## 3. Recommended architecture

### 3.1 Layering

```
Orchestrator
  → Text specialist (existing) → package draft
  → Critic loop (existing) → qa_passed package
  → [optional] Image router → Image specialist(s) → assets[]
  → [optional] LinkedIn publisher → UGC register/upload → share → status=published
```

Keep text generation independent of pixels so “Generate text only” stays cheap and dry-runable.

### 3.2 Image specialist agents

| Agent ID | When | Inputs | Outputs |
|----------|------|--------|---------|
| `HeroSingleImageAgent` | `single_image` / typographic / metric tiles | `visualBrief`, brand cues, dimensions | 1× PNG/JPG + alt |
| `BeforeAfterPairAgent` | `before_after_static` or `asset_kind=before_after_split` | before/after states, brief | 2 images **or** 1 split composite (config) |
| `CarouselSlideRenderAgent` | `carousel_pdf` / `document_carousel` | `carouselSlides[]`, 1080×1350 | N slide PNGs **+** optional merged PDF |
| `MultiImageSeriesAgent` | `media.format=multi_image` | ordered briefs (2–9) | Ordered `assets[]` for native LinkedIn multi-image |
| `ImageCritic` (light) | After render | assets + brief | Contrast / wordmark / safe-margin heuristics (optional v2) |

**Router rules (suggested):**

- `format=text_only` → skip images  
- `format=single_image` → `HeroSingleImageAgent`  
- `post_type=before_after_static` + images requested → `BeforeAfterPairAgent`  
- `format=carousel_pdf` → `CarouselSlideRenderAgent`  
- `format=multi_image` → `MultiImageSeriesAgent`  
- Prefer **HTML/CSS template → Playwright screenshot** for brand-safe type-heavy slides; use generative image models only for photographic/illustration direction when brief asks for it.

**Package extension (additive):**

```ts
assets?: Array<{
  role: "hero" | "before" | "after" | "carousel_slide" | "multi_image_item";
  index?: number;
  mimeType: "image/png" | "image/jpeg" | "application/pdf";
  width: number;
  height: number;
  path?: string;      // local output/
  url?: string;       // CDN / signed
  altText: string;
  promptUsed?: string;
}>;
```

### 3.3 LinkedIn Marketing / UGC flow (images + multi-image)

Target: **LinkedIn API** with a token that can create organic posts as a **person** and/or **organization**.

**A. Auth**

1. LinkedIn Developer app → products: Share on LinkedIn / Community Management / Marketing (as available for organic post).  
2. OAuth 2.0 → long-lived / refreshable `LINKEDIN_ACCESS_TOKEN`.  
3. Author URN: `urn:li:person:{id}` **or** `urn:li:organization:{LINKEDIN_ORG_ID}`.

**B. Single image post (UGC)**

1. `POST /v2/assets?action=registerUpload` (image) with owner URN.  
2. `PUT` binary to `uploadUrl` from step 1.  
3. Wait until asset available (poll if needed).  
4. `POST /v2/ugcPosts` (or current Posts API equivalent) with:
   - `author`
   - `specificContent.shareContent.shareCommentary` = caption (+ hashtags policy)
   - `shareMediaCategory: "IMAGE"`
   - `media[].status: "READY"`, `media[].media: asset URN`, optional title/alt  
5. Optionally create first comment via Comments API.  
6. Persist `post_urn` / URL; set package `status: published`.

**C. Multi-image post**

Same register/upload **per image** (LinkedIn multi-image UGC typically allows multiple `media` entries under one share). Cap to LinkedIn’s current max (commonly ~9). Preserve order from `assets[].index`.

**D. Document / carousel PDF**

1. Render slides → single PDF (`CarouselSlideRenderAgent`).  
2. Register upload as **document** asset type.  
3. UGC/share with document media category (or current document-post endpoint).  
4. Caption short + swipe cue (already produced by `carousel_static`).

**E. Safety gates before publish**

- Critic `passed` + `compliance.client_permission !== pending_permission_do_not_publish`  
- Explicit UI confirmation (“Generate + post”)  
- Optional `DRY_RUN_PUBLISH=1` that logs payloads without calling LinkedIn  

Implement as `src/publish/linkedinClient.ts` + `POST /api/publish` accepting `{ packageId | full package, author: "org" | "person" }`.

---

## 4. Environment variables

### Existing (text)

| Var | Purpose |
|-----|---------|
| `OPENAI_API_KEY` | Text LLM (and optional OpenAI images) |
| `ANTHROPIC_API_KEY` | Alt text LLM |
| `LLM_PROVIDER` | `openai` \| `anthropic` |
| `OPENAI_MODEL` / `ANTHROPIC_MODEL` | Model overrides |
| `DRY_RUN` | Mock packages, no LLM |
| `MIN_LOOPS` / `MAX_LOOPS` / `PASS_SCORE` | Critic bounds |

### Add for images

| Var | Purpose |
|-----|---------|
| `IMAGE_PROVIDER` | `openai` \| `flux` \| `html_render` \| `none` |
| `OPENAI_IMAGE_MODEL` | e.g. `gpt-image-1` / `dall-e-3` (if OpenAI path) |
| `IMAGE_API_KEY` | If provider ≠ OpenAI (Flux/Stability/etc.) |
| `IMAGE_OUTPUT_DIR` | Default `output/assets` |
| `BRAND_TEMPLATE_DIR` | HTML/CSS templates for typed slides |
| `GENERATE_IMAGES_DEFAULT` | `0` \| `1` — server default when UI omits mode |

### Add for LinkedIn publish

| Var | Purpose |
|-----|---------|
| `LINKEDIN_ACCESS_TOKEN` | OAuth access token (server-only; never expose to Vite) |
| `LINKEDIN_PERSON_URN` | `urn:li:person:…` for personal posts |
| `LINKEDIN_ORG_ID` | Numeric org id → `urn:li:organization:{id}` for company page |
| `LINKEDIN_AUTHOR_MODE` | `person` \| `organization` (default) |
| `LINKEDIN_API_VERSION` | Rest.li / LinkedIn-Version header if required |
| `DRY_RUN_PUBLISH` | Log-only publish path |

Do **not** put LinkedIn tokens in the browser; proxy publish through Express.

---

## 5. UI options (recommended)

Extend the form with a **mode** control (radio / segmented):

| Mode | Behavior |
|------|----------|
| **Generate text only** | Current path — package + briefs; no image provider calls |
| **Generate text + images** | After critic pass → image specialists → show thumbnails + download; still no LinkedIn |
| **Generate + post** | Text + images (if needed) → confirm modal (author, preview) → `/api/publish` |

UX details:

- Disable **Generate + post** unless server health reports `linkedinConfigured: true`.  
- Results panel: asset gallery, per-slide previews, “Download PNG/PDF”, “Copy caption”, “Post to LinkedIn”.  
- For `text_only`, hide image mode or no-op with a note.  
- Show publish result URN/link and set status chip to `published`.

API shape sketch:

```http
POST /api/generate
{ "postType", "topic", "inputs", "mode": "text" | "text_and_images" | "text_images_and_post" }

POST /api/publish   # optional second step for human-in-the-loop
{ "package": { … }, "authorMode": "organization" }
```

Prefer two-step (generate → review → publish) even when mode is “Generate + post”, with an intermediate confirmation in the UI.

---

## 6. Implementation phasing (suggested)

1. **Schema unify + `assets[]`** on runtime package; map JSON Schema ↔ Zod.  
2. **HTML template renderer** for hero + carousel slides (deterministic brand).  
3. **Optional generative fill** for photographic briefs.  
4. **LinkedIn UGC client** (single image) behind `DRY_RUN_PUBLISH`.  
5. **Multi-image + document PDF** upload paths.  
6. **UI modes** + health flags for image/LinkedIn readiness.

---

## 7. Summary table

| Capability | CURRENT | GAP |
|------------|---------|-----|
| Caption / hook / hashtags / CTA package | Yes | — |
| Visual & carousel **briefs** | Yes | Not pixels |
| Actual image / PDF files | No | Full image agent + provider + storage |
| Native multi-image series | Enum only | Series agent + N uploads |
| LinkedIn API publish | No (non-goal v1) | OAuth, UGC upload, share, comments |
| UI generate modes | Single Generate | Text / text+images / +post |
| Env for images & LinkedIn | Missing | See §4 |

**Bottom line:** The factory is publish-**ready as a copy + design brief**; it is not yet an image factory or a LinkedIn publisher. Closing the gaps means adding image specialists + asset storage, then a server-side UGC publish path, with UI modes that keep text-only generation as the default.
