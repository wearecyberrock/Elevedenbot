// GENERATED from components/js-yaml/src/parser/events.ts (https://github.com/nodeca/js-yaml at 494400bd45ca, MIT)
// by webui/scripts/gen_omniroute.mjs, which only erases the TypeScript types and points the imports at the files here.
// Don't edit this file: change the original or the script, and run it again.
/** @category Events */
const EVENT_ID = {
  DOCUMENT: 1,
  SEQUENCE: 2,
  MAPPING: 3,
  SCALAR: 4,
  ALIAS: 5,
  POP: 6
}

/** @category Events */


/** @category Nodes */
const SCALAR_STYLE = {
  PLAIN: 1,
  SINGLE_QUOTED: 2,
  DOUBLE_QUOTED: 3,
  LITERAL_BLOCK: 4,
  FOLDED_BLOCK: 5
}

/** @category Nodes */


/** @category Nodes */
const COLLECTION_STYLE = {
  BLOCK: 1,
  FLOW: 2
}

/** @category Nodes */


/** @category Nodes */
const CHOMPING_MODE = {
  CLIP: 1,
  STRIP: 2,
  KEEP: 3
}

/** @category Nodes */


/** @category Events */






/** @category Events */







/** @category Events */










/** @category Events */










/**
 * A scalar whose decoded value can be read with {@link getScalarValue}.
 *
 * @category Events
 */














/** @category Events */






/**
 * Closes the most recently opened document, sequence, or mapping.
 *
 * @category Events
 */




/**
 * Source ranges are zero-based and end-exclusive; `-1` means absent.
 *
 * @category Events
 */








export {
  EVENT_ID,
  SCALAR_STYLE,
  COLLECTION_STYLE,
  CHOMPING_MODE,















}
