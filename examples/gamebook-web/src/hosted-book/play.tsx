import { useEffect, useMemo, useRef, useState } from "react";
import { Reader, useReader, type ContentSlotProps } from "@rezics/narrata/react";
import { openReader, type Account, type Language } from "./client.ts";
import { ChapterBlocks } from "./chapters.tsx";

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
  if (online) return <PlayScreen lang={lang} online={online} />;
  if (error) return <div role="alert">{error} <button onClick={() => setAttempt(value => value + 1)}>Try again</button></div>;
  return <p role="status">Restoring the online save…</p>;
}

function label({ resolution }: ContentSlotProps) {
  if (resolution.status !== "ok") return "Content unavailable";
  return "text" in resolution.payload ? resolution.payload.text : resolution.payload.blocks.map(block => block.text).join(" ");
}
function PlayScreen({ lang, online }: { readonly lang: Language; readonly online: OpenReader }) {
  const { controller, native } = online;
  const cursor = useReader(controller).screen?.book.view.cursor;
  const slots = useMemo(() => ({
    body(props: ContentSlotProps) {
      const slice = native.lookup(props.item, props.context, props.resolution);
      return slice ? <ChapterBlocks blocks={slice.blocks.map(block => block.value)} /> : label(props);
    },
    option: label,
    reference: label,
  }), [native]);
  useEffect(() => { void controller.setContext({ realization: lang }); }, [controller, lang]);

  return <div className="hosted-book-panel" lang={lang} data-cursor={cursor}>
    <Reader controller={controller} slots={slots} showPath={false} showState={false} />
  </div>;
}
