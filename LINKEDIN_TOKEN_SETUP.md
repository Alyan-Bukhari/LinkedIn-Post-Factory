# LinkedIn access token setup (company page posting)

Post Factory publishes with the **local LinkedIn publisher** (`linkedin_local`):

1. Upload PNG/JPG via **Images API** (`/rest/images?action=initializeUpload` → binary PUT)
2. Create the post via **Posts API** (`/rest/posts`) as the organization

Default `.env` target for this workspace: **Beta Works** → `urn:li:organization:120904548`.

This uses **LinkedIn’s own OAuth 2.0** (member / 3-legged authorization), documented on [Microsoft Learn → LinkedIn](https://learn.microsoft.com/linkedin/shared/authentication/authentication). It is **not** Azure AD / Entra ID app registration unless you separately choose that for something else.

## What you need in `.env`

```bash
PUBLISH_VIA=linkedin_local
LINKEDIN_DRY_RUN=0
LINKEDIN_ACCESS_TOKEN=   # ← paste your OAuth access token here
LINKEDIN_AUTHOR_URN=urn:li:organization:120904548
```

Leave the token empty until you have a real one. Do **not** invent a token. With an empty token, Post to LinkedIn returns a clear error (`paste LINKEDIN_ACCESS_TOKEN in .env`) plus a download package.

`GET /api/health` → `canLiveLocalLinkedIn: true` only when token + URN are set **and** `LINKEDIN_DRY_RUN=0`.

## Prerequisites (app + product)

1. Create / open an app at [LinkedIn Developers](https://www.linkedin.com/developers/apps).
2. On **Products**, request / confirm **Community Management API** (or Advertising API if that product already exposes the same org-content scopes). Status must be **Approved** — Pending/Denied tokens will 403 even if scopes look right. See [Quick Start](https://learn.microsoft.com/linkedin/marketing/quick-start).
3. On the app **Auth** tab, note **Client ID** / **Client Secret**, and add any Redirect URLs you will use (localhost, Postman callbacks, etc.).
4. The LinkedIn member who authorizes must have a Page role that can post for Beta Works: `ADMINISTRATOR`, `DIRECT_SPONSORED_CONTENT_POSTER`, or `CONTENT_ADMIN` ([Organic Posts permissions](https://learn.microsoft.com/linkedin/marketing/usecases/page-management/organic-posts-usecase)).

If **Request access** for Community Management is grayed out / missing, skip the local LinkedIn path for now and use **Ayrshare** (below). Do not expect **Share on LinkedIn** to unlock company-page posting.

## Community Management not available (button disabled / grayed out)

**Company-page posting via LinkedIn’s own APIs requires Community Management API (CMA)** and the `w_organization_social` scope. CMA is a **vetted** Marketing product (Development tier → optional Standard tier). It is **not** self-serve like “Share on LinkedIn.” Official sources (LMS docs, 2025–2026 views): [App Review](https://learn.microsoft.com/linkedin/marketing/community-management-app-review), [Quick Start](https://learn.microsoft.com/linkedin/marketing/quick-start), [Partner Support FAQ](https://learn.microsoft.com/linkedin/shared/linkedin-api-partner-support-guide#faqs-and-troubleshooting), [CMA Overview FAQ](https://learn.microsoft.com/linkedin/marketing/community-management/community-management-overview).

### Why the Request button is disabled (even on a “new” app)

LinkedIn’s documented reason: **CMA must be the only product on that developer application** (legal/security). If the app already has **any other provisioned product** (e.g. Ads API, **Share on LinkedIn**) **or any pending product request**, **Request access** for CMA is **grayed out**.

Brand-new apps often still ship with **Share on LinkedIn** and/or **Sign In with LinkedIn (OpenID Connect)** already listed — that alone disables CMA. Pending Ads / other Marketing products do the same.

Other common blockers (vetting / eligibility — button may exist but approval fails, or form never becomes usable):

| Blocker | What LinkedIn requires |
|--------|-------------------------|
| Other / pending products on the app | CMA-only app for the Development Tier request ([Partner Support FAQ](https://learn.microsoft.com/linkedin/shared/linkedin-api-partner-support-guide#faqs-and-troubleshooting)) |
| Personal / hobby use | CMA is for **registered legal organizations** and **commercial** use cases only |
| Personal email on the access form | **Business email** must be verified; personal addresses fail vetting |
| App not associated with a Company Page | App must be [verified / associated](https://www.linkedin.com/help/linkedin/answer/a548360/associate-an-app-with-a-linkedin-page) with a LinkedIn Page for the **same** organization; a **Page super admin** must verify |
| Missing org / website / privacy policy | Legal name, registered address, website/domain, privacy policy on the Development Tier form |
| Restricted use case | Review [restricted use cases](https://learn.microsoft.com/linkedin/marketing/restricted-use-cases) before applying |
| App name with “Linked” / “In” / Microsoft branding | Disallowed in app naming |
| Incomplete survey | Access surveys must be **submitted within 21 days** or the request is closed; use **Reapply** if shown |
| Rejected once on that Client ID | After rejection you generally **cannot re-apply on the same app** — create a **new** app and submit again |
| Expecting “Share on LinkedIn” for Pages | That product is for **member / personal** posting (`w_member_social`), **not** org Page posts |

**Region:** LinkedIn does not publish a simple “CMA unavailable in country X” matrix in the docs above; most failures are product-exclusivity, Page verification, or commercial-org vetting — not a silent geo toggle. If the product never appears at all, open a [Developer Support](https://www.linkedin.com/help/linkedin/ask/dsapi) ticket with your Client ID.

**Marketing Developer Platform (MDP):** Legacy MDP partners still need a **new CMA-capable app** (and Page association). MDP alone does not replace the CMA Development Tier form.

### Exact workaround if you still want native CMA (days–weeks, not “today”)

1. In [Developer Portal → Create App](https://www.linkedin.com/developers/apps/new), create a **new** app.
2. Associate it with the **Beta Works** Company Page (`urn:li:organization:120904548`). Have a **Page super admin** complete [app ↔ Page verification](https://www.linkedin.com/help/linkedin/answer/a548360/associate-an-app-with-a-linkedin-page).
3. On **Products**, confirm the app has **no** other products and **no** pending requests. If Share / Sign In / Ads already appear, that app **cannot** request CMA — create another empty app (or discard and redo) until CMA is the **first and only** product you request.
4. Click **Request access** → Community Management API → complete the **Development Tier** access form with a **business** email, legal org details, website, privacy policy, and an approved commercial Page-management use case. Submit the survey within **21 days**.
5. Wait for LinkedIn review (Approved / Denied / Insufficient Details). Development Tier limits (once approved): **500** calls/app/24h and **100** calls/member/24h; complete build/test within **12 months**, then optionally apply for **Standard** tier (screencast + form) for production limits.
6. Only after CMA shows **Approved**: use Token Generator / OAuth with `w_organization_social` as a Page admin, paste into `LINKEDIN_ACCESS_TOKEN`, keep `LINKEDIN_AUTHOR_URN=urn:li:organization:120904548`.

If you already have Ads API on another app and later need CMA on that same Client ID, LinkedIn’s FAQ path is: get CMA on a **fresh** app first, then use Standard-tier / transfer flow with the new app’s client ID — see [CMA Overview FAQ #1](https://learn.microsoft.com/linkedin/marketing/community-management/community-management-overview).

**There is no supported “instant unlock”** for native org posting without an approved CMA (or another Marketing product that already granted `w_organization_social` on that app).

### Practical alternatives that work **without** CMA

| Option | Company Page (Beta Works)? | Notes |
|--------|----------------------------|--------|
| **Ayrshare (recommended now)** | **Yes** — if LinkedIn is connected as a **Page** in Ayrshare | You already have `AYRSHARE_API_KEY` and LinkedIn linked. Publish-only path: craft locally, set `publishVia: "ayrshare"` (or `PUBLISH_VIA` / API body accordingly). Keep `AYRSHARE_AI_GENERATE=0` unless Max Pack is needed. |
| **Taplio MCP / Taplio** | Depends on Taplio account linkage | Use when the Beta Works Page is connected in Taplio; Post Factory can route `publishVia: "taplio"`. Not a LinkedIn-developer-app substitute. |
| **Buffer / Hootsuite / similar** | **Yes** (Page admin OAuth inside their product) | Manual or scheduled Page posts; no CMA on *your* developer app. |
| **n8n LinkedIn node** | **Often personal only** | Many community nodes use Share / `w_member_social` and cannot author as `urn:li:organization:…` without a partner app that already has org scopes. |
| **Share on LinkedIn (developer product)** | **No — personal profile only** | Gives member posting (`w_member_social`). **Cannot** post as the Beta Works Company Page. Do not use this as a CMA workaround. |

### Best next step for Beta Works **today**

1. Confirm in [Ayrshare](https://app.ayrshare.com) that LinkedIn is connected to the **Beta Works Company Page** (not only a personal profile).
2. Publish from Post Factory with **`publishVia: "ayrshare"`** (explicit), with `AYRSHARE_API_KEY` set and `AYRSHARE_DRY_RUN=0`.
3. In parallel (optional), start the CMA empty-app + Page verification process above if you want native `linkedin_local` later.

## Scopes

| Goal | Scope | Author URN |
|------|--------|------------|
| Post as **company page** (Beta Works) | `w_organization_social` | `urn:li:organization:120904548` |
| Post as **personal** profile | `w_member_social` | `urn:li:person:{id}` |

For Beta Works org posts you need **`w_organization_social`** (“Post, comment, and like posts on your organization’s behalf” — [permissions table](https://learn.microsoft.com/linkedin/marketing/increasing-access#api-products-and-permissions)).

Optional while debugging:

| Scope | Why |
|-------|-----|
| `r_organization_social` | Read org posts / engagement |
| `rw_organization_admin` | List orgs the member administers (`/organizationAcls`) |

Images API uploads owned by an organization URN also require the caller to have ADMIN or DSC-style page access for that company ([Images API](https://learn.microsoft.com/linkedin/marketing/community-management/shares/images-api)).

## How to get `LINKEDIN_ACCESS_TOKEN`

### Option A — Developer Portal Token Generator (fastest for local/dev)

Official tool: [Token Generator](https://www.linkedin.com/developers/tools/oauth/token-generator) ([docs](https://learn.microsoft.com/linkedin/shared/authentication/developer-portal-tools)).

1. Open the Token Generator, select your app.
2. Choose **3-legged / member** OAuth and include **`w_organization_social`** (add `r_organization_social` if useful).
3. Approve as a **Beta Works Page admin** (or other allowed page role above).
4. Copy the access token → paste into `.env` as `LINKEDIN_ACCESS_TOKEN=…` (no quotes).
5. Optionally verify scopes/TTL with the [Token Inspector](https://www.linkedin.com/developers/tools/oauth/token-inspector).

### Option B — Postman (Marketing Solutions workspace)

Follow [Generate an Access Token (Postman)](https://learn.microsoft.com/linkedin/marketing/authentication/lms-generate-an-access-token):

1. Auth tab → add redirect URLs `https://oauth.pstmn.io/v1/callback` and `https://oauth.pstmn.io/v1/browser-callback`.
2. Fork the LinkedIn Marketing Solutions collection/environment; set Client ID / Secret.
3. OAuth 2.0 Authorization Code against:
   - Auth URL: `https://www.linkedin.com/oauth/v2/authorization`
   - Token URL: `https://www.linkedin.com/oauth/v2/accessToken`
4. Scope must include `w_organization_social` (Postman samples often also list `w_member_social`, `rw_organization_admin`, etc.).
5. Paste the resulting access token into `.env`.

### Option C — Full Authorization Code flow (app / production)

Use [Authorization Code Flow (3-legged OAuth)](https://learn.microsoft.com/linkedin/shared/authentication/authorization-code-flow):

1. Redirect the Page-admin member to LinkedIn authorize with `scope=w_organization_social` (space-delimited if multiple).
2. Exchange `code` at `POST https://www.linkedin.com/oauth/v2/accessToken` (`grant_type=authorization_code`).
3. Store `access_token` (plan for ~1000-char tokens). Access tokens are typically **60 days** (`expires_in`); approved Marketing partners may also receive programmatic **refresh tokens** (~1 year) — see [Refresh Tokens](https://learn.microsoft.com/linkedin/shared/authentication/programmatic-refresh-tokens).

Do **not** use 2-legged / `client_credentials` for org page posting — Marketing / Community Management member permissions require 3-legged member auth.

## After you have a token

1. Confirm author URN stays `urn:li:organization:120904548` (or resolve via organization access-control APIs if you manage multiple Pages).
2. Restart: `npm run dev`
3. UI → **Post to LinkedIn** (defaults to `linkedin_local`)

## Verify without going live

```bash
# Force mock publish (no LinkedIn network) — still exercises Images/Posts payload path
LINKEDIN_DRY_RUN=1 npm run generate -- \
  --type myth_bust_static --publish --publish-via linkedin_local
```

Or keep `LINKEDIN_DRY_RUN=0` with an **empty** token: the publisher refuses live calls and the API returns the paste-token error + download package.

## Common failures

| Symptom | Fix |
|---------|-----|
| `paste LINKEDIN_ACCESS_TOKEN in .env` | Paste a real OAuth token; restart servers |
| `canLiveLocalLinkedIn: false` | Token empty, URN empty, or `LINKEDIN_DRY_RUN=1` |
| 403 / insufficient permissions | App missing Community Management (or equivalent) product; token missing `w_organization_social`; or member lacks Page admin / content role |
| Posts appear on personal profile | URN is `urn:li:person:…` — switch to `urn:li:organization:120904548` |
| Token expired | Re-run Token Generator / OAuth; default access TTL ~60 days (refresh if your app has programmatic refresh) |

When CMA is unavailable, prefer **`publishVia: "ayrshare"`** for Beta Works Page posting (see [Community Management not available](#community-management-not-available-button-disabled--grayed-out)). Keep `linkedin_local` for when CMA + `w_organization_social` are approved.

## Official docs (Microsoft Learn)

- [Authentication overview](https://learn.microsoft.com/linkedin/shared/authentication/authentication)
- [Developer Portal token tools](https://learn.microsoft.com/linkedin/shared/authentication/developer-portal-tools)
- [Community Management quick start](https://learn.microsoft.com/linkedin/marketing/quick-start)
- [Community Management app review (Development / Standard tier)](https://learn.microsoft.com/linkedin/marketing/community-management-app-review)
- [Why CMA request button is grayed out](https://learn.microsoft.com/linkedin/shared/linkedin-api-partner-support-guide#faqs-and-troubleshooting)
- [Permissions / `w_organization_social`](https://learn.microsoft.com/linkedin/marketing/increasing-access)
- [Posts API](https://learn.microsoft.com/linkedin/marketing/community-management/shares/posts-api)
- [Images API](https://learn.microsoft.com/linkedin/marketing/community-management/shares/images-api)
