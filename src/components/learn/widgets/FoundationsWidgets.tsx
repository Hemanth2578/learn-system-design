"use client";

import { useState } from "react";
import {
  burnRate,
  daysToExhaust,
  downtimeMinutesPerYear,
  errorBudgetMinutes,
  estimate,
  formatSi,
  nines,
  pageThrough,
  parallelAvailability,
  queryCost,
  requestPath,
  seriesAvailability,
  writeAmplification,
  type PagingStrategy,
} from "@/lib/widgets/foundations";
import { Choice, Meter, Slider, Stat, Stats, Toggle, WidgetFrame } from "./controls";

function formatMinutes(minutes: number): string {
  if (minutes < 1) return `${(minutes * 60).toFixed(0)} seconds`;
  if (minutes < 120) return `${minutes.toFixed(1)} minutes`;
  if (minutes < 60 * 48) return `${(minutes / 60).toFixed(1)} hours`;
  return `${(minutes / 1440).toFixed(1)} days`;
}

// ---------------------------------------------------------------------------
export function EstimatorDemo() {
  const [users, setUsers] = useState(50);
  const [actions, setActions] = useState(10);
  const [reads, setReads] = useState(90);
  const [sizeExp, setSizeExp] = useState(3);
  const [peak, setPeak] = useState(3);
  const [years, setYears] = useState(5);

  const e = estimate({ dailyUsers: users * 1e6, actionsPerUser: actions, readShare: reads / 100, bytesPerWrite: 10 ** sizeExp, peakFactor: peak, years });
  const servers = Math.ceil(e.peakQps / 750);

  return (
    <WidgetFrame title="Try it: back-of-envelope estimator">
      <Slider label="Daily active users" value={users} min={1} max={500} format={(v) => `${v} million`} onChange={setUsers} />
      <Slider label="Actions per user per day" value={actions} min={1} max={100} onChange={setActions} />
      <Slider label="Share of actions that are reads" value={reads} min={50} max={99} format={(v) => `${v}%`} onChange={setReads} />
      <Slider label="Size of one stored item" value={sizeExp} min={2} max={6} step={0.5} format={(v) => `${formatSi(10 ** v)}B`} onChange={setSizeExp} />
      <Slider label="Peak traffic compared with average" value={peak} min={1} max={10} format={(v) => `${v}x`} onChange={setPeak} />
      <Slider label="Keep data for" value={years} min={1} max={10} format={(v) => `${v} years`} onChange={setYears} />
      <Stats>
        <Stat label="Average rate" value={`${formatSi(e.avgQps)}/s`} />
        <Stat label="Peak rate" value={`${formatSi(e.peakQps)}/s`} />
        <Stat label="Peak reads" value={`${formatSi(e.peakReadQps)}/s`} />
        <Stat label="Peak writes" value={`${formatSi(e.peakWriteQps)}/s`} />
        <Stat label="Storage needed" value={`${formatSi(e.storageBytes)}B`} />
        <Stat label="Read bandwidth at peak" value={`${formatSi(e.egressBytesPerSec)}B/s`} />
      </Stats>
      <p className="text-sm text-zinc-600 dark:text-zinc-400">
        At 1,000 requests per second per server and 75% load, the peak needs about <strong>{servers}</strong> app server
        {servers === 1 ? "" : "s"}.
      </p>
    </WidgetFrame>
  );
}

// ---------------------------------------------------------------------------
export function RequestPathDemo() {
  const [dnsCached, setDns] = useState(false);
  const [useCdn, setCdn] = useState(false);
  const [cdnHit, setHit] = useState(true);
  const [keepAlive, setKeep] = useState(false);
  const [cacheHit, setCache] = useState(false);
  const [originRtt, setRtt] = useState(150);

  const path = requestPath({ dnsCached, useCdn, cdnHit, keepAlive, edgeRttMs: 20, originRttMs: originRtt, serverMs: 20, dbMs: 30, cacheHit });

  return (
    <WidgetFrame title="Try it: the journey of one request">
      <Slider label="Round trip to the origin data centre" value={originRtt} min={20} max={300} step={10} format={(v) => `${v} ms`} onChange={setRtt} />
      <div className="grid gap-2 sm:grid-cols-2">
        <Toggle label="DNS answer is already cached" checked={dnsCached} onChange={setDns} />
        <Toggle label="Connection is reused (keep-alive)" checked={keepAlive} onChange={setKeep} />
        <Toggle label="Put a CDN in front (edge is 20 ms away)" checked={useCdn} onChange={setCdn} />
        <Toggle label="The CDN already has the page" checked={cdnHit} disabled={!useCdn} onChange={setHit} />
        <Toggle label="The app finds the data in its cache" checked={cacheHit} disabled={useCdn && cdnHit} onChange={setCache} />
      </div>
      <div className="space-y-2">
        {path.steps.map((s) => (
          <Meter key={s.name} label={s.name} fraction={path.totalMs === 0 ? 0 : s.ms / path.totalMs} text={`${s.ms} ms`} />
        ))}
      </div>
      <Stats>
        <Stat label="Total time to the first response" value={`${path.totalMs} ms`} tone={path.totalMs <= 100 ? "good" : undefined} />
      </Stats>
    </WidgetFrame>
  );
}

// ---------------------------------------------------------------------------
export function PaginationDemo() {
  const [strategy, setStrategy] = useState<PagingStrategy>("offset");
  const [mutation, setMutation] = useState<"none" | "insert" | "delete">("insert");
  const [changes, setChanges] = useState(2);

  const r = pageThrough({ initial: 100, pageSize: 10, pages: 4, strategy, mutation, changesPerPage: changes });
  const seenBefore = new Set<number>();

  return (
    <WidgetFrame title="Try it: paging through a feed that keeps changing">
      <Choice
        label="How the next page is requested"
        value={strategy}
        options={[
          { value: "offset", label: "Offset: skip the first N items" },
          { value: "cursor", label: "Cursor: items older than the last one seen" },
        ]}
        onChange={setStrategy}
      />
      <Choice
        label="What happens between page requests"
        value={mutation}
        options={[
          { value: "none", label: "Nothing" },
          { value: "insert", label: "New items are posted" },
          { value: "delete", label: "Recent items are deleted" },
        ]}
        onChange={setMutation}
      />
      <Slider label="Items posted or deleted between pages" value={changes} min={1} max={5} onChange={setChanges} />
      <ol className="flex flex-wrap gap-1" aria-label="Items returned, in order">
        {r.seen.map((id, i) => {
          const repeat = seenBefore.has(id);
          seenBefore.add(id);
          return (
            <li
              key={i}
              className={`rounded border px-1.5 py-0.5 text-xs tabular-nums ${
                repeat ? "border-amber-600 bg-amber-100 dark:bg-amber-950" : "border-zinc-300 dark:border-zinc-700"
              }`}
            >
              {id}
              {repeat && <span className="ml-1 font-semibold"> again</span>}
            </li>
          );
        })}
      </ol>
      <Stats>
        <Stat label="Items returned" value={String(r.seen.length)} />
        <Stat label="Shown twice" value={String(r.duplicates)} tone={r.duplicates > 0 ? "bad" : "good"} />
        <Stat label="Never shown" value={String(r.missed)} tone={r.missed > 0 ? "bad" : "good"} />
      </Stats>
    </WidgetFrame>
  );
}

// ---------------------------------------------------------------------------
export function IndexDemo() {
  const [rowsExp, setRowsExp] = useState(6);
  const [matchesExp, setMatchesExp] = useState(0);
  const [indexed, setIndexed] = useState(true);
  const [indexes, setIndexes] = useState(2);

  const rows = 10 ** rowsExp;
  const matches = Math.min(rows, 10 ** matchesExp);
  const cost = queryCost({ rows, matches, indexed });
  const scan = queryCost({ rows, matches, indexed: false }).pageReads;

  return (
    <WidgetFrame title="Try it: what an index buys, and what it costs">
      <Slider label="Rows in the table" value={rowsExp} min={3} max={9} format={(v) => formatSi(10 ** v)} onChange={setRowsExp} />
      <Slider label="Rows the query returns" value={matchesExp} min={0} max={8} format={(v) => formatSi(Math.min(rows, 10 ** v))} onChange={setMatchesExp} />
      <Toggle label="The filtered column has an index" checked={indexed} onChange={setIndexed} />
      <Slider label="Indexes on the table" value={indexes} min={0} max={8} onChange={setIndexes} />
      <Meter label="Page reads compared with a full scan" fraction={cost.pageReads / scan} text={`${formatSi(cost.pageReads)} of ${formatSi(scan)}`} tone={cost.strategy === "full scan" ? "warn" : "good"} />
      <Stats>
        <Stat label="Plan chosen" value={cost.strategy} />
        <Stat label="Page reads per query" value={formatSi(cost.pageReads)} />
        <Stat label="Work per insert" value={`${writeAmplification(indexes)}x`} />
      </Stats>
      <p className="text-sm text-zinc-600 dark:text-zinc-400">
        An index turns a scan of every page into a short walk down a tree, but only while the query returns few rows. Each extra index
        also makes every insert and update do more work.
      </p>
    </WidgetFrame>
  );
}

// ---------------------------------------------------------------------------
export function AvailabilityDemo() {
  const [each, setEach] = useState<"0.99" | "0.999" | "0.9999">("0.999");
  const [parts, setParts] = useState(4);
  const [replicas, setReplicas] = useState(1);

  const a = Number(each);
  const perPart = parallelAvailability(Array(replicas).fill(a));
  const overall = seriesAvailability(Array(parts).fill(perPart));

  return (
    <WidgetFrame title="Try it: availability of a request path">
      <Choice
        label="Availability of one component copy"
        value={each}
        options={[
          { value: "0.99", label: "99%" },
          { value: "0.999", label: "99.9%" },
          { value: "0.9999", label: "99.99%" },
        ]}
        onChange={setEach}
      />
      <Slider label="Components a request must pass through, in a row" value={parts} min={1} max={10} onChange={setParts} />
      <Slider label="Copies of each component, in parallel" value={replicas} min={1} max={4} onChange={setReplicas} />
      <Stats>
        <Stat label="Availability" value={`${(overall * 100).toFixed(4)}%`} />
        <Stat label="Nines" value={nines(overall).toFixed(2)} />
        <Stat label="Downtime per year" value={formatMinutes(downtimeMinutesPerYear(overall))} tone={overall < 0.999 ? "bad" : "good"} />
      </Stats>
      <p className="text-sm text-zinc-600 dark:text-zinc-400">
        Components in a row multiply their availabilities, so every extra one lowers the total. Copies in parallel multiply their failure
        chances instead, which raises it.
      </p>
    </WidgetFrame>
  );
}

// ---------------------------------------------------------------------------
export function ErrorBudgetDemo() {
  const [slo, setSlo] = useState<"0.99" | "0.995" | "0.999" | "0.9995" | "0.9999">("0.999");
  const [days, setDays] = useState(30);
  const [errorPct, setErrorPct] = useState(0.5);

  const target = Number(slo);
  const burn = burnRate(errorPct / 100, target);
  const remaining = daysToExhaust(burn, days);

  return (
    <WidgetFrame title="Try it: error budget and burn rate">
      <Choice
        label="Service level objective (share of good requests)"
        value={slo}
        options={[
          { value: "0.99", label: "99%" },
          { value: "0.995", label: "99.5%" },
          { value: "0.999", label: "99.9%" },
          { value: "0.9995", label: "99.95%" },
          { value: "0.9999", label: "99.99%" },
        ]}
        onChange={setSlo}
      />
      <Slider label="Measurement window" value={days} min={7} max={90} format={(v) => `${v} days`} onChange={setDays} />
      <Slider label="Requests failing right now" value={errorPct} min={0} max={5} step={0.05} format={(v) => `${v.toFixed(2)}%`} onChange={setErrorPct} />
      <Stats>
        <Stat label="Error budget for the window" value={formatMinutes(errorBudgetMinutes(target, days))} />
        <Stat label="Burn rate" value={`${burn.toFixed(1)}x`} tone={burn > 1 ? "bad" : "good"} />
        <Stat label="Budget lasts" value={Number.isFinite(remaining) ? (remaining >= days ? "the whole window" : `${remaining.toFixed(1)} days`) : "indefinitely"} tone={remaining < days ? "bad" : "good"} />
      </Stats>
      <p className="text-sm text-zinc-600 dark:text-zinc-400">
        {burn <= 1
          ? "At this error rate the budget lasts the whole window, so there is room to ship changes."
          : "The budget runs out before the window ends. Slow releases and fix reliability first. A burn rate this high should page someone."}
      </p>
    </WidgetFrame>
  );
}
