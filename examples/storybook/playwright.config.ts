import { defineConfig } from "@playwright/test";
import { fileURLToPath } from "node:url";

const origin = "http://127.0.0.1:6006";
export default defineConfig({
  testDir: "./tests",
  outputDir: fileURLToPath(new URL("../../.temp/storybook-playwright", import.meta.url)),
  timeout: 120_000,
  workers: 1,
  use: { baseURL: origin, browserName: "chromium", viewport: { width: 1440, height: 1000 }, trace: "retain-on-failure" },
  webServer: {
    command: "npm run dev", url: origin + "/index.json", timeout: 90_000,
    env: { NARRATA_HOSTED_BOOK_CHAPTERS: "1000" },
    gracefulShutdown: { signal: "SIGTERM", timeout: 5_000 },
  },
});
