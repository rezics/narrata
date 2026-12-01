import { useMemo, useRef, useState, useSyncExternalStore } from "react";
import type { ContentResolver, GraphAnalysis, NodeAddress } from "@rezics/narrata";
import { AuthorGraph } from "@rezics/narrata/graph/react";
import type { GraphController, GraphSnapshot, MountGraphOptions } from "@rezics/narrata/graph";
import publication from "../../../products/gamebook-demo/story.graph.json";

// URLs live in this lazy module. Objects stay separate files in production as well as dev.
const objects = import.meta.glob<string>("../../../products/gamebook-demo/story.graph/*.cbor", { query: "?url&no-inline", import: "default", eager: true });
const initial: GraphSnapshot = { phase: "idle", screen: null, limited: false, error: null };
const subscribeNone = () => () => undefined;
const noSnapshot = () => initial;
const levelNames = { work: "Work", cluster: "Author group", node: "Node" };

export default function GraphMap({ artifactId, graphs, resolver, onSelect, onRead }: {
  artifactId: string; graphs: GraphAnalysis[]; resolver: ContentResolver; onSelect: (node: NodeAddress) => void; onRead: () => void;
}) {
  const [controller, setController] = useState<GraphController | null>(null);
  const [mountError, setMountError] = useState<Error | null>(null);
  const callbacks = useRef({ graphs, onSelect });
  callbacks.current = { graphs, onSelect };
  const snapshot = useSyncExternalStore(controller?.subscribe ?? subscribeNone, controller?.getSnapshot ?? noSnapshot, noSnapshot);
  const options = useMemo<MountGraphOptions>(() => ({
    indexId: publication.index_object_id,
    labels: publication.labels.map(label => ({ cluster: label.cluster.slice(8), objectId: label.object_id })),
    resolver, context: { languages: [...navigator.languages] },
    fetchObject: async id => {
      const url = objects[`../../../products/gamebook-demo/story.graph/${id}.cbor`];
      if (!url) throw new Error("This publication is missing a graph object");
      const response = await fetch(url);
      if (!response.ok) throw new Error(`Unable to load the graph object (HTTP ${response.status})`);
      return new Uint8Array(await response.arrayBuffer());
    },
    onSelect: node => {
      for (const graph of callbacks.current.graphs) {
        const picked = graph.nodes.find(candidate => candidate.id === `node:${node.id}` || candidate.id === node.id);
        if (picked) { callbacks.current.onSelect({ ...graph.reference, node: picked.id }); return; }
      }
    },
  }), [resolver]);
  const screen = snapshot.screen;
  const compatible = artifactId === publication.artifact_id;
  const activate = (node: NonNullable<typeof screen>["nodes"][number]) => {
    if (node.enter) void (node.enter.partition === undefined ? controller?.enterCluster(node.enter.cluster) : controller?.enterPartition(node.enter.cluster, node.enter.partition));
    else options.onSelect?.(node);
  };
  return <section className="graph-view" aria-label="Story graph">
    <div className="graph-toolbar"><div><h1>Story graph</h1><p>The author view shows all routes.</p></div><button className="text-button" onClick={onRead}>Return to reading</button></div>
    {compatible ? <>
      <nav className="graph-levels" aria-label="Graph detail"><button disabled={!screen || screen.level === "work" || snapshot.phase === "loading"} onClick={() => void controller?.showWork()}>Work overview</button>
        <button disabled={!screen || screen.level === "work" || snapshot.phase === "loading"} onClick={() => void controller?.back()}>Previous level</button>
        <span data-testid="graph-level">{screen ? levelNames[screen.level] : "Loading…"}</span></nav>
      <AuthorGraph options={options} onController={setController} onError={setMountError} className="author-graph" style={{ height: 480, position: "relative" }} label="Story connections" />
      <p role="status" data-testid="graph-status">{snapshot.phase === "loading" ? "Loading graph…" : screen ? `${screen.nodes.length} nodes · ${screen.edges.length} connections` : "Opening graph…"}</p>
      {screen?.level === "node" ? <p className="graph-label-hint">A badge counts overlapping nodes. Use the list to inspect one.</p> : null}
      {snapshot.limited ? <p role="status">This view exceeds the drawing limit. Choose a smaller group.</p> : null}
      {snapshot.error || mountError ? <p role="alert">Unable to display the graph. {(snapshot.error ?? mountError)?.message}</p> : null}
      {screen ? <details className="graph-list" open><summary>Graph nodes ({screen.nodes.length})</summary><ul>
        {screen.nodes.slice(0, 200).map(node => <li key={node.id}><button disabled={snapshot.phase === "loading"} onClick={() => activate(node)}>{node.enter ? `Open ${node.label}` : `Inspect ${node.label}`}</button></li>)}
      </ul>{screen.nodes.length > 200 ? <p>The list shows the first 200 nodes. Select other nodes directly in the graph.</p> : null}</details> : null}
    </> : <p role="status">This publication has no author graph.</p>}
  </section>;
}
