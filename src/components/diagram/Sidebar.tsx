"use client";

import { CATALOG, catalogEntry } from "./catalog";
import { Choice } from "@/components/learn/widgets/controls";
import { routeOf, useDesignStore } from "./store";
import type { NodeKind } from "@/sim";

export const DRAG_MIME = "application/x-system-design-kind";

function Palette() {
  const addNode = useDesignStore((s) => s.addNode);
  const count = useDesignStore((s) => s.nodes.length);

  // Click-to-add is the keyboard and touch alternative to dragging.
  const add = (kind: NodeKind) => addNode(kind, { x: 60 + (count % 6) * 36, y: 40 + (count % 6) * 36 });

  return (
    <section aria-labelledby="palette-heading">
      <h2 id="palette-heading" className="mb-2 text-xs font-semibold uppercase tracking-wide text-zinc-600 dark:text-zinc-400">
        Components
      </h2>
      <p className="mb-2 text-xs text-zinc-600 dark:text-zinc-400">Drag onto the canvas, or press to add.</p>
      <ul className="grid grid-cols-2 gap-1.5 sm:grid-cols-3 lg:grid-cols-1">
        {CATALOG.map((entry) => (
          <li key={entry.kind}>
            <button
              type="button"
              draggable
              onDragStart={(e) => {
                e.dataTransfer.setData(DRAG_MIME, entry.kind);
                e.dataTransfer.effectAllowed = "move";
              }}
              onClick={() => add(entry.kind)}
              className="w-full cursor-grab rounded-md border border-zinc-300 bg-white px-2 py-1.5 text-left text-sm hover:border-sky-500 focus-visible:outline-2 focus-visible:outline-sky-500 dark:border-zinc-700 dark:bg-zinc-900"
            >
              {entry.label}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Properties() {
  const selected = useDesignStore((s) => s.nodes.find((n) => n.selected));
  const failed = useDesignStore((s) => (selected ? s.failed.includes(selected.id) : false));
  const updateConfig = useDesignStore((s) => s.updateConfig);
  const beginEdit = useDesignStore((s) => s.beginEdit);
  const removeNode = useDesignStore((s) => s.removeNode);
  const toggleFailed = useDesignStore((s) => s.toggleFailed);
  const selectedEdge = useDesignStore((s) => s.edges.find((e) => e.selected));
  const setEdgeRoute = useDesignStore((s) => s.setEdgeRoute);

  if (!selected && selectedEdge) {
    return (
      <section aria-labelledby="edge-heading" className="space-y-3">
        <h2 id="edge-heading" className="text-xs font-semibold uppercase tracking-wide text-zinc-600 dark:text-zinc-400">
          Connection
        </h2>
        <p className="text-xs text-zinc-600 dark:text-zinc-400">
          {selectedEdge.source} to {selectedEdge.target}
        </p>
        <Choice
          label="Carries"
          value={routeOf(selectedEdge)}
          options={[
            { value: "all", label: "All requests" },
            { value: "read", label: "Reads only" },
            { value: "write", label: "Writes only" },
          ]}
          onChange={(route) => setEdgeRoute(selectedEdge.id, route)}
        />
        <p className="text-xs text-zinc-600 dark:text-zinc-400">
          Send reads to a cache and writes to a queue by giving each connection its own route. Press Backspace to delete the
          connection.
        </p>
      </section>
    );
  }

  if (!selected) {
    return <p className="text-xs text-zinc-600 dark:text-zinc-400">Select a component or connection to edit it, or press Backspace to delete it.</p>;
  }
  const { kind, config } = selected.data;
  const entry = catalogEntry(kind);
  const input = "w-20 rounded border border-zinc-300 bg-white px-1.5 py-1 text-sm dark:border-zinc-700 dark:bg-zinc-900";

  return (
    <section aria-labelledby="props-heading" className="space-y-3">
      <h2 id="props-heading" className="text-xs font-semibold uppercase tracking-wide text-zinc-600 dark:text-zinc-400">
        {entry.label} <span className="font-normal normal-case">({selected.id})</span>
      </h2>
      <p className="text-xs text-zinc-600 dark:text-zinc-400">{entry.blurb}</p>

      {entry.fields.replicas && (
        <label className="flex items-center justify-between text-sm">
          Replicas
          <input
            type="number"
            min={1}
            max={1000}
            className={input}
            value={config.replicas ?? 1}
            onChange={(e) => updateConfig(selected.id, { replicas: e.target.valueAsNumber })}
          />
        </label>
      )}
      {entry.fields.shards && (
        <label className="flex items-center justify-between text-sm">
          Shards
          <input
            type="number"
            min={1}
            max={1000}
            className={input}
            value={config.shards ?? 1}
            onChange={(e) => updateConfig(selected.id, { shards: e.target.valueAsNumber })}
          />
        </label>
      )}
      {entry.fields.hitRatio && (
        <label className="block text-sm">
          <span className="flex justify-between">
            Hit ratio <span className="tabular-nums">{Math.round((config.hitRatio ?? 0.8) * 100)}%</span>
          </span>
          <input
            type="range"
            min={0}
            max={100}
            className="w-full"
            value={Math.round((config.hitRatio ?? 0.8) * 100)}
            onPointerDown={beginEdit}
            onChange={(e) => updateConfig(selected.id, { hitRatio: e.target.valueAsNumber / 100 }, false)}
          />
        </label>
      )}

      <div className="flex flex-wrap gap-2">
        {kind !== "client" && (
          <button
            type="button"
            aria-pressed={failed}
            onClick={() => toggleFailed(selected.id)}
            className="rounded border border-zinc-300 px-2 py-1 text-sm hover:border-amber-500 aria-pressed:border-amber-500 aria-pressed:bg-amber-100 dark:border-zinc-700 dark:aria-pressed:bg-amber-950"
          >
            {failed ? "Restore" : "Simulate failure"}
          </button>
        )}
        <button
          type="button"
          onClick={() => removeNode(selected.id)}
          className="rounded border border-zinc-300 px-2 py-1 text-sm hover:border-red-500 dark:border-zinc-700"
        >
          Delete
        </button>
      </div>
    </section>
  );
}

export function Sidebar() {
  return (
    <aside
      aria-label="Components and properties"
      className="order-2 w-full shrink-0 space-y-6 overflow-y-auto border-t border-zinc-200 p-3 lg:order-1 lg:w-60 lg:border-r lg:border-t-0 dark:border-zinc-800"
    >
      <Palette />
      <Properties />
    </aside>
  );
}
