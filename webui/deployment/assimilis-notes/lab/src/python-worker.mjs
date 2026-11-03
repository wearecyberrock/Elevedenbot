// Runs ```python blocks with Pyodide, off the page's thread so a long loop can't freeze the editor.
// numpy, matplotlib and sympy come from the vault (offline after the first load); any other package
// Pyodide knows comes from its CDN when online. Each page keeps its own variables between runs.
const PYODIDE_VERSION = "314.0.7";
let pyodide = null;
let booting = null;
const scopes = new Map();

const say = (msg) => postMessage(msg);

async function boot(files) {
  const { loadPyodide } = await import(files + "pyodide.mjs");
  const lock = await (await fetch(files + "pyodide-lock.json")).json();
  const local = new Set(await (await fetch(files + "local-packages.json")).json());
  for (const [name, pkg] of Object.entries(lock.packages)) {
    if (!local.has(name)) pkg.file_name = `https://cdn.jsdelivr.net/pyodide/v${PYODIDE_VERSION}/full/${pkg.file_name}`;
  }
  const py = await loadPyodide({ indexURL: files, lockFileContents: lock, packageBaseUrl: files });
  py.runPython(`
import base64, io, sys, warnings
def _assimilis_figures():
    if "matplotlib.pyplot" not in sys.modules:
        return []
    import matplotlib.pyplot as plt
    out = []
    for n in plt.get_fignums():
        buf = io.BytesIO()
        with warnings.catch_warnings():
            warnings.simplefilter("ignore")
            plt.figure(n).savefig(buf, format="png", dpi=110, bbox_inches="tight")
        out.append(base64.b64encode(buf.getvalue()).decode())
    plt.close("all")
    return out
`);
  return py;
}

onmessage = async ({ data }) => {
  if (data.type === "boot") {
    booting = boot(data.files).then((py) => (pyodide = py));
    booting.catch(() => {});
    return;
  }
  if (data.type !== "run") return;
  const { id, code, scope } = data;
  try {
    if (!pyodide) {
      say({ id, type: "status", text: "Starting Python (the first time on this device downloads about 30 MB)…" });
      await booting;
    }
    const py = pyodide;
    py.setStdout({ batched: (text) => say({ id, type: "stdout", text }) });
    py.setStderr({ batched: (text) => say({ id, type: "stderr", text }) });
    await py.loadPackagesFromImports(code, {
      messageCallback: (text) => say({ id, type: "status", text: text.replace(/^Loading /, "Loading ") }),
      errorCallback: (text) => say({ id, type: "stderr", text }),
    });
    if (/\bmatplotlib\b/.test(code)) py.runPython('import matplotlib\nmatplotlib.use("agg")');
    if (!scopes.has(scope)) scopes.set(scope, py.globals.get("dict")());
    say({ id, type: "status", text: "Running…" });
    const result = await py.runPythonAsync(code, { globals: scopes.get(scope) });
    if (result !== undefined && result !== null) {
      say({ id, type: "result", text: String(result?.toString?.() ?? result) });
      result?.destroy?.();
    }
    const figures = py.globals.get("_assimilis_figures")();
    for (const data of figures.toJs()) say({ id, type: "image", data });
    figures.destroy();
  } catch (e) {
    // Python's own traceback, without Pyodide's internal frames.
    const text = String(e?.message || e).split("\n").filter((l) => !l.includes("/lib/python3") || !l.includes("_pyodide")).join("\n");
    say({ id, type: "error", text });
  }
  say({ id, type: "done" });
};
