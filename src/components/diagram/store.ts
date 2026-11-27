import {
  MarkerType,
  type Connection,
  type Edge,
  type Node,
  type OnEdgesChange,
  type OnNodesChange,
} from "@xyflow/react";
import { create } from "zustand";
import { simulate, validate } from "@/sim";
import type { Design, Issue, NodeConfig, NodeKind, Route, SimResult, Workload } from "@/sim";
import type { StudyConfig } from "@/content/studies";
import { evaluateRubric, type CheckResult } from "@/sim/rubric";
import { topoSort } from "@/sim/graph";
import { parseDesign, serializeDesign, type SavedDesign } from "@/sim/serialize";
import { checkpoint, emptyTimeline, redo as redoStep, undo as undoStep, type Timeline } from "@/sim/timeline";

export type ComponentData = { kind: NodeKind; config: NodeConfig } & Record<string, unknown>;
export type CompNode = Node<ComponentData, "component">;

interface Snapshot {
  readonly nodes: CompNode[];
  readonly edges: Edge[];
}

interface Core {
  nodes: CompNode[];
  edges: Edge[];
  workload: Workload;
  /** Failure scenario: ids of components currently "down". Not part of the design history. */
  failed: string[];
  running: boolean;
  /** The case study being worked on, or null in the free playground. */
  study: StudyConfig | null;
  /** Bumped when a whole design is loaded, so the canvas can fit it to the screen. */
  layoutVersion: number;
}

interface Derived {
  result: SimResult;
  issues: Issue[];
  /** Rubric results for the current study. Empty in the free playground. */
  rubric: CheckResult[];
}

interface Actions {
  timeline: Timeline<Snapshot>;
  onNodesChange: OnNodesChange<CompNode>;
  onEdgesChange: OnEdgesChange;
  onConnect: (connection: Connection) => void;
  canConnect: (connection: Pick<Connection, "source" | "target">) => boolean;
  addNode: (kind: NodeKind, position: { x: number; y: number }) => void;
  removeNode: (id: string) => void;
  /** Call once before a burst of changes (a drag, a slider) so it undoes as one step. */
  beginEdit: () => void;
  updateConfig: (id: string, patch: Partial<NodeConfig>, record?: boolean) => void;
  setEdgeRoute: (id: string, route: Route) => void;
  /** Start a case study. Does nothing if that study is already open, so navigating back keeps your work. */
  enterStudy: (study: StudyConfig) => void;
  /** Replace the canvas with the study's starter or sample solution. One undo step brings the old design back. */
  loadStudy: (study: StudyConfig, which: "starter" | "solution") => void;
  /** Leave case-study mode and return to the free playground. */
  clearStudy: () => void;
  toggleFailed: (id: string) => void;
  setWorkload: (patch: Partial<Workload>) => void;
  setRunning: (running: boolean) => void;
  undo: () => void;
  redo: () => void;
  reset: () => void;
  exportDesign: () => string;
  /** Returns an error message, or null on success. */
  importDesign: (text: string) => string | null;
}

export type DesignState = Core & Derived & Actions;

const MAX_COUNT = 1000;
const MAX_RPS = 10_000_000;
const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

const arrow = { type: MarkerType.ArrowClosed } as const;
const ROUTE_LABELS: Record<Route, string | undefined> = { all: undefined, read: "reads only", write: "writes only" };

export const routeOf = (edge: Edge): Route => {
  const route = edge.data?.route;
  return route === "read" || route === "write" ? route : "all";
};

const makeEdge = (source: string, target: string, route: Route = "all"): Edge => ({
  id: `${source}->${target}`,
  source,
  target,
  markerEnd: arrow,
  data: { route },
  label: ROUTE_LABELS[route],
});
const makeNode = (id: string, kind: NodeKind, position: { x: number; y: number }, config: NodeConfig = {}): CompNode => ({
  id,
  type: "component",
  position,
  data: { kind, config },
});

export function toDesign(nodes: readonly CompNode[], edges: readonly Edge[]): Design {
  return {
    nodes: nodes.map((n) => ({ id: n.id, kind: n.data.kind, config: n.data.config })),
    edges: edges.map((e) => ({ source: e.source, target: e.target, route: routeOf(e) })),
  };
}

function derive(core: Pick<Core, "nodes" | "edges" | "workload" | "failed" | "study">): Derived {
  const design = toDesign(core.nodes, core.edges);
  return {
    result: simulate(design, core.workload, { failedNodeIds: core.failed }),
    issues: validate(design, core.workload),
    rubric: core.study ? evaluateRubric(design, core.study.checks) : [],
  };
}

/** The canvas state a saved design describes. Shared by file import and case-study loading. */
function fromSaved(saved: SavedDesign): Pick<Core, "nodes" | "edges" | "workload" | "failed"> {
  return {
    nodes: saved.nodes.map((n) => makeNode(n.id, n.kind, n.position, n.config ?? {})),
    edges: saved.edges.map((e) => makeEdge(e.source, e.target, e.route)),
    workload: saved.workload,
    failed: [],
  };
}

const starter = (): Pick<Core, "nodes" | "edges" | "workload" | "failed"> => ({
  nodes: [
    makeNode("client-1", "client", { x: 0, y: 120 }),
    makeNode("appServer-1", "appServer", { x: 300, y: 120 }),
    makeNode("sqlDb-1", "sqlDb", { x: 600, y: 120 }),
  ],
  edges: [makeEdge("client-1", "appServer-1"), makeEdge("appServer-1", "sqlDb-1")],
  workload: { rps: 500, readRatio: 0.9 },
  failed: [],
});

function nextId(nodes: readonly CompNode[], kind: NodeKind): string {
  const used = nodes
    .filter((n) => n.data.kind === kind)
    .map((n) => Number(n.id.slice(kind.length + 1)))
    .filter(Number.isFinite);
  return `${kind}-${Math.max(0, ...used) + 1}`;
}

export const useDesignStore = create<DesignState>()((set, get) => {
  const snapshot = (): Snapshot => ({ nodes: get().nodes, edges: get().edges });
  const recorded = (): Timeline<Snapshot> => checkpoint(get().timeline, snapshot());
  /** Applies a change and recomputes the simulation from the resulting design. */
  const apply = (partial: Partial<Core & Pick<Actions, "timeline">>) =>
    set((s) => ({ ...partial, ...derive({ ...s, ...partial }) }));

  const nextLayout = () => get().layoutVersion + 1;

  const initial = starter();
  return {
    ...initial,
    running: false,
    study: null,
    layoutVersion: 0,
    timeline: emptyTimeline<Snapshot>(),
    ...derive({ ...initial, study: null }),

    onNodesChange: (changes) => {
      const removed = new Set(changes.getByType("remove").map((c) => c.id));
      apply({
        nodes: changes.applyTo(get().nodes),
        failed: removed.size > 0 ? get().failed.filter((id) => !removed.has(id)) : get().failed,
        ...(removed.size > 0 ? { timeline: recorded() } : {}),
      });
    },

    onEdgesChange: (changes) => {
      const nodeIds = new Set(get().nodes.map((n) => n.id));
      const edgeById = new Map(get().edges.map((e) => [e.id, e]));
      // Edges removed because their node was deleted are already part of that undo step.
      const explicit = changes.getByType("remove").some((c) => {
        const e = edgeById.get(c.id);
        return e !== undefined && nodeIds.has(e.source) && nodeIds.has(e.target);
      });
      apply({
        edges: changes.applyTo(get().edges),
        ...(explicit ? { timeline: recorded() } : {}),
      });
    },

    canConnect: ({ source, target }) => {
      const { nodes, edges } = get();
      if (!source || !target || source === target) return false;
      if (edges.some((e) => e.source === source && e.target === target)) return false;
      if (nodes.find((n) => n.id === target)?.data.kind === "client") return false;
      return topoSort(toDesign(nodes, [...edges, makeEdge(source, target)])) !== null;
    },

    onConnect: (connection) => {
      if (!get().canConnect(connection)) return;
      apply({
        edges: [...get().edges, makeEdge(connection.source, connection.target)],
        timeline: recorded(),
      });
    },

    addNode: (kind, position) => {
      const { nodes } = get();
      apply({ nodes: [...nodes, makeNode(nextId(nodes, kind), kind, position)], timeline: recorded() });
    },

    removeNode: (id) => {
      const { nodes, edges, failed } = get();
      apply({
        nodes: nodes.filter((n) => n.id !== id),
        edges: edges.filter((e) => e.source !== id && e.target !== id),
        failed: failed.filter((f) => f !== id),
        timeline: recorded(),
      });
    },

    beginEdit: () => apply({ timeline: recorded() }),

    updateConfig: (id, patch, record = true) => {
      const clean: NodeConfig = {
        ...(patch.replicas !== undefined && { replicas: clamp(Math.round(patch.replicas) || 1, 1, MAX_COUNT) }),
        ...(patch.shards !== undefined && { shards: clamp(Math.round(patch.shards) || 1, 1, MAX_COUNT) }),
        ...(patch.hitRatio !== undefined && { hitRatio: clamp(patch.hitRatio, 0, 1) }),
      };
      apply({
        nodes: get().nodes.map((n) =>
          n.id === id ? { ...n, data: { ...n.data, config: { ...n.data.config, ...clean } } } : n,
        ),
        ...(record ? { timeline: recorded() } : {}),
      });
    },

    setEdgeRoute: (id, route) => {
      apply({
        edges: get().edges.map((e) => (e.id === id ? { ...e, data: { ...e.data, route }, label: ROUTE_LABELS[route] } : e)),
        timeline: recorded(),
      });
    },

    enterStudy: (study) => {
      if (get().study?.id === study.id) return;
      apply({ ...fromSaved(study.starter), study, timeline: emptyTimeline<Snapshot>(), layoutVersion: nextLayout() });
    },

    loadStudy: (study, which) => {
      apply({
        ...fromSaved(which === "solution" ? study.solution : study.starter),
        study,
        timeline: recorded(),
        layoutVersion: nextLayout(),
      });
    },

    clearStudy: () => {
      if (get().study === null) return;
      apply({ ...starter(), study: null, timeline: emptyTimeline<Snapshot>(), layoutVersion: nextLayout() });
    },

    toggleFailed: (id) => {
      const { failed } = get();
      apply({ failed: failed.includes(id) ? failed.filter((f) => f !== id) : [...failed, id] });
    },

    setWorkload: (patch) => {
      const { workload } = get();
      apply({
        workload: {
          rps: clamp(patch.rps ?? workload.rps, 0, MAX_RPS),
          readRatio: clamp(patch.readRatio ?? workload.readRatio, 0, 1),
        },
      });
    },

    setRunning: (running) => set({ running }),

    undo: () => {
      const step = undoStep(get().timeline, snapshot());
      if (step) apply({ ...step.live, timeline: step.timeline });
    },

    redo: () => {
      const step = redoStep(get().timeline, snapshot());
      if (step) apply({ ...step.live, timeline: step.timeline });
    },

    reset: () => {
      const { study } = get();
      apply({ ...(study ? fromSaved(study.starter) : starter()), timeline: recorded(), layoutVersion: nextLayout() });
    },

    exportDesign: () => {
      const { nodes, edges, workload } = get();
      return serializeDesign({
        version: 1,
        workload,
        nodes: nodes.map((n) => ({
          id: n.id,
          kind: n.data.kind,
          config: n.data.config,
          position: { x: n.position.x, y: n.position.y },
        })),
        edges: edges.map((e) => ({ source: e.source, target: e.target, route: routeOf(e) })),
      });
    },

    importDesign: (text) => {
      const parsed = parseDesign(text);
      if (!parsed.ok) return parsed.error;
      if (topoSort(parsed.value) === null) return "The design has a loop. Requests must flow one way.";
      apply({ ...fromSaved(parsed.value), timeline: recorded(), layoutVersion: nextLayout() });
      return null;
    },
  };
});
