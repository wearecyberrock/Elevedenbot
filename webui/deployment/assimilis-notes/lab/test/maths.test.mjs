// Known answers for the maths lens: `node --test test/` from the lab folder.
import test from "node:test";
import assert from "node:assert/strict";
import { analyse, mathLines } from "../src/maths.mjs";

const loadComputeEngine = () => import("@cortex-js/compute-engine");
const run = (line) => analyse(line, { loadComputeEngine });
const form = (r, label) => r.forms.find((f) => f.label.startsWith(label))?.tex;
const flat = (tex) => tex.replace(/\s+/g, "");

test("(x+1)^2 expands to x^2+2x+1, factors back, and shows the rules", async () => {
  const r = await run("(x+1)^2");
  assert.equal(flat(form(r, "Expanded")), "x^{2}+2x+1");
  assert.equal(flat(form(r, "Factored")), "{\\left(x+1\\right)}^{2}");
  assert.equal(flat(form(r, "Roots")), "x=-1");
  assert.equal(flat(form(r, "Derivative")), "2x+2");
  assert.deepEqual(r.steps.map((s) => s.rule).slice(0, 2), ["Write the power as repeated multiplication", "Multiply out the brackets"]);
  assert.equal(r.graph.curves[0].fn, "(x + 1) ^ 2");
});

test("x^2-1 factors to (x-1)(x+1), with roots -1 and 1", async () => {
  const r = await run("x^2-1");
  assert.equal(flat(form(r, "Factored")), "\\left(x-1\\right)\\left(x+1\\right)");
  assert.equal(flat(form(r, "Roots")), "x=-1,\\quadx=1");
  assert.ok(r.factorSteps.length > 0, "factoring is shown as a worked example");
});

test("2x+3=7 solves to x=2, step by step, and graphs both sides", async () => {
  const r = await run("2x+3=7");
  assert.equal(r.kind, "equation");
  assert.equal(flat(form(r, "Solution")), "x=2");
  assert.equal(r.steps[0].rule, "Subtract the same amount from both sides");
  assert.equal(flat(r.steps.at(-1).after), "x=2");
  assert.equal(r.graph.curves.length, 2);
});

test("a quadratic equation gives both answers in words, not a matrix", async () => {
  const r = await run("x^2-5x+6=0");
  assert.equal(flat(form(r, "Solution")), "x=2,\\quadx=3");
  assert.ok(!r.steps.some((s) => s.after.includes("bmatrix")));
});

test("y = f(x) is drawn as a function and shows where it crosses the axis", async () => {
  const r = await run("y = x^2 - 4");
  assert.equal(flat(form(r, "Crosses")), "x=-2,\\quadx=2");
  assert.equal(r.graph.curves[0].fn, "x ^ 2 - 4");
});

test("LaTeX input is understood", async () => {
  const r = await run("\\frac{x^2-1}{x-1}");
  assert.equal(r.error, null);
  assert.equal(flat(form(r, "Simplified")), "x+1");
});

test("identities, e^x and fractions", async () => {
  assert.equal(form(await run("sin(x)^2+cos(x)^2"), "Simplified"), "1");
  assert.equal(flat(form(await run("e^x"), "Derivative")), "e^{x}");
  const f = await run("3/4 + 1/6");
  assert.equal(form(f, "Simplified"), "\\frac{11}{12}");
  assert.equal(form(f, "Decimal"), "0.916667");
});

test("other variables keep their name and are written highest power first", async () => {
  const r = await run("2(a+3)");
  assert.equal(flat(form(r, "Expanded")), "2a+6");
  assert.equal(flat(form(r, "Roots")), "a=-3");
  assert.equal(r.graph.curves[0].fn, "2 * (x + 3)");
});

test("a line it can't read says so instead of throwing", async () => {
  const r = await run("x = = 2");
  assert.ok(r.error);
  assert.ok((await run("2 +* ")).error);
});

test("blank lines and % comments are skipped", () => {
  assert.deepEqual(mathLines("x^2\n\n% a note\n  2x+1=3 "), ["x^2", "2x+1=3"]);
});
