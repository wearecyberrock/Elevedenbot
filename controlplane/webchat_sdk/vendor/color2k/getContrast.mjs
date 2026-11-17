// GENERATED from components/color2k/src/getContrast.ts (ricokahler/color2k v2.0.3, at 85fc150957ed, MIT)
// by webui/scripts/gen_chatwoot.mjs, which only erases the TypeScript types and adds the file endings to its imports.
// Don't edit this file: change the original or the script, and run it again.
// taken from:
// https://github.com/styled-components/polished/blob/0764c982551b487469043acb56281b0358b3107b/src/color/getContrast.js
import getLuminance from './getLuminance.mjs';

/**
 * Returns the contrast ratio between two colors based on
 * [W3's recommended equation for calculating contrast](http://www.w3.org/TR/WCAG20/#contrast-ratiodef).
 */
function getContrast(color1        , color2        )         {
  const luminance1 = getLuminance(color1);
  const luminance2 = getLuminance(color2);

  return luminance1 > luminance2
    ? (luminance1 + 0.05) / (luminance2 + 0.05)
    : (luminance2 + 0.05) / (luminance1 + 0.05);
}

export default getContrast;
