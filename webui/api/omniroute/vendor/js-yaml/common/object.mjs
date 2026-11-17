// GENERATED from components/js-yaml/src/common/object.ts (https://github.com/nodeca/js-yaml at 494400bd45ca, MIT)
// by webui/scripts/gen_omniroute.mjs, which only erases the TypeScript types and points the imports at the files here.
// Don't edit this file: change the original or the script, and run it again.
function isPlainObject (data         )          {
  if (data === null || typeof data !== 'object' || Array.isArray(data)) return false
  const prototype = Object.getPrototypeOf(data)
  return prototype === null || prototype === Object.prototype
}

// Project `object` onto `keys`. Absent keys are skipped (so the result can be
// safely spread over defaults without clobbering them with `undefined`), hence
// the `Partial` return.
function pick                                      (object   , keys              )                      {
  const result                      = {}
  for (const key of keys) {
    if (object[key] !== undefined) result[key] = object[key]
  }
  return result
}

export {
  isPlainObject,
  pick
}
