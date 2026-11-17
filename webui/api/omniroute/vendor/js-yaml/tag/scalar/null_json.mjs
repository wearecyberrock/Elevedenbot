// GENERATED from components/js-yaml/src/tag/scalar/null_json.ts (https://github.com/nodeca/js-yaml at 494400bd45ca, MIT)
// by webui/scripts/gen_omniroute.mjs, which only erases the TypeScript types and points the imports at the files here.
// Don't edit this file: change the original or the script, and run it again.
import { defineScalarTag, NOT_RESOLVED } from '../../tag.mjs'

/** @category Tags */
const nullJsonTag = defineScalarTag('tag:yaml.org,2002:null', {
  implicit: true,
  // Superset of source.charAt(0) over all matched inputs: null.
  implicitFirstChars: ['n'],
  resolve: (source, isExplicit) => {
    if (source === 'null' || (isExplicit && source === '')) return null

    return NOT_RESOLVED
  },
  identify: (object) => object === null,
  represent: () => 'null'
})

export { nullJsonTag }
