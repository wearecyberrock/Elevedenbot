// GENERATED from components/js-yaml/src/common/tagname.ts (https://github.com/nodeca/js-yaml at 494400bd45ca, MIT)
// by webui/scripts/gen_omniroute.mjs, which only erases the TypeScript types and points the imports at the files here.
// Don't edit this file: change the original or the script, and run it again.
const DEFAULT_TAG_HANDLERS                                   = Object.assign(
  Object.create(null),
  {
    '!': '!',
    '!!': 'tag:yaml.org,2002:'
  }
)

function tagPercentEncode (source        ) {
  return encodeURI(source).replace(/!/g, '%21')
}

function tagNameFull (rawTag        , tagHandlers                                   ) {
  if (rawTag.startsWith('!<') && rawTag.endsWith('>')) {
    return decodeURIComponent(rawTag.slice(2, -1))
  }

  const handleEnd = rawTag.indexOf('!', 1)
  const handle = handleEnd === -1 ? '!' : rawTag.slice(0, handleEnd + 1)
  const prefix = tagHandlers?.[handle] ?? DEFAULT_TAG_HANDLERS[handle] ?? handle

  return decodeURIComponent(prefix) + decodeURIComponent(rawTag.slice(handle.length))
}

function tagNameShort (fullTag        ) {
  let tag = fullTag

  if (tag.charCodeAt(0) === 0x21) {
    tag = tag.slice(1)
    return `!${tagPercentEncode(tag)}`
  }

  if (tag.slice(0, 18) === 'tag:yaml.org,2002:') {
    return `!!${tagPercentEncode(tag.slice(18))}`
  }

  return `!<${tagPercentEncode(tag)}>`
}

export {
  tagNameFull,
  tagNameShort
}
