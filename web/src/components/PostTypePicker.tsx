import type { PostType, PostTypeOption } from "../types";

type Props = {
  options: PostTypeOption[];
  value: PostType;
  onChange: (id: PostType) => void;
};

export function PostTypePicker({ options, value, onChange }: Props) {
  return (
    <div>
      <p className="section-label">Specialist agent</p>
      <div className="type-grid" role="radiogroup" aria-label="Post type">
        {options.map((opt) => {
          const active = opt.id === value;
          return (
            <button
              key={opt.id}
              type="button"
              role="radio"
              aria-checked={active}
              className={`type-card${active ? " is-active" : ""}`}
              onClick={() => onChange(opt.id)}
            >
              <strong>{opt.label}</strong>
              <span>{opt.description}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
