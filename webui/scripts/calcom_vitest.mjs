// vitest, as far as Cal.com's own slot tests use it, on Node's built-in test runner (copy-first, 2026-11-17).
//
// webui/scripts/gen_calcom.mjs --tests DIR writes Cal.com's tests (components/calcom/packages/features/schedules/lib/
// *.test.ts) with their types erased and `vitest` pointed here. Everything but `vi` is the stand-in OpenSEO's tests use
// (webui/scripts/openseo_vitest.mjs). `vi` gives what these tests call:
// * setSystemTime(t): Date and Date.now give t from then on, frozen, as vitest does without fake timers.
// * useFakeTimers(), useRealTimers(): the second puts the real clock back. Both hand back vi, as vitest's do, so calls
//   chain (vi.useFakeTimers().setSystemTime(t)). Timers themselves aren't faked: these tests only read the clock.
// * getRealSystemTime(), stubEnv(name, value), unstubAllEnvs().
import { setClock } from '../api/calcom/clock.mjs';

export * from './openseo_vitest.mjs';

const RealDate = globalThis.Date;
const stubbed = new Map();

export const vi = {
  setSystemTime(time) {
    setClock(new RealDate(time instanceof RealDate ? time.getTime() : time).getTime());
    return vi;
  },
  useFakeTimers() {
    return vi;
  },
  useRealTimers() {
    setClock(null);
    return vi;
  },
  getRealSystemTime() {
    return RealDate.now();
  },
  stubEnv(name, value) {
    if (!stubbed.has(name)) stubbed.set(name, process.env[name]);
    process.env[name] = value;
  },
  unstubAllEnvs() {
    for (const [name, value] of stubbed) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
    stubbed.clear();
  },
};
