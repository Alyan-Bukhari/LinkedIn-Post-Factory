/**
 * Clean package caption for live LinkedIn / Ayrshare publish.
 * Strips internal field notes and swipe CTAs when no media is attached.
 */

const INTERNAL_NOTE_LINE =
  /^\s*(soft|hard)\b.*\bcta\b\s*[-:\u2013\u2014]\s*.+$/i;

const SWIPE_LINE =
  /^\s*(swipe\s*(->|\u2192|for|to|the)?|\uD83D\uDC49\s*swipe).*$/i;

const SWIPE_INLINE =
  /\bswipe\s*(->|\u2192|for|to|through|the operating)?\b/gi;

/** Map field-generator CTA preferences → publishable in-post CTA. */
export function resolvePublishableCta(
  ctaPreference: string | undefined,
  offer: string,
  softDefault = "Reply with where you're stuck — we'll send a 24h plan.",
): string {
  const pref = (ctaPreference ?? "").trim();
  if (!pref) return offer || softDefault;

  // Internal notes like "Soft reply CTA — ask what they'd cut…"
  if (
    INTERNAL_NOTE_LINE.test(pref) ||
    (/\bCTA\b/.test(pref) && /[\u2013\u2014-]/.test(pref))
  ) {
    return offer || softDefault;
  }
  if (/^soft\b/i.test(pref) && pref.length < 12) {
    return offer || softDefault;
  }
  if (/hard/i.test(pref) && /\bcta\b/i.test(pref)) {
    return offer || softDefault;
  }
  // Real CTA copy typed by the user
  if (pref.length > 8) return pref;
  return offer || softDefault;
}

/**
 * Caption for publish: hook + body + CTA only.
 * Removes internal preference lines and swipe cues when `hasMedia` is false.
 */
export function sanitizeCaptionForPublish(
  caption: string,
  opts?: { hasMedia?: boolean; hashtags?: string[] },
): string {
  const hasMedia = Boolean(opts?.hasMedia);
  const lines = caption.replace(/\r\n/g, "\n").split("\n");
  const cleaned: string[] = [];

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) {
      cleaned.push("");
      continue;
    }
    if (INTERNAL_NOTE_LINE.test(trimmed)) continue;
    if (
      /soft reply cta|soft end-slide|soft pov cta|soft teach cta|soft authority cta/i.test(
        trimmed,
      )
    ) {
      continue;
    }
    if (!hasMedia && SWIPE_LINE.test(trimmed)) continue;
    if (!hasMedia) {
      cleaned.push(trimmed.replace(SWIPE_INLINE, "see the breakdown").replace(/\s{2,}/g, " "));
    } else {
      cleaned.push(trimmed);
    }
  }

  // Collapse 3+ blank lines → 1 blank
  const collapsed: string[] = [];
  for (const line of cleaned) {
    if (line === "" && collapsed[collapsed.length - 1] === "") continue;
    collapsed.push(line);
  }

  let out = collapsed.join("\n").trim();

  // Optional hashtag block only if caption doesn't already end with hashtags
  if (opts?.hashtags?.length && !/#\w/.test(out.slice(-120))) {
    out = `${out}\n\n${opts.hashtags.slice(0, 6).join(" ")}`;
  }

  return out;
}

export const FREE_PLAN_WATERMARK = "[Sent with Free Plan]";

export function detectFreePlanWatermark(text: string | undefined | null): boolean {
  return Boolean(text && text.includes(FREE_PLAN_WATERMARK));
}

export const FREE_PLAN_WARNING =
  "Ayrshare Free/Basic plans prepend “[Sent with Free Plan]” to LinkedIn posts. Paid plans remove this branding. Publish still succeeds — upgrade at app.ayrshare.com to drop the watermark.";
