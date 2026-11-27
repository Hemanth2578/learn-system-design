"use client";

import { Handle, Position, type NodeProps } from "@xyflow/react";
import { memo } from "react";
import { catalogEntry, configSummary, fmtMs, fmtPct, fmtRps } from "./catalog";
import { useDesignStore, type CompNode } from "./store";

/** Colour is never the only signal: every state also has a text label. */
function heat(utilization: number, failed: boolean): { label: string; classes: string } {
  if (failed) return { label: "Down", classes: "border-zinc-500 bg-zinc-200 dark:bg-zinc-800" };
  if (utilization >= 0.8) return { label: "Overloaded", classes: "border-red-500 bg-red-50 dark:bg-red-950" };
  if (utilization >= 0.5) return { label: "Busy", classes: "border-amber-500 bg-amber-50 dark:bg-amber-950" };
  return { label: "Healthy", classes: "border-emerald-500 bg-emerald-50 dark:bg-emerald-950" };
}

export const ComponentNode = memo(function ComponentNode({ id, data, selected }: NodeProps<CompNode>) {
  const entry = catalogEntry(data.kind);
  const running = useDesignStore((s) => s.running);
  const metrics = useDesignStore((s) => (s.result.ok ? s.result.nodes[id] : undefined));
  const state = running && metrics ? heat(metrics.utilization, metrics.failed) : null;
  const isClient = data.kind === "client";
  const summary = configSummary(data.config);

  return (
    <div
      className={`w-44 rounded-lg border-2 p-2 text-xs text-zinc-900 shadow-sm dark:text-zinc-100 ${
        state?.classes ?? "border-zinc-300 bg-white dark:border-zinc-600 dark:bg-zinc-900"
      } ${selected ? "ring-2 ring-sky-500" : ""}`}
    >
      {!isClient && <Handle type="target" position={Position.Left} />}
      <div className="flex items-center justify-between gap-2">
        <span className="font-semibold">{entry.label}</span>
        {state && <span className="rounded bg-black/10 px-1 py-0.5 text-[10px] font-medium dark:bg-white/15">{state.label}</span>}
      </div>
      {summary && <div className="mt-0.5 text-zinc-600 dark:text-zinc-400">{summary}</div>}
      {state && metrics && !isClient && (
        <dl className="mt-1 grid grid-cols-2 gap-x-2 tabular-nums">
          <dt className="text-zinc-600 dark:text-zinc-400">Load</dt>
          <dd className="text-right">{metrics.failed ? "n/a" : fmtPct(metrics.utilization)}</dd>
          <dt className="text-zinc-600 dark:text-zinc-400">Latency</dt>
          <dd className="text-right">{metrics.failed ? "n/a" : fmtMs(metrics.p50Ms)}</dd>
          {metrics.droppedRps > 0.5 && (
            <>
              <dt className="text-zinc-600 dark:text-zinc-400">
                {metrics.asyncDroppedRps > metrics.syncDroppedRps ? "Backlog" : "Dropped"}
              </dt>
              <dd className="text-right">{fmtRps(Math.max(metrics.asyncDroppedRps, metrics.syncDroppedRps))}/s</dd>
            </>
          )}
        </dl>
      )}
      <Handle type="source" position={Position.Right} />
    </div>
  );
});
