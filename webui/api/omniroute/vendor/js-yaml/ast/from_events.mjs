// GENERATED from components/js-yaml/src/ast/from_events.ts (https://github.com/nodeca/js-yaml at 494400bd45ca, MIT)
// by webui/scripts/gen_omniroute.mjs, which only erases the TypeScript types and points the imports at the files here.
// Don't edit this file: change the original or the script, and run it again.
// Parser events → AST. The second entry into the AST world (the first being
// `jsToAst`): instead of building JS values like the constructor, it mirrors the
// same document/sequence/mapping frame walk and emits `Node`s that keep the
// original styles, tags and anchors, so parsed YAML can be re-dumped faithfully.

import {
  EVENT_ID,
  SCALAR_STYLE,





} from '../parser/events.mjs'
import { getScalarValue } from '../parser/parser_scalar.mjs'
import {             } from '../schema.mjs'
import {






} from './nodes.mjs'

const NO_RANGE = -1



















/** @category AST */

















function eventPosition (event       ) {
  if ('tagStart' in event && event.tagStart !== NO_RANGE) return event.tagStart
  if ('anchorStart' in event && event.anchorStart !== NO_RANGE) return event.anchorStart
  if ('valueStart' in event && event.valueStart !== NO_RANGE) return event.valueStart
  if ('start' in event) return event.start
  return 0
}

function rawTag (state                 , event                                            ) {
  return event.tagStart === NO_RANGE
    ? ''
    : state.source.slice(event.tagStart, event.tagEnd)
}

function anchorName (state                 , event                                            ) {
  return event.anchorStart === NO_RANGE
    ? undefined
    : state.source.slice(event.anchorStart, event.anchorEnd)
}

function buildScalar (state                 , event             )             {
  const value = getScalarValue(state.source, event)
  const raw = rawTag(state, event)

  let tag
  let tagged = false
  if (raw !== '') {
    tagged = true
    tag = raw
  } else if (event.style === SCALAR_STYLE.PLAIN) {
    tag = state.schema.resolveImplicitScalarTag(value).tag.tagName
  } else {
    tag = state.schema.defaultScalarTag.tagName
  }

  return { kind: 'scalar', tag, tagged, style: event.style, anchor: anchorName(state, event), value }
}

function buildCollection (
  state                 ,
  event                              ,
  defaultTagName
)                                                                            {
  const raw = rawTag(state, event)

  let tag
  let tagged = false
  if (raw === '') {
    tag = defaultTagName
  } else {
    tag = raw
    tagged = true
  }

  return { tag, tagged, style: event.style, anchor: anchorName(state, event) }
}

function addNode (state                 , node      ) {
  const frame = state.frames[state.frames.length - 1]

  if (frame.kind === 'document') {
    frame.doc.contents = node
  } else if (frame.kind === 'sequence') {
    frame.node.items.push(node)
  } else if (frame.key) {
    frame.node.items.push({ key: frame.key, value: node })
    frame.key = null
  } else {
    frame.key = node
  }
}

/**
 * Builds an AST from parser events
 *
 * @category AST
 */
function eventsToAst (events         , options                   )             {
  const state                  = {
    source: options.source,
    schema: options.schema,
    eventIndex: 0,
    position: 0,
    frames: [],
    documents: []
  }

  while (state.eventIndex < events.length) {
    const event = events[state.eventIndex++]
    state.position = eventPosition(event)

    switch (event.type) {
      case EVENT_ID.DOCUMENT: {
        const doc           = {
          contents: null,
          explicitStart: event.explicitStart,
          explicitEnd: event.explicitEnd,
          directives: event.directives
        }
        state.frames.push({ kind: 'document', doc })
        break
      }

      case EVENT_ID.SCALAR:
        addNode(state, buildScalar(state, event))
        break

      case EVENT_ID.SEQUENCE: {
        const { tag, tagged, style, anchor } = buildCollection(state, event, 'tag:yaml.org,2002:seq')
        const node               = { kind: 'sequence', tag, tagged, style, anchor, items: [] }
        state.frames.push({ kind: 'sequence', node })
        break
      }

      case EVENT_ID.MAPPING: {
        const { tag, tagged, style, anchor } = buildCollection(state, event, 'tag:yaml.org,2002:map')
        const node              = { kind: 'mapping', tag, tagged, style, anchor, items: [] }
        state.frames.push({ kind: 'mapping', node, key: null })
        break
      }

      case EVENT_ID.ALIAS: {
        const name = state.source.slice(event.anchorStart, event.anchorEnd)
        const node            = { kind: 'alias', anchor: name }
        addNode(state, node)
        break
      }

      case EVENT_ID.POP: {
        const frame = state.frames.pop()
        if (frame.kind === 'mapping' && frame.key) {
          throw new Error('incomplete mapping pair in event stream')
        }
        if (frame.kind === 'document') {
          state.documents.push(frame.doc)
        } else {
          addNode(state, frame.node)
        }
        break
      }
    }
  }

  return state.documents
}

export {
  eventsToAst,

}
