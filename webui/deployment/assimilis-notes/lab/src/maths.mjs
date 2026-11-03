// The maths lens engine: one line of maths in, every useful form of it out.
// No DOM here, so node tests can check the answers directly.
import Algebrite from "algebrite";
import mathsteps from "mathsteps";
import mathjs from "mathjs";

const CONSTANTS = new Set(["pi", "e", "i", "E", "PI", "Infinity"]);

// The rule names mathsteps uses, in words a student would say.
const RULES = {
  ADD_POLYNOMIAL_TERMS: "Add like terms",
  ADD_EXPONENT_OF_ONE: "A power of 1 can be written",
  ADD_FRACTIONS: "Add the fractions",
  ADD_NUMBERS: "Add the numbers",
  ADD_TO_BOTH_SIDES: "Add the same amount to both sides",
  BREAK_UP_FRACTION: "Split the fraction",
  CANCEL_MINUSES: "Two minuses make a plus",
  CANCEL_TERMS: "Cancel matching terms",
  COLLECT_AND_COMBINE_LIKE_TERMS: "Collect and combine like terms",
  COLLECT_LIKE_TERMS: "Collect like terms",
  COMBINE_NUMERATORS: "Combine the numerators",
  COMMON_DENOMINATOR: "Use a common denominator",
  CONVERT_INTEGER_TO_FRACTION: "Write the whole number as a fraction",
  CONVERT_MIXED_NUMBER_TO_IMPROPER_FRACTION: "Write the mixed number as an improper fraction",
  DISTRIBUTE: "Multiply out the brackets",
  DISTRIBUTE_NEGATIVE_ONE: "Share the minus sign across the brackets",
  DIVIDE_BY_GCD: "Divide top and bottom by their highest common factor",
  DIVIDE_FROM_BOTH_SIDES: "Divide both sides by the same amount",
  DIVISION_BY_NEGATIVE_ONE: "Dividing by -1 flips the sign",
  DIVISION_BY_ONE: "Dividing by 1 changes nothing",
  EXPAND_EXPONENT: "Write the power as repeated multiplication",
  FIND_ROOTS: "Find the roots",
  FACTOR_SYMBOL: "Take out the common factor",
  FACTOR_DIFFERENCE_OF_SQUARES: "Difference of two squares",
  FACTOR_PERFECT_SQUARE: "Perfect square",
  FACTOR_SUM_PRODUCT_RULE: "Find two numbers that add and multiply to the right values",
  MULTIPLY_BOTH_SIDES_BY_INVERSE_FRACTION: "Multiply both sides by the flipped fraction",
  MULTIPLY_BOTH_SIDES_BY_NEGATIVE_ONE: "Multiply both sides by -1",
  MULTIPLY_BY_ZERO: "Anything times 0 is 0",
  MULTIPLY_DENOMINATORS: "Multiply the denominators",
  MULTIPLY_FRACTIONS: "Multiply the fractions",
  MULTIPLY_NUMERATORS: "Multiply the numerators",
  MULTIPLY_NUMBERS: "Multiply the numbers",
  MULTIPLY_POLYNOMIAL_TERMS: "Multiply the terms",
  MULTIPLY_TO_BOTH_SIDES: "Multiply both sides by the same amount",
  NEGATIVE_TO_POSITIVE: "Make the negative positive",
  REARRANGE_COEFF: "Put the number in front",
  REDUCE_EXPONENT_BY_ZERO: "Anything to the power 0 is 1",
  REDUCE_MULTIPLY_BY_ZERO: "Anything times 0 is 0",
  REDUCE_ZERO_NUMERATOR: "0 divided by anything is 0",
  REMOVE_ADDING_ZERO: "Adding 0 changes nothing",
  REMOVE_EXPONENT_BY_ONE: "A power of 1 changes nothing",
  REMOVE_MULTIPLYING_BY_NEGATIVE_ONE: "Times -1 is just a minus sign",
  REMOVE_MULTIPLYING_BY_ONE: "Times 1 changes nothing",
  RESOLVE_DOUBLE_MINUS: "Two minuses make a plus",
  SIMPLIFY_ARITHMETIC: "Work out the numbers",
  SIMPLIFY_FRACTION: "Simplify the fraction",
  SIMPLIFY_LEFT_SIDE: "Simplify the left side",
  SIMPLIFY_RIGHT_SIDE: "Simplify the right side",
  SIMPLIFY_SIGNS: "Tidy up the signs",
  STATEMENT_IS_FALSE: "This can never be true",
  STATEMENT_IS_TRUE: "This is always true",
  SUBTRACT_FROM_BOTH_SIDES: "Subtract the same amount from both sides",
  SWAP_SIDES: "Swap the sides",
};

export function ruleName(changeType) {
  if (RULES[changeType]) return RULES[changeType];
  const words = String(changeType || "step").toLowerCase().replace(/_/g, " ");
  return words[0].toUpperCase() + words.slice(1);
}

// LaTeX in (anything with a backslash or braces), plain maths out, so every
// engine below reads the same thing. Plain input is passed through.
let computeEngine = null;
export async function toPlain(input, loadComputeEngine) {
  const text = String(input).trim();
  if (!/[\\{}]/.test(text)) return text;
  if (!computeEngine) {
    const { ComputeEngine } = await loadComputeEngine();
    computeEngine = new ComputeEngine();
  }
  return computeEngine.parse(text).toString().replace(/==/g, "=");
}

function parse(plain) {
  const node = mathjs.parse(plain);
  // e^x reads better to every engine as exp(x).
  return node.transform((n) =>
    n.isOperatorNode && n.op === "^" && n.args[0].isSymbolNode && n.args[0].name === "e"
      ? new mathjs.expression.node.FunctionNode("exp", [n.args[1]])
      : n,
  );
}

// "2x" -> "2 * x": Algebrite and the graph both need the multiplication written.
function explicit(node) {
  return node.toString({ implicit: "show", parenthesis: "auto" });
}

export function variablesOf(node) {
  const functions = new Set();
  node.traverse((n) => {
    if (n.isFunctionNode) functions.add(n.fn?.name ?? n.name);
  });
  const vars = new Set();
  node.traverse((n) => {
    if (n.isSymbolNode && !functions.has(n.name) && !CONSTANTS.has(n.name)) vars.add(n.name);
  });
  return [...vars].sort((a, b) => (a === "x" ? -1 : b === "x" ? 1 : a.localeCompare(b)));
}

// exp(x) is written e^{x} in class, so draw it that way.
const TEX_OPTIONS = {
  parenthesis: "auto",
  implicit: "hide",
  handler: (node, options) =>
    node.isFunctionNode && node.name === "exp" ? `e^{${node.args[0].toTex(options)}}` : undefined,
};

export function toTex(plain, v) {
  try {
    const node = mathjs.parse(String(plain).replace(/\.\.\.$/, ""));
    return tidyTex((v ? descending(node, v) : node).toTex(TEX_OPTIONS));
  } catch {
    return String(plain);
  }
}

// Algebrite sometimes writes 6+2a; class writes 2a+6. Highest power of v first.
function degree(node, v) {
  if (node.isSymbolNode) return node.name === v ? 1 : 0;
  if (node.isParenthesisNode) return degree(node.content, v);
  if (node.isOperatorNode && node.op === "^" && node.args[1].isConstantNode) return degree(node.args[0], v) * Number(node.args[1].value);
  if (node.isOperatorNode && node.op === "*") return node.args.reduce((d, a) => d + degree(a, v), 0);
  if (node.isOperatorNode && node.op === "/") return degree(node.args[0], v) - degree(node.args[1], v);
  if (node.isOperatorNode && node.fn === "unaryMinus") return degree(node.args[0], v);
  return 0;
}

function terms(node, sign, out) {
  if (node.isOperatorNode && (node.op === "+" || node.op === "-") && node.args.length === 2) {
    terms(node.args[0], sign, out);
    terms(node.args[1], node.op === "-" ? -sign : sign, out);
  } else if (node.isOperatorNode && node.fn === "unaryMinus") {
    terms(node.args[0], -sign, out);
  } else {
    out.push({ node, sign });
  }
  return out;
}

function descending(node, v) {
  const list = terms(node, 1, []);
  if (list.length < 2) return node;
  const sorted = list.map((t, i) => ({ ...t, i, d: degree(t.node, v) })).sort((a, b) => b.d - a.d || a.i - b.i);
  const { OperatorNode } = mathjs.expression.node;
  let out = sorted[0].sign < 0 ? new OperatorNode("-", "unaryMinus", [sorted[0].node]) : sorted[0].node;
  for (const t of sorted.slice(1)) out = new OperatorNode(t.sign < 0 ? "-" : "+", t.sign < 0 ? "subtract" : "add", [out, t.node]);
  return out;
}

function tidyTex(tex) {
  return tex
    .replace(/~/g, "")
    .replace(/\\cdot\s*(?=[a-zA-Z\\({])/g, "")
    .replace(/(\d)\s*\\cdot\s*(\d)/g, "$1\\times $2")
    .replace(/\{\s*([a-zA-Z])\s*\}\^/g, "$1^")
    .replace(/\\mathrm\{([a-z]+)\}/g, "\\$1")
    .replace(/\+\s*-/g, "-")
    .replace(/([a-z]) = \\begin\{bmatrix\}(.*?)\\end\{bmatrix\}/g, (_, v, rows) =>
      rows.split("\\\\").filter((r) => r.trim()).map((r) => `${v} = ${r.trim()}`).join("\\text{ or }"))
    .replace(/\s+/g, " ")
    .trim();
}

function algebrite(command) {
  try {
    const out = Algebrite.run(command);
    if (typeof out !== "string" || /^Stop:|error/i.test(out) || out.includes("nil")) return null;
    return out.trim();
  } catch {
    return null;
  } finally {
    try { Algebrite.clearall(); } catch { /* fresh state for the next line */ }
  }
}

function list(out) {
  if (!out) return [];
  const inner = out.startsWith("[") ? out.slice(1, -1) : out;
  return inner.split(",").map((s) => s.trim()).filter(Boolean);
}

// Descending powers read the way they are taught: x^2+2x+1, not 1+2x+x^2.
function sameAs(a, b) {
  return a && b && a.replace(/\s+/g, "") === b.replace(/\s+/g, "");
}

function stepList(steps) {
  return (steps || []).map((s) => ({
    rule: ruleName(s.changeType),
    before: s.oldNode ? toTexNode(s.oldNode) : s.oldEquation ? equationTex(s.oldEquation) : "",
    after: s.newNode ? toTexNode(s.newNode) : s.newEquation ? equationTex(s.newEquation) : "",
    substeps: stepList(s.substeps),
  }));
}

function toTexNode(node) {
  try {
    return tidyTex(node.toTex(TEX_OPTIONS));
  } catch {
    return String(node);
  }
}

function equationTex(eq) {
  try {
    return tidyTex(`${eq.leftNode.toTex(TEX_OPTIONS)} ${eq.comparator} ${eq.rightNode.toTex(TEX_OPTIONS)}`);
  } catch {
    return eq.ascii ? eq.ascii() : "";
  }
}

// One line of maths -> everything the lens shows for it.
// Never throws: a line it can't read comes back with `error` set.
export async function analyse(line, { loadComputeEngine } = {}) {
  const source = String(line).trim();
  const result = { source, tex: source, kind: "expression", forms: [], steps: [], factorSteps: [], graph: null, error: null, plain: "" };
  let plain;
  try {
    plain = await toPlain(source, loadComputeEngine);
  } catch (e) {
    result.error = "Couldn't read this LaTeX.";
    return result;
  }
  result.plain = plain;
  const sides = plain.split(/(?<![<>!])=(?!=)/);
  try {
    if (sides.length === 2) return equation(result, sides[0], sides[1]);
    if (sides.length > 2) {
      result.error = "Only one = sign per line.";
      return result;
    }
    return expression(result, plain);
  } catch (e) {
    result.error = "Couldn't work with this line: " + (e?.message || e);
    return result;
  }
}

function expression(result, plain) {
  const node = parse(plain);
  const code = explicit(node);
  const vars = variablesOf(node);
  const v = vars[0] || "x";
  const tex = (p) => toTex(p, v);
  result.tex = toTex(code);
  result.vars = vars;
  const simplified = algebrite(`simplify(${code})`);
  const expanded = algebrite(`expand(${code})`);
  const factored = vars.length === 1 ? algebrite(`factor(${code},${v})`) : algebrite(`factor(${code})`);
  const forms = [];
  if (simplified) forms.push({ label: "Simplified", plain: simplified, tex: tex(simplified) });
  if (expanded) forms.push({ label: "Expanded", plain: expanded, tex: tex(expanded), same: sameAs(expanded, simplified) });
  if (factored) forms.push({ label: "Factored", plain: factored, tex: toTex(factored), same: sameAs(factored, expanded) || sameAs(factored, simplified) });
  if (vars.length === 0) {
    const value = algebrite(`float(${code})`);
    if (value && !sameAs(value, simplified)) forms.push({ label: "Decimal", plain: value, tex: toTex(value) });
  }
  if (vars.length === 1) {
    const roots = list(algebrite(`roots(${code},${v})`));
    if (roots.length) forms.push({ label: "Roots", tex: roots.map((r) => `${v} = ${toTex(r)}`).join(",\\quad "), plain: roots.join(", ") });
    const derivative = algebrite(`d(${code},${v})`);
    if (derivative) forms.push({ label: `Derivative d/d${v}`, plain: derivative, tex: tex(derivative) });
    const integral = algebrite(`integral(${code},${v})`);
    if (integral) forms.push({ label: `Integral ∫ d${v}`, plain: integral, tex: tex(integral) + " + C" });
    result.graph = { variable: v, curves: [{ fn: graphable(code, v), label: result.tex }] };
  }
  result.forms = forms;
  result.steps = safeSteps(() => mathsteps.simplifyExpression(code));
  // Factoring is its own worked example when it changes something.
  if (vars.length === 1 && factored && !sameAs(factored, simplified)) result.factorSteps = safeSteps(() => mathsteps.factor(code));
  return result;
}

function equation(result, left, right) {
  result.kind = "equation";
  const l = parse(left), r = parse(right);
  const lc = explicit(l), rc = explicit(r);
  result.tex = `${toTex(lc)} = ${toTex(rc)}`;
  const vars = [...new Set([...variablesOf(l), ...variablesOf(r)])];
  result.vars = vars;
  const forms = [];
  // y = f(x): it's a graph and a function, not something to solve.
  const isFunction = vars.length === 2 && l.isSymbolNode && l.name === "y" && !variablesOf(r).includes("y");
  if (isFunction) {
    const v = variablesOf(r)[0];
    const simplified = algebrite(`simplify(${rc})`);
    if (simplified) forms.push({ label: "Simplified", plain: simplified, tex: `y = ${toTex(simplified, v)}` });
    const roots = list(algebrite(`roots(${rc},${v})`));
    if (roots.length) forms.push({ label: "Crosses the axis at", tex: roots.map((x) => `${v} = ${toTex(x)}`).join(",\\quad "), plain: roots.join(", ") });
    const derivative = algebrite(`d(${rc},${v})`);
    if (derivative) forms.push({ label: "Gradient dy/d" + v, plain: derivative, tex: toTex(derivative, v) });
    result.graph = { variable: v, curves: [{ fn: graphable(rc, v), label: result.tex }] };
    result.forms = forms;
    result.steps = safeSteps(() => mathsteps.simplifyExpression(rc));
    return result;
  }
  const v = vars.includes("x") ? "x" : vars[0];
  if (v) {
    const solutions = list(algebrite(`roots((${lc})-(${rc}),${v})`));
    if (solutions.length) forms.push({ label: "Solution", tex: solutions.map((s) => `${v} = ${toTex(s)}`).join(",\\quad "), plain: solutions.join(", ") });
    const rearranged = algebrite(`simplify((${lc})-(${rc}))`);
    if (rearranged) forms.push({ label: "Everything on one side", plain: rearranged, tex: `${toTex(rearranged, v)} = 0` });
    if (vars.length === 1) {
      result.graph = {
        variable: v,
        curves: [
          { fn: graphable(lc, v), label: toTex(lc) },
          { fn: graphable(rc, v), label: toTex(rc) },
        ],
        note: "Where the two lines cross is the answer.",
      };
    }
  }
  result.forms = forms;
  result.steps = safeSteps(() => mathsteps.solveEquation(`${lc} = ${rc}`));
  return result;
}

// The graph library only knows x, so rename the variable.
function graphable(code, v) {
  if (v === "x") return code;
  return explicit(mathjs.parse(code).transform((n) => (n.isSymbolNode && n.name === v ? new mathjs.expression.node.SymbolNode("x") : n)));
}

function safeSteps(run) {
  try {
    return stepList(run());
  } catch {
    return [];
  }
}

// A ```math block body -> its maths lines. Blank lines and `%` comments are skipped.
export function mathLines(body) {
  return String(body)
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith("%"));
}
