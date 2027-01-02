#!/usr/bin/env python3
"""
End-to-end Docker Compose smoke test for Kultura (no GPU required).

Waits for gateway (/healthz, /readyz) and frontend availability, authenticates
as the configured test admin, validates /api/providers with the mock provider
enabled, loads the mock model, and exercises POST /v1/chat/completions.
"""

import json
import os
import sys
import time
import urllib.error
import urllib.request
from typing import Any, Callable, Dict, Optional, Tuple


GATEWAY_URL = os.environ.get("KULTURA_GATEWAY_URL", "http://127.0.0.1:8000").rstrip("/")
FRONTEND_URL = os.environ.get("KULTURA_FRONTEND_URL", "http://127.0.0.1:3000").rstrip("/")
ADMIN_ID = os.environ.get("CI_ADMIN_ID", "admin@example.com")
ADMIN_PASS = os.environ.get("CI_ADMIN_PASS", "")
READINESS_TIMEOUT_S = int(os.environ.get("CI_READINESS_TIMEOUT_S", "120"))
POLL_INTERVAL_S = 2.0


def _http_request(
    method: str,
    url: str,
    *,
    headers: Optional[Dict[str, str]] = None,
    json_body: Optional[Dict[str, Any]] = None,
    timeout_s: float = 15.0,
) -> Tuple[int, str]:
    data: Optional[bytes] = None
    req_headers = dict(headers or {})
    if json_body is not None:
        data = json.dumps(json_body).encode("utf-8")
        req_headers.setdefault("Content-Type", "application/json")

    req = urllib.request.Request(url, data=data, headers=req_headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=timeout_s) as resp:
            return resp.status, resp.read().decode("utf-8", errors="replace")
    except urllib.error.HTTPError as exc:
        body = exc.read().decode("utf-8", errors="replace") if exc.fp else ""
        return exc.code, body


def wait_for_endpoint(
    label: str,
    url: str,
    validator: Callable[[int, str], bool],
    timeout_s: int = READINESS_TIMEOUT_S,
) -> None:
    deadline = time.monotonic() + timeout_s
    last_detail = "no response yet"
    attempt = 0

    while time.monotonic() < deadline:
        attempt += 1
        try:
            status, body = _http_request("GET", url, timeout_s=5.0)
            if validator(status, body):
                print(f"[PASS] {label} ready ({url}) after {attempt} attempt(s) [HTTP {status}]")
                return
            last_detail = f"HTTP {status}: {body[:200]}"
        except Exception as exc:
            last_detail = f"{type(exc).__name__}: {exc}"
        time.sleep(POLL_INTERVAL_S)

    raise RuntimeError(f"{label} ({url}) did not become ready within {timeout_s}s. Last error: {last_detail}")


def _is_healthz_ok(status: int, body: str) -> bool:
    if status != 200:
        return False
    return json.loads(body).get("status") == "ok"


def _is_readyz_ok(status: int, body: str) -> bool:
    if status != 200:
        return False
    return json.loads(body).get("status") == "ready"


def _is_frontend_ok(status: int, _body: str) -> bool:
    return status == 200


def login() -> str:
    if not ADMIN_PASS:
        raise RuntimeError("CI_ADMIN_PASS environment variable is required")

    status, body = _http_request(
        "POST",
        f"{GATEWAY_URL}/api/auth/login",
        json_body={"username_or_email": ADMIN_ID, "password": ADMIN_PASS},
    )
    if status != 200:
        raise RuntimeError(f"POST /api/auth/login failed with HTTP {status}: {body[:300]}")

    payload = json.loads(body)
    token = payload.get("access_token")
    if not token:
        raise RuntimeError("Login response did not include access_token")
    print("[PASS] Authenticated via POST /api/auth/login")
    return token


def test_providers(token: str) -> None:
    status, body = _http_request(
        "GET",
        f"{GATEWAY_URL}/api/providers",
        headers={"Authorization": f"Bearer {token}"},
    )
    if status != 200:
        raise RuntimeError(f"GET /api/providers failed with HTTP {status}: {body[:300]}")

    providers = json.loads(body)
    if not isinstance(providers, list) or not providers:
        raise RuntimeError(f"GET /api/providers returned unexpected payload: {body[:300]}")

    mock_entries = [p for p in providers if isinstance(p, dict) and p.get("name") == "mock"]
    if not mock_entries:
        names = [p.get("name") for p in providers if isinstance(p, dict)]
        raise RuntimeError(f"Mock provider missing from /api/providers. Found: {names}")

    if mock_entries[0].get("status") != "running":
        raise RuntimeError(f"Expected mock provider status='running', got: {mock_entries[0]}")

    print(f"[PASS] GET /api/providers returned {len(providers)} provider(s), including running 'mock'")


def load_mock_model(token: str, model_id: str = "mock-chat-7b") -> None:
    status, body = _http_request(
        "POST",
        f"{GATEWAY_URL}/api/providers/mock/load",
        headers={"Authorization": f"Bearer {token}"},
        json_body={"model": model_id},
        timeout_s=30.0,
    )
    if status != 200:
        raise RuntimeError(f"POST /api/providers/mock/load failed with HTTP {status}: {body[:300]}")

    events = []
    for line in body.splitlines():
        if line.startswith("data: "):
            try:
                events.append(json.loads(line[6:]))
            except json.JSONDecodeError:
                pass

    errors = [e for e in events if e.get("step") == "error"]
    if errors:
        raise RuntimeError(f"Mock model load emitted error event: {errors[0]}")

    if not any(e.get("step") == "ready" for e in events):
        raise RuntimeError(f"Mock model load did not reach ready state: {body[:400]}")

    print(f"[PASS] Loaded mock model '{model_id}' via POST /api/providers/mock/load")


def test_chat_completion(token: str, model_id: str = "mock-chat-7b") -> None:
    status, body = _http_request(
        "POST",
        f"{GATEWAY_URL}/v1/chat/completions",
        headers={"Authorization": f"Bearer {token}"},
        json_body={
            "provider": "mock",
            "model": model_id,
            "messages": [{"role": "user", "content": "Hello from CI smoke test"}],
            "stream": False,
        },
        timeout_s=30.0,
    )
    if status != 200:
        raise RuntimeError(f"POST /v1/chat/completions failed with HTTP {status}: {body[:400]}")

    data = json.loads(body)
    if data.get("object") != "chat.completion":
        raise RuntimeError(f"Unexpected completion object: {data.get('object')}")

    choices = data.get("choices")
    if not isinstance(choices, list) or not choices:
        raise RuntimeError(f"Missing choices in completion response: {body[:400]}")

    message = choices[0].get("message") or {}
    if message.get("role") != "assistant":
        raise RuntimeError(f"Unexpected assistant role: {message.get('role')}")

    content = message.get("content")
    if not isinstance(content, str) or not content.strip():
        raise RuntimeError(f"Empty completion content in response: {body[:400]}")
    if "mock engine" not in content:
        raise RuntimeError(f"Unexpected mock completion content: {content!r}")

    usage = data.get("usage") or {}
    if not isinstance(usage.get("total_tokens"), int) or usage["total_tokens"] <= 0:
        raise RuntimeError(f"Invalid usage metrics in completion response: {usage}")

    print(f"[PASS] POST /v1/chat/completions returned valid response ({usage['total_tokens']} total tokens)")


def main() -> int:
    wait_for_endpoint("Gateway /healthz", f"{GATEWAY_URL}/healthz", _is_healthz_ok)
    wait_for_endpoint("Gateway /readyz", f"{GATEWAY_URL}/readyz", _is_readyz_ok)
    wait_for_endpoint("Frontend /", f"{FRONTEND_URL}/", _is_frontend_ok)

    token = login()
    test_providers(token)
    load_mock_model(token)
    test_chat_completion(token)
    print("[PASS] All Docker Compose E2E smoke tests passed.")
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except Exception as exc:
        print(f"[FAIL] {exc}", file=sys.stderr)
        sys.exit(1)
