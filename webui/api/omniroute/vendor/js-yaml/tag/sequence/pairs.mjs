// GENERATED from components/js-yaml/src/tag/sequence/pairs.ts (https://github.com/nodeca/js-yaml at 494400bd45ca, MIT)
// by webui/scripts/gen_omniroute.mjs, which only erases the TypeScript types and points the imports at the files here.
// Don't edit this file: change the original or the script, and run it again.
import { defineSequenceTag } from '../../tag.mjs'

/**
 * Provided only for YAML 1.1 compatibility and supported by the loader only.
 * JavaScript has no dedicated class to represent this type, so it cannot be
 * identified and dumped.
 *
 * ```yaml
 * !!pairs
 *   - one: 1
 *   - two: 2
 * ```
 *
 * is loaded as
 *
 * ```javascript
 * [
 *   ['one', 1],
 *   ['two', 2]
 * ]
 * ```
 *
 * @category Tags
 */
const pairsTag = defineSequenceTag('tag:yaml.org,2002:pairs', {
  create: () => []                        ,
  addItem: (container, item) => {
    if (item instanceof Map) {
      if (item.size !== 1) return 'cannot resolve a pairs item'

      container.push(item.entries().next().value )
      return ''
    }

    if (Object.prototype.toString.call(item) !== '[object Object]') {
      return 'cannot resolve a pairs item'
    }

    const object = item
    const keys = Object.keys(object)

    if (keys.length !== 1) return 'cannot resolve a pairs item'

    container.push([keys[0], object[keys[0]]])
    return ''
  },
  identify: () => false
})

export { pairsTag }
