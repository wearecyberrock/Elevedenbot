"use strict";
const fs = require("fs"),
  os = require("os"),
  path = require("path");
const { execFile } = require("child_process");
async function audioDuration(base64, mime) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "eden-audio-"));
  const extension =
    {
      "audio/ogg": "ogg",
      "audio/mpeg": "mp3",
      "audio/wav": "wav",
      "audio/mp4": "m4a",
      "audio/webm": "webm",
    }[mime] || "audio";
  const file = path.join(dir, "input." + extension);
  try {
    fs.writeFileSync(file, Buffer.from(base64, "base64"), { mode: 0o600 });
    const stdout = await new Promise((resolve, reject) =>
      execFile(
        "ffprobe",
        [
          "-v",
          "error",
          "-show_entries",
          "format=duration",
          "-of",
          "default=noprint_wrappers=1:nokey=1",
          file,
        ],
        { timeout: 8000, maxBuffer: 10000 },
        (error, out) => (error ? reject(error) : resolve(out)),
      ),
    );
    const duration = Number(stdout.trim());
    if (!Number.isFinite(duration) || duration <= 0)
      throw Error("Invalid duration");
    return duration;
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}
module.exports = { audioDuration };
