"use client";

import { useState } from "react";
import { imbalance, partitionLoads, saltHotKey, type KeyWeight, type Strategy } from "@/lib/widgets/partitioning";
import { Choice, Meter, Slider, Toggle, WidgetFrame } from "./controls";

const NAMES = [
  "adam", "alice", "amir", "anna", "ava", "ben", "bella", "carlos", "chen", "chloe",
  "dan", "diana", "emma", "eli", "fatima", "grace", "hana", "isaac", "james", "jack",
  "jin", "julia", "kai", "liam", "lucy", "maria", "mike", "mia", "nina", "noah",
  "olivia", "omar", "priya", "raj", "sam", "sara", "sofia", "tom", "yuki", "zoe",
];

const HOT_KEY = "celebrity";
const HOT_WEIGHT = 60;
const SALT_WAYS = 8;

export function PartitionDemo() {
  const [strategy, setStrategy] = useState<Strategy>("hash");
  const [partitions, setPartitions] = useState(4);
  const [hot, setHot] = useState(false);
  const [salted, setSalted] = useState(false);

  const base: KeyWeight[] = NAMES.map((key) => ({ key, weight: 1 }));
  const keys = hot ? [...base, { key: HOT_KEY, weight: HOT_WEIGHT }] : base;
  const loads = partitionLoads(salted && hot ? saltHotKey(keys, HOT_KEY, SALT_WAYS) : keys, partitions, strategy);
  const peak = Math.max(...loads);
  const skew = imbalance(loads);

  return (
    <WidgetFrame title="Try it: spread 40 users across partitions">
      <Choice
        label="Partitioning strategy"
        value={strategy}
        options={[
          { value: "hash", label: "Hash of the key" },
          { value: "range", label: "Key range (by first letter)" },
        ]}
        onChange={setStrategy}
      />
      <Slider label="Partitions" value={partitions} min={2} max={8} onChange={setPartitions} />
      <div className="flex flex-wrap gap-x-6 gap-y-2">
        <Toggle label="Add one very popular user (a hot key)" checked={hot} onChange={(v) => { setHot(v); if (!v) setSalted(false); }} />
        <Toggle label={`Split the hot key ${SALT_WAYS} ways`} checked={salted} disabled={!hot} onChange={setSalted} />
      </div>
      <div className="space-y-2" aria-live="polite">
        {loads.map((load, i) => (
          <Meter
            key={i}
            label={`Partition ${i + 1}`}
            fraction={peak === 0 ? 0 : load / peak}
            text={`${Math.round(load)} requests`}
            tone={load === peak && skew > 1.5 ? "bad" : "neutral"}
          />
        ))}
      </div>
      <p className="text-sm text-zinc-600 dark:text-zinc-400">
        The busiest partition handles <strong>{skew.toFixed(1)}x</strong> the average load.
        {skew > 1.5 && hot && !salted && " One partition is now the bottleneck, and adding more partitions will not fix a single hot key."}
        {skew > 1.5 && hot && salted && strategy === "range" && " Salting does not help here: the sub-keys share a prefix, so range partitioning keeps them together. Use it with hash partitioning."}
        {skew > 1.5 && !hot && " Names cluster around some first letters, so some ranges hold more keys than others."}
      </p>
    </WidgetFrame>
  );
}
