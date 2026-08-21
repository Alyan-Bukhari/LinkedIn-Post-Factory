import { z } from "zod";
import { toStringField } from "./coerceStringField.js";
import type {
  BrandBrief,
  GenerateInputs,
  GeneratedFields,
  LinkedInStaticPostPackage,
  PostType,
} from "../types.js";
import { LinkedInStaticPostPackageSchema, PostTypeSchema } from "../types.js";
import {
  DEFAULT_COLOR_DIRECTION,
  DEFAULT_COMPOSITION,
  DEFAULT_MUST_AVOID,
  DEFAULT_MUST_INCLUDE,
  DEFAULT_TYPOGRAPHY,
} from "../agents/images/visualDirection.js";

/**
 * Minimal craft fields Cursor / LLMs are asked to produce.
 * Everything else is filled by `hydrateLinkedInPackage`.
 */
export const CursorCraftCoreSchema = z
  .object({
    hook: z.preprocess((v) => toStringField(v) ?? "", z.string().min(1)),
    caption: z.preprocess((v) => toStringField(v), z.string().optional()),
    body: z.preprocess((v) => toStringField(v), z.string().optional()),
    firstComment: z.preprocess((v) => toStringField(v), z.string().optional()),
    hashtags: z.array(z.string()).max(6).optional(),
    /** Plain CTA string or partial object — hydrated into `{ inPost, softVsHard, … }`. */
    cta: z.union([z.string(), z.record(z.unknown())]).optional(),
    visualHeadline: z.preprocess((v) => toStringField(v), z.string().optional()),
    visualConcept: z.preprocess((v) => toStringField(v), z.string().optional()),
    complianceNotes: z.preprocess((v) => toStringField(v), z.string().optional()),
  })
  .passthrough();

export type CursorCraftCore = z.infer<typeof CursorCraftCoreSchema>;

export interface HydratePackageContext {
  postType: PostType;
  topic?: string;
  generatedFields?: GeneratedFields | null;
  brief: BrandBrief;
  patternIds?: string[];
  inputs?: GenerateInputs;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return null;
}

function asStringArray(value: unknown): string[] | undefined {
  if (value === undefined || value === null) return undefined;
  if (Array.isArray(value)) {
    return value
      .map((item) => toStringField(item))
      .filter((item): item is string => typeof item === "string" && item.trim().length > 0);
  }
  const single = toStringField(value);
  return single?.trim() ? [single.trim()] : [];
}

function estimateReadSeconds(caption: string): number {
  const words = caption.trim().split(/\s+/).filter(Boolean).length;
  return Math.max(5, Math.round((words / 200) * 60));
}

function normalizeHashtag(tag: string): string {
  const t = tag.trim();
  if (!t) return "";
  return t.startsWith("#") ? t : `#${t.replace(/\s+/g, "")}`;
}

function mediaDefaults(
  postType: PostType,
  partial?: Record<string, unknown> | null,
): LinkedInStaticPostPackage["media"] {
  const isCarousel = postType === "carousel_static";
  const formatRaw = toStringField(partial?.format);
  const format =
    formatRaw === "single_image" ||
    formatRaw === "multi_image" ||
    formatRaw === "carousel_pdf" ||
    formatRaw === "document" ||
    formatRaw === "text_only"
      ? formatRaw
      : isCarousel
        ? "carousel_pdf"
        : "single_image";

  return {
    format,
    aspectRatio:
      toStringField(partial?.aspectRatio) ||
      (format === "carousel_pdf" ? "4:5" : "1:1"),
    recommendedSizePx:
      toStringField(partial?.recommendedSizePx) ||
      (format === "carousel_pdf" ? "1080x1350" : "1080x1080"),
    fileType:
      toStringField(partial?.fileType) ||
      (format === "carousel_pdf" ? "PDF" : "PNG/JPG"),
    safeMarginNotes:
      toStringField(partial?.safeMarginNotes) ||
      "Keep key text inside 80px safe margins",
  };
}

function softVsHardFrom(
  value: unknown,
  ctaPref: string,
): "soft" | "hard" | "none" {
  const raw = toStringField(value)?.toLowerCase();
  if (raw === "soft" || raw === "hard" || raw === "none") return raw;
  if (ctaPref.toLowerCase().includes("hard")) return "hard";
  if (ctaPref.toLowerCase().includes("none")) return "none";
  return "soft";
}

function coerceCta(
  value: unknown,
  fallbackInPost: string,
  ctaPref: string,
): LinkedInStaticPostPackage["cta"] {
  if (typeof value === "string" && value.trim()) {
    return {
      inPost: value.trim(),
      softVsHard: softVsHardFrom(undefined, ctaPref),
    };
  }
  const obj = asRecord(value);
  if (obj) {
    const inPost =
      toStringField(obj.inPost) ||
      toStringField(obj.text) ||
      toStringField(obj.label) ||
      toStringField(obj.cta) ||
      fallbackInPost;
    return {
      inPost,
      firstComment: toStringField(obj.firstComment) || undefined,
      softVsHard: softVsHardFrom(obj.softVsHard ?? obj.type, ctaPref),
    };
  }
  return {
    inPost: fallbackInPost,
    softVsHard: softVsHardFrom(undefined, ctaPref),
  };
}

function coerceQualityChecklist(
  value: unknown,
): LinkedInStaticPostPackage["qualityChecklist"] {
  let list: unknown = value;
  const obj = asRecord(value);
  if (obj) {
    if (Array.isArray(obj.items)) list = obj.items;
    else if (Array.isArray(obj.checklist)) list = obj.checklist;
    else if (Array.isArray(obj.checks)) list = obj.checks;
    else {
      // Object map → array of { item, passed }
      const entries = Object.entries(obj).filter(
        ([, v]) => typeof v === "boolean" || asRecord(v),
      );
      if (entries.length) {
        list = entries.map(([key, v]) => {
          if (typeof v === "boolean") return { item: key, passed: v };
          const row = asRecord(v)!;
          return {
            item: toStringField(row.item) || key,
            passed: Boolean(row.passed ?? row.ok ?? true),
            note: toStringField(row.note) || undefined,
          };
        });
      }
    }
  }
  if (!Array.isArray(list)) return undefined;
  return list
    .map((row) => {
      if (typeof row === "string") {
        return { item: row, passed: true };
      }
      const r = asRecord(row);
      if (!r) return null;
      const item = toStringField(r.item) || toStringField(r.name) || toStringField(r.check);
      if (!item) return null;
      return {
        item,
        passed: Boolean(r.passed ?? r.ok ?? true),
        note: toStringField(r.note) || undefined,
      };
    })
    .filter((row): row is { item: string; passed: boolean; note?: string } =>
      Boolean(row),
    );
}

/**
 * Coerce common LLM shape mistakes before / during hydration.
 * Safe on any partial package-like object.
 */
export function coerceLinkedInPackagePartial(
  raw: unknown,
): Record<string, unknown> {
  const base = asRecord(raw) ?? {};
  const out: Record<string, unknown> = { ...base };

  // body → caption alias
  if (!toStringField(out.caption) && toStringField(out.body)) {
    out.caption = toStringField(out.body);
  }

  // cta string → object (schema expects object)
  if (typeof out.cta === "string") {
    out.cta = { inPost: out.cta, softVsHard: "soft" };
  } else if (out.cta != null && typeof out.cta === "object" && !Array.isArray(out.cta)) {
    const c = out.cta as Record<string, unknown>;
    const inPost =
      toStringField(c.inPost) ||
      toStringField(c.text) ||
      toStringField(c.label) ||
      toStringField(c.cta);
    out.cta = {
      ...c,
      inPost: inPost || "Reply with where you're stuck — we'll send a 24h plan.",
      softVsHard: softVsHardFrom(c.softVsHard ?? c.type, ""),
    };
  }

  // qualityChecklist object → array
  if (out.qualityChecklist != null && !Array.isArray(out.qualityChecklist)) {
    out.qualityChecklist = coerceQualityChecklist(out.qualityChecklist) ?? [];
  }

  // missing arrays → []
  for (const key of [
    "patternIdsUsed",
    "hashtags",
    "brandVoiceNotes",
    "originalityNotes",
  ] as const) {
    if (out[key] === undefined || out[key] === null) out[key] = [];
    else if (!Array.isArray(out[key])) {
      const arr = asStringArray(out[key]);
      out[key] = arr ?? [];
    }
  }

  // visualBrief nested coercions
  const vb = asRecord(out.visualBrief) ?? {};
  if (out.visualHeadline && !vb.concept) {
    vb.concept = out.visualHeadline;
  }
  if (out.visualConcept && !vb.concept) {
    vb.concept = out.visualConcept;
  }
  for (const key of ["mustInclude", "mustAvoid"] as const) {
    if (vb[key] === undefined || vb[key] === null) vb[key] = [];
    else if (!Array.isArray(vb[key])) vb[key] = asStringArray(vb[key]) ?? [];
  }
  out.visualBrief = vb;

  // publishDetails / minuteDetails missing → empty objects (filled in hydrate)
  if (out.publishDetails == null || typeof out.publishDetails !== "object") {
    out.publishDetails = {};
  }
  if (out.minuteDetails == null || typeof out.minuteDetails !== "object") {
    out.minuteDetails = {};
  }
  if (out.media == null || typeof out.media !== "object") {
    out.media = {};
  }

  return out;
}

function defaultQualityChecklist(
  hook: string,
  hashtags: string[],
  ctaInPost: string,
  altText: string,
  patternCount: number,
): NonNullable<LinkedInStaticPostPackage["qualityChecklist"]> {
  return [
    { item: "Hook ≤ 210 chars for preview", passed: hook.length <= 210 },
    {
      item: "Hashtags 3–6",
      passed: hashtags.length >= 2 && hashtags.length <= 6,
    },
    { item: "Visual brief complete", passed: true },
    { item: "Alt text present", passed: Boolean(altText.trim()) },
    { item: "CTA present", passed: Boolean(ctaInPost.trim()) },
    { item: "Canonical fields applied", passed: true },
    { item: "Pattern IDs attached", passed: patternCount > 0 },
  ];
}

/**
 * Expand partial LLM / craft output into a full publish package.
 * Never leaves required fields undefined.
 */
export function hydrateLinkedInPackage(
  partial: unknown,
  ctx: HydratePackageContext,
): LinkedInStaticPostPackage {
  const coerced = coerceLinkedInPackagePartial(partial);
  const fields = ctx.generatedFields;
  const inputs = ctx.inputs ?? {};
  const brief = ctx.brief;

  const postTypeParsed = PostTypeSchema.safeParse(
    coerced.postType ?? ctx.postType,
  );
  const postType = postTypeParsed.success ? postTypeParsed.data : ctx.postType;

  const topic =
    toStringField(coerced.topic) ||
    fields?.topic ||
    ctx.topic ||
    "Beta Works LinkedIn post";

  const offer =
    fields?.offer ||
    (typeof inputs.offer === "string" ? inputs.offer : undefined) ||
    brief.ctaDefaults[1] ||
    brief.ctaDefaults[0] ||
    "Ask for a 24h plan + rough quote";
  const audience =
    fields?.audience ||
    (typeof inputs.audience === "string" ? inputs.audience : undefined) ||
    brief.icp;
  const proof =
    fields?.proof_metric ||
    (typeof inputs.proofMetric === "string" ? inputs.proofMetric : undefined) ||
    (typeof inputs.proof_metric === "string" ? inputs.proof_metric : undefined) ||
    inputs.metrics?.[0] ||
    "weeks, not quarters";
  const ctaPref =
    fields?.cta_preference ||
    (typeof inputs.ctaPreference === "string"
      ? inputs.ctaPreference
      : undefined) ||
    (typeof inputs.cta_preference === "string"
      ? inputs.cta_preference
      : undefined) ||
    "soft";

  const softDefault =
    brief.ctaDefaults[0] ||
    "Reply with where you're stuck — we'll send a 24h plan.";

  const hookRaw =
    toStringField(coerced.hook) ||
    topic.slice(0, 210) ||
    "Quietly ship. Skip the theatre.";
  const hook = hookRaw.slice(0, 210);

  const caption =
    toStringField(coerced.caption) ||
    toStringField(coerced.body) ||
    [
      hook,
      "",
      `${audience} usually care about tempo, not theatre. Our bar: ${proof}.`,
      "",
      offer,
    ].join("\n");

  const patternIdsUsed =
    asStringArray(coerced.patternIdsUsed)?.length
      ? (asStringArray(coerced.patternIdsUsed) as string[])
      : (ctx.patternIds ?? []).filter(Boolean);

  const hashtagRaw =
    asStringArray(coerced.hashtags) ??
    ["#ProductStudio", "#DigitalProduct", "#BuildInPublic"];
  const hashtags = hashtagRaw
    .map(normalizeHashtag)
    .filter(Boolean)
    .slice(0, 6);

  const cta = coerceCta(coerced.cta, offer || softDefault, ctaPref);
  if (!cta.firstComment && toStringField(coerced.firstComment)) {
    // keep firstComment on package root; optional cta.firstComment separate
  }

  const firstComment =
    toStringField(coerced.firstComment) ||
    cta.firstComment ||
    (typeof inputs.linkUrl === "string" && inputs.linkUrl
      ? `Field notes / link: ${inputs.linkUrl}`
      : `Offer: ${offer}. Want the checklist we use internally? Comment 'send'.`);

  const media = mediaDefaults(postType, asRecord(coerced.media));

  const vbIn = asRecord(coerced.visualBrief) ?? {};
  const concept =
    toStringField(vbIn.concept) ||
    toStringField(coerced.visualConcept) ||
    toStringField(coerced.visualHeadline) ||
    `${hook} — clarity-from-chaos premium static for ${audience}`;

  const visualBrief: LinkedInStaticPostPackage["visualBrief"] = {
    concept,
    composition:
      toStringField(vbIn.composition) || DEFAULT_COMPOSITION,
    typography: toStringField(vbIn.typography) || DEFAULT_TYPOGRAPHY,
    colorDirection:
      toStringField(vbIn.colorDirection) || DEFAULT_COLOR_DIRECTION,
    mustInclude:
      asStringArray(vbIn.mustInclude)?.length
        ? (asStringArray(vbIn.mustInclude) as string[])
        : [...DEFAULT_MUST_INCLUDE, `Proof cue: ${proof}`],
    mustAvoid:
      asStringArray(vbIn.mustAvoid)?.length
        ? (asStringArray(vbIn.mustAvoid) as string[])
        : [...DEFAULT_MUST_AVOID],
    altText:
      toStringField(vbIn.altText) ||
      `${hook} — for ${audience}; proof ${proof}. Beta Works LinkedIn static: dark navy field, cyan clarity beam, white ALL-CAPS headline.`,
  };

  const pdIn = asRecord(coerced.publishDetails) ?? {};
  const linkUrl =
    toStringField(pdIn.linkUrl) ||
    (typeof inputs.linkUrl === "string" ? inputs.linkUrl : undefined);
  const linkPlacementRaw = toStringField(pdIn.linkPlacement);
  const linkPlacement =
    linkPlacementRaw === "in_post" ||
    linkPlacementRaw === "first_comment" ||
    linkPlacementRaw === "none"
      ? linkPlacementRaw
      : linkUrl
        ? "first_comment"
        : "none";

  const publishDetails: LinkedInStaticPostPackage["publishDetails"] = {
    suggestedDayparts:
      asStringArray(pdIn.suggestedDayparts)?.length
        ? (asStringArray(pdIn.suggestedDayparts) as string[])
        : ["Tue 09:00–11:00", "Thu 08:30–10:30"],
    timezoneHint:
      toStringField(pdIn.timezoneHint) ||
      "Audience-local; default Asia/Karachi + UTC for global peers",
    employeeAmplificationNote:
      toStringField(pdIn.employeeAmplificationNote) ||
      brief.linkedinDefaults.employeeAmplification,
    linkPlacement,
    linkUrl,
    mentionSuggestions: asStringArray(pdIn.mentionSuggestions) ?? [],
    accessibilityChecklist:
      asStringArray(pdIn.accessibilityChecklist)?.length
        ? (asStringArray(pdIn.accessibilityChecklist) as string[])
        : [
            "Alt text filled",
            "Contrast AA+",
            "No text-only meaning in image without caption duplicate",
          ],
    characterCount:
      typeof pdIn.characterCount === "number" &&
      Number.isFinite(pdIn.characterCount)
        ? Math.max(0, Math.floor(pdIn.characterCount))
        : caption.length,
    estimatedReadSeconds:
      typeof pdIn.estimatedReadSeconds === "number" &&
      Number.isFinite(pdIn.estimatedReadSeconds) &&
      pdIn.estimatedReadSeconds > 0
        ? Math.floor(pdIn.estimatedReadSeconds)
        : estimateReadSeconds(caption),
  };

  const mdIn = asRecord(coerced.minuteDetails) ?? {};
  const minuteDetails: LinkedInStaticPostPackage["minuteDetails"] = {
    lineBreaksStrategy:
      toStringField(mdIn.lineBreaksStrategy) ||
      "Short paragraphs; blank line between beats; hook alone on line 1",
    emojiPolicy:
      toStringField(mdIn.emojiPolicy) || "0–1 max; prefer none",
    punctuationStyle:
      toStringField(mdIn.punctuationStyle) ||
      "Em dashes sparingly; periods over exclamation marks",
    spellingLocale: toStringField(mdIn.spellingLocale) || "en-GB",
    followUpCommentIdeas:
      asStringArray(mdIn.followUpCommentIdeas)?.length
        ? (asStringArray(mdIn.followUpCommentIdeas) as string[])
        : [
            "Share one craft detail from the build",
            "Ask founders what they'd cut from their current stack",
          ],
  };

  const brandVoiceNotes =
    asStringArray(coerced.brandVoiceNotes)?.length
      ? (asStringArray(coerced.brandVoiceNotes) as string[])
      : [
          "Quietly confident; operator vernacular",
          "British spelling",
          "Anti agency theater without ranting",
        ];

  const originalityNotes =
    asStringArray(coerced.originalityNotes)?.length
      ? (asStringArray(coerced.originalityNotes) as string[])
      : [
          "Original craft — structure inspiration only from mapped patterns",
          `Fields source: ${fields?.source ?? "ai"}`,
          patternIdsUsed[0]
            ? `Pattern scaffold: ${patternIdsUsed.join(", ")}`
            : "No pattern IDs mapped",
        ];

  const qualityChecklist =
    coerceQualityChecklist(coerced.qualityChecklist) ??
    defaultQualityChecklist(
      hook,
      hashtags,
      cta.inPost,
      visualBrief.altText,
      patternIdsUsed.length,
    );

  const gfIn = asRecord(coerced.generated_fields);
  const sourceRaw = toStringField(gfIn?.source);
  const generated_fields: GeneratedFields =
    fields ??
    (gfIn
      ? {
          topic: toStringField(gfIn.topic) || topic,
          offer: toStringField(gfIn.offer) || offer,
          audience: toStringField(gfIn.audience) || audience,
          proof_metric: toStringField(gfIn.proof_metric) || proof,
          cta_preference: toStringField(gfIn.cta_preference) || ctaPref,
          source:
            sourceRaw === "user" || sourceRaw === "mixed" || sourceRaw === "ai"
              ? sourceRaw
              : "ai",
          rationale: toStringField(gfIn.rationale) ?? undefined,
        }
      : {
          topic,
          offer,
          audience,
          proof_metric: proof,
          cta_preference: ctaPref,
          source: "ai" as const,
        });

  // Preserve carousel slides / generated images when present
  const carouselSlides = Array.isArray(coerced.carouselSlides)
    ? coerced.carouselSlides
    : undefined;
  const generated_images = Array.isArray(coerced.generated_images)
    ? coerced.generated_images
    : undefined;

  const hydrated = {
    postType,
    topic,
    patternIdsUsed,
    hook,
    caption,
    firstComment,
    hashtags,
    cta,
    media,
    visualBrief,
    ...(carouselSlides ? { carouselSlides } : {}),
    ...(generated_images ? { generated_images } : {}),
    generated_fields,
    publishDetails,
    brandVoiceNotes,
    originalityNotes,
    minuteDetails,
    qualityChecklist,
    complianceNotes:
      toStringField(coerced.complianceNotes) ||
      "Original draft; structure inspiration only — do not paste competitor captions.",
    audienceSegment:
      toStringField(coerced.audienceSegment) || audience,
    suggestedPostingWindow:
      toStringField(coerced.suggestedPostingWindow) ||
      "Tue 09:00–11:00 or Thu 08:30–10:30 (audience-local)",
  };

  return LinkedInStaticPostPackageSchema.parse(hydrated);
}

/**
 * Detect package-shaped JSON (has hook/caption or visualBrief) for llm.ts routing.
 */
export function looksLikeLinkedInPackage(raw: unknown): boolean {
  const obj = asRecord(raw);
  if (!obj) return false;
  return Boolean(
    obj.hook != null ||
      obj.caption != null ||
      obj.body != null ||
      obj.visualBrief != null ||
      obj.media != null ||
      obj.cta != null,
  );
}
