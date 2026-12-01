import { useEffect, useRef, useState } from "react";
import type { GraphController, GraphScreen } from "@rezics/narrata/graph";
import { graphPath, loadGraph, loadGraphObject, resolveBookContent, type Catalogue, type Language } from "./client.ts";

export function ChoiceGraph({ published, lang, name }: { readonly published: Catalogue; readonly lang: Language; readonly name: string }) {
  const root = useRef<HTMLDivElement>(null);
  const [error, setError] = useState("");
  const [navigation, setNavigation] = useState<{ controller: GraphController; screen: GraphScreen }>();
  useEffect(() => {
    let alive = true;
    let dispose: (() => void) | undefined;
    setError("");
    setNavigation(undefined);
    void (async () => {
      const path = graphPath(published.workId, published.publicationId, "author");
      const { mountAuthorGraph } = await import("@rezics/narrata/graph");
      const files = await loadGraph(path);
      if (!alive || !root.current) return;
      if (files.artifact_id !== published.artifactId) throw new Error("The graph belongs to a different publication.");
      const mounted = mountAuthorGraph(root.current, {
        indexId: files.index_object_id,
        labels: files.labels.map(label => ({ cluster: label.cluster, objectId: label.object_id })),
        fetchObject: id => loadGraphObject(path, id),
        overviewTitleLimit: 32,
        resolver: { resolve: async request => (await resolveBookContent(published.artifactId, lang, request.items)).map(result =>
          result.status === "document" ? { status: "unavailable" } : result) },
      });
      const { controller } = mounted;
      function update() {
        const snapshot = controller.getSnapshot();
        if (alive && snapshot.phase === "ready" && snapshot.screen) {
          setNavigation({ controller, screen: snapshot.screen });
          setError(snapshot.error?.message ?? "");
        }
      }
      const unsubscribe = controller.subscribe(update);
      dispose = () => { unsubscribe(); mounted.dispose(); };
      await mounted.ready;
      if (controller.getSnapshot().phase === "error") throw new Error("The choice graph could not be loaded.");
    })().catch(error => { if (alive) setError(error instanceof Error ? error.message : "The choice graph could not be loaded."); });
    return () => { alive = false; dispose?.(); };
  }, [published, lang]);
  return <section aria-label={name}>
    <div ref={root} className="hosted-book-graph" data-graph-ready={navigation ? "yes" : "no"} />
    {navigation && <GraphNavigation {...navigation} />}
    {error && <p role="alert">{error}</p>}
  </section>;
}

function GraphNavigation({ controller, screen }: { readonly controller: GraphController; readonly screen: GraphScreen }) {
  return <>
    {screen.level !== "work" && <button onClick={() => { void controller.back(); }}>Back one graph level</button>}
    {screen.level !== "node" && <details>
      <summary>{screen.level === "work" ? "Browse graph clusters" : "Browse cluster partitions"}</summary>
      <ul>{screen.nodes.map(node => {
        if (!node.enter) return null;
        const { cluster, partition } = node.enter;
        const title = node.label === `〔${node.id}〕` ? partition === undefined ? `Cluster ${cluster + 1}` : `Partition ${partition + 1}` : node.label;
        return <li key={node.id}><button onClick={() => {
          void (partition === undefined ? controller.enterCluster(cluster) : controller.enterPartition(cluster, partition));
        }}>{title}</button></li>;
      })}</ul>
    </details>}
  </>;
}
