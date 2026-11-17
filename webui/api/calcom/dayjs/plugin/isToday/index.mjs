// GENERATED from components/dayjs/src/plugin/isToday/index.js (iamkun/dayjs v1.11.2, at 12ab114d8a6a, MIT)
// by webui/scripts/gen_calcom.mjs, which only adds the file endings to its imports.
// Don't edit this file: change the original or the script, and run it again.
export default (o, c, d) => {
  const proto = c.prototype
  proto.isToday = function () {
    const comparisonTemplate = 'YYYY-MM-DD'
    const now = d()

    return this.format(comparisonTemplate) === now.format(comparisonTemplate)
  }
}
