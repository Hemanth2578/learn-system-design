"use client";

import { useEffect, useState } from "react";
import { commitDelayMs, visibleVersion, writeAckMs, type ReplicationMode, type Write } from "@/lib/widgets/replication";
import { Choice, Slider, WidgetFrame } from "./controls";

const MODES = [
  { value: "async", label: "Asynchronous" },
  { value: "semi-sync", label: "Semi-synchronous" },
  { value: "sync", label: "Synchronous" },
] as const;

const LEADER_MS = 2;

function Node({ name, version, stale, note }: { name: string; version: number; stale: boolean; note: string }) {
  return (
    <div
      className={`rounded-lg border-2 p-3 text-sm ${
        stale ? "border-amber-500 bg-amber-50 dark:bg-amber-950" : "border-emerald-500 bg-emerald-50 dark:bg-emerald-950"
      }`}
    >
      <div className="font-semibold">{name}</div>
      <div className="text-2xl font-bold tabular-nums">v{version}</div>
      <div className="text-xs">{stale ? "Stale: behind the leader" : "Up to date"}</div>
      <div className="mt-1 text-xs text-zinc-600 dark:text-zinc-400">{note}</div>
    </div>
  );
}

export function ReplicationDemo() {
  const [mode, setMode] = useState<ReplicationMode>("async");
  const [lagMs, setLagMs] = useState(800);
  const [writes, setWrites] = useState<readonly Write[]>([]);
  const [now, setNow] = useState(0);

  useEffect(() => {
    const start = performance.now();
    const id = window.setInterval(() => setNow(performance.now() - start), 50);
    return () => window.clearInterval(id);
  }, []);

  const lags = [lagMs, lagMs * 2];
  const delay = commitDelayMs(mode, lags);
  const leader = visibleVersion(writes, delay, now);
  const followers = lags.map((lag) => visibleVersion(writes, lag, now));

  return (
    <WidgetFrame title="Try it: replication lag">
      <Choice label="Replication mode" value={mode} options={MODES} onChange={setMode} />
      <Slider label="Network lag to the nearest follower" value={lagMs} min={100} max={2000} step={100} format={(v) => `${v} ms`} onChange={setLagMs} />
      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => setWrites((w) => [...w, { t: now, version: w.length + 1 }])}
          className="rounded border border-sky-600 bg-sky-600 px-3 py-1 text-sm text-white focus-visible:outline-2 focus-visible:outline-sky-500"
        >
          Write a new value
        </button>
        <button
          type="button"
          onClick={() => setWrites([])}
          className="rounded border border-zinc-300 px-3 py-1 text-sm focus-visible:outline-2 focus-visible:outline-sky-500 dark:border-zinc-700"
        >
          Reset
        </button>
      </div>
      <div className="grid grid-cols-3 gap-3">
        <Node name="Leader" version={leader} stale={false} note={`Acknowledges writes in ${writeAckMs(mode, LEADER_MS, lags)} ms`} />
        <Node name="Follower A" version={followers[0]} stale={followers[0] < leader} note={`Applies writes after ${lags[0]} ms`} />
        <Node name="Follower B" version={followers[1]} stale={followers[1] < leader} note={`Applies writes after ${lags[1]} ms`} />
      </div>
      <p className="text-sm text-zinc-600 dark:text-zinc-400">
        {mode === "async" && "The leader answers at once, so writes are fast, but a read from a follower can return an old value."}
        {mode === "semi-sync" && "The leader waits for the fastest follower, so one copy is always current. The other can still lag."}
        {mode === "sync" && "The leader waits for every follower, so no copy is behind, but each write is as slow as the slowest follower."}
      </p>
    </WidgetFrame>
  );
}
