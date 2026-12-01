import { useEffect, useState } from "react";
import {
  insertSelector, loadDraft, publish,
  type Catalogue, type Draft, type Language,
} from "./client.ts";
import { ChapterBlocks } from "./chapters.tsx";
import { ChoiceGraph } from "./choice-graph.tsx";

function message(error: unknown) {
  return error instanceof Error ? error.message : "The request could not be completed.";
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
    {showGraph && <ChoiceGraph published={published} lang={lang} name="Author choice graph" />}
  </section>;
}
