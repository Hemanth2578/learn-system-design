"use client";

import { useState } from "react";
import { backlogSeries, burstProfile, drainSecondsAfter } from "@/lib/widgets/backlog";
import { Slider, WidgetFrame } from "./controls";

const BASELINE = 500;
const CONSUMER_RPS = 400;
const BURST_START = 10;
const BURST_LENGTH = 10;
const SECONDS = 70;
const W = 600;
const H = 160;

export function BacklogDemo() {
  const [consumers, setConsumers] = useState(3);
  const [burst, setBurst] = useState(3000);

  const capacity = consumers * CONSUMER_RPS;
  const series = backlogSeries(burstProfile({ baseline: BASELINE, burst, burstStart: BURST_START, burstLength: BURST_LENGTH, seconds: SECONDS }), capacity);
  const peak = Math.max(...series);
  const drain = drainSecondsAfter(series, BURST_START + BURST_LENGTH);
  const scale = Math.max(peak, 1);

  const x = (s: number) => (s / (SECONDS - 1)) * W;
  const y = (v: number) => H - 8 - (v / scale) * (H - 20);
  const points = series.map((v, s) => `${x(s).toFixed(1)},${y(v).toFixed(1)}`).join(" ");

  const peakText = Math.round(peak).toLocaleString();
  const remaining = series[series.length - 1];
  const netRate = capacity - BASELINE;
  let summary: string;
  if (drain !== null) {
    summary = `Backlog peaks at ${peakText} messages and is empty again ${drain} seconds after the burst ends.`;
  } else if (netRate <= 0) {
    summary = `Backlog peaks at ${peakText} messages and never drains, because consumers (${capacity} per second) are no faster than the steady ${BASELINE} per second arriving.`;
  } else {
    summary = `Backlog peaks at ${peakText} messages and is still ${Math.round(remaining).toLocaleString()} deep when the chart ends. Draining at a net ${netRate} per second, it needs about ${Math.ceil(remaining / netRate)} more seconds.`;
  }

  return (
    <WidgetFrame title="Try it: absorb a traffic burst with a queue">
      <Slider label="Consumers (400 messages per second each)" value={consumers} min={1} max={12} onChange={setConsumers} />
      <Slider label={`Burst rate for ${BURST_LENGTH} seconds (steady rate is ${BASELINE} per second)`} value={burst} min={1000} max={6000} step={500} format={(v) => `${v.toLocaleString()} per second`} onChange={setBurst} />
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={summary} className="w-full rounded border border-zinc-200 dark:border-zinc-800">
        <rect x={x(BURST_START)} y={0} width={x(BURST_START + BURST_LENGTH) - x(BURST_START)} height={H} className="fill-amber-100 dark:fill-amber-950" />
        <polyline points={points} fill="none" strokeWidth={2} className="stroke-sky-600" />
        <line x1={0} x2={W} y1={H - 8} y2={H - 8} className="stroke-zinc-300 dark:stroke-zinc-700" />
        <text x={x(BURST_START) + 4} y={14} fontSize={11} className="fill-zinc-600 dark:fill-zinc-400">burst</text>
        <text x={W - 4} y={14} fontSize={11} textAnchor="end" className="fill-zinc-600 dark:fill-zinc-400">
          peak {Math.round(peak).toLocaleString()} waiting
        </text>
      </svg>
      <p aria-live="polite" className="text-sm text-zinc-600 dark:text-zinc-400">
        {summary}
      </p>
    </WidgetFrame>
  );
}
