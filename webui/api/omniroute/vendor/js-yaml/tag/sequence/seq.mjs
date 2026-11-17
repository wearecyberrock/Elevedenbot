// GENERATED from components/js-yaml/src/tag/sequence/seq.ts (https://github.com/nodeca/js-yaml at 494400bd45ca, MIT)
// by webui/scripts/gen_omniroute.mjs, which only erases the TypeScript types and points the imports at the files here.
// Don't edit this file: change the original or the script, and run it again.
import { defineSequenceTag } from '../../tag.mjs'

/** @category Tags */
const seqTag = defineSequenceTag('tag:yaml.org,2002:seq', {
  create: () => []             ,
  addItem: (container, item) => {
    container.push(item)
  },
  identify: Array.isArray
})

export { seqTag }
