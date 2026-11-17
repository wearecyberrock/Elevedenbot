// GENERATED from components/color2k/src/mix.ts (ricokahler/color2k v2.0.3, at 85fc150957ed, MIT)
// by webui/scripts/gen_chatwoot.mjs, which only erases the TypeScript types and adds the file endings to its imports.
// Don't edit this file: change the original or the script, and run it again.
import parseToRgba from './parseToRgba.mjs';
import rgba from './rgba.mjs';

/**
 * Mixes two colors together. Taken from sass's implementation.
 */
function mix(color1        , color2        , weight        )         {
  const normalize = (n        , index        ) =>
    // 3rd index is alpha channel which is already normalized
    index === 3 ? n : n / 255;

  const [r1, g1, b1, a1] = parseToRgba(color1).map(normalize);
  const [r2, g2, b2, a2] = parseToRgba(color2).map(normalize);

  // The formula is copied from the original Sass implementation:
  // http://sass-lang.com/documentation/Sass/Script/Functions.html#mix-instance_method
  const alphaDelta = a2 - a1;
  const normalizedWeight = weight * 2 - 1;
  const combinedWeight =
    normalizedWeight * alphaDelta === -1
      ? normalizedWeight
      : normalizedWeight + alphaDelta / (1 + normalizedWeight * alphaDelta);
  const weight2 = (combinedWeight + 1) / 2;
  const weight1 = 1 - weight2;

  const r = (r1 * weight1 + r2 * weight2) * 255;
  const g = (g1 * weight1 + g2 * weight2) * 255;
  const b = (b1 * weight1 + b2 * weight2) * 255;
  const a = a2 * weight + a1 * (1 - weight);

  return rgba(r, g, b, a);
}

export default mix;
