# Beta Works LinkedIn Static Post Factory — Agents Spec

**Scope:** Multi-agent generation of **LinkedIn STATIC** post packages (single image, text, document/carousel). Video/reel engines are out of scope for v1.  
**Contracts:** `data/*.json` + `schemas/linkedin_static_post.json`  
**Brand source of truth:** `data/brief.json` (from scouting brief)  
**Ethics:** Inspiration from scouting only — never copy peer captions or visuals verbatim.

---

## System topology

```
                 ┌─────────────────────┐
  postType ─────►│  Field Generator    │──► topic/offer/audience/proof/CTA
                 └─────────┬───────────┘
                           ▼
                 ┌─────────────────────┐
                 │  Orchestrator Agent │
                 └─────────┬───────────┘
                           │ routes by post_type_id (+ fields in context)
        ┌──────────────────┼──────────────────────────┐
        ▼                  ▼                          ▼
  Specialist #1 …   Specialist #N              (one per post type)
        │                  │
        └────────┬─────────┘
                 ▼
        ┌─────────────────┐
        │ Critic / QA     │──revise──► Specialist
        └────────┬────────┘
                 ▼
        Image prompts (embed same fields) → Publish package
        LinkedInStaticPostPackage + generated_fields
```

### Field Generator

**ID:** `field_generator` · **Path:** `src/agents/fields/fieldGenerator.ts`

- **Input:** `{ postType, seedTopic?, brief }` (+ patterns for the post type)
- **Output:** `{ topic, offer, audience, proof_metric, cta_preference, source, rationale? }`
- Always runs before copy unless `fieldsLocked: true` with all five fields provided
- User non-empty overrides win → `source: "mixed"` (or `"user"` if all locked)
- DRY_RUN returns Beta Works–flavored defaults per `postType` + light critic pass
- Consumed by specialists, image `promptBuilder`, image manifest, and publish metadata

**Shared context every agent receives**

| Resource | Path | Use |
|----------|------|-----|
| Voice / positioning | `data/brief.json` | Tone, lanes, ICP, visual cues, weekly mix |
| Patterns | `data/patterns.json` | Structure, caption formulas, recreate checklists |
| Few-shot (structure only) | `data/example_posts.json` | Shape — rewrite, never paste |
| Post-type engines | `data/post_types.json` | Required inputs + mapped pattern IDs |
| Output schema | `schemas/linkedin_static_post.json` | Publish package contract |

---

## 1. Orchestrator Agent

**ID:** `orchestrator`  
**Role:** Intake → choose engine → assemble context → dispatch → collect → send to critic → return final package.

### Responsibilities

1. Parse user/brief request (topic, lane, pillar, deadline, constraints).
2. Select **exactly one** `post_type_id` from `data/post_types.json` (or propose 2 options with rationale if ambiguous — default pick the stronger fit).
3. Validate `required_inputs` for that type; ask for missing critical fields only (max one clarifying round). Prefer reasonable defaults from `brief.json` when safe.
4. Attach 1–3 few-shot examples from `example_posts.json` whose `suggested_pattern_id` is in the type’s `mapped_pattern_ids`.
5. Attach pattern rows from `patterns.json` (prefer `static_linkedin_suitable: true`).
6. Dispatch to the matching specialist with a structured work order.
7. On specialist output: run JSON Schema validation mentally/tooling; send to Critic.
8. If Critic returns `revise`, loop specialist once (max 2 revision cycles) with Critic’s `revision_instructions`.
9. Emit final package with `status`: `qa_passed` or `approved_for_publish`.

### Work order shape (to specialist)

```json
{
  "post_type_id": "myth_bust_static",
  "lane": "shopify",
  "pillar": "pov",
  "inputs": {},
  "pattern_ids": ["P17", "P21"],
  "few_shot_post_ids": ["POST251", "POST254"],
  "constraints": {
    "no_invented_metrics": true,
    "first_line_max": 210,
    "hashtags_min": 3,
    "hashtags_max": 6
  }
}
```

### Routing heuristics

| Signal in request | Prefer |
|-------------------|--------|
| Myth / “everyone says” / headless hype | `myth_bust_static` |
| Client result / case / metrics | `metric_case_static` |
| Discover→Design→Build / OS / process name | `process_ladder_static` |
| Hot take / anti-agency / philosophy | `opinion_hot_take_static` |
| Before/after, hours saved, sticky launch feature | `before_after_static` |
| “What is X”, vs/decision, scorecard, teach | `field_guide_static` |
| Swipe / PDF / multi-slide education | `carousel_static` |
| Offer, index card, soft CTA, trust | `soft_cta_authority_static` |

Legacy data-contract aliases (`metric_case_sandwich`, `process_ladder`, `opinion_hot_take`, `before_after_proof`, `field_guide_definition`, `soft_cta_authority`) still resolve via `server.ts` / `dataLoader.ts`.

**Do not** route to video patterns `P08`/`P09` in this factory.

---

## 2. Specialist agents (one per post type)

Each specialist:

- Owns one `post_type_id`.
- Must produce a single object conforming to `schemas/linkedin_static_post.json`.
- Must set `scouting_pattern_ids_used` from its `mapped_pattern_ids` (subset OK).
- Must fill `quality_checklist` honestly (self-check before Critic).
- Uses `brief.voice_phrases` and British spelling where natural.
- Defaults visual colors from `brief.brand_visual_cues.color_cues`.

### Shared specialist rules

1. **Preview-aware hook:** `first_line` ≤ 210 characters; put the payoff or tension in that line.
2. **Originality:** Structure from patterns/examples only; zero verbatim peer captions.
3. **Metrics:** If no approved numbers, use `qualitative_outcomes_only` or `anonymized_composite_labeled` — never invent.
4. **CTA:** Soft and specific (`clarity_call`, `start_a_project`, `ops_audit`, `comment_prompt`) — avoid fake urgency.
5. **Hashtags:** 3–6, niche (e.g. `#ShopifyPlus`, `#Nextjs`, `#n8n`) not generic spam.
6. **Emoji:** `none` or `minimal` only.
7. **Name collision:** Never imply affiliation with Betaworks VC.

---

### 2.1 `myth_bust_static` — Myth Bust Specialist

**Agent ID:** `MythBustSpecialist`  
**Patterns:** P17, P21, P33  
**Formats:** `single_image_static` | `text_post`

**Prompt focus:** Invert one real sales cliché; give when-yes / when-no; end with Beta Works decision rule; visual = myth/truth split or typographic cover.

**Required inputs:** `myth_claim`, `truth_reframe`, `when_yes`, `when_no`, `beta_works_decision_rule`, `lane`

---

### 2.2 `metric_case_static` — Case Sandwich Specialist

**Agent ID:** `MetricCaseSpecialist`  
**Patterns:** P03, P24, P02, P14, P25  
**Formats:** `single_image_static` (optional `link_in_comments` CTA)

**Prompt focus:** Problem → intervention → ≤3 metrics/outcomes → one craft detail → soft CTA. Visual = metric tiles or UI hero.

**Required inputs:** `client_or_anon_label`, `problem`, `intervention`, `outcomes`, `permission_to_name_client`

---

### 2.3 `process_ladder_static` — Process Ladder Specialist

**Agent ID:** `ProcessLadderSpecialist`  
**Patterns:** P11, P19, P26  
**Formats:** `document_carousel` | `single_image_static`

**Prompt focus:** Named OS with honest timeboxes; one outcome per phase; name rituals (Linear, Slack, weekly demos). Prefer 4–6 slides if carousel.

**Required inputs:** `process_name`, `phases`, `timeboxes`, `phase_outcomes`

---

### 2.4 `opinion_hot_take_static` — Hot Take Specialist

**Agent ID:** `OpinionHotTakeSpecialist`  
**Patterns:** P10, P06, P36  
**Formats:** `single_image_static` | `text_post`

**Prompt focus:** Punch one cliché; redefine; one operating detail; invite — confident, not smug. Typographic poster brief.

**Required inputs:** `hot_take`, `reframe`, `operating_ritual`, `pillar`

---

### 2.5 `before_after_static` — Before/After Specialist

**Agent ID:** `BeforeAfterSpecialist`  
**Patterns:** P13, P28, P23, P15  
**Formats:** `single_image_static` | `document_carousel`

**Prompt focus:** Messy before → wired after → mechanism/tools → concrete win (hours or sticky feature). Keep human-in-the-loop for automation posts.

**Required inputs:** `before_state`, `after_state`, `mechanism_or_tools`, `lane`

---

### 2.6 `field_guide_static` — Field Guide Specialist

**Agent ID:** `FieldGuideSpecialist`  
**Patterns:** P35, P12, P20, P22, P30, P05  
**Formats:** `document_carousel` | `single_image_static`

**Prompt focus:** Teach first, sell last. Definition or A vs B decision tree; include stay-simple option; diagnostic CTA. *(Chosen instead of hiring_culture — no careers surface yet.)*

**Required inputs:** `topic`, `definition_or_decision`, `framework_steps_or_score`, `lane`

---

### 2.7 `carousel_static` — Carousel Document Specialist

**Agent ID:** `CarouselStaticSpecialist`  
**Patterns:** P01, P05, P12, P20, P11  
**Formats:** **`document_carousel` only**

**Prompt focus:** Cover promises payoff; one idea per slide; title ≤8 words; body ≤40 words; caption <500 chars with swipe cue; populate `document_carousel_slides[]` (4–10). Slide size cue: 1080×1350.

**Required inputs:** `topic`, `slide_count_target`, `core_framework`, `payoff_promise`

---

### 2.8 `soft_cta_authority_static` — Soft CTA Authority Specialist

**Agent ID:** `SoftCtaAuthoritySpecialist`  
**Patterns:** P16, P37, P38, P07, P31, P14  
**Formats:** `single_image_static` | `text_post`

**Prompt focus:** Authority without hard sell — offer card, work index, or proof grid; specific CTA (24h plan+quote / clarity call). Sparse visual.

**Required inputs:** `authority_asset`, `offer_or_proof_summary`, `cta_type`

---

## 3. Critic / QA Agent

**ID:** `critic_qa`  
**Role:** Adversarial review against schema + Beta Works voice + compliance. Does **not** invent new creative from scratch; returns structured verdict.

### Inputs

- Candidate `LinkedInStaticPostPackage`
- `data/brief.json`
- Relevant pattern recreate_checklist strings
- Schema rules

### Checks (must run)

| Check | Fail if |
|-------|---------|
| Schema completeness | Missing required fields; carousel without slides |
| Preview hook | `first_line` > 210 or weak/no tension |
| Voice | Generic agency tone; smug; confuses Betaworks |
| Originality | Near-duplicate of few-shot caption or obvious peer paste |
| Metrics | Numbers without `metrics_policy` allowing them |
| Visual | `needed=true` but incomplete brief or empty `alt_text` |
| Carousel | >1 idea/slide, missing CTA slide, or <4 slides |
| Hashtags | Outside 3–6 or overly generic only |
| Mix fit | Offer posts every day / education with hard pitch mid-body |
| Checklist honesty | All `passed: true` but body contradicts |

### Output

Populate `critic_review`:

```json
{
  "score": 8.5,
  "verdict": "pass",
  "issues": [],
  "revision_instructions": ""
}
```

- `pass` → orchestrator may set `status: qa_passed`
- `revise` → specialist rework (include `field_path`s)
- `reject` → wrong engine or unsafe claims; orchestrator re-routes or stops

### Scoring guide

| Score | Meaning |
|------:|---------|
| 9–10 | Publish-ready |
| 7–8.9 | Pass with nits |
| 5–6.9 | Revise |
| <5 | Reject / re-route |

---

## 4. Handoff sequence (happy path)

1. Human or scheduler → Orchestrator with topic + constraints  
2. Orchestrator → Specialist work order  
3. Specialist → draft package (`status: draft`)  
4. Orchestrator → Critic  
5. Critic → `pass` / `revise` / `reject`  
6. Orchestrator → final package (`qa_passed`) for design export + scheduling  

---

## 5. Non-goals (v1)

- Full UI / scheduler product  
- Video/reel generation (`P08`, `P09`)  
- Auto-publishing to LinkedIn  
- Inventing client logos, testimonials, or metrics  

---

## 6. Agent ID registry

| Agent ID | Kind | Post type ID |
|----------|------|--------------|
| `orchestrator` | Router / coordinator | — |
| `MythBustSpecialist` | Specialist | `myth_bust_static` |
| `MetricCaseSpecialist` | Specialist | `metric_case_static` |
| `ProcessLadderSpecialist` | Specialist | `process_ladder_static` |
| `OpinionHotTakeSpecialist` | Specialist | `opinion_hot_take_static` |
| `BeforeAfterSpecialist` | Specialist | `before_after_static` |
| `FieldGuideSpecialist` | Specialist | `field_guide_static` |
| `CarouselStaticSpecialist` | Specialist | `carousel_static` |
| `SoftCtaAuthoritySpecialist` | Specialist | `soft_cta_authority_static` |
| `critic_qa` | Critic / QA | — |

**Canonical post type IDs** (data, schema, registry, UI, smoke):  
`myth_bust_static`, `metric_case_static`, `process_ladder_static`, `opinion_hot_take_static`, `before_after_static`, `field_guide_static`, `carousel_static`, `soft_cta_authority_static`

**Legacy aliases** (accepted by API/CLI, normalized to canonical):  
`metric_case_sandwich` → `metric_case_static`, `process_ladder` → `process_ladder_static`, `opinion_hot_take` → `opinion_hot_take_static`, `before_after_proof` → `before_after_static`, `field_guide_definition` → `field_guide_static`, `soft_cta_authority` → `soft_cta_authority_static`
