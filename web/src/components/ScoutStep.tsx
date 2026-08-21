import type { ScoutAngle } from "../types";

type Props = {
  loading: boolean;
  angles: ScoutAngle[];
  selectedId: string | null;
  error: string | null;
  refreshed: boolean;
  onAnalyze: (refresh: boolean) => void;
  onSelect: (angle: ScoutAngle) => void;
  onContinue: () => void;
};

export function ScoutStep({
  loading,
  angles,
  selectedId,
  error,
  refreshed,
  onAnalyze,
  onSelect,
  onContinue,
}: Props) {
  return (
    <section className="step-panel" aria-labelledby="scout-heading">
      <div className="step-head">
        <p className="section-label">Step 1</p>
        <h2 id="scout-heading">Find what’s working</h2>
        <p className="step-lead">
          Analyze competitor patterns from the Beta Works scouting pack, then
          pick one angle.
        </p>
      </div>

      <div className="actions">
        <button
          type="button"
          className="btn btn-primary"
          disabled={loading}
          onClick={() => onAnalyze(false)}
        >
          {loading ? "Analyzing…" : "Analyze competitors"}
        </button>
        <button
          type="button"
          className="btn btn-ghost"
          disabled={loading}
          onClick={() => onAnalyze(true)}
          title="Also ping top peer sites (light check)"
        >
          Refresh peers
        </button>
        {refreshed ? (
          <span className="status-pill">Peer check included</span>
        ) : null}
      </div>

      {error ? <div className="error-banner">{error}</div> : null}

      {angles.length > 0 ? (
        <>
          <p className="section-label" style={{ marginTop: "1.5rem" }}>
            Pick one angle
          </p>
          <div className="angle-grid">
            {angles.map((angle) => {
              const active = angle.id === selectedId;
              return (
                <button
                  key={angle.id}
                  type="button"
                  className={`angle-card${active ? " is-active" : ""}`}
                  onClick={() => onSelect(angle)}
                >
                  <span className="angle-pattern">{angle.patternId}</span>
                  <strong>{angle.topic}</strong>
                  <span className="angle-why">{angle.whyTrending}</span>
                  {angle.peerSignal ? (
                    <span className="angle-peer">{angle.peerSignal}</span>
                  ) : null}
                </button>
              );
            })}
          </div>

          <div className="actions" style={{ marginTop: "1.25rem" }}>
            <button
              type="button"
              className="btn btn-primary"
              disabled={!selectedId}
              onClick={onContinue}
            >
              Continue to Generate
            </button>
          </div>
        </>
      ) : (
        <p className="step-empty">
          Run Analyze competitors to see three recommended angles.
        </p>
      )}
    </section>
  );
}
