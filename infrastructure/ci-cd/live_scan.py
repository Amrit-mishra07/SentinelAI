"""Exercise a public GitHub scan through a fresh Compose stack's HTTP API."""
import os
import re
import secrets
import time
from uuid import uuid4

import requests


API = "http://127.0.0.1:8000/api"
ENGINES = ("bandit", "eslint", "semgrep")
TIME_LIMIT_SECONDS = 600


def request(session, method, path, **kwargs):
    response = session.request(method, API + path, timeout=15, **kwargs)
    response.raise_for_status()
    return response


def failure_reason(scan):
    # Worker exceptions may include SQL parameters or scanner output. Only print
    # known application messages and engine names in the public workflow log.
    message = scan.get("error_message")
    if message in (
        "Git clone failed; check repository access and branch",
        "Git clone timed out; check network access and repository size",
        "Repository checkout exceeds 500 MiB",
        "AI analysis or report dispatch failed; retry the scan",
        "Report generation failed",
    ):
        return message
    engines = scan.get("engine_results") or {}
    failed = [name for name in ENGINES if engines.get(name, {}).get("status") == "failed"]
    if failed:
        return "Scanner failure: " + ", ".join(failed)
    return "Worker reported an error. Check the worker diagnostics."


def wait_for_scan(session, scan_id):
    deadline = time.monotonic() + TIME_LIMIT_SECONDS
    last_stage = "pending"
    print(f"Scan {scan_id} submitted", flush=True)
    while time.monotonic() < deadline:
        scan = request(session, "GET", f"/scan/{scan_id}").json()
        if scan["status"] == "failed":
            raise RuntimeError(f"Scan {scan_id} failed (last observed stage: {last_stage}). {failure_reason(scan)}")
        if scan["stage"] != last_stage:
            last_stage = scan["stage"]
            print(f"Scan {scan_id}: {last_stage}", flush=True)
        if scan["status"] == "completed":
            return scan
        time.sleep(3)
    raise TimeoutError(f"Scan {scan_id} exceeded {TIME_LIMIT_SECONDS}s at stage {last_stage}")


def main():
    repository = os.environ["SCAN_REPOSITORY"]
    branch = os.environ["SCAN_BRANCH"]
    expected_sha = os.environ["SCAN_SHA"]
    if not re.fullmatch(r"[0-9a-f]{40}", expected_sha):
        raise ValueError("SCAN_SHA must be a full Git commit SHA")

    credentials = {"email": f"acceptance-{uuid4().hex}@example.com", "password": secrets.token_urlsafe(32)}
    with requests.Session() as session:
        request(session, "POST", "/auth/register", json=credentials)
        login = request(session, "POST", "/auth/login", json=credentials).json()
        session.headers["Authorization"] = "Bearer " + login["access_token"]
        repo = request(session, "POST", "/repository/connect", json={
            "url": f"https://github.com/{repository}", "branch": branch,
        }).json()
        scan_id = request(session, "POST", "/scan/create", json={
            "repository": repo["id"], "branch": branch,
        }).json()["id"]
        scan = wait_for_scan(session, scan_id)
        if scan["branch"] != branch or scan["commit_hash"] != expected_sha:
            raise RuntimeError(f"Expected {branch} at {expected_sha}, scanned {scan['branch']} at {scan['commit_hash']}")
        results = scan.get("engine_results") or {}
        for name in ENGINES:
            if results.get(name, {}).get("status") != "success":
                raise RuntimeError(f"Missing successful result for {name} in scan {scan_id}")

        report = request(session, "GET", f"/report/{scan_id}", params={"limit": 1}).json()
        if not report or report["status"] != "ready" or not report["pdf_ready"]:
            raise RuntimeError(f"Report for completed scan {scan_id} is unavailable")
        if (report["scan_id"], report["branch"], report["commit_hash"]) != (scan_id, branch, expected_sha):
            raise RuntimeError(f"Report does not match scan {scan_id} and expected commit {expected_sha}")
        pdf = request(session, "GET", f"/report/{scan_id}/download")
        if (pdf.headers.get("Content-Type") != "application/pdf" or not pdf.content.startswith(b"%PDF-")
                or not pdf.content.rstrip().endswith(b"%%EOF")):
            raise RuntimeError(f"Report download for {scan_id} is not a complete PDF")
        print(f"Verified {repository}@{expected_sha}: {', '.join(ENGINES)} succeeded; "
              f"downloaded {len(pdf.content)} PDF bytes for scan {scan_id}.", flush=True)


if __name__ == "__main__":
    main()
