export const gamebookOrigin = import.meta.env.STORYBOOK_GAMEBOOK_ORIGIN || "http://127.0.0.1:6013";
export const visualNovelOrigin = import.meta.env.STORYBOOK_VN_ORIGIN || "http://127.0.0.1:6015";

export function DemoFrame({ title, origin, path }: { readonly title: string; readonly origin: string; readonly path: string }) {
  return <iframe title={title} src={new URL(path, origin).href}
    style={{ display: "block", width: "100%", height: "100dvh", border: 0 }} />;
}
