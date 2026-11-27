"use client";

import { useState } from "react";
import {
  REGIONS,
  compareClocks,
  electionOutcome,
  failoverImpact,
  faultsTolerated,
  gIncrement,
  gMerge,
  gValue,
  gossipSpread,
  lastWriteWins,
  quorumSize,
  readLatency,
  runSaga,
  simulateLockPause,
  twoPhaseCommit,
  voteSplit,
  writeLatency,
  type Topology,
} from "@/lib/widgets/distributed";
import { Btn, Choice, Meter, Slider, Stat, Stats, Toggle, WidgetFrame } from "./controls";

const seconds = (ms: number): string => `${(ms / 1000).toFixed(ms % 1000 === 0 ? 0 : 1)} s`;

// ---------------------------------------------------------------------------
export function ElectionDemo() {
  const [size, setSize] = useState(5);
  const [down, setDown] = useState(0);
  const [split, setSplit] = useState(false);
  const [sideA, setSideA] = useState(2);
  const [candidates, setCandidates] = useState(1);

  const downCount = Math.min(down, size - 1);
  const alive = size - downCount;
  const a = Math.max(1, Math.min(sideA, alive - 1));
  const partitioned = split && alive >= 2;
  const groups = partitioned ? [a, alive - a] : [alive];
  const outcome = electionOutcome(size, groups);
  const largest = Math.max(...groups);
  const vote = voteSplit(largest, Math.min(candidates, largest), size);

  return (
    <WidgetFrame title="Try it: can this cluster elect a leader?">
      <Slider label="Nodes in the cluster" value={size} min={3} max={9} onChange={setSize} />
      <Slider label="Nodes that have crashed" value={downCount} min={0} max={size - 1} onChange={setDown} />
      <Toggle label="The network splits the surviving nodes into two groups" checked={split} disabled={alive < 2} onChange={setSplit} />
      {partitioned && <Slider label="Nodes on side A" value={a} min={1} max={alive - 1} onChange={setSideA} />}
      <ul className="flex flex-wrap gap-2" aria-label="Nodes">
        {Array.from({ length: size }, (_, i) => {
          const crashed = i < downCount;
          const side = partitioned ? (i - downCount < a ? "side A" : "side B") : "up";
          return (
            <li key={i} className={`rounded border-2 px-3 py-2 text-xs ${crashed ? "border-dashed border-zinc-400 text-zinc-600 dark:text-zinc-400" : "border-emerald-600"}`}>
              Node {i + 1}
              <br />
              {crashed ? "crashed" : side}
            </li>
          );
        })}
      </ul>
      <Stats>
        <Stat label="Votes needed (majority of all nodes)" value={String(quorumSize(size))} />
        <Stat label="Crashes the cluster survives" value={String(faultsTolerated(size))} />
        <Stat label="A leader can be elected" value={outcome.some((g) => g.canElect) ? "yes" : "no"} tone={outcome.some((g) => g.canElect) ? "good" : "bad"} />
      </Stats>
      <ul className="space-y-1 text-sm">
        {outcome.map((g, i) => (
          <li key={i}>
            {partitioned ? `Side ${i === 0 ? "A" : "B"}` : "The group"} has {g.size} node{g.size === 1 ? "" : "s"}: {g.canElect ? "it can elect a leader" : "it cannot reach a majority, so it makes no progress"}.
          </li>
        ))}
      </ul>
      <Slider label="Nodes that time out at the same moment and ask for votes" value={Math.min(candidates, largest)} min={1} max={Math.min(4, largest)} onChange={setCandidates} />
      <p aria-live="polite" className="text-sm">
        Votes: {vote.votes.join(" and ")}.{" "}
        {vote.winner === null ? <strong>No one wins, so they wait a random time and try again (a split vote).</strong> : <strong>Candidate {vote.winner + 1} wins the election.</strong>}
      </p>
    </WidgetFrame>
  );
}

// ---------------------------------------------------------------------------
const SAGA_STEPS = ["Reserve stock", "Charge the card", "Ship the order"] as const;

export function TransactionDemo() {
  const [protocol, setProtocol] = useState<"2pc" | "saga">("2pc");
  const [no, setNo] = useState([false, false, false]);
  const [crash, setCrash] = useState(false);
  const [failing, setFailing] = useState<"none" | "0" | "1" | "2">("2");

  const two = twoPhaseCommit({ votes: no.map((n) => (n ? "no" : "yes")), coordinatorCrashesAfterPrepare: crash });
  const saga = runSaga(SAGA_STEPS.map((name, i) => ({ name, fails: failing === String(i) })));

  return (
    <WidgetFrame title="Try it: two-phase commit versus a saga">
      <Choice
        label="Approach"
        value={protocol}
        options={[
          { value: "2pc", label: "Two-phase commit" },
          { value: "saga", label: "Saga with compensations" },
        ]}
        onChange={setProtocol}
      />
      {protocol === "2pc" ? (
        <>
          <div className="grid gap-2 sm:grid-cols-3">
            {["Orders", "Payments", "Inventory"].map((name, i) => (
              <Toggle key={name} label={`${name} votes no`} checked={no[i]} onChange={(v) => setNo(no.map((x, j) => (j === i ? v : x)))} />
            ))}
          </div>
          <Toggle label="The coordinator crashes after collecting the votes" checked={crash} onChange={setCrash} />
          <ul className="grid gap-2 sm:grid-cols-3" aria-label="Participant states">
            {["Orders", "Payments", "Inventory"].map((name, i) => (
              <li key={name} className="rounded border border-zinc-300 p-2 text-sm dark:border-zinc-700">
                {name}: <strong>{two.participants[i]}</strong>
              </li>
            ))}
          </ul>
          <Stats>
            <Stat label="Outcome" value={two.decision} tone={two.decision === "commit" ? "good" : two.decision === "blocked" ? "bad" : undefined} />
          </Stats>
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            {two.decision === "blocked"
              ? "Every participant voted yes and is holding its locks, waiting for an answer that has not come. This is the blocking problem of two-phase commit."
              : two.decision === "abort"
                ? "One no vote is enough: everyone rolls back."
                : "Everyone agreed, so everyone commits together."}
          </p>
        </>
      ) : (
        <>
          <Choice
            label="Which step fails?"
            value={failing}
            options={[
              { value: "none", label: "None" },
              { value: "0", label: "Reserve" },
              { value: "1", label: "Charge" },
              { value: "2", label: "Ship" },
            ]}
            onChange={setFailing}
          />
          <ol className="space-y-1 text-sm" aria-label="What happened, in order">
            {saga.log.map((l, i) => (
              <li key={i}>
                {l.action === "done" ? "Done" : l.action === "failed" ? "Failed" : "Undone"}: {l.step}
              </li>
            ))}
          </ol>
          <Stats>
            <Stat label="Outcome" value={saga.outcome} tone={saga.outcome === "completed" ? "good" : undefined} />
          </Stats>
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            Each step commits on its own, so nothing is locked while waiting. A failure is repaired by running the earlier steps&apos; undo actions, so
            other users can briefly see the intermediate state.
          </p>
        </>
      )}
    </WidgetFrame>
  );
}

// ---------------------------------------------------------------------------
export function ConflictDemo() {
  const [ia, setIa] = useState(3);
  const [ib, setIb] = useState(4);
  const [later, setLater] = useState<"A" | "B">("B");

  const winner = lastWriteWins({ value: ia, time: later === "A" ? 2 : 1, node: "A" }, { value: ib, time: later === "B" ? 2 : 1, node: "B" });
  const lost = ia + ib - winner.value;
  const merged = gMerge(gIncrement({}, "A", ia), gIncrement({}, "B", ib));
  const relation = compareClocks({ A: ia }, { B: ib });

  return (
    <WidgetFrame title="Try it: two replicas count while cut off from each other">
      <Slider label="Increments made on replica A" value={ia} min={0} max={10} onChange={setIa} />
      <Slider label="Increments made on replica B" value={ib} min={0} max={10} onChange={setIb} />
      <Choice
        label="Whose last write has the later timestamp?"
        value={later}
        options={[
          { value: "A", label: "Replica A" },
          { value: "B", label: "Replica B" },
        ]}
        onChange={setLater}
      />
      <Stats>
        <Stat label="Correct total" value={String(ia + ib)} />
        <Stat label="Last write wins gives" value={String(winner.value)} tone={lost > 0 ? "bad" : "good"} />
        <Stat label="Increments lost" value={String(lost)} tone={lost > 0 ? "bad" : "good"} />
        <Stat label="Counter CRDT gives" value={String(gValue(merged))} tone="good" />
        <Stat label="Versions are" value={relation === "concurrent" ? "concurrent" : relation} />
      </Stats>
      <p className="text-sm text-zinc-600 dark:text-zinc-400">
        When two replicas change the same value without seeing each other, neither version is newer. Last write wins keeps one and silently
        drops the other. A counter built as a CRDT tracks each replica&apos;s own count and merges by taking the larger one per replica, so
        every increment survives, whatever order the merges happen in.
      </p>
    </WidgetFrame>
  );
}

// ---------------------------------------------------------------------------
export function GossipDemo() {
  const [nodes, setNodes] = useState(100);
  const [fanout, setFanout] = useState(2);
  const [seed, setSeed] = useState(1);

  const counts = gossipSpread(nodes, fanout, seed);
  const rounds = counts.length - 1;
  const messages = counts.slice(0, -1).reduce((sum, c) => sum + c * fanout, 0);
  const point = (r: number, c: number) => `${10 + (r / Math.max(1, rounds)) * 580},${130 - (c / nodes) * 115}`;

  return (
    <WidgetFrame title="Try it: spreading a rumour by gossip">
      <Slider label="Nodes in the cluster" value={nodes} min={10} max={500} step={10} onChange={setNodes} />
      <Slider label="Peers each informed node tells per round" value={fanout} min={1} max={5} onChange={setFanout} />
      <svg viewBox="0 0 600 140" role="img" aria-label={`All ${nodes} nodes informed after ${rounds} rounds`} className="w-full rounded border border-zinc-200 dark:border-zinc-800">
        <polyline points={counts.map((c, r) => point(r, c)).join(" ")} fill="none" strokeWidth="2" className="stroke-sky-700" />
      </svg>
      <p className="text-xs text-zinc-600 dark:text-zinc-400">Share of nodes that know the news, round by round.</p>
      <Stats>
        <Stat label="Rounds until everyone knows" value={String(rounds)} />
        <Stat label="Messages sent in total" value={messages.toLocaleString()} />
        <Stat label="Most any node sends per round" value={String(fanout)} tone="good" />
      </Stats>
      <Btn onClick={() => setSeed(seed + 1)}>Run again with different random choices</Btn>
      <p className="text-sm text-zinc-600 dark:text-zinc-400">
        The number of rounds grows with the logarithm of the cluster size, and no node ever does more than a few messages per round. That is
        why gossip scales to thousands of nodes, and why it is used for membership and failure detection.
      </p>
    </WidgetFrame>
  );
}

// ---------------------------------------------------------------------------
export function LockDemo() {
  const [ttl, setTtl] = useState(2000);
  const [pause, setPause] = useState(4000);
  const [fencing, setFencing] = useState(false);

  const r = simulateLockPause({ ttlMs: ttl, pauseMs: pause, fencing });

  return (
    <WidgetFrame title="Try it: a lock holder that pauses">
      <Slider label="Lock lease length" value={ttl} min={500} max={5000} step={500} format={seconds} onChange={setTtl} />
      <Slider label="How long client A freezes (garbage collection, stall)" value={pause} min={100} max={6000} step={100} format={seconds} onChange={setPause} />
      <Toggle label="The storage checks fencing tokens" checked={fencing} onChange={setFencing} />
      <ol className="space-y-1 text-sm" aria-label="Timeline">
        {r.events.map((e, i) => (
          <li key={i}>
            <span className="tabular-nums text-zinc-600 dark:text-zinc-400">{seconds(e.t)}</span> {e.who === "lock" ? "Lock service" : e.who === "storage" ? "Storage" : `Client ${e.who}`}: {e.text}
          </li>
        ))}
      </ol>
      <Stats>
        <Stat label="Data" value={r.corrupted ? "corrupted by two writers" : "safe"} tone={r.corrupted ? "bad" : "good"} />
      </Stats>
      <p className="text-sm text-zinc-600 dark:text-zinc-400">
        A lease expires on the clock, but a paused client does not know time has passed. The lock alone cannot stop it from writing. A
        fencing token, a number that increases with every grant and that the storage checks, lets the storage refuse the stale writer.
      </p>
    </WidgetFrame>
  );
}

// ---------------------------------------------------------------------------
const TOPOLOGIES: readonly { value: Topology; label: string }[] = [
  { value: "single-leader", label: "One leader in US East" },
  { value: "quorum", label: "Majority quorum across regions" },
  { value: "active-active", label: "Active-active, async replication" },
];

const TOPOLOGY_NOTES: Record<Topology, string> = {
  "single-leader": "Simple and consistent. Writers far from the leader pay the full round trip.",
  quorum: "Strongly consistent without a fixed leader. Every write waits for the nearest other region.",
  "active-active": "Fast writes everywhere, but two regions can accept conflicting updates that must be merged.",
};

export function RegionDemo() {
  const [topology, setTopology] = useState<Topology>("single-leader");
  const [origin, setOrigin] = useState<"0" | "1" | "2">("2");
  const [readMode, setReadMode] = useState<"local" | "leader">("local");
  const [lag, setLag] = useState(800);
  const [detect, setDetect] = useState(5000);
  const [promote, setPromote] = useState(3000);
  const [sync, setSync] = useState(false);

  const o = Number(origin);
  const worst = Math.max(...REGIONS.map((_, r) => writeLatency(topology, r, 0, 5)));
  const impact = failoverImpact({ replicationLagMs: lag, detectionMs: detect, promotionMs: promote, synchronous: sync });

  return (
    <WidgetFrame title="Try it: serving users in three regions">
      <Choice label="Write path" value={topology} options={TOPOLOGIES} onChange={setTopology} />
      <Choice
        label="A user in"
        value={origin}
        options={REGIONS.map((name, i) => ({ value: String(i) as "0" | "1" | "2", label: name }))}
        onChange={setOrigin}
      />
      <Choice
        label="Reads go to"
        value={readMode}
        options={[
          { value: "local", label: "The nearest replica (may be stale)" },
          { value: "leader", label: "The leader (always fresh)" },
        ]}
        onChange={setReadMode}
      />
      <div className="space-y-2">
        {REGIONS.map((name, r) => (
          <Meter key={name} label={`Write acknowledged for a user in ${name}`} fraction={writeLatency(topology, r, 0, 5) / worst} text={`${writeLatency(topology, r, 0, 5)} ms`} tone={r === o ? "good" : "neutral"} />
        ))}
      </div>
      <Stats>
        <Stat label={`Write, user in ${REGIONS[o]}`} value={`${writeLatency(topology, o, 0, 5)} ms`} />
        <Stat label="Read" value={`${readLatency(readMode, o, 0, 5)} ms`} />
      </Stats>
      <p className="text-sm text-zinc-600 dark:text-zinc-400">{TOPOLOGY_NOTES[topology]}</p>

      <p className="text-sm font-semibold">When the leader&apos;s region fails</p>
      <Slider label="Replication lag to the standby region" value={lag} min={0} max={5000} step={100} format={(v) => `${v} ms`} onChange={setLag} />
      <Slider label="Time to notice the failure" value={detect} min={1000} max={30000} step={1000} format={seconds} onChange={setDetect} />
      <Slider label="Time to promote the standby" value={promote} min={1000} max={30000} step={1000} format={seconds} onChange={setPromote} />
      <Toggle label="Replication is synchronous" checked={sync} onChange={setSync} />
      <Stats>
        <Stat label="Data lost (RPO)" value={impact.rpoMs === 0 ? "none" : `${impact.rpoMs} ms of writes`} tone={impact.rpoMs === 0 ? "good" : "bad"} />
        <Stat label="Time to recover (RTO)" value={seconds(impact.rtoMs)} />
      </Stats>
    </WidgetFrame>
  );
}
