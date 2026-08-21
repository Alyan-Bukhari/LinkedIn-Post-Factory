import type { SpecialistAgent } from "../../types.js";
import { mockPackage, runSpecialistLlm } from "./_shared.js";

export const mythBustAgent: SpecialistAgent = {
  postType: "myth_bust_static",
  patternIds: ["P17", "P21", "P33"],
  description:
    "Contrarian myth vs truth static — busts agency/product myths in Beta Works voice",
  async generate(ctx) {
    if (ctx.dryRun) {
      const myth = ctx.inputs.myths?.[0] || ctx.topic;
      return mockPackage(ctx, {
        hook: `Myth: ${myth}.`,
        captionBody: [
          "Truth: senior judgment beats headcount theatre.",
          "Most 'full teams' are project managers wrapping juniors.",
          "What we do instead: a tight senior squad, Discover → Design → Build → Launch, weeks not quarters.",
          "If the myth still feels safe, ask who actually owns the code after kickoff.",
        ].join("\n\n"),
        visualConcept: "Split card: MYTH (muted) vs TRUTH (sharp ink)",
      });
    }

    return runSpecialistLlm(ctx, "Myth Bust Static", [
      "## Specialist brief",
      "Write a LinkedIn static myth-bust. Name one myth, why it persists, the operator truth, and a concrete Beta Works implication. Soft CTA. Single-image or text-forward static.",
    ]);
  },
};
