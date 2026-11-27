"use client";

import { useState } from "react";
import { simulate } from "@/sim";
import { chain, node } from "@/sim/fixtures";
import { fmtMs } from "@/components/diagram/catalog";
import { Meter, Slider, WidgetFrame } from "./controls";

const SERVER_RPS = 1000;
const TARGET_UTILIZATION = 0.75;

export function ScalingDemo() {
  const [rps, setRps] = useState(3000);
  const [servers, setServers] = useState(1);

  const result = simulate(
    chain(node("c", "client"), node("lb", "loadBalancer", { replicas: 2 }), node("app", "appServer", { replicas: servers })),
    { rps, readRatio: 1 },
  );
  if (!result.ok) return null;

  const utilization = result.nodes.app.utilization;
  const tone = utilization >= 1 ? "bad" : utilization >= 0.75 ? "warn" : "good";
  const needed = Math.ceil(rps / (SERVER_RPS * TARGET_UTILIZATION));

  return (
    <WidgetFrame title="Try it: size the server pool">
      <Slider label="Traffic" value={rps} min={100} max={10000} step={100} format={(v) => `${v.toLocaleString()} rps`} onChange={setRps} />
      <Slider label="App servers (1,000 rps each)" value={servers} min={1} max={20} onChange={setServers} />
      <Meter label="Server load" fraction={Math.min(utilization, 1)} text={`${Math.round(utilization * 100)}%`} tone={tone} />
      <dl className="grid grid-cols-3 gap-2 text-sm" aria-live="polite">
        <div>
          <dt className="text-xs text-zinc-600 dark:text-zinc-400">Failed requests</dt>
          <dd className="text-lg font-semibold tabular-nums">{(result.errorRate * 100).toFixed(0)}%</dd>
        </div>
        <div>
          <dt className="text-xs text-zinc-600 dark:text-zinc-400">Typical latency</dt>
          <dd className="text-lg font-semibold tabular-nums">{fmtMs(result.p50Ms)}</dd>
        </div>
        <div>
          <dt className="text-xs text-zinc-600 dark:text-zinc-400">Slowest 1% latency</dt>
          <dd className="text-lg font-semibold tabular-nums">{fmtMs(result.p99Ms)}</dd>
        </div>
      </dl>
      <p className="text-sm text-zinc-600 dark:text-zinc-400">
        To stay at or below {TARGET_UTILIZATION * 100}% load at this traffic you need <strong>{needed}</strong> server
        {needed === 1 ? "" : "s"}.
      </p>
    </WidgetFrame>
  );
}
