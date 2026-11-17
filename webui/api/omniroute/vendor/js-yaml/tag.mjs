// GENERATED from components/js-yaml/src/tag.ts (https://github.com/nodeca/js-yaml at 494400bd45ca, MIT)
// by webui/scripts/gen_omniroute.mjs, which only erases the TypeScript types and points the imports at the files here.
// Don't edit this file: change the original or the script, and run it again.
/**
 * Returned by a scalar resolver when the source does not match its tag.
 *
 * @category Tags
 */
const NOT_RESOLVED                = Symbol('NOT_RESOLVED')

/**
 * Options for {@link defineScalarTag}.
 *
 * @category Tags
 */












































/**
 * Normalized scalar tag returned by {@link defineScalarTag}.
 *
 * @category Tags
 */








/**
 * Options for {@link defineSequenceTag}.
 *
 * @category Tags
 */





























/**
 * Normalized sequence tag returned by {@link defineSequenceTag}.
 *
 * @category Tags
 */














/**
 * Options for {@link defineMappingTag}.
 *
 * @category Tags
 */










































/**
 * Normalized mapping tag returned by {@link defineMappingTag}.
 *
 * @category Tags
 */














/**
 * Any normalized tag definition accepted by {@link Schema}.
 *
 * @category Tags
 */





/**
 * Create a normalized scalar tag definition.
 *
 * @category Tags
 */
function defineScalarTag         (tagName        , options                          )                              {
  return {
    tagName,
    nodeKind: 'scalar',
    implicit: options.implicit ?? false,
    matchByTagPrefix: options.matchByTagPrefix ?? false,
    implicitFirstChars: options.implicitFirstChars ?? null,
    resolve: options.resolve,
    identify: options.identify,
    represent: options.represent ?? (data => String(data)),
    representTagName: options.representTagName ?? (() => tagName)
  }
}

/**
 * Create a normalized sequence tag definition.
 *
 * @category Tags
 */
function defineSequenceTag                            (tagName        , options                                     )                                         {
  const carrierIsResult = options.finalize === undefined

  return {
    tagName,
    nodeKind: 'sequence',
    implicit: false,
    matchByTagPrefix: options.matchByTagPrefix ?? false,
    create: options.create,
    addItem: options.addItem,
    finalize: options.finalize ?? (carrier => carrier                     ),
    carrierIsResult,
    identify: options.identify,
    represent: options.represent ?? (data => data                      ),
    representTagName: options.representTagName ?? (() => tagName)
  }
}

/**
 * Create a normalized mapping tag definition.
 *
 * @category Tags
 */
function defineMappingTag                            (tagName        , options                                    )                                        {
  const carrierIsResult = options.finalize === undefined

  return {
    tagName,
    nodeKind: 'mapping',
    implicit: false,
    matchByTagPrefix: options.matchByTagPrefix ?? false,
    create: options.create,
    addPair: options.addPair,
    has: options.has,
    keys: options.keys,
    get: options.get,
    finalize: options.finalize ?? (carrier => carrier                     ),
    carrierIsResult,
    identify: options.identify,
    represent: options.represent ?? (data => data                         ),
    representTagName: options.representTagName ?? (() => tagName)
  }
}

export {
  NOT_RESOLVED,
  defineScalarTag,
  defineSequenceTag,
  defineMappingTag,








}
