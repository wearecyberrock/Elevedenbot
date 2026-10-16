"use strict";
const {
  SCHEMA_VERSION,
  text,
  stableId,
  safeUrl,
  normalizeType,
  validateResult,
} = require("./schema");
const net = require("net");
const list = (value, max = 50) =>
  Array.isArray(value) ? value.slice(0, max) : [];
function normalizeResult(
  raw,
  { target, targetAliases = [], observedAt = new Date().toISOString() } = {},
) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw))
    throw new Error("Scanner returned an invalid result object.");
  if (raw.schema_version !== undefined && raw.schema_version !== SCHEMA_VERSION)
    throw new Error("Unsupported scanner schema version.");
  if (
    typeof raw.type !== "string" ||
    typeof raw.target !== "string" ||
    !raw.target.trim()
  )
    throw new Error("Scanner result must include its target and type.");
  const kind = normalizeType(raw.type),
    rawValue = text(raw.target, 512),
    value = target?.value || rawValue;
  const sameTarget = (candidate) =>
    kind === "file"
      ? candidate === rawValue
      : candidate.toLowerCase() === rawValue.toLowerCase();
  if (
    target &&
    (kind !== target.kind ||
      (!sameTarget(target.value) &&
        !(kind === "file" && targetAliases.some(sameTarget))))
  )
    throw new Error("Scanner result does not match the requested target.");
  const object = (v) => v && typeof v === "object" && !Array.isArray(v);
  const shapes = {
    person: Array.isArray(raw.profiles_found),
    domain:
      object(raw.dns) &&
      Array.isArray(raw.subdomains) &&
      object(raw.http_headers),
    email:
      typeof raw.domain === "string" &&
      ("domain_address" in raw || "mx_host" in raw),
    ip: object(raw.geo) && "reverse_dns" in raw,
    crypto: typeof raw.explorer_url === "string",
    file: Number.isFinite(raw.size_bytes) && object(raw.metadata),
    darkweb:
      Array.isArray(raw.findings) && typeof raw.ahmia_onion_search === "string",
    phone: raw.unsupported === true || typeof raw.normalized === "string",
  };
  if (!raw.error && !shapes[kind])
    throw new Error("Scanner returned an incomplete " + kind + " result.");
  const result = {
    schemaVersion: SCHEMA_VERSION,
    target: { kind, value },
    summary: "",
    findings: [],
    entities: [],
    relationships: [],
    sources: [],
    modules: [],
    warnings: [],
    errors: [],
    counts: { observed: 0, candidate: 0, reference: 0 },
  };
  observedAt =
    typeof raw.observed_at === "string" &&
    Number.isFinite(Date.parse(raw.observed_at))
      ? new Date(raw.observed_at).toISOString()
      : observedAt;
  const hasSourceMetadata =
    Array.isArray(raw.sources) && raw.sources.length > 0;
  function source(module, name, url, status = "completed", error, collectedAt) {
    if (module === "references" && status === "completed") {
      status = "unavailable";
      error = "Reference link only; not queried by the scanner.";
    }
    const id = stableId("source", module, name, url || "");
    let s = result.sources.find((s) => s.id === id);
    if (!s) {
      s = {
        id,
        module: text(module, 100),
        name: text(name, 200),
        observedAt:
          typeof collectedAt === "string" &&
          Number.isFinite(Date.parse(collectedAt))
            ? new Date(collectedAt).toISOString()
            : observedAt,
        status,
      };
      if (safeUrl(url)) s.url = safeUrl(url);
      if (error) s.error = text(error, 400);
      result.sources.push(s);
    } else if (status === "failed") {
      s.status = "failed";
      if (error) s.error = text(error, 400);
    }
    return id;
  }
  for (const s of (Array.isArray(raw.sources) ? raw.sources : []).slice(0, 250))
    if (s && ["completed", "failed", "unavailable"].includes(s.status))
      source(
        s.module || "scanner",
        s.name || "Scanner source",
        s.url,
        s.status,
        s.error,
        s.observedAt,
      );
  function evidence(module, name, url) {
    const provider = (v) => {
      try {
        return new URL(v).hostname.split(".").slice(-2).join(".");
      } catch {
        return "";
      }
    };
    const candidates = result.sources.filter((s) => s.module === module);
    const actual =
      candidates.find(
        (s) => s.status === "completed" && url && s.url === safeUrl(url),
      ) ||
      candidates.find(
        (s) =>
          s.status === "completed" && url && provider(s.url) === provider(url),
      ) ||
      candidates.find(
        (s) => s.status === "completed" && (!url || s.name === name),
      ) ||
      candidates.find((s) => !url || provider(s.url) === provider(url));
    if (actual) return actual.id;
    const id = source(
      module,
      (hasSourceMetadata
        ? "Missing source evidence: "
        : "Legacy scanner output: ") + name,
      url,
      "unavailable",
      hasSourceMetadata
        ? "No matching completed source was recorded."
        : "Per-source collection status was not recorded by the legacy scanner.",
    );
    if (!hasSourceMetadata)
      result.sources.find((s) => s.id === id).legacy = true;
    return id;
  }
  function entity(type, v, evidenceIds = [], geo) {
    const canonicalValue = text(v, 1000).trim(),
      id = stableId("entity", type, canonicalValue.toLowerCase());
    let e = result.entities.find((e) => e.id === id);
    if (!e) {
      e = { id, type, value: canonicalValue, canonicalValue, evidenceIds };
      if (geo) e.geo = geo;
      result.entities.push(e);
    }
    return e.id;
  }
  const rootEntity = entity(kind, value);
  function finding(
    k,
    classification,
    summary,
    v,
    eids,
    entityIds = [rootEntity],
    limitations = [],
  ) {
    if (
      classification === "observed" &&
      eids.some(
        (id) => result.sources.find((s) => s.id === id)?.status !== "completed",
      )
    ) {
      classification = "candidate";
      limitations = [
        ...limitations,
        "No completed source collection record accompanies this value.",
      ];
    }
    const id = stableId("finding", k, String(v));
    if (result.findings.some((f) => f.id === id)) return;
    result.findings.push({
      id,
      kind: k,
      classification,
      summary: text(summary, 500),
      value: typeof v === "number" ? v : text(v, 3000),
      evidenceIds: eids,
      entityIds,
      confidence: {
        level:
          classification === "observed"
            ? "observed"
            : classification === "candidate"
              ? "unverified"
              : "reference",
        reason:
          classification === "candidate"
            ? "Source response is a candidate match; identity and ownership are unverified."
            : classification === "reference"
              ? "Reference only; no external claim is verified."
              : "Observed by the named source at collection time.",
      },
      limitations: limitations.map((v) => text(v, 400)),
    });
  }
  function edge(from, to, relation, evidenceIds) {
    result.relationships.push({
      id: stableId("edge", from, to, relation),
      fromEntityId: from,
      toEntityId: to,
      relation,
      evidenceIds,
      inferred: false,
    });
  }
  function address(v, relation = "resolves_to", from = rootEntity) {
    if (net.isIP(v)) {
      const src = evidence("dns", "DNS address lookup"),
        id = entity("ip", v, [src]);
      edge(from, id, relation, [src]);
      finding(
        "dns_address",
        "observed",
        "Resolved network address",
        v,
        [src],
        [from, id],
      );
      return id;
    }
  }
  if (kind === "person")
    for (const p of (Array.isArray(raw.profiles_found)
      ? raw.profiles_found
      : []
    ).slice(0, 50)) {
      if (!safeUrl(p?.url)) continue;
      const src = evidence(
          "profiles",
          text(p.platform, 100) || "HTTP profile endpoint",
          p.url,
        ),
        id = entity("profile", p.url, [src]);
      edge(rootEntity, id, "candidate_profile", [src]);
      finding(
        "profile",
        "candidate",
        text(p.platform, 100) + " candidate profile link",
        p.url,
        [src],
        [rootEntity, id],
        ["HTTP status does not verify an account or person."],
      );
    }
  if (kind === "domain") {
    address(raw.dns?.A);
    for (const sub of (Array.isArray(raw.subdomains)
      ? raw.subdomains
      : []
    ).slice(0, 50)) {
      if (typeof sub !== "string") continue;
      const src = evidence(
          "http",
          "Certificate transparency",
          "https://crt.sh/",
        ),
        id = entity("domain", sub, [src]);
      edge(rootEntity, id, "certificate_name", [src]);
      finding(
        "certificate_name",
        "observed",
        "Name listed in certificate transparency",
        sub,
        [src],
        [rootEntity, id],
        ["A certificate name is not proof of a currently reachable host."],
      );
    }
    for (const [key, v] of Object.entries(raw.http_headers || {}).slice(
      0,
      20,
    )) {
      if (key === "error") {
        result.errors.push(text(v, 400));
        continue;
      }
      if (typeof v === "string")
        finding(
          "http_header",
          "observed",
          key.replace(/_/g, " "),
          key + ": " + v,
          [evidence("headers", "HTTPS response headers", "https://" + value)],
        );
    }
    if (raw.active_probes === true) {
      for (const port of list(raw.open_common_ports, 20))
        if (Number.isInteger(port) && port > 0 && port <= 65535)
          finding(
            "open_port",
            "observed",
            "TCP connection succeeded",
            port,
            [evidence("ports", "Explicit TCP port probe")],
            undefined,
            ["A reachable port is not a vulnerability assessment."],
          );
    } else if ((raw.open_common_ports || []).length)
      result.warnings.push(
        "Legacy port results omitted: explicit active-probe scope was not recorded.",
      );
  }
  if (kind === "email") {
    const domain = text(raw.domain, 253);
    if (domain) {
      const src = evidence("input", "Email address syntax"),
        id = entity("domain", domain, [src]);
      edge(rootEntity, id, "email_domain", [src]);
      address(raw.domain_address || raw.mx_host, "resolves_to", id);
    }
    if (raw.gravatar && typeof raw.gravatar === "object") {
      const url = safeUrl(raw.gravatar.profileUrl);
      if (url)
        finding(
          "gravatar",
          "candidate",
          "Gravatar profile response",
          url,
          [evidence("http", "Gravatar", url)],
          undefined,
          ["Does not establish mailbox ownership or identity."],
        );
    }
    for (const url of list(raw.google_dorks, 4))
      if (safeUrl(url))
        finding("search", "reference", "Search reference", url, [
          source("references", "Search reference", url),
        ]);
    source(
      "mx",
      "MX and mailbox verification",
      undefined,
      "unavailable",
      "Not implemented; domain_address is an A lookup.",
    );
  }
  if (kind === "ip") {
    if (raw.reverse_dns && raw.reverse_dns !== "No PTR record")
      finding("ptr", "observed", "Reverse DNS response", raw.reverse_dns, [
        evidence("ptr", "Reverse DNS"),
      ]);
    const geo = raw.geo || {},
      lat = geo.lat,
      lon = geo.lon;
    if (
      typeof lat === "number" &&
      Number.isFinite(lat) &&
      Math.abs(lat) <= 90 &&
      typeof lon === "number" &&
      Number.isFinite(lon) &&
      Math.abs(lon) <= 180
    ) {
      const src = evidence("http", "ip-api.com", "http://ip-api.com/"),
        g = {
          lat,
          lon,
          approximate: true,
          method: "IP network geolocation",
          sourceId: src,
        };
      result.entities.find((e) => e.id === rootEntity).geo = g;
      finding(
        "network_location",
        "observed",
        "Approximate network location",
        [geo.city, geo.regionName, geo.country].filter(Boolean).join(", ") ||
          lat + ", " + lon,
        [src],
        undefined,
        ["Approximate network location; not a person or device position."],
      );
    }
    for (const key of ["isp", "org", "as"])
      if (typeof geo[key] === "string")
        finding(
          "network",
          "observed",
          key.toUpperCase(),
          key + ": " + geo[key],
          [evidence("http", "ip-api.com", "http://ip-api.com/")],
        );
    source(
      "threat",
      "Threat reputation",
      undefined,
      "unavailable",
      "No reputation provider is configured; unknown is not a clean result.",
    );
  }
  if (kind === "crypto") {
    if (safeUrl(raw.explorer_url))
      finding(
        "explorer",
        "reference",
        "Wallet explorer reference",
        raw.explorer_url,
        [source("references", "Explorer reference", raw.explorer_url)],
        undefined,
        [
          "Network is a format guess. No checksum, balance or transaction verification.",
        ],
      );
    source(
      "crypto",
      "Blockchain balances and tracing",
      undefined,
      "unavailable",
      "Reference links only.",
    );
  }
  if (kind === "file" && !raw.error) {
    const src = evidence("file", "Local file metadata");
    if (Number.isFinite(raw.size_bytes))
      finding("file_size", "observed", "File size in bytes", raw.size_bytes, [
        src,
      ]);
    if (raw.extension)
      finding("file_extension", "observed", "File extension", raw.extension, [
        src,
      ]);
    for (const sig of list(raw.metadata?.camera_or_software_signatures, 10))
      finding(
        "file_signature",
        "candidate",
        "ASCII software/camera signature",
        sig,
        [src],
        undefined,
        ["ASCII strings are not parsed EXIF metadata or GPS evidence."],
      );
    let exifParsed = false;
    try {
      const fsMod = require("fs");
      const pathMod = require("path");
      const redeyeMod = require("../../redeye");
      const targetPath = target?.value || value;
      if (typeof targetPath === "string" && fsMod.existsSync(targetPath)) {
        const ext = (raw.extension || pathMod.extname(targetPath)).toLowerCase();
        if ([".jpg", ".jpeg"].includes(ext)) {
          const buf = fsMod.readFileSync(targetPath);
          const parsed = redeyeMod.parseExif(buf);
          if (parsed && parsed.found) {
            exifParsed = true;
            const frag = redeyeMod.exifToFragment(parsed, {
              name: pathMod.basename(targetPath),
              observedAt: observedAt || raw.observed_at,
            });
            let exifSourceId;
            for (const s of frag.sources) {
              exifSourceId = source(s.module, s.name, s.url, s.status, s.error);
            }
            if (frag.entities[0]?.geo) {
              const root = result.entities.find((e) => e.id === rootEntity);
              if (root) {
                root.geo = {
                  ...frag.entities[0].geo,
                  sourceId: exifSourceId,
                };
              }
            }
            for (const f of frag.findings) {
              const eids = [exifSourceId];
              finding(
                f.kind,
                f.classification,
                f.summary,
                f.summary,
                eids,
                [rootEntity],
                [f.limitations]
              );
            }
            if (frag.warnings?.length) {
              result.warnings.push(...frag.warnings);
            }
          }
        }
      }
    } catch {}
    if (!exifParsed) {
      source(
        "exif",
        "EXIF and GPS parsing",
        undefined,
        "unavailable",
        "No complete EXIF metadata was found in this file.",
      );
    }
  }
  if (kind === "darkweb") {
    for (const url of [raw.ahmia_onion_search, raw.ransomwatch_feed])
      if (safeUrl(url))
        finding("search", "reference", "Search/feed reference", url, [
          source("references", "Search/feed reference", url),
        ]);
    for (const onion of list(raw.findings, 15))
      if (typeof onion === "string" && /^[a-z2-7]{16,56}\.onion$/.test(onion))
        finding(
          "onion",
          "candidate",
          "Indexed onion string",
          onion,
          [evidence("http", "Ahmia index", raw.ahmia_onion_search)],
          undefined,
          [
            "Indexed strings are not verified incidents, operators or breaches.",
          ],
        );
  }
  if (kind === "phone") {
    if (raw.unsupported === true || (raw.error && !raw.normalized)) {
      source(
        "phone",
        "Phone investigation",
        undefined,
        "unavailable",
        raw.error || "No phone provider is configured.",
      );
    } else {
      const src = evidence("phone", "National numbering plan & telecom prefix");
      const num = text(raw.normalized || value, 30);
      const planDesc = [raw.country, raw.country_code ? "(" + raw.country_code + ")" : null, raw.national_number].filter(Boolean).join(" ") || num;
      finding(
        "phone_plan",
        "observed",
        "Telecom numbering plan: " + planDesc,
        planDesc,
        [src],
        undefined,
        ["Telecom plan is derived from numbering prefix; no verified subscriber name."]
      );
      if (raw.carrier_hint) {
        finding(
          "carrier_hint",
          "candidate",
          "Carrier candidate: " + raw.carrier_hint,
          raw.carrier_hint,
          [src],
          undefined,
          ["Carrier network derived from regional exchange allocation."]
        );
      }
      if (raw.geo && typeof raw.geo.lat === "number" && typeof raw.geo.lon === "number") {
        const geoSrc = evidence("phone", "National numbering plan & telecom prefix");
        const g = {
          lat: raw.geo.lat,
          lon: raw.geo.lon,
          approximate: true,
          method: "telecom-prefix",
          sourceId: geoSrc,
        };
        const root = result.entities.find((e) => e.id === rootEntity);
        if (root) root.geo = g;
        finding(
          "network_location",
          "observed",
          "Approximate telecom region",
          [raw.geo.city, raw.geo.country].filter(Boolean).join(", ") || (raw.geo.lat + ", " + raw.geo.lon),
          [geoSrc],
          undefined,
          ["Telecom area code region; not a real-time device GPS position."]
        );
      }
      if (raw.whatsapp_url && safeUrl(raw.whatsapp_url)) {
        const waSrc = evidence("phone", "WhatsApp direct messaging endpoint", raw.whatsapp_url);
        finding(
          "communication_link",
          "reference",
          "WhatsApp direct messaging link",
          raw.whatsapp_url,
          [waSrc],
          undefined,
          ["Link opens direct messaging if account is registered; does not verify account ownership."]
        );
      }
      for (const url of list(raw.search_references, 4)) {
        if (safeUrl(url)) {
          finding("search", "reference", "Search reference", url, [
            source("references", "Search reference", url),
          ]);
        }
      }
    }
  }
  if (raw.error) result.errors.push(text(raw.error, 400));
  for (const limit of list(raw.limitations, 20))
    result.warnings.push(text(limit, 400));
  for (const s of result.sources)
    if (s.status === "failed")
      result.errors.push(s.name + ": " + (s.error || "Source failed"));
  result.errors = [...new Set(result.errors)];
  result.warnings = [...new Set(result.warnings)];
  if (!hasSourceMetadata)
    result.warnings.push(
      "Legacy output has no per-source collection status; values require verification.",
    );
  if (
    !raw.error &&
    !result.findings.length &&
    !result.sources.some((s) => s.status === "completed")
  )
    result.errors.push("Scanner returned no completed source results.");
  for (const module of new Set(result.sources.map((s) => s.module))) {
    const sources = result.sources.filter((s) => s.module === module);
    result.modules.push({
      id: module,
      name: module,
      status: sources.some((s) => s.status === "failed")
        ? "failed"
        : sources.every((s) => s.status === "unavailable")
          ? "unavailable"
          : "completed",
      completed: sources.filter((s) => s.status === "completed").length,
      total: sources.length,
    });
  }
  for (const f of result.findings) result.counts[f.classification]++;
  result.summary =
    result.findings.length +
    " findings: " +
    result.counts.observed +
    " observations, " +
    result.counts.candidate +
    " candidates, " +
    result.counts.reference +
    " references." +
    (result.errors.length ? " Some sources failed." : "");
  const valid = validateResult(result);
  if (!valid.valid) throw new Error(valid.errors.join(" "));
  return result;
}
function normalizeAiSummary(response = {}) {
  return {
    review: text(response.review || response.analysis, 30000),
    suggestedCommands: Array.isArray(response.suggestedCommands)
      ? response.suggestedCommands
          .filter((v) => typeof v === "string")
          .slice(0, 10)
      : [],
  };
}
module.exports = { normalizeResult, normalizeAiSummary };
