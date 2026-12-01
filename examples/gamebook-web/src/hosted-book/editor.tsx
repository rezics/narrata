import { useEffect, useRef, useState } from "react";
import type { GraphController, GraphScreen } from "@rezics/narrata/graph";
import {
  graphPath, insertSelector, loadDraft, loadGraph, loadGraphObject, publish, resolveBookContent,
  type Catalogue, type Draft, type Language,
} from "./client.ts";
import { ChapterBlocks } from "./chapters.tsx";

function message(error: unknown) {
  return error instanceof Error ? error.message : "The request could not be completed.";
}

function AuthorGraph({ published, lang }: { readonly published: Catalogue; readonly lang: Language }) {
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
      if (controller.getSnapshot().phase === "error") throw new Error("The author graph could not be loaded.");
    })().catch(error => { if (alive) setError(message(error)); });
    return () => { alive = false; dispose?.(); };
  }, [published, lang]);
  return <section aria-label="Author choice graph">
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

export function Editor({ lang, published, onPublished }: {
  readonly lang: Language;
  readonly published: Catalogue;
  readonly onPublished: () => Promise<void>;
}) {
  const [draft, setDraft] = useState<Draft>();
  const [busy, setBusy] = useState(false);
  const [showGraph, setShowGraph] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  useEffect(() => {
    let alive = true;
    void loadDraft().then(value => { if (alive) setDraft(value); }, error => { if (alive) setError(message(error)); });
    return () => { alive = false; };
  }, []);
  const chapter = draft?.documents[lang].quay;
  const hasMarker = chapter?.doc.content.some(block => block.attrs.id === "quay-finish") === true;
  async function update(kind: "insert" | "publish") {
    if (!draft || busy) return;
    setBusy(true);
    setError("");
    setStatus("");
    try {
      if (kind === "insert") {
        setDraft(await insertSelector(draft.revision));
        setStatus("Choice marker saved in both translations.");
      } else {
        await publish(draft.revision);
        await onPublished();
        setStatus("Interactive edition published.");
      }
    } catch (error) { setError(message(error)); }
    finally { setBusy(false); }
  }
  return <section className="hosted-book-panel">
    <h2>Chapter editor</h2>
    {chapter && <div lang={lang}><ChapterBlocks blocks={chapter.doc.content} edit /></div>}
    <div className="hosted-book-actions">
      <button disabled={!draft || busy || hasMarker} onClick={() => { void update("insert"); }}>Insert chapter-end choice</button>
      <button disabled={!draft || busy || draft.revision <= published.revision} onClick={() => { void update("publish"); }}>Publish interactive edition</button>
      <button onClick={() => setShowGraph(value => !value)}>{showGraph ? "Hide author graph" : "Show author graph"}</button>
    </div>
    {status && <p role="status">{status}</p>}
    {error && <p role="alert">{error}</p>}
    {showGraph && <AuthorGraph published={published} lang={lang} />}
  </section>;
}
