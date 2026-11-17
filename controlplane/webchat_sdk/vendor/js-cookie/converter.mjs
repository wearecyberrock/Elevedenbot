// GENERATED from components/js-cookie/src/converter.mjs (js-cookie/js-cookie v3.0.5, at ab3f67fc4fad, MIT)
// by webui/scripts/gen_chatwoot.mjs, which only adds this header.
// Don't edit this file: change the original or the script, and run it again.
/* eslint-disable no-var */
export default {
  read: function (value) {
    if (value[0] === '"') {
      value = value.slice(1, -1)
    }
    return value.replace(/(%[\dA-F]{2})+/gi, decodeURIComponent)
  },
  write: function (value) {
    return encodeURIComponent(value).replace(
      /%(2[346BF]|3[AC-F]|40|5[BDE]|60|7[BCD])/g,
      decodeURIComponent
    )
  }
}
/* eslint-enable no-var */
