// GENERATED from components/js-yaml/src/tag/sequence/omap.ts (https://github.com/nodeca/js-yaml at 494400bd45ca, MIT)
// by webui/scripts/gen_omniroute.mjs, which only erases the TypeScript types and points the imports at the files here.
// Don't edit this file: change the original or the script, and run it again.
import { defineSequenceTag } from '../../tag.mjs'
import { isPlainObject } from '../../common/object.mjs'

/**
 * Provided only for YAML 1.1 compatibility and supported by the loader only.
 * JavaScript has no dedicated class to represent this type, so it cannot be
 * identified and dumped.
 *
 * ```yaml
 * !!omap
 *   - one: 1
 *   - two: 2
 * ```
 *
 * is loaded as
 *
 * ```javascript
 * [
 *   { one: 1 },
 *   { two: 2 }
 * ]
 * ```
 *
 * @category Tags
 */
const omapTag = defineSequenceTag('tag:yaml.org,2002:omap', {
  create: ()                                          => ({ list: [], seen: new Set() }),
  addItem: (carrier, item) => {
    let key

    if (item instanceof Map) {
      if (item.size !== 1) return 'cannot resolve an ordered map item'
      key = item.keys().next().value
    } else if (isPlainObject(item)) {
      const itemKeys = Object.keys(item                           )
      if (itemKeys.length !== 1) return 'cannot resolve an ordered map item'
      key = itemKeys[0]
    } else {
      return 'cannot resolve an ordered map item'
    }

    if (carrier.seen.has(key)) return 'duplicate key in ordered map'
    carrier.seen.add(key)
    carrier.list.push(item)
    return ''
  },
  finalize: (carrier)            => carrier.list,
  identify: () => false
})

export { omapTag }
