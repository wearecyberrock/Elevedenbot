"use strict";
const crypto = require("crypto");
const net = require("net");
const SCHEMA_VERSION = 1;
const TYPES = [
  "auto",
  "person",
  "domain",
  "email",
  "ip",
  "crypto",
  "file",
  "darkweb",
  "phone",
];
const CLASSIFICATIONS = ["observed", "candidate", "reference"];
const SOURCE_STATES = ["completed", "failed", "unavailable"];
const JOB_STATES = [
  "queued",
  "running",
  "partial",
  "completed",
  "failed",
  "cancelled",
  "interrupted",
];
const capabilities = [
  {
    id: "person",
    name: "Username candidates",
    available: true,
    description: "HTTP profile endpoints; no verified identity.",
  },
  {
    id: "domain",
    name: "Domain infrastructure",
    available: true,
    description:
      "A lookup, certificate names and HTTPS headers. TCP probes require explicit opt-in.",
  },
  {
    id: "email",
    name: "Email references",
    available: true,
    description:
      "Gravatar, domain A lookup and search references. MX/mailbox verification unavailable.",
  },
  {
    id: "ip",
    name: "IP network context",
    available: true,
    description:
      "PTR lookup; geolocation and threat reputation providers are not configured.",
  },
  {
    id: "crypto",
    name: "Wallet references",
    available: true,
    referenceOnly: true,
    description:
      "Format-based network guess and explorer link; no balances or tracing.",
  },
  {
    id: "file",
    name: "File signatures & photo EXIF",
    available: true,
    description:
      "Local size, extension, ASCII signatures and embedded EXIF GPS/camera metadata.",
  },
  {
    id: "darkweb",
    name: "Indexed references",
    available: true,
    description:
      "Search references and candidate onion strings; no verified incidents.",
  },
  {
    id: "phone",
    name: "Phone intelligence",
    available: true,
    description:
      "International number syntax and public search references only; no carrier, subscriber identity or location lookup.",
  },
];
const text = (v, max = 2000) => (typeof v === "string" ? v.slice(0, max) : "");
function boundedText(value, maxBytes) {
  if (typeof value !== "string") return "";
  const bytes = Buffer.from(value);
  if (bytes.length <= maxBytes) return value;
  let out = bytes.subarray(0, maxBytes).toString("utf8");
  while (Buffer.byteLength(out) > maxBytes) out = out.slice(0, -1);
  return out;
}
const stableId = (...parts) =>
  crypto
    .createHash("sha256")
    .update(parts.join("\0"))
    .digest("hex")
    .slice(0, 24);
function safeUrl(value) {
  try {
    const u = new URL(value);
    return ["http:", "https:"].includes(u.protocol) &&
      !u.username &&
      !u.password
      ? u.href
      : undefined;
  } catch {
    return undefined;
  }
}
function normalizeType(type = "auto") {
  const t =
    {
      username: "person",
      handle: "person",
      darkweb_search: "darkweb",
      crypto_btc: "crypto",
      crypto_eth: "crypto",
      crypto_sol: "crypto",
    }[type] || type;
  if (!TYPES.includes(t))
    throw Object.assign(new Error("Unsupported target type."), { status: 400 });
  return t;
}
function detectType(value) {
  if (net.isIP(value)) return "ip";
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) return "email";
  if (/^\+?\d{7,15}$/.test(value)) return "phone";
  if (
    /^(?:0x[a-f\d]{40}|(?:bc1|[13])[a-z\d]{25,59})$/i.test(value) ||
    /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(value)
  )
    return "crypto";
  if (/^(?:[~/]|[A-Za-z]:[\\/])/.test(value)) return "file";
  if (
    !value.startsWith("@") &&
    !/\.exe$/i.test(value) &&
    /^(?:https?:\/\/)?[a-z\d.-]+\.[a-z]{2,}(?:\/.*)?$/i.test(value)
  )
    return "domain";
  return "person";
}
function targetInput(input = {}) {
  if (
    typeof input.target !== "string" ||
    !input.target.trim() ||
    input.target.length > 512 ||
    /[\x00-\x1f\x7f]/.test(input.target) ||
    input.target.trim().startsWith("-")
  )
    throw Object.assign(
      new Error(
        "Enter a target of 1–512 characters without control characters.",
      ),
      { status: 400 },
    );
  let kind = normalizeType(input.type || "auto"),
    value = input.target.trim();
  if (kind === "auto") kind = detectType(value);
  if (kind === "person" && value.startsWith("@") && value.length > 1) {
    value = value.replace(/^@+/, "");
  }
  if (kind === "domain") {
    try {
      value = new URL(/^https?:\/\//i.test(value) ? value : "https://" + value)
        .hostname;
    } catch {
      throw Object.assign(new Error("Enter a valid domain."), { status: 400 });
    }
    if (!/^(?=.{1,253}$)[a-z\d](?:[a-z\d.-]*[a-z\d])?$/i.test(value))
      throw Object.assign(new Error("Enter a valid domain."), { status: 400 });
    value = value.toLowerCase();
  }
  if (kind === "ip" && !net.isIP(value))
    throw Object.assign(new Error("Enter a valid IP address."), {
      status: 400,
    });
  if (kind === "email" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value))
    throw Object.assign(new Error("Enter a valid email address."), {
      status: 400,
    });
  if (kind === "phone" && !/^\+?\d{7,15}$/.test(value))
    throw Object.assign(new Error("Enter a valid phone number (7-15 digits)."), {
      status: 400,
    });
  return { kind, value };
}
function validateResult(result) {
  const errors = [];
  if (!result || result.schemaVersion !== SCHEMA_VERSION)
    errors.push("Unsupported result schema version.");
  if (
    !result?.target ||
    !TYPES.includes(result.target.kind) ||
    typeof result.target.value !== "string" ||
    !result.target.value
  )
    errors.push("Invalid target.");
  for (const key of [
    "findings",
    "entities",
    "relationships",
    "sources",
    "modules",
    "warnings",
    "errors",
  ])
    if (!Array.isArray(result?.[key])) errors.push("Missing " + key + ".");
  const entities = new Set((result?.entities || []).map((e) => e.id)),
    sources = new Set((result?.sources || []).map((s) => s.id));
  for (const f of result?.findings || [])
    if (
      !CLASSIFICATIONS.includes(f.classification) ||
      !Array.isArray(f.entityIds) ||
      f.entityIds.some((id) => !entities.has(id)) ||
      !Array.isArray(f.evidenceIds) ||
      f.evidenceIds.some((id) => !sources.has(id))
    )
      errors.push("Invalid finding evidence.");
  for (const e of result?.entities || [])
    if (
      e.geo &&
      (!Number.isFinite(e.geo.lat) ||
        Math.abs(e.geo.lat) > 90 ||
        !Number.isFinite(e.geo.lon) ||
        Math.abs(e.geo.lon) > 180 ||
        !sources.has(e.geo.sourceId))
    )
      errors.push("Invalid geo evidence.");
  for (const s of result?.sources || [])
    if (!SOURCE_STATES.includes(s.status))
      errors.push("Invalid source status.");
  for (const e of result?.relationships || [])
    if (!entities.has(e.fromEntityId) || !entities.has(e.toEntityId))
      errors.push("Invalid relationship.");
  return { valid: errors.length === 0, errors };
}

function batchTargetInput(input = {}) {
  let list = [];
  if (Array.isArray(input.targets)) {
    list = input.targets;
  } else if (typeof input.targets === "string") {
    list = input.targets.split(/[\n,;]+/);
  } else if (typeof input.target === "string") {
    if (/[\n,;]/.test(input.target)) {
      list = input.target.split(/[\n,;]+/);
    } else {
      list = [input.target];
    }
  }
  list = list
    .map((t) => (typeof t === "string" ? t.trim() : ""))
    .filter(Boolean);
  if (!list.length) {
    throw Object.assign(
      new Error("Provide at least one target for batch processing."),
      { status: 400 },
    );
  }
  if (list.length > 20) {
    throw Object.assign(
      new Error("Batch limit exceeded: maximum 20 targets per batch."),
      { status: 400 },
    );
  }
  return list.map((targetStr) => targetInput({ ...input, target: targetStr }));
}

module.exports = {
  SCHEMA_VERSION,
  TYPES,
  JOB_STATES,
  CLASSIFICATIONS,
  SOURCE_STATES,
  capabilities,
  text,
  boundedText,
  stableId,
  safeUrl,
  normalizeType,
  detectType,
  targetInput,
  batchTargetInput,
  validateResult,
};
