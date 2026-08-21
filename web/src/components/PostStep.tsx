import type { GenerateResult } from "../types";
import { publishUrlFrom } from "../types";

type Props = {
  result: GenerateResult | null;
  confirm: boolean;
  loading: boolean;
  error: string | null;
  onConfirmChange: (v: boolean) => void;
  onPost: () => void;
  onBack: () => void;
  onStartOver: () => void;
};

export function PostStep({
  result,
  confirm,
  loading,
  error,
  onConfirmChange,
  onPost,
  onBack,
  onStartOver,
}: Props) {
  const postUrl = result ? publishUrlFrom(result) : null;
  const posted =
    Boolean(postUrl) &&
    Boolean(result?.publishResult?.ok) &&
    !result?.publishResult?.dryRun;
  const dryPosted =
    Boolean(result?.publishResult?.ok) && Boolean(result?.publishResult?.dryRun);

  if (posted && postUrl) {
    return (
      <section className="step-panel step-success" aria-labelledby="post-heading">
        <div className="step-head">
          <p className="section-label">Posted</p>
          <h2 id="post-heading">Live on LinkedIn</h2>
        </div>
        <a className="success-url" href={postUrl} target="_blank" rel="noreferrer">
          {postUrl}
        </a>
        <div className="actions">
          <button type="button" className="btn btn-primary" onClick={onStartOver}>
            Create another
          </button>
        </div>
      </section>
    );
  }

  return (
    <section className="step-panel" aria-labelledby="post-heading">
      <div className="step-head">
        <p className="section-label">Step 4</p>
        <h2 id="post-heading">Post to LinkedIn</h2>
        <p className="step-lead">
          Publishes the preview to the Beta Works LinkedIn page.
        </p>
      </div>

      <label className="confirm-row">
        <input
          type="checkbox"
          checked={confirm}
          onChange={(e) => onConfirmChange(e.target.checked)}
        />
        <span>Post to Beta Works LinkedIn page</span>
      </label>

      {dryPosted ? (
        <div className="warn-banner" role="status">
          Dry-run publish succeeded — turn off dry-run in env for a live URL.
          {postUrl ? (
            <p style={{ margin: "0.4rem 0 0" }}>
              <a href={postUrl} target="_blank" rel="noreferrer">
                {postUrl}
              </a>
            </p>
          ) : null}
        </div>
      ) : null}

      {error ? <div className="error-banner">{error}</div> : null}

      <div className="actions">
        <button
          type="button"
          className="btn btn-primary"
          disabled={!confirm || loading}
          onClick={onPost}
        >
          {loading ? "Posting…" : "Post to LinkedIn"}
        </button>
        <button
          type="button"
          className="btn btn-ghost"
          disabled={loading}
          onClick={onBack}
        >
          Back
        </button>
      </div>
    </section>
  );
}
