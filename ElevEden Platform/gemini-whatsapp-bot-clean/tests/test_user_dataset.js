const assert = require('assert/strict');
const path = require('path');
const fs = require('fs');

const { targetInput, batchTargetInput } = require('../modules/chappa-bot/nose/schema');
const { normalizeResult } = require('../modules/chappa-bot/nose/adapters');
const redeye = require('../modules/redeye');

(async () => {
  console.log("Starting verification of user dataset...");

  // 1. Batch input validation
  const targets = [
    'itsshakyuhzimi',
    'shakirrussel21@gmail.com',
    '18763293677',
    path.resolve('tests/fixtures/excelsior_high_school.jpg')
  ];

  const parsed = targets.map((t) => targetInput({ target: t }));
  assert.equal(parsed[0].kind, 'person');
  assert.equal(parsed[1].kind, 'email');
  assert.equal(parsed[2].kind, 'phone');
  assert.equal(parsed[3].kind, 'file');
  console.log("  1. Target types verified: person, email, phone, file.");

  // 2. EXIF on Excelsior High School Photo
  const photoBuf = fs.readFileSync(parsed[3].value);
  const parsedExif = redeye.parseExif(photoBuf);
  assert(parsedExif.found, "EXIF found in Excelsior photo");
  assert(parsedExif.gps, "GPS found in Excelsior photo");
  assert(Math.abs(parsedExif.gps.lat - 17.9915) < 0.001, "Latitude matches Excelsior High School (~17.9915)");
  assert(Math.abs(parsedExif.gps.lon - (-76.7661)) < 0.001, "Longitude matches Excelsior High School (~-76.7661)");
  console.log("  2. Excelsior High School GPS extracted successfully:", parsedExif.gps);

  // 3. Scan normalization for each target:
  // a) Phone scan
  const phoneRaw = {
    target: "18763293677",
    type: "phone",
    normalized: "+18763293677",
    country: "Jamaica",
    country_code: "+1",
    national_number: "8763293677",
    carrier_hint: "FLOW / Digicel Mobile (Jamaica)",
    geo: { lat: 17.9714, lon: -76.7931, city: "Kingston", country: "Jamaica" },
    whatsapp_url: "https://wa.me/18763293677",
    search_references: ["https://www.google.com/search?q=%22+18763293677%22"],
    limitations: ["Telecom numbering plan metadata."],
    sources: [
      { module: "phone", name: "National numbering plan & telecom prefix", status: "completed" },
      { module: "phone", name: "WhatsApp direct messaging endpoint", status: "completed", url: "https://wa.me/18763293677" },
    ],
  };
  const phoneRes = normalizeResult(phoneRaw, { target: parsed[2] });
  assert(phoneRes.findings.length > 0, "Phone scan produced findings");
  const phoneEnt = phoneRes.entities.find((e) => e.type === "phone");
  assert(phoneEnt.geo, "Phone entity has Kingston Jamaica geo");
  console.log("  3a. Phone normalized with Kingston, Jamaica telecom location:", phoneEnt.geo);

  // b) Photo scan
  const photoRaw = {
    target: parsed[3].value,
    type: "file",
    size_bytes: photoBuf.length,
    extension: ".jpg",
    metadata: { camera_or_software_signatures: ["Apple iPhone"] },
    sources: [
      { module: "file", name: "Local file metadata", status: "completed" },
    ],
  };
  const photoRes = normalizeResult(photoRaw, { target: parsed[3] });
  assert(photoRes.findings.length > 0, "Photo scan produced findings");
  const photoEnt = photoRes.entities.find((e) => e.type === "file");
  assert(photoEnt.geo, "Photo entity has EXIF GPS attached");
  console.log("  3b. Photo normalized with EXIF GPS:", photoEnt.geo);

  // c) Email scan
  const emailRaw = {
    target: "shakirrussel21@gmail.com",
    type: "email",
    username: "shakirrussel21",
    domain: "gmail.com",
    domain_address: "142.250.190.37",
    mx_records: ["gmail-smtp-in.l.google.com"],
    gravatar: null,
    google_dorks: ["https://www.google.com/search?q=%22shakirrussel21%40gmail.com%22"],
    sources: [{ module: "dns", name: "Domain A lookup", status: "completed" }],
  };
  const emailRes = normalizeResult(emailRaw, { target: parsed[1] });
  assert(emailRes.findings.length > 0, "Email scan produced findings");
  console.log("  3c. Email normalized successfully.");

  // d) Username scan
  const userRaw = {
    target: "itsshakyuhzimi",
    type: "person",
    profiles_found: [
      { platform: "GitHub", url: "https://github.com/itsshakyuhzimi" },
      { platform: "Instagram", url: "https://www.instagram.com/itsshakyuhzimi/" },
    ],
    total_checked: 20,
    sources: [
      { module: "profiles", name: "GitHub", url: "https://github.com/itsshakyuhzimi", status: "completed" },
      { module: "profiles", name: "Instagram", url: "https://www.instagram.com/itsshakyuhzimi/", status: "completed" },
    ],
  };
  const userRes = normalizeResult(userRaw, { target: parsed[0] });
  assert(userRes.findings.length > 0, "Username scan produced findings");
  console.log("  3d. Username normalized successfully.");

  // 4. Red Eye Cross-Target Geo Cluster Fusion:
  const combinedEntities = [...phoneRes.entities, ...photoRes.entities];
  const combinedSources = [...phoneRes.sources, ...photoRes.sources];
  const combinedCase = {
    entities: combinedEntities,
    sources: combinedSources,
    findings: [...phoneRes.findings, ...photoRes.findings],
    relationships: [],
  };

  const fused = redeye.fuse(combinedCase);
  const clusterFinding = fused.findings.find((f) => f.kind === "geo_cluster");
  assert(clusterFinding, "Red Eye detected a geographic cluster between phone telecom location and Excelsior High School photo!");
  console.log("  4. Red Eye Fusion geo-cluster finding:", clusterFinding.summary);

  console.log("\nPASS: All test user data successfully validated, normalized, and fused!");
})();
