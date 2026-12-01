import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import type { HostedBookTocEntry } from "../scripts/hosted-book-source.ts";
import {
  language, loadCatalogue, loadChapter, openAccount, type Account, type Catalogue, type ChapterId, type Language,
} from "./hosted-book/client.ts";
import { ChapterBlocks } from "./hosted-book/chapters.tsx";
import { ChoiceGraph } from "./hosted-book/choice-graph.tsx";
import type { ChapterRevision } from "./hosted-book/document.ts";
import { Editor } from "./hosted-book/editor.tsx";
import { Play } from "./hosted-book/play.tsx";
import "./hosted-book.css";

type Surface = "read" | "play" | "graph" | "edit";
function message(error: unknown) {
  return error instanceof Error ? error.message : "The request could not be completed.";
}
function initialSurface(): Surface {
  const selected = new URLSearchParams(location.search).get("view");
  return selected === "play" || selected === "graph" || selected === "edit" ? selected : "read";
}
function chapterTitle(items: readonly HostedBookTocEntry[], chapter: ChapterId, lang: Language): string | undefined {
  for (const item of items) {
    const title = item.kind === "section" ? chapterTitle(item.children, chapter, lang) : item.id === chapter ? item.title[lang] : undefined;
    if (title) return title;
  }
  return undefined;
}
function Toc({ items, lang, selected, select }: {
  readonly items: readonly HostedBookTocEntry[];
  readonly lang: Language;
  readonly selected: ChapterId | null;
  readonly select: (chapter: ChapterId) => void;
}) {
  return <ul>{items.map(item => <li key={item.id}>
    {item.kind === "section" ? item.children.length >= 10
      ? <details><summary>{item.title[lang]}</summary><Toc items={item.children} lang={lang} selected={selected} select={select} /></details>
      : <><p>{item.title[lang]}</p><Toc items={item.children} lang={lang} selected={selected} select={select} /></>
      : <button type="button" aria-current={selected === item.id ? "page" : undefined} onClick={() => select(item.id)}>{item.title[lang]}</button>}
  </li>)}</ul>;
}

function ReadChapter({ chapter, lang, title, artifact }: {
  readonly chapter: ChapterId;
  readonly lang: Language;
  readonly title: string;
  readonly artifact: string;
}) {
  const [result, setResult] = useState<ChapterRevision>();
  const [error, setError] = useState("");
  useEffect(() => {
    let live = true;
    void loadChapter(chapter, lang, artifact).then(value => { if (live) setResult(value); }, error => { if (live) setError(message(error)); });
    return () => { live = false; };
  }, [chapter, lang, artifact]);
  return <article className="hosted-book-panel" lang={lang}>
    <h2>{title}</h2>
    {result ? <ChapterBlocks blocks={result.document.doc.content} />
      : error ? <p role="alert">{error}</p> : <p role="status">Loading chapter…</p>}
  </article>;
}

function HostedBook() {
  const [surface, setSurface] = useState(initialSurface);
  const [published, setPublished] = useState<Catalogue>();
  const [active, setActive] = useState<Account>();
  const [lang, setLang] = useState<Language>(() => {
    const value = language.safeParse(sessionStorage.getItem("narrata-hosted-book-language"));
    return value.success ? value.data : "en";
  });
  const [chapter, setChapter] = useState<ChapterId>("quay");
  const [error, setError] = useState("");
  useEffect(() => {
    let alive = true;
    void Promise.all([loadCatalogue(), openAccount()]).then(
      ([catalogue, account]) => { if (alive) { setPublished(catalogue); setActive(account); } },
      error => { if (alive) setError(message(error)); },
    );
    return () => { alive = false; };
  }, []);
  function navigate(value: Surface) {
    const url = new URL(location.href);
    if (value === "read") url.searchParams.delete("view");
    else url.searchParams.set("view", value);
    history.replaceState(null, "", url);
    setSurface(value);
  }
  async function refreshCatalogue() { setPublished(await loadCatalogue()); }
  return <main className="hosted-book">
    <header className="hosted-book-header">
      <h1 lang={lang}>{lang === "en" ? "Harbor Lights" : "港灯"}</h1>
      <label>Text language
        <select value={lang} onChange={event => {
          const next = language.parse(event.currentTarget.value);
          sessionStorage.setItem("narrata-hosted-book-language", next);
          setLang(next);
        }}>
          <option value="en">English</option>
          <option value="zh-Hans">简体中文</option>
        </select>
      </label>
    </header>
    {error && <p role="alert">{error}</p>}
    {published && active && <div className="hosted-book-layout">
      <aside className="hosted-book-sidebar">
        <button onClick={() => navigate("graph")} aria-pressed={surface === "graph"}>Choice graph</button>
        <nav aria-label="Book contents">
          <h2>Contents</h2>
          <Toc items={published.toc} lang={lang} selected={surface === "read" ? chapter : null}
            select={value => { setChapter(value); navigate("read"); }} />
        </nav>
        <button onClick={() => navigate("play")} aria-pressed={surface === "play"}>Continue interactive reading</button>
        {active.author && <button onClick={() => navigate("edit")} aria-pressed={surface === "edit"}>Edit chapter</button>}
      </aside>
      {surface === "play" ? <Play active={active} lang={lang} />
        : surface === "graph" ? <section className="hosted-book-panel" lang={lang}>
            <h2>Choice graph</h2>
            <ChoiceGraph published={published} lang={lang} name="Published choice graph" />
          </section>
        : surface === "edit" && active.author ? <Editor lang={lang} published={published} onPublished={refreshCatalogue} />
          : <ReadChapter key={chapter + "/" + lang + "/" + published.artifactId} chapter={chapter} lang={lang} artifact={published.artifactId}
              title={chapterTitle(published.toc, chapter, lang) ?? "Chapter"} />}
    </div>}
  </main>;
}

export function mountHostedBook(root: HTMLElement) {
  createRoot(root).render(<HostedBook />);
}
