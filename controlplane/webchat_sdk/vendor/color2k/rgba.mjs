// GENERATED from components/color2k/src/rgba.ts (ricokahler/color2k v2.0.3, at 85fc150957ed, MIT)
// by webui/scripts/gen_chatwoot.mjs, which only erases the TypeScript types and adds the file endings to its imports.
// Don't edit this file: change the original or the script, and run it again.
import guard from './guard.mjs';

/**
 * Takes in rgba parts and returns an rgba string
 *
 * @param red The amount of red in the red channel, given in a number between 0 and 255 inclusive
 * @param green The amount of green in the red channel, given in a number between 0 and 255 inclusive
 * @param blue The amount of blue in the red channel, given in a number between 0 and 255 inclusive
 * @param alpha Percentage of opacity, given as a decimal between 0 and 1
 */
function rgba(red        , green        , blue        , alpha        )         {
  return `rgba(${guard(0, 255, red).toFixed()}, ${guard(
    0,
    255,
    green
  ).toFixed()}, ${guard(0, 255, blue).toFixed()}, ${parseFloat(
    guard(0, 1, alpha).toFixed(3)
  )})`;
}

export default rgba;
