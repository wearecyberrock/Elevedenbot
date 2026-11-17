// GENERATED from components/js-cookie/src/assign.mjs (js-cookie/js-cookie v3.0.5, at ab3f67fc4fad, MIT)
// by webui/scripts/gen_chatwoot.mjs, which only adds this header.
// Don't edit this file: change the original or the script, and run it again.
/* eslint-disable no-var */
export default function (target) {
  for (var i = 1; i < arguments.length; i++) {
    var source = arguments[i]
    for (var key in source) {
      target[key] = source[key]
    }
  }
  return target
}
/* eslint-enable no-var */
