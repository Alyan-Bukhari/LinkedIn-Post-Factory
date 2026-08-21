import { CopyButton } from "./CopyButton";
import type { GenerateResult } from "../types";
import { collectImages, resolveImageSrc } from "../types";

type Props = {
  result: GenerateResult;
  onCopied: (label: string) => void;
  onContinue: () => void;
  onBack: () => void;
  onRegenerate: () => void;
  regenerating: boolean;
};

export function PreviewStep({
  result,
  onCopied,
  onContinue,
  onBack,
  onRegenerate,
  regenerating,
}: Props) {
  const pkg = result.package;
  const images = collectImages(result);
  const primary = images[0];
  const src = primary ? resolveImageSrc(primary) : null;

  return (
    <section className="step-panel" aria-labelledby="preview-heading">
      <div className="step-head">
        <p className="section-label">Step 3</p>
        <h2 id="preview-heading">Preview</h2>
        <p className="step-lead">Caption and image — ready to post.</p>
      </div>

      <div className="preview-layout">
        <div className="preview-copy">
          {pkg.hook ? <p className="hook">{pkg.hook}</p> : null}
          <pre className="caption">{pkg.caption}</pre>
          <div className="toolbar">
            <CopyButton
              label="Copy caption"
              getText={() => pkg.caption}
              onCopied={onCopied}
            />
          </div>
        </div>

        <figure className="preview-media">
          {src ? (
            <img src={src} alt={pkg.visualBrief?.altText || "Post image"} />
          ) : (
            <div className="thumb-missing">Image generating / unavailable</div>
          )}
          <figcaption>
            {images.length > 1
              ? `${images.length} images · showing first`
              : "LinkedIn image"}
          </figcaption>
        </figure>
      </div>

      <div className="actions">
        <button
          type="button"
          className="btn btn-primary"
          onClick={onContinue}
          disabled={regenerating}
        >
          Continue to Post
        </button>
        <button
          type="button"
          className="btn btn-ghost"
          onClick={onRegenerate}
          disabled={regenerating}
        >
          {regenerating ? "Regenerating…" : "Regenerate"}
        </button>
        <button
          type="button"
          className="btn btn-ghost"
          onClick={onBack}
          disabled={regenerating}
        >
          Back
        </button>
      </div>
    </section>
  );
}
