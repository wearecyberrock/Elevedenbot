// GENERATED from components/js-yaml/src/tag/mapping/real_map.ts (https://github.com/nodeca/js-yaml at 494400bd45ca, MIT)
// by webui/scripts/gen_omniroute.mjs, which only erases the TypeScript types and points the imports at the files here.
// Don't edit this file: change the original or the script, and run it again.
import { defineMappingTag } from '../../tag.mjs'
import { isPlainObject } from '../../common/object.mjs'

/**
 * Recommended when non-string keys are actually needed. It uses native
 * JavaScript `Map` objects, so keys keep their constructed types instead of
 * being converted to strings.
 *
 * It is not the default to avoid widespread breaking changes in existing
 * projects. `Map` has a different access API and does not pass deep equality
 * checks against `{}`-based fixtures. Alongside the other changes in v5,
 * making it the default was considered too disruptive.
 *
 * If these differences are acceptable for your project, we recommend using
 * {@link realMapTag} to guarantee the absence of problems and side effects.
 *
 * @example
 * Enable {@link realMapTag}:
 *
 * ```javascript
 * import { load, CORE_SCHEMA, realMapTag } from 'js-yaml'
 *
 * try {
 *   load(data, { schema: CORE_SCHEMA.withTags(realMapTag) })
 * } catch (e) {
 *   console.error(e)
 * }
 * ```
 *
 * @category Tags
 */
const realMapTag = defineMappingTag('tag:yaml.org,2002:map', {
  create: () => new Map                  (),
  addPair: (container                       , key, value) => {
    container.set(key, value)
    return ''
  },
  has: (container                       , key) => container.has(key),
  keys: (container                       ) => container.keys(),
  get: (container                       , key) => container.get(key),
  // Dump side: handle both a real `Map` and a plain object, so this tag fully
  // replaces the default map representation when dumping too.
  identify: (data) => data instanceof Map || isPlainObject(data),
  // Dump side: the canonical mapping form is a `Map`. A real `Map` passes
  // through untouched (keys keep their type); a plain object is wrapped
  // shallowly. Lossless — nothing is stringified.
  represent: (data) => {
    if (data instanceof Map) return data
    const map = new Map                  ()
    const obj = data
    for (const key of Object.keys(obj)) map.set(key, obj[key])
    return map
  }
})

export { realMapTag }
