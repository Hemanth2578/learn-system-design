"use client";

import { useMemo, useState } from "react";
import {
  SNOWFLAKE_EPOCH_MS,
  assignPartitions,
  bloomAdd,
  bloomFalsePositiveRate,
  bloomFill,
  bloomHas,
  buildIndex,
  collisionProbability,
  compareIds,
  consumerLag,
  createBloom,
  generateSnowflakes,
  idleConsumers,
  optimalHashCount,
  postingList,
  rebalanceMoves,
  search,
  slidingCounts,
  tokenize,
  tumblingWindows,
  type IdRequest,
} from "@/lib/widgets/data";
import { Choice, Meter, Slider, Stat, Stats, Toggle, WidgetFrame } from "./controls";

// ---------------------------------------------------------------------------
export function SnowflakeDemo() {
  const [machines, setMachines] = useState(3);
  const [perMs, setPerMs] = useState(2);
  const [clash, setClash] = useState(false);

  const requests: IdRequest[] = [];
  for (let ms = 0; ms < 3; ms++) {
    for (let m = 0; m < machines; m++) {
      for (let r = 0; r < perMs; r++) {
        requests.push({ timestampMs: SNOWFLAKE_EPOCH_MS + 1000 + ms, machineId: clash && m === 1 ? 0 : m, node: m });
      }
    }
  }
  const ids = generateSnowflakes(requests);
  const unique = new Set(ids.map((x) => x.id)).size;
  const sorted = ids.every((x, i) => i === 0 || compareIds(ids[i - 1].id, x.id) <= 0);

  return (
    <WidgetFrame title="Try it: generate unique ids without a central counter">
      <Slider label="Machines generating ids" value={machines} min={1} max={4} onChange={setMachines} />
      <Slider label="Ids each machine makes per millisecond" value={perMs} min={1} max={5} onChange={setPerMs} />
      <Toggle label="Give machines 1 and 2 the same machine id (a configuration mistake)" checked={clash} disabled={machines < 2} onChange={setClash} />
      <div className="overflow-x-auto">
        <table className="w-full text-xs tabular-nums">
          <caption className="sr-only">First ids generated</caption>
          <thead>
            <tr className="text-left">
              <th className="pr-3">Id</th>
              <th className="pr-3">Time (ms)</th>
              <th className="pr-3">Machine</th>
              <th>Sequence</th>
            </tr>
          </thead>
          <tbody>
            {ids.slice(0, 8).map((x, i) => (
              <tr key={i}>
                <td className="pr-3 font-mono">{x.id}</td>
                <td className="pr-3">+{x.parts.timestampMs - SNOWFLAKE_EPOCH_MS - 1000}</td>
                <td className="pr-3">{x.parts.machineId}</td>
                <td>{x.parts.sequence}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Stats>
        <Stat label="Unique ids" value={`${unique} of ${ids.length}`} tone={unique === ids.length ? "good" : "bad"} />
        <Stat label="Sorted by creation time" value={sorted ? "yes" : "no"} tone={sorted ? "good" : "bad"} />
        <Stat label="Capacity per machine" value="4,096 per ms" />
      </Stats>
      <p className="text-sm text-zinc-600 dark:text-zinc-400">
        Random 128-bit ids collide with probability about {collisionProbability(122, 1e9).toExponential(0)} even after a billion ids, but
        they are not sorted by time. A random 32-bit id would collide with {(collisionProbability(32, 100_000) * 100).toFixed(0)}%
        probability after only 100,000.
      </p>
    </WidgetFrame>
  );
}

// ---------------------------------------------------------------------------
export function BloomDemo() {
  const [bits, setBits] = useState(2000);
  const [hashes, setHashes] = useState(5);
  const [items, setItems] = useState(200);

  const view = useMemo(() => {
    let filter = createBloom(bits, hashes);
    for (let i = 0; i < items; i++) filter = bloomAdd(filter, `member-${i}`);
    const trials = 3000;
    let falsePositives = 0;
    for (let i = 0; i < trials; i++) if (bloomHas(filter, `stranger-${i}`)) falsePositives++;
    return { fill: bloomFill(filter), measured: falsePositives / trials };
  }, [bits, hashes, items]);

  const theory = bloomFalsePositiveRate(bits, items, hashes);
  const best = optimalHashCount(bits, items);

  return (
    <WidgetFrame title="Try it: a Bloom filter's false positives">
      <Slider label="Bits in the filter" value={bits} min={100} max={4000} step={100} onChange={setBits} />
      <Slider label="Hash functions" value={hashes} min={1} max={12} onChange={setHashes} />
      <Slider label="Items added" value={items} min={10} max={500} step={10} onChange={setItems} />
      <Meter label="Bits set to 1" fraction={view.fill} text={`${(view.fill * 100).toFixed(0)}%`} tone={view.fill > 0.6 ? "warn" : "neutral"} />
      <Stats>
        <Stat label="False positive rate (theory)" value={`${(theory * 100).toFixed(2)}%`} />
        <Stat label="False positive rate (measured)" value={`${(view.measured * 100).toFixed(2)}%`} tone={view.measured > 0.05 ? "bad" : "good"} />
        <Stat label="Best number of hashes" value={String(best)} />
        <Stat label="Bits per item" value={(bits / items).toFixed(1)} />
        <Stat label="False negatives" value="never" tone="good" />
      </Stats>
      <p className="text-sm text-zinc-600 dark:text-zinc-400">
        &quot;No&quot; from a Bloom filter is always right. &quot;Yes&quot; can be wrong, so the real lookup still happens, but only for the few
        keys that pass. Measured rates come from testing 3,000 items that were never added.
      </p>
    </WidgetFrame>
  );
}

// ---------------------------------------------------------------------------
const DOCS = [
  "A cache keeps hot data in memory so reads are fast.",
  "Replication copies data to several machines for availability.",
  "A database index makes reads fast but slows down writes.",
  "Partitioning splits data across machines when one machine is not enough.",
  "A queue absorbs bursts of writes and smooths the load.",
  "The cache hit ratio decides how many reads reach the database.",
  "Consensus protocols let machines agree on a single leader.",
  "A load balancer spreads requests across healthy machines.",
];

export function SearchDemo() {
  const [query, setQuery] = useState("cache reads");
  const index = useMemo(() => buildIndex(DOCS), []);
  const terms = [...new Set(tokenize(query))];
  const hits = search(index, query);

  return (
    <WidgetFrame title="Try it: search with an inverted index">
      <label className="block text-sm">
        Search terms (all must match)
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          className="mt-1 w-full rounded border border-zinc-300 bg-white px-2 py-1 dark:border-zinc-700 dark:bg-zinc-900"
        />
      </label>
      <div>
        <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-zinc-600 dark:text-zinc-400">Posting lists</p>
        {terms.length === 0 ? (
          <p className="text-sm text-zinc-600 dark:text-zinc-400">Only common words were typed, and those are ignored.</p>
        ) : (
          <ul className="space-y-1 text-sm">
            {terms.map((t) => {
              const docs = postingList(index, t);
              return (
                <li key={t}>
                  <span className="font-mono">{t}</span> appears in documents {docs.length === 0 ? "none" : docs.join(", ")}
                </li>
              );
            })}
          </ul>
        )}
      </div>
      <div aria-live="polite">
        <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-zinc-600 dark:text-zinc-400">Results, best first</p>
        {hits.length === 0 ? (
          <p className="text-sm text-zinc-600 dark:text-zinc-400">No document contains every term.</p>
        ) : (
          <ol className="space-y-1.5 text-sm">
            {hits.map((h) => (
              <li key={h.doc} className="rounded border border-zinc-200 p-2 dark:border-zinc-800">
                <span className="tabular-nums text-zinc-600 dark:text-zinc-400">score {h.score.toFixed(2)}:</span> {DOCS[h.doc]}
              </li>
            ))}
          </ol>
        )}
      </div>
      <p className="text-sm text-zinc-600 dark:text-zinc-400">
        The index maps each word to the documents that contain it, so a query reads a few short lists instead of scanning every document.
        Rarer words score higher, and so do documents that repeat a word.
      </p>
    </WidgetFrame>
  );
}

// ---------------------------------------------------------------------------
const EVENT_TIMES = [1, 3, 4, 9, 12, 8, 15, 22, 14, 21, 31, 19];
const EVENTS = EVENT_TIMES.map((eventTime, i) => ({ eventTime, arrivalTime: i, value: 1 }));

export function StreamWindowDemo() {
  const [kind, setKind] = useState<"tumbling" | "sliding">("tumbling");
  const [size, setSize] = useState(10);
  const [slide, setSlide] = useState(5);
  const [lateness, setLateness] = useState(0);

  const tumbling = tumblingWindows(EVENTS, size, lateness);
  const windows = kind === "tumbling" ? tumbling.windows : slidingCounts(EVENTS, size, slide);
  const lateTimes = new Set(tumbling.late.map((e) => e.eventTime));
  const peak = Math.max(1, ...windows.map((w) => w.count));

  return (
    <WidgetFrame title="Try it: counting events in time windows">
      <Choice
        label="Window type"
        value={kind}
        options={[
          { value: "tumbling", label: "Tumbling: fixed, no overlap" },
          { value: "sliding", label: "Sliding: overlapping" },
        ]}
        onChange={setKind}
      />
      <Slider label="Window length" value={size} min={5} max={20} format={(v) => `${v} s`} onChange={setSize} />
      {kind === "sliding" ? (
        <Slider label="A new window starts every" value={slide} min={2} max={10} format={(v) => `${v} s`} onChange={setSlide} />
      ) : (
        <Slider label="Allowed lateness before a window closes" value={lateness} min={0} max={10} format={(v) => `${v} s`} onChange={setLateness} />
      )}
      <div>
        <p className="mb-1 text-xs text-zinc-600 dark:text-zinc-400">Events in the order they arrived, labelled with when they happened:</p>
        <ol className="flex flex-wrap gap-1">
          {EVENT_TIMES.map((t, i) => {
            const isLate = kind === "tumbling" && lateTimes.has(t);
            return (
              <li key={i} className={`rounded border px-1.5 py-0.5 text-xs tabular-nums ${isLate ? "border-red-600 bg-red-50 dark:bg-red-950" : "border-zinc-300 dark:border-zinc-700"}`}>
                t={t}
                {isLate && <span className="ml-1 font-semibold">dropped</span>}
              </li>
            );
          })}
        </ol>
      </div>
      <div className="space-y-2" aria-live="polite">
        {windows.map((w) => (
          <Meter key={w.start} label={`${w.start}s to ${w.end}s`} fraction={w.count / peak} text={`${w.count} events`} />
        ))}
      </div>
      <p className="text-sm text-zinc-600 dark:text-zinc-400">
        Events arrive out of order. With a tumbling window and no lateness, an event that arrives after its window closed is dropped.
        Allowing some lateness keeps windows open longer, which costs delay and memory.
      </p>
    </WidgetFrame>
  );
}

// ---------------------------------------------------------------------------
export function ConsumerGroupDemo() {
  const [partitions, setPartitions] = useState(6);
  const [consumers, setConsumers] = useState(3);
  const [produce, setProduce] = useState(100);
  const [consume, setConsume] = useState(300);

  const assignment = assignPartitions(partitions, consumers);
  const lag = consumerLag({ partitions, consumers, producePerPartition: produce, consumePerConsumer: consume, seconds: 30 });
  const peak = Math.max(1, ...lag);
  const moves = consumers > 1 ? rebalanceMoves(assignPartitions(partitions, consumers - 1), assignment) : 0;
  const idle = idleConsumers(assignment);

  return (
    <WidgetFrame title="Try it: a consumer group reading a partitioned log">
      <Slider label="Partitions in the topic" value={partitions} min={1} max={12} onChange={setPartitions} />
      <Slider label="Consumers in the group" value={consumers} min={1} max={14} onChange={setConsumers} />
      <Slider label="Messages per second arriving at each partition" value={produce} min={50} max={300} step={10} onChange={setProduce} />
      <Slider label="Messages per second one consumer can process" value={consume} min={100} max={600} step={50} onChange={setConsume} />
      <ul className="grid gap-2 sm:grid-cols-2" aria-label="Partition assignment">
        {assignment.map((parts, c) => (
          <li key={c} className={`rounded border p-2 text-sm ${parts.length === 0 ? "border-dashed border-zinc-400 text-zinc-600 dark:text-zinc-400" : "border-zinc-300 dark:border-zinc-700"}`}>
            Consumer {c + 1}: {parts.length === 0 ? "idle, nothing to read" : `partitions ${parts.join(", ")}`}
          </li>
        ))}
      </ul>
      <div className="space-y-2">
        {lag.map((l, p) => (
          <Meter key={p} label={`Partition ${p} backlog after 30 s`} fraction={l / peak} text={`${Math.round(l).toLocaleString()} messages`} tone={l > 0 ? "bad" : "good"} />
        ))}
      </div>
      <Stats>
        <Stat label="Idle consumers" value={String(idle)} tone={idle > 0 ? "bad" : "good"} />
        <Stat label="Partitions that moved when the last consumer joined" value={String(moves)} />
      </Stats>
      <p className="text-sm text-zinc-600 dark:text-zinc-400">
        A partition is read by one consumer in the group at a time, which keeps its messages in order. So the partition count caps how
        many consumers can help, and consumers beyond it sit idle.
      </p>
    </WidgetFrame>
  );
}
