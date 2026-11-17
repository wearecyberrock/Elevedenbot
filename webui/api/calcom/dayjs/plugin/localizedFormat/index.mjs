// GENERATED from components/dayjs/src/plugin/localizedFormat/index.js (iamkun/dayjs v1.11.2, at 12ab114d8a6a, MIT)
// by webui/scripts/gen_calcom.mjs, which only adds the file endings to its imports.
// Don't edit this file: change the original or the script, and run it again.
import { FORMAT_DEFAULT } from '../../constant.mjs'
import { u, englishFormats } from './utils.mjs'

export default (o, c, d) => {
  const proto = c.prototype
  const oldFormat = proto.format

  d.en.formats = englishFormats
  proto.format = function (formatStr = FORMAT_DEFAULT) {
    const { formats = {} } = this.$locale()
    const result = u(formatStr, formats)
    return oldFormat.call(this, result)
  }
}

