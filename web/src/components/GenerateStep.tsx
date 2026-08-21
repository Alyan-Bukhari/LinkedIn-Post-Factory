import type { ScoutAngle } from "../types";

type Props = {
  angle: ScoutAngle;
  loading: boolean;
  error: string | null;
  detailsOpen: boolean;
  onToggleDetails: () => void;
  onGenerate: () => void;
  onBack: () => void;
  detailLines: string[];
};

export function GenerateStep({
  angle,
  loading,
  error,
  detailsOpen,
  onToggleDetails,
  onGenerate,
  onBack,
  detailLines,
}: Props) {
  return (
    <section className="step-panel" aria-labelledby="generate-heading">
      <div className="step-head">
        <p className="section-label">Step 2</p>
        <h2 id="generate-heading">Generate post</h2>
        <p className="step-lead">
          One click builds the caption and image from your chosen angle.
        </p>
      </div>

      <div className="selected-angle">
        <span className="angle-pattern">{angle.patternId}</span>
        <strong>{angle.topic}</strong>
        <span className="angle-why">{angle.whyTrending}</span>
      </div>

      <div className="actions">
        <button
          type="button"
          className="btn btn-primary"
          disabled={loading}
          onClick={onGenerate}
        >
          {loading ? "Generating…" : "Generate post"}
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

      {error ? <div className="error-banner">{error}</div> : null}

      <details
        className="details-block"
        open={detailsOpen}
        onToggle={(e) => {
          const el = e.currentTarget;
          if (el.open !== detailsOpen) onToggleDetails();
        }}
      >
        <summary>Details</summary>
        <ul className="details-list">
          {detailLines.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      </details>
    </section>
  );
}
