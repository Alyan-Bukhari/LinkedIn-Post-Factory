import type { SpecialistAgent } from "../../types.js";
import { mockPackage, runSpecialistLlm } from "./_shared.js";

export const metricCaseAgent: SpecialistAgent = {
  postType: "metric_case_static",
  patternIds: ["P03", "P24", "P02", "P14", "P25"],
  description:
    "Metric-led case teaser static — problem → intervention → ≤3 metrics (approved only)",
  async generate(ctx) {
    if (ctx.dryRun) {
      const metrics =
        ctx.inputs.metrics?.slice(0, 3) ||
        ["illustrative: −40% ops hours", "illustrative: +18% CVR", "shipped in 6 weeks"];
      const subject = ctx.inputs.clientOrProject || "a growth-stage commerce team";
      return mockPackage(ctx, {
        hook: `${subject} didn't need another deck. They needed a quieter system.`,
        captionBody: [
          `Problem: ${ctx.topic}.`,
          "What we shipped: a senior rebuild focused on the expensive bottleneck — not a 40-slide roadmap.",
          `Results (use only if approved; else label illustrative): ${metrics.join(" · ")}`,
          "Craft detail: we documented the handoff so the team isn't stuck with us.",
        ].join("\n\n"),
        visualConcept: "Three metric tiles above a single UI craft crop",
      });
    }

    return runSpecialistLlm(ctx, "Metric Case Static", [
      "## Specialist brief",
      "Write a LinkedIn static case teaser. Structure: stakes → problem → what shipped → ≤3 metrics → craft detail → soft CTA.",
      "CRITICAL: Do not invent client metrics. If inputs.metrics missing, use qualitative outcomes or clearly mark composites as illustrative.",
    ]);
  },
};
