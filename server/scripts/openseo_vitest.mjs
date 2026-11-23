// vitest, as far as OpenSEO's own tests use it, on Node's built-in test runner (copy-first, 2026-11-17).
//
// webui/scripts/gen_openseo.mjs --tests DIR writes OpenSEO's tests (components/openseo/packages/*/src/*.test.ts) with
// their types erased and `vitest` pointed here, so they run against the generated crawler with `node --test DIR`.
// vitest itself is not installed (installing npm packages on this Mac isn't approved). This gives describe, it (and
// it.each), beforeAll, afterAll, beforeEach, afterEach, and expect with the matchers those tests call, .not, .resolves,
// .rejects, expect.any and expect.arrayContaining. toEqual follows vitest's rule: properties that are undefined are
// ignored.
import { describe as nodeDescribe, it as nodeIt, before, after, beforeEach as nodeBeforeEach, afterEach as nodeAfterEach } from 'node:test';
import { inspect } from 'node:util';

export const describe = (name, fn) => nodeDescribe(name, fn);
export const beforeAll = (fn) => before(fn);
export const afterAll = (fn) => after(fn);
export const beforeEach = (fn) => nodeBeforeEach(fn);
export const afterEach = (fn) => nodeAfterEach(fn);

function runIt(name, fn, timeout) {
  return nodeIt(name, typeof timeout === 'number' ? { timeout } : {}, fn);
}
const format = (name, args, i) => {
  let k = 0;
  return name.replace(/%[sdio#j]/g, (m) => (m === '%#' ? String(i) : String(args[k++])));
};
// As vitest does: rows are spread into the arguments only when every row is an array; otherwise each row is one argument.
export const it = Object.assign(runIt, {
  each: (table) => (name, fn, timeout) => {
    const spread = table.every(Array.isArray);
    table.forEach((row, i) => {
      const args = spread ? row : [row];
      runIt(format(name, args, i), () => fn(...args), timeout);
    });
  },
  skip: (name, fn) => nodeIt(name, { skip: true }, fn),
});
export const test = it;

// --- Asymmetric matchers ---

class Asymmetric {
  constructor(test, text) {
    this.test = test;
    this.text = text;
  }
  asymmetricMatch(value) {
    return this.test(value);
  }
  [inspect.custom]() {
    return this.text;
  }
}

function any(type) {
  return new Asymmetric((v) => {
    if (type === Number) return typeof v === 'number' || v instanceof Number;
    if (type === String) return typeof v === 'string' || v instanceof String;
    if (type === Boolean) return typeof v === 'boolean' || v instanceof Boolean;
    if (type === Function) return typeof v === 'function';
    if (type === Object) return v !== null && typeof v === 'object';
    return v instanceof type;
  }, `Any<${type.name}>`);
}

function arrayContaining(expected) {
  return new Asymmetric((v) => Array.isArray(v) && expected.every((e) => v.some((a) => equals(a, e))), `ArrayContaining ${inspect(expected)}`);
}

// --- Equality ---

const isAsym = (v) => v !== null && typeof v === 'object' && typeof v.asymmetricMatch === 'function';

function equals(a, b) {
  if (isAsym(b)) return b.asymmetricMatch(a);
  if (isAsym(a)) return a.asymmetricMatch(b);
  if (Object.is(a, b)) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;
  if (a instanceof Date && b instanceof Date) return a.getTime() === b.getTime();
  if (a instanceof RegExp && b instanceof RegExp) return String(a) === String(b);
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (a instanceof Map && b instanceof Map) {
    if (a.size !== b.size) return false;
    for (const [k, v] of a) if (!b.has(k) || !equals(v, b.get(k))) return false;
    return true;
  }
  if (a instanceof Set && b instanceof Set) {
    if (a.size !== b.size) return false;
    for (const v of a) if (![...b].some((w) => equals(v, w))) return false;
    return true;
  }
  if (Array.isArray(a)) return a.length === b.length && a.every((v, i) => equals(v, b[i]));
  const keys = (o) => Object.keys(o).filter((k) => o[k] !== undefined);
  const ka = keys(a);
  const kb = keys(b);
  return ka.length === kb.length && ka.every((k) => Object.prototype.hasOwnProperty.call(b, k) && equals(a[k], b[k]));
}

function matchesObject(actual, expected) {
  if (isAsym(expected)) return expected.asymmetricMatch(actual);
  if (Array.isArray(expected)) {
    return Array.isArray(actual) && actual.length === expected.length && expected.every((e, i) => matchesObject(actual[i], e));
  }
  if (expected !== null && typeof expected === 'object' && !(expected instanceof Date) && !(expected instanceof RegExp)) {
    if (actual === null || typeof actual !== 'object') return false;
    return Object.keys(expected).every((k) => k in Object(actual) && matchesObject(actual[k], expected[k]));
  }
  return equals(actual, expected);
}

// --- expect ---

class AssertionError extends Error {
  constructor(message) {
    super(message);
    this.name = 'AssertionError';
  }
}

const show = (v) => inspect(v, { depth: 6, breakLength: 120 });

function throws(fn) {
  try {
    fn();
  } catch (err) {
    return { threw: true, err };
  }
  return { threw: false };
}

function errorMatches(err, expected) {
  if (expected === undefined) return true;
  if (typeof expected === 'function') return err instanceof expected;
  const message = err && typeof err === 'object' ? String(err.message) : String(err);
  if (expected instanceof RegExp) return expected.test(message);
  if (typeof expected === 'string') return message.includes(expected);
  if (expected && typeof expected === 'object') return matchesObject(err, expected);
  return false;
}

function matchers(actual, negated) {
  const check = (pass, text) => {
    if (pass === negated) throw new AssertionError(`expected ${show(actual)} ${negated ? 'not ' : ''}${text}`);
  };
  return {
    toBe: (e) => check(Object.is(actual, e), `to be ${show(e)}`),
    toEqual: (e) => check(equals(actual, e), `to equal ${show(e)}`),
    toStrictEqual: (e) => check(equals(actual, e), `to equal ${show(e)}`),
    toMatchObject: (e) => check(matchesObject(actual, e), `to match object ${show(e)}`),
    toBeGreaterThan: (n) => check(actual > n, `to be greater than ${n}`),
    toBeGreaterThanOrEqual: (n) => check(actual >= n, `to be at least ${n}`),
    toBeLessThan: (n) => check(actual < n, `to be less than ${n}`),
    toBeLessThanOrEqual: (n) => check(actual <= n, `to be at most ${n}`),
    toContain: (item) => check(typeof actual === 'string' ? actual.includes(item) : Array.from(actual ?? []).includes(item), `to contain ${show(item)}`),
    toMatch: (re) => check(typeof actual === 'string' && (re instanceof RegExp ? re.test(actual) : actual.includes(re)), `to match ${show(re)}`),
    toHaveLength: (n) => check(actual != null && actual.length === n, `to have length ${n}`),
    toBeUndefined: () => check(actual === undefined, 'to be undefined'),
    toBeDefined: () => check(actual !== undefined, 'to be defined'),
    toBeNull: () => check(actual === null, 'to be null'),
    toBeTruthy: () => check(Boolean(actual), 'to be truthy'),
    toBeFalsy: () => check(!actual, 'to be falsy'),
    toBeInstanceOf: (cls) => check(actual instanceof cls, `to be an instance of ${cls.name}`),
    toThrow: (expected) => {
      const out = throws(actual);
      check(out.threw && errorMatches(out.err, expected), `to throw ${expected === undefined ? '' : show(expected)}`);
    },
  };
}

function settled(promise, wantReject) {
  const wrap = (negated) => new Proxy({}, {
    get: (_, name) => (name === 'not' ? wrap(true) : name === 'then' ? undefined : async (...args) => {
      let value;
      let rejected = false;
      try {
        value = await promise;
      } catch (err) {
        rejected = true;
        value = err;
      }
      if (rejected !== wantReject) {
        throw new AssertionError(`expected the promise to ${wantReject ? 'reject' : 'resolve'}, but it ${rejected ? `rejected with ${show(value)}` : `resolved to ${show(value)}`}`);
      }
      return matchers(value, negated)[name](...args);
    }),
  });
  return wrap(false);
}

export function expect(actual) {
  const out = matchers(actual, false);
  out.not = matchers(actual, true);
  Object.defineProperty(out, 'resolves', { get: () => settled(actual, false) });
  Object.defineProperty(out, 'rejects', { get: () => settled(actual, true) });
  return out;
}
expect.any = any;
expect.arrayContaining = arrayContaining;
