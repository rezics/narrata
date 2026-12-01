import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { Reader, useReader, type ContentSlotProps } from "@rezics/narrata/react";
import type { ReaderMapV1 } from "@rezics/narrata/reader-map";
import type { ReaderMapLabels } from "@rezics/narrata/reader-map/react";
import { captureMap, graphPath, loadMapLabels, openReader, type Account, type Language } from "./client.ts";
import { ChapterBlocks } from "./chapters.tsx";

const RevealedReaderMap = lazy(async () => ({ default: (await import("@rezics/narrata/reader-map/react")).RevealedReaderMap }));
type OpenReader = Awaited<ReturnType<typeof openReader>>;

export function Play({ active, lang }: { readonly active: Account; readonly lang: Language }) {
  const [online, setOnline] = useState<OpenReader>();
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const initialLang = useRef(lang);
  useEffect(() => {
    let alive = true;
    let opened: OpenReader | undefined;
    setOnline(undefined);
    setError("");
    void openReader(active, initialLang.current).then(
      value => {
        if (!alive) { void value.close(); return; }
        opened = value;
        setOnline(value);
      },
      error => { if (alive) setError(error instanceof Error ? error.message : "The save is unavailable."); },
    );
    return () => { alive = false; if (opened) void opened.close(); };
  }, [active, attempt]);
  if (online) return <PlayScreen active={active} lang={lang} online={online} />;
  if (error) return <div role="alert">{error} <button onClick={() => setAttempt(value => value + 1)}>Try again</button></div>;
  return <p role="status">Restoring the online save…</p>;
}

function label({ resolution }: ContentSlotProps) {
  if (resolution.status !== "ok") return "Content unavailable";
  return "text" in resolution.payload ? resolution.payload.text : resolution.payload.blocks.map(block => block.text).join(" ");
}
function PlayScreen({ active, lang, online }: { readonly active: Account; readonly lang: Language; readonly online: OpenReader }) {
  const { controller, native } = online;
  const snapshot = useReader(controller);
  const view = snapshot.screen?.book.view;
  const cursor = view?.cursor;
  const ready = snapshot.phase === "ready" && snapshot.save.status === "saved";
  const [map, setMap] = useState<{ cursor: string; data: ReaderMapV1 }>();
  const [mapError, setMapError] = useState("");
  const [loadingMap, setLoadingMap] = useState(false);
  const slots = useMemo(() => ({
    body(props: ContentSlotProps) {
      const slice = native.lookup(props.item, props.context, props.resolution);
      return slice ? <ChapterBlocks blocks={slice.blocks.map(block => block.value)} /> : label(props);
    },
    option: label,
    reference: label,
  }), [native]);
  useEffect(() => { void controller.setContext({ realization: lang }); }, [controller, lang]);

  async function showMap() {
    if (!view || !ready || loadingMap) return;
    setMapError("");
    setLoadingMap(true);
    try {
      const edition = await captureMap(view.artifact_id, view.cursor);
      if (edition.artifactId !== view.artifact_id) throw new Error("The map belongs to a different publication.");
      const { readReaderMapResponse } = await import("@rezics/narrata/reader-map");
      const pathname = graphPath(edition.workId, edition.publicationId, "reader", active.execution, view.cursor);
      const data = await readReaderMapResponse(await fetch(pathname), { artifactId: view.artifact_id, cursor: view.cursor });
      setMap({ cursor: view.cursor, data });
    } catch (error) {
      setMapError(error instanceof Error ? error.message : "The route is unavailable.");
    } finally { setLoadingMap(false); }
  }

  return <div className="hosted-book-panel" lang={lang} data-cursor={cursor}>
    <Reader controller={controller} slots={slots} showPath={false} showState={false} />
    <button disabled={!ready || loadingMap} onClick={() => { void showMap(); }}>Show my route</button>
    {mapError && <p role="alert">{mapError}</p>}
    {map && map.cursor === cursor && <LocalizedRoute map={map.data} lang={lang} />}
  </div>;
}

function LocalizedRoute({ map, lang }: { readonly map: ReaderMapV1; readonly lang: Language }) {
  const [translated, setTranslated] = useState<{ map: ReaderMapV1; lang: Language; labels?: ReaderMapLabels }>();
  useEffect(() => {
    let live = true;
    void loadMapLabels(map, lang).then(
      labels => { if (live) setTranslated({ map, lang, labels }); },
      () => { if (live) setTranslated({ map, lang }); },
    );
    return () => { live = false; };
  }, [map, lang]);
  const current = translated?.map === map && translated.lang === lang ? translated : undefined;
  return <Suspense fallback={<p role="status">Loading route…</p>}>
    <RevealedReaderMap map={map} labels={current?.labels} />
    {current && !current.labels && <p role="status">Route labels unavailable.</p>}
  </Suspense>;
}
