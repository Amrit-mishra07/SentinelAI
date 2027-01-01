"""Send bounded source-only archives to the credential-free scanner container."""
import os
from pathlib import Path
import random
import tarfile
import tempfile
import time
from urllib.parse import urlsplit
import requests

SOURCE_EXTENSIONS = {".py", ".js", ".jsx", ".ts", ".tsx"}
EXCLUDED = {".git", "node_modules", ".venv", "venv", "dist", "build", "__pycache__"}
MAX_ARCHIVE_BYTES = 64 * 1024**2
RETRYABLE_STATUSES = {429, 503}


def _scanner_timeout() -> int:
    raw = os.getenv("SCANNER_TIMEOUT_SECONDS", "300")
    try:
        value = int(raw)
    except ValueError as exc:
        raise ValueError("SCANNER_TIMEOUT_SECONDS must be a positive integer") from exc
    if value <= 0:
        raise ValueError("SCANNER_TIMEOUT_SECONDS must be a positive integer")
    return value


def _retry_delay(response: requests.Response | None, attempt: int, base: float) -> float:
    if response is not None:
        headers = getattr(response, "headers", None)
        retry_after = headers.get("Retry-After") if hasattr(headers, "get") else None
        if isinstance(retry_after, str):
            try:
                parsed = float(retry_after.strip())
                if parsed >= 0:
                    return min(parsed, 30.0)
            except ValueError:
                pass
    return min(base * (2 ** attempt) + random.uniform(0.0, base), 30.0)


def _tar_entry_bytes(size: int) -> int:
    """Header (512B) + data rounded up to 512B tar blocks + end-of-archive slack."""
    return 512 + ((max(size, 0) + 511) // 512) * 512


def scan_remote(repository: str) -> dict:
    root = Path(repository).resolve(strict=True)
    url = os.environ["SCANNER_SERVICE_URL"].rstrip("/")
    parsed = urlsplit(url)
    if parsed.scheme not in {"http", "https"} or not parsed.netloc:
        raise ValueError("SCANNER_SERVICE_URL must be a valid http or https URL")
    token = os.getenv("SCANNER_SERVICE_TOKEN", "")
    if not token:
        raise ValueError("Scanner service authentication is not configured")
    timeout = (5, _scanner_timeout() + 30)
    try:
        max_retries = max(0, int(os.getenv("SCANNER_MAX_RETRIES", "3")))
        base_delay = max(0.0, float(os.getenv("SCANNER_RETRY_BASE_SECONDS", "0.5")))
    except ValueError as exc:
        raise ValueError("Invalid scanner retry configuration") from exc

    with tempfile.TemporaryFile() as archive:
        with tarfile.open(fileobj=archive, mode="w") as bundle:
            for directory, directories, files in os.walk(root, followlinks=False):
                directories[:] = [d for d in directories if d not in EXCLUDED and not Path(directory, d).is_symlink()]
                for name in files:
                    path = Path(directory, name)
                    if path.suffix not in SOURCE_EXTENSIONS or path.is_symlink():
                        continue
                    relative = path.relative_to(root).as_posix()
                    info = bundle.gettarinfo(str(path), arcname=relative)
                    if not info.isfile():
                        continue
                    # Enforce limit before copying file bytes into /tmp archive.
                    if archive.tell() + _tar_entry_bytes(info.size) + 1024 > MAX_ARCHIVE_BYTES:
                        raise ValueError("Source archive exceeds the scanner service limit of 64 MiB")
                    with path.open("rb") as source:
                        bundle.addfile(info, source)
        size = archive.tell()
        if size > MAX_ARCHIVE_BYTES:
            raise ValueError("Source archive exceeds the scanner service limit of 64 MiB")
        response = None
        for attempt in range(max_retries + 1):
            archive.seek(0)
            try:
                response = requests.post(url + "/scan", data=archive, headers={
                    "Authorization": "Bearer " + token, "Content-Type": "application/x-tar",
                    "Content-Length": str(size),
                }, timeout=timeout, allow_redirects=False)
            except requests.ConnectionError:
                if attempt < max_retries:
                    time.sleep(_retry_delay(None, attempt, base_delay))
                    continue
                raise RuntimeError("Isolated scanner service could not be reached")
            if response.status_code in RETRYABLE_STATUSES and attempt < max_retries:
                time.sleep(_retry_delay(response, attempt, base_delay))
                continue
            break
    if response is None or response.status_code != 200:
        code = response.status_code if response is not None else "unavailable"
        raise RuntimeError(f"Isolated scanner service failed (HTTP {code})")
    result = response.json()
    if (not isinstance(result, dict) or result.get("status") not in {"success", "failed"}
            or not isinstance(result.get("engines_results"), dict)
            or not isinstance(result.get("vulnerabilities"), list)):
        raise RuntimeError("Isolated scanner service returned an invalid response")
    return result
