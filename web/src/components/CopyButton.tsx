type Props = {
  label: string;
  getText: () => string;
  onCopied?: (label: string) => void;
  className?: string;
};

export function CopyButton({ label, getText, onCopied, className }: Props) {
  return (
    <button
      type="button"
      className={className ?? "btn btn-ghost"}
      onClick={async () => {
        const text = getText();
        await navigator.clipboard.writeText(text);
        onCopied?.(label);
      }}
    >
      {label}
    </button>
  );
}
