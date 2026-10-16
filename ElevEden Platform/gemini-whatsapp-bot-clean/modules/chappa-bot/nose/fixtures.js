"use strict";
// Offline samples only. Documentation addresses are never scanned by these fixtures.
const at = "2026-10-16T00:00:00.000Z";
const source = (module, name, url, status = "completed", error) => ({
  module,
  name,
  url,
  status,
  error,
  observedAt: at,
});
const fixtures = {
  person: {
    type: "person",
    target: "fixture_user",
    profiles_found: [
      {
        platform: "Example profile",
        url: "https://profiles.example/fixture_user",
      },
    ],
    total_checked: 22,
    sources: [
      source(
        "profiles",
        "Example profile",
        "https://profiles.example/fixture_user",
      ),
    ],
  },
  domain: {
    type: "domain",
    target: "example.com",
    dns: { A: "203.0.113.10" },
    subdomains: ["mail.example.com"],
    http_headers: { server: "fixture", content_security_policy: "Missing" },
    active_probes: false,
    open_common_ports: [],
    sources: [
      source("dns", "Domain A lookup"),
      source("headers", "HTTPS headers", "https://example.com/"),
      source("http", "crt.sh", "https://crt.sh/"),
    ],
  },
  ip: {
    type: "ip",
    target: "203.0.113.10",
    reverse_dns: "host.example.com",
    geo: {
      status: "success",
      lat: 0,
      lon: 0,
      country: "Fixture location",
      city: "",
      isp: "Example ISP",
    },
    threat_intel: {},
    sources: [
      source("ptr", "Reverse DNS"),
      source("http", "ip-api.com", "http://ip-api.com/"),
    ],
  },
  email: {
    type: "email",
    target: "fixture@example.com",
    domain: "example.com",
    domain_address: "203.0.113.10",
    mx_records: [],
    gravatar: null,
    google_dorks: ["https://www.google.com/search?q=fixture%40example.com"],
    sources: [source("dns", "Domain A lookup")],
  },
  crypto: {
    type: "crypto",
    target: "0x0000000000000000000000000000000000000000",
    network: "ETH",
    balance: null,
    explorer_url: "https://blockchair.com/search?q=fixture",
  },
  file: {
    type: "file",
    target: "/workspace/example.jpg",
    size_bytes: 123,
    extension: ".jpg",
    metadata: { camera_or_software_signatures: ["Adobe fixture"] },
  },
  darkweb: {
    type: "darkweb_search",
    target: "example",
    ahmia_onion_search: "https://ahmia.fi/search/?q=example",
    ransomwatch_feed: "https://ransomwatch.telemetry.ltd/",
    findings: ["abcdefghijklmnop.onion"],
  },
  phone: {
    type: "phone",
    target: "+18765550123",
    unsupported: true,
    error: "Phone provider unavailable",
  },
  partial: {
    type: "domain",
    target: "example.com",
    dns: { A: "203.0.113.10" },
    subdomains: [],
    http_headers: { error: "Fixture source timed out" },
    sources: [
      source("dns", "Domain A lookup"),
      source(
        "headers",
        "HTTPS headers",
        "https://example.com/",
        "failed",
        "Fixture source timed out",
      ),
    ],
  },
};
module.exports = { fixtures, source };
