import {
  formatBriefForPrompt,
  formatExamplesForPrompt,
  formatPatternsForPrompt,
} from "../../loaders/dataLoader.js";
import { generateStructured } from "../../llm.js";
import { getConfig } from "../../config.js";
import { hydrateLinkedInPackage } from "../../lib/hydrateLinkedInPackage.js";
import {
  LinkedInStaticPostPackageSchema,
  type LinkedInStaticPostPackage,
  type SpecialistContext,
} from "../../types.js";
import {
  DEFAULT_COLOR_DIRECTION,
  DEFAULT_COMPOSITION,
  DEFAULT_MUST_AVOID,
  DEFAULT_MUST_INCLUDE,
  DEFAULT_TYPOGRAPHY,
} from "../images/visualDirection.js";

export function estimateReadSeconds(caption: string): number {
  const words = caption.trim().split(/\s+/).filter(Boolean).length;
  return Math.max(5, Math.round((words / 200) * 60));
}

export function baseSystemPrompt(role: string): string {
  return [
    `You are the ${role} specialist agent inside Beta Works' LinkedIn Post Factory.`,
    "You create ORIGINAL LinkedIn static posts for Beta Works.",
    "Patterns are STRUCTURE inspiration only — never copy competitor captions, hooks, or claims.",
    "Never invent client metrics, logos, or awards. Anonymize or mark as illustrative if proof is missing.",
    "Match Beta Works voice from the brief (quietly fast, anti theater, outcomes over deliverables, British spelling).",
    "Return craft core only: hook, caption, firstComment, hashtags, cta (plain string), visualHeadline. The host hydrates media, visualBrief, publishDetails, and minute details.",
    "LinkedIn static suitability: scannable line breaks, strong first line, soft CTA, 2–4 niche hashtags, link preferably in first comment.",
  ].join(" ");
}

function fieldsBlock(ctx: SpecialistContext): string {
  const f = ctx.generatedFields;
  if (!f) {
    return [
      "## Canonical fields (use throughout caption, CTA, visual brief)",
      `topic: ${ctx.topic}`,
      `offer: ${ctx.inputs.offer ?? "(from brief CTA defaults)"}`,
      `audience: ${ctx.inputs.audience ?? ctx.brief.icp}`,
      `proof_metric: ${ctx.inputs.proofMetric ?? ctx.inputs.proof_metric ?? ctx.inputs.metrics?.[0] ?? "weeks, not quarters"}`,
      `cta_preference: ${ctx.inputs.ctaPreference ?? ctx.inputs.cta_preference ?? "soft"}`,
    ].join("\n");
  }
  return [
    "## Canonical fields (MUST use in hook, caption, CTA, visual brief, alt text)",
    `topic: ${f.topic}`,
    `offer: ${f.offer}`,
    `audience: ${f.audience}`,
    `proof_metric: ${f.proof_metric}`,
    `cta_preference: ${f.cta_preference}`,
    `source: ${f.source}`,
    "Weave offer, audience, proof_metric, and cta_preference into the post — do not leave them unused.",
  ].join("\n");
}

export function buildSpecialistPrompt(ctx: SpecialistContext, extras: string[]): string {
  const revisionBlock =
    ctx.priorPackage && ctx.criticNotes?.length
      ? [
          "",
          "## Prior draft (revise — do not ignore critic notes)",
          JSON.stringify(ctx.priorPackage, null, 2),
          "",
          "## Critic revision requests (must address concretely)",
          ...ctx.criticNotes.map((n, i) => `${i + 1}. ${n}`),
        ]
      : ["", "## Mode", ctx.loop === 1 ? "Create a strong first draft." : "Revise prior draft."];

  return [
    `## Post type\n${ctx.postType}`,
    `## Topic\n${ctx.topic}`,
    fieldsBlock(ctx),
    `## Loop\n${ctx.loop}`,
    ctx.outputFocus ? `## Output focus\n${ctx.outputFocus}` : "",
    `## Extra inputs\n${JSON.stringify(ctx.inputs, null, 2)}`,
    `## Beta Works brief\n${formatBriefForPrompt(ctx.brief)}`,
    `## Mapped patterns (structure only)\n${formatPatternsForPrompt(ctx.patterns)}`,
    `## Few-shot structure examples (REWRITE — never copy verbatim)\n${formatExamplesForPrompt(ctx.fewShots ?? [])}`,
    ...extras.map((e) => e),
    ...revisionBlock,
    "",
    "## Required craft core (JSON keys)",
    "Return ONLY: hook, caption, firstComment, hashtags (array of #tags), cta (plain string — never an object), visualHeadline.",
    "first line of caption ≤210 chars. British spelling. Prefer 3–6 niche hashtags with #.",
    "Do NOT return topic, patternIdsUsed, media, visualBrief, publishDetails, minuteDetails, brandVoiceNotes, originalityNotes, or qualityChecklist.",
  ]
    .filter(Boolean)
    .join("\n\n");
}

export async function runSpecialistLlm(
  ctx: SpecialistContext,
  role: string,
  extras: string[],
): Promise<LinkedInStaticPostPackage> {
  const patternIds = ctx.patterns.map((p) => p.id);
  const packageHydrate = {
    postType: ctx.postType,
    topic: ctx.topic,
    generatedFields: ctx.generatedFields,
    brief: ctx.brief,
    patternIds,
    inputs: ctx.inputs,
  };

  const { object } = await generateStructured({
    schema: LinkedInStaticPostPackageSchema,
    system: baseSystemPrompt(role),
    prompt: buildSpecialistPrompt(ctx, extras),
    cfg: getConfig({ dryRun: false }),
    packageHydrate,
  });

  // Safety net: re-hydrate in case provider skipped packageHydrate (e.g. AI SDK path).
  const hydrated = hydrateLinkedInPackage(object, packageHydrate);

  return {
    ...hydrated,
    postType: ctx.postType,
    topic: ctx.topic,
    generated_fields: ctx.generatedFields ?? hydrated.generated_fields,
    patternIdsUsed:
      hydrated.patternIdsUsed?.length > 0
        ? hydrated.patternIdsUsed
        : patternIds,
    publishDetails: {
      ...hydrated.publishDetails,
      characterCount: hydrated.caption.length,
      estimatedReadSeconds:
        hydrated.publishDetails.estimatedReadSeconds ||
        estimateReadSeconds(hydrated.caption),
    },
    audienceSegment:
      hydrated.audienceSegment ||
      ctx.generatedFields?.audience ||
      ctx.inputs.audience ||
      ctx.brief.icp,
  };
}

function publishableCtaFromPreference(
  ctaPref: string,
  offer: string,
  softDefault: string,
): string {
  const pref = ctaPref.trim();
  // Field-generator notes must never become the caption CTA line.
  if (
    /\bCTA\b/i.test(pref) ||
    /^soft\b/i.test(pref) ||
    /^hard\b/i.test(pref) ||
    /[\u2013\u2014-]/.test(pref)
  ) {
    return offer || softDefault;
  }
  if (pref.length > 8) return pref;
  return offer || softDefault;
}

export function mockPackage(
  ctx: SpecialistContext,
  opts: {
    hook: string;
    captionBody: string;
    visualConcept: string;
    format?: LinkedInStaticPostPackage["media"]["format"];
    slides?: LinkedInStaticPostPackage["carouselSlides"];
  },
): LinkedInStaticPostPackage {
  const fields = ctx.generatedFields;
  const offer =
    fields?.offer ||
    (ctx.inputs.offer as string | undefined) ||
    ctx.brief.ctaDefaults[1] ||
    ctx.brief.ctaDefaults[0] ||
    "Ask for a 24h plan + rough quote";
  const audience =
    fields?.audience || ctx.inputs.audience || ctx.brief.icp;
  const proof =
    fields?.proof_metric ||
    (ctx.inputs.proofMetric as string | undefined) ||
    (ctx.inputs.proof_metric as string | undefined) ||
    ctx.inputs.metrics?.[0] ||
    "weeks, not quarters";
  const ctaPref =
    fields?.cta_preference ||
    ctx.inputs.ctaPreference ||
    (ctx.inputs.cta_preference as string | undefined) ||
    "soft";
  const softDefault =
    ctx.brief.ctaDefaults[0] ||
    "Reply with where you're stuck — we'll send a 24h plan.";
  const cta = publishableCtaFromPreference(String(ctaPref), offer, softDefault);
  const patternBeat = ctx.patterns[0]
    ? (() => {
        const pat = ctx.patterns[0] as {
          id?: string;
          title?: string;
          structure?: string;
          notes?: string;
        };
        const hint =
          (typeof pat.structure === "string" && pat.structure.trim()) ||
          (typeof pat.notes === "string" && pat.notes.trim()) ||
          (typeof pat.title === "string" && pat.title.trim()) ||
          "";
        if (!hint) return "";
        const short = hint.replace(/\s+/g, " ").slice(0, 160);
        return `Structure beat (${pat.id ?? "pattern"}): ${short}`;
      })()
    : "";
  const caption = [
    opts.hook,
    "",
    opts.captionBody,
    "",
    ...(patternBeat ? [patternBeat, ""] : []),
    `${audience} usually care about tempo, not theatre. Our bar: ${proof}.`,
    "",
    cta,
  ].join("\n");
  const linkPlacement =
    ctx.inputs.linkUrl || opts.format === "carousel_pdf"
      ? "first_comment"
      : "none";
  const generated_fields = fields ?? {
    topic: ctx.topic,
    offer,
    audience,
    proof_metric: proof,
    cta_preference: ctaPref,
    source: "ai" as const,
  };

  return {
    postType: ctx.postType,
    topic: ctx.topic,
    generated_fields,
    patternIdsUsed: ctx.patterns.map((p) => p.id),
    hook: opts.hook.slice(0, 210),
    caption,
    firstComment: ctx.inputs.linkUrl
      ? `Field notes / link: ${ctx.inputs.linkUrl}`
      : `Offer: ${offer}. Want the checklist we use internally? Comment 'send'.`,
    hashtags: ["#ProductStudio", "#DigitalProduct", "#BuildInPublic", "#Shopify"],
    cta: {
      inPost: cta,
      firstComment: "Comment 'send' for the notes",
      softVsHard: ctaPref.toLowerCase().includes("hard") ? "hard" : "soft",
    },
    media: {
      format: opts.format ?? "single_image",
      aspectRatio: opts.format === "carousel_pdf" ? "4:5" : "1:1",
      recommendedSizePx:
        opts.format === "carousel_pdf" ? "1080x1350" : "1080x1080",
      fileType: opts.format === "carousel_pdf" ? "PDF" : "PNG/JPG",
      safeMarginNotes: "Keep key text inside 80px safe margins",
    },
    visualBrief: {
      concept: `${opts.visualConcept}. Audience: ${audience}. Proof: ${proof}. Offer: ${offer}.`,
      composition: DEFAULT_COMPOSITION,
      typography: DEFAULT_TYPOGRAPHY,
      colorDirection: DEFAULT_COLOR_DIRECTION,
      mustInclude: [...DEFAULT_MUST_INCLUDE, `Proof cue: ${proof}`],
      mustAvoid: [...DEFAULT_MUST_AVOID],
      altText: `${opts.hook} — for ${audience}; proof ${proof}. Beta Works LinkedIn static: dark navy, cyan clarity beam, white ALL-CAPS headline.`,
    },
    carouselSlides: opts.slides,
    publishDetails: {
      suggestedDayparts: ["Tue 09:00–11:00", "Thu 08:30–10:30"],
      timezoneHint: "Audience-local; default Asia/Karachi + UTC for global peers",
      employeeAmplificationNote:
        ctx.brief.linkedinDefaults.employeeAmplification,
      linkPlacement,
      linkUrl: ctx.inputs.linkUrl,
      mentionSuggestions: [],
      accessibilityChecklist: [
        "Alt text filled",
        "Contrast AA+",
        "No text-only meaning in image without caption duplicate",
      ],
      characterCount: caption.length,
      estimatedReadSeconds: estimateReadSeconds(caption),
    },
    brandVoiceNotes: [
      "Quietly confident; operator vernacular",
      "British spelling",
      "Anti agency theater without ranting",
    ],
    originalityNotes: [
      "Local template engine — structure from mapped patterns / few-shots (no LLM key)",
      "Preview/draft only — set LLM_PROVIDER=cursor + CURSOR_API_KEY (or OPENAI_API_KEY / ANTHROPIC_API_KEY) for craft copy before live publish",
      `Fields source: ${generated_fields.source}`,
      ctx.patterns[0]
        ? `Pattern scaffold: ${ctx.patterns[0].id}${
            "title" in ctx.patterns[0] && (ctx.patterns[0] as { title?: string }).title
              ? ` (${String((ctx.patterns[0] as { title?: string }).title)})`
              : ""
          }`
        : "No pattern IDs mapped",
    ],
    minuteDetails: {
      lineBreaksStrategy: "Short paragraphs; blank line between beats; hook alone on line 1",
      emojiPolicy: "0–1 max; prefer none",
      punctuationStyle: "Em dashes sparingly; periods over exclamation marks",
      spellingLocale: "en-GB",
      followUpCommentIdeas: [
        "Share one craft detail from the build",
        "Ask founders what they'd cut from their current stack",
      ],
    },
    qualityChecklist: [
      { item: "Hook ≤ 210 chars for preview", passed: opts.hook.length <= 210 },
      { item: "Hashtags 3–6", passed: true },
      { item: "Visual brief complete", passed: true },
      { item: "Alt text present", passed: true },
      { item: "CTA present", passed: Boolean(cta) },
      { item: "Canonical fields applied", passed: true },
      {
        item: "Pattern IDs attached",
        passed: ctx.patterns.length > 0,
      },
    ],
    complianceNotes:
      "Original draft; structure inspiration only — do not paste competitor captions.",
    audienceSegment: audience,
    suggestedPostingWindow: "Tue 09:00–11:00 or Thu 08:30–10:30 (audience-local)",
  };
}
