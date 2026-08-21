# Publishing to LinkedIn

This factory can upload generated images and create an organic post via the official **LinkedIn Marketing / Community Management** REST APIs:

1. **Images API** — `POST /rest/images?action=initializeUpload` → binary `PUT` → `urn:li:image:…`
2. **Posts API** — `POST /rest/posts` with `commentary` + `content.media` (1 image) or `content.multiImage` (2–20 images)

Implementation: `src/agents/publish/linkedinPublisher.ts`  
Pipeline: `generatePost` / `generateAndPublish` with `{ publish: true }`

---

## 1. Create a LinkedIn app

1. Go to [LinkedIn Developers](https://www.linkedin.com/developers/apps) → **Create app**.
2. Attach a company page you admin (required for many products).
3. Under **Products**, request access to products that expose community / sharing APIs (names change over time; look for **Share on LinkedIn**, **Community Management API**, or **Advertising API** / Marketing Developer Platform access as applicable to your use case).
4. Note **Client ID** and **Client Secret** under the Auth tab.

## 2. OAuth scopes

| Author type | Scope | Author URN |
|-------------|--------|------------|
| Personal profile | `w_member_social` | `urn:li:person:{id}` |
| Company page | `w_organization_social` | `urn:li:organization:{id}` |

Also typically need `openid` / `profile` (or legacy `r_liteprofile`) to resolve the person id during OAuth.

**Organization posts** additionally require the token user to be a page admin (Administrator, Content Admin, or Direct Sponsored Content Poster).

### Getting a token (dev)

Use the app’s OAuth 2.0 authorization code flow (Auth tab → authorized redirect URLs). Exchange the code for an access token that includes the scopes above. For local experiments, paste the token into `.env` as `LINKEDIN_ACCESS_TOKEN` (short-lived; rotate as needed).

Resolve person URN via the userinfo / profile API after login, or organization URN from your company page admin URL / Organization APIs.

## 3. Environment

```bash
cp .env.example .env
```

```env
LINKEDIN_ACCESS_TOKEN=...
LINKEDIN_AUTHOR_URN=urn:li:organization:120904548   # or urn:li:person:...
LINKEDIN_DRY_RUN=1                                   # mock until ready to go live
# LINKEDIN_API_VERSION=202605
```

Safety defaults:

- Nothing is posted unless the caller passes **`publish: true`** (CLI: `--publish`).
- Live network publish requires token **and** author URN.
- Missing credentials → LinkedIn dry-run (fake URL, no API calls).
- LLM `DRY_RUN` is independent of `LINKEDIN_DRY_RUN`.

## 4. Dry-run publish (safe)

Logs the Posts API payload and returns a fake `linkedin_post_id` / `linkedin_post_url`.

```bash
# Mock copy + mock images + mock LinkedIn post
DRY_RUN=1 LINKEDIN_DRY_RUN=1 npm run generate -- \
  --type myth_bust_static \
  --topic "You need a big agency bench" \
  --publish
```

Or via API:

```http
POST /api/generate
Content-Type: application/json

{
  "postType": "myth_bust_static",
  "topic": "You need a big agency bench",
  "generateImages": true,
  "publish": true,
  "dryRun": true
}
```

Response includes:

```json
{
  "linkedin_post_id": "urn:li:share:dry-run-…",
  "linkedin_post_url": "https://www.linkedin.com/feed/update/…",
  "upload_results": [ { "localPath": "…", "imageUrn": "urn:li:image:dry-run-…", "ok": true, "dryRun": true } ],
  "publishResult": { "ok": true, "dryRun": true, "manifest": { … } }
}
```

## 5. Live publish

1. Set `LINKEDIN_DRY_RUN=0` (or unset) with valid `LINKEDIN_ACCESS_TOKEN` + `LINKEDIN_AUTHOR_URN`.
2. Generate real images (unset `DRY_RUN` / provide `OPENAI_API_KEY` for image provider).
3. Pass `publish: true`.

```bash
LINKEDIN_DRY_RUN=0 npm run generate -- \
  --type before_after_static \
  --topic "Ops before / after" \
  --publish
```

`--publish` **implies** image generation when images are missing.

## 6. API behaviour & limitations

| Case | Behaviour |
|------|-----------|
| 1 image | `content.media` with one `urn:li:image:…` |
| 2–20 images | `content.multiImage.images[]` (organic multi-photo) |
| >20 images | First 20 uploaded; remainder listed in `manifest.imagesSkipped` |
| 0 images | Text-only post (`commentary` only) |
| Carousel / PDF document | **Not** posted as a LinkedIn Document/PDF carousel in v1. Slide PNGs are posted as **multiImage** when 2+. Organic sponsored **Carousel ads** are a separate Ads API and are out of scope. |
| Legacy Assets / UGC registerUpload | Superseded by Images API — this publisher uses `/rest/images`. |

Headers on versioned calls:

- `Authorization: Bearer {token}`
- `Linkedin-Version: YYYYMM` (default `202605`)
- `X-Restli-Protocol-Version: 2.0.0`

Successful create returns `201` with post URN in `x-restli-id` (`urn:li:share:…` or `urn:li:ugcPost:…`).

## 7. Error handling

| Situation | Result |
|-----------|--------|
| `publish` not true | Refused (`NOT_ENABLED`) |
| Live mode, missing token/URN | Refused / dry-run default — clear error message |
| Image upload failure (all) | Abort before post create |
| Posts API error | `ok: false`, `error` string, `upload_results` preserved |

Check server logs for dry-run payloads (`[LinkedInPublisher] DRY RUN`).

## References

- [Images API](https://learn.microsoft.com/en-us/linkedin/marketing/community-management/shares/images-api)
- [Posts API](https://learn.microsoft.com/en-us/linkedin/marketing/community-management/shares/posts-api)
- [MultiImage API](https://learn.microsoft.com/en-us/linkedin/marketing/community-management/shares/multiimage-post-api)
