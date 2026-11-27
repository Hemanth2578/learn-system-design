"use client";

import "@xyflow/react/dist/style.css";
import { Background, Controls, MiniMap, ReactFlow, ReactFlowProvider, useReactFlow, type NodeTypes } from "@xyflow/react";
import { useEffect, useMemo, type DragEvent } from "react";
import type { StudyConfig } from "@/content/studies";
import { ComponentNode } from "./ComponentNode";
import { MetricsPanel } from "./MetricsPanel";
import { DRAG_MIME, Sidebar } from "./Sidebar";
import { Toolbar } from "./Toolbar";
import { isNodeKind } from "./catalog";
import { useDesignStore, type CompNode } from "./store";

const nodeTypes: NodeTypes = { component: ComponentNode };

function Canvas() {
  const { screenToFlowPosition } = useReactFlow();
  const nodes = useDesignStore((s) => s.nodes);
  const edges = useDesignStore((s) => s.edges);
  const running = useDesignStore((s) => s.running);
  const result = useDesignStore((s) => s.result);
  const onNodesChange = useDesignStore((s) => s.onNodesChange);
  const onEdgesChange = useDesignStore((s) => s.onEdgesChange);
  const onConnect = useDesignStore((s) => s.onConnect);
  const canConnect = useDesignStore((s) => s.canConnect);
  const beginEdit = useDesignStore((s) => s.beginEdit);
  const addNode = useDesignStore((s) => s.addNode);

  // Edges animate only while traffic actually flows through them.
  const shownEdges = useMemo(
    () =>
      edges.map((e) => ({
        ...e,
        animated: running && result.ok && (result.nodes[e.target]?.inboundRps ?? 0) > 0,
      })),
    [edges, running, result],
  );

  const onDragOver = (e: DragEvent) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
  };

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    const kind = e.dataTransfer.getData(DRAG_MIME);
    if (isNodeKind(kind)) addNode(kind, screenToFlowPosition({ x: e.clientX, y: e.clientY }));
  };

  return (
    <div className="relative min-w-0 flex-1" aria-label="Design canvas">
      <ReactFlow<CompNode>
        nodes={nodes}
        edges={shownEdges}
        nodeTypes={nodeTypes}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onConnect={onConnect}
        isValidConnection={canConnect}
        onNodeDragStart={beginEdit}
        onDragOver={onDragOver}
        onDrop={onDrop}
        deleteKeyCode={["Backspace", "Delete"]}
        fitView
        fitViewOptions={{ maxZoom: 1, padding: 0.3 }}
      >
        <Background />
        <Controls />
        <MiniMap pannable zoomable />
      </ReactFlow>
    </div>
  );
}

/** The free playground, or a guided case study when `study` is given. */
export function Playground({ study }: { study?: StudyConfig }) {
  const enterStudy = useDesignStore((s) => s.enterStudy);
  const clearStudy = useDesignStore((s) => s.clearStudy);
  useEffect(() => {
    if (study) enterStudy(study);
    else clearStudy();
  }, [study, enterStudy, clearStudy]);

  return (
    <ReactFlowProvider>
      <div className="flex h-dvh flex-col">
        <Toolbar />
        <div className="flex min-h-0 flex-1">
          <Sidebar />
          <Canvas />
          <MetricsPanel />
        </div>
      </div>
    </ReactFlowProvider>
  );
}
