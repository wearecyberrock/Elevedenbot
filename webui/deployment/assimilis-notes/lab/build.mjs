// Builds the lab: `npm ci && npm run build` from this folder. Output goes to $LAB_OUT, or to
// ../space/_assimilis/lib for tests (git ignores it). install.sh builds into a scratch folder.
// Pyodide itself is not built here; install.sh downloads it and checks every file against pyodide.sha256.
import { build } from "esbuild";
import { cpSync, mkdirSync, rmSync, writeFileSync } from "node:fs";

const out = (process.env.LAB_OUT || new URL("../space/_assimilis/lib/", import.meta.url).pathname).replace(/\/?$/, "/");
rmSync(out + "chunks", { recursive: true, force: true });
mkdirSync(out, { recursive: true });
const common = { bundle: true, format: "esm", platform: "browser", target: "es2022", minify: true, legalComments: "eof", logLevel: "info" };
await build({
  ...common,
  entryPoints: { "assimilis-lab": "src/lab.mjs" },
  outdir: out,
  splitting: true,
  chunkNames: "chunks/[name]-[hash]",
  outExtension: { ".js": ".mjs" },
  external: ["../katex/katex.mjs"],
  // Node built-ins some old CommonJS code mentions but never calls in a browser.
  define: { "process.env.NODE_ENV": '"production"' },
});
await build({ ...common, entryPoints: { "python-worker": "src/python-worker.mjs" }, outdir: out, outExtension: { ".js": ".mjs" } });

mkdirSync(out + "LICENSES", { recursive: true });
for (const [pkg, file] of [
  ["@cortex-js/compute-engine", "LICENSE"], ["algebrite", "LICENSE"], ["function-plot", "LICENSE"],
  ["highlight.js", "LICENSE"], ["mathlive", "LICENSE.txt"], ["mathsteps", "LICENSE"], ["mathjs", "LICENSE"],
  ["mermaid", "LICENSE"], ["d3", "LICENSE"],
]) {
  try { cpSync(`node_modules/${pkg}/${file}`, `${out}LICENSES/${pkg.replace("/", "__")}.txt`); }
  catch { console.warn("no licence file for", pkg); }
}
writeFileSync(out + "LICENSES/README.md", "Licences of the libraries bundled into assimilis-lab.mjs and its chunks. Pyodide (MPL-2.0) is downloaded by install.sh with its own licence.\n");
