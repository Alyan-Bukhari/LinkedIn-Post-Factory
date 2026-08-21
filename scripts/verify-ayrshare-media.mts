/**
 * Dry-run code-path check: when images exist, Ayrshare publish payload includes mediaUrls.
 * Run: npx tsx scripts/verify-ayrshare-media.mts
 */
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { deflateSync } from "node:zlib";
import { publishViaAyrshare } from "../src/agents/thirdParty/ayrsharePublisher.js";
import { sanitizeCaptionForPublish } from "../src/lib/publishCaption.js";
import type { LinkedInStaticPostPackage } from "../src/types.js";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i]!;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Buffer): Buffer {
  const typeBuf = Buffer.from(type, "ascii");
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crc]);
}

function tinyPng(): Buffer {
  const w = 8;
  const h = 8;
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  const rows: Buffer[] = [];
  for (let y = 0; y < h; y++) {
    const row = Buffer.alloc(1 + w * 3);
    rows.push(row);
  }
  return Buffer.concat([
    signature,
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", deflateSync(Buffer.concat(rows))),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

const dirtyCaption = [
  "Ship the operating system.",
  "",
  "Most carousels are theatre.",
  "",
  "Soft reply CTA — ask what they'd cut from their stack",
  "",
  "Swipe →",
  "",
  "Ask for a 24h plan + rough quote",
].join("\n");

async function main() {
  const outDir = path.join(root, "output", "images", "_verify_media");
  await mkdir(outDir, { recursive: true });
  const paths: string[] = [];
  for (let i = 1; i <= 3; i++) {
    const p = path.join(outDir, `0${i}.png`);
    await writeFile(p, tinyPng());
    paths.push(p);
  }

  const cleaned = sanitizeCaptionForPublish(dirtyCaption, { hasMedia: true });
  if (/Soft reply CTA/i.test(cleaned)) {
    throw new Error("sanitize failed: internal CTA note still present");
  }
  const cleanedNoMedia = sanitizeCaptionForPublish(dirtyCaption, {
    hasMedia: false,
  });
  if (/swipe/i.test(cleanedNoMedia)) {
    throw new Error("sanitize failed: swipe left without media");
  }

  const pkg = {
    postType: "carousel_static",
    topic: "Verify media attach",
    caption: dirtyCaption,
    hook: "Verify media attach",
    firstComment: "Comment plan",
    hashtags: ["#ProductStudio"],
    cta: { inPost: "Ask for a 24h plan", softVsHard: "soft" },
    patternIdsUsed: [],
    media: {
      format: "carousel_pdf",
      aspectRatio: "4:5",
      recommendedSizePx: "1080x1350",
      fileType: "PNG",
    },
    visualBrief: {
      concept: "test",
      composition: "layered",
      typography: "sans",
      colorDirection: "dark",
      mustInclude: [],
      mustAvoid: [],
      altText: "test",
    },
    publishDetails: {
      suggestedDayparts: [],
      timezoneHint: "UTC",
      employeeAmplificationNote: "",
      linkPlacement: "none",
      mentionSuggestions: [],
      accessibilityChecklist: [],
      characterCount: dirtyCaption.length,
      estimatedReadSeconds: 10,
    },
    brandVoiceNotes: [],
    originalityNotes: [],
    minuteDetails: {
      lineBreaksStrategy: "",
      emojiPolicy: "",
      punctuationStyle: "",
      spellingLocale: "en-GB",
      followUpCommentIdeas: [],
    },
    qualityChecklist: [],
    complianceNotes: "",
    audienceSegment: "testers",
    suggestedPostingWindow: "",
  } as LinkedInStaticPostPackage;

  process.env.AYRSHARE_DRY_RUN = "1";
  const published = await publishViaAyrshare({
    package: pkg,
    mediaUrls: paths,
    dryRun: true,
  });

  const payload = published.requestPayload ?? {};
  const mediaUrls = payload.mediaUrls as string[] | undefined;
  if (!mediaUrls?.length) {
    console.error("FAIL: requestPayload.mediaUrls missing", published);
    process.exit(1);
  }
  if (mediaUrls.length < 3) {
    console.error("FAIL: expected 3 mediaUrls, got", mediaUrls.length);
    process.exit(1);
  }
  if (!published.ok) {
    console.error("FAIL: publish not ok", published);
    process.exit(1);
  }

  console.log("PASS verify-ayrshare-media");
  console.log(
    JSON.stringify(
      {
        mediaUrlsCount: mediaUrls.length,
        mediaUrls,
        captionHasInternalNote: /Soft reply CTA/i.test(String(payload.post)),
        captionHasSwipe: /swipe/i.test(String(payload.post)),
        mode: published.manifest.mode,
      },
      null,
      2,
    ),
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
