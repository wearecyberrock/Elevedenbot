#!/usr/bin/env python3
"""Assimilis's own file store for AppFlowy, speaking the part of the S3 API AppFlowy-Cloud uses.

Owner, 2026-11-21: "keep their backend, but fit Assimilis's backend where it can go, to make things more efficient."
AppFlowy's compose file runs MinIO for files; MinIO's open-source server is archived (its downloads answer "410 Gone").
So the files are kept by Assimilis instead, in a plain folder it owns (one file per object), and this small server
answers AppFlowy-Cloud's S3 calls: bucket create/head, object put/get/head/delete, delete many, list (v2), multipart
upload (create, part, complete, abort) and presigned GET links. Python standard library only.

It listens on loopback. nginx sends the browser's presigned links (/minio-api/...) here only after the owner gate,
so the check here is the access key and, for presigned links, the expiry; the request signature itself is not
re-computed (nginx rewrites the path a link was signed for).

    ASSIMILIS_S3_DIR=/var/lib/assimilis-appflowy/files ASSIMILIS_S3_ACCESS_KEY=... ASSIMILIS_S3_PORT=7491 \\
        python3 assimilis_s3.py
"""
from __future__ import annotations

import hashlib
import json
import os
import re
import secrets
import shutil
import threading
import time
import urllib.parse
from datetime import datetime, timezone
from email.utils import formatdate
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from xml.etree import ElementTree as ET
from xml.sax.saxutils import escape

ROOT = Path(os.environ.get("ASSIMILIS_S3_DIR", "/var/lib/assimilis-appflowy/files"))
ACCESS_KEY = os.environ.get("ASSIMILIS_S3_ACCESS_KEY", "")
PORT = int(os.environ.get("ASSIMILIS_S3_PORT", "7491"))
HOST = os.environ.get("ASSIMILIS_S3_HOST", "127.0.0.1")
MAX_OBJECT = int(os.environ.get("ASSIMILIS_S3_MAX_OBJECT_MB", "2048")) * 1024 * 1024
BUCKET_RE = re.compile(r"^[a-z0-9][a-z0-9.-]{1,62}$")
NS = "http://s3.amazonaws.com/doc/2006-03-01/"
_LOCK = threading.Lock()


def _now_iso(ts: float | None = None) -> str:
    return datetime.fromtimestamp(ts or time.time(), tz=timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.000Z")


def _bucket_dir(bucket: str) -> Path:
    if not BUCKET_RE.match(bucket or ""):
        raise KeyError("InvalidBucketName")
    return ROOT / bucket


def _obj_name(key: str) -> str:
    """One flat file per key: the key quoted, so "a" and "a/b" can both exist and nothing leaves the folder."""
    if not key or len(key.encode()) > 1024:
        raise KeyError("KeyTooLongError" if key else "InvalidArgument")
    return urllib.parse.quote(key, safe="")


# The store's own files start with "%" followed by letters, which a quoted key never does (quote writes "%25"), so no
# key can collide with them: "%meta-<name>" beside each object, "%uploads/" for multipart uploads, "%tmp-..." while
# a write is in progress.
def _meta_path(path: Path) -> Path:
    return path.with_name("%meta-" + path.name)


def _is_object(p: Path) -> bool:
    return p.is_file() and not p.name.startswith("%")


def _decode_aws_chunked(raw: bytes) -> bytes:
    """aws-chunked bodies (the SDK's streaming uploads): <hex size>[;ext]\\r\\n<data>\\r\\n ... 0\\r\\n[trailers]\\r\\n"""
    out, i = bytearray(), 0
    while True:
        j = raw.index(b"\r\n", i)
        size = int(raw[i:j].split(b";", 1)[0], 16)
        i = j + 2
        if size == 0:
            break
        out += raw[i:i + size]
        i += size + 2
    return bytes(out)


class Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"
    server_version = "AssimilisS3/1"

    def log_message(self, *args):
        pass

    # ---- answers ----
    def _send(self, status: int, body: bytes = b"", headers: dict | None = None, ctype: str = "application/xml"):
        self.send_response(status)
        for k, v in (headers or {}).items():
            self.send_header(k, v)
        if body or self.command != "HEAD":
            self.send_header("Content-Type", (headers or {}).get("Content-Type", ctype))
        if "Content-Length" not in (headers or {}):
            self.send_header("Content-Length", str(len(body)))
        self.send_header("x-amz-request-id", secrets.token_hex(8))
        self.end_headers()
        if body and self.command != "HEAD":
            self.wfile.write(body)

    def _error(self, status: int, code: str, msg: str = ""):
        body = (f'<?xml version="1.0" encoding="UTF-8"?><Error><Code>{escape(code)}</Code>'
                f"<Message>{escape(msg or code)}</Message></Error>").encode()
        self._send(status, b"" if self.command == "HEAD" else body)

    def _xml(self, inner: str, status: int = 200):
        self._send(status, ('<?xml version="1.0" encoding="UTF-8"?>' + inner).encode())

    # ---- request ----
    def _body(self) -> bytes:
        n = int(self.headers.get("Content-Length") or 0)
        if n > MAX_OBJECT + 1024 * 1024:
            raise ValueError("EntityTooLarge")
        raw = self.rfile.read(n) if n else b""
        enc = (self.headers.get("Content-Encoding") or "").lower()
        sha = (self.headers.get("x-amz-content-sha256") or "").upper()
        if "aws-chunked" in enc or sha.startswith("STREAMING-"):
            raw = _decode_aws_chunked(raw)
        return raw

    def _authorized(self, q: dict) -> bool:
        if not ACCESS_KEY:
            return True
        auth = self.headers.get("Authorization") or ""
        m = re.search(r"Credential=([^/,\s]+)/", auth)
        if not m:
            m = re.match(r"AWS ([^:\s]+):", auth)            # the older (V2) header form
        if m:
            return secrets.compare_digest(m.group(1), ACCESS_KEY)
        cred = (q.get("X-Amz-Credential") or [""])[0]
        if cred:                                   # a presigned link: the key, and not past its expiry
            if not secrets.compare_digest(cred.split("/", 1)[0], ACCESS_KEY):
                return False
            try:
                signed = datetime.strptime(q["X-Amz-Date"][0], "%Y%m%dT%H%M%SZ").replace(tzinfo=timezone.utc).timestamp()
                return time.time() <= signed + int(q.get("X-Amz-Expires", ["604800"])[0])
            except (KeyError, ValueError):
                return False
        old = (q.get("AWSAccessKeyId") or [""])[0]
        if old:                                    # an older (V2) presigned link: the key and its Expires time
            try:
                return secrets.compare_digest(old, ACCESS_KEY) and time.time() <= int(q.get("Expires", ["0"])[0])
            except ValueError:
                return False
        return False

    def _route(self):
        u = urllib.parse.urlsplit(self.path)
        path = u.path
        for prefix in ("/minio-api",):                 # the browser's presigned links, through nginx
            if path.startswith(prefix + "/"):
                path = path[len(prefix):]
        q = urllib.parse.parse_qs(u.query, keep_blank_values=True)
        parts = path.lstrip("/").split("/", 1)
        bucket = urllib.parse.unquote(parts[0]) if parts and parts[0] else ""
        key = urllib.parse.unquote(parts[1]) if len(parts) > 1 else ""
        return bucket, key, q

    def _handle(self):
        bucket, key, q = self._route()
        if not self._authorized(q):
            return self._error(403, "AccessDenied")
        if not bucket:
            if self.command == "GET":
                names = sorted(p.name for p in ROOT.iterdir() if p.is_dir()) if ROOT.exists() else []
                return self._xml(f'<ListAllMyBucketsResult xmlns="{NS}"><Buckets>' + "".join(
                    f"<Bucket><Name>{escape(n)}</Name><CreationDate>{_now_iso()}</CreationDate></Bucket>" for n in names)
                    + "</Buckets></ListAllMyBucketsResult>")
            return self._error(405, "MethodNotAllowed")
        try:
            bdir = _bucket_dir(bucket)
        except KeyError as e:
            return self._error(400, str(e.args[0]))
        if not key:
            return self._bucket_op(bdir, bucket, q)
        if not bdir.is_dir():
            return self._error(404, "NoSuchBucket")
        try:
            name = _obj_name(key)
        except KeyError as e:
            return self._error(400, str(e.args[0]))
        return self._object_op(bdir, bucket, key, name, q)

    def _bucket_op(self, bdir: Path, bucket: str, q: dict):
        c = self.command
        if c == "PUT":
            bdir.mkdir(parents=True, exist_ok=True)
            return self._send(200, headers={"Location": "/" + bucket})
        if not bdir.is_dir():
            return self._error(404, "NoSuchBucket")
        if c == "HEAD":
            return self._send(200)
        if c == "POST" and "delete" in q:
            doc = ET.fromstring(self._body())
            keys = [el.text or "" for el in doc.iter() if el.tag.endswith("Key")]
            done = []
            for k in keys:
                try:
                    p = bdir / _obj_name(k)
                except KeyError:
                    continue
                for f in (p, _meta_path(p)):
                    if f.exists():
                        f.unlink()
                done.append(k)
            return self._xml(f'<DeleteResult xmlns="{NS}">' + "".join(f"<Deleted><Key>{escape(k)}</Key></Deleted>" for k in done) + "</DeleteResult>")
        if c == "GET":
            prefix = (q.get("prefix") or [""])[0]
            token = (q.get("continuation-token") or q.get("start-after") or [""])[0]
            try:
                max_keys = max(1, min(1000, int((q.get("max-keys") or ["1000"])[0])))
            except ValueError:
                max_keys = 1000
            keys = sorted(urllib.parse.unquote(p.name) for p in bdir.iterdir() if _is_object(p))
            keys = [k for k in keys if k.startswith(prefix) and (not token or k > token)]
            page, more = keys[:max_keys], len(keys) > max_keys
            items = ""
            for k in page:
                p = bdir / _obj_name(k)
                st = p.stat()
                meta = self._meta(p)
                items += (f"<Contents><Key>{escape(k)}</Key><LastModified>{_now_iso(st.st_mtime)}</LastModified>"
                          f'<ETag>"{meta.get("etag", "")}"</ETag><Size>{st.st_size}</Size><StorageClass>STANDARD</StorageClass></Contents>')
            nxt = f"<NextContinuationToken>{escape(page[-1])}</NextContinuationToken>" if more and page else ""
            return self._xml(f'<ListBucketResult xmlns="{NS}"><Name>{escape(bucket)}</Name><Prefix>{escape(prefix)}</Prefix>'
                             f"<KeyCount>{len(page)}</KeyCount><MaxKeys>{max_keys}</MaxKeys>"
                             f"<IsTruncated>{'true' if more else 'false'}</IsTruncated>{nxt}{items}</ListBucketResult>")
        if c == "DELETE":
            try:
                bdir.rmdir()
            except OSError:
                return self._error(409, "BucketNotEmpty")
            return self._send(204)
        return self._error(405, "MethodNotAllowed")

    @staticmethod
    def _meta(p: Path) -> dict:
        try:
            return json.loads(_meta_path(p).read_text())
        except (OSError, ValueError):
            return {}

    def _write(self, p: Path, data: bytes, ctype: str) -> str:
        etag = hashlib.md5(data).hexdigest()
        tmp = p.with_name("%tmp-" + secrets.token_hex(6))
        tmp.write_bytes(data)
        os.replace(tmp, p)
        _meta_path(p).write_text(json.dumps({"etag": etag, "type": ctype or "application/octet-stream"}))
        return etag

    def _object_op(self, bdir: Path, bucket: str, key: str, name: str, q: dict):
        c = self.command
        p = bdir / name
        uploads = bdir / "%uploads"
        if c == "POST" and "uploads" in q:                                    # start a multipart upload
            uid = secrets.token_hex(16)
            d = uploads / uid
            d.mkdir(parents=True)
            (d / "info.json").write_text(json.dumps({"key": key, "type": self.headers.get("Content-Type") or ""}))
            return self._xml(f'<InitiateMultipartUploadResult xmlns="{NS}"><Bucket>{escape(bucket)}</Bucket>'
                             f"<Key>{escape(key)}</Key><UploadId>{uid}</UploadId></InitiateMultipartUploadResult>")
        uid = (q.get("uploadId") or [""])[0]
        if uid:
            if not re.fullmatch(r"[0-9a-f]{32}", uid) or not (uploads / uid).is_dir():
                return self._error(404, "NoSuchUpload")
            d = uploads / uid
            if c == "PUT":                                                    # one part
                try:
                    n = int((q.get("partNumber") or [""])[0])
                except ValueError:
                    return self._error(400, "InvalidArgument")
                if not 1 <= n <= 10000:
                    return self._error(400, "InvalidArgument")
                data = self._body()
                (d / f"{n:05d}.part").write_bytes(data)
                return self._send(200, headers={"ETag": f'"{hashlib.md5(data).hexdigest()}"'})
            if c == "POST":                                                   # put the parts together
                doc = ET.fromstring(self._body() or b"<x/>")
                nums = sorted(int(el.text) for el in doc.iter() if el.tag.endswith("PartNumber"))
                info = json.loads((d / "info.json").read_text())
                with _LOCK:
                    total = sum((d / f"{n:05d}.part").stat().st_size for n in nums)
                    if total > MAX_OBJECT:
                        return self._error(400, "EntityTooLarge")
                    data = b"".join((d / f"{n:05d}.part").read_bytes() for n in nums)
                    etag = self._write(p, data, info.get("type"))
                    shutil.rmtree(d, ignore_errors=True)
                return self._xml(f'<CompleteMultipartUploadResult xmlns="{NS}"><Bucket>{escape(bucket)}</Bucket>'
                                 f'<Key>{escape(key)}</Key><ETag>"{etag}-{len(nums)}"</ETag></CompleteMultipartUploadResult>')
            if c == "DELETE":
                shutil.rmtree(d, ignore_errors=True)
                return self._send(204)
            return self._error(405, "MethodNotAllowed")
        if c == "PUT":
            data = self._body()
            if len(data) > MAX_OBJECT:
                return self._error(400, "EntityTooLarge")
            etag = self._write(p, data, self.headers.get("Content-Type") or "")
            return self._send(200, headers={"ETag": f'"{etag}"'})
        if c in ("GET", "HEAD"):
            if not p.is_file():
                return self._error(404, "NoSuchKey")
            meta = self._meta(p)
            size = p.stat().st_size
            headers = {"ETag": f'"{meta.get("etag", "")}"', "Last-Modified": formatdate(p.stat().st_mtime, usegmt=True),
                       "Content-Type": meta.get("type") or "application/octet-stream", "Accept-Ranges": "bytes"}
            start, end, status = 0, size - 1, 200
            m = re.match(r"^bytes=(\d*)-(\d*)$", self.headers.get("Range") or "")
            if m and size and (m.group(1) or m.group(2)):
                if m.group(1):
                    start, end = int(m.group(1)), min(int(m.group(2) or size - 1), size - 1)
                else:
                    start = max(0, size - int(m.group(2)))
                if start > end:
                    return self._error(416, "InvalidRange")
                status = 206
                headers["Content-Range"] = f"bytes {start}-{end}/{size}"
            headers["Content-Length"] = str(end - start + 1 if size else 0)
            self.send_response(status)
            for k, v in headers.items():
                self.send_header(k, v)
            self.end_headers()
            if c == "GET" and size:
                with open(p, "rb") as fh:
                    fh.seek(start)
                    left = end - start + 1
                    while left > 0:
                        chunk = fh.read(min(1 << 20, left))
                        if not chunk:
                            break
                        self.wfile.write(chunk)
                        left -= len(chunk)
            return None
        if c == "DELETE":
            for f in (p, _meta_path(p)):
                if f.exists():
                    f.unlink()
            return self._send(204)
        return self._error(405, "MethodNotAllowed")

    def _safe(self):
        try:
            self._handle()
        except ValueError as e:
            self._error(400, str(e) if str(e) == "EntityTooLarge" else "MalformedXML")
        except ET.ParseError:
            self._error(400, "MalformedXML")
        except Exception:                          # never leak a traceback to a client
            self._error(500, "InternalError")

    do_GET = do_PUT = do_POST = do_DELETE = do_HEAD = _safe


def main():
    ROOT.mkdir(parents=True, exist_ok=True)
    srv = ThreadingHTTPServer((HOST, PORT), Handler)
    srv.daemon_threads = True
    srv.serve_forever()


if __name__ == "__main__":
    main()
