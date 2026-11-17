// GENERATED from components/color2k/src/toHex.ts (ricokahler/color2k v2.0.3, at 85fc150957ed, MIT)
// by webui/scripts/gen_chatwoot.mjs, which only erases the TypeScript types and adds the file endings to its imports.
// Don't edit this file: change the original or the script, and run it again.
import parseToRgba from './parseToRgba.mjs';
import guard from './guard.mjs';

/**
 * Takes in any color and returns it as a hex code.
 */
function toHex(color        )         {
  const [r, g, b, a] = parseToRgba(color);

  let hex = (x        ) => {
    const h = guard(0, 255, x).toString(16);
    // NOTE: padStart could be used here but it breaks Node 6 compat
    // https://github.com/ricokahler/color2k/issues/351
    return h.length === 1 ? `0${h}` : h;
  };

  return `#${hex(r)}${hex(g)}${hex(b)}${a < 1 ? hex(Math.round(a * 255)) : ''}`;
}

export default toHex;
