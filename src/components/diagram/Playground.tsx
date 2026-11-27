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
  const { screenToFlowPosition, fitView } = useReactFlow();
  const layoutVersion = useDesignStore((s) => s.layoutVersion);

  // When a whole design is loaded, bring all of it into view. Wide designs would otherwise run off-screen.
  useEffect(() => {
    if (layoutVersion === 0) return;
    const frame = window.requestAnimationFrame(() => fitView({ maxZoom: 1, minZoom: 0.55, padding: 0.15, duration: 200 }));
    return () => window.cancelAnimationFrame(frame);
  }, [layoutVersion, fitView]);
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
    <div id="main" tabIndex={-1} className="relative order-1 h-[70vh] min-w-0 outline-none lg:order-2 lg:h-auto lg:flex-1" aria-label="Design canvas">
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
        // On a phone, fitting the whole design makes the text unreadable, so stop at a legible zoom and let people pan.
        fitViewOptions={{ maxZoom: 1, minZoom: 0.7, padding: 0.15 }}
      >
        <Background />
        <Controls />
        <MiniMap pannable zoomable className="hidden! sm:block!" />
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
      <div className="flex min-h-dvh flex-col lg:h-dvh">
        <Toolbar />
        <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
          <Sidebar />
          <Canvas />
          <MetricsPanel />
        </div>
      </div>
    </ReactFlowProvider>
  );
}
