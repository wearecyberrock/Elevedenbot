// GENERATED from components/js-yaml/src/parser/constructor.ts (https://github.com/nodeca/js-yaml at 494400bd45ca, MIT)
// by webui/scripts/gen_omniroute.mjs, which only erases the TypeScript types and points the imports at the files here.
// Don't edit this file: change the original or the script, and run it again.
import {
  EVENT_ID,
  SCALAR_STYLE,





} from './events.mjs'
import { getScalarValue } from './parser_scalar.mjs'
import { CORE_SCHEMA,             } from '../schema.mjs'
import {
  NOT_RESOLVED,



} from '../tag.mjs'
import { YAMLException } from '../common/exception.mjs'
import { tagNameFull } from '../common/tagname.mjs'

const NO_RANGE = -1

const MERGE_TAG_NAME = 'tag:yaml.org,2002:merge'
















































/** @category Events */






































// `source` is input data, not config — so it has no default here.
const DEFAULT_CONSTRUCTOR_OPTIONS                                               = {
  filename: '',
  schema: CORE_SCHEMA,
  json: false,
  maxTotalMergeKeys: 10000,
  maxAliases: -1
}
















function eventPosition (event       ) {
  if ('tagStart' in event && event.tagStart !== NO_RANGE) return event.tagStart
  if ('anchorStart' in event && event.anchorStart !== NO_RANGE) return event.anchorStart
  if ('valueStart' in event && event.valueStart !== NO_RANGE) return event.valueStart
  if ('start' in event) return event.start
  return 0
}

function throwError (state                  , message        )        {
  YAMLException.throwAt(state.source, state.position, message, state.filename)
}

function finalizeCollection (
  state                  ,
  position        ,
  tag                                                                  ,
  carrier
) {
  try {
    return tag.finalize(carrier)
  } catch (error) {
    if (error instanceof YAMLException) throw error
    YAMLException.throwAt(
      state.source,
      position,
      error instanceof Error ? error.message : String(error),
      state.filename
    )
  }
}

function constructScalar (
  state                  ,
  event
)              {
  const source = getScalarValue(state.source, event)
  const rawTag = event.tagStart === NO_RANGE
    ? ''
    : state.source.slice(event.tagStart, event.tagEnd)
  const strTag = state.schema.defaultScalarTag

  if (rawTag !== '') {
    if (rawTag === '!') return { value: source, tag: strTag }

    const tagName = tagNameFull(rawTag, state.tagHandlers)
    const scalarTag = state.schema.lookupScalarTag(tagName)

    if (scalarTag) {
      const result = scalarTag.resolve(source, true, tagName)

      if (result === NOT_RESOLVED) {
        throwError(state, `cannot resolve a node with !<${tagName}> explicit tag`)
      }

      return { value: result, tag: scalarTag }
    }

    // An empty node carrying a collection tag (e.g. `!!map`, `!!seq`) is emitted
    // by the parser as a scalar event, since there is no collection syntax to key
    // off. Resolve it here by the explicit tag's kind into an empty collection.
    const collectionTagDef =
      state.schema.lookupMappingTag(tagName) ??
      state.schema.lookupSequenceTag(tagName)

    if (collectionTagDef) {
      if (source !== '') {
        throwError(state, `cannot resolve a node with !<${tagName}> explicit tag`)
      }

      const carrier = collectionTagDef.create(tagName)
      const value = collectionTagDef.carrierIsResult
        ? carrier
        : finalizeCollection(state, state.position, collectionTagDef, carrier)
      return { value, tag: collectionTagDef }
    }

    throwError(state, `unknown scalar tag !<${tagName}>`)
  }

  if (event.style === SCALAR_STYLE.PLAIN) {
    return state.schema.resolveImplicitScalarTag(source)
  }

  return { value: strTag.resolve(source, false, strTag.tagName), tag: strTag }
}

function collectionTagName (
  state                  ,
  event                              ,
  defaultTagName
) {
  const rawTag = event.tagStart === NO_RANGE
    ? ''
    : state.source.slice(event.tagStart, event.tagEnd)
  const tagName = rawTag === '' || rawTag === '!'
    ? defaultTagName
    : tagNameFull(rawTag, state.tagHandlers)

  return tagName
}

// A merge source must be a mapping; every mapping tag exposes the read side.
function isMappingTag (tag        )                                        {
  return tag.nodeKind === 'mapping'
}

function chargeMergeWork (state                  ) {
  state.totalMergeKeys++

  if (state.maxTotalMergeKeys !== -1 && state.totalMergeKeys > state.maxTotalMergeKeys) {
    throwError(state, `merge keys exceeded maxTotalMergeKeys (${state.maxTotalMergeKeys})`)
  }
}

// Fold the keys of one mapping source into the target frame, honoring merge
// precedence: an already-present key (explicit or from an earlier source) wins.
function mergeKeys (state                  , frame              , source         , sourceTag                                ) {
  // Count the source mapping itself to bound sequences of empty mappings.
  chargeMergeWork(state)

  for (const sourceKey of sourceTag.keys(source)) {
    chargeMergeWork(state)

    if (frame.tag.has(frame.value, sourceKey)) continue

    const err = frame.tag.addPair(frame.value, sourceKey, sourceTag.get(source, sourceKey))
    if (err) throwError(state, err)

    frame.overridable ??= new Set()
    frame.overridable.add(sourceKey)
  }
}

// The value of a `<<` key: either a mapping (fold its keys) or a sequence of
// mappings (fold each). Sequence elements arrive as bare values, so the tag each
// was built with comes from `nodeTags`; a miss means it is not a mapping (a
// scalar, a nested sequence, or a value some sequence tag synthesized itself).
function mergeSource (state                  , frame              , source         , sourceTag        ) {
  state.position = frame.keyPosition

  if (isMappingTag(sourceTag)) {
    mergeKeys(state, frame, source, sourceTag)
  } else if (sourceTag.nodeKind === 'sequence' && Array.isArray(source)) {
    // The current merge budget is sufficient; this hard cap only further limits
    // the attack vector, so there is no reason to expose it as a public option.
    if (source.length > 100) {
      throwError(state, 'abnormal merge sequence size')
    }

    for (const element of source) {
      const elementTag = state.nodeTags.get(element)
      if (!elementTag) {
        throwError(state, 'cannot merge mappings; the provided source object is unacceptable')
      }
      mergeKeys(state, frame, element, elementTag)
    }
  } else {
    throwError(state, 'cannot merge mappings; the provided source object is unacceptable')
  }
}

function addMappingValue (state                  , frame              , key         , value         , tag        ) {
  state.position = frame.keyPosition

  // `<<` is intercepted before dedup, so a repeated merge key is allowed.
  if (frame.keyIsMerge) {
    mergeSource(state, frame, value, tag)
    return
  }

  if (!state.json && frame.tag.has(frame.value, key) && !frame.overridable?.has(key)) {
    throwError(state, 'duplicated mapping key')
  }

  const err = frame.tag.addPair(frame.value, key, value)
  if (err) throwError(state, err)
  frame.overridable?.delete(key)
}

function addValue (state                  , value         , tag        ) {
  const frame = state.frames[state.frames.length - 1]

  if (frame.kind === 'document') {
    frame.value = value
    frame.hasValue = true
  } else if (frame.kind === 'sequence') {
    // Any element may later be folded in by a `<<` merge, which by then has no
    // way to tell what built it.
    if (isMappingTag(tag)) state.nodeTags.set(value, tag)
    const err = frame.tag.addItem(frame.value, value, frame.index++)
    if (err) throwError(state, err)
  } else if (frame.hasKey) {
    const key = frame.key
    frame.key = undefined
    frame.hasKey = false
    addMappingValue(state, frame, key, value, tag)
  } else {
    frame.key = value
    frame.keyPosition = state.position
    frame.hasKey = true
    frame.keyIsMerge = tag.tagName === MERGE_TAG_NAME
  }
}

function storeAnchor (
  state                  ,
  event                                            ,
  value         ,
  tag        ,
  isValueFinal
)                {
  if (event.anchorStart !== NO_RANGE) {
    const anchor = {
      value,
      tag,
      isValueFinal
    }
    state.anchors.set(state.source.slice(event.anchorStart, event.anchorEnd), anchor)
    return anchor
  }

  return null
}

/**
 * Constructs JavaScript documents directly from parser events, without an
 * intermediate AST.
 *
 * @category Events
 */
function constructFromEvents (events         , options                    )            {
  const state                   = {
    ...DEFAULT_CONSTRUCTOR_OPTIONS,
    ...options,
    events,
    documents: [],
    eventIndex: 0,
    position: 0,
    frames: [],
    anchors: new Map(),
    nodeTags: new Map(),
    tagHandlers: Object.create(null),
    totalMergeKeys: 0,
    aliasCount: 0
  }

  while (state.eventIndex < state.events.length) {
    const event = state.events[state.eventIndex++]
    state.position = eventPosition(event)

    switch (event.type) {
      case EVENT_ID.DOCUMENT:
        state.anchors = new Map()
        state.nodeTags = new Map()
        state.aliasCount = 0
        state.tagHandlers = Object.create(null)
        for (const directive of event.directives) {
          if (directive.kind === 'tag') state.tagHandlers[directive.handle] = directive.prefix
        }
        state.frames.push({ kind: 'document', position: state.position, value: undefined, hasValue: false })
        break

      case EVENT_ID.SCALAR: {
        const { value, tag } = constructScalar(state, event)
        storeAnchor(state, event, value, tag, true)
        addValue(state, value, tag)
        break
      }

      case EVENT_ID.SEQUENCE: {
        const tagName = collectionTagName(state, event, 'tag:yaml.org,2002:seq')
        const tag = state.schema.lookupSequenceTag(tagName)
        if (!tag) throwError(state, `unknown sequence tag !<${tagName}>`)

        const value = tag.create(tagName)
        const anchor = storeAnchor(state, event, value, tag, tag.carrierIsResult)

        state.frames.push({
          kind: 'sequence', position: state.position, value, tag, anchor, index: 0
        })
        break
      }

      case EVENT_ID.MAPPING: {
        const tagName = collectionTagName(state, event, 'tag:yaml.org,2002:map')
        const tag = state.schema.lookupMappingTag(tagName)
        if (!tag) throwError(state, `unknown mapping tag !<${tagName}>`)

        const value = tag.create(tagName)
        const anchor = storeAnchor(state, event, value, tag, tag.carrierIsResult)
        state.frames.push({
          kind: 'mapping',
          position: state.position,
          value,
          tag,
          anchor,
          key: undefined,
          keyPosition: state.position,
          hasKey: false,
          keyIsMerge: false,
          overridable: null
        })
        break
      }

      case EVENT_ID.ALIAS: {
        if (state.maxAliases !== -1 && ++state.aliasCount > state.maxAliases) {
          throwError(state, `aliases exceeded maxAliases (${state.maxAliases})`)
        }

        const name = state.source.slice(event.anchorStart, event.anchorEnd)
        const anchor = state.anchors.get(name)
        if (!anchor) {
          throwError(state, `unidentified alias "${name}"`)
        }
        if (!anchor.isValueFinal) {
          throwError(state, `recursive alias "${name}" is not supported for tag ${anchor.tag.tagName} because it uses finalize()`)
        }
        addValue(state, anchor.value, anchor.tag)
        break
      }

      case EVENT_ID.POP: {
        const frame = state.frames.pop()

        if (frame.kind === 'mapping' && frame.hasKey) {
          state.position = frame.keyPosition
          throwError(state, 'incomplete mapping pair in event stream')
        }

        if (frame.kind === 'document') {
          state.documents.push(frame.value)
        } else {
          const value = frame.tag.carrierIsResult
            ? frame.value
            : finalizeCollection(state, frame.position, frame.tag, frame.value)
          if (frame.anchor) {
            frame.anchor.value = value
            frame.anchor.isValueFinal = true
          }
          addValue(state, value, frame.tag)
        }
        break
      }
    }
  }

  return state.documents
}

export {
  constructFromEvents,
  DEFAULT_CONSTRUCTOR_OPTIONS,

}
