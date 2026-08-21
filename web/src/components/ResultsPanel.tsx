import type { GenerateResult, PostTypeOption } from "../types";
import {
  collectImages,
  publishUrlFrom,
  resolveImageSrc,
} from "../types";
import { CopyButton } from "./CopyButton";

type Props = {
  result: GenerateResult | null;
  selectedOption?: PostTypeOption;
  onCopied: (label: string) => void;
};

function dimLabel(key: string): string {
  return key
    .replace(/([A-Z])/g, " $1")
    .replace(/^./, (c) => c.toUpperCase())
    .trim();
}

/** Show Max Pack fallback banner at most once per browser session. */
function shouldShowMaxPackBannerOnce(): boolean {
  try {
    const key = "pf_max_pack_banner_shown";
    if (sessionStorage.getItem(key) === "1") return false;
    sessionStorage.setItem(key, "1");
    return true;
  } catch {
    return true;
  }
}

export function ResultsPanel({ result, selectedOption, onCopied }: Props) {
  if (!result) {
    return (
      <section className="panel panel-results" aria-live="polite">
        <div className="results-empty">
          <strong>Package preview</strong>
          <p>
            Pick a mode, set an angle, generate. Copy, images, agents, and
            publish URL land here.
          </p>
        </div>
      </section>
    );
  }

  const pkg = result.package;
  const agents = result.agentsInvolved ?? {
    copy:
      result.agentRan ||
      selectedOption?.agent ||
      selectedOption?.label ||
      result.postType,
  };
  const loops = result.loops ?? { copy: result.loopsRun };
  const images = collectImages(result);
  const postUrl = publishUrlFrom(result);

  const checklist =
    pkg.qualityChecklist ??
    pkg.publishDetails.accessibilityChecklist.map((item) => ({
      item,
      passed: true,
    }));

  const criticDims = Object.entries(result.criticFinal.dimensions);
  const missingImagesBlocked =
    result.publishResult &&
    !result.publishResult.ok &&
    /missing_images|missing_publish_media|without images|No image files/i.test(
      `${result.publishResult.error ?? ""} ${result.publishResult.message ?? ""}`,
    );
  const publishSucceededLive =
    Boolean(postUrl) &&
    Boolean(result.publishResult?.ok) &&
    !result.publishResult?.dryRun;
  const publishOkWithoutThumbs = publishSucceededLive && images.length === 0;

  const imagesBlock =
    images.length > 0 ? (
      <div className="block">
        <h3>
          Generated images{" "}
          <span className="inline-count">{images.length}</span>
          {result.meta.imageProvider === "canva" ||
          result.canvaDesign ||
          result.meta.canvaDesign ? (
            <span className="badge-ai" style={{ marginLeft: "0.5rem" }}>
              Sharp PNG + Canva brief
            </span>
          ) : null}
        </h3>
        <div className="thumb-grid">
          {images.map((img, i) => {
            const src = resolveImageSrc(img);
            const label =
              img.role ||
              (img.slide_index || img.slideIndex
                ? `Slide ${img.slide_index ?? img.slideIndex}`
                : `Image ${i + 1}`);
            return (
              <figure className="thumb" key={`${img.path}-${i}`}>
                {src ? (
                  <a href={src} target="_blank" rel="noreferrer">
                    <img src={src} alt={pkg.visualBrief.altText || label} />
                  </a>
                ) : (
                  <div className="thumb-missing">No URL</div>
                )}
                <figcaption>
                  {label}
                  {src ? (
                    <>
                      <br />
                      <code>{src}</code>
                    </>
                  ) : null}
                </figcaption>
              </figure>
            );
          })}
        </div>
      </div>
    ) : null;

  return (
    <section className="panel panel-results" aria-live="polite">
      {result.meta.copyFallbackFrom === "ayrshare_max_pack" &&
      shouldShowMaxPackBannerOnce() ? (
        <div className="fallback-banner">
          Legacy Ayrshare AI hit Max Pack — used local craft instead. Default
          path is <strong>Local (Cursor + Canva)</strong> with{" "}
          <code>AYRSHARE_AI_GENERATE=0</code>. Live craft needs{" "}
          <code>LLM_PROVIDER=cursor</code> + <code>CURSOR_API_KEY</code>.
        </div>
      ) : null}
      {result.warnings?.length ? (
        <div className="fallback-banner" role="status">
          Generated with warnings ({result.warnings.length}). Review polish notes
          before publish.
          <ul>
            {result.warnings.slice(0, 5).map((w) => (
              <li key={w.slice(0, 80)}>{w}</li>
            ))}
          </ul>
        </div>
      ) : null}
      {missingImagesBlocked || publishOkWithoutThumbs ? (
        <div className="error-banner" role="alert">
          <strong>Images required before LinkedIn publish</strong>
          <p style={{ margin: "0.35rem 0 0" }}>
            {result.publishResult?.message ||
              "Text-only posts are blocked. Use Post to LinkedIn (forces image generation) and confirm thumbnails below before posting."}
          </p>
        </div>
      ) : null}
      {imagesBlock}
      <div className="meta-row">
        {agents.fields ? (
          <span className="chip">{agents.fields}</span>
        ) : (
          <span className="chip">FieldGenerator</span>
        )}
        <span className="chip accent">{agents.copy}</span>
        {agents.image ? <span className="chip">{agents.image}</span> : null}
        {agents.publish ? (
          <span className="chip">{agents.publish}</span>
        ) : null}
        <span className="chip">
          Loops · fields {loops.fields ?? 1} · copy {loops.copy}
          {typeof loops.image === "number" ? ` · image ${loops.image}` : ""}
          {typeof loops.publish === "number"
            ? ` · publish ${loops.publish}`
            : ""}
        </span>
        <span className={`chip${result.ok ? " ok" : ""}`}>
          {result.ok ? "Generated" : "Failed"}
        </span>
        <span className={`chip${result.criticFinal.passed ? " ok" : ""}`}>
          Critic {result.criticFinal.passed ? "pass" : "revise"} ·{" "}
          {result.criticFinal.averageScore.toFixed(1)}/10
        </span>
        {result.meta.copyMode === "local_template" ||
        result.meta.provider === "local-template" ? (
          <span className="chip">Local template · needs LLM key</span>
        ) : result.dryRun || result.meta.mock ? (
          <span className="chip">Mock / dry-run</span>
        ) : (
          <span className="chip">{result.meta.provider}</span>
        )}
      </div>

      <div className="block agents-block">
        <h3>Agents involved</h3>
        <dl className="kv">
          <div>
            <dt>Fields</dt>
            <dd>{agents.fields ?? "FieldGenerator"}</dd>
          </div>
          <div>
            <dt>Copy</dt>
            <dd>{agents.copy}</dd>
          </div>
          <div>
            <dt>Image</dt>
            <dd>{agents.image ?? "— (text only)"}</dd>
          </div>
          <div>
            <dt>Publish</dt>
            <dd>{agents.publish ?? "—"}</dd>
          </div>
          <div>
            <dt>Loop counts</dt>
            <dd>
              {typeof loops.fields === "number" ? `Fields: ${loops.fields} · ` : ""}
              Copy/critic: {loops.copy}
              {typeof result.imageLoopsRun === "number" ||
              typeof loops.image === "number"
                ? ` · Image: ${loops.image ?? result.imageLoopsRun}`
                : ""}
              {typeof loops.publish === "number"
                ? ` · Publish: ${loops.publish}`
                : ""}
            </dd>
          </div>
        </dl>
      </div>

      {(() => {
        const gf =
          result.generated_fields ?? result.package.generated_fields ?? null;
        if (!gf) return null;
        return (
          <div className="block fields-applied">
            <h3>
              Generated fields{" "}
              <span className="badge-ai">
                {gf.source === "ai"
                  ? "AI generated"
                  : gf.source === "mixed"
                    ? "AI + edits"
                    : "User provided"}
              </span>
            </h3>
            <p className="caption" style={{ marginBottom: "0.65rem" }}>
              Applied to copy specialists, image prompts, and publish metadata.
            </p>
            <dl className="kv">
              <div>
                <dt>Topic</dt>
                <dd>{gf.topic}</dd>
              </div>
              <div>
                <dt>Offer</dt>
                <dd>{gf.offer}</dd>
              </div>
              <div>
                <dt>Audience</dt>
                <dd>{gf.audience}</dd>
              </div>
              <div>
                <dt>Proof metric</dt>
                <dd>{gf.proof_metric}</dd>
              </div>
              <div>
                <dt>CTA preference</dt>
                <dd>{gf.cta_preference}</dd>
              </div>
              {gf.rationale ? (
                <div>
                  <dt>Rationale</dt>
                  <dd>{gf.rationale}</dd>
                </div>
              ) : null}
            </dl>
          </div>
        );
      })()}

      {result.publishResult && !postUrl && !result.publishResult.ok ? (
        <div className="block publish-banner publish-banner--mock">
          <h3>
            {result.publishResult.error === "missing_linkedin_access_token" ||
            result.publishResult.error === "missing_linkedin_author_urn" ||
            /LINKEDIN_ACCESS_TOKEN/i.test(
              `${result.publishResult.error ?? ""} ${result.publishResult.message ?? ""}`,
            )
              ? "Publish blocked — paste LINKEDIN_ACCESS_TOKEN in .env"
              : result.publishResult.error ===
                  "mock_copy_blocked_for_live_publish"
                ? "Publish blocked — add craft LLM (Cursor preferred)"
                : "Publish blocked"}
          </h3>
          <p className="caption" style={{ marginTop: "0.45rem" }}>
            {result.publishResult.error === "mock_copy_blocked_for_live_publish"
              ? "Hybrid live publish needs craft copy. Prefer Cursor (LLM_PROVIDER=cursor + CURSOR_API_KEY), or use OpenAI/Anthropic as fallback. Paste into .env, restart the servers, then generate again."
              : result.publishResult.error === "missing_linkedin_access_token"
                ? "paste LINKEDIN_ACCESS_TOKEN in .env (keep LINKEDIN_AUTHOR_URN=urn:li:organization:120904548 and LINKEDIN_DRY_RUN=0). See LINKEDIN_TOKEN_SETUP.md. Download package is still saved below."
                : result.publishResult.message ||
                  result.publishResult.error ||
                  "Publish failed."}
          </p>
          {result.publishResult.error === "mock_copy_blocked_for_live_publish" ||
          result.publishResult.error === "missing_linkedin_access_token" ||
          result.publishResult.error === "missing_linkedin_author_urn" ||
          result.publishResult.setupHints ? (
            <div className="setup-hints">
              <ol className="setup-hints__steps">
                <li>
                  Get a key:{" "}
                  {(
                    result.publishResult.setupHints?.links ?? [
                      {
                        label: "Cursor API keys",
                        href: "https://cursor.com/dashboard/api",
                      },
                      {
                        label: "OpenAI API keys",
                        href: "https://platform.openai.com/api-keys",
                      },
                      {
                        label: "Anthropic API keys",
                        href: "https://console.anthropic.com/settings/keys",
                      },
                    ]
                  ).map((link, i, arr) => (
                    <span key={link.href}>
                      <a href={link.href} target="_blank" rel="noreferrer">
                        {link.label}
                      </a>
                      {i < arr.length - 1 ? " or " : ""}
                    </span>
                  ))}
                </li>
                <li>
                  Add to{" "}
                  <code>
                    {result.publishResult.setupHints?.envFile ??
                      "linkedin-post-factory/.env"}
                  </code>
                  :
                  <pre className="setup-hints__code">{(
                    result.publishResult.setupHints?.envLines ?? [
                      "LLM_PROVIDER=cursor",
                      "CURSOR_API_KEY=",
                      "# optional: OPENAI_API_KEY= or ANTHROPIC_API_KEY=",
                    ]
                  ).join("\n")}</pre>
                </li>
                <li>
                  {result.publishResult.setupHints?.afterSave ??
                    "Restart npm run dev, then run Hybrid publish again."}
                </li>
              </ol>
              <div className="error-actions" style={{ marginTop: "0.65rem" }}>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => {
                    const lines = (
                      result.publishResult?.setupHints?.envLines ?? [
                        "LLM_PROVIDER=cursor",
                        "CURSOR_API_KEY=",
                        "# optional: OPENAI_API_KEY= or ANTHROPIC_API_KEY=",
                      ]
                    ).join("\n");
                    void navigator.clipboard.writeText(lines).then(() => {
                      onCopied(".env lines");
                    });
                  }}
                >
                  Copy .env lines
                </button>
                {result.publishResult.error ===
                  "missing_linkedin_access_token" ||
                result.publishResult.error === "missing_linkedin_author_urn" ? (
                  <a
                    className="btn btn-ghost"
                    href="https://www.linkedin.com/developers/apps"
                    target="_blank"
                    rel="noreferrer"
                  >
                    Open LinkedIn Developers
                  </a>
                ) : (
                  <>
                    <a
                      className="btn btn-ghost"
                      href="https://cursor.com/dashboard/api"
                      target="_blank"
                      rel="noreferrer"
                    >
                      Open Cursor keys
                    </a>
                    <a
                      className="btn btn-ghost"
                      href="https://platform.openai.com/api-keys"
                      target="_blank"
                      rel="noreferrer"
                    >
                      Open OpenAI keys
                    </a>
                    <a
                      className="btn btn-ghost"
                      href="https://console.anthropic.com/settings/keys"
                      target="_blank"
                      rel="noreferrer"
                    >
                      Open Anthropic keys
                    </a>
                  </>
                )}
              </div>
              <p className="caption" style={{ marginTop: "0.55rem" }}>
                {result.publishResult.setupHints?.lastResort ??
                  "Last resort only: ALLOW_MOCK_PUBLISH=1 (weak template copy live — not recommended)."}
              </p>
            </div>
          ) : null}
        </div>
      ) : null}

      {result.publishResult?.mode === "download" ||
      result.publishResult?.mode === "taplio" ||
      (result.publishResult?.ok &&
        !postUrl &&
        (result.publishResult.paths ||
          result.publishResult.manifest?.mode === "download")) ? (
        <div className="block publish-banner publish-banner--mock">
          <h3>
            {result.publishResult?.mode === "taplio"
              ? "Taplio package ready"
              : "Download images + copy caption"}
          </h3>
          <p className="caption" style={{ marginTop: "0.45rem" }}>
            {result.publishResult?.message ||
              "No live LinkedIn post — use the PNGs below and copy the caption to post manually or in Taplio."}
          </p>
          <div className="toolbar" style={{ marginTop: "0.65rem" }}>
            <CopyButton
              label="Copy caption"
              getText={() => pkg.caption}
              onCopied={onCopied}
            />
            {result.publishResult.paths?.caption ? (
              <a
                className="btn btn-secondary"
                href={`/${result.publishResult.paths.caption}`}
                target="_blank"
                rel="noreferrer"
              >
                Open caption file
              </a>
            ) : null}
            {images[0] ? (
              <a
                className="btn btn-ghost"
                href={resolveImageSrc(images[0]) ?? "#"}
                target="_blank"
                rel="noreferrer"
              >
                Open first PNG
              </a>
            ) : null}
          </div>
        </div>
      ) : null}

      {postUrl && images.length > 0 ? (
        <div
          className={`block publish-banner${
            result.publishResult?.dryRun ? " publish-banner--mock" : ""
          }`}
        >
          <h3>
            {result.publishResult?.dryRun
              ? "Not posted (dry-run / mock)"
              : "Posted to LinkedIn (with images)"}
          </h3>
          <a href={postUrl} target="_blank" rel="noreferrer">
            {postUrl}
          </a>
          {result.publishResult?.dryRun || result.publishResult?.message ? (
            <p className="caption" style={{ marginTop: "0.45rem" }}>
              {result.publishResult.message ||
                "Dry-run / mock URL only — nothing was published to the company page."}
            </p>
          ) : null}
        </div>
      ) : null}

      {(() => {
        const canva = result.canvaDesign ?? result.meta.canvaDesign;
        if (!canva && !result.meta.imageJobId) return null;
        const briefUrl =
          canva?.briefUrl ??
          (result.meta.imageJobId
            ? `/output/images/${result.meta.imageJobId}/canva-design-brief.json`
            : null);
        const prompt = canva?.cursorPrompt ?? "";
        const designUrl = canva?.designUrl;
        return (
          <div className="block canva-block">
            <h3>Canva design</h3>
            <p className="caption" style={{ marginBottom: "0.65rem" }}>
              {canva?.mcpLive
                ? "Canva MCP exported PNGs from Cursor-written prompts."
                : "Cursor-written canvaPrompt + brief ready. Express tries Node Canva MCP; if OAuth blocks, run scripts/run-canva-mcp-job.mts or paste into Agent."}
              {canva?.designId ? (
                <>
                  {" "}
                  Design ID: <code>{canva.designId}</code>
                </>
              ) : null}
            </p>
            <div className="toolbar" style={{ marginBottom: "0.5rem" }}>
              {designUrl ? (
                <a
                  className="btn btn-secondary"
                  href={designUrl}
                  target="_blank"
                  rel="noreferrer"
                >
                  Open in Canva
                </a>
              ) : null}
              {briefUrl ? (
                <a
                  className="btn btn-secondary"
                  href={briefUrl}
                  target="_blank"
                  rel="noreferrer"
                >
                  Open Canva brief
                </a>
              ) : null}
              <CopyButton
                label="Copy canvaPrompt"
                getText={() =>
                  canva?.canvaPrompt ||
                  prompt ||
                  "Generate a LinkedIn design in Canva (generate-design → create-design-from-candidate → export-design png)."
                }
                onCopied={onCopied}
              />
              <CopyButton
                label="Copy generate-design args"
                getText={() =>
                  JSON.stringify(
                    canva?.mcpToolArgs?.["generate-design"] ??
                      canva?.mcpToolArgs ??
                      { note: "Open brief JSON for mcpToolArgs" },
                    null,
                    2,
                  )
                }
                onCopied={onCopied}
              />
            </div>
            {canva?.mcpChecklist?.length ? (
              <ul className="list">
                {canva.mcpChecklist.slice(0, 4).map((step) => (
                  <li key={step.slice(0, 60)}>{step}</li>
                ))}
              </ul>
            ) : (
              <p className="caption">
                See <code>CANVA_WORKFLOW.md</code> for exact clicks today.
              </p>
            )}
          </div>
        );
      })()}

      <div className="toolbar">
        <CopyButton
          label="Copy caption"
          getText={() => pkg.caption}
          onCopied={onCopied}
        />
        <CopyButton
          label="Copy full JSON"
          getText={() => JSON.stringify(result, null, 2)}
          onCopied={onCopied}
        />
      </div>

      <div className="block">
        <h3>Hook</h3>
        <p className="hook">{pkg.hook}</p>
      </div>

      <div className="block">
        <h3>Full post</h3>
        <p className="caption">{pkg.caption}</p>
      </div>

      <div className="block">
        <h3>CTA</h3>
        <dl className="kv">
          <div>
            <dt>In post</dt>
            <dd>{pkg.cta.inPost}</dd>
          </div>
          <div>
            <dt>Style</dt>
            <dd>{pkg.cta.softVsHard}</dd>
          </div>
          {pkg.cta.firstComment ? (
            <div>
              <dt>1st comment</dt>
              <dd>{pkg.cta.firstComment}</dd>
            </div>
          ) : null}
        </dl>
      </div>

      <div className="block">
        <h3>Hashtags</h3>
        <div className="tags">
          {pkg.hashtags.map((tag) => (
            <span className="tag" key={tag}>
              {tag.startsWith("#") ? tag : `#${tag}`}
            </span>
          ))}
        </div>
      </div>

      <div className="block">
        <h3>First comment</h3>
        <p className="caption">{pkg.firstComment}</p>
      </div>

      <div className="block">
        <h3>Visual brief</h3>
        <dl className="kv">
          <div>
            <dt>Concept</dt>
            <dd>{pkg.visualBrief.concept}</dd>
          </div>
          <div>
            <dt>Composition</dt>
            <dd>{pkg.visualBrief.composition}</dd>
          </div>
          <div>
            <dt>Typography</dt>
            <dd>{pkg.visualBrief.typography}</dd>
          </div>
          <div>
            <dt>Colour</dt>
            <dd>{pkg.visualBrief.colorDirection}</dd>
          </div>
          <div>
            <dt>Must include</dt>
            <dd>{pkg.visualBrief.mustInclude.join(" · ")}</dd>
          </div>
          <div>
            <dt>Must avoid</dt>
            <dd>{pkg.visualBrief.mustAvoid.join(" · ")}</dd>
          </div>
        </dl>
      </div>

      <div className="block">
        <h3>Alt text</h3>
        <p className="caption">{pkg.visualBrief.altText}</p>
      </div>

      <div className="block">
        <h3>Media spec</h3>
        <dl className="kv">
          <div>
            <dt>Format</dt>
            <dd>{pkg.media.format}</dd>
          </div>
          <div>
            <dt>Aspect</dt>
            <dd>
              {pkg.media.aspectRatio} · {pkg.media.recommendedSizePx}
            </dd>
          </div>
          <div>
            <dt>File</dt>
            <dd>{pkg.media.fileType}</dd>
          </div>
          {pkg.media.safeMarginNotes ? (
            <div>
              <dt>Margins</dt>
              <dd>{pkg.media.safeMarginNotes}</dd>
            </div>
          ) : null}
        </dl>
      </div>

      {pkg.carouselSlides?.length ? (
        <div className="block">
          <h3>Carousel slides</h3>
          <div className="slides">
            {pkg.carouselSlides.map((slide) => (
              <article className="slide" key={slide.slideNumber}>
                <div className="n">SLIDE {slide.slideNumber}</div>
                <h4>{slide.headline}</h4>
                <p>{slide.body}</p>
                <p style={{ marginTop: "0.45rem" }}>
                  <em>{slide.visualNote}</em>
                </p>
              </article>
            ))}
          </div>
        </div>
      ) : null}

      <div className="block">
        <h3>Publish details</h3>
        <dl className="kv">
          <div>
            <dt>Dayparts</dt>
            <dd>{pkg.publishDetails.suggestedDayparts.join(" · ")}</dd>
          </div>
          <div>
            <dt>Timezone</dt>
            <dd>{pkg.publishDetails.timezoneHint}</dd>
          </div>
          <div>
            <dt>Link</dt>
            <dd>
              {pkg.publishDetails.linkPlacement}
              {pkg.publishDetails.linkUrl
                ? ` · ${pkg.publishDetails.linkUrl}`
                : ""}
            </dd>
          </div>
          <div>
            <dt>Mentions</dt>
            <dd>
              {pkg.publishDetails.mentionSuggestions.length
                ? pkg.publishDetails.mentionSuggestions.join(" · ")
                : "—"}
            </dd>
          </div>
          <div>
            <dt>Chars / read</dt>
            <dd>
              {pkg.publishDetails.characterCount} chars · ~
              {pkg.publishDetails.estimatedReadSeconds}s
            </dd>
          </div>
          <div>
            <dt>Amplify</dt>
            <dd>{pkg.publishDetails.employeeAmplificationNote}</dd>
          </div>
        </dl>
      </div>

      <div className="block">
        <h3>Minute details</h3>
        <dl className="kv">
          <div>
            <dt>Line breaks</dt>
            <dd>{pkg.minuteDetails.lineBreaksStrategy}</dd>
          </div>
          <div>
            <dt>Emoji</dt>
            <dd>{pkg.minuteDetails.emojiPolicy}</dd>
          </div>
          <div>
            <dt>Punctuation</dt>
            <dd>{pkg.minuteDetails.punctuationStyle}</dd>
          </div>
          <div>
            <dt>Spelling</dt>
            <dd>{pkg.minuteDetails.spellingLocale}</dd>
          </div>
          <div>
            <dt>Follow-ups</dt>
            <dd>{pkg.minuteDetails.followUpCommentIdeas.join(" · ")}</dd>
          </div>
        </dl>
      </div>

      <div className="block">
        <h3>Pattern IDs</h3>
        <div className="tags">
          {(pkg.patternIdsUsed.length
            ? pkg.patternIdsUsed
            : result.meta.patternIdsMapped
          ).map((id) => (
            <span className="tag" key={id}>
              {id}
            </span>
          ))}
        </div>
      </div>

      <div className="block">
        <h3>Voice & originality</h3>
        <ul className="list">
          {pkg.brandVoiceNotes.map((n) => (
            <li key={`v-${n}`}>{n}</li>
          ))}
          {pkg.originalityNotes.map((n) => (
            <li key={`o-${n}`}>{n}</li>
          ))}
        </ul>
      </div>

      <div className="block">
        <h3>Checklist</h3>
        <ul className="checklist">
          {checklist.map((row, i) => {
            const item = typeof row === "string" ? row : row.item;
            const passed = typeof row === "string" ? true : row.passed;
            return (
              <li key={`${item}-${i}`}>
                <span
                  className={`check ${passed ? "pass" : "fail"}`}
                  aria-hidden
                />
                <span>
                  {item}
                  {typeof row !== "string" && "note" in row && row.note
                    ? ` — ${row.note}`
                    : ""}
                </span>
              </li>
            );
          })}
        </ul>
      </div>

      <div className="block">
        <h3>Critic report</h3>
        <p className="caption" style={{ marginBottom: "0.75rem" }}>
          {result.criticFinal.summary}
        </p>
        <div className="scores">
          {criticDims.map(([key, dim]) => (
            <div className="score" key={key}>
              <strong>
                {dimLabel(key)}
                <span>{dim.score}/10</span>
              </strong>
              <p>{dim.notes}</p>
            </div>
          ))}
        </div>
        {result.criticFinal.revisionRequests.length ? (
          <>
            <h3 style={{ marginTop: "0.9rem" }}>Revision notes</h3>
            <ul className="list">
              {result.criticFinal.revisionRequests.map((n) => (
                <li key={n}>{n}</li>
              ))}
            </ul>
          </>
        ) : null}
      </div>
    </section>
  );
}
