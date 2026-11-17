// GENERATED from components/dayjs/src/plugin/toArray/index.js (iamkun/dayjs v1.11.2, at 12ab114d8a6a, MIT)
// by webui/scripts/gen_calcom.mjs, which only adds the file endings to its imports.
// Don't edit this file: change the original or the script, and run it again.
export default (o, c) => {
  const proto = c.prototype
  proto.toArray = function () {
    return [
      this.$y,
      this.$M,
      this.$D,
      this.$H,
      this.$m,
      this.$s,
      this.$ms
    ]
  }
}

