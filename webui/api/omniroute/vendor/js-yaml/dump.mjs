// GENERATED from components/js-yaml/src/dump.ts (https://github.com/nodeca/js-yaml at 494400bd45ca, MIT)
// by webui/scripts/gen_omniroute.mjs, which only erases the TypeScript types and points the imports at the files here.
// Don't edit this file: change the original or the script, and run it again.
import { DUMP_SCHEMA,             } from './schema.mjs'
import { COLLECTION_STYLE } from './parser/events.mjs'
import { jsToAst } from './ast/from_js.mjs'
import { visit, VISIT_SKIP } from './ast/visit.mjs'
import {               } from './ast/nodes.mjs'
import {
  DEFAULT_PRESENTER_OPTIONS,
  present,

} from './ast/presenter.mjs'
import { pick } from './common/object.mjs'

/** @category Main */






























































const DEFAULT_DUMP_OPTIONS                        = {
  ...DEFAULT_PRESENTER_OPTIONS,
  schema: DUMP_SCHEMA,
  skipInvalid: false,
  noRefs: false,
  flowLevel: -1,
  sortKeys: false,
  transform: () => {}
}

function defaultCompareFn (a     , b     ) {
  const x = String(a)
  const y = String(b)

  if (x < y) return -1
  if (x > y) return 1
  return 0
}

/**
 * Serializes JS object as a YAML document. By default it can dump every
 * supported YAML type, so it throws an exception if you try to dump regexps or
 * functions. However, you can disable exceptions by setting the
 * {@link DumpOptions.skipInvalid} option to `true`.
 *
 * @category Main
 */
function dump (input     , options              = {}) {
  const opts = { ...DEFAULT_DUMP_OPTIONS, ...options }

  const documents = jsToAst(input, opts.schema, {
    noRefs: opts.noRefs,
    skipInvalid: opts.skipInvalid
  })

  // flowLevel: every node at this depth switches to flow; the presenter forces
  // everything below into flow too, so the walk stops there.
  if (opts.flowLevel >= 0) {
    visit(documents, (node, ctx) => {
      if (ctx.depth < opts.flowLevel) return
      if (node.kind === 'sequence' || node.kind === 'mapping') {
        node.style = COLLECTION_STYLE.FLOW
      }
      return VISIT_SKIP
    })
  }

  if (opts.sortKeys) {
    const compareFn = opts.sortKeys === true ? defaultCompareFn : opts.sortKeys

    visit(documents, node => {
    if (node.kind !== 'mapping') return

    node.items.sort((a, b) => compareFn(
      a.key.kind === 'scalar' ? a.key.value : '',
      b.key.kind === 'scalar' ? b.key.value : ''
    ))
  })
  }

  opts.transform(documents)

  const PRESENTER_OPT_KEYS = Object.keys(DEFAULT_PRESENTER_OPTIONS)


  return present(documents, { ...pick(opts, PRESENTER_OPT_KEYS), schema: opts.schema })
}

export {
  dump,


}
