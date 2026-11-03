"use strict";
const fs = require("fs"),
  path = require("path"),
  { createHash } = require("crypto");
// Separate state per tenant AND broker account; no tokens or customer conversations here.
class TradingStateStore {
  constructor(root) {
    this.root = root;
    fs.mkdirSync(root, { recursive: true, mode: 0o700 });
  }
  file(email, loginid) {
    return path.join(
      this.root,
      createHash("sha256")
        .update(email + "\0" + loginid)
        .digest("hex") + ".json",
    );
  }
  load(email, loginid) {
    const file = this.file(email, loginid);
    if (!fs.existsSync(file)) return null;
    const value = JSON.parse(fs.readFileSync(file, "utf8"));
    if (value.version !== 1 || !value.risk || !value.stats)
      throw new Error(
        "Saved trading state is invalid. Trading is blocked until it is checked.",
      );
    return value;
  }
  save(email, loginid, value) {
    const file = this.file(email, loginid),
      tmp = file + ".tmp";
    const fd=fs.openSync(tmp,fs.constants.O_WRONLY|fs.constants.O_CREAT|fs.constants.O_TRUNC|fs.constants.O_NOFOLLOW,0o600);
    try{fs.writeFileSync(fd,JSON.stringify(value));fs.fsyncSync(fd);}finally{fs.closeSync(fd);}
    fs.renameSync(tmp, file);
    const directory=fs.openSync(this.root,fs.constants.O_RDONLY|fs.constants.O_DIRECTORY);
    try{fs.fsyncSync(directory);}finally{fs.closeSync(directory);}
  }
}
module.exports = { TradingStateStore };
