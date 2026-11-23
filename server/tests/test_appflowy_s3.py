"""Assimilis's own file store for AppFlowy (deployment/assimilis-real-apps/appflowy/assimilis_s3.py).

Owner, 2026-11-21: keep AppFlowy's backend, but fit Assimilis's backend where it can. MinIO's open-source server is
archived, so Assimilis answers AppFlowy-Cloud's S3 calls itself, from a folder it owns. Tested with the official AWS
client (boto3), the way AppFlowy's Rust SDK talks to it: path-style, V4 signatures, multipart, presigned links."""
import importlib.util
import threading
import time
import urllib.error
import urllib.request
from http.server import ThreadingHTTPServer
from pathlib import Path

import pytest

boto3 = pytest.importorskip("boto3")
from botocore.config import Config  # noqa: E402
from botocore.exceptions import ClientError  # noqa: E402

SRC = Path(__file__).resolve().parent.parent / "deployment" / "assimilis-real-apps" / "appflowy" / "assimilis_s3.py"


@pytest.fixture
def s3(tmp_path):
    spec = importlib.util.spec_from_file_location("assimilis_s3", SRC)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    mod.ROOT, mod.ACCESS_KEY = tmp_path / "files", "testkey"
    mod.ROOT.mkdir()
    srv = ThreadingHTTPServer(("127.0.0.1", 0), mod.Handler)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    url = f"http://127.0.0.1:{srv.server_address[1]}"

    def client(key="testkey", sig="s3v4"):
        return boto3.client("s3", endpoint_url=url, aws_access_key_id=key, aws_secret_access_key="x", region_name="us-east-1",
                            config=Config(signature_version=sig, s3={"addressing_style": "path"}))
    yield client, mod.ROOT, url
    srv.shutdown()


def test_objects_bucket_list_and_ranges(s3):
    client, root, _ = s3
    c = client()
    c.create_bucket(Bucket="appflowy")
    c.head_bucket(Bucket="appflowy")
    c.put_object(Bucket="appflowy", Key="ws/v1/blob/page/a b.png", Body=b"hello", ContentType="image/png")
    c.put_object(Bucket="appflowy", Key="ws", Body=b"x")                      # "ws" and "ws/..." both exist
    h = c.head_object(Bucket="appflowy", Key="ws/v1/blob/page/a b.png")
    assert h["ContentLength"] == 5 and h["ContentType"] == "image/png"
    assert c.get_object(Bucket="appflowy", Key="ws/v1/blob/page/a b.png", Range="bytes=1-3")["Body"].read() == b"ell"
    assert [o["Key"] for o in c.list_objects_v2(Bucket="appflowy", Prefix="ws/")["Contents"]] == ["ws/v1/blob/page/a b.png"]
    c.delete_objects(Bucket="appflowy", Delete={"Objects": [{"Key": "ws"}]})
    c.delete_object(Bucket="appflowy", Key="ws/v1/blob/page/a b.png")
    assert c.list_objects_v2(Bucket="appflowy")["KeyCount"] == 0
    with pytest.raises(ClientError) as e:
        c.get_object(Bucket="appflowy", Key="nope")
    assert e.value.response["Error"]["Code"] == "NoSuchKey"


def test_multipart_upload(s3):
    client, _, _ = s3
    c = client()
    c.create_bucket(Bucket="appflowy")
    m = c.create_multipart_upload(Bucket="appflowy", Key="big.bin", ContentType="application/zip")
    parts = [c.upload_part(Bucket="appflowy", Key="big.bin", PartNumber=n, UploadId=m["UploadId"], Body=body)
             for n, body in ((1, b"A" * 5 * 1024 * 1024), (2, b"B" * 10))]
    c.complete_multipart_upload(Bucket="appflowy", Key="big.bin", UploadId=m["UploadId"], MultipartUpload={
        "Parts": [{"PartNumber": i + 1, "ETag": p["ETag"]} for i, p in enumerate(parts)]})
    assert c.head_object(Bucket="appflowy", Key="big.bin")["ContentLength"] == 5 * 1024 * 1024 + 10


@pytest.mark.parametrize("sig", ["s3", "s3v4"])
def test_presigned_links_through_nginx_path_and_expiry(s3, sig):
    client, _, url = s3
    c = client(sig=sig)
    c.create_bucket(Bucket="appflowy")
    c.put_object(Bucket="appflowy", Key="doc.png", Body=b"img")
    link = c.generate_presigned_url("get_object", Params={"Bucket": "appflowy", "Key": "doc.png"}, ExpiresIn=60)
    assert urllib.request.urlopen(link.replace(url + "/", url + "/minio-api/")).read() == b"img"   # as nginx sends it
    old = c.generate_presigned_url("get_object", Params={"Bucket": "appflowy", "Key": "doc.png"}, ExpiresIn=-10)
    with pytest.raises(urllib.error.HTTPError) as e:
        urllib.request.urlopen(old)
    assert e.value.code == 403


def test_wrong_key_refused_and_nothing_leaves_the_folder(s3):
    client, root, _ = s3
    c = client()
    c.create_bucket(Bucket="appflowy")
    with pytest.raises(ClientError) as e:
        client(key="wrong").list_objects_v2(Bucket="appflowy")
    assert e.value.response["Error"]["Code"] == "AccessDenied"
    c.put_object(Bucket="appflowy", Key="../../escape", Body=b"z")
    assert not (root.parent.parent / "escape").exists()
    assert [o["Key"] for o in c.list_objects_v2(Bucket="appflowy")["Contents"]] == ["../../escape"]
