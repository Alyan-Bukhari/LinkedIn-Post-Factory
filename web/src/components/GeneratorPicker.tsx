import type { GeneratorEngine } from "../types";

type Props = {
  value: GeneratorEngine;
  onChange: (engine: GeneratorEngine) => void;
};

const ENGINES: Array<{
  id: GeneratorEngine;
  title: string;
  body: string;
}> = [
  {
    id: "local",
    title: "Local (Cursor + Canva)",
    body: "Default: Cursor/local craft + Canva designs. Post to LinkedIn uses Publish via Ayrshare (Page) — not AI generate.",
  },
  {
    id: "hybrid",
    title: "Hybrid",
    body: "Same craft + Canva images; Publish via Ayrshare (Page) when key is set (AYRSHARE_AI_GENERATE stays off).",
  },
];

export function GeneratorPicker({ value, onChange }: Props) {
  // Map legacy third_party UI selection to local (Ayrshare removed from primary).
  const effective: GeneratorEngine =
    value === "third_party" ? "local" : value;

  return (
    <div className="mode-block">
      <p className="section-label">Generator</p>
      <div className="mode-grid" role="radiogroup" aria-label="Generator">
        {ENGINES.map((engine) => {
          const active = effective === engine.id;
          return (
            <button
              key={engine.id}
              type="button"
              role="radio"
              aria-checked={active}
              className={`mode-card${active ? " is-active" : ""}`}
              onClick={() => onChange(engine.id)}
            >
              <strong>{engine.title}</strong>
              <span>{engine.body}</span>
            </button>
          );
        })}
      </div>
      <p className="mode-image-hint dim">
        {effective === "hybrid"
          ? "Cursor/local caption + Canva images; Publish via Ayrshare (Page) posts only."
          : "Recommended: Cursor crafts caption + Canva design prompts; Canva MCP exports PNGs; Ayrshare posts to Page."}
      </p>
    </div>
  );
}
