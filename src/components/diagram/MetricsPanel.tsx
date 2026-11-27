"use client";

import type { SimError } from "@/sim";
import { catalogEntry, fmtMs, fmtRps } from "./catalog";
import { RubricPanel } from "./RubricPanel";
import { useDesignStore } from "./store";

const ERROR_TEXT: Record<SimError, string> = {
  NO_CLIENT: "Add a client to start traffic.",
  CYCLE: "The design has a loop. Requests must flow one way.",
  UNKNOWN_NODE: "An edge points to a missing component.",
  INVALID_WORKLOAD: "The workload values are out of range.",
};

const SEVERITY_LABEL = { error: "Error", warning: "Warning", info: "Tip" } as const;

function Stat({ label, value, bad = false }: { label: string; value: string; bad?: boolean }) {
  return (
    <div className="rounded border border-zinc-200 p-2 dark:border-zinc-800">
      <dt className="text-xs text-zinc-600 dark:text-zinc-400">{label}</dt>
      <dd className={`text-lg font-semibold tabular-nums ${bad ? "text-red-600 dark:text-red-400" : ""}`}>{value}</dd>
    </div>
  );
}

function Workload() {
  const workload = useDesignStore((s) => s.workload);
  const setWorkload = useDesignStore((s) => s.setWorkload);
  const input = "w-24 rounded border border-zinc-300 bg-white px-1.5 py-1 text-right text-sm dark:border-zinc-700 dark:bg-zinc-900";

  return (
    <section aria-labelledby="workload-heading" className="space-y-3">
      <h2 id="workload-heading" className="text-xs font-semibold uppercase tracking-wide text-zinc-600 dark:text-zinc-400">
        Workload
      </h2>
      <label className="block text-sm">
        <span className="flex items-center justify-between">
          Requests per second
          <input
            type="number"
            min={0}
            className={input}
            value={workload.rps}
            onChange={(e) => setWorkload({ rps: e.target.valueAsNumber || 0 })}
          />
        </span>
        <input
          type="range"
          aria-label="Requests per second, logarithmic"
          min={0}
          max={5}
          step={0.01}
          className="mt-1 w-full"
          value={Math.log10(Math.max(1, workload.rps))}
          onChange={(e) => setWorkload({ rps: Math.round(10 ** e.target.valueAsNumber) })}
        />
      </label>
      <label className="block text-sm">
        <span className="flex justify-between">
          Reads <span className="tabular-nums">{Math.round(workload.readRatio * 100)}%</span>
        </span>
        <input
          type="range"
          min={0}
          max={100}
          className="w-full"
          value={Math.round(workload.readRatio * 100)}
          onChange={(e) => setWorkload({ readRatio: e.target.valueAsNumber / 100 })}
        />
      </label>
    </section>
  );
}

function Results() {
  const running = useDesignStore((s) => s.running);
  const result = useDesignStore((s) => s.result);
  const nodes = useDesignStore((s) => s.nodes);

  if (!running) {
    return <p className="text-xs text-zinc-600 dark:text-zinc-400">Press Run to send traffic through the design.</p>;
  }
  if (!result.ok) {
    return (
      <p role="alert" className="text-sm text-red-600 dark:text-red-400">
        {ERROR_TEXT[result.error]}
      </p>
    );
  }
  const bottleneck = nodes.find((n) => n.id === result.bottleneckId);
  return (
    <section aria-labelledby="results-heading" className="space-y-3">
      <h2 id="results-heading" className="text-xs font-semibold uppercase tracking-wide text-zinc-600 dark:text-zinc-400">
        Results
      </h2>
      <dl aria-live="polite" className="grid grid-cols-2 gap-2">
        <Stat label="Throughput" value={`${fmtRps(result.throughputRps)}/s`} />
        <Stat label="Errors" value={`${(result.errorRate * 100).toFixed(result.errorRate > 0 && result.errorRate < 0.1 ? 1 : 0)}%`} bad={result.errorRate > 0.01} />
        <Stat label="Latency p50" value={fmtMs(result.p50Ms)} />
        <Stat label="Latency p99" value={fmtMs(result.p99Ms)} />
      </dl>
      {bottleneck ? (
        <p className="text-sm">
          Bottleneck: <strong>{catalogEntry(bottleneck.data.kind).label}</strong> ({bottleneck.id})
        </p>
      ) : (
        <p className="text-sm text-zinc-600 dark:text-zinc-400">No bottleneck at this load.</p>
      )}
      {result.backlogRps > 0.5 && (
        <p className="text-sm">
          Queue backlog is growing by <strong>{fmtRps(result.backlogRps)}/s</strong>. Add consumers.
        </p>
      )}
    </section>
  );
}

function Issues() {
  const issues = useDesignStore((s) => s.issues);
  if (issues.length === 0) return <p className="text-xs text-zinc-600 dark:text-zinc-400">No design issues found.</p>;
  return (
    <section aria-labelledby="issues-heading">
      <h2 id="issues-heading" className="mb-2 text-xs font-semibold uppercase tracking-wide text-zinc-600 dark:text-zinc-400">
        Design review
      </h2>
      <ul className="space-y-1.5 text-sm">
        {issues.map((issue, i) => (
          <li key={`${issue.code}-${issue.nodeId ?? i}`}>
            <span className="font-medium">{SEVERITY_LABEL[issue.severity]}:</span> {issue.message}
          </li>
        ))}
      </ul>
    </section>
  );
}

export function MetricsPanel() {
  return (
    <aside
      aria-label="Workload and results"
      className="order-3 w-full shrink-0 space-y-6 overflow-y-auto border-t border-zinc-200 p-3 lg:w-72 lg:border-l lg:border-t-0 dark:border-zinc-800"
    >
      <RubricPanel />
      <Workload />
      <Results />
      <Issues />
    </aside>
  );
}
