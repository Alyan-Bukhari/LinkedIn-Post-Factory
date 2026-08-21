import { useEffect, useMemo, useState } from "react";
import { fetchFullHealth, generatePost, recommendScout } from "./api";
import { GenerateStep } from "./components/GenerateStep";
import { PostStep } from "./components/PostStep";
import { PreviewStep } from "./components/PreviewStep";
import { ScoutStep } from "./components/ScoutStep";
import { Stepper, type WorkflowStep } from "./components/Stepper";
import type { ConnectorLevel, GenerateResult, ScoutAngle } from "./types";

const STEP_ORDER: WorkflowStep[] = ["scout", "generate", "preview", "post"];

function advanceFurthest(
  current: WorkflowStep,
  furthest: WorkflowStep,
): WorkflowStep {
  return STEP_ORDER.indexOf(current) > STEP_ORDER.indexOf(furthest)
    ? current
    : furthest;
}

export default function App() {
  const [step, setStep] = useState<WorkflowStep>("scout");
  const [furthest, setFurthest] = useState<WorkflowStep>("scout");

  const [scoutLoading, setScoutLoading] = useState(false);
  const [angles, setAngles] = useState<ScoutAngle[]>([]);
  const [selectedAngle, setSelectedAngle] = useState<ScoutAngle | null>(null);
  const [scoutError, setScoutError] = useState<string | null>(null);
  const [refreshed, setRefreshed] = useState(false);

  const [generateLoading, setGenerateLoading] = useState(false);
  const [generateError, setGenerateError] = useState<string | null>(null);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [result, setResult] = useState<GenerateResult | null>(null);

  const [confirmPublish, setConfirmPublish] = useState(false);
  const [postLoading, setPostLoading] = useState(false);
  const [postError, setPostError] = useState<string | null>(null);

  const [toast, setToast] = useState<string | null>(null);
  const [healthPill, setHealthPill] = useState("Checking systems…");
  const [healthLevel, setHealthLevel] = useState<ConnectorLevel | "PENDING">(
    "PENDING",
  );

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 2200);
    return () => window.clearTimeout(t);
  }, [toast]);

  useEffect(() => {
    let cancelled = false;
    fetchFullHealth({ live: true })
      .then((h) => {
        if (cancelled) return;
        setHealthPill(h.pill || "All systems ready");
        setHealthLevel(h.overall || (h.ok ? "OK" : "FAIL"));
      })
      .catch(() => {
        if (cancelled) return;
        setHealthPill("Fix local API");
        setHealthLevel("FAIL");
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const detailLines = useMemo(() => {
    if (!selectedAngle) {
      return [
        "Pipeline: FieldGenerator → specialist → craft → Canva images",
        "Publish uses Ayrshare Page (post-only)",
      ];
    }
    return [
      `Pattern ${selectedAngle.patternId}: ${selectedAngle.patternName}`,
      `Format route: ${selectedAngle.postTypeLabel}`,
      "Auto pipeline: FieldGenerator → specialist → craft → Canva (visual DNA + logo)",
      "Publish: Ayrshare Page only (no third-party AI generate in this UI)",
    ];
  }, [selectedAngle]);

  function goTo(next: WorkflowStep) {
    setStep(next);
    setFurthest((f) => advanceFurthest(next, f));
  }

  async function onAnalyze(refresh: boolean) {
    setScoutLoading(true);
    setScoutError(null);
    try {
      const data = await recommendScout({ refresh, count: 3 });
      setAngles(data.angles ?? []);
      setRefreshed(Boolean(data.refreshed));
      setSelectedAngle(null);
      if (!data.angles?.length) {
        setScoutError("No angles returned from scouting data.");
      }
    } catch (err) {
      setScoutError(err instanceof Error ? err.message : "Scout failed");
    } finally {
      setScoutLoading(false);
    }
  }

  async function runGenerate(publish: boolean) {
    if (!selectedAngle) throw new Error("Pick an angle first");

    const data = await generatePost({
      postType: selectedAngle.postType,
      topic: selectedAngle.topic,
      generateImages: true,
      publish,
      generatorEngine: "local",
      publishVia: "ayrshare",
      inputs: {
        extraContext: [
          `Scout pattern: ${selectedAngle.patternId} (${selectedAngle.patternName})`,
          selectedAngle.whyTrending
            ? `Why trending: ${selectedAngle.whyTrending}`
            : "",
        ]
          .filter(Boolean)
          .join("\n"),
      },
    });

    setResult(data);
    return data;
  }

  async function onGenerate() {
    setGenerateLoading(true);
    setGenerateError(null);
    try {
      await runGenerate(false);
      goTo("preview");
      setToast("Post ready to preview");
    } catch (err) {
      setGenerateError(
        err instanceof Error ? err.message : "Generation failed",
      );
    } finally {
      setGenerateLoading(false);
    }
  }

  async function onRegenerate() {
    setGenerateLoading(true);
    setGenerateError(null);
    try {
      await runGenerate(false);
      setToast("Regenerated");
    } catch (err) {
      setGenerateError(
        err instanceof Error ? err.message : "Generation failed",
      );
      goTo("generate");
    } finally {
      setGenerateLoading(false);
    }
  }

  async function onPost() {
    if (!confirmPublish) {
      setPostError("Confirm posting to the Beta Works LinkedIn page.");
      return;
    }
    setPostLoading(true);
    setPostError(null);
    try {
      const data = await runGenerate(true);
      if (
        data.publishResult &&
        !data.publishResult.ok &&
        !data.publishResult.dryRun
      ) {
        setPostError(
          data.publishResult.message ||
            data.publishResult.error ||
            "Publish failed",
        );
        return;
      }
      setToast("Posted");
    } catch (err) {
      setPostError(err instanceof Error ? err.message : "Publish failed");
    } finally {
      setPostLoading(false);
    }
  }

  function onStartOver() {
    setStep("scout");
    setFurthest("scout");
    setAngles([]);
    setSelectedAngle(null);
    setScoutError(null);
    setRefreshed(false);
    setResult(null);
    setGenerateError(null);
    setPostError(null);
    setConfirmPublish(false);
    setDetailsOpen(false);
  }

  return (
    <div className="app-shell app-shell--flow">
      <header className="hero hero--flow">
        <div className="brand-mark">
          <span className="brand-dot" aria-hidden />
          <p className="section-label" style={{ margin: 0 }}>
            LinkedIn
          </p>
          <span
            className={[
              "status-pill",
              "status-pill--health",
              healthLevel === "OK" ? "is-ok" : "",
              healthLevel === "DEGRADED" ? "is-degraded" : "",
              healthLevel === "FAIL" ? "is-fail" : "",
            ]
              .filter(Boolean)
              .join(" ")}
            title="Connector health (/api/health/full)"
          >
            {healthPill}
          </span>
        </div>
        <h1 className="brand-name">Beta Works</h1>
        <p className="brand-sub">
          Scout an angle. Generate a post. Preview. Publish.
        </p>
      </header>

      <Stepper
        current={step}
        furthest={furthest}
        onSelect={(s) => setStep(s)}
      />

      <main className="flow-main">
        {step === "scout" ? (
          <ScoutStep
            loading={scoutLoading}
            angles={angles}
            selectedId={selectedAngle?.id ?? null}
            error={scoutError}
            refreshed={refreshed}
            onAnalyze={onAnalyze}
            onSelect={setSelectedAngle}
            onContinue={() => {
              if (!selectedAngle) return;
              goTo("generate");
            }}
          />
        ) : null}

        {step === "generate" && selectedAngle ? (
          <GenerateStep
            angle={selectedAngle}
            loading={generateLoading}
            error={generateError}
            detailsOpen={detailsOpen}
            onToggleDetails={() => setDetailsOpen((v) => !v)}
            onGenerate={() => void onGenerate()}
            onBack={() => setStep("scout")}
            detailLines={detailLines}
          />
        ) : null}

        {step === "preview" && result ? (
          <PreviewStep
            result={result}
            onCopied={(label) => setToast(`${label} copied`)}
            onContinue={() => goTo("post")}
            onBack={() => setStep("generate")}
            onRegenerate={() => void onRegenerate()}
            regenerating={generateLoading}
          />
        ) : null}

        {step === "post" ? (
          <PostStep
            result={result}
            confirm={confirmPublish}
            loading={postLoading}
            error={postError}
            onConfirmChange={setConfirmPublish}
            onPost={() => void onPost()}
            onBack={() => setStep("preview")}
            onStartOver={onStartOver}
          />
        ) : null}
      </main>

      {toast ? <div className="toast">{toast}</div> : null}
    </div>
  );
}
