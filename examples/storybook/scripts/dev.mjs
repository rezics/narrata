import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";

const require = createRequire(import.meta.url);
const storybookPackage = require.resolve("storybook/package.json");
const { bin } = require(storybookPackage);
const storybookBin = resolve(dirname(storybookPackage), typeof bin === "string" ? bin : bin.storybook);
const examples = fileURLToPath(new URL("../../", import.meta.url));
const servers = [];
let manager;
let interrupted;

async function startExample(directory, port) {
  const root = resolve(examples, directory);
  const server = await createServer({
    root, configFile: resolve(root, "vite.config.ts"), server: { host: "127.0.0.1", port, strictPort: true },
  });
  servers.push(server);
  await server.listen();
}

function interrupt(signal) {
  interrupted = signal;
  manager?.kill(signal);
}

process.once("SIGINT", () => interrupt("SIGINT"));
process.once("SIGTERM", () => interrupt("SIGTERM"));
process.env.NARRATA_STORYBOOK_PREVIEW = "1";

try {
  for (const [directory, port] of [["gamebook-web", 6013], ["visual-novel-web", 6015]]) {
    if (interrupted) break;
    await startExample(directory, port);
  }
  if (interrupted) {
    process.exitCode = interrupted === "SIGINT" ? 130 : 143;
  } else {
    manager = spawn(process.execPath, [storybookBin, "dev", "--host", "127.0.0.1", "--port", "6006", "--exact-port", "--ci"], {
      stdio: "inherit",
    });
    process.exitCode = await new Promise((done, fail) => {
      manager.once("error", fail);
      manager.once("exit", (code, signal) => done(code ?? (signal === "SIGINT" ? 130 : 1)));
    });
  }
} finally {
  await Promise.all(servers.map(server => server.close()));
}
