export type WorkflowStep = "scout" | "generate" | "preview" | "post";

const STEPS: Array<{ id: WorkflowStep; label: string; hint: string }> = [
  { id: "scout", label: "Scout", hint: "Find what’s working" },
  { id: "generate", label: "Generate", hint: "Write + design" },
  { id: "preview", label: "Preview", hint: "Caption + image" },
  { id: "post", label: "Post", hint: "Publish to LinkedIn" },
];

type Props = {
  current: WorkflowStep;
  furthest: WorkflowStep;
  onSelect: (step: WorkflowStep) => void;
};

const ORDER: WorkflowStep[] = ["scout", "generate", "preview", "post"];

export function Stepper({ current, furthest, onSelect }: Props) {
  const furthestIdx = ORDER.indexOf(furthest);

  return (
    <nav className="stepper" aria-label="Post workflow">
      {STEPS.map((step, idx) => {
        const isCurrent = step.id === current;
        const isDone = idx < ORDER.indexOf(current);
        const reachable = idx <= furthestIdx;
        return (
          <button
            key={step.id}
            type="button"
            className={[
              "stepper-item",
              isCurrent ? "is-current" : "",
              isDone ? "is-done" : "",
              reachable ? "is-reachable" : "",
            ]
              .filter(Boolean)
              .join(" ")}
            disabled={!reachable}
            onClick={() => reachable && onSelect(step.id)}
            aria-current={isCurrent ? "step" : undefined}
          >
            <span className="stepper-num" aria-hidden>
              {idx + 1}
            </span>
            <span className="stepper-copy">
              <strong>{step.label}</strong>
              <span>{step.hint}</span>
            </span>
          </button>
        );
      })}
    </nav>
  );
}
