import path from "node:path";
import { orchestrate } from "../agents/orchestrator.js";
import {
  plannedImageCount,
  runImageOrchestrator,
} from "../agents/images/imageOrchestrator.js";
import { IMAGE_PROMPT_MAX_LOOPS } from "../agents/images/imageCritic.js";
import { publishToLinkedIn } from "../agents/publish/linkedinPublisher.js";
import { saveDownloadPackage } from "../agents/publish/downloadPackage.js";
import { publishViaTaplio } from "../agents/publish/taplioPublisher.js";
import {
  collectCanvaExportHttpsUrls,
  publishViaAyrshare,
} from "../agents/thirdParty/ayrsharePublisher.js";
import { normalizePostType } from "../agents/registry.js";
import {
  getAyrshareConfig,
  getConfig,
  getLinkedInConfig,
  hasCraftLlmCredentials,
  PROJECT_ROOT,
  resolvePublishVia,
} from "../config.js";
import { loadAllData } from "../loaders/dataLoader.js";
import {
  assertPublishableMedia,
  MISSING_PUBLISH_MEDIA_ERROR,
  MissingPublishMediaError,
  resolveExistingPngPaths,
} from "../lib/assertPublishMedia.js";
import {
  expectedImageCount,
  imageAgentNameFor,
  IMAGE_ORCHESTRATOR_AGENT,
  PUBLISH_AGENT,
} from "../lib/imagePlan.js";
import {
  FREE_PLAN_WARNING,
  resolvePublishableCta,
  sanitizeCaptionForPublish,
} from "../lib/publishCaption.js";
import {
  GenerateRequestSchema,
  type GenerateInputs,
  type GenerateRequest,
  type GenerateResult,
  type GeneratedImage,
  type GeneratorEngine,
  type PostType,
  type PublishResult,
  type PublishVia,
} from "../types.js";

function hasLlmApiKey(): boolean {
  return hasCraftLlmCredentials();
}

function allowMockLivePublish(): boolean {
  return process.env.ALLOW_MOCK_PUBLISH === "1";
}

export interface GeneratePostArgs {
  /** Engine ID or data-contract ID from `data/post_types.json`. */
  postType: PostType | string;
  /** Optional — Field Generator fills when omitted. */
  topic?: string;
  inputs?: GenerateInputs;
  dryRun?: boolean;
  generateImages?: boolean;
  publish?: boolean;
  /** Override LinkedIn dry-run for the publish step only. */
  linkedinDryRun?: boolean;
  /** local specialists | Ayrshare | hybrid (Ayrshare copy + local images). */
  generatorEngine?: GeneratorEngine;
  /** local LinkedInPublisher | Ayrshare connector | auto. */
  publishVia?: PublishVia;
  /**
   * When true with all five fields provided, skip AI field generation.
   * Otherwise fields are always generated (user overrides still win).
   */
  fieldsLocked?: boolean;
  /** Preserve AI/mixed provenance when locking UI-proposed fields. */
  lockedSource?: "ai" | "user" | "mixed";
}

function toPublicImageUrl(img: GeneratedImage): GeneratedImage {
  const rel = img.path.replace(/\\/g, "/").replace(/^\.\//, "");
  const webPath = rel.startsWith("/") ? rel : `/${rel}`;
  // Prefer HTTP-servable path over file:// for the Vite/UI proxy.
  if (!img.url || img.url.startsWith("file:")) {
    return { ...img, url: webPath };
  }
  return { ...img, url: img.url.startsWith("/") ? img.url : webPath };
}

function normalizePublishResult(raw: {
  ok: boolean;
  dryRun?: boolean;
  linkedin_post_id?: string | null;
  linkedin_post_url?: string | null;
  upload_results?: PublishResult["upload_results"];
  manifest?: unknown;
  requestPayload?: unknown;
  error?: string;
  message?: string;
  agentRan?: string;
  warnings?: string[];
  freePlanWatermark?: boolean;
  mode?: string;
  setupHints?: PublishResult["setupHints"];
  paths?: PublishResult extends { paths?: infer P } ? P : unknown;
}): PublishResult {
  const url = raw.linkedin_post_url ?? null;
  const dryRun = Boolean(raw.dryRun);
  const message =
    raw.message ||
    raw.error ||
    (dryRun
      ? "DRY-RUN / MOCK — fake post URL only; nothing was published to LinkedIn."
      : undefined);
  return {
    ok: raw.ok,
    dryRun,
    url,
    postUrl: url,
    linkedin_post_url: url,
    linkedin_post_id: raw.linkedin_post_id ?? null,
    id: raw.linkedin_post_id ?? null,
    upload_results: raw.upload_results ?? [],
    manifest:
      raw.manifest && typeof raw.manifest === "object"
        ? (raw.manifest as Record<string, unknown>)
        : undefined,
    requestPayload:
      raw.requestPayload && typeof raw.requestPayload === "object"
        ? (raw.requestPayload as Record<string, unknown>)
        : undefined,
    message,
    error: raw.error,
    agentRan: raw.agentRan ?? PUBLISH_AGENT,
    ...(raw.mode ? { mode: raw.mode } : {}),
    ...(raw.paths ? { paths: raw.paths as PublishResult["paths"] } : {}),
    ...(raw.setupHints ? { setupHints: raw.setupHints } : {}),
    ...(raw.warnings?.length ? { warnings: raw.warnings } : {}),
    ...(raw.freePlanWatermark !== undefined
      ? { freePlanWatermark: raw.freePlanWatermark }
      : {}),
  };
}

/**
 * Public API for sibling UI / services.
 * Pipeline: fields → copy/critic → optional images → optional publish.
 * `generatePost({ postType, topic?, inputs, generateImages, publish })`
 */
export async function generatePost(
  args: GeneratePostArgs,
): Promise<GenerateResult> {
  const postType = normalizePostType(String(args.postType));
  const publish = Boolean(args.publish);
  const cfgDefaults = getConfig({ dryRun: args.dryRun });
  const generatorEngine: GeneratorEngine =
    args.generatorEngine ?? cfgDefaults.generatorEngine ?? "local";
  const resolvedPublishVia = resolvePublishVia(args.publishVia, generatorEngine);
  // Publish always generates image assets so LinkedIn / Taplio / download can attach media.
  const generateImages = Boolean(args.generateImages) || publish;

  const request: GenerateRequest = GenerateRequestSchema.parse({
    postType,
    topic: args.topic ?? "",
    inputs: args.inputs ?? {},
    dryRun: args.dryRun,
    generateImages,
    publish,
    generatorEngine,
    publishVia: args.publishVia ?? cfgDefaults.publishVia ?? "auto",
    fieldsLocked: args.fieldsLocked === true,
    lockedSource: args.lockedSource,
  });

  const base = await orchestrate(request);
  const planned = plannedImageCount(base.package);
  const expected =
    planned > 0 ? planned : expectedImageCount(postType, request.inputs);

  let result: GenerateResult = {
    ...base,
    generated_fields: base.generated_fields,
    expectedImageCount: expected,
    agentsInvolved: {
      fields: base.agentsInvolved?.fields ?? "FieldGenerator",
      copy: base.agentRan ?? postType,
    },
    loops: {
      fields: base.loops?.fields ?? 1,
      copy: base.loopsRun,
    },
    meta: {
      ...base.meta,
      generateImages,
      publish,
      fieldsSource: base.generated_fields.source,
      generatorEngine,
      effectiveCopyEngine:
        base.meta.effectiveCopyEngine ??
        (base.meta.copyFallbackFrom ? "local" : generatorEngine),
      publishVia: resolvedPublishVia,
      // Legacy label only when explicitly publishing via Ayrshare.
      thirdPartyProvider:
        resolvedPublishVia === "ayrshare" ? "ayrshare" : undefined,
      copyFallbackFrom: base.meta.copyFallbackFrom,
      copyFallbackReason: base.meta.copyFallbackReason,
    },
  };

  // hybrid + third_party (when images requested): local/Canva image agents
  if (generateImages) {
    let images: GeneratedImage[] | undefined = result.package.generated_images
      ?.length
      ? result.package.generated_images.map(toPublicImageUrl)
      : undefined;
    let canvaDesign: GenerateResult["canvaDesign"] =
      result.canvaDesign ?? result.meta.canvaDesign;
    let imageJobId =
      result.meta.imageJobId ??
      (images?.[0]?.path?.match(/output\/images\/([^/]+)\//)?.[1]);
    const cfgForImages = getConfig({ dryRun: result.dryRun });

    // Images may already exist from critique-loop orchestrator; still attach Canva meta.
    if (!images?.length || !canvaDesign) {
      const data = await loadAllData(cfgForImages.dataDir);
      const imageRun = await runImageOrchestrator({
        pkg: {
          ...result.package,
          generated_fields: result.generated_fields,
        },
        brief: data.brief,
        dryRun: result.dryRun,
        critiquePrompts: true,
        jobId: imageJobId,
      });
      if (!images?.length) {
        images = imageRun.generated_images.map(toPublicImageUrl);
      }
      canvaDesign =
        canvaDesign ??
        (imageRun.canvaDesign as GenerateResult["canvaDesign"]);
      imageJobId = imageJobId ?? imageRun.jobId;
    }

    const usingCanva = cfgForImages.imageProvider === "canva";
    const canvaLive = Boolean(
      (canvaDesign as { mcpLive?: boolean } | undefined)?.mcpLive,
    );
    const imageAgent = usingCanva
      ? canvaLive
        ? `${IMAGE_ORCHESTRATOR_AGENT} → CanvaMcpClient (Cursor prompt → PNG)`
        : `${IMAGE_ORCHESTRATOR_AGENT} → CanvaImageAgent (prompt + brief; MCP fallback)`
      : `${IMAGE_ORCHESTRATOR_AGENT} → ${imageAgentNameFor(postType)}`;

    result = {
      ...result,
      package: {
        ...result.package,
        generated_fields: result.generated_fields,
        generated_images: images,
      },
      generatedImages: images,
      generated_images: images,
      expectedImageCount: images.length || expected,
      imageLoopsRun: images.length ? IMAGE_PROMPT_MAX_LOOPS : 0,
      canvaDesign,
      agentsInvolved: {
        fields: result.agentsInvolved?.fields ?? "FieldGenerator",
        copy: result.agentsInvolved?.copy ?? result.agentRan ?? postType,
        image: imageAgent,
      },
      loops: {
        fields: result.loops?.fields ?? 1,
        copy: result.loopsRun,
        image: images.length ? IMAGE_PROMPT_MAX_LOOPS : 0,
      },
      meta: {
        ...result.meta,
        imageProvider: cfgForImages.imageProvider,
        imageJobId,
        canvaDesign,
      },
    };
  }

  if (publish) {
    let publishResult: PublishResult;
    let publishAgent = PUBLISH_AGENT;
    let linkedin_post_url: string | null = null;
    let linkedin_post_id: string | null = null;
    let upload_results: PublishResult["upload_results"] = [];

    const imagesForPublish =
      result.generatedImages ?? result.generated_images ?? [];

    // HARD GATE: never publish without real PNG files on disk.
    const pngPaths = await resolveExistingPngPaths(imagesForPublish);
    if (imagesForPublish.length === 0 || pngPaths.length === 0) {
      publishResult = {
        ok: false,
        dryRun: false,
        linkedin_post_url: null,
        linkedin_post_id: null,
        upload_results: [],
        message:
          "No image files to attach. Post to LinkedIn always generates PNGs — retry, or switch to Text + images first. Text-only LinkedIn posts are blocked.",
        error: "missing_images — PNG files required before publish",
        agentRan: PUBLISH_AGENT,
        manifest: {
          mode: "blocked_no_images",
          postType,
          generatedImageCount: imagesForPublish.length,
          pngOnDisk: pngPaths.length,
        },
      };
      result = {
        ...result,
        publishResult,
        linkedin_post_url: null,
        linkedin_post_id: null,
        upload_results: [],
        agentsInvolved: {
          fields: result.agentsInvolved?.fields ?? "FieldGenerator",
          copy: result.agentsInvolved?.copy ?? result.agentRan ?? postType,
          image: result.agentsInvolved?.image,
          publish: PUBLISH_AGENT,
        },
        loops: {
          fields: result.loops?.fields ?? 1,
          copy: result.loops?.copy ?? result.loopsRun,
          image: result.loops?.image,
          publish: 1,
        },
        meta: { ...result.meta, publishVia: resolvedPublishVia },
      };
      return result;
    }

    // Live publish with mock/dry-run specialist copy → weak captions. Require LLM
    // (or Max Pack Ayrshare AI) unless ALLOW_MOCK_PUBLISH=1.
    const ayrCfgEarly = getAyrshareConfig(
      args.linkedinDryRun !== undefined
        ? { dryRun: args.linkedinDryRun }
        : undefined,
    );
    const mockCopy =
      Boolean(result.dryRun) || Boolean(result.meta?.mock);
    if (
      resolvedPublishVia === "ayrshare" &&
      !ayrCfgEarly.dryRun &&
      mockCopy &&
      !hasLlmApiKey() &&
      !allowMockLivePublish()
    ) {
      publishResult = {
        ok: false,
        dryRun: false,
        linkedin_post_url: null,
        linkedin_post_id: null,
        upload_results: [],
        message:
          "Live LinkedIn publish blocked: craft copy needs an LLM. Prefer Cursor — set LLM_PROVIDER=cursor and CURSOR_API_KEY (from https://cursor.com/dashboard/api) in linkedin-post-factory/.env, restart npm run dev, then generate again. Optional fallbacks: OPENAI_API_KEY or ANTHROPIC_API_KEY. Hybrid/Third-party with Ayrshare Max Pack can also generate copy. Do not use ALLOW_MOCK_PUBLISH unless you accept weak template captions live.",
        error: "mock_copy_blocked_for_live_publish",
        agentRan: PUBLISH_AGENT,
        setupHints: {
          envFile: "linkedin-post-factory/.env",
          envLines: [
            "LLM_PROVIDER=cursor",
            "CURSOR_API_KEY=",
            "# optional fallbacks:",
            "# OPENAI_API_KEY=sk-...",
            "# ANTHROPIC_API_KEY=sk-ant-...",
          ],
          links: [
            {
              label: "Get Cursor API key",
              href: "https://cursor.com/dashboard/api",
            },
            {
              label: "Get OpenAI API key",
              href: "https://platform.openai.com/api-keys",
            },
            {
              label: "Get Anthropic API key",
              href: "https://console.anthropic.com/settings/keys",
            },
          ],
          afterSave: "Restart npm run dev, then run Hybrid publish again.",
          lastResort:
            "ALLOW_MOCK_PUBLISH=1 posts local template copy live — not recommended.",
        },
        manifest: {
          mode: "blocked_no_llm_key",
          reason: "local_template_or_dry_run_copy",
        },
      };
      result = {
        ...result,
        publishResult,
        linkedin_post_url: null,
        linkedin_post_id: null,
        upload_results: [],
        agentsInvolved: {
          fields: result.agentsInvolved?.fields ?? "FieldGenerator",
          copy: result.agentsInvolved?.copy ?? result.agentRan ?? postType,
          image: result.agentsInvolved?.image,
          publish: PUBLISH_AGENT,
        },
        loops: {
          fields: result.loops?.fields ?? 1,
          copy: result.loops?.copy ?? result.loopsRun,
          image: result.loops?.image,
          publish: 1,
        },
        meta: { ...result.meta, publishVia: resolvedPublishVia },
      };
      return result;
    }

    // Sanitize caption before any publisher (strip internal CTA notes / swipe-without-media).
    const hasMediaPlanned = imagesForPublish.length > 0;
    const cleanCaption = sanitizeCaptionForPublish(result.package.caption, {
      hasMedia: hasMediaPlanned,
    });
    const fields = result.generated_fields ?? result.package.generated_fields;
    const cleanCta = resolvePublishableCta(
      fields?.cta_preference ?? result.package.cta?.inPost,
      fields?.offer ?? result.package.cta?.inPost ?? "",
    );
    const publishPackage = {
      ...result.package,
      caption: cleanCaption,
      hook: hasMediaPlanned
        ? result.package.hook
        : result.package.hook.replace(/\bswipe\b/gi, "read"),
      cta: {
        ...result.package.cta,
        inPost: cleanCta,
      },
      generated_fields: result.generated_fields,
    };

    const imageJobId =
      result.meta.imageJobId ??
      (pngPaths[0]?.match(/output[/\\]images[/\\]([^/\\]+)/)?.[1]);

    const imagesForDisk = (
      result.generatedImages ??
      result.generated_images ??
      []
    ).map((img) => ({
      path: path.isAbsolute(img.path)
        ? img.path
        : path.join(PROJECT_ROOT, img.path),
      url: img.url,
      altText: result.package.visualBrief.altText,
      slideNumber: img.slide_index,
      mimeType: "image/png" as const,
    }));

    if (resolvedPublishVia === "none") {
      const published = await saveDownloadPackage({
        package: publishPackage,
        images: imagesForDisk,
        jobId: imageJobId,
      });
      publishResult = normalizePublishResult(published);
      publishAgent = published.agentRan ?? "DownloadPackage";
      linkedin_post_url = null;
      linkedin_post_id = null;
      upload_results = published.upload_results;
    } else if (resolvedPublishVia === "taplio") {
      const published = await publishViaTaplio({
        package: publishPackage,
        images: imagesForDisk,
        jobId: imageJobId,
      });
      publishResult = normalizePublishResult(published);
      publishAgent = published.agentRan ?? "TaplioPublisher";
      linkedin_post_url = null;
      linkedin_post_id = null;
      upload_results = published.upload_results;
    } else if (resolvedPublishVia === "ayrshare") {
      // LEGACY ONLY — never selected by auto/default.
      const mediaRefs = [
        ...pngPaths,
        ...imagesForPublish.flatMap((img) => {
          const refs: string[] = [];
          if (
            typeof img.url === "string" &&
            (img.url.startsWith("https://") || img.url.startsWith("http://"))
          ) {
            refs.push(img.url);
          }
          return refs;
        }),
      ];

      const ayrCfg = ayrCfgEarly;
      const liveAyrshare = Boolean(ayrCfg.apiKey) && !ayrCfg.dryRun;

      try {
        await assertPublishableMedia({
          images: mediaRefs.map((p) => ({ path: p })),
          live: liveAyrshare,
          label: "generatePost→ayrshare-legacy",
        });
      } catch (err) {
        const msg =
          err instanceof MissingPublishMediaError
            ? err.message
            : MISSING_PUBLISH_MEDIA_ERROR;
        publishResult = {
          ok: false,
          dryRun: false,
          linkedin_post_url: null,
          linkedin_post_id: null,
          upload_results: [],
          message: msg,
          error: "missing_publish_media",
          agentRan: PUBLISH_AGENT,
          manifest: { mode: "blocked_no_media", postType },
        };
        result = {
          ...result,
          publishResult,
          linkedin_post_url: null,
          linkedin_post_id: null,
          upload_results: [],
          agentsInvolved: {
            fields: result.agentsInvolved?.fields ?? "FieldGenerator",
            copy: result.agentsInvolved?.copy ?? result.agentRan ?? postType,
            image: result.agentsInvolved?.image,
            publish: PUBLISH_AGENT,
          },
          loops: {
            fields: result.loops?.fields ?? 1,
            copy: result.loops?.copy ?? result.loopsRun,
            image: result.loops?.image,
            publish: 1,
          },
          meta: { ...result.meta, publishVia: resolvedPublishVia },
        };
        return result;
      }

      let published;
      try {
        published = await publishViaAyrshare({
          package: publishPackage,
          mediaUrls: mediaRefs,
          canvaDesign: result.canvaDesign ?? result.meta.canvaDesign,
          canvaExportUrls: collectCanvaExportHttpsUrls({
            canvaDesign: result.canvaDesign ?? result.meta.canvaDesign,
            package: publishPackage,
            mediaUrls: mediaRefs,
          }),
          dryRun: ayrCfg.dryRun,
        });
      } catch (err) {
        if (err instanceof MissingPublishMediaError) {
          publishResult = {
            ok: false,
            dryRun: false,
            linkedin_post_url: null,
            linkedin_post_id: null,
            upload_results: [],
            message: err.message,
            error: "missing_publish_media",
            agentRan: PUBLISH_AGENT,
            manifest: { mode: "blocked_no_media", postType },
          };
          result = {
            ...result,
            publishResult,
            linkedin_post_url: null,
            linkedin_post_id: null,
            upload_results: [],
            agentsInvolved: {
              fields: result.agentsInvolved?.fields ?? "FieldGenerator",
              copy: result.agentsInvolved?.copy ?? result.agentRan ?? postType,
              image: result.agentsInvolved?.image,
              publish: PUBLISH_AGENT,
            },
            loops: {
              fields: result.loops?.fields ?? 1,
              copy: result.loops?.copy ?? result.loopsRun,
              image: result.loops?.image,
              publish: 1,
            },
            meta: { ...result.meta, publishVia: resolvedPublishVia },
          };
          return result;
        }
        throw err;
      }

      const uploadedMedia = (
        (published.manifest?.mediaUrls as string[] | undefined) ?? []
      ).filter(Boolean);
      if (liveAyrshare && published.ok && uploadedMedia.length < 1) {
        publishResult = {
          ok: false,
          dryRun: false,
          linkedin_post_url: null,
          linkedin_post_id: null,
          upload_results: published.upload_results,
          message: MISSING_PUBLISH_MEDIA_ERROR,
          error: "missing_publish_media",
          agentRan: published.agentRan,
          manifest: {
            mode: "blocked_no_media",
            notes: ["Ayrshare returned ok without mediaUrls — refusing"],
          },
        };
        result = {
          ...result,
          publishResult,
          linkedin_post_url: null,
          linkedin_post_id: null,
          upload_results: published.upload_results,
          agentsInvolved: {
            fields: result.agentsInvolved?.fields ?? "FieldGenerator",
            copy: result.agentsInvolved?.copy ?? result.agentRan ?? postType,
            image: result.agentsInvolved?.image,
            publish: published.agentRan,
          },
          loops: {
            fields: result.loops?.fields ?? 1,
            copy: result.loops?.copy ?? result.loopsRun,
            image: result.loops?.image,
            publish: 1,
          },
          meta: { ...result.meta, publishVia: resolvedPublishVia },
        };
        return result;
      }

      publishResult = normalizePublishResult(published);
      publishAgent = published.agentRan;
      linkedin_post_url = published.linkedin_post_url;
      linkedin_post_id = published.linkedin_post_id;
      upload_results = published.upload_results;

      const warnList = published.warnings?.length
        ? published.warnings
        : [FREE_PLAN_WARNING];
      if (publishResult.manifest) {
        publishResult.manifest = {
          ...publishResult.manifest,
          warnings: warnList,
          freePlanWatermark: published.freePlanWatermark,
          mediaUrls: uploadedMedia,
          legacyAyrshare: true,
        };
      }
      if (publishResult.dryRun) {
        const why = !ayrCfg.apiKey
          ? "AYRSHARE_API_KEY is empty"
          : "AYRSHARE_DRY_RUN=1 (or DRY_RUN=1)";
        publishResult.message = `NOT LIVE — legacy Ayrshare mock (${why}). Prefer Taplio / LinkedIn local / download package.`;
      }
    } else {
      // linkedin_local (default when LinkedIn creds exist)
      const liCfg = getLinkedInConfig(
        args.linkedinDryRun !== undefined
          ? { dryRun: args.linkedinDryRun }
          : undefined,
      );

      const published = await publishToLinkedIn({
        package: publishPackage,
        images: imagesForDisk,
        publish: true,
        linkedinDryRun: args.linkedinDryRun,
      });

      publishResult = normalizePublishResult(published);
      publishAgent = published.agentRan ?? PUBLISH_AGENT;
      linkedin_post_url = published.linkedin_post_url;
      linkedin_post_id = published.linkedin_post_id;
      upload_results = published.upload_results;

      if (publishResult.dryRun) {
        const missingToken = !liCfg.accessToken;
        const missingUrn = !liCfg.authorUrn;
        const why = missingToken
          ? "paste LINKEDIN_ACCESS_TOKEN in .env"
          : missingUrn
            ? "set LINKEDIN_AUTHOR_URN in .env (Beta Works: urn:li:organization:120904548)"
            : "LINKEDIN_DRY_RUN=1";
        const orgHint =
          liCfg.authorUrn && !liCfg.authorUrn.startsWith("urn:li:organization:")
            ? " Author URN is not an organization — company-page posts need urn:li:organization:…."
            : "";
        // When local LinkedIn is dry-run / unconfigured, still return a usable download package.
        const fallback = await saveDownloadPackage({
          package: publishPackage,
          images: imagesForDisk,
          jobId: imageJobId,
        });
        const tokenHints =
          missingToken || missingUrn
            ? {
                envFile: "linkedin-post-factory/.env",
                envLines: [
                  "PUBLISH_VIA=linkedin_local",
                  "LINKEDIN_DRY_RUN=0",
                  "LINKEDIN_ACCESS_TOKEN=",
                  "LINKEDIN_AUTHOR_URN=urn:li:organization:120904548",
                ],
                links: [
                  {
                    label: "LinkedIn token setup",
                    href: "/LINKEDIN_TOKEN_SETUP.md",
                  },
                  {
                    label: "LinkedIn Developers",
                    href: "https://www.linkedin.com/developers/apps",
                  },
                ],
                afterSave:
                  "Paste LINKEDIN_ACCESS_TOKEN, keep LINKEDIN_DRY_RUN=0, restart npm run dev, then Post to LinkedIn again.",
                lastResort:
                  "Download package below still works for manual post. See LINKEDIN_TOKEN_SETUP.md.",
              }
            : undefined;
        publishResult = {
          ...normalizePublishResult(fallback),
          ok: false,
          mode: "download",
          message: `NOT LIVE — LinkedIn local publish blocked (${why}).${orgHint} Download package saved — paste LINKEDIN_ACCESS_TOKEN in .env, keep LINKEDIN_DRY_RUN=0, restart, then Post to LinkedIn again. See LINKEDIN_TOKEN_SETUP.md.`,
          error: missingToken
            ? "missing_linkedin_access_token"
            : missingUrn
              ? "missing_linkedin_author_urn"
              : "linkedin_dry_run",
          setupHints: tokenHints,
          manifest: {
            ...(fallback.manifest ?? {}),
            linkedinMockReason: why,
            mode: "download",
          },
        };
        publishAgent = "DownloadPackage";
        linkedin_post_url = null;
        linkedin_post_id = null;
        upload_results = fallback.upload_results;
      }
    }

    if (publishResult.manifest) {
      publishResult.manifest = {
        ...publishResult.manifest,
        generated_fields: result.generated_fields,
        generatorEngine,
        publishVia: resolvedPublishVia,
      };
    }

    result = {
      ...result,
      publishResult,
      linkedin_post_url,
      linkedin_post_id,
      upload_results,
      agentsInvolved: {
        fields: result.agentsInvolved?.fields ?? "FieldGenerator",
        copy: result.agentsInvolved?.copy ?? result.agentRan ?? postType,
        image: result.agentsInvolved?.image,
        publish: publishAgent,
      },
      loops: {
        fields: result.loops?.fields ?? 1,
        copy: result.loopsRun,
        image: result.imageLoopsRun,
        publish: 1,
      },
      meta: {
        ...result.meta,
        publishVia: resolvedPublishVia,
      },
    };
  }

  return result;
}

export { GenerateRequestSchema, expectedImageCount, plannedImageCount };
export type { GenerateResult, GeneratePostArgs as GeneratePostParams };
