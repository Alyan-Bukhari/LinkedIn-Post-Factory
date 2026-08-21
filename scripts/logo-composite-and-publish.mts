#!/usr/bin/env npx tsx
/**
 * One-shot: logo-burn prior Canva PNG → temp HTTPS → Ayrshare LinkedIn publish.
 */
import { readFile, writeFile, copyFile, mkdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { overlayOfficialLogo } from "../src/agents/images/logoOverlay.ts";
import { hostLocalPngTemporarily } from "../src/agents/thirdParty/ayrsharePublisher.ts";
import { ayrsharePublishPost } from "../src/agents/thirdParty/ayrshareClient.ts";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.join(ROOT, "output/images/2026-08-11T19-logo-republish");
const SRC = path.join(
  ROOT,
  "output/images/2026-08-11T18-40-17_acafe267/01.png",
);
const DEST = path.join(OUT, "01.png");

await mkdir(OUT, { recursive: true });
await copyFile(SRC, DEST);

const overlay = await overlayOfficialLogo({
  imagePath: DEST,
  corner: "bottom-right",
});
console.log("overlay", overlay);

await sharp(DEST)
  .resize(640, 640)
  .png()
  .toFile(path.join(OUT, "preview.png"));
await sharp(DEST)
  .extract({ left: 980, top: 980, width: 220, height: 220 })
  .png()
  .toFile(path.join(OUT, "corner.png"));

const hosted = await hostLocalPngTemporarily(DEST);
if (!hosted) {
  console.error("Failed to host logo-composited PNG");
  process.exit(2);
}
console.log("hosted", hosted);
await writeFile(path.join(OUT, "media-url.txt"), hosted, "utf8");

const caption = await readFile("/tmp/bw-caption.txt", "utf8");
const genLog = await readFile(
  path.join(ROOT, "output/last-generate-publish-logo.json"),
  "utf8",
);
const fcMatch = genLog.match(
  /"firstComment"\s*:\s*\{\s*"linkedin"\s*:\s*"((?:\\.|[^"\\])*)"/,
);
const firstComment = fcMatch
  ? JSON.parse(`"${fcMatch[1]}"`) as string
  : undefined;

const published = await ayrsharePublishPost({
  post: caption,
  platforms: ["linkedin"],
  mediaUrls: [hosted],
  firstComment,
});

await writeFile(
  path.join(OUT, "ayrshare-publish.json"),
  JSON.stringify(published, null, 2),
  "utf8",
);
console.log(JSON.stringify({
  ok: published.ok,
  id: published.id,
  linkedin_post_url: published.linkedin_post_url,
  linkedin_post_id: published.linkedin_post_id,
  error: published.error,
  media: hosted,
  logoOverlay: overlay.ok && !overlay.skipped,
}, null, 2));

if (!published.ok) process.exit(1);
