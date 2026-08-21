# Beta Works — LinkedIn Post Prompts

Grounded in `scouting/01_beta_works_brief.md`, `linkedin-post-factory/data/{brief,patterns,post_types}.json`, and scouting pattern library (P17 / P33 / P12).  
**Inspiration only** — original Beta Works copy; do not copy peer captions or invent client metrics.  
**Channel:** company page (`we` / `us`), not founder diary.

---

## 1. Factory UI prompt

Paste these into the Post Factory fields. Select post type **`myth_bust_static`**.

| Field | Paste |
|---|---|
| **Post type** | `myth_bust_static` |
| **Topic / angle** | Myth: “If you’re serious about ecommerce, you have to go headless.” Truth: Headless is a tool, not a status symbol. For most DTC brands under ~$5–10M, a conversion-focused Shopify 2.0 theme (plus clean apps + ops automations) ships in weeks and compounds revenue; a Hydrogen rebuild that takes two quarters often freezes CRO while the team debates architecture. Bust the myth with when-yes / when-no — then show how we decide. |
| **Offer** | Shopify Development + Automation & Ops: theme or headless storefront when it actually fits, plus n8n/Make wiring so ops don’t live in spreadsheets. Discovery → plan + rough quote in ~24h. |
| **Audience** | Founders, ecommerce operators, and product leads evaluating Shopify theme vs headless (Hydrogen/Next) who are tired of agencies selling architecture theater instead of shipping. |
| **Proof metric** | No invented KPIs. Use qualitative proof only: “weeks not quarters,” live storefronts in portfolio (e.g. LemonTree + Co., Orient Lighting as craft proof — not revenue claims), and the decision rule: stack serves the business, not the portfolio. If approved metrics exist later, swap in ≤3. |
| **CTA preference** | Soft: “Need a sanity check before you greenlight headless? DM us or start a project at beta-works.com — we’ll tell you when *not* to.” |

**Why this type:** Highest-signal scouting patterns for Beta Works are contrarian myth-bust (`P17` / `P21`) + reverse-headless honesty (`P33`). Maps cleanly to `myth_bust_static`.

**Alt (if you want slides):** Switch to `carousel_static` (5–7 slides) with the same topic — structure as Myth → Why it spreads → When theme wins → When headless wins → Decision checklist → Soft CTA. Patterns: `P17` + `P12`.

---

## 2. Full Cursor / Canva agent prompt

Copy everything below the line into Cursor (or a Canva + copy agent).

---

You are producing an **original LinkedIn company-page static package** for **Beta Works** (https://www.beta-works.com/) — a remote/global senior digital product studio shipping **web, mobile, Shopify, automations, and brand**. Tagline: “Engineering the future of business.”

### Voice (non-negotiable)
- Company voice: **we / us / our** — studio page, not a personal founder diary.
- Tone: confident operator vernacular; slightly irreverent; concise; British spelling OK (*optimise*, *theatre*).
- Signature phrases (use sparingly, max 1–2): “quietly fast,” “not agency theater,” “scars, not slides,” “outcomes over deliverables,” “Real ships.”
- Anti-agency-theater: punch process theater and architecture flexing; never sound smug or salesy.
- Senior-only positioning: outcomes, transparent OS (Linear / Slack / weekly demos), handoff-ready work.
- Do **not** confuse with Betaworks (NYC VC). Do **not** invent client metrics, fake urgency, or copy competitor captions.

### ICP
Ambitious founders, builders, operators, and ecommerce/product leads who want senior execution without agency theater (SMB → growth-stage budgets).

### Topic (locked)
**“Headless isn’t a flex — when Shopify 2.0 beats a six-month rebuild.”**

Category cliché to invert: *“Serious brands must go headless.”*  
Truth reframe: Architecture should serve the business — not the agency portfolio. For many DTC/lifestyle brands, a conversion-focused Shopify 2.0 theme + sharp CRO + ops automation (n8n / Make / Zapier) ships value in weeks; headless (Hydrogen / Next / headless CMS) wins when channel complexity, custom UX, or performance constraints actually demand it.

### Patterns to follow (structure only — rewrite everything)
1. **Primary — P17 Myth vs Truth / Contrarian Bust**  
   Structure: Anti-hype claim → evidence / operating logic → **when yes / when no** → honest CTA.  
   Caption energy: “Myths about [topic] that quietly kill projects…” (original wording required).
2. **Secondary — P33 Reverse-headless honesty** (and lightly **P12** decision logic)  
   Celebrate advising *against* shiny architecture when theme + ops is the right move. Include a simple decision rule Beta Works uses (not a full blog).

Do **not** clone Naturaily / Velox / Barrel posts. Steal structure, invent Beta Works language.

### Post type / format
- Preferred: **single-image static** (myth/truth split or typographic poster) suitable for LinkedIn company feed.  
- Optional add-on: note if a 5-slide document carousel would outperform — but deliver the **static package first**.

### Required outputs (full LinkedIn static package)

Return these sections clearly labeled:

1. **Hook** — First line ≤210 characters; scroll-stop; no question-bait spam.
2. **Body** — Scannable short paragraphs; company “we” voice; include:
   - The myth
   - Why teams buy it (agency theater / portfolio incentives)
   - When Shopify 2.0 theme (+ automations) wins
   - When headless (Hydrogen / Next) is the right call
   - One concrete Beta Works decision rule (e.g. “If you’re still manually reconciling orders and haven’t exhausted theme CRO, don’t buy a headless rebuild yet”)
   - Soft mention of lanes: Shopify Development + Automation & Ops (n8n/Make) — no service laundry list
3. **CTA** — Soft, specific: sanity-check / clarity call / Start a project → beta-works.com or DM. Invite comments with a diagnostic question (e.g. “Theme or headless — what are you leaning toward and why?”).
4. **Hashtags** — 3–5 niche tags max (e.g. Shopify, headless commerce, ecommerce ops) — no hashtag walls.
5. **Visual / Canva brief** (canonical DNA — see `brand/VISUAL_DIRECTION.md` + `brand/reference-escape-architecture-trap.png`)
   - Size: **1080×1080** (preferred square) or **1200×627**
   - Aesthetic: premium thought-leadership — dark moody navy/black atmosphere; **clarity from chaos** (glowing cyan/blue tangled lines → one clean electric cyan beam); optional architectural corridor/doorway; **not** generic Canva templates, **not** lime-on-black agency posters, **not** stock people
   - Palette: deep navy `#050A14`–`#0A0E1A`, surface `#0F1524`, electric cyan beam `#00D4FF` / `#5B8CFF`, white headline `#FFFFFF`, cool-blue support `#7EB8E8`; lime `#E8FF47` is **UI-secondary only** (do not force on every Canva ad)
   - On-image headline ≤8 words, **bold white ALL-CAPS**, top-left (e.g. “ESCAPE THE ARCHITECTURE TRAP”)
   - Support line: smaller cool-blue sentence, bottom-left; lots of negative space on the text side
   - Layout: text-left / visual metaphor right-center; quiet Beta Works wordmark corner
   - **Canva generate-design query** — paste the ready example in §3 below (or let Factory `buildCanvaPrompt` emit the DNA block)
6. **Alt text** — Accessible description of the visual.
7. **Pattern IDs used** — List `P17`, `P33` (and `P12` if decision ladder appears).
8. **Recreate checklist** — Confirm: original copy; when-yes/when-no present; no invented metrics; company voice; soft CTA; not Betaworks; visual matches reference DNA.

### Constraints
- No fake case metrics. Portfolio names (LemonTree + Co., Orient Lighting, etc.) only as optional live-craft proof — never imply revenue lift without approval.
- No “Book a call now!!!” energy. Quietly fast > loud urgency.
- One idea. One myth. One decision rule. Ship the package ready to post.

### Begin
Generate the full package now.

---

## 3. Ready-to-paste Canva `generate-design` query (headless / Shopify myth)

Use as `query` with `design_type: "instagram_post"` (Canva has no `linkedin_post`). Matches `brand/reference-escape-architecture-trap.png`.

```
Create a professional LinkedIn square graphic (1080×1080) for Beta Works (senior digital product studio — not Betaworks VC).
Headline on image (exact, ALL-CAPS white, top-left): "ESCAPE THE ARCHITECTURE TRAP"
Supporting line (cool light-blue, bottom-left): "Shopify 2.0 themes ship in weeks. Headless rebuilds often freeze growth for months."
CANONICAL VISUAL DNA (match brand/reference-escape-architecture-trap.png):
- Dark moody navy/black atmospheric background (#050A14–#0A0E1A) with subtle depth — not flat pure black.
- Left/center: abstract glowing cyan/blue (#00D4FF / #5B8CFF) tangled filament lines converging into one intense clean horizontal electric cyan beam (clarity from chaos).
- Right: optional dark minimal architectural corridor or doorway of polished concrete/stone that the beam enters.
- Bold white ALL-CAPS neo-grotesk headline top-left; smaller cool-blue mixed-case support bottom-left; lots of negative space on the text side.
- Minimal, premium thought-leadership. High contrast. No cards, badges, or clutter.
- Quiet small Beta Works wordmark space in a corner only.
Avoid: lime-on-black agency posters, generic Canva templates, stock photos of people, purple gradients, neon glow spam, Betaworks VC confusion.
Topic: myth that serious ecommerce must go headless — theme vs headless decision clarity.
```
