// GENERATED from components/js-yaml/src/common/exception.ts (https://github.com/nodeca/js-yaml at 494400bd45ca, MIT)
// by webui/scripts/gen_omniroute.mjs, which only erases the TypeScript types and points the imports at the files here.
// Don't edit this file: change the original or the script, and run it again.
import makeSnippet, {                  } from './snippet.mjs'

// YAML error class. http://stackoverflow.com/questions/8458984
//
function formatError (exception               , compact          ) {
  let where = ''

  if (!exception.mark) return exception.reason

  if (exception.mark.name) {
    where += `in "${exception.mark.name}" `
  }

  where += `(${exception.mark.line + 1}:${exception.mark.column + 1})`

  if (!compact && exception.mark.snippet) {
    where += `\n\n${exception.mark.snippet}`
  }

  return `${exception.reason} ${where}`
}

/**
 * A YAML error. Unlike an ordinary `Error`, it adds a source snippet showing
 * the location of the problem to the error message, when available.
 *
 * @category Main
 */
class YAMLException extends Error {
  reason
  mark

  /**
   * Optional `mark` contains source snippet data. Usually, use
   * {@link YAMLException.throwAt} instead of passing it directly.
   */
  constructor (reason        , mark              ) {
    super()

    this.name = 'YAMLException'
    this.reason = reason
    this.mark = mark
    this.message = formatError(this, false)

    // Guard for ancient browsers
    if (Error.captureStackTrace) {
      // Include stack trace in error object,
      Error.captureStackTrace(this, this.constructor)
    }
  }

  /**
   * Returns the formatted error, omitting the source snippet in compact mode.
   */
  toString (compact          ) {
    return `${this.name}: ${formatError(this, compact)}`
  }

  /**
   * Builds a YAMLException with a source snippet and throws it. `source` is
   * the raw input text; `position` is an offset into it.
   */
  static throwAt (source        , position        , message        , filename = '')        {
    let line = 0
    let lineStart = 0

    for (let index = 0; index < position; index++) {
      const ch = source.charCodeAt(index)

      if (ch === 0x0A/* LF */) {
        line++
        lineStart = index + 1
      } else if (ch === 0x0D/* CR */) {
        line++
        if (source.charCodeAt(index + 1) === 0x0A/* LF */) index++
        lineStart = index + 1
      }
    }

    const mark              = {
      name: filename,
      buffer: source,
      position,
      line,
      column: position - lineStart
    }

    mark.snippet = makeSnippet(mark)
    throw new YAMLException(message, mark)
  }
}

export { YAMLException }
