"use strict";
const { assert } = require("./contracts");
// Recursive descent arithmetic parser. Never evaluates JavaScript or shell text.
function calculate(expression) {
  assert(
    typeof expression === "string" && expression.length <= 1000,
    "invalid_expression",
    "Enter an arithmetic expression under 1,000 characters.",
  );
  const source = expression.replace(/\s+/g, "");
  const tokens =
    source.match(/(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?|[()+*/%^+-]/g) || [];
  assert(
    tokens.join("") === source && tokens.length <= 300,
    "invalid_expression",
    "Only numbers, parentheses and arithmetic operators are supported.",
  );
  let pos = 0,
    depth = 0;
  function primary() {
    assert(
      ++depth <= 40,
      "expression_depth",
      "Expression nesting is too deep.",
    );
    let value;
    const t = tokens[pos++];
    if (t === "(") {
      value = add();
      assert(
        tokens[pos++] === ")",
        "invalid_expression",
        "Missing closing parenthesis.",
      );
    } else {
      assert(
        t !== undefined && /^(?:\d|\.)/.test(t),
        "invalid_expression",
        "Expected a number.",
      );
      value = Number(t);
    }
    depth--;
    return value;
  }
  function power() {
    let value = primary();
    if (tokens[pos] === "^") {
      pos++;
      value = value ** unary();
    }
    return value;
  }
  function unary() {
    if (tokens[pos] === "+") {
      pos++;
      return unary();
    }
    if (tokens[pos] === "-") {
      pos++;
      return -unary();
    }
    return power();
  }
  function multiply() {
    let value = unary();
    while (["*", "/", "%"].includes(tokens[pos])) {
      const op = tokens[pos++],
        right = unary();
      value =
        op === "*" ? value * right : op === "/" ? value / right : value % right;
    }
    return value;
  }
  function add() {
    let value = multiply();
    while (["+", "-"].includes(tokens[pos])) {
      const op = tokens[pos++],
        right = multiply();
      value = op === "+" ? value + right : value - right;
    }
    return value;
  }
  const value = add();
  assert(
    pos === tokens.length && Number.isFinite(value),
    "invalid_expression",
    "Expression must produce a finite number.",
  );
  return value;
}
function registerLocalTools(registry) {
  registry.registerTool({
    id: "calculator",
    name: "Exact arithmetic",
    capabilities: ["math"],
    sideEffects: false,
    execute: async ({ input }) => {
      const value = calculate(input.expression || input.text);
      return {
        text: String(value),
        data: { expression: input.expression || input.text, value },
        artifacts: [],
        costUsd: 0,
        provider: "local:calculator",
      };
    },
  });
}
module.exports = { calculate, registerLocalTools };
