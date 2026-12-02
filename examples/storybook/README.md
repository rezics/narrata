# Demo catalogue

From the repository root, run `task storybook:dev` and open [Storybook](http://127.0.0.1:6006). Pass `-- 1000` to generate 1,000 Harbor Lights chapters.

The Gamebook group contains the Mountain Letter local pack, both Lantern Path online hosts, and the Harbor Lights chapter and interactive reading references. The Visual Novel group contains the River Road player and editor. Each story opens the working example app. Its controls, saves, assets, and routes behave the same way as they do outside the catalogue.

The launcher starts Storybook and both Vite example servers on loopback. The story sources live in [stories/gamebook](stories/gamebook/) and [stories/visual-novel](stories/visual-novel/). Gamebook source and content stay with [the Gamebook example](../gamebook-web/README.md). Visual Novel source stays with [the VN example](../visual-novel-web/).

Use `task check:storybook` to verify the built catalogue and exercise all live previews in Chromium. Use `task storybook:build` to write the static catalogue to `.temp/storybook`. Static stories embed live examples. To build a catalogue for hosted examples, set `STORYBOOK_GAMEBOOK_ORIGIN` and `STORYBOOK_VN_ORIGIN` to their browser-accessible origins and allow embedding on the catalogue's origin. Serve the catalogue and Gamebook from the same site so the Hosted Book can use its session cookie inside the preview.
