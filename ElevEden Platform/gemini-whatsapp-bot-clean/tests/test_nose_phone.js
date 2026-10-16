"use strict";
const assert = require("assert/strict");
const {
  targetInput,
  detectType,
  capabilities,
  validateResult,
  batchTargetInput,
} = require("../modules/chappa-bot/nose/schema");
const { normalizeResult } = require("../modules/chappa-bot/nose/adapters");

(() => {
  // 1. Schema capability
  const phoneCap = capabilities.find((c) => c.id === "phone");
  assert(phoneCap, "Phone capability exists");
  assert.equal(phoneCap.available, true, "Phone capability is available");

  // 2. Detection and targetInput
  assert.equal(detectType("18763293677"), "phone", "Detects phone type from digits");
  assert.equal(detectType("+18763293677"), "phone", "Detects phone type with plus");
  const input = targetInput({ target: "18763293677", type: "phone" });
  assert.equal(input.kind, "phone");
  assert.equal(input.value, "18763293677");

  // 3. Normalization of Jamaican phone scan
  const sampleScan = {
    target: "18763293677",
    type: "phone",
    normalized: "+18763293677",
    country: "Jamaica",
    country_code: "+1",
    national_number: "8763293677",
    carrier_hint: "FLOW / Digicel Mobile (Jamaica)",
    geo: {
      lat: 17.9714,
      lon: -76.7931,
      city: "Kingston",
      country: "Jamaica",
    },
    whatsapp_url: "https://wa.me/18763293677",
    search_references: ["https://www.google.com/search?q=%22+18763293677%22"],
    limitations: [
      "Telecom plan and geographic location are approximate estimates based on country and area code prefixes.",
    ],
    schema_version: 1,
    observed_at: "2026-10-16T12:00:00Z",
    sources: [
      {
        module: "phone",
        name: "National numbering plan & telecom prefix",
        status: "completed",
        observedAt: "2026-10-16T12:00:00Z",
      },
      {
        module: "phone",
        name: "WhatsApp direct messaging endpoint",
        status: "completed",
        observedAt: "2026-10-16T12:00:00Z",
        url: "https://wa.me/18763293677",
      },
      {
        module: "phone",
        name: "Public search references",
        status: "completed",
        observedAt: "2026-10-16T12:00:00Z",
        url: "https://www.google.com/search?q=%22+18763293677%22",
      },
    ],
  };

  const res = normalizeResult(sampleScan, {
    target: { kind: "phone", value: "18763293677" },
  });
  const valid = validateResult(res);
  assert.equal(valid.valid, true, "Result is valid under schema v1: " + valid.errors.join(", "));

  // Findings validation
  const planFinding = res.findings.find((f) => f.kind === "phone_plan");
  assert(planFinding, "phone_plan finding exists");
  assert.equal(planFinding.classification, "observed");
  assert(planFinding.summary.includes("Jamaica"), "Identifies Jamaica");

  const carrierFinding = res.findings.find((f) => f.kind === "carrier_hint");
  assert(carrierFinding, "carrier_hint finding exists");
  assert.equal(carrierFinding.classification, "candidate");
  assert(carrierFinding.summary.includes("FLOW / Digicel"), "Identifies Jamaican carrier hint");

  const locFinding = res.findings.find((f) => f.kind === "network_location");
  assert(locFinding, "network_location finding exists");
  assert.equal(locFinding.classification, "observed");

  const rootEnt = res.entities.find((e) => e.type === "phone");
  assert(rootEnt, "Root entity is phone");
  assert(rootEnt.geo, "Entity has geo attached");
  assert.equal(rootEnt.geo.lat, 17.9714);
  assert.equal(rootEnt.geo.lon, -76.7931);

  const waFinding = res.findings.find((f) => f.kind === "communication_link");
  assert(waFinding, "WhatsApp link finding exists");
  assert.equal(waFinding.classification, "reference");

  // 4. Batch target input parser
  const batch = batchTargetInput({
    target: "itsshakyuhzimi, shakirrussel21@gmail.com, 18763293677",
  });
  assert.equal(batch.length, 3, "Parsed 3 batch targets");
  assert.equal(batch[0].kind, "person");
  assert.equal(batch[0].value, "itsshakyuhzimi");
  assert.equal(batch[1].kind, "email");
  assert.equal(batch[1].value, "shakirrussel21@gmail.com");
  assert.equal(batch[2].kind, "phone");
  assert.equal(batch[2].value, "18763293677");

  console.log("PASS: Nose phone OSINT and batch target input contract.");
})();
