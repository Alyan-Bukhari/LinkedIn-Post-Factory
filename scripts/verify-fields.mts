import { ensureGeneratedFields } from "../src/agents/fields/fieldGenerator.js";
import { generatePost } from "../src/api/generate.js";
import { loadAllData } from "../src/loaders/dataLoader.js";
import type { PostType } from "../src/types.js";

async function main() {
  const data = await loadAllData();
  const types: PostType[] = ["myth_bust_static", "carousel_static"];
  let failed = false;

  for (const postType of types) {
    console.log("\n=== generate-fields", postType, "===");
    const fields = await ensureGeneratedFields({
      postType,
      brief: data.brief,
      patterns: data.patterns,
      dryRun: true,
    });
    console.log(JSON.stringify(fields, null, 2));

    console.log("\n=== full generate (empty inputs)", postType, "===");
    const result = await generatePost({
      postType,
      topic: "",
      inputs: {},
      dryRun: true,
      generateImages: true,
    });

    const gf = result.generated_fields;
    const prompts = (result.generated_images ?? []).map((i) => i.prompt ?? "");
    const checks = {
      has_generated_fields: Boolean(
        gf?.topic &&
          gf?.offer &&
          gf?.audience &&
          gf?.proof_metric &&
          gf?.cta_preference,
      ),
      package_fields: Boolean(result.package.generated_fields?.proof_metric),
      image_count: result.generated_images?.length ?? 0,
      prompts_include_offer: prompts.every(
        (p) => p.includes("offer") || p.includes(gf.offer),
      ),
      prompts_include_proof: prompts.every(
        (p) => p.includes("proof") || p.includes(gf.proof_metric),
      ),
      prompts_include_audience: prompts.every(
        (p) => p.includes("audience") || p.includes(gf.audience),
      ),
      sample_prompt_snip: (prompts[0] ?? "").slice(0, 320),
    };
    console.log(
      JSON.stringify({ topic: result.topic, generated_fields: gf, checks }, null, 2),
    );
    if (
      !checks.has_generated_fields ||
      !checks.package_fields ||
      !checks.prompts_include_offer ||
      !checks.prompts_include_proof ||
      !checks.prompts_include_audience
    ) {
      console.error("FAIL checks for", postType);
      failed = true;
    } else {
      console.log("PASS", postType);
    }
  }

  if (failed) process.exitCode = 1;
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
