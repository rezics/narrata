import { Fragment, type ReactNode } from "react";
import { chapterChoicePointId, type ChapterBlock, type ChapterNode } from "./document.ts";

/** The reference uses a small native renderer. A REZICS mount uses DocumentBody here. */
function render(node: ChapterNode): ReactNode {
  if (node.type === "text") {
    return (node.marks ?? []).reduce<ReactNode>((text, mark) => {
      if (mark.type === "bold") return <strong>{text}</strong>;
      if (mark.type === "italic") return <em>{text}</em>;
      if (mark.type === "code") return <code>{text}</code>;
      return text;
    }, node.text);
  }
  const children = node.content?.map((child, index) => <Fragment key={index}>{render(child)}</Fragment>);
  switch (node.type) {
    case "paragraph": return <p>{children}</p>;
    case "heading": return <h3>{children}</h3>;
    case "blockquote": return <blockquote>{children}</blockquote>;
    case "bulletList": return <ul>{children}</ul>;
    case "orderedList": return <ol>{children}</ol>;
    case "listItem": return <li>{children}</li>;
    case "hardBreak": return <br />;
    case "horizontalRule": return <hr />;
    case "codeBlock": return <pre>{children}</pre>;
    case "extensionBlock":
    case "extensionInline": return typeof node.attrs?.fallback === "string" ? <span>{node.attrs.fallback}</span> : null;
    default: return children;
  }
}

export function ChapterBlocks({ blocks, edit = false }: { readonly blocks: readonly ChapterBlock[]; readonly edit?: boolean }) {
  return blocks.map(block => {
    const point = chapterChoicePointId(block);
    return <div key={block.attrs.id} data-block-id={block.attrs.id} data-choice-point={point}>
      {edit && point ? <p className="hosted-book-marker">Choice marker <code>{block.attrs.id}</code></p> : render(block)}
    </div>;
  });
}
