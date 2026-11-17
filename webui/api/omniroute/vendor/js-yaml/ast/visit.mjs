// GENERATED from components/js-yaml/src/ast/visit.ts (https://github.com/nodeca/js-yaml at 494400bd45ca, MIT)
// by webui/scripts/gen_omniroute.mjs, which only erases the TypeScript types and points the imports at the files here.
// Don't edit this file: change the original or the script, and run it again.
// Depth-first AST traversal. Mirrors the `kind` walk of the presenter and the
// `from_*` builders, but stays read-oriented: nodes are plain objects, so a
// visitor mutates them in place. Control signals let it prune or stop the walk.

import {


} from './nodes.mjs'

// Returned by a visitor to control the walk; anything else (incl. `undefined`)
// descends as usual.
/**
 * Return from a visitor to stop the whole traversal.
 *
 * @category AST
 */
const VISIT_BREAK = Symbol('visit:break')

/**
 * Return from a visitor to skip the current node's children.
 *
 * @category AST
 */
const VISIT_SKIP = Symbol('visit:skip')

/** @inline */


/**
 * Traversal-derived position of the current node. Kept off the node itself: a
 * node may sit in several places (alias/dedup reuse), so depth/role belong to
 * the walk, not the node. {@link VisitContext.parent} `kind` +
 * {@link VisitContext.isKey} pin the exact slot.
 *
 * @category AST
 */











/** @category AST */


// Returns `true` once `VISIT_BREAK` was seen, so callers can unwind the walk.
function visitNode (node      , visitor         , ctx              )          {
  const control = visitor(node, ctx)
  if (control === VISIT_BREAK) return true
  if (control === VISIT_SKIP) return false

  const depth = ctx.depth + 1

  switch (node.kind) {
    case 'sequence':
      for (const item of node.items) {
        if (visitNode(item, visitor, { depth, parent: node, isKey: false })) return true
      }
      break
    case 'mapping':
      for (const { key, value } of node.items) {
        if (visitNode(key, visitor, { depth, parent: node, isKey: true })) return true
        if (visitNode(value, visitor, { depth, parent: node, isKey: false })) return true
      }
      break
  }

  return false
}

/**
 * Walk every node in the documents, calling {@link Visitor} once per
 * node (pre-order).
 *
 * @category AST
 */
function visit (documents            , visitor         )       {
  for (const doc of documents) {
    if (doc.contents && visitNode(doc.contents, visitor, { depth: 0, parent: null, isKey: false })) return
  }
}

export {
  visit,
  VISIT_BREAK,
  VISIT_SKIP,


}
