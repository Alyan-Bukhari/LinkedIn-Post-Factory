import type {
  BrandBrief,
  CarouselSlide,
  GeneratedImageRole,
  LinkedInStaticPostPackage,
} from "../../types.js";
import { canvaVisualDnaBlock } from "./visualDirection.js";

export interface ImagePromptJob {
  index: number;
  role: GeneratedImageRole;
  slide_index?: number;
  headlineHint: string;
  bodyHint?: string;
  visualNote?: string;
}

const ORIGINALITY_GUARD =
  "Original Beta Works creative only. Never recreate or closely mimic competitor LinkedIn creatives, peer screenshots, or known agency templates. No Betaworks VC branding.";

export function brandColorBlock(brief: BrandBrief): string {
  const bg = brief.visualCues?.primaryBg ?? "#050A14";
  const text = brief.visualCues?.text ?? "#FFFFFF";
  const aesthetic =
    brief.visualCues?.aesthetic ??
    "Premium thought-leadership: dark moody navy/black; cyan clarity beam; white ALL-CAPS; cool-blue support";
  return [
    `Brand: ${brief.brand.name}`,
    `Palette: deep navy bg ${bg}, white headline ${text}, electric cyan beam #00D4FF (lime #E8FF47 UI-secondary only)`,
    `Aesthetic: ${aesthetic}`,
    `Voice cues: ${brief.voice.phrases.slice(0, 4).join("; ")}`,
  ].join(". ");
}

export function buildImagePrompt(opts: {
  pkg: LinkedInStaticPostPackage;
  brief: BrandBrief;
  job: ImagePromptJob;
  refinementNotes?: string[];
}): string {
  const { pkg, brief, job, refinementNotes } = opts;
  const vb = pkg.visualBrief;
  const fields = pkg.generated_fields;
  const parts = [
    `LinkedIn static graphic for ${brief.brand.name}.`,
    brandColorBlock(brief),
    `Post type: ${pkg.postType}. Topic: ${fields?.topic ?? pkg.topic}.`,
    fields
      ? [
          `Canonical fields — embed in slide text / visual hierarchy where appropriate:`,
          `offer: ${fields.offer};`,
          `audience: ${fields.audience};`,
          `proof_metric: ${fields.proof_metric};`,
          `cta_preference: ${fields.cta_preference}.`,
        ].join(" ")
      : "",
    `Concept: ${vb.concept}`,
    `Composition: ${vb.composition}. Enforce visual layering: background plane → content card/headline block → accent geometry → logo space.`,
    `Typography: ${vb.typography}`,
    `Color direction: ${vb.colorDirection}`,
    `Must include: ${vb.mustInclude.join("; ")}; layered hierarchy; accent shape; logo space`,
    fields
      ? `On-image cues when space allows: proof "${fields.proof_metric}"; soft offer hint; audience-aware framing.`
      : "",
    `Must avoid: ${[...vb.mustAvoid, "stock handshake photos", "purple gradient clichés", "emoji spam"].join("; ")}`,
    `Role: ${job.role}${job.slide_index ? ` (slide ${job.slide_index})` : ""}.`,
    `On-image headline (exact ALL-CAPS, ≤8 words — MUST derive from THIS caption, never generic Before/After labels): ${job.headlineHint}`,
  ].filter(Boolean);

  if (job.bodyHint) {
    parts.push(`Supporting line (cool-blue, bottom-left): ${job.bodyHint}`);
  }
  if (job.visualNote) {
    parts.push(`Slide/visual note: ${job.visualNote}`);
  }

  parts.push(
    `CAPTION REFERENCE (illustrate this idea visually — not a blank typographic card): Hook="${pkg.hook.slice(0, 160)}"; Topic="${(fields?.topic ?? pkg.topic).slice(0, 120)}"`,
    canvaVisualDnaBlock({
      primaryBg: brief.visualCues?.primaryBg,
      text: brief.visualCues?.text,
    }).replace(/\n/g, " "),
    "LAYERED graphic with DEPTH (forbidden: flat solid fill + yellow bar + one line of text): (1) dark moody navy atmospheric field with vignette, (2) bold white ALL-CAPS headline top-left from the caption, (3) cyan tangled lines → single clean beam (clarity from chaos) metaphor matching the post idea, (4) optional architectural corridor the beam enters, (5) cool-blue support line from the caption + quiet logo corner.",
    "Professional LinkedIn thought-leadership graphic matching brand/reference-escape-architecture-trap.png depth. High contrast. No watermarks, no fake logos, no lime-on-black agency poster, no 'Before — messy state' placeholder text.",
    ORIGINALITY_GUARD,
  );

  if (refinementNotes?.length) {
    parts.push(
      `Critic refinements to apply: ${refinementNotes.join(" | ")}`,
    );
  }

  return parts.join(" ");
}

/**
 * Punchy on-image headline from caption (≤8 words, ALL CAPS).
 * Never return generic placeholders like "Before — messy state".
 */
export function punchyOnImageHeadline(
  source: string,
  fallback = "SHIP OUTCOMES NOT THEATRE",
): string {
  const cleaned = source
    .replace(/["“”]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!cleaned) return fallback;
  const words = cleaned.split(" ").filter(Boolean);
  const slice = words.slice(0, 8).join(" ");
  const upper = slice.toUpperCase().replace(/[^A-Z0-9\s\-–—']/g, "");
  return upper.trim() || fallback;
}

/** Cool-blue support line from body/topic — sentence case, ≤18 words. */
export function supportLineFromCopy(source: string, maxWords = 16): string {
  const cleaned = source.replace(/\s+/g, " ").trim();
  if (!cleaned) return "";
  const words = cleaned.split(" ").filter(Boolean).slice(0, maxWords);
  let line = words.join(" ");
  if (!/[.!?]$/.test(line)) line = `${line}.`;
  return line;
}

export function planImageJobs(pkg: LinkedInStaticPostPackage): ImagePromptJob[] {
  const slides = pkg.carouselSlides ?? [];
  const captionLines = pkg.caption
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);
  const captionSupport = supportLineFromCopy(
    captionLines[1] ??
      captionLines[0] ??
      pkg.topic ??
      pkg.visualBrief.concept ??
      "",
  );

  if (pkg.postType === "carousel_static" || slides.length >= 3) {
    const list = slides.length
      ? slides
      : ([
          {
            slideNumber: 1,
            headline: pkg.hook,
            body: pkg.topic,
            visualNote: pkg.visualBrief.composition,
          },
        ] satisfies CarouselSlide[]);

    return list.map((slide, i) => ({
      index: i + 1,
      role: "carousel_slide" as const,
      slide_index: slide.slideNumber ?? i + 1,
      headlineHint: punchyOnImageHeadline(slide.headline || pkg.hook),
      bodyHint: supportLineFromCopy(slide.body || captionSupport || pkg.topic),
      visualNote:
        slide.visualNote ||
        "Clarity-from-chaos cyan beam; caption-specific metaphor; deep navy atmosphere — not flat text card",
    }));
  }

  if (pkg.postType === "before_after_static") {
    // One primary deep visual that references the FULL caption — not two flat
    // "Before/After" label cards. Optional second frame uses after energy.
    const beforeHeadline = punchyOnImageHeadline(
      pkg.hook || pkg.topic,
      "ESCAPE THE THEATRE TRAP",
    );
    const afterHeadline = punchyOnImageHeadline(
      pkg.cta?.inPost || pkg.topic || pkg.hook,
      "SHOW THE LIVE CRAFT",
    );
    return [
      {
        index: 1,
        role: "primary",
        headlineHint: beforeHeadline,
        bodyHint:
          captionSupport ||
          supportLineFromCopy(
            "Theatre-heavy reviews die. Live craft sticks. Senior design + eng, one team.",
          ),
        visualNote:
          "PRIMARY feed graphic must illustrate THIS caption: chaotic tangled cyan filaments (messy launch theatre) converging into one clean beam entering an architectural corridor (live sticky craft). Deep moody navy depth. Headline from the post — never generic Before/After labels.",
      },
      {
        index: 2,
        role: "after",
        headlineHint: afterHeadline,
        bodyHint: supportLineFromCopy(
          captionLines.slice(-2).join(" ") || captionSupport,
        ),
        visualNote:
          "Clarity side of the same metaphor: single clean cyan beam, resolved architecture, quietly fast — still caption-specific, not a blank 'After' label.",
      },
    ];
  }

  // Single primary graphic — headline from hook, support from body/topic.
  return [
    {
      index: 1,
      role: "primary",
      headlineHint: punchyOnImageHeadline(pkg.hook),
      bodyHint: captionSupport || supportLineFromCopy(pkg.topic),
      visualNote:
        pkg.visualBrief.composition ||
        "Caption-referenced metaphor + clarity-from-chaos cyan beam on deep navy — premium thought-leadership depth",
    },
  ];
}
