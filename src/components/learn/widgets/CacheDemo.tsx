"use client";

import { useState } from "react";
import { makeWorkload, runCache, type Policy, type WorkloadKind } from "@/lib/widgets/caching";
import { Choice, Meter, Slider, WidgetFrame } from "./controls";

const POLICIES: readonly { value: Policy; label: string }[] = [
  { value: "lru", label: "LRU (evict least recently used)" },
  { value: "lfu", label: "LFU (evict least frequently used)" },
  { value: "fifo", label: "FIFO (evict oldest inserted)" },
];

const WORKLOADS: readonly { value: WorkloadKind; label: string }[] = [
  { value: "uniform", label: "Uniform: every key equally likely" },
  { value: "skewed", label: "Skewed: a few popular keys" },
  { value: "scan", label: "Hot keys plus one-off scans" },
];

const ACCESSES = 600;
const KEY_SPACE = 100;
const SEED = 42;

export function CacheDemo() {
  const [kind, setKind] = useState<WorkloadKind>("skewed");
  const [capacity, setCapacity] = useState(10);

  const workload = makeWorkload(kind, ACCESSES, KEY_SPACE, SEED);
  const runs = POLICIES.map((p) => ({ ...p, run: runCache(p.value, capacity, workload) }));
  const best = runs.reduce((a, b) => (b.run.hitRatio > a.run.hitRatio ? b : a));

  return (
    <WidgetFrame title={`Try it: ${ACCESSES} requests over ${KEY_SPACE} keys`}>
      <Choice label="Traffic pattern" value={kind} options={WORKLOADS} onChange={setKind} />
      <Slider label="Cache size (keys)" value={capacity} min={1} max={50} onChange={setCapacity} />
      <div className="space-y-2" aria-live="polite">
        {runs.map(({ value, label, run }) => (
          <Meter
            key={value}
            label={label}
            fraction={run.hitRatio}
            text={`${Math.round(run.hitRatio * 100)}% hits`}
            tone={value === best.value && run.hitRatio > 0 ? "good" : "neutral"}
          />
        ))}
      </div>
      <p className="text-sm text-zinc-600 dark:text-zinc-400">
        {kind === "uniform" && "With no popular keys, a small cache can only hit in proportion to its size. Policy barely matters."}
        {kind === "skewed" && "Popular keys get reused soon, so the same cache hits far more often than under uniform traffic."}
        {kind === "scan" && "A long scan of one-off keys flushes recently-used entries from LRU, while LFU keeps the keys that were used repeatedly."}
      </p>
    </WidgetFrame>
  );
}
