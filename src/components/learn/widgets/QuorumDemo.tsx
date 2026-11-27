"use client";

import { useState } from "react";
import { analyzeQuorum, worstCaseRead } from "@/lib/widgets/quorum";
import { Slider, WidgetFrame } from "./controls";

export function QuorumDemo() {
  const [n, setN] = useState(3);
  const [wRaw, setW] = useState(1);
  const [rRaw, setR] = useState(1);
  // Keep W and R valid when N shrinks.
  const w = Math.min(wRaw, n);
  const r = Math.min(rRaw, n);

  const analysis = analyzeQuorum(n, w, r);
  const read = worstCaseRead(n, w, r);

  return (
    <WidgetFrame title="Try it: quorum reads and writes">
      <Slider label="Replicas (N)" value={n} min={1} max={7} onChange={setN} />
      <Slider label="Write goes to W replicas before it succeeds" value={w} min={1} max={n} onChange={setW} />
      <Slider label="Read asks R replicas and keeps the newest answer" value={r} min={1} max={n} onChange={setR} />
      <p className="text-xs text-zinc-600 dark:text-zinc-400">
        Worst case: the write landed on the first {w} replica{w === 1 ? "" : "s"}, and the read asks the last {r}.
      </p>
      <ul className="grid grid-cols-[repeat(auto-fit,minmax(5.5rem,1fr))] gap-2" aria-label="Replicas">
        {Array.from({ length: n }, (_, i) => {
          const wrote = read.writeSet.includes(i);
          const asked = read.readSet.includes(i);
          return (
            <li
              key={i}
              className={`rounded-lg border-2 p-2 text-xs ${
                asked ? "border-sky-600" : "border-zinc-300 dark:border-zinc-700"
              } ${wrote ? "bg-emerald-50 dark:bg-emerald-950" : "bg-zinc-50 dark:bg-zinc-900"}`}
            >
              <div className="font-semibold">Replica {i + 1}</div>
              <div>{wrote ? "Has the new value" : "Has the old value"}</div>
              <div>{asked ? "Asked by the read" : "Not asked"}</div>
            </li>
          );
        })}
      </ul>
      <p
        aria-live="polite"
        className={`rounded border p-3 text-sm ${
          analysis.strong
            ? "border-emerald-500 bg-emerald-50 dark:bg-emerald-950"
            : "border-amber-500 bg-amber-50 dark:bg-amber-950"
        }`}
      >
        {analysis.strong ? (
          <>
            <strong>Reads see the latest write.</strong> W + R = {w + r}, which is more than N = {n}, so every read shares at
            least {analysis.overlap} replica{analysis.overlap === 1 ? "" : "s"} with every write.
          </>
        ) : (
          <>
            <strong>A read can return a stale value.</strong> W + R = {w + r}, which is not more than N = {n}, so the replicas a
            read asks can miss every replica that took the write.
          </>
        )}{" "}
        Writes survive {analysis.writeFailuresTolerated} failed replica{analysis.writeFailuresTolerated === 1 ? "" : "s"} and
        reads survive {analysis.readFailuresTolerated}.
      </p>
    </WidgetFrame>
  );
}
