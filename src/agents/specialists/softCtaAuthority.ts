import type { SpecialistAgent } from "../../types.js";
import { mockPackage, runSpecialistLlm } from "./_shared.js";

export const softCtaAuthorityAgent: SpecialistAgent = {
  postType: "soft_cta_authority_static",
  patternIds: ["P16", "P37", "P38", "P07", "P31", "P14"],
  description:
    "Soft CTA authority static — offer clarity without hard sell; link often in first comment",
  async generate(ctx) {
    if (ctx.dryRun) {
      return mockPackage(ctx, {
        hook: `If you're stuck on ${ctx.topic}, you don't need a 40-page proposal.`,
        captionBody: [
          "You need a senior read on what's actually expensive — then a plan you can reject in plain English.",
          "We reply in ~24h with a custom plan + rough quote.",
          "No theatre. No junior bench hiding behind a brand name.",
          "Force multiplier, not dependency.",
        ].join("\n\n"),
        visualConcept: "Offer clarity card: who it's for / what you get / next step",
      });
    }

    return runSpecialistLlm(ctx, "Soft CTA Authority Static", [
      "## Specialist brief",
      "Write a soft-CTA authority LinkedIn static. Establish credibility with craft/process, clarify the offer (24h plan + rough quote), who it's for / not for, and put the hard link in the first comment when appropriate.",
    ]);
  },
};
