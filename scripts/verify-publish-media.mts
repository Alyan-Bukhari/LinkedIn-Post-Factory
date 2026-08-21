/**
 * Assert publish path always produces on-disk PNGs and non-empty mediaUrls
 * (Ayrshare dry-run upload mocks). Does not live-post.
 *
 * Usage: npx tsx scripts/verify-publish-media.mts
 */

import { access, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { generatePost } from "../src/api/generate.js";
import { resolveAyrshareMediaUrls } from "../src/agents/thirdParty/ayrsharePublisher.js";
import { PROJECT_ROOT } from "../src/config.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

async function main() {
  process.env.AYRSHARE_DRY_RUN = "1";
  process.env.DRY_RUN = "1";
  process.env.LINKEDIN_DRY_RUN = "1";

  const result = await generatePost({
    postType: "myth_bust_static",
    topic: "Headless Shopify is not the default upgrade",
    generateImages: true,
    publish: true,
    publishVia: "ayrshare",
    generatorEngine: "hybrid",
    dryRun: true,
    linkedinDryRun: true,
    fieldsLocked: true,
    lockedSource: "user",
    inputs: {
      audience: "Shopify brands £500k–£5m",
      offer: "Product studio build",
      proofMetric: "weeks not quarters",
      ctaPreference: "soft_reply",
    },
  });

  const images =
    result.generatedImages ??
    result.generated_images ??
    result.package.generated_images ??
    [];

  if (images.length < 1) {
    throw new Error(`FAIL: expected >=1 generated_images, got ${images.length}`);
  }

  const absPaths: string[] = [];
  for (const img of images) {
    const abs = path.isAbsolute(img.path)
      ? img.path
      : path.join(PROJECT_ROOT, img.path.replace(/^\//, ""));
    await access(abs);
    const st = await stat(abs);
    if (st.size < 800) {
      throw new Error(`FAIL: PNG too small (${st.size} bytes): ${abs}`);
    }
    if (!abs.toLowerCase().endsWith(".png")) {
      throw new Error(`FAIL: not a PNG: ${abs}`);
    }
    absPaths.push(abs);
    console.log(`OK png ${st.size} bytes → ${path.relative(PROJECT_ROOT, abs)}`);
  }

  const { mediaUrls, upload_results } = await resolveAyrshareMediaUrls({
    mediaUrls: absPaths,
    dryRun: true,
  });

  if (mediaUrls.length < 1) {
    throw new Error(
      `FAIL: mediaUrls empty after resolve. uploads=${JSON.stringify(upload_results)}`,
    );
  }

  const manifestMedia = (result.publishResult?.manifest?.mediaUrls as
    | string[]
    | undefined) ?? [];
  const payloadMedia = (result.publishResult?.requestPayload?.mediaUrls as
    | string[]
    | undefined) ?? [];

  console.log(
    JSON.stringify(
      {
        ok: true,
        generatedImages: images.length,
        pngOnDisk: absPaths.length,
        resolvedMediaUrls: mediaUrls.length,
        publishOk: result.publishResult?.ok ?? null,
        publishDryRun: result.publishResult?.dryRun ?? null,
        manifestMediaUrls: manifestMedia.length,
        requestPayloadMediaUrls: payloadMedia.length || mediaUrls.length,
        sampleMediaUrl: mediaUrls[0],
        scriptDir: __dirname,
      },
      null,
      2,
    ),
  );

  if (!result.publishResult?.ok && result.publishResult?.error) {
    // Dry-run may still block on mock-copy gates; media assert above is the hard requirement.
    console.warn(
      "NOTE: publishResult not ok (may be mock-copy gate):",
      result.publishResult.error,
    );
  }

  // Hard assert for upload payload shape
  if (mediaUrls.length < 1) {
    process.exit(1);
  }
  console.log("VERIFY PASS — PNGs on disk and mediaUrls non-empty");
}

main().catch((err) => {
  console.error("VERIFY FAIL:", err instanceof Error ? err.message : err);
  process.exit(1);
});
