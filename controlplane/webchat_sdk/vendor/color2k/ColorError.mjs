// GENERATED from components/color2k/src/ColorError.ts (ricokahler/color2k v2.0.3, at 85fc150957ed, MIT)
// by webui/scripts/gen_chatwoot.mjs, which only erases the TypeScript types and adds the file endings to its imports.
// Don't edit this file: change the original or the script, and run it again.
class ColorError extends Error {
  constructor(color        ) {
    super(`Failed to parse color: "${color}"`);
  }
}

export default ColorError;
