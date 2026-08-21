/**
 * Retry live Ayrshare publish using a fresh Canva export HTTPS URL
 * (bypasses /api/media/upload Premium requirement).
 */
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { CanvaMcpClient } from "../src/agents/images/canvaMcpClient.js";
import { ayrsharePublishPost } from "../src/agents/thirdParty/ayrshareClient.js";
import { sanitizeCaptionForPublish } from "../src/lib/publishCaption.js";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const designId = process.argv[2] || "DAHSAvVThlg";
const resultPath = path.join(root, "output", "last-generate-publish.json");

async function main(): Promise<void> {
  const raw = await readFile(resultPath, "utf8");
  const data = JSON.parse(raw.slice(raw.indexOf("{")));
  const pkg = data.package;

  const client = new CanvaMcpClient();
  await client.connect();
  try {
    await client.callTool("get-export-formats", {
      design_id: designId,
      user_intent: "Confirm PNG before Ayrshare LinkedIn publish",
    });
    const exported = await client.exportDesign({
      design_id: designId,
      width: 1200,
      height: 1200,
      user_intent: "Export PNG URL for Ayrshare mediaUrls LinkedIn post",
    });
    console.error("[retry] export_urls", exported.urls.length);
    if (!exported.urls.length) {
      throw new Error("No Canva export URLs returned");
    }
    const mediaUrl = exported.urls[0]!;

    const hashtags = (pkg.hashtags || []).join(" ");
    const cleaned = sanitizeCaptionForPublish(
      [pkg.caption?.trim(), "", hashtags].filter(Boolean).join("\n"),
      { hasMedia: true },
    );
    const firstComment = pkg.firstComment?.trim();

    const result = await ayrsharePublishPost(
      {
        post: cleaned,
        platforms: ["linkedin"],
        mediaUrls: [mediaUrl],
        firstComment: firstComment || undefined,
      },
      { dryRun: false },
    );

    console.log(
      JSON.stringify(
        {
          ok: result.ok,
          mediaUrlHost: new URL(mediaUrl).host,
          linkedin_post_url: result.linkedin_post_url,
          linkedin_post_id: result.linkedin_post_id,
          id: result.id,
          error: result.error,
          postIds: result.postIds,
          freePlanWatermark: result.freePlanWatermark,
          warnings: result.warnings,
        },
        null,
        2,
      ),
    );

    if (!result.ok) process.exitCode = 1;
  } finally {
    await client.close();
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exitCode = 1;
});
