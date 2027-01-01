"""Private scanner transport rejects archive traversal and never uploads credentials."""
import io
import importlib
from pathlib import Path
import sys
import tarfile
from unittest.mock import MagicMock, patch
import pytest

ROOT = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(ROOT / "apps/aipcsr-worker"))
sys.path.insert(0, str(ROOT / "core/scanner-core"))
from scanner_service import extract_sources
from remote import scan_remote


def archive(entries):
    stream = io.BytesIO()
    with tarfile.open(fileobj=stream, mode="w") as bundle:
        for name, content, kind in entries:
            info = tarfile.TarInfo(name)
            info.type = kind
            info.size = len(content)
            bundle.addfile(info, io.BytesIO(content))
    stream.seek(0)
    return stream


@pytest.mark.parametrize("name,kind", [
    ("../escape.py", tarfile.REGTYPE), ("/escape.py", tarfile.REGTYPE),
    (".git/config.py", tarfile.REGTYPE), ("link.py", tarfile.SYMTYPE),
    ("credentials.env", tarfile.REGTYPE), ("path\\escape.py", tarfile.REGTYPE),
])
def test_unsafe_archives_rejected(tmp_path, name, kind):
    with pytest.raises(ValueError):
        extract_sources(archive([(name, b"secret", kind)]), tmp_path)


def test_only_regular_supported_source_files_extracted(tmp_path):
    extract_sources(archive([("src/code.py", b"print('safe')", tarfile.REGTYPE)]), tmp_path)
    assert (tmp_path / "src/code.py").read_bytes() == b"print('safe')"


def test_remote_upload_excludes_credentials_and_symlinks(tmp_path, monkeypatch):
    monkeypatch.setenv("SCANNER_SERVICE_URL", "http://scanner:9000")
    monkeypatch.setenv("SCANNER_SERVICE_TOKEN", "private-scanner-token")
    (tmp_path / "source.py").write_text("print('safe')")
    (tmp_path / ".env").write_text("TOKEN=not-for-scanner")
    (tmp_path / "link.py").symlink_to(tmp_path / ".env")
    response = MagicMock(status_code=200)
    response.json.return_value = {"status": "success", "engines_results": {}, "vulnerabilities": []}
    def receive(url, **kwargs):
        assert url == "http://scanner:9000/scan"
        assert kwargs["allow_redirects"] is False
        assert kwargs["headers"]["Authorization"] == "Bearer private-scanner-token"
        with tarfile.open(fileobj=kwargs["data"], mode="r:") as bundle:
            assert bundle.getnames() == ["source.py"]
        return response
    with patch("remote.requests.post", side_effect=receive):
        assert scan_remote(str(tmp_path))["status"] == "success"


def test_remote_failure_never_becomes_clean_result(tmp_path, monkeypatch):
    monkeypatch.setenv("SCANNER_SERVICE_URL", "http://scanner:9000")
    monkeypatch.setenv("SCANNER_SERVICE_TOKEN", "private")
    monkeypatch.setenv("SCANNER_MAX_RETRIES", "0")
    with patch("remote.requests.post", return_value=MagicMock(status_code=503)):
        with pytest.raises(RuntimeError, match="HTTP 503"):
            scan_remote(str(tmp_path))


def test_remote_retries_429_and_succeeds(tmp_path, monkeypatch):
    monkeypatch.setenv("SCANNER_SERVICE_URL", "http://scanner:9000")
    monkeypatch.setenv("SCANNER_SERVICE_TOKEN", "private")
    monkeypatch.setenv("SCANNER_MAX_RETRIES", "2")
    monkeypatch.setenv("SCANNER_RETRY_BASE_SECONDS", "0")
    (tmp_path / "source.py").write_text("x = 1\n")
    busy = MagicMock(status_code=429, headers={"Retry-After": "0"})
    ok = MagicMock(status_code=200)
    ok.json.return_value = {"status": "success", "engines_results": {}, "vulnerabilities": []}
    with patch("remote.requests.post", side_effect=[busy, ok]) as post, patch("remote.time.sleep"):
        result = scan_remote(str(tmp_path))
    assert result["status"] == "success"
    assert post.call_count == 2


def test_remote_rejects_oversized_file_before_adding_to_archive(tmp_path, monkeypatch):
    monkeypatch.setenv("SCANNER_SERVICE_URL", "http://scanner:9000")
    monkeypatch.setenv("SCANNER_SERVICE_TOKEN", "private")
    (tmp_path / "huge.py").write_text("x = 1\n")
    fake_info = tarfile.TarInfo("huge.py")
    fake_info.type = tarfile.REGTYPE
    fake_info.size = 65 * 1024**2
    with patch("remote.tarfile.TarFile.gettarinfo", return_value=fake_info), \
         patch("remote.tarfile.TarFile.addfile") as addfile:
        with pytest.raises(ValueError, match="64 MiB"):
            scan_remote(str(tmp_path))
        addfile.assert_not_called()


def test_scanner_endpoint_auth_non_ascii_and_gate_busy(monkeypatch):
    from fastapi.testclient import TestClient
    import scanner_service
    monkeypatch.setenv("SCANNER_SERVICE_TOKEN", "expected-secret")
    monkeypatch.setenv("SCANNER_SERVICE_PROCESS", "1")
    client = TestClient(scanner_service.app)
    assert client.post("/scan", headers={"Authorization": "Bearer wrong"}).status_code == 403
    assert scanner_service.scan.__name__ == "scan"
    # Direct non-ASCII check via ASGI-like request stub avoids httpx latin-1 client limits.
    class FakeRequest:
        headers = {"Authorization": "Bearer \u2603secret"}
        async def stream(self):
            yield b"should-not-read"
    import asyncio
    with pytest.raises(scanner_service.HTTPException) as auth_err:
        asyncio.run(scanner_service.scan(FakeRequest()))
    assert auth_err.value.status_code == 403

    assert scanner_service.GATE.acquire(blocking=False)
    try:
        resp = client.post("/scan", headers={"Authorization": "Bearer expected-secret"}, content=b"data")
        assert resp.status_code == 429
    finally:
        scanner_service.GATE.release()
