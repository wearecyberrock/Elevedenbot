// GENERATED from components/js-yaml/src/tag/scalar/str.ts (https://github.com/nodeca/js-yaml at 494400bd45ca, MIT)
// by webui/scripts/gen_omniroute.mjs, which only erases the TypeScript types and points the imports at the files here.
// Don't edit this file: change the original or the script, and run it again.
import { defineScalarTag } from '../../tag.mjs'

/** @category Tags */
const strTag = defineScalarTag('tag:yaml.org,2002:str', {
  resolve: (source) => source,
  identify: (data) => typeof data === 'string'
})

export { strTag }
