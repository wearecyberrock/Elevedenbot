"use strict";
const assert = require("assert/strict");
const {
  normalizeResult,
  normalizeAiSummary,
} = require("../modules/chappa-bot/nose/adapters");
const {
  validateResult,
  targetInput,
  capabilities,
} = require("../modules/chappa-bot/nose/schema");
const { fixtures } = require("../modules/chappa-bot/nose/fixtures");
for (const [name, raw] of Object.entries(fixtures)) {
  const result = normalizeResult(raw);
  assert.equal(validateResult(result).valid, true, name);
  assert.equal(
    result.counts.observed + result.counts.candidate + result.counts.reference,
    result.findings.length,
  );
  assert(result.sources.every((s) => s.observedAt));
}
const ip = normalizeResult(fixtures.ip);
assert.deepEqual([ip.entities[0].geo.lat, ip.entities[0].geo.lon], [0, 0]);
assert.equal(ip.entities[0].geo.approximate, true);
assert(
  ip.sources.some((s) => s.module === "threat" && s.status === "unavailable"),
);
assert(!ip.findings.some((f) => /threat|clean|safe/i.test(f.summary)));
assert.equal(normalizeResult(fixtures.person).counts.observed, 0);
assert(
  normalizeResult(fixtures.person).findings.every(
    (f) => f.classification === "candidate",
  ),
);
assert.equal(normalizeResult(fixtures.crypto).counts.observed, 0);
assert(
  normalizeResult(fixtures.crypto).sources.some(
    (s) => s.status === "unavailable",
  ),
);
const mail = normalizeResult({
  ...fixtures.email,
  domain_address: undefined,
  mx_host: "203.0.113.10",
});
assert(mail.findings.some((f) => f.kind === "dns_address"));
assert(!mail.findings.some((f) => /MX/i.test(f.summary)));
assert.equal(normalizeResult(fixtures.phone).findings.length, 0);
assert.equal(
  normalizeResult({ ...fixtures.file, error: "File not found", size_bytes: 0 })
    .findings.length,
  0,
);
assert(normalizeResult(fixtures.partial).errors.length);
assert.equal(
  normalizeResult({ ...fixtures.ip, geo: { lat: 91, lon: 0 } }).entities[0].geo,
  undefined,
);
assert.equal(
  normalizeResult({ ...fixtures.ip, geo: { lat: null, lon: 0 } }).entities[0]
    .geo,
  undefined,
);
assert.throws(
  () => normalizeResult({ ...fixtures.domain, schema_version: 99 }),
  /schema version/,
);
const unsafe = normalizeResult({
  ...fixtures.person,
  profiles_found: [
    { platform: "<script>fixture</script>", url: "javascript:alert(1)" },
  ],
});
assert.equal(unsafe.findings.length, 0);
const markup = normalizeResult({
  ...fixtures.domain,
  http_headers: { server: "<script>alert(1)</script>" },
});
assert(
  markup.findings.some((f) => f.value.includes("<script>")),
  "Source strings remain text for safe DOM rendering",
);
assert.equal(
  targetInput({ target: "fixture", type: "username" }).kind,
  "person",
);
assert.equal(targetInput({ target: "+18765550123" }).kind, "phone");
assert.equal(
  targetInput({ target: "https://EXAMPLE.com/path", type: "domain" }).value,
  "example.com",
);
assert.equal(targetInput({ target: "2001:db8::1" }).kind, "ip");
assert.throws(() => targetInput({ target: "-x" }));
assert.throws(() => targetInput({ target: "fixture\nvalue" }));
assert.equal(capabilities.find((c) => c.id === "phone").available, false);
assert.deepEqual(normalizeAiSummary({ analysis: "Fixture summary" }), {
  review: "Fixture summary",
  suggestedCommands: [],
});

assert.throws(
  () =>
    normalizeResult({}, { target: { kind: "domain", value: "example.com" } }),
  /target and type/,
);
assert.throws(
  () => normalizeResult({ type: "domain", target: "example.com" }),
  /incomplete/,
);
const exactUrl = "https://crt.sh/?q=%25.example.com&output=json",
  exactTime = "2026-10-15T20:00:00Z";
const exact = normalizeResult({
  ...fixtures.domain,
  sources: [
    ...fixtures.domain.sources.filter((s) => s.name !== "crt.sh"),
    {
      module: "http",
      name: "crt.sh",
      url: exactUrl,
      status: "completed",
      observedAt: exactTime,
    },
  ],
});
const certificate = exact.findings.find((f) => f.kind === "certificate_name"),
  proof = exact.sources.find((s) => s.id === certificate.evidenceIds[0]);
assert.equal(proof.url, exactUrl);
assert.equal(proof.observedAt, new Date(exactTime).toISOString());
assert(!exact.sources.some((s) => s.url === "https://crt.sh/"));
const alias = normalizeResult(
  { ...fixtures.file, target: "/mnt/c/Fixture/file.jpg" },
  {
    target: { kind: "file", value: "C:\\Fixture\\file.jpg" },
    targetAliases: ["/mnt/c/Fixture/file.jpg"],
  },
);
assert.equal(alias.target.value, "C:\\Fixture\\file.jpg");
console.log(
  "PASS Nose contract: capability truth, source failures, candidate/reference separation, stable evidence, zero coordinates, version checks and safe text/URL inputs.",
);
