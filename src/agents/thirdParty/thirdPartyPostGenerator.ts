/**
 * ThirdPartyPostGenerator — Ayrshare-backed copy agent.
 *
 * Input: postType + generated_fields + brief (+ optional critic revision notes)
 * Output: LinkedInStaticPostPackage (mapped from Ayrshare post text)
 */

import { formatBriefForPrompt } from "../../loaders/dataLoader.js";
import { estimateReadSeconds, mockPackage } from "../specialists/_shared.js";
import {
  ayrshareGeneratePost,
  type AyrshareGenerateResult,
} from "./ayrshareClient.js";
import type {
  BrandBrief,
  GeneratedFields,
  GenerateInputs,
  LinkedInStaticPostPackage,
  PatternEntry,
  PostType,
  SpecialistContext,
} from "../../types.js";
import {
  DEFAULT_COLOR_DIRECTION,
  DEFAULT_COMPOSITION,
  DEFAULT_MUST_AVOID,
  DEFAULT_MUST_INCLUDE,
  DEFAULT_TYPOGRAPHY,
} from "../images/visualDirection.js";

export const THIRD_PARTY_AGENT = "ThirdPartyPostGenerator (Ayrshare)";

export interface ThirdPartyGenerateArgs {
  postType: PostType;
  topic: string;
  generatedFields: GeneratedFields;
  brief: BrandBrief;
  inputs?: GenerateInputs;
  patterns?: PatternEntry[];
  outputFocus?: string;
  priorPackage?: LinkedInStaticPostPackage;
  criticNotes?: string[];
  loop?: number;
  dryRun: boolean;
}

function extractHashtags(text: string): string[] {
  const matches = text.match(/#[A-Za-z0-9_]+/g) ?? [];
  const unique = [...new Set(matches.map((h) => h.trim()))];
  return unique.slice(0, 6);
}

function stripHashtags(text: string): string {
  return text
    .replace(/#[A-Za-z0-9_]+/g, "")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function firstLine(text: string): string {
  const line = text.split(/\n/).map((l) => l.trim()).find(Boolean) ?? text;
  return line.slice(0, 210);
}

function guessCta(caption: string, fields: GeneratedFields): string {
  const lines = caption
    .split(/\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const last = lines[lines.length - 1] ?? fields.cta_preference;
  if (last.length > 8 && last.length < 180) return last;
  return fields.cta_preference || "Start a project";
}

function buildAyrsharePrompt(args: ThirdPartyGenerateArgs): string {
  const f = args.generatedFields;
  const revision =
    args.priorPackage && args.criticNotes?.length
      ? [
          "",
          "Revise this prior draft (keep Beta Works voice; do not invent metrics):",
          args.priorPackage.caption,
          "",
          "Revision requirements:",
          ...args.criticNotes.map((n, i) => `${i + 1}. ${n}`),
        ].join("\n")
      : "";

  return [
    "Write an original LinkedIn static post for Beta Works (British spelling).",
    "Quietly confident operator voice. Anti agency theatre. Outcomes over deliverables.",
    "Never invent client metrics. Soft CTA. Preview-aware first line (≤210 chars).",
    "Use short paragraphs and blank lines between beats. 3–6 niche hashtags at the end.",
    "Do not mention Betaworks VC.",
    "",
    `Post type / pattern: ${args.postType}`,
    args.outputFocus ? `Output focus: ${args.outputFocus}` : "",
    `Topic: ${args.topic}`,
    `Offer: ${f.offer}`,
    `Audience: ${f.audience}`,
    `Proof metric (use carefully, no fabrication): ${f.proof_metric}`,
    `CTA preference: ${f.cta_preference}`,
    args.inputs?.extraContext
      ? `Extra context: ${String(args.inputs.extraContext)}`
      : "",
    args.inputs?.lane ? `Lane: ${String(args.inputs.lane)}` : "",
    "",
    "Brand brief (voice / positioning):",
    formatBriefForPrompt(args.brief).slice(0, 2500),
    revision,
  ]
    .filter(Boolean)
    .join("\n");
}

/**
 * Map Ayrshare post text into our publish package shape.
 */
export function mapAyrshareToPackage(
  args: ThirdPartyGenerateArgs,
  generated: AyrshareGenerateResult,
): LinkedInStaticPostPackage {
  const captionRaw = generated.post.trim();
  const hashtags = extractHashtags(captionRaw);
  const caption =
    hashtags.length >= 3
      ? captionRaw
      : [
          stripHashtags(captionRaw),
          "",
          ["#ProductStudio", "#DigitalProduct", "#Shopify", "#BuildInPublic"]
            .slice(0, 4)
            .join(" "),
        ].join("\n");
  const finalHashtags =
    extractHashtags(caption).length >= 3
      ? extractHashtags(caption)
      : ["#ProductStudio", "#DigitalProduct", "#Shopify", "#BuildInPublic"];

  const hook = firstLine(stripHashtags(caption));
  const cta = guessCta(stripHashtags(caption), args.generatedFields);
  const softVsHard = args.generatedFields.cta_preference
    .toLowerCase()
    .includes("hard")
    ? ("hard" as const)
    : ("soft" as const);

  const isCarousel = args.postType === "carousel_static";
  const format = isCarousel
    ? ("carousel_pdf" as const)
    : ("single_image" as const);

  return {
    postType: args.postType,
    topic: args.topic,
    generated_fields: args.generatedFields,
    patternIdsUsed: (args.patterns ?? []).map((p) => p.id).slice(0, 6),
    hook,
    caption,
    firstComment: args.inputs?.linkUrl
      ? `Field notes / link: ${args.inputs.linkUrl}`
      : `Offer: ${args.generatedFields.offer}. Want the checklist? Comment 'send'.`,
    hashtags: finalHashtags,
    cta: {
      inPost: cta,
      firstComment: "Comment 'send' for the notes",
      softVsHard,
    },
    media: {
      format,
      aspectRatio: isCarousel ? "4:5" : "1:1",
      recommendedSizePx: isCarousel ? "1080x1350" : "1080x1080",
      fileType: isCarousel ? "PDF" : "PNG/JPG",
      safeMarginNotes: "Keep key text inside 80px safe margins",
    },
    visualBrief: {
      concept: `${hook}. Audience: ${args.generatedFields.audience}. Proof: ${args.generatedFields.proof_metric}.`,
      composition: DEFAULT_COMPOSITION,
      typography: DEFAULT_TYPOGRAPHY,
      colorDirection: DEFAULT_COLOR_DIRECTION,
      mustInclude: [
        ...DEFAULT_MUST_INCLUDE,
        `Proof cue: ${args.generatedFields.proof_metric}`,
      ],
      mustAvoid: [...DEFAULT_MUST_AVOID],
      altText: `${hook} — for ${args.generatedFields.audience}. Beta Works LinkedIn static: dark navy, cyan clarity beam, white ALL-CAPS headline.`,
    },
    carouselSlides: isCarousel
      ? [
          {
            slideNumber: 1,
            headline: hook.slice(0, 60),
            body: args.generatedFields.topic,
            visualNote: "Cover slide — high contrast type",
          },
          {
            slideNumber: 2,
            headline: "The offer",
            body: args.generatedFields.offer,
            visualNote: "Single idea, large type",
          },
          {
            slideNumber: 3,
            headline: "Who it's for",
            body: args.generatedFields.audience,
            visualNote: "Audience strip",
          },
          {
            slideNumber: 4,
            headline: "Proof",
            body: args.generatedFields.proof_metric,
            visualNote: "Metric tile",
          },
          {
            slideNumber: 5,
            headline: "Next step",
            body: args.generatedFields.cta_preference,
            visualNote: "Soft CTA close",
          },
        ]
      : undefined,
    publishDetails: {
      suggestedDayparts: ["Tue 09:00–11:00", "Thu 08:30–10:30"],
      timezoneHint: "Audience-local; default Asia/Karachi + UTC",
      employeeAmplificationNote:
        args.brief.linkedinDefaults.employeeAmplification,
      linkPlacement: args.inputs?.linkUrl ? "first_comment" : "none",
      linkUrl: args.inputs?.linkUrl,
      mentionSuggestions: [],
      accessibilityChecklist: [
        "Alt text filled",
        "Contrast AA+",
        "Meaning not image-only",
      ],
      characterCount: caption.length,
      estimatedReadSeconds: estimateReadSeconds(caption),
    },
    brandVoiceNotes: [
      "Mapped from Ayrshare generate; Beta Works brief was in the prompt",
      "British spelling preferred",
    ],
    originalityNotes: [
      generated.mock
        ? "DRY_RUN / mock Ayrshare response — not live API copy"
        : "Generated via Ayrshare /api/generate/post",
      "Structure inspired by post type; do not paste peer captions",
    ],
    minuteDetails: {
      lineBreaksStrategy:
        "Short paragraphs; blank line between beats; hook alone on line 1",
      emojiPolicy: "Prefer none or minimal",
      punctuationStyle: "Periods over exclamation marks",
      spellingLocale: "en-GB",
      followUpCommentIdeas: [
        "Share one craft detail from a recent ship",
        "Ask what founders would cut from their stack",
      ],
    },
    qualityChecklist: [
      { item: "Hook ≤ 210 chars", passed: hook.length <= 210 },
      {
        item: "Hashtags 3–6",
        passed: finalHashtags.length >= 3 && finalHashtags.length <= 6,
      },
      { item: "Caption present", passed: caption.length > 40 },
      { item: "Canonical fields applied", passed: true },
      {
        item: "Ayrshare source",
        passed: true,
        note: generated.mock ? "mock" : "live",
      },
    ],
    complianceNotes:
      "Third-party (Ayrshare) draft mapped into linkedin_static_post package.",
    audienceSegment: args.generatedFields.audience,
    suggestedPostingWindow: "Tue 09:00–11:00 or Thu 08:30–10:30 (audience-local)",
  };
}

/**
 * Generate a LinkedIn package via Ayrshare (or DRY_RUN mock).
 */
export async function generateThirdPartyPost(
  args: ThirdPartyGenerateArgs,
): Promise<LinkedInStaticPostPackage> {
  // Pure DRY_RUN without keys: prefer local mockPackage shape for smoke stability,
  // but still go through Ayrshare client mock so the integration path is exercised.
  const prompt = buildAyrsharePrompt(args);
  const generated = await ayrshareGeneratePost(
    {
      text: prompt,
      hashtags: true,
      emojis: false,
      twitter: false,
    },
    { dryRun: args.dryRun },
  );

  if (args.dryRun && !generated.post) {
    const ctx: SpecialistContext = {
      postType: args.postType,
      topic: args.topic,
      inputs: args.inputs ?? {},
      generatedFields: args.generatedFields,
      brief: args.brief,
      patterns: args.patterns ?? [],
      loop: args.loop ?? 1,
      dryRun: true,
    };
    return mockPackage(ctx, {
      hook: `${args.topic} — without the agency theatre.`,
      captionBody: `Built for ${args.generatedFields.audience}. Offer: ${args.generatedFields.offer}. Proof cue: ${args.generatedFields.proof_metric}.`,
      visualConcept: "Third-party mock fallback visual",
      format:
        args.postType === "carousel_static" ? "carousel_pdf" : "single_image",
    });
  }

  return mapAyrshareToPackage(args, generated);
}

/** SpecialistAgent-compatible adapter for critique loops. */
export function createThirdPartySpecialist(patternIds: string[] = []) {
  return {
    postType: "myth_bust_static" as PostType, // overwritten per run by orchestrator
    patternIds,
    description: THIRD_PARTY_AGENT,
    async generate(ctx: SpecialistContext): Promise<LinkedInStaticPostPackage> {
      return generateThirdPartyPost({
        postType: ctx.postType,
        topic: ctx.topic,
        generatedFields: ctx.generatedFields ?? {
          topic: ctx.topic,
          offer: String(ctx.inputs.offer ?? ctx.brief.ctaDefaults[0] ?? "Start a project"),
          audience: ctx.inputs.audience ?? ctx.brief.icp,
          proof_metric:
            (ctx.inputs.proofMetric as string | undefined) ||
            (ctx.inputs.proof_metric as string | undefined) ||
            "weeks, not quarters",
          cta_preference:
            ctx.inputs.ctaPreference ||
            (ctx.inputs.cta_preference as string | undefined) ||
            "soft",
          source: "ai",
        },
        brief: ctx.brief,
        inputs: ctx.inputs,
        patterns: ctx.patterns,
        outputFocus: ctx.outputFocus,
        priorPackage: ctx.priorPackage,
        criticNotes: ctx.criticNotes,
        loop: ctx.loop,
        dryRun: ctx.dryRun,
      });
    },
  };
}
