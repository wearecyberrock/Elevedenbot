"use strict";
const fs = require("fs"),
  path = require("path"),
  crypto = require("crypto");
const { id, clone, assert, digest } = require("./contracts");
// Single-process store. The service interfaces permit a database-backed replacement.
class FileStore {
  constructor(root) {
    this.root = path.resolve(root);
    fs.mkdirSync(this.root, { recursive: true, mode: 0o700 });
  }
  file(collection, key) {
    return path.join(this.root, id(collection), digest(id(key)) + ".json");
  }
  get(collection, key, fallback = null) {
    const f = this.file(collection, key);
    return fs.existsSync(f)
      ? JSON.parse(fs.readFileSync(f, "utf8"))
      : clone(fallback);
  }
  put(collection, key, value) {
    const f = this.file(collection, key);
    fs.mkdirSync(path.dirname(f), { recursive: true, mode: 0o700 });
    const tmp = f + "." + crypto.randomBytes(4).toString("hex") + ".tmp";
    const fd = fs.openSync(tmp, "wx", 0o600);
    try {
      fs.writeFileSync(fd, JSON.stringify(value));
      fs.fsyncSync(fd);
    } finally {
      fs.closeSync(fd);
    }
    fs.renameSync(tmp, f);
    return clone(value);
  }
  remove(collection, key) {
    fs.rmSync(this.file(collection, key), { force: true });
  }
  list(collection) {
    const dir = path.join(this.root, id(collection));
    if (!fs.existsSync(dir)) return [];
    return fs
      .readdirSync(dir)
      .filter((n) => n.endsWith(".json"))
      .map((n) => JSON.parse(fs.readFileSync(path.join(dir, n), "utf8")));
  }
}
class ArtifactStore {
  constructor(store) {
    this.store = store;
    this.transient = new Map();
    this.root = path.join(store.root, "artifact-files");
    fs.mkdirSync(this.root, { recursive: true, mode: 0o700 });
  }
  save(
    { tenant, jobId, name = "output.txt", mime = "text/plain", data },
    { ephemeral = false } = {},
  ) {
    id(tenant);
    id(jobId);
    const artifactId = "artifact-" + crypto.randomUUID();
    const bytes = Buffer.isBuffer(data) ? data : Buffer.from(String(data));
    assert(
      bytes.length <= 32 * 1024 * 1024,
      "artifact_size",
      "Artifact exceeds 32 MB.",
    );
    const safeName =
      path
        .basename(String(name))
        .replace(/[^a-zA-Z0-9_.-]/g, "_")
        .slice(0, 100) || "output";
    assert(
      /^[a-zA-Z0-9.+-]+\/[a-zA-Z0-9.+-]+$/.test(mime),
      "invalid_mime",
      "Invalid artifact MIME type.",
    );
    const meta = {
      id: artifactId,
      tenant,
      jobId,
      name: safeName,
      mime,
      size: bytes.length,
      sha256: crypto.createHash("sha256").update(bytes).digest("hex"),
      createdAt: new Date().toISOString(),
    };
    if (ephemeral) this.transient.set(artifactId, { meta, data: bytes });
    else {
      fs.writeFileSync(path.join(this.root, artifactId), bytes, {
        mode: 0o600,
      });
      this.store.put("artifacts", artifactId, meta);
    }
    return meta;
  }
  releaseJob(jobId) {
    for (const [key, value] of this.transient)
      if (value.meta.jobId === jobId) this.transient.delete(key);
  }
  read(artifactId) {
    id(artifactId);
    if (this.transient.has(artifactId)) return this.transient.get(artifactId);
    const meta = this.store.get("artifacts", id(artifactId));
    assert(meta, "not_found", "Artifact not found.", 404);
    return { meta, data: fs.readFileSync(path.join(this.root, meta.id)) };
  }
}
module.exports = { FileStore, ArtifactStore };
