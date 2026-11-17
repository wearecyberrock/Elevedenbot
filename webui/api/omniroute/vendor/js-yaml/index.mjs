// GENERATED from components/js-yaml/src/index.ts (https://github.com/nodeca/js-yaml at 494400bd45ca, MIT)
// by webui/scripts/gen_omniroute.mjs, which only erases the TypeScript types and points the imports at the files here.
// Don't edit this file: change the original or the script, and run it again.
export {
  Schema,
  FAILSAFE_SCHEMA,
  JSON_SCHEMA,
  CORE_SCHEMA,
  YAML11_SCHEMA,
  DUMP_SCHEMA
} from './schema.mjs'

export {
  NOT_RESOLVED,
  defineScalarTag,
  defineSequenceTag,
  defineMappingTag,







} from './tag.mjs'

export { strTag } from './tag/scalar/str.mjs'
export { nullCoreTag } from './tag/scalar/null_core.mjs'
export { nullJsonTag } from './tag/scalar/null_json.mjs'
export { nullYaml11Tag } from './tag/scalar/null_yaml11.mjs'
export { boolCoreTag } from './tag/scalar/bool_core.mjs'
export { boolJsonTag } from './tag/scalar/bool_json.mjs'
export { boolYaml11Tag } from './tag/scalar/bool_yaml11.mjs'
export { intCoreTag } from './tag/scalar/int_core.mjs'
export { intJsonTag } from './tag/scalar/int_json.mjs'
export { intYaml11Tag } from './tag/scalar/int_yaml11.mjs'
export { floatCoreTag } from './tag/scalar/float_core.mjs'
export { floatJsonTag } from './tag/scalar/float_json.mjs'
export { floatYaml11Tag } from './tag/scalar/float_yaml11.mjs'
export { mergeTag } from './tag/scalar/merge.mjs'
export { binaryTag } from './tag/scalar/binary.mjs'
export { timestampTag } from './tag/scalar/timestamp.mjs'

export { seqTag } from './tag/sequence/seq.mjs'
export { omapTag } from './tag/sequence/omap.mjs'
export { pairsTag } from './tag/sequence/pairs.mjs'

export { mapTag } from './tag/mapping/map.mjs'
export { realMapTag } from './tag/mapping/real_map.mjs'
export { legacyMapTag } from './tag/mapping/legacy_map.mjs'
export { setTag } from './tag/mapping/set.mjs'

export { load, loadAll,                  } from './load.mjs'
export { dump,                  } from './dump.mjs'
export { YAMLException } from './common/exception.mjs'

export {
  EVENT_ID,
  SCALAR_STYLE,
  COLLECTION_STYLE,
  CHOMPING_MODE,













} from './parser/events.mjs'

export {
  parseEvents,

} from './parser/parser.mjs'

export { getScalarValue } from './parser/parser_scalar.mjs'

export {
  constructFromEvents,

} from './parser/constructor.mjs'

export { eventsToAst,                        } from './ast/from_events.mjs'
export { jsToAst,                    } from './ast/from_js.mjs'
export { present,                       } from './ast/presenter.mjs'
export {                                         } from './ast/scalar_styler.mjs'
export { DEFAULT_SCALAR_STYLE_RULES } from './ast/styler_defaults.mjs'

export {
  visit,
  VISIT_BREAK,
  VISIT_SKIP,


} from './ast/visit.mjs'

export {







} from './ast/nodes.mjs'

// Deprecated compatibility exports

import { EVENT_ID, SCALAR_STYLE, COLLECTION_STYLE, CHOMPING_MODE } from './parser/events.mjs'

/** @deprecated Use `EVENT_ID.DOCUMENT` instead. @internal */
export const EVENT_DOCUMENT = EVENT_ID.DOCUMENT
/** @deprecated Use `EVENT_ID.SEQUENCE` instead. @internal */
export const EVENT_SEQUENCE = EVENT_ID.SEQUENCE
/** @deprecated Use `EVENT_ID.MAPPING` instead. @internal */
export const EVENT_MAPPING = EVENT_ID.MAPPING
/** @deprecated Use `EVENT_ID.SCALAR` instead. @internal */
export const EVENT_SCALAR = EVENT_ID.SCALAR
/** @deprecated Use `EVENT_ID.ALIAS` instead. @internal */
export const EVENT_ALIAS = EVENT_ID.ALIAS
/** @deprecated Use `EVENT_ID.POP` instead. @internal */
export const EVENT_POP = EVENT_ID.POP
/** @deprecated Use `SCALAR_STYLE.PLAIN` instead. @internal */
export const SCALAR_STYLE_PLAIN = SCALAR_STYLE.PLAIN
/** @deprecated Use `SCALAR_STYLE.SINGLE_QUOTED` instead. @internal */
export const SCALAR_STYLE_SINGLE_QUOTED = SCALAR_STYLE.SINGLE_QUOTED
/** @deprecated Use `SCALAR_STYLE.DOUBLE_QUOTED` instead. @internal */
export const SCALAR_STYLE_DOUBLE_QUOTED = SCALAR_STYLE.DOUBLE_QUOTED
/** @deprecated Use `SCALAR_STYLE.LITERAL_BLOCK` instead. @internal */
export const SCALAR_STYLE_LITERAL_BLOCK = SCALAR_STYLE.LITERAL_BLOCK
/** @deprecated Use `SCALAR_STYLE.FOLDED_BLOCK` instead. @internal */
export const SCALAR_STYLE_FOLDED_BLOCK = SCALAR_STYLE.FOLDED_BLOCK
/** @deprecated Use `COLLECTION_STYLE.BLOCK` instead. @internal */
export const COLLECTION_STYLE_BLOCK = COLLECTION_STYLE.BLOCK
/** @deprecated Use `COLLECTION_STYLE.FLOW` instead. @internal */
export const COLLECTION_STYLE_FLOW = COLLECTION_STYLE.FLOW
/** @deprecated Use `CHOMPING_MODE.CLIP` instead. @internal */
export const CHOMPING_CLIP = CHOMPING_MODE.CLIP
/** @deprecated Use `CHOMPING_MODE.STRIP` instead. @internal */
export const CHOMPING_STRIP = CHOMPING_MODE.STRIP
/** @deprecated Use `CHOMPING_MODE.KEEP` instead. @internal */
export const CHOMPING_KEEP = CHOMPING_MODE.KEEP
