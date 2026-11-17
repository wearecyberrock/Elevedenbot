// A stand-in for zod, as far as Cal.com's packages/lib/dayjs/index.ts uses it (copy-first, 2026-11-17): one line,
// `z.string().transform(stringToDayjs)`, made when the file loads and not used by the slot code. Installing npm
// packages isn't approved on this Mac. Anything else zod has throws, so a new use shows at once instead of passing.
const unsupported = (what) => () => {
  throw new Error(`zod stand-in: ${what} isn't covered (webui/api/calcom/shims/zod.mjs)`);
};

function schema(check, transforms = []) {
  const run = (value) => transforms.reduce((v, fn) => fn(v), check(value));
  return {
    transform: (fn) => schema(check, [...transforms, fn]),
    parse: run,
    safeParse: (value) => {
      try {
        return { success: true, data: run(value) };
      } catch (error) {
        return { success: false, error };
      }
    },
  };
}

export const z = new Proxy({
  string: () => schema((value) => {
    if (typeof value !== 'string') throw new TypeError('Expected string');
    return value;
  }),
}, { get: (target, name) => (name in target ? target[name] : unsupported(`z.${String(name)}`)) });

export default z;
