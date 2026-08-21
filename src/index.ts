#!/usr/bin/env node
import { generateAndPublish } from "./api/generateAndPublish.js";
import {
  describeRegistry,
  listPostTypes,
  normalizePostType,
} from "./agents/registry.js";
import { getConfig, getLinkedInConfig } from "./config.js";
import { resolveEnginePostType } from "./loaders/dataLoader.js";

function printHelp(): void {
  console.log(`LinkedIn Post Factory — AI engine CLI

Usage:
  npm run generate -- --type <postType> [--topic "<topic>"] [options]

Post types:
${listPostTypes()
  .map((t) => `  - ${t}`)
  .join("\n")}

Options:
  --type, -t          Post type (required)
  --topic             Topic string (optional — AI Field Generator fills if omitted)
  --offer             Offer override
  --audience          Audience hint / override
  --proof             Proof metric override
  --cta               CTA preference override
  --fields-locked     Skip AI fields when topic+offer+audience+proof+cta all set
  --dry-run           Force mock LLM/image generation (or set DRY_RUN=1)
  --generate-images   Generate image files after the copy package
  --images            Alias for --generate-images
  --publish           Publish to LinkedIn (implies --generate-images)
  --engine            local | third_party | hybrid (default: GENERATOR_ENGINE or local)
  --publish-via       local | ayrshare | auto (default: PUBLISH_VIA or auto)
  --lane              Lane hint (web, shopify, mobile, automation, brand)
  --link              URL for first comment / link placement
  --json              Print full JSON result (default)
  --pretty            Pretty-print package only
  --list-types        List registered specialists and exit
  --help              Show help

LinkedIn env (see PUBLISH.md):
  LINKEDIN_ACCESS_TOKEN   OAuth token with w_member_social or w_organization_social
  LINKEDIN_AUTHOR_URN     urn:li:person:… or urn:li:organization:…
  LINKEDIN_DRY_RUN=1      Mock publish (log payload, fake post URL)

Ayrshare env (see THIRD_PARTY_SETUP.md):
  AYRSHARE_API_KEY        Primary profile API key
  AYRSHARE_PROFILE_KEY    Optional sub-profile
  AYRSHARE_DRY_RUN=1      Mock Ayrshare generate/publish
  GENERATOR_ENGINE        local | third_party | hybrid
  PUBLISH_VIA             local | ayrshare | auto

Examples:
  DRY_RUN=1 npm run generate -- --type myth_bust_static
  DRY_RUN=1 npm run generate -- --type myth_bust_static --engine third_party
  DRY_RUN=1 npm run generate -- --type myth_bust_static --topic "You need a big agency bench"
  LINKEDIN_DRY_RUN=1 npm run generate -- --type myth_bust_static --topic "Agency theatre" --publish
  npm run generate -- --type metric_case_static --topic "Shopify rebuild" --lane shopify --generate-images
`);
}

function getFlag(args: string[], name: string): string | undefined {
  const idx = args.indexOf(name);
  if (idx === -1) return undefined;
  return args[idx + 1];
}

function hasFlag(args: string[], name: string): boolean {
  return args.includes(name);
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);

  if (hasFlag(args, "--help") || hasFlag(args, "-h")) {
    printHelp();
    return;
  }

  if (hasFlag(args, "--list-types")) {
    console.log(JSON.stringify(describeRegistry(), null, 2));
    return;
  }

  const typeRaw =
    getFlag(args, "--type") ?? getFlag(args, "-t") ?? getFlag(args, "--postType");
  const topic = getFlag(args, "--topic");

  if (!typeRaw) {
    console.error("Error: --type is required.\n");
    printHelp();
    process.exitCode = 1;
    return;
  }

  if (!resolveEnginePostType(typeRaw)) {
    console.error(
      `Error: unknown post type "${typeRaw}". Valid engine IDs: ${listPostTypes().join(", ")} (also accepts data-contract IDs like metric_case_sandwich).`,
    );
    process.exitCode = 1;
    return;
  }

  const dryRun = hasFlag(args, "--dry-run") || getConfig().dryRun;
  const publish = hasFlag(args, "--publish");
  const generateImages =
    hasFlag(args, "--generate-images") ||
    hasFlag(args, "--images") ||
    publish;

  const offer = getFlag(args, "--offer");
  const audience = getFlag(args, "--audience");
  const proof = getFlag(args, "--proof");
  const cta = getFlag(args, "--cta");
  const fieldsLocked = hasFlag(args, "--fields-locked");
  const engineRaw = getFlag(args, "--engine");
  const generatorEngine =
    engineRaw === "local" ||
    engineRaw === "third_party" ||
    engineRaw === "hybrid"
      ? engineRaw
      : undefined;
  const publishViaRaw = getFlag(args, "--publish-via");
  const publishVia =
    publishViaRaw === "local" ||
    publishViaRaw === "ayrshare" ||
    publishViaRaw === "auto"
      ? publishViaRaw
      : undefined;

  const inputs = {
    lane: getFlag(args, "--lane"),
    audience,
    offer,
    proofMetric: proof,
    ctaPreference: cta,
    linkUrl: getFlag(args, "--link"),
  };

  // Topic may be omitted — Field Generator fills topic + any empty offer/audience/proof/CTA.
  const result = await generateAndPublish({
    postType: normalizePostType(typeRaw),
    topic: topic?.trim() || undefined,
    inputs,
    dryRun,
    generateImages,
    publish,
    generatorEngine,
    publishVia,
    fieldsLocked,
  });

  if (!topic?.trim()) {
    console.error(`[fields] AI topic: ${result.generated_fields.topic}`);
    console.error(
      `[fields] source=${result.generated_fields.source} offer/audience/proof/cta filled`,
    );
  }

  if (hasFlag(args, "--pretty")) {
    console.log(JSON.stringify(result.package, null, 2));
    console.error(
      `\n[meta] dryRun=${result.dryRun} loops=${result.loopsRun} ok=${result.ok} critic=${result.criticFinal.averageScore}` +
        ` fields=${result.generated_fields.source}` +
        (publish
          ? ` published=${result.published} linkedin=${result.linkedin_post_url ?? "n/a"} liDryRun=${getLinkedInConfig().dryRun}`
          : ""),
    );
    return;
  }

  console.log(JSON.stringify(result, null, 2));
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exitCode = 1;
});
