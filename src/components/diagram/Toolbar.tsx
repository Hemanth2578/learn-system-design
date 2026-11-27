"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { useDesignStore } from "./store";

const button =
  "rounded border border-zinc-300 px-3 py-1 text-sm hover:border-sky-500 focus-visible:outline-2 focus-visible:outline-sky-500 disabled:cursor-not-allowed disabled:opacity-40 dark:border-zinc-700";

export function Toolbar() {
  const study = useDesignStore((s) => s.study);
  const running = useDesignStore((s) => s.running);
  const setRunning = useDesignStore((s) => s.setRunning);
  const canUndo = useDesignStore((s) => s.timeline.past.length > 0);
  const canRedo = useDesignStore((s) => s.timeline.future.length > 0);
  const undo = useDesignStore((s) => s.undo);
  const redo = useDesignStore((s) => s.redo);
  const reset = useDesignStore((s) => s.reset);
  const exportDesign = useDesignStore((s) => s.exportDesign);
  const importDesign = useDesignStore((s) => s.importDesign);
  const fileInput = useRef<HTMLInputElement>(null);
  const [message, setMessage] = useState<string | null>(null);

  const download = () => {
    const url = URL.createObjectURL(new Blob([exportDesign()], { type: "application/json" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "system-design.json";
    link.click();
    URL.revokeObjectURL(url);
  };

  const upload = async (file: File | undefined) => {
    if (!file) return;
    const error = importDesign(await file.text());
    setMessage(error ? `Import failed: ${error}` : null);
    if (fileInput.current) fileInput.current.value = "";
  };

  return (
    <header className="flex flex-wrap items-center gap-2 border-b border-zinc-200 px-3 py-2 dark:border-zinc-800">
      <h1 className="mr-2 text-base font-semibold">{study ? `Design: ${study.title}` : "Playground"}</h1>
      {study && (
        <Link href={`/learn/case-studies/${study.id}`} className="mr-2 text-sm text-sky-700 hover:underline dark:text-sky-400">
          Back to the lesson
        </Link>
      )}
      <button
        type="button"
        aria-pressed={running}
        onClick={() => setRunning(!running)}
        className={`${button} font-medium aria-pressed:border-sky-600 aria-pressed:bg-sky-600 aria-pressed:text-white`}
      >
        {running ? "Stop" : "Run simulation"}
      </button>
      <button type="button" className={button} onClick={undo} disabled={!canUndo}>
        Undo
      </button>
      <button type="button" className={button} onClick={redo} disabled={!canRedo}>
        Redo
      </button>
      <button type="button" className={button} onClick={download}>
        Export
      </button>
      <button type="button" className={button} onClick={() => fileInput.current?.click()}>
        Import
      </button>
      <input
        ref={fileInput}
        type="file"
        accept="application/json,.json"
        className="hidden"
        aria-label="Import design file"
        onChange={(e) => void upload(e.target.files?.[0])}
      />
      <button type="button" className={button} onClick={reset}>
        Reset
      </button>
      {message && (
        <p role="alert" className="text-sm text-red-600 dark:text-red-400">
          {message}
        </p>
      )}
    </header>
  );
}
