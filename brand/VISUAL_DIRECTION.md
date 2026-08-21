# Beta Works — Canonical LinkedIn Static Visual Direction

**Status:** Canonical art direction for all LinkedIn static / Canva `generate-design` creatives.  
**Reference:** [`reference-escape-architecture-trap.png`](./reference-escape-architecture-trap.png)  
**Aspect:** Square **1:1** (1080×1080) preferred; LinkedIn link/static **1200×627** also allowed when the package asks for it.

This is the look and feel every Factory Canva query must encode. Do **not** drift toward generic Canva templates, lime-on-black agency posters, or stock photos of people.

---

## Visual DNA (encode into every Canva `query`)

| Pillar | Direction |
|---|---|
| **Background** | Dark moody **navy → near-black** atmospheric field — not flat pure black, not a poster fill. Subtle depth, soft vignette, architectural shadow OK. |
| **Hero metaphor** | Abstract **glowing cyan/blue tangled lines** (chaos) converging into **one clean electric cyan beam** (clarity). Optional dark corridor / doorway / polished concrete plane the beam travels through. |
| **Typography** | **Bold white ALL-CAPS** headline, top-left, short & punchy (≤8 words). Smaller **cool-blue** supporting sentence bottom-left. High contrast. Lots of negative space on the text side. |
| **Mood** | Minimal, premium, thought-leadership. Quietly technical. Anti-theater. |
| **Brand** | Beta Works (AI / product studio) — **not** Betaworks VC. Every LinkedIn static must include the **official** logo (`logo-beta-works.png`: metallic B + BETA WORKS wordmark, black field, electric blue accents) as a **quiet corner mark** (bottom-right or top-right). Never dominate the composition. **Do not redraw / fake** the logo in Canva — leave clear corner space; Factory burns in the real asset with sharp after export. |

### Palette (LinkedIn static / Canva)

| Role | Hex | Use |
|---|---|---|
| Deep navy / black field | `#050A14` → `#0A0E1A` | Atmospheric background (primary for ads) |
| Surface depth | `#0F1524` | Subtle planes / corridor |
| Electric cyan beam | `#00D4FF` / `#5B8CFF` | Tangled lines → single clarity beam |
| Headline type | `#FFFFFF` | ALL-CAPS display |
| Support type | `#7EB8E8` / cool light blue | Bottom-left sentence |
| Accent lime (secondary) | `#E8FF47` | **UI / Factory chrome only** — do **not** force lime bars on every Canva ad |

### Composition recipe

1. **Text side (usually left):** generous negative space; headline top-left; support line bottom-left.
2. **Visual side (usually right / center-right):** chaos lines → beam → optional architectural aperture.
3. No cards, no pill clusters, no floating badges, no stock humans, no purple gradients, no lime-on-black “agency poster” clichés.

### Must include

- Clarity-from-chaos light metaphor (tangled cyan → single beam) **or** an equally abstract premium equivalent in the same DNA
- Bold white ALL-CAPS headline (exact post headline)
- Cool-blue supporting line when body exists
- Dark moody navy/black atmospheric depth
- Official Beta Works logo as a **small quiet corner mark** (metallic B + wordmark). Canva leaves clear corner space; Factory composites `brand/logo-beta-works.png` after export. Never invent a fake wordmark.

### Must avoid

- Flat pure-black + single lime accent bar as the whole idea
- Generic Canva templates / neon agency posters
- Stock photos of people, handshakes, laptop clichés
- Purple / indigo AI gradients, glow spam, emoji
- Dense UI mockups or fake dashboards
- Confusing Beta Works with Betaworks (VC)

---

## Official logo asset

| File | Role |
|---|---|
| [`logo-beta-works.png`](./logo-beta-works.png) | Official metallic B + BETA WORKS wordmark (black bg, electric blue accents). Source of truth for burn-in. |
| [`reference-escape-architecture-trap.png`](./reference-escape-architecture-trap.png) | Composition / DNA reference for the clarity-from-chaos look. |

**Pipeline:** Canva query asks for clear corner space + “do not redraw logo” → export PNG → `logoOverlay.ts` (sharp) composites `logo-beta-works.png` bottom-right (or top-right) with padding → publish. When Canva MCP supports `upload-asset-from-url` / brand kit with a public logo URL, attach the asset; otherwise always rely on sharp burn-in.

## Factory wiring

- Canva `generate-design.query` is built in `src/agents/images/canvaImageAgent.ts` (`buildCanvaPrompt`) and always appends this DNA + logo instructions.
- Logo burn-in: `src/agents/images/logoOverlay.ts` — wired from `imageOrchestrator.ts` on every generated PNG.
- Package defaults: `src/lib/hydrateLinkedInPackage.ts`, `src/types.ts` (`VisualBriefSchema`), specialists `_shared.ts`.
- Brand cues: `data/brief.json` → `brand_visual_cues`.
- Human prompts: `PROMPTS_LINKEDIN.md` (Canva brief + paste-ready example).

When regenerating a creative, match the **reference energy** first; copy second.
