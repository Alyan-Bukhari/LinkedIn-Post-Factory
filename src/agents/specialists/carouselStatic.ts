import type { SpecialistAgent } from "../../types.js";
import { mockPackage, runSpecialistLlm } from "./_shared.js";

export const carouselStaticAgent: SpecialistAgent = {
  postType: "carousel_static",
  patternIds: ["P01", "P05", "P12", "P20", "P11"],
  description:
    "LinkedIn carousel / PDF document — hook → problem → framework → proof → CTA",
  async generate(ctx) {
    const slideCount = ctx.inputs.slideCount ?? 5;
    if (ctx.dryRun) {
      const f = ctx.generatedFields;
      const offer =
        f?.offer ||
        (ctx.inputs.offer as string | undefined) ||
        "Ask for a 24h plan + rough quote";
      const audience =
        f?.audience || ctx.inputs.audience || "Founders & operators";
      const proof =
        f?.proof_metric ||
        (ctx.inputs.proofMetric as string | undefined) ||
        "weeks, not quarters";

      const slides = Array.from({ length: slideCount }, (_, i) => {
        const n = i + 1;
        if (n === 1) {
          return {
            slideNumber: 1,
            headline: ctx.topic.slice(0, 72),
            body: `For ${audience}. The operating version — not the pitch deck.`,
            visualNote:
              "Cover: dark studio bg, bold headline block, accent bar, logo space bottom-left",
            wordBudget: "≤12 words headline",
          };
        }
        if (n === slideCount) {
          return {
            slideNumber: n,
            headline: "Quiet next step",
            body: `${offer}. No theatre — reply with your stack constraint.`,
            visualNote:
              "End slide: headline + soft offer + accent shape; leave logo space",
            wordBudget: "≤40 words",
          };
        }
        if (n === 2) {
          return {
            slideNumber: 2,
            headline: "Who this is for",
            body: audience,
            visualNote: "Audience slide — layered panel, generous margins",
            wordBudget: "≤40 words",
          };
        }
        if (n === 3) {
          return {
            slideNumber: 3,
            headline: "Proof that matters",
            body: proof,
            visualNote: "Proof metric as large type; accent underline",
            wordBudget: "≤40 words",
          };
        }
        return {
          slideNumber: n,
          headline: `Operating beat ${n - 1}`,
          body: `One concrete idea on ${ctx.topic} — Beta Works framing, no agency filler.`,
          visualNote: "One idea per slide; 1080×1350 layered graphic",
          wordBudget: "≤40 words",
        };
      });

      return mockPackage(ctx, {
        hook: `${ctx.topic} — the operating version, not the deck.`,
        captionBody: [
          "Most carousels are slide decks with worse kerning.",
          `Here's a tighter arc for ${audience}: problem → framework → proof (${proof}) → next step.`,
          "Each slide is one idea. No theatre.",
        ].join("\n\n"),
        visualConcept: `Layered PDF carousel 1080x1350; offer ${offer}; proof ${proof}`,
        format: "carousel_pdf",
        slides,
      });
    }

    return runSpecialistLlm(ctx, "Carousel Static", [
      "## Specialist brief",
      `Create a LinkedIn carousel/PDF package with about ${slideCount} slides.`,
      "Populate carouselSlides fully. Media format must be carousel_pdf. One idea per slide; headline ≤8–12 words.",
      "Caption: short hook + body + soft CTA only. Do NOT put internal notes (e.g. 'Soft reply CTA — …') in the caption.",
      "Only use the word 'swipe' in the caption if you assume multi-image assets will be attached; otherwise say 'in the carousel' or omit the cue.",
      "Visual notes per slide must describe layered design: background, headline block, accent shape, logo space.",
    ]);
  },
};
