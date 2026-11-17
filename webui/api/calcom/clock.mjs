// A clock that can be set, for Cal.com's slot code (copy-first, 2026-11-17). Its getSlots reads the time itself
// (dayjs.utc(), which is new Date()) to apply the minimum notice. The World asks for free times "as of" a given moment
// (the tests pass a fixed one), so run.mjs sets the clock to that moment; Cal.com's own tests do the same through
// vi.setSystemTime (webui/scripts/calcom_vitest.mjs).
//
// setClock(ms) swaps the global Date for one whose `new Date()` and `Date.now()` give ms, frozen; every other use of
// Date is unchanged, and `instanceof Date` still holds for dates made before or after. setClock(null) puts the real
// Date back.
const RealDate = globalThis.Date;
let fixed = null;

class SetDate extends RealDate {
  constructor(...args) {
    if (args.length === 0 && fixed !== null) super(fixed);
    else super(...args);
  }

  static now() {
    return fixed !== null ? fixed : RealDate.now();
  }

  static [Symbol.hasInstance](value) {
    return value instanceof RealDate;
  }
}

export function setClock(ms) {
  if (ms === null || ms === undefined) {
    fixed = null;
    globalThis.Date = RealDate;
    return;
  }
  if (!Number.isFinite(ms)) throw new TypeError('setClock needs a time in milliseconds');
  fixed = ms;
  globalThis.Date = SetDate;
}
