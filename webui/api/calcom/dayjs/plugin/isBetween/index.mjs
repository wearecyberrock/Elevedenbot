// GENERATED from components/dayjs/src/plugin/isBetween/index.js (iamkun/dayjs v1.11.2, at 12ab114d8a6a, MIT)
// by webui/scripts/gen_calcom.mjs, which only adds the file endings to its imports.
// Don't edit this file: change the original or the script, and run it again.
export default (o, c, d) => {
  c.prototype.isBetween = function (a, b, u, i) {
    const dA = d(a)
    const dB = d(b)
    i = i || '()'
    const dAi = i[0] === '('
    const dBi = i[1] === ')'

    return ((dAi ? this.isAfter(dA, u) : !this.isBefore(dA, u)) &&
           (dBi ? this.isBefore(dB, u) : !this.isAfter(dB, u)))
        || ((dAi ? this.isBefore(dA, u) : !this.isAfter(dA, u)) &&
           (dBi ? this.isAfter(dB, u) : !this.isBefore(dB, u)))
  }
}
