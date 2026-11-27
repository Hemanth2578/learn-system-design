"use client";

import { useMemo, useState } from "react";
import { imbalance } from "@/lib/widgets/partitioning";
import {
  backoffDelays,
  balance,
  buildRing,
  lookupRing,
  makeRequests,
  modAssign,
  movedFraction,
  retryAmplification,
  ringLoads,
  runLimiter,
  simulateAutoscale,
  simulateBreaker,
  type Algorithm,
  type LimiterKind,
} from "@/lib/widgets/traffic";
import { Btn, Choice, Meter, Slider, Stat, Stats, Toggle, WidgetFrame } from "./controls";

// ---------------------------------------------------------------------------
const ALGORITHMS: readonly { value: Algorithm; label: string }[] = [
  { value: "round-robin", label: "Round robin" },
  { value: "random", label: "Random" },
  { value: "least-connections", label: "Least connections" },
  { value: "weighted", label: "Weighted round robin" },
  { value: "hash", label: "Hash of client" },
];

const ALGORITHM_NOTES: Record<Algorithm, string> = {
  "round-robin": "Takes turns. Fair for identical requests, but blind to how heavy each one is.",
  random: "Needs no state. Evens out over many requests, but short runs can be lumpy.",
  "least-connections": "Sends each request to the server with the fewest in progress, so slow requests do not pile up.",
  weighted: "Takes turns in proportion to each server's weight, which suits servers of different sizes.",
  hash: "Keeps a client on the same server, which helps caching and sessions but follows the clients' own skew.",
};

export function BalancingDemo() {
  const [algorithm, setAlgorithm] = useState<Algorithm>("round-robin");
  const [heavy, setHeavy] = useState<"none" | "third">("third");
  const [mix, setMix] = useState<"equal" | "bigger">("equal");

  const weights = mix === "equal" ? [1, 1, 1] : [3, 1, 1];
  const r = balance({ algorithm, weights, durations: makeRequests(120, heavy === "none" ? 1000 : 3), seed: 4 });
  const normalised = r.work.map((w, s) => w / weights[s]);
  const top = Math.max(...normalised);

  return (
    <WidgetFrame title="Try it: spread 120 requests over three servers">
      <Choice label="Algorithm" value={algorithm} options={ALGORITHMS} onChange={setAlgorithm} />
      <Choice
        label="The requests"
        value={heavy}
        options={[
          { value: "none", label: "All the same size" },
          { value: "third", label: "Every third request is 10x heavier" },
        ]}
        onChange={setHeavy}
      />
      <Choice
        label="The servers"
        value={mix}
        options={[
          { value: "equal", label: "Three equal servers" },
          { value: "bigger", label: "Server 1 is three times bigger" },
        ]}
        onChange={setMix}
      />
      <div className="space-y-2">
        {r.work.map((work, s) => (
          <Meter
            key={s}
            label={`Server ${s + 1} (weight ${weights[s]})`}
            fraction={top === 0 ? 0 : normalised[s] / top}
            text={`${r.counts[s]} requests, ${work} units of work`}
            tone={normalised[s] === top && r.imbalance > 1.3 ? "bad" : "neutral"}
          />
        ))}
      </div>
      <Stats>
        <Stat label="Busiest server vs average" value={`${r.imbalance.toFixed(2)}x`} tone={r.imbalance > 1.3 ? "bad" : "good"} />
      </Stats>
      <p className="text-sm text-zinc-600 dark:text-zinc-400">{ALGORITHM_NOTES[algorithm]}</p>
    </WidgetFrame>
  );
}

// ---------------------------------------------------------------------------
const KEYS = Array.from({ length: 2000 }, (_, i) => `key-${i}`);

/** Hues spread evenly around the colour wheel, so neighbouring nodes look different. */
const nodeColor = (index: number, count: number): string => `hsl(${Math.round((index * 360) / count) + 10} 75% 42%)`;
const nodeNames = (n: number) => Array.from({ length: n }, (_, i) => `node-${String.fromCharCode(65 + i)}`);

export function RingDemo() {
  const [nodes, setNodes] = useState(4);
  const [vnodes, setVnodes] = useState<"1" | "10" | "100">("100");

  const v = Number(vnodes);
  const view = useMemo(() => {
    const names = nodeNames(nodes);
    const bigger = nodeNames(nodes + 1);
    const ring = buildRing(names, v);
    const loads = ringLoads(ring, KEYS);
    const nextRing = buildRing(bigger, v);
    return {
      names,
      ring,
      loads,
      skew: imbalance(Object.values(loads)),
      ringMoved: movedFraction(KEYS, (k) => lookupRing(ring, k) as string, (k) => lookupRing(nextRing, k) as string),
      modMoved: movedFraction(KEYS, (k) => modAssign(names, k), (k) => modAssign(bigger, k)),
    };
  }, [nodes, v]);

  const peak = Math.max(...Object.values(view.loads));

  return (
    <WidgetFrame title="Try it: a consistent hash ring">
      <Slider label="Nodes" value={nodes} min={2} max={8} onChange={setNodes} />
      <Choice
        label="Virtual nodes per node"
        value={vnodes}
        options={[
          { value: "1", label: "1" },
          { value: "10", label: "10" },
          { value: "100", label: "100" },
        ]}
        onChange={setVnodes}
      />
      <div className="grid items-center gap-4 sm:grid-cols-[14rem_1fr]">
        <svg viewBox="-110 -110 220 220" role="img" aria-label={`A ring with ${view.ring.length} points owned by ${nodes} nodes`} className="mx-auto w-56">
          <circle r="90" fill="none" className="stroke-zinc-300 dark:stroke-zinc-700" strokeWidth="2" />
          {view.ring.map((p, i) => {
            const angle = (p.position / 2 ** 32) * Math.PI * 2 - Math.PI / 2;
            const owner = view.names.indexOf(p.node);
            return <circle key={i} cx={Math.cos(angle) * 90} cy={Math.sin(angle) * 90} r={v === 1 ? 5 : 2.5} fill={nodeColor(owner, view.names.length)} />;
          })}
        </svg>
        <div className="space-y-2">
          {view.names.map((name, index) => (
            <Meter
              key={name}
              label={
                <span className="inline-flex items-center gap-2">
                  <span aria-hidden="true" className="inline-block h-3 w-3 rounded-full" style={{ background: nodeColor(index, view.names.length) }} />
                  {name}
                </span>
              } fraction={peak === 0 ? 0 : view.loads[name] / peak} text={`${view.loads[name]} keys`} tone={view.loads[name] === peak && view.skew > 1.5 ? "bad" : "neutral"} />
          ))}
        </div>
      </div>
      <Stats>
        <Stat label="Busiest node vs average" value={`${view.skew.toFixed(2)}x`} tone={view.skew > 1.5 ? "bad" : "good"} />
        <Stat label={`Keys moved when node ${nodes + 1} joins (ring)`} value={`${(view.ringMoved * 100).toFixed(0)}%`} tone="good" />
        <Stat label="Keys moved with hash mod N" value={`${(view.modMoved * 100).toFixed(0)}%`} tone="bad" />
      </Stats>
    </WidgetFrame>
  );
}

// ---------------------------------------------------------------------------
const LIMITERS: readonly { value: LimiterKind; label: string }[] = [
  { value: "fixed-window", label: "Fixed window" },
  { value: "sliding-window", label: "Sliding window" },
  { value: "token-bucket", label: "Token bucket" },
  { value: "leaky-bucket", label: "Leaky bucket" },
];

const LIMITER_NOTES: Record<LimiterKind, string> = {
  "fixed-window": "Counts requests per clock window. Cheap, but a burst split across a boundary can double the limit.",
  "sliding-window": "Counts requests in the last window. Accurate, but it must remember every recent request.",
  "token-bucket": "Refills tokens at a steady rate. Allows short bursts up to the bucket size, then the steady rate.",
  "leaky-bucket": "Lets requests out at a fixed rate, queueing a few. Smooth output, at the cost of some waiting.",
};

type Pattern = "boundary" | "burst" | "steady";

function arrivalsFor(pattern: Pattern, limit: number): number[] {
  if (pattern === "boundary") {
    return [...Array.from({ length: limit }, (_, k) => 1000 - 20 * (limit - k)), ...Array.from({ length: limit }, (_, k) => 1000 + 20 * k)];
  }
  if (pattern === "burst") return Array.from({ length: limit * 2 }, (_, k) => 100 + k * 5);
  return Array.from({ length: Math.floor(limit * 4.5) }, (_, k) => Math.round((k * 1000) / (limit * 1.5)));
}

export function RateLimiterDemo() {
  const [kind, setKind] = useState<LimiterKind>("fixed-window");
  const [pattern, setPattern] = useState<Pattern>("boundary");
  const [limit, setLimit] = useState(5);

  const arrivals = arrivalsFor(pattern, limit);
  const decisions = runLimiter({ kind, limit, windowMs: 1000 }, arrivals);
  const passed = decisions.filter((d) => d.allowed);
  const worst = Math.max(0, ...passed.map((d) => passed.filter((o) => o.at >= d.at && o.at < d.at + 1000).length));
  const span = Math.max(1500, ...decisions.map((d) => d.at)) + 100;
  const x = (t: number) => 10 + (t / span) * 580;

  return (
    <WidgetFrame title="Try it: rate limiting algorithms, limit per second">
      <Choice label="Algorithm" value={kind} options={LIMITERS} onChange={setKind} />
      <Choice
        label="Traffic"
        value={pattern}
        options={[
          { value: "boundary", label: "A burst either side of the one-second mark" },
          { value: "burst", label: "One burst at the start" },
          { value: "steady", label: "Steady, 50% over the limit" },
        ]}
        onChange={setPattern}
      />
      <Slider label="Limit (requests per second)" value={limit} min={2} max={10} onChange={setLimit} />
      <svg viewBox="0 0 600 70" role="img" aria-label={`${passed.length} of ${decisions.length} requests allowed. Most allowed in any second: ${worst}.`} className="w-full rounded border border-zinc-200 dark:border-zinc-800">
        <line x1={x(1000)} x2={x(1000)} y1="4" y2="66" strokeDasharray="4 3" className="stroke-zinc-400" />
        <text x={x(1000) + 4} y="14" fontSize="10" className="fill-zinc-600 dark:fill-zinc-400">1 s</text>
        {decisions.map((d, i) =>
          d.allowed ? (
            <circle key={i} cx={x(d.at)} cy="42" r="4" className="fill-emerald-600" />
          ) : (
            <text key={i} x={x(d.t)} y="46" fontSize="12" textAnchor="middle" className="fill-red-700 dark:fill-red-400">
              x
            </text>
          ),
        )}
      </svg>
      <p className="text-xs text-zinc-600 dark:text-zinc-400">Dots are requests let through. An x is a request rejected.</p>
      <Stats>
        <Stat label="Let through" value={`${passed.length} of ${decisions.length}`} />
        <Stat label="Most let through in any second" value={String(worst)} tone={worst > limit ? "bad" : "good"} />
        <Stat label="Limit" value={String(limit)} />
      </Stats>
      <p className="text-sm text-zinc-600 dark:text-zinc-400">{LIMITER_NOTES[kind]}</p>
    </WidgetFrame>
  );
}

// ---------------------------------------------------------------------------
const GLYPH = { ok: "OK", failed: "FAIL", rejected: "SKIP" } as const;
const GLYPH_STYLE = {
  ok: "border-emerald-600 text-emerald-800 dark:text-emerald-300",
  failed: "border-red-600 bg-red-50 text-red-800 dark:bg-red-950 dark:text-red-300",
  rejected: "border-zinc-400 text-zinc-700 dark:text-zinc-300",
} as const;

export function ResilienceDemo() {
  const [failure, setFailure] = useState(50);
  const [retries, setRetries] = useState(3);
  const [jitter, setJitter] = useState<"none" | "full">("full");
  const [outage, setOutage] = useState(12);
  const [threshold, setThreshold] = useState(3);
  const [cooldown, setCooldown] = useState(4);

  const amplification = retryAmplification(failure / 100, retries);
  const delays = backoffDelays(6, 100, 10_000, jitter, 3);
  const backend = Array.from({ length: 40 }, (_, i) => !(i >= 8 && i < 8 + outage));
  const calls = simulateBreaker(backend, { failureThreshold: threshold, cooldownCalls: cooldown });
  const rejected = calls.filter((c) => c.outcome === "rejected").length;
  const failed = calls.filter((c) => c.outcome === "failed").length;

  return (
    <WidgetFrame title="Try it: retries, backoff and a circuit breaker">
      <p className="text-sm font-semibold">Retries multiply the load</p>
      <Slider label="Chance an attempt fails" value={failure} min={0} max={100} format={(v) => `${v}%`} onChange={setFailure} />
      <Slider label="Retries allowed" value={retries} min={0} max={6} onChange={setRetries} />
      <Stats>
        <Stat label="Requests sent per original request" value={`${amplification.toFixed(2)}x`} tone={amplification > 2 ? "bad" : "good"} />
      </Stats>

      <p className="text-sm font-semibold">Spacing the retries out</p>
      <Choice
        label="Wait between retries"
        value={jitter}
        options={[
          { value: "none", label: "Exponential, no jitter" },
          { value: "full", label: "Exponential with full jitter" },
        ]}
        onChange={setJitter}
      />
      <p className="text-sm tabular-nums" aria-label="Retry delays">
        Delays: {delays.map((d) => `${d} ms`).join(", ")}
      </p>

      <p className="text-sm font-semibold">A circuit breaker during an outage</p>
      <Slider label="Outage length (calls)" value={outage} min={0} max={30} onChange={setOutage} />
      <Slider label="Open after this many failures in a row" value={threshold} min={1} max={8} onChange={setThreshold} />
      <Slider label="Calls rejected before probing again" value={cooldown} min={1} max={10} onChange={setCooldown} />
      <ol className="flex flex-wrap gap-1" aria-label="Outcome of each call">
        {calls.map((c, i) => (
          <li key={i} title={`call ${i + 1}: ${c.outcome} (${c.state})`} className={`rounded border px-1 py-0.5 text-[10px] font-semibold ${GLYPH_STYLE[c.outcome]}`}>
            {GLYPH[c.outcome]}
          </li>
        ))}
      </ol>
      <Stats>
        <Stat label="Calls that hit the failing service" value={String(failed)} tone={failed > threshold + 1 ? "bad" : "good"} />
        <Stat label="Calls rejected instantly" value={String(rejected)} />
      </Stats>
      <p className="text-xs text-zinc-600 dark:text-zinc-400">OK worked. FAIL reached a broken service. SKIP was rejected by the open breaker without trying.</p>
    </WidgetFrame>
  );
}

// ---------------------------------------------------------------------------
export function AutoscaleDemo() {
  const [multiplier, setMultiplier] = useState(6);
  const [delay, setDelay] = useState(4);
  const [shed, setShed] = useState(true);
  const [scaling, setScaling] = useState(true);

  const load = Array.from({ length: 40 }, (_, t) => (t >= 10 && t < 30 ? 1000 * multiplier : 1000));
  const ticks = simulateAutoscale({
    load,
    capacityPerServer: 1000,
    minServers: 2,
    maxServers: scaling ? 50 : 2,
    targetUtilization: 0.5,
    provisionDelay: delay,
    shedLoad: shed,
  });
  const offered = load.reduce((s, v) => s + v, 0);
  const served = ticks.reduce((s, t) => s + t.served, 0);
  const top = Math.max(...load, ...ticks.map((t) => t.servers * 1000));
  const point = (t: number, v: number) => `${10 + (t / 39) * 580},${130 - (v / top) * 115}`;

  return (
    <WidgetFrame title="Try it: a traffic spike, autoscaling and load shedding">
      <Slider label="Spike size" value={multiplier} min={2} max={10} format={(v) => `${v}x normal traffic`} onChange={setMultiplier} />
      <Slider label="Time for a new server to start taking traffic" value={delay} min={0} max={10} format={(v) => `${v} ticks`} onChange={setDelay} />
      <div className="flex flex-wrap gap-x-6 gap-y-2">
        <Toggle label="Autoscaling is on" checked={scaling} onChange={setScaling} />
        <Toggle label="Shed excess load instead of slowing down" checked={shed} onChange={setShed} />
      </div>
      <svg viewBox="0 0 600 140" role="img" aria-label={`Traffic and capacity over 40 ticks. ${Math.round((served / offered) * 100)}% of requests served.`} className="w-full rounded border border-zinc-200 dark:border-zinc-800">
        <polyline points={load.map((v, t) => point(t, v)).join(" ")} fill="none" strokeWidth="2" className="stroke-red-600" />
        <polyline points={ticks.map((t, i) => point(i, t.servers * 1000)).join(" ")} fill="none" strokeWidth="2" strokeDasharray="5 3" className="stroke-sky-700" />
      </svg>
      <p className="text-xs text-zinc-600 dark:text-zinc-400">Solid line: incoming traffic. Dashed line: capacity of the running servers.</p>
      <Stats>
        <Stat label="Requests served" value={`${((served / offered) * 100).toFixed(0)}%`} tone={served / offered > 0.97 ? "good" : "bad"} />
        <Stat label="Most servers running" value={String(Math.max(...ticks.map((t) => t.servers)))} />
        <Stat label="Requests dropped" value={`${(((offered - served) / offered) * 100).toFixed(0)}%`} />
      </Stats>
      <p className="text-sm text-zinc-600 dark:text-zinc-400">
        New servers need time to start, so the gap right after the spike is traffic nobody can serve. Without shedding, an overloaded
        server slows down for everyone and finishes almost nothing.
      </p>
      <Btn onClick={() => { setMultiplier(6); setDelay(4); setShed(true); setScaling(true); }}>Reset</Btn>
    </WidgetFrame>
  );
}
