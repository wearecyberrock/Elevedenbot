// GENERATED from components/color2k/src/getLuminance.ts (ricokahler/color2k v2.0.3, at 85fc150957ed, MIT)
// by webui/scripts/gen_chatwoot.mjs, which only erases the TypeScript types and adds the file endings to its imports.
// Don't edit this file: change the original or the script, and run it again.
import parseToRgba from './parseToRgba.mjs';
// taken from:
// https://github.com/styled-components/polished/blob/0764c982551b487469043acb56281b0358b3107b/src/color/getLuminance.js

/**
 * Returns a number (float) representing the luminance of a color.
 */
function getLuminance(color        )         {
  if (color === 'transparent') return 0;

  function f(x        ) {
    const channel = x / 255;
    return channel <= 0.04045
      ? channel / 12.92
      : Math.pow(((channel + 0.055) / 1.055), 2.4);
  }

  const [r, g, b] = parseToRgba(color);
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}

export default getLuminance;
