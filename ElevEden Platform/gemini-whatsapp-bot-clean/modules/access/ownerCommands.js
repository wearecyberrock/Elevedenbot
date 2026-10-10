const fs = require("fs"),
  path = require("path");
function parseCommand(text) {
  const m = String(text || "")
    .trim()
    .match(
      /^cmd\s*:?\s*(learn|newtest|test|selfcheck|help|status|provider|guardrails|wipe|clear|relink|transfer|switch|adminpasswordoverride)\b\s*:?\s*(.*)$/is,
    );
  if (m) return { name: m[1].toLowerCase(), argument: m[2].trim() };
  if (/^cmd(?:\s|:|$)/i.test(String(text || "").trim()))
    return { name: "unknown", argument: "" };
  return null;
}
function normalizeLesson(lesson) {
  const text = String(lesson || "").trim();
  if (!text || text.length > 2000)
    throw new Error("Provide an instruction of 1–2,000 characters");
  if (
    /sk-(?:proj-)?[a-zA-Z0-9_-]{12,}|api[_ -]?key\s*[:=]|password\s*[:=]|\b(?:OTP|PIN)\s*[:=]\s*\d/i.test(
      text,
    )
  )
    throw new Error("Do not store credentials in a lesson");
  return "- RULE: " + text.replace(/[\r\n]+/g, " ");
}
function appendOwnerLesson(file, lesson) {
  const rule = normalizeLesson(lesson);
  const old = fs.existsSync(file) ? fs.readFileSync(file, "utf8") : "";
  const content = old.split("\n").includes(rule)
    ? old
    : old.trimEnd() + "\n" + rule + "\n";
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file + ".tmp", content, { mode: 0o600 });
  fs.renameSync(file + ".tmp", file);
  return { rule, content };
}
module.exports = { parseCommand, appendOwnerLesson, normalizeLesson };
