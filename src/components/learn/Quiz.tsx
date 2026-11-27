"use client";

import { useId, useState } from "react";

interface QuizProps {
  readonly question: string;
  readonly options: readonly string[];
  /** Index into `options` of the correct answer. */
  readonly answer: number;
  readonly explanation: string;
}

export function Quiz({ question, options, answer, explanation }: QuizProps) {
  const name = useId();
  const [selected, setSelected] = useState<number | null>(null);
  const [checked, setChecked] = useState(false);
  const correct = checked && selected === answer;

  return (
    <form
      className="my-6 rounded-lg border border-zinc-200 p-4 dark:border-zinc-800"
      onSubmit={(e) => {
        e.preventDefault();
        if (selected !== null) setChecked(true);
      }}
    >
      <fieldset>
        <legend className="mb-3 font-medium">{question}</legend>
        <div className="space-y-2">
          {options.map((option, i) => (
            <label key={option} className="flex cursor-pointer items-start gap-2 text-sm">
              <input
                type="radio"
                name={name}
                checked={selected === i}
                onChange={() => {
                  setSelected(i);
                  setChecked(false);
                }}
                className="mt-1"
              />
              {option}
            </label>
          ))}
        </div>
      </fieldset>
      <button
        type="submit"
        disabled={selected === null}
        className="mt-4 rounded border border-zinc-300 px-3 py-1 text-sm hover:border-sky-500 focus-visible:outline-2 focus-visible:outline-sky-500 disabled:cursor-not-allowed disabled:opacity-40 dark:border-zinc-700"
      >
        Check answer
      </button>
      <div role="status" className="mt-3 text-sm">
        {checked && (
          <p className={correct ? "text-emerald-700 dark:text-emerald-400" : "text-red-700 dark:text-red-400"}>
            <strong>{correct ? "Correct." : "Not quite."}</strong> {explanation}
          </p>
        )}
      </div>
    </form>
  );
}
