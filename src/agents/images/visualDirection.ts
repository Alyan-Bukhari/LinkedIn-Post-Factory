/**
 * Canonical LinkedIn static / Canva visual DNA for Beta Works.
 * Source of truth for humans: brand/VISUAL_DIRECTION.md
 * Reference: brand/reference-escape-architecture-trap.png
 * Official logo: brand/logo-beta-works.png (sharp burn-in after Canva export)
 */

export const LINKEDIN_VISUAL_REFERENCE =
  "brand/reference-escape-architecture-trap.png";

/** Official Beta Works logo asset (metallic B + wordmark). */
export const OFFICIAL_LOGO_ASSET = "brand/logo-beta-works.png";

/** Default composition for hydrated visualBriefs. */
export const DEFAULT_COMPOSITION =
  "Square 1:1 premium thought-leadership frame: dark moody navy/black atmospheric field (not flat pure black); left side generous negative space with bold white ALL-CAPS headline top-left and cool-blue supporting sentence bottom-left; right/center abstract glowing cyan/blue tangled lines converging into one clean electric cyan beam (clarity from chaos); optional dark architectural corridor/doorway the beam enters; clear quiet corner for official Beta Works logo mark (do not redraw logo)";

/** Default typography for hydrated visualBriefs. */
export const DEFAULT_TYPOGRAPHY =
  "Bold white ALL-CAPS grotesque/neo-grotesk headline top-left (≤8 words); smaller cool-blue mixed-case support line bottom-left; high contrast; lots of negative space on the text side";

/** Default color direction for Canva / LinkedIn statics (lime is UI-secondary only). */
export const DEFAULT_COLOR_DIRECTION =
  "Deep navy/black atmospheric field #050A14–#0A0E1A; electric cyan/blue beam and tangled light #00D4FF / #5B8CFF; pure white #FFFFFF headline type; cool light-blue support type; acid lime #E8FF47 secondary for product UI only — do not force lime onto every Canva ad";

export const DEFAULT_MUST_INCLUDE = [
  "Clarity-from-chaos cyan light metaphor (tangled lines → single clean beam) or equal abstract premium equivalent",
  "Bold white ALL-CAPS headline top-left",
  "Cool-blue supporting sentence bottom-left when body exists",
  "Dark moody navy/black depth (not flat poster black)",
  "Clear quiet corner space for official Beta Works logo (metallic B + wordmark) — Factory burns in brand/logo-beta-works.png",
] as const;

export const DEFAULT_MUST_AVOID = [
  "Flat pure-black + lime accent bar as the whole idea",
  "Generic Canva templates / neon agency posters",
  "Stock photos of people or handshakes",
  "Purple gradient clichés / glow spam",
  "Betaworks VC confusion",
  "Redrawing / faking the Beta Works logo or wordmark in Canva",
] as const;

/**
 * Logo usage block for every Canva generate-design query.
 * Instructs Canva to leave corner space; Factory composites the real asset.
 */
export function canvaLogoUsageBlock(): string {
  return [
    "OFFICIAL LOGO (required corner mark — do NOT invent a fake logo):",
    "- Leave a clear quiet corner (prefer bottom-right, else top-right) with ~12–16% of the short edge free of type/beams for the official BETA WORKS logo.",
    "- Logo identity: metallic chrome B icon + BETA WORKS wordmark, black field, electric blue accents (brand/logo-beta-works.png).",
    "- Do NOT redraw, approximate, or typeset a fake Beta Works logo/wordmark in Canva.",
    "- When Canva MCP has the logo via asset upload / brand kit, place that asset as a small quiet corner mark; otherwise leave empty corner space — Post Factory composites the official PNG with sharp after export.",
  ].join("\n");
}

/**
 * Block appended to every Canva generate-design `query`.
 * Keeps Cursor-written prompts locked to the reference creative DNA.
 */
export function canvaVisualDnaBlock(opts?: {
  primaryBg?: string;
  text?: string;
  beam?: string;
  supportType?: string;
  limeUiOnly?: string;
}): string {
  const bg = opts?.primaryBg ?? "#050A14";
  const text = opts?.text ?? "#FFFFFF";
  const beam = opts?.beam ?? "#00D4FF";
  const support = opts?.supportType ?? "#7EB8E8";
  const lime = opts?.limeUiOnly ?? "#E8FF47";

  return [
    "CANONICAL VISUAL DNA (match brand/reference-escape-architecture-trap.png — premium thought-leadership, not a template):",
    `- Dark moody navy/black atmospheric background (~${bg}), subtle depth/vignette — NOT flat pure black poster fill.`,
    `- Abstract glowing cyan/blue tangled lines converging into ONE clean electric cyan beam (~${beam}) — “clarity from chaos.” Optional dark architectural corridor/doorway the beam travels through.`,
    `- Bold white ALL-CAPS headline top-left (~${text}); smaller cool-blue supporting sentence bottom-left (~${support}); generous negative space on the text side.`,
    `- Minimal, premium, high-contrast. Square 1:1 or LinkedIn-ready.`,
    `- Acid lime (${lime}) is UI/secondary only — do NOT force lime bars or lime-on-black agency poster looks.`,
    "- Avoid: generic Canva templates, stock people/handshakes, purple AI gradients, neon agency posters, Betaworks VC branding, fake/redrawn logos.",
    canvaLogoUsageBlock(),
  ].join("\n");
}

/**
 * Ready-to-paste Canva generate-design query for the headless/Shopify myth post.
 * Matches the reference creative energy with that post's copy.
 */
export const EXAMPLE_CANVA_QUERY_HEADLESS_MYTH = [
  "Create a professional LinkedIn square graphic (1080×1080) for Beta Works (senior digital product studio — not Betaworks VC).",
  'Headline on image (exact, ALL-CAPS white, top-left): "ESCAPE THE ARCHITECTURE TRAP"',
  'Supporting line (cool light-blue, bottom-left): "Shopify 2.0 themes ship in weeks. Headless rebuilds often freeze growth for months."',
  "CANONICAL VISUAL DNA (match brand/reference-escape-architecture-trap.png):",
  "- Dark moody navy/black atmospheric background (#050A14–#0A0E1A) with subtle depth — not flat pure black.",
  "- Left/center: abstract glowing cyan/blue (#00D4FF / #5B8CFF) tangled filament lines converging into one intense clean horizontal electric cyan beam (clarity from chaos).",
  "- Right: optional dark minimal architectural corridor or doorway of polished concrete/stone that the beam enters.",
  "- Bold white ALL-CAPS neo-grotesk headline top-left; smaller cool-blue mixed-case support bottom-left; lots of negative space on the text side.",
  "- Minimal, premium thought-leadership. High contrast. No cards, badges, or clutter.",
  canvaLogoUsageBlock(),
  "Avoid: lime-on-black agency posters, generic Canva templates, stock photos of people, purple gradients, neon glow spam, Betaworks VC confusion, fake logos.",
  "Topic: myth that serious ecommerce must go headless — theme vs headless decision clarity.",
].join("\n");
