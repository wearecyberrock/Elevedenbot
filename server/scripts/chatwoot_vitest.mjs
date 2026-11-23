// vitest, as far as Chatwoot's own tests for its website SDK use it, on Node's built-in test runner (copy-first,
// 2026-11-17).
//
// webui/scripts/gen_chatwoot.mjs --tests DIR writes Chatwoot's tests (components/chatwoot/app/javascript/**/specs/) with
// their imports pointed at controlplane/webchat_sdk/ and vitest's globals imported from here. Everything but `vi` and
// the mock matchers is the stand-in OpenSEO's tests use (webui/scripts/openseo_vitest.mjs). On top of it:
// * `window` is globalThis. Chatwoot runs these tests in jsdom; the five files here only need a window to put a
//   function or a getter on, and Node has CustomEvent of its own.
// * vi.fn(impl), vi.spyOn(object, name) (calls through, as vitest's does) and vi.spyOn(object, name, 'get'), with
//   mockImplementation, mockReturnValue and mockRestore; vi.restoreAllMocks().
// * expect(mock).toHaveBeenCalled(), toHaveBeenCalledWith(...args), toHaveBeenCalledTimes(n), and their .not.
// Anything else vitest has isn't here, and a test that asks for it fails saying so.
import { expect as baseExpect } from './openseo_vitest.mjs';

export * from './openseo_vitest.mjs';

if (typeof globalThis.window === 'undefined') globalThis.window = globalThis;

const restorers = new Set();

function makeMock(impl) {
  let current = impl;
  const mock = function mocked(...args) {
    mock.mock.calls.push(args);
    return current ? current.apply(this, args) : undefined;
  };
  mock.mock = { calls: [] };
  mock.__isMock = true;
  mock.mockImplementation = (fn) => { current = fn; return mock; };
  mock.mockReturnValue = (value) => { current = () => value; return mock; };
  mock.mockClear = () => { mock.mock.calls = []; return mock; };
  mock.mockRestore = () => {};
  return mock;
}

export const vi = {
  fn: (impl) => makeMock(impl),
  spyOn(object, name, access) {
    const own = Object.getOwnPropertyDescriptor(object, name);
    const found = own || (() => {
      for (let o = Object.getPrototypeOf(object); o; o = Object.getPrototypeOf(o)) {
        const d = Object.getOwnPropertyDescriptor(o, name);
        if (d) return d;
      }
      return undefined;
    })();
    if (!found) throw new Error(`vi.spyOn: ${String(name)} isn't there to spy on`);
    let mock;
    if (access === 'get' || access === 'set') {
      const original = found[access];
      mock = makeMock(original);
      const keep = access === 'get' ? found.set : found.get;   // an accessor can't keep a data property's value
      Object.defineProperty(object, name, { configurable: true, enumerable: found.enumerable, [access]: mock,
                                            ...(keep ? { [access === 'get' ? 'set' : 'get']: keep } : {}) });
    } else if (access === undefined) {
      const original = found.value ?? (found.get ? found.get.call(object) : undefined);
      mock = makeMock(typeof original === 'function' ? original : undefined);
      Object.defineProperty(object, name, { configurable: true, enumerable: found.enumerable, writable: true, value: mock });
    } else {
      throw new Error(`vitest stand-in: vi.spyOn(..., '${access}') isn't covered (webui/scripts/chatwoot_vitest.mjs)`);
    }
    const restore = () => {
      if (own) Object.defineProperty(object, name, own);
      else delete object[name];
      restorers.delete(restore);
    };
    mock.mockRestore = restore;
    restorers.add(restore);
    return mock;
  },
  restoreAllMocks() {
    for (const restore of [...restorers]) restore();
  },
};

function mockMatchers(actual, negated) {
  const calls = () => {
    if (!actual || !actual.__isMock) throw new Error('expected a vi.fn() or vi.spyOn() mock');
    return actual.mock.calls;
  };
  const check = (pass, text) => {
    if (pass === negated) throw new Error(`expected the mock ${negated ? 'not ' : ''}${text}`);
  };
  const same = (got, want) => {
    try {
      baseExpect(got).toEqual(want);
      return true;
    } catch {
      return false;
    }
  };
  return {
    toHaveBeenCalled: () => check(calls().length > 0, 'to have been called'),
    toHaveBeenCalledTimes: (n) => check(calls().length === n, `to have been called ${n} times (it was ${calls().length})`),
    toHaveBeenCalledWith: (...want) => check(calls().some((args) => same(args, want)),
      `to have been called with ${JSON.stringify(want)} (calls: ${JSON.stringify(calls())})`),
  };
}

export function expect(actual) {
  const out = baseExpect(actual);
  Object.assign(out, mockMatchers(actual, false));
  Object.assign(out.not, mockMatchers(actual, true));
  return out;
}
Object.assign(expect, baseExpect);
