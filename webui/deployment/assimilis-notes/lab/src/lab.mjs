// Assimilis Notes lab: the widgets behind ```math, ```graph, ```python, ```js and ```mermaid blocks,
// and the equation editor. Each export returns a DOM element that SilverBullet shows in place of the block.
// Nothing here writes to the vault, and nothing runs until you press Run.
import katex from "../katex/katex.mjs";
// The self-contained UMD build: the ESM build pulls in CommonJS helpers that break when bundled.
import functionPlot from "function-plot/dist/function-plot.js";
import hljs from "highlight.js/lib/core";
import python from "highlight.js/lib/languages/python";
import javascript from "highlight.js/lib/languages/javascript";
import mathjs from "mathjs";
import { analyse, mathLines, toPlain } from "./maths.mjs";

hljs.registerLanguage("python", python);
hljs.registerLanguage("javascript", javascript);

const loadComputeEngine = () => import("@cortex-js/compute-engine");
const COLOURS = ["#19d3f2", "#ff4a62", "#ffb020", "#7ee787", "#c792ea", "#f78c6c"];

function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === null || v === false) continue;
    if (k === "class") node.className = v;
    else if (k === "text") node.textContent = v;
    else if (k.startsWith("on")) node.addEventListener(k.slice(2), v);
    else node.setAttribute(k, v === true ? "" : v);
  }
  for (const c of children.flat()) if (c !== null && c !== undefined && c !== false) node.append(c);
  return node;
}

function tex(source, display = false) {
  const span = el("span", { class: display ? "as-tex as-tex-block" : "as-tex" });
  span.innerHTML = katex.renderToString(source, { throwOnError: false, strict: "ignore", trust: false, displayMode: display });
  return span;
}

// Clicks on the lab's own controls must not drop the cursor into the block's source.
function keepClicks(root) {
  for (const type of ["mousedown", "click", "pointerdown", "touchstart", "keydown", "wheel"]) {
    root.addEventListener(type, (e) => {
      if (e.target.closest("button, summary, input, select, textarea, .as-graph-plot, .as-out, a")) e.stopPropagation();
    }, { passive: type === "wheel" || type === "touchstart" });
  }
  return root;
}

function whenShown(node, draw) {
  if (node.isConnected && node.clientWidth) return void draw();
  const observer = new ResizeObserver(() => {
    if (node.isConnected && node.clientWidth) {
      observer.disconnect();
      draw();
    }
  });
  observer.observe(node);
}

// ---------- graphs ----------

function sampleRange(fns, [x0, x1]) {
  const ys = [];
  for (const fn of fns) {
    let f;
    try { f = mathjs.compile(fn); } catch { continue; }
    for (let i = 0; i <= 200; i++) {
      const x = x0 + ((x1 - x0) * i) / 200;
      try {
        const y = f.eval({ x });
        if (typeof y === "number" && Number.isFinite(y)) ys.push(y);
      } catch { /* outside the domain */ }
    }
  }
  if (!ys.length) return [-10, 10];
  ys.sort((a, b) => a - b);
  // Ignore the tallest 5% at each end so an asymptote doesn't flatten the rest.
  let lo = ys[Math.floor(ys.length * 0.05)], hi = ys[Math.ceil(ys.length * 0.95) - 1];
  if (hi - lo < 1e-9) { lo -= 1; hi += 1; }
  const pad = (hi - lo) * 0.15;
  return [lo - pad, hi + pad];
}

function plot(curves, { x = [-10, 10], y, height = 300 } = {}) {
  const box = el("div", { class: "as-graph-plot" });
  const legend = el("div", { class: "as-graph-legend" },
    curves.map((c, i) => el("span", { class: "as-graph-key" }, el("i", { style: `background:${COLOURS[i % COLOURS.length]}` }), c.label ? tex(c.label) : c.fn)));
  const wrap = el("div", { class: "as-graph" }, box, curves.length > 1 || curves[0]?.label ? legend : null,
    el("div", { class: "as-hint", text: "Drag to move, scroll or pinch to zoom." }));
  whenShown(box, () => {
    try {
      functionPlot({
        target: box,
        width: box.clientWidth,
        height,
        grid: true,
        xAxis: { domain: x },
        yAxis: { domain: y || sampleRange(curves.map((c) => c.fn), x) },
        tip: { xLine: true, yLine: true },
        data: curves.map((c, i) => ({ fn: c.fn, color: COLOURS[i % COLOURS.length], graphType: "polyline", nSamples: 600 })),
      });
    } catch (e) {
      box.replaceChildren(el("div", { class: "as-error", text: "Couldn't draw this: " + (e?.message || e) }));
    }
  });
  return wrap;
}

// A ```graph block: one curve per line ("y = x^2", "f(x) = sin(x)", "x^3 - x"), plus "x: -5..5" or "y: -2..2".
export function graph(body) {
  const root = keepClicks(el("div", { class: "as-lab as-graph-block" }));
  const options = {};
  const lines = [];
  for (const line of mathLines(body)) {
    const range = line.match(/^([xy])\s*:\s*(-?[\d.]+)\s*(?:\.\.|to|,)\s*(-?[\d.]+)$/i);
    if (range) options[range[1].toLowerCase()] = [Number(range[2]), Number(range[3])];
    else lines.push(line);
  }
  (async () => {
    const curves = [];
    for (const line of lines) {
      try {
        const plain = await toPlain(line, loadComputeEngine);
        const rhs = plain.replace(/^\s*(?:y|[a-zA-Z]\s*\(\s*x\s*\))\s*=/, "");
        const node = mathjs.parse(rhs);
        curves.push({ fn: node.toString({ implicit: "show" }), label: line.includes("\\") ? line : node.toTex({ implicit: "hide" }) });
      } catch {
        root.append(el("div", { class: "as-error", text: `Couldn't read "${line}" as a curve.` }));
      }
    }
    if (curves.length) root.prepend(plot(curves, options));
  })();
  return root;
}

// ---------- the maths lens ----------

function stepsView(title, steps) {
  if (!steps.length) return null;
  const list = el("ol", { class: "as-steps" }, steps.map((s) =>
    el("li", {},
      el("div", { class: "as-step-rule", text: s.rule }),
      el("div", { class: "as-step-maths" }, s.before ? tex(s.before) : null, s.before ? el("span", { class: "as-arrow", text: "→" }) : null, tex(s.after)),
      s.substeps.length ? el("details", { class: "as-substeps" }, el("summary", { text: `How (${s.substeps.length} smaller steps)` }), stepsView(null, s.substeps)) : null)));
  return title ? el("details", { class: "as-steps-box" }, el("summary", { text: `${title} (${steps.length} steps)` }), list) : list;
}

function lensLine(line) {
  const card = el("section", { class: "as-lens-line" }, el("div", { class: "as-working", text: "Working it out…" }));
  analyse(line, { loadComputeEngine }).then((r) => {
    const head = el("div", { class: "as-lens-head" }, tex(r.tex, true));
    if (r.error) {
      card.replaceChildren(head, el("div", { class: "as-error", text: r.error }));
      return;
    }
    const grid = el("div", { class: "as-forms" }, r.forms.map((f) =>
      el("div", { class: "as-form" + (f.same ? " as-form-same" : "") },
        el("div", { class: "as-form-label", text: f.label + (f.same ? " · same" : "") }),
        el("div", { class: "as-form-value" }, tex(f.tex)))));
    const graphView = r.graph ? plot(r.graph.curves, { x: domainFor(r) }) : null;
    card.replaceChildren(...[
      head,
      r.forms.length ? grid : el("div", { class: "as-hint", text: "Nothing more to show for this one." }),
      r.graph?.note ? el("div", { class: "as-hint", text: r.graph.note }) : null,
      graphView,
      stepsView(r.kind === "equation" ? "Show steps to solve" : "Show steps to simplify", r.steps),
      stepsView("Show steps to factor", r.factorSteps),
    ].filter(Boolean));
  });
  return card;
}

// Centre the graph on the interesting part: the roots, if there are any.
function domainFor(r) {
  const roots = r.forms.filter((f) => /Roots|Solution|Crosses/.test(f.label)).flatMap((f) => f.plain.split(",")).map(Number).filter(Number.isFinite);
  if (!roots.length) return [-10, 10];
  const lo = Math.min(...roots), hi = Math.max(...roots), mid = (lo + hi) / 2, half = Math.max(5, (hi - lo) / 2 + 3);
  return [mid - half, mid + half];
}

// A ```math block: every line becomes a card with its other forms, its graph and the steps.
export function lens(body) {
  const root = keepClicks(el("div", { class: "as-lab as-lens" }));
  const lines = mathLines(body);
  if (!lines.length) root.append(el("div", { class: "as-hint", text: "Write some maths on each line, e.g. (x+1)^2 or 2x+3=7." }));
  for (const line of lines) root.append(lensLine(line));
  return root;
}

// ---------- code you can run ----------

const PY_FILES = new URL("./pyodide/", import.meta.url).href;
let pythonWorker = null;
let pythonReady = null;
let nextRun = 1;
const runs = new Map();

function python_() {
  if (pythonWorker) return pythonWorker;
  pythonWorker = new Worker(new URL("./python-worker.mjs", import.meta.url), { type: "module", name: "Assimilis Python" });
  pythonWorker.onmessage = ({ data }) => runs.get(data.id)?.(data);
  pythonWorker.onerror = (e) => {
    for (const handle of runs.values()) handle({ type: "error", text: "Python stopped: " + (e.message || "the worker failed to start") });
    for (const handle of runs.values()) handle({ type: "done" });
    runs.clear();
    pythonWorker = null;
  };
  pythonWorker.postMessage({ type: "boot", files: PY_FILES });
  return pythonWorker;
}

function stopPython() {
  if (!pythonWorker) return;
  pythonWorker.terminate();
  pythonWorker = null;
  for (const handle of runs.values()) handle({ type: "stderr", text: "Stopped." }), handle({ type: "done" });
  runs.clear();
}

function runPython(code, scope, onEvent) {
  const id = nextRun++;
  runs.set(id, (event) => {
    onEvent(event);
    if (event.type === "done") runs.delete(id);
  });
  python_().postMessage({ type: "run", id, code, scope });
  return () => stopPython();
}

// JS runs in an iframe with an opaque origin: it can draw and print, but it can't
// reach your notes, your session or Assimilis.
const JS_HARNESS = `<!doctype html><meta charset="utf-8"><style>
html,body{margin:0;background:transparent;color:#ece4e6;font:14px system-ui,sans-serif}canvas,svg,img{max-width:100%}
</style><body><script>
const send=(type,text)=>parent.postMessage({asLab:"js",type,text},"*");
const show=v=>{if(typeof v==="string")return v;try{const s=JSON.stringify(v,null,2);return s===undefined?String(v):s}catch{return String(v)}};
for(const k of ["log","info","debug"])console[k]=(...a)=>send("stdout",a.map(show).join(" "));
for(const k of ["warn","error"])console[k]=(...a)=>send("stderr",a.map(show).join(" "));
addEventListener("error",e=>send("error",e.message));
addEventListener("unhandledrejection",e=>send("error",String(e.reason&&e.reason.stack||e.reason)));
new ResizeObserver(()=>send("height",String(document.documentElement.scrollHeight))).observe(document.body);
addEventListener("message",async e=>{if(e.source!==parent||typeof e.data?.code!=="string")return;
 try{const AsyncFunction=(async()=>{}).constructor;const r=await new AsyncFunction(e.data.code)();if(r!==undefined)send("result",show(r));}
 catch(err){send("error",String(err&&err.stack||err));}
 send("done","");},{once:true});
send("ready","");
<\/script>`;

function runJs(code, host, onEvent) {
  const frame = el("iframe", { class: "as-js-frame", sandbox: "allow-scripts", title: "Code output", referrerpolicy: "no-referrer" });
  frame.srcdoc = JS_HARNESS;
  frame.style.height = "0px";
  const listen = (e) => {
    if (e.source !== frame.contentWindow || e.data?.asLab !== "js") return;
    const { type, text } = e.data;
    if (type === "ready") frame.contentWindow.postMessage({ code }, "*");
    else if (type === "height") frame.style.height = Math.min(Number(text) || 0, 900) + "px";
    else onEvent({ type, text });
    if (type === "done") clearTimeout(timer);
  };
  // A runaway loop can't be interrupted from outside; removing the frame kills it.
  const stop = () => {
    window.removeEventListener("message", listen);
    frame.remove();
    onEvent({ type: "stderr", text: "Stopped." });
    onEvent({ type: "done" });
  };
  const timer = setTimeout(() => onEvent({ type: "hint", text: "Still running. Press Stop if it's stuck." }), 10000);
  window.addEventListener("message", listen);
  host.append(frame);
  return stop;
}

const LANGS = { python: "python", py: "python", javascript: "javascript", js: "javascript" };

export function code(lang, body, page) {
  const language = LANGS[lang] || "python";
  const pre = el("pre", { class: "as-code-src" }, el("code", { class: "hljs" }));
  pre.firstChild.innerHTML = hljs.highlight(body, { language, ignoreIllegals: true }).value;
  const out = el("div", { class: "as-out", hidden: true });
  const status = el("span", { class: "as-status" });
  const run = el("button", { class: "as-btn as-btn-run", type: "button", title: "Run this code", text: "▶ Run" });
  const stop = el("button", { class: "as-btn", type: "button", hidden: true, text: "■ Stop" });
  const clear = el("button", { class: "as-btn", type: "button", hidden: true, text: "Clear" });
  const root = keepClicks(el("div", { class: "as-lab as-code" },
    // Controls sit on the left: SilverBullet's own copy/edit buttons hover over the top-right corner.
    el("div", { class: "as-code-bar" }, run, stop, clear, status, el("span", { class: "as-lang", text: language === "python" ? "Python" : "JavaScript" })),
    pre, out));
  let stopRun = null;
  const print = (cls, text) => {
    const last = out.lastElementChild;
    if (last && last.classList.contains(cls) && last.tagName === "PRE") last.textContent += "\n" + text;
    else out.append(el("pre", { class: cls, text }));
  };
  const onEvent = (e) => {
    out.hidden = false;
    if (e.type === "status") status.textContent = e.text;
    else if (e.type === "hint") status.textContent = e.text;
    else if (e.type === "stdout") print("as-out-text", e.text);
    else if (e.type === "stderr") print("as-out-err", e.text);
    else if (e.type === "error") print("as-out-err", e.text);
    else if (e.type === "result") print("as-out-result", e.text);
    else if (e.type === "image") out.append(el("img", { class: "as-out-img", src: "data:image/png;base64," + e.data, alt: "Plot" }));
    else if (e.type === "done") {
      status.textContent = "";
      run.disabled = false;
      stop.hidden = true;
      clear.hidden = false;
      stopRun = null;
    }
  };
  run.addEventListener("click", () => {
    out.replaceChildren();
    out.hidden = false;
    run.disabled = true;
    stop.hidden = false;
    clear.hidden = true;
    status.textContent = "Running…";
    stopRun = language === "python" ? runPython(body, page || "page", onEvent) : runJs(body, out, onEvent);
  });
  stop.addEventListener("click", () => stopRun?.());
  clear.addEventListener("click", () => {
    out.replaceChildren();
    out.hidden = true;
    clear.hidden = true;
  });
  return root;
}

// ---------- diagrams ----------

let mermaidReady = null;
let diagramId = 0;
export function diagram(body) {
  const root = keepClicks(el("div", { class: "as-lab as-diagram" }, el("div", { class: "as-working", text: "Drawing…" })));
  mermaidReady ||= import("mermaid").then(({ default: mermaid }) => {
    mermaid.initialize({
      startOnLoad: false,
      securityLevel: "strict",
      theme: "dark",
      themeVariables: { background: "#07040a", primaryColor: "#22101a", primaryTextColor: "#ece4e6", primaryBorderColor: "#ff4a62", lineColor: "#19d3f2", fontFamily: "system-ui, sans-serif" },
    });
    return mermaid;
  });
  mermaidReady
    .then((mermaid) => mermaid.render(`as-diagram-${++diagramId}`, body))
    .then(({ svg }) => { root.innerHTML = svg; })
    .catch((e) => root.replaceChildren(el("div", { class: "as-error", text: "This diagram has a mistake: " + String(e?.message || e).split("\n")[0] })));
  return root;
}

// ---------- the equation editor ----------

let mathliveReady = null;
// Opens a maths keyboard; resolves to the text to insert ("$...$" or a $$ block), or null if cancelled.
export function equation(initial = "") {
  mathliveReady ||= import("mathlive").then((m) => {
    m.MathfieldElement.fontsDirectory = new URL("../katex/fonts/", import.meta.url).href;
    m.MathfieldElement.soundsDirectory = null;
    return m;
  });
  return new Promise((resolve) => {
    const field = el("math-field", { class: "as-mathfield", "math-virtual-keyboard-policy": "auto" });
    const block = el("input", { type: "checkbox", id: "as-eq-block" });
    const preview = el("div", { class: "as-eq-lens" });
    const done = (value) => {
      overlay.remove();
      resolve(value);
    };
    const insert = el("button", { class: "as-btn as-btn-run", type: "button", text: "Insert" });
    const cancel = el("button", { class: "as-btn", type: "button", text: "Cancel" });
    const overlay = el("div", { class: "as-lab as-eq-overlay", role: "dialog", "aria-label": "Write an equation" },
      el("div", { class: "as-eq-card" },
        el("div", { class: "as-eq-title", text: "Write maths" }),
        el("div", { class: "as-hint", text: "Type normally (x^2, sqrt, pi, /) or use the keyboard button. Fractions and powers build themselves." }),
        field,
        el("label", { class: "as-eq-option" }, block, " On its own line (block)"),
        preview,
        el("div", { class: "as-eq-actions" }, cancel, insert)));
    overlay.addEventListener("keydown", (e) => { if (e.key === "Escape") done(null); });
    cancel.addEventListener("click", () => done(null));
    insert.addEventListener("click", () => {
      const latex = (field.value || "").trim();
      if (!latex) return done(null);
      done(block.checked ? `\n$$\n${latex}\n$$\n` : `$${latex}$`);
    });
    let timer = null;
    field.addEventListener("input", () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        const latex = (field.value || "").trim();
        preview.replaceChildren(latex ? lensLine(latex) : "");
      }, 400);
    });
    document.body.append(overlay);
    mathliveReady.then(() => {
      field.value = initial;
      field.focus();
    }).catch(() => {
      field.replaceWith(el("textarea", { class: "as-mathfield", placeholder: "LaTeX, e.g. \\frac{1}{2}x^2" }));
    });
  });
}

// ---------- relationships ----------
// A node map of how notes (or ideas) connect. Edges come either from "A -> B" lines in the block
// or from the page's own [[wiki links]], which the Lua side passes in. Pure SVG, no libraries.

function relationLayout(nodes, edges, W, H) {
  // Seeded placement on a circle, then a few spring iterations. Deterministic, so the map does
  // not jump around every time the note is re-rendered.
  const n = nodes.length, cx = W / 2, cy = H / 2, R = Math.min(W, H) * 0.34;
  const pos = new Map();
  nodes.forEach((id, i) => {
    const a = (i / n) * Math.PI * 2 - Math.PI / 2;
    pos.set(id, { x: cx + Math.cos(a) * R, y: cy + Math.sin(a) * R });
  });
  const degree = new Map(nodes.map((id) => [id, 0]));
  for (const [a, b] of edges) { degree.set(a, (degree.get(a) || 0) + 1); degree.set(b, (degree.get(b) || 0) + 1); }
  for (let step = 0; step < 220; step++) {
    const force = new Map(nodes.map((id) => [id, { x: 0, y: 0 }]));
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
      const a = pos.get(nodes[i]), b = pos.get(nodes[j]);
      let dx = a.x - b.x, dy = a.y - b.y, d2 = dx * dx + dy * dy || 0.01;
      const rep = 9000 / d2;
      const d = Math.sqrt(d2); dx /= d; dy /= d;
      force.get(nodes[i]).x += dx * rep; force.get(nodes[i]).y += dy * rep;
      force.get(nodes[j]).x -= dx * rep; force.get(nodes[j]).y -= dy * rep;
    }
    for (const [a, b] of edges) {
      const pa = pos.get(a), pb = pos.get(b); if (!pa || !pb) continue;
      const dx = pb.x - pa.x, dy = pb.y - pa.y, d = Math.hypot(dx, dy) || 0.01;
      const pull = (d - 150) * 0.012;
      force.get(a).x += (dx / d) * pull; force.get(a).y += (dy / d) * pull;
      force.get(b).x -= (dx / d) * pull; force.get(b).y -= (dy / d) * pull;
    }
    for (const id of nodes) {
      const p = pos.get(id), f = force.get(id);
      p.x = Math.max(60, Math.min(W - 60, p.x + Math.max(-12, Math.min(12, f.x))));
      p.y = Math.max(34, Math.min(H - 34, p.y + Math.max(-12, Math.min(12, f.y))));
      // Gentle pull to centre keeps stray nodes from sticking to the wall.
      p.x += (cx - p.x) * 0.004; p.y += (cy - p.y) * 0.004;
    }
  }
  return { pos, degree };
}

// `spec` is JSON: { edges: [[from,to],...], focus?: "page name", table?: true }
export function relations(spec) {
  const wrap = el("div", { class: "as-lab as-rel" });
  let data;
  try { data = typeof spec === "string" ? JSON.parse(spec || "{}") : (spec || {}); } catch { data = null; }
  const edges = Array.isArray(data?.edges) ? data.edges.filter((e) => Array.isArray(e) && e.length === 2 && e[0] && e[1]) : [];
  if (!edges.length) {
    wrap.append(el("div", { class: "as-hint", text: "No connections yet. Write \"A -> B\" lines in the block, or use links to map this note's [[links]]." }));
    return wrap;
  }
  const focus = data.focus || null;
  const nodes = [...new Set(edges.flat())];
  const W = 900, H = Math.max(360, Math.min(620, 230 + nodes.length * 26));
  const { pos, degree } = relationLayout(nodes, edges, W, H);

  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
  svg.setAttribute("role", "img");
  svg.setAttribute("aria-label", `Relationship map: ${nodes.length} notes, ${edges.length} connections`);
  for (const [a, b] of edges) {
    const pa = pos.get(a), pb = pos.get(b); if (!pa || !pb) continue;
    const line = document.createElementNS(svg.namespaceURI, "line");
    line.setAttribute("x1", pa.x); line.setAttribute("y1", pa.y);
    line.setAttribute("x2", pb.x); line.setAttribute("y2", pb.y);
    line.setAttribute("stroke", "rgba(25,211,242,.35)"); line.setAttribute("stroke-width", "1.4");
    svg.append(line);
  }
  for (const id of nodes) {
    const p = pos.get(id), isFocus = focus && id === focus;
    const r = Math.min(13, 6 + (degree.get(id) || 0) * 1.6);
    const g = document.createElementNS(svg.namespaceURI, "g");
    const dot = document.createElementNS(svg.namespaceURI, "circle");
    dot.setAttribute("cx", p.x); dot.setAttribute("cy", p.y); dot.setAttribute("r", String(isFocus ? r + 3 : r));
    dot.setAttribute("fill", isFocus ? "#ff1f3d" : "#12070b");
    dot.setAttribute("stroke", isFocus ? "#ff4a62" : "#19d3f2");
    dot.setAttribute("stroke-width", isFocus ? "2.5" : "1.6");
    const label = document.createElementNS(svg.namespaceURI, "text");
    label.setAttribute("x", p.x); label.setAttribute("y", p.y - r - 7);
    label.setAttribute("text-anchor", "middle");
    label.setAttribute("fill", isFocus ? "#ffffff" : "#ece4e6");
    label.setAttribute("font-size", "13");
    label.setAttribute("font-family", "system-ui,-apple-system,'Segoe UI',Roboto,sans-serif");
    label.textContent = id.length > 26 ? id.slice(0, 25) + "…" : id;
    g.append(dot, label);
    svg.append(g);
  }
  wrap.append(svg);

  // The same relationships as a table, because a list is easier to scan than a map for some things.
  const details = el("details", { class: "as-rel-table" });
  details.append(el("summary", { text: `As a table · ${edges.length} connections` }));
  const table = el("table");
  table.append(el("tr", {}, el("th", { text: "From" }), el("th", { text: "To" })));
  for (const [a, b] of edges) table.append(el("tr", {}, el("td", { text: a }), el("td", { text: b })));
  details.append(table);
  wrap.append(details);
  wrap.append(el("div", { class: "as-hint", text: `${nodes.length} notes · ${edges.length} connections. Bigger dots are better connected.` }));
  return wrap;
}

// ---------- drawing ----------
// A pen/touch pad that saves into the note as a ```drawing block. Strokes are plain JSON, so the
// note stays readable text, works offline, and Obsidian just shows a code block instead of breaking.

const DRAW_COLOURS = ["#ece4e6", "#ff1f3d", "#19d3f2", "#ffb020", "#7ee787"];

function parseDrawing(body) {
  try {
    const data = JSON.parse(String(body || "").trim() || "{}");
    const strokes = Array.isArray(data.s) ? data.s : [];
    return { w: Number(data.w) || 900, h: Number(data.h) || 520, s: strokes };
  } catch { return null; }
}

// Read-only render for the code widget.
export function drawing(body) {
  const data = parseDrawing(body);
  const wrap = el("div", { class: "as-lab as-draw-view" });
  if (!data) {
    wrap.append(el("div", { class: "as-error", text: "This drawing could not be read. The block should hold the JSON that /drawing writes." }));
    return wrap;
  }
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", `0 0 ${data.w} ${data.h}`);
  svg.setAttribute("role", "img");
  svg.setAttribute("aria-label", `Drawing with ${data.s.length} strokes`);
  for (const stroke of data.s) {
    if (!Array.isArray(stroke.p) || stroke.p.length < 2) continue;
    const line = document.createElementNS(svg.namespaceURI, "polyline");
    line.setAttribute("points", stroke.p.map((pt) => pt.join(",")).join(" "));
    line.setAttribute("fill", "none");
    line.setAttribute("stroke", stroke.c || "#ece4e6");
    line.setAttribute("stroke-width", String(stroke.w || 3));
    line.setAttribute("stroke-linecap", "round");
    line.setAttribute("stroke-linejoin", "round");
    svg.append(line);
  }
  wrap.append(svg);
  wrap.append(el("div", { class: "as-hint", text: "To change it, run /drawing again and replace this block." }));
  return wrap;
}

// The pad itself. Resolves to a ```drawing block, or null.
export function draw(initial = "") {
  return new Promise((resolve) => {
    const W = 900, H = 520;
    const start = parseDrawing(initial);
    const strokes = start ? start.s.slice() : [];
    let colour = DRAW_COLOURS[1], width = 3, erasing = false, drawingNow = null;

    const canvas = el("canvas", { class: "as-draw-canvas", width: String(W), height: String(H),
      "aria-label": "Drawing pad. Draw with a pen, finger or mouse." });
    const ctx = canvas.getContext("2d");

    const repaint = () => {
      ctx.clearRect(0, 0, W, H);
      ctx.lineCap = "round"; ctx.lineJoin = "round";
      for (const st of strokes) {
        if (!st.p || st.p.length < 2) continue;
        ctx.beginPath(); ctx.strokeStyle = st.c; ctx.lineWidth = st.w;
        ctx.moveTo(st.p[0][0], st.p[0][1]);
        for (let i = 1; i < st.p.length; i++) ctx.lineTo(st.p[i][0], st.p[i][1]);
        ctx.stroke();
      }
    };
    const at = (e) => {
      const r = canvas.getBoundingClientRect();
      return [Math.round((e.clientX - r.left) * (W / r.width)), Math.round((e.clientY - r.top) * (H / r.height))];
    };
    // Pointer events carry pen pressure, so a drawing tablet gets real line weight.
    canvas.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      canvas.setPointerCapture(e.pointerId);
      const press = e.pointerType === "pen" && e.pressure > 0 ? e.pressure : 0.5;
      drawingNow = { c: erasing ? "#0c0609" : colour, w: Math.max(1, width * (erasing ? 3 : press * 2)), p: [at(e)] };
      strokes.push(drawingNow);
    });
    canvas.addEventListener("pointermove", (e) => {
      if (!drawingNow) return;
      e.preventDefault();
      const pt = at(e), last = drawingNow.p[drawingNow.p.length - 1];
      if (last && Math.abs(last[0] - pt[0]) < 2 && Math.abs(last[1] - pt[1]) < 2) return;
      drawingNow.p.push(pt); repaint();
    });
    const stop = () => { drawingNow = null; };
    canvas.addEventListener("pointerup", stop);
    canvas.addEventListener("pointercancel", stop);
    canvas.addEventListener("pointerleave", stop);

    const swatches = DRAW_COLOURS.map((c) => {
      const b = el("button", { class: "as-draw-swatch", type: "button", "aria-label": "Colour " + c, title: c });
      b.style.background = c;
      b.addEventListener("click", () => {
        colour = c; erasing = false;
        for (const s of swatches) s.removeAttribute("data-on");
        b.setAttribute("data-on", ""); eraser.removeAttribute("data-on");
      });
      return b;
    });
    swatches[1].setAttribute("data-on", "");
    const sizes = [2, 4, 8].map((n) => {
      const b = el("button", { class: "as-btn as-draw-size", type: "button", text: n === 2 ? "Fine" : n === 4 ? "Medium" : "Thick" });
      b.addEventListener("click", () => { width = n; for (const s of sizeBtns) s.removeAttribute("data-on"); b.setAttribute("data-on", ""); });
      return b;
    });
    const sizeBtns = sizes; sizes[1].setAttribute("data-on", "");
    const eraser = el("button", { class: "as-btn", type: "button", text: "Eraser" });
    eraser.addEventListener("click", () => {
      erasing = !erasing;
      if (erasing) { eraser.setAttribute("data-on", ""); for (const s of swatches) s.removeAttribute("data-on"); }
      else eraser.removeAttribute("data-on");
    });
    const undo = el("button", { class: "as-btn", type: "button", text: "Undo" });
    undo.addEventListener("click", () => { strokes.pop(); repaint(); });
    const clear = el("button", { class: "as-btn", type: "button", text: "Clear" });
    clear.addEventListener("click", () => { strokes.length = 0; repaint(); });

    const done = (value) => { overlay.remove(); resolve(value); };
    const insert = el("button", { class: "as-btn as-btn-run", type: "button", text: "Insert drawing" });
    insert.addEventListener("click", () => {
      const kept = strokes.filter((s) => s.p && s.p.length > 1);
      if (!kept.length) return done(null);
      done("```drawing\n" + JSON.stringify({ w: W, h: H, s: kept }) + "\n```\n");
    });
    const cancel = el("button", { class: "as-btn", type: "button", text: "Cancel" });
    cancel.addEventListener("click", () => done(null));

    const overlay = el("div", { class: "as-lab as-draw-overlay", role: "dialog", "aria-modal": "true", "aria-label": "Drawing pad" },
      el("div", { class: "as-draw-card" },
        el("div", { class: "as-eq-title", text: "Draw" }),
        el("div", { class: "as-hint", text: "Pen, finger or mouse. A drawing tablet's pressure changes the line weight. It saves into the note as text, so it still works offline and on your phone." }),
        el("div", { class: "as-draw-tools" }, ...swatches, ...sizes, eraser, undo, clear),
        canvas,
        el("div", { class: "as-eq-actions" }, cancel, insert)));
    overlay.addEventListener("keydown", (e) => { if (e.key === "Escape") done(null); });
    document.body.append(overlay);
    repaint();
  });
}

// ---------- quick tools ----------
// A circle of the tools you reach for while writing. Resolves to the text to insert, or null.
// "|^|" is SilverBullet's cursor placeholder, honoured by editor.insertAtCursor(text, false, true).

const TOOL_ICONS = {
  sigma: "M6 5h12L10 12l8 7H6",
  fx: "M4 19c3 0 3-14 6-14M3 11h7M14 10l6 8m0-8-6 8",
  graph: "M4 19V5m0 14h16M7 16l3-5 3 3 4-7",
  code: "m9 8-5 4 5 4m6-8 5 4-5 4",
  flow: "M5 4h5v4H5zM14 12h5v4h-5zM5 16h5v4H5zM10 6h6v6M7.5 8v8",
  table: "M3 6h18v12H3zM3 10h18M9 10v8M15 10v8",
  clip: "M15 7 9.5 12.5a2.5 2.5 0 0 0 3.5 3.5L19 10a5 5 0 0 0-7-7L5.5 9.5a7.5 7.5 0 0 0 10.5 10.5",
  quiz: "M9 9a3 3 0 1 1 4 2.8c-.8.4-1 .9-1 1.7V14M12 17.5v.01M4 4h16v16H4z",
  pen: "M12 19l7-7a2.8 2.8 0 0 0-4-4l-7 7-1 5z M5 20h.01",
};
function toolIcon(name) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 24 24"); svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor"); svg.setAttribute("stroke-width", "1.7");
  svg.setAttribute("stroke-linecap", "round"); svg.setAttribute("stroke-linejoin", "round");
  svg.setAttribute("aria-hidden", "true");
  const path = document.createElementNS(svg.namespaceURI, "path");
  path.setAttribute("d", TOOL_ICONS[name] || TOOL_ICONS.table);
  svg.append(path);
  return svg;
}

const TOOLS = [
  { id: "math",     icon: "sigma", label: "Maths lens", hint: "Every form, roots, graph and the steps", text: "```math\n|^|\n```\n" },
  { id: "equation", icon: "fx",    label: "Equation",   hint: "A maths keyboard that writes the LaTeX", ask: "equation" },
  { id: "graph",    icon: "graph", label: "Graph",      hint: "A curve you can drag and zoom",          text: "```graph\ny = |^|\n```\n" },
  { id: "python",   icon: "code",  label: "Code",       hint: "Python you can run, offline",            text: "```python\n|^|\n```\n" },
  { id: "diagram",  icon: "flow",  label: "Diagram",    hint: "A mermaid flow or sequence",             text: "```mermaid\nflowchart LR\n  |^|\n```\n" },
  { id: "table",    icon: "table", label: "Table",      hint: "A markdown table",                       text: "\n| |  |\n| --- | --- |\n| |^| |  |\n" },
  { id: "attach",   icon: "clip",  label: "Attach",     hint: "Link a file or image in the vault",       text: "![](|^|)" },
  { id: "draw",     icon: "pen",   label: "Draw",       hint: "A pen pad that saves into the note",     ask: "draw" },
  { id: "quiz",     icon: "quiz",  label: "Quiz me",    hint: "Assimilis builds questions from this note", text: "\nquiz(|^|)\n" },
];

export function tools() {
  return new Promise((resolve) => {
    let settled = false;
    const done = (value) => {
      if (settled) return;
      settled = true;
      document.removeEventListener("keydown", onKey, true);
      overlay.remove();
      resolve(value ?? null);
    };
    const ring = el("div", { class: "as-ring" });
    const name = el("div", { class: "as-ring-name", text: "Quick tools" });
    const hint = el("div", { class: "as-ring-hint", text: "Pick a tool, or press Escape" });
    const buttons = TOOLS.map((tool, i) => {
      const b = el("button", {
        class: "as-ring-item", type: "button", "data-tool": tool.id,
        "aria-label": tool.label + ". " + tool.hint,
        title: tool.label,
      }, toolIcon(tool.icon), el("span", { class: "as-ring-label", text: tool.label }));
      // Spokes of the circle; CSS turns this into a grid on a narrow screen.
      b.style.setProperty("--as-i", String(i));
      b.style.setProperty("--as-n", String(TOOLS.length));
      const show = () => { name.textContent = tool.label; hint.textContent = tool.hint; };
      const reset = () => { name.textContent = "Quick tools"; hint.textContent = "Pick a tool, or press Escape"; };
      b.addEventListener("pointerenter", show);
      b.addEventListener("focus", show);
      b.addEventListener("pointerleave", reset);
      b.addEventListener("blur", reset);
      b.addEventListener("click", async () => {
        if (tool.ask) {
          overlay.remove();                 // hand the screen to the maths keyboard or the pad
          let out = null;
          try { out = tool.ask === "draw" ? await draw("") : await equation(""); } catch { out = null; }
          return done(out);
        }
        done(tool.text);
      });
      return b;
    });
    ring.append(...buttons, el("div", { class: "as-ring-hub" }, name, hint));
    const overlay = el("div", { class: "as-lab as-ring-overlay", role: "dialog", "aria-modal": "true", "aria-label": "Quick tools" }, ring);
    overlay.addEventListener("click", (e) => { if (e.target === overlay) done(null); });
    const onKey = (e) => {
      if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); return done(null); }
      const n = buttons.length;
      const at = buttons.indexOf(document.activeElement);
      const step = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : (e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0);
      if (step) { e.preventDefault(); buttons[(((at < 0 ? 0 : at) + step) + n) % n].focus(); }
      const digit = Number(e.key);
      if (Number.isInteger(digit) && digit >= 1 && digit <= n) { e.preventDefault(); buttons[digit - 1].click(); }
    };
    document.addEventListener("keydown", onKey, true);
    document.body.append(overlay);
    buttons[0].focus();
  });
}

// ---------- look ----------

const STYLE = `
.as-lab{--as-bg:#0c0609;--as-card:#12070b;--as-line:#3a1a22;--as-text:#ece4e6;--as-dim:#a39aa6;--as-red:#ff1f3d;--as-pink:#ff4a62;--as-cyan:#19d3f2;
 color:var(--as-text);font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;line-height:1.5;white-space:normal}
.as-lab .as-hint{color:var(--as-dim);font-size:.85em;margin:.25em 0}
.as-lab .as-working{color:var(--as-dim);font-style:italic;padding:.5em 0}
.as-lab .as-error{color:#ffb3be;background:rgba(255,31,61,.1);border:1px solid rgba(255,31,61,.35);border-radius:8px;padding:.5em .75em;margin:.4em 0}
.as-lens{display:flex;flex-direction:column;gap:12px;margin:.25em 0}
.as-lens-line{background:var(--as-bg);border:1px solid var(--as-line);border-radius:12px;padding:12px 14px}
.as-lens-head{border-bottom:1px solid var(--as-line);padding-bottom:6px;margin-bottom:10px;overflow-x:auto}
.as-lens-head .katex-display{margin:.3em 0}
.as-forms{display:grid;grid-template-columns:repeat(auto-fill,minmax(170px,1fr));gap:8px}
.as-form{background:var(--as-card);border:1px solid var(--as-line);border-left:3px solid var(--as-cyan);border-radius:8px;padding:6px 10px;overflow-x:auto}
.as-form:nth-child(3n+2){border-left-color:var(--as-pink)}.as-form:nth-child(3n){border-left-color:#ffb020}
.as-form-same{opacity:.6}
.as-form-label{font-size:.72em;text-transform:uppercase;letter-spacing:.06em;color:var(--as-dim);margin-bottom:2px}
.as-form-value{font-size:1.05em}
.as-graph{margin-top:10px}
.as-graph-plot{background:#07040a;border:1px solid var(--as-line);border-radius:8px;overflow:hidden;touch-action:none}
.as-graph-plot .function-plot text{fill:var(--as-dim)}
.as-graph-plot .function-plot .domain,.as-graph-plot .function-plot .tick line{stroke:#5a3440}
.as-graph-plot .function-plot .x.axis .tick line,.as-graph-plot .function-plot .y.axis .tick line{stroke:#2a1219}
.as-graph-plot .function-plot .origin{stroke:#8a5a66;opacity:1}
.as-graph-plot .function-plot .tip .inner-tip text{fill:var(--as-text)}
.as-graph-plot .function-plot .zoom-and-drag{fill:transparent}
.as-graph-legend{display:flex;flex-wrap:wrap;gap:12px;margin-top:6px;font-size:.9em}
.as-graph-key{display:inline-flex;align-items:center;gap:6px}.as-graph-key i{width:14px;height:3px;border-radius:2px;display:inline-block}
.as-steps-box{margin-top:10px;background:var(--as-card);border:1px solid var(--as-line);border-radius:8px;padding:6px 10px}
.as-steps-box>summary,.as-substeps>summary{cursor:pointer;color:var(--as-cyan);font-weight:600}
.as-steps{margin:.5em 0 .25em;padding-left:1.4em}
.as-steps>li{margin:.45em 0}
.as-step-rule{color:var(--as-pink);font-weight:600;font-size:.9em}
.as-step-maths{display:flex;flex-wrap:wrap;align-items:center;gap:.6em;overflow-x:auto}
.as-arrow{color:var(--as-dim)}
.as-substeps>summary{font-weight:400;font-size:.85em}
.as-code{background:var(--as-bg);border:1px solid var(--as-line);border-radius:10px;overflow:hidden;margin:.25em 0}
.as-code-bar{display:flex;align-items:center;gap:8px;padding:6px 10px;border-bottom:1px solid var(--as-line);background:#10070b}
.as-lang{font-size:.75em;text-transform:uppercase;letter-spacing:.08em;color:var(--as-dim);margin-left:auto;padding-right:96px}
.as-status{font-size:.8em;color:var(--as-dim)}
.as-btn{font:inherit;font-size:.85em;color:var(--as-text);background:#170a0f;border:1px solid var(--as-line);border-radius:7px;padding:3px 12px;cursor:pointer}
.as-btn:hover{background:#22101a}.as-btn:disabled{opacity:.5;cursor:default}
.as-btn-run{background:var(--as-red);border-color:var(--as-red);color:#fff;font-weight:600}.as-btn-run:hover{background:#e0102d}
.as-code-src{margin:0;padding:10px 12px;overflow-x:auto;font:13px/1.55 "JetBrains Mono",Menlo,Consolas,monospace;background:transparent}
.as-out{border-top:1px dashed var(--as-line);padding:8px 12px;background:#07040a}
.as-out pre{margin:0 0 6px;white-space:pre-wrap;word-break:break-word;font:13px/1.5 "JetBrains Mono",Menlo,Consolas,monospace}
.as-out-err{color:#ffb3be}.as-out-result{color:var(--as-cyan)}
.as-out-img{max-width:100%;background:#fff;border-radius:6px;margin:4px 0;display:block}
.as-js-frame{width:100%;border:0;display:block;background:transparent}
.as-diagram{background:var(--as-bg);border:1px solid var(--as-line);border-radius:10px;padding:10px;overflow-x:auto;text-align:center}
.as-diagram svg{max-width:100%;height:auto}
.as-eq-overlay{position:fixed;inset:0;z-index:1000;background:rgba(0,0,0,.6);display:flex;align-items:flex-start;justify-content:center;padding:8vh 16px}
.as-eq-card{width:min(640px,100%);max-height:84vh;overflow:auto;background:var(--as-card);border:1px solid var(--as-line);border-radius:14px;padding:16px;box-shadow:0 20px 60px rgba(0,0,0,.6)}
.as-eq-title{font-weight:700;font-size:1.1em;margin-bottom:4px}
.as-mathfield{display:block;width:100%;box-sizing:border-box;font-size:1.5em;padding:10px;margin:10px 0;background:#07040a;color:var(--as-text);border:1px solid var(--as-line);border-radius:8px;--caret-color:var(--as-pink);--selection-background-color:rgba(255,31,61,.25);--contains-highlight-background-color:rgba(25,211,242,.08)}
.as-eq-option{display:flex;align-items:center;gap:6px;color:var(--as-dim);font-size:.9em}
.as-eq-actions{display:flex;justify-content:flex-end;gap:8px;margin-top:12px}
.hljs-keyword,.hljs-built_in{color:#ff4a62}.hljs-string{color:#7ee787}.hljs-number,.hljs-literal{color:#ffb020}
.hljs-comment{color:#7a6a70;font-style:italic}.hljs-title,.hljs-title.function_{color:#19d3f2}.hljs-params{color:#ece4e6}.hljs-meta{color:#c792ea}

/* Quick tools: a real circle of spokes around a hub. Grid on a narrow screen. */
.as-ring-overlay{position:fixed;inset:0;z-index:1000;display:grid;place-items:center;padding:20px;overflow:auto;
 background:radial-gradient(60% 50% at 50% 50%,rgba(12,6,9,.86),rgba(7,4,10,.94));backdrop-filter:blur(3px)}
.as-ring{position:relative;width:min(clamp(320px,62vmin,480px),100%);aspect-ratio:1;container-type:size}
.as-ring-hub{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);width:46%;max-width:210px;text-align:center;pointer-events:none}
.as-ring-name{font:650 17px/1.2 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;letter-spacing:-.01em;color:#fff}
.as-ring-hint{margin-top:6px;font-size:12.5px;line-height:1.45;color:var(--as-dim)}
.as-ring-item{position:absolute;left:50%;top:50%;width:84px;height:84px;margin:-42px 0 0 -42px;display:flex;
 flex-direction:column;align-items:center;justify-content:center;gap:5px;cursor:pointer;
 color:var(--as-text);background:linear-gradient(180deg,rgba(255,31,61,.08),var(--as-card));
 border:1px solid var(--as-line);border-radius:16px;
 box-shadow:0 12px 40px rgba(0,0,0,.55),-3px 0 0 rgba(25,211,242,.2),inset 0 1px 0 rgba(255,255,255,.06);
 --as-a:calc((var(--as-i) / var(--as-n)) * 1turn - .25turn);
 transform:translate(calc(cos(var(--as-a)) * var(--as-r, 36cqmin)), calc(sin(var(--as-a)) * var(--as-r, 36cqmin)));
 transition:transform .18s cubic-bezier(.23,1,.32,1),border-color .18s cubic-bezier(.23,1,.32,1),box-shadow .18s cubic-bezier(.23,1,.32,1)}
.as-ring-item svg{width:22px;height:22px;color:var(--as-red)}
.as-ring-label{font-size:11px;letter-spacing:.01em;color:var(--as-dim);text-align:center;line-height:1.2}
.as-ring-item:focus-visible{outline:2px solid var(--as-red);outline-offset:3px}
@media (hover:hover) and (pointer:fine){
 .as-ring-item:hover{border-color:rgba(255,31,61,.55);box-shadow:0 26px 80px rgba(0,0,0,.6),-4px 0 0 rgba(25,211,242,.3),inset 0 1px 0 rgba(255,255,255,.07)}
 .as-ring-item:hover svg{color:var(--as-pink)}
}
.as-ring-item:active{filter:brightness(1.07)}
@media (max-width:620px),(pointer:coarse){
 .as-ring{width:100%;aspect-ratio:auto;container-type:normal;display:grid;grid-template-columns:repeat(auto-fit,minmax(96px,1fr));gap:10px}
 .as-ring-item{position:static;width:auto;height:92px;margin:0;transform:none}
 .as-ring-hub{position:static;transform:none;width:auto;grid-column:1/-1;order:-1;margin-bottom:4px}
}
@media (prefers-reduced-motion:reduce){.as-ring-item{transition:none}}


/* Drawing pad */
.as-draw-overlay{position:fixed;inset:0;z-index:1000;display:grid;place-items:center;padding:16px;overflow:auto;background:rgba(7,4,10,.9)}
.as-draw-card{width:min(960px,100%);background:var(--as-card);border:1px solid var(--as-line);border-radius:16px;padding:18px 20px;
 box-shadow:0 26px 80px rgba(0,0,0,.62),-4px 0 0 rgba(25,211,242,.3),inset 0 1px 0 rgba(255,255,255,.06)}
.as-draw-tools{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin:12px 0}
.as-draw-swatch{width:30px;height:30px;min-height:30px;padding:0;border-radius:999px;border:2px solid var(--as-line);cursor:pointer}
.as-draw-swatch[data-on]{border-color:#fff;box-shadow:0 0 0 2px rgba(255,255,255,.25)}
.as-draw-size[data-on],.as-draw-tools .as-btn[data-on]{border-color:var(--as-red);color:#fff}
.as-draw-canvas{display:block;width:100%;height:auto;aspect-ratio:900/520;background:var(--as-bg);
 border:1px solid var(--as-line);border-radius:12px;touch-action:none;cursor:crosshair}
.as-draw-view svg{display:block;width:100%;height:auto;background:var(--as-bg);border:1px solid var(--as-line);border-radius:12px}
@media (max-width:620px){.as-draw-card{padding:14px}.as-draw-tools{gap:6px}}


/* Relationship map */
.as-rel svg{display:block;width:100%;height:auto;background:var(--as-bg);border:1px solid var(--as-line);border-radius:12px}
.as-rel-table{margin-top:10px}
.as-rel-table summary{cursor:pointer;color:var(--as-dim);font-size:.9em;padding:6px 0}
.as-rel-table table{width:100%;border-collapse:collapse;margin-top:6px;font-size:.92em}
.as-rel-table th,.as-rel-table td{text-align:left;padding:7px 10px;border-bottom:1px solid var(--as-line)}
.as-rel-table th{color:var(--as-dim);font-weight:600;font-size:.85em;text-transform:uppercase;letter-spacing:.06em}

`;

if (!document.getElementById("as-lab-style")) {
  document.head.append(el("style", { id: "as-lab-style" }, STYLE));
}
