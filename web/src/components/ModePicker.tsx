import type { RunMode } from "../types";

type Props = {
  value: RunMode;
  onChange: (mode: RunMode) => void;
  imageCount: number;
};

const MODES: Array<{
  id: RunMode;
  title: string;
  body: string;
}> = [
  {
    id: "text",
    title: "Text only",
    body: "Copy package + critic loops. No image files.",
  },
  {
    id: "images",
    title: "Generate with images",
    body: "Cursor caption + Canva design prompts → PNG files.",
  },
  {
    id: "publish",
    title: "Post to LinkedIn",
    body: "PNG first, then Publish via Ayrshare (Page) — not third-party AI generate.",
  },
];

export function ModePicker({ value, onChange, imageCount }: Props) {
  const imageLabel =
    imageCount === 1 ? "1 image" : `${imageCount} images (carousel)`;

  return (
    <div className="mode-block">
      <p className="section-label">Output mode</p>
      <div className="mode-grid" role="radiogroup" aria-label="Output mode">
        {MODES.map((mode) => {
          const active = value === mode.id;
          return (
            <button
              key={mode.id}
              type="button"
              role="radio"
              aria-checked={active}
              className={`mode-card${active ? " is-active" : ""}`}
              onClick={() => onChange(mode.id)}
            >
              <strong>{mode.title}</strong>
              <span>{mode.body}</span>
            </button>
          );
        })}
      </div>
      {value !== "text" ? (
        <p className="mode-image-hint">
          Will create <strong>{imageLabel}</strong> for this post type
          {value === "publish" ? " · then publish" : ""}.
        </p>
      ) : (
        <p className="mode-image-hint dim">
          Image pipeline off. Switch mode to generate files
          {imageCount > 1 ? ` (${imageCount} for carousel)` : ""}.
        </p>
      )}
    </div>
  );
}
