// GENERATED from components/js-yaml/src/tag/mapping/set.ts (https://github.com/nodeca/js-yaml at 494400bd45ca, MIT)
// by webui/scripts/gen_omniroute.mjs, which only erases the TypeScript types and points the imports at the files here.
// Don't edit this file: change the original or the script, and run it again.
import { defineMappingTag } from '../../tag.mjs'

/**
 * The YAML 1.1 `!!set` tag, represented as a JavaScript `Set`.
 *
 * @category Tags
 */
const setTag = defineMappingTag('tag:yaml.org,2002:set', {
  create: () => new Set         (),
  identify: (data) => data instanceof Set,
  represent: (data              ) => {
    const map = new Map               ()
    for (const key of data) map.set(key, null)
    return map
  },
  addPair: (container, key, value) => {
    if (value !== null) return 'cannot resolve a set item'
    container.add(key)
    return ''
  },
  has: (container, key) => container.has(key),
  keys: (container) => container.keys(),
  get: () => null
})

export { setTag }
