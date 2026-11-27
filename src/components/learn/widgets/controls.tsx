import { useId, type ReactNode } from "react";

export function WidgetFrame({ title, children }: { title: string; children: ReactNode }) {
  return (
    <figure role="group" aria-label={title} className="my-6 rounded-lg border border-zinc-200 p-4 dark:border-zinc-800">
      <figcaption className="mb-3 text-xs font-semibold uppercase tracking-wide text-zinc-600 dark:text-zinc-400">{title}</figcaption>
      <div className="space-y-4">{children}</div>
    </figure>
  );
}

interface SliderProps {
  readonly label: string;
  readonly value: number;
  readonly min: number;
  readonly max: number;
  readonly step?: number;
  readonly format?: (value: number) => string;
  readonly onChange: (value: number) => void;
}

export function Slider({ label, value, min, max, step = 1, format = String, onChange }: SliderProps) {
  const id = useId();
  return (
    <div className="text-sm">
      <label htmlFor={id} className="flex justify-between">
        {label}
        <span className="tabular-nums">{format(value)}</span>
      </label>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        aria-valuetext={format(value)}
        onChange={(e) => onChange(e.target.valueAsNumber)}
        className="w-full"
      />
    </div>
  );
}

interface ChoiceProps<T extends string> {
  readonly label: string;
  readonly value: T;
  readonly options: readonly { readonly value: T; readonly label: string }[];
  readonly onChange: (value: T) => void;
}

export function Choice<T extends string>({ label, value, options, onChange }: ChoiceProps<T>) {
  const name = useId();
  return (
    <fieldset className="text-sm">
      <legend className="mb-1">{label}</legend>
      <div className="flex flex-wrap gap-2">
        {options.map((o) => (
          <label
            key={o.value}
            className="cursor-pointer rounded border border-zinc-300 px-3 py-1 has-[:checked]:border-sky-700 has-[:checked]:bg-sky-700 has-[:checked]:text-white has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-sky-500 dark:border-zinc-700"
          >
            <input
              type="radio"
              name={name}
              value={o.value}
              checked={value === o.value}
              onChange={() => onChange(o.value)}
              className="sr-only"
            />
            {o.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export function Toggle({
  label,
  checked,
  disabled = false,
  onChange,
}: {
  label: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label className={`flex items-center gap-2 text-sm ${disabled ? "opacity-40" : ""}`}>
      <input type="checkbox" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      {label}
    </label>
  );
}

const TONES = { good: "bg-emerald-500", warn: "bg-amber-500", bad: "bg-red-500", neutral: "bg-sky-500" } as const;

/** A labelled bar. The text always carries the value, so colour is never the only signal. */
export function Meter({
  label,
  fraction,
  text,
  tone = "neutral",
}: {
  label: string;
  fraction: number;
  text: string;
  tone?: keyof typeof TONES;
}) {
  const width = `${Math.round(Math.min(1, Math.max(0, fraction)) * 100)}%`;
  return (
    <div className="text-sm">
      <div className="mb-1 flex justify-between">
        <span>{label}</span>
        <span className="tabular-nums">{text}</span>
      </div>
      <div className="h-2.5 rounded bg-zinc-200 dark:bg-zinc-800" aria-hidden="true">
        <div className={`h-full rounded ${TONES[tone]}`} style={{ width }} />
      </div>
    </div>
  );
}
