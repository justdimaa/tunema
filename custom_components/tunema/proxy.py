"""Authenticated static SPA + HTTP/WebSocket reverse proxy to Music Assistant."""

from __future__ import annotations

import asyncio
import hashlib
import hmac
import json
import logging
import mimetypes
import secrets
import time
from dataclasses import dataclass
from pathlib import Path
from typing import Any
from urllib.parse import urlparse

import aiohttp
from aiohttp import WSMsgType, web
from homeassistant.components.http import HomeAssistantView
from homeassistant.core import HomeAssistant
from homeassistant.helpers.aiohttp_client import async_get_clientsession
from homeassistant.helpers.storage import Store

from .const import (
    BOOTSTRAP_CODE_TTL_SECONDS,
    DEFAULT_PANEL_PATH,
    DEFAULT_SIDEBAR_TITLE,
    SERVER_TOKEN_SENTINEL,
    SESSION_COOKIE_NAME,
    SESSION_TTL_SECONDS,
    VERSION,
)

_LOGGER = logging.getLogger(__name__)

HOP_BY_HOP_HEADERS = frozenset(
    {
        "connection",
        "keep-alive",
        "proxy-authenticate",
        "proxy-authorization",
        "te",
        "trailers",
        "transfer-encoding",
        "upgrade",
        "host",
        "cookie",
        "content-length",
        "accept-encoding",
    }
)

RESPONSE_STRIP_HEADERS = frozenset(
    {
        "connection",
        "keep-alive",
        "transfer-encoding",
        "upgrade",
        "content-encoding",
        "content-length",
        "x-frame-options",
        "content-security-policy",
    }
)


@dataclass
class TuneMARuntime:
    """Mutable runtime config shared across HTTP views."""

    ma_url: str
    ma_token: str
    sidebar_title: str
    panel_path: str
    www_dir: Path
    sessions: TuneMASessionManager
    preferences: TuneMAPreferencesStore | None = None


PREFERENCES_STORAGE_KEY = "tunema.preferences"
PREFERENCES_STORAGE_VERSION = 1
PREFERENCES_MAX_BYTES = 32 * 1024
PREFERENCES_CSRF_HEADER = "X-TuneMA-Request"

_VALID_SIDEBAR_SORTS = frozenset({"recent", "added", "name"})
_VALID_PIN_MEDIA_TYPES = frozenset({"playlist", "album", "artist", "radio"})


def sanitize_sidebar_preferences(raw: Any) -> dict[str, Any]:
    """Validate and normalize a partial sidebar preferences object."""
    if not isinstance(raw, dict):
        return {}
    out: dict[str, Any] = {}

    if "pinned" in raw and isinstance(raw["pinned"], list):
        pinned: list[dict[str, str]] = []
        seen: set[str] = set()
        for entry in raw["pinned"][:100]:
            if isinstance(entry, dict):
                key = str(entry.get("key", "")).strip()[:256]
                uri = str(entry.get("uri", "")).strip()[:256]
                media_type = str(entry.get("mediaType", "playlist")).strip()
                if media_type not in _VALID_PIN_MEDIA_TYPES:
                    media_type = "playlist"
            elif isinstance(entry, str):
                key = entry.strip()[:256]
                uri = ""
                media_type = "playlist"
            else:
                continue
            if not key or key in seen:
                continue
            seen.add(key)
            pinned.append({"key": key, "mediaType": media_type, "uri": uri})
        out["pinned"] = pinned

    if "hidden" in raw and isinstance(raw["hidden"], list):
        hidden: list[str] = []
        seen_hidden: set[str] = set()
        for item in raw["hidden"][:500]:
            if not isinstance(item, str):
                continue
            clean = item.strip()[:256]
            if not clean or clean in seen_hidden:
                continue
            seen_hidden.add(clean)
            hidden.append(clean)
        out["hidden"] = hidden

    if "sort" in raw and isinstance(raw["sort"], str) and raw["sort"] in _VALID_SIDEBAR_SORTS:
        out["sort"] = raw["sort"]

    if "showBuiltInMixes" in raw and isinstance(raw["showBuiltInMixes"], bool):
        out["showBuiltInMixes"] = raw["showBuiltInMixes"]

    if "favoritesOnly" in raw and isinstance(raw["favoritesOnly"], bool):
        out["favoritesOnly"] = raw["favoritesOnly"]

    return out


def merge_user_preferences(
    existing: dict[str, Any] | None, patch: dict[str, Any]
) -> dict[str, Any]:
    """Merge a sanitized preference patch into a user's stored preferences."""
    base: dict[str, Any] = dict(existing) if isinstance(existing, dict) else {}
    existing_sidebar = (
        dict(base["sidebar"]) if isinstance(base.get("sidebar"), dict) else {}
    )
    if "sidebar" in patch:
        sidebar_patch = sanitize_sidebar_preferences(patch["sidebar"])
        existing_sidebar.update(sidebar_patch)
    base["sidebar"] = existing_sidebar
    return base


class TuneMAPreferencesStore:
    """Per-Home-Assistant-user preferences persisted via HA Store."""

    def __init__(self, hass: HomeAssistant, store: Any | None = None) -> None:
        self._store = (
            store
            if store is not None
            else Store(hass, PREFERENCES_STORAGE_VERSION, PREFERENCES_STORAGE_KEY)
        )
        self._lock = asyncio.Lock()
        self._data: dict[str, dict[str, Any]] | None = None

    async def _ensure_loaded(self) -> dict[str, dict[str, Any]]:
        if self._data is None:
            loaded = await self._store.async_load()
            if isinstance(loaded, dict) and isinstance(loaded.get("users"), dict):
                self._data = {
                    str(uid): dict(prefs)
                    for uid, prefs in loaded["users"].items()
                    if isinstance(prefs, dict)
                }
            else:
                self._data = {}
        return self._data

    async def async_get(self, user_id: str) -> dict[str, Any]:
        async with self._lock:
            users = await self._ensure_loaded()
            user_prefs = users.get(user_id)
            return merge_user_preferences(user_prefs, {})

    async def async_patch(self, user_id: str, patch: dict[str, Any]) -> dict[str, Any]:
        async with self._lock:
            users = await self._ensure_loaded()
            merged = merge_user_preferences(users.get(user_id), patch)
            users[user_id] = merged
            await self._store.async_save({"users": users})
            return merged


class TuneMASessionManager:
    """Issues single-use bootstrap codes and HMAC-signed HttpOnly session cookies."""

    def __init__(self, secret_key: bytes | None = None) -> None:
        self._secret = secret_key or secrets.token_bytes(32)
        self._bootstrap_codes: dict[str, tuple[str, float]] = {}

    def _prune(self, now: float) -> None:
        expired = [k for k, (_, exp) in self._bootstrap_codes.items() if exp <= now]
        for key in expired:
            self._bootstrap_codes.pop(key, None)

    def issue_bootstrap_code(self, user_id: str) -> str:
        """Create a single-use short-lived bootstrap code for an authenticated HA user."""
        now = time.time()
        self._prune(now)
        if len(self._bootstrap_codes) > 256:
            oldest = sorted(self._bootstrap_codes.items(), key=lambda kv: kv[1][1])[:64]
            for key, _ in oldest:
                self._bootstrap_codes.pop(key, None)
        code = secrets.token_urlsafe(32)
        self._bootstrap_codes[code] = (user_id, now + BOOTSTRAP_CODE_TTL_SECONDS)
        return code

    def consume_bootstrap_code(self, code: str) -> str | None:
        """Validate and consume a bootstrap code exactly once."""
        if not code:
            return None
        now = time.time()
        self._prune(now)
        entry = self._bootstrap_codes.pop(code, None)
        if entry is None:
            return None
        user_id, exp = entry
        return user_id if exp > now else None

    def sign_session(self, user_id: str, ttl: int = SESSION_TTL_SECONDS) -> str:
        """Create a signed session cookie value bound to an HA user ID."""
        exp = int(time.time()) + ttl
        payload = f"{user_id}.{exp}"
        sig = hmac.new(self._secret, payload.encode("utf-8"), hashlib.sha256).hexdigest()
        return f"{payload}.{sig}"

    def verify_session(self, token: str | None) -> str | None:
        """Verify a signed session cookie value and return the HA user ID."""
        if not token:
            return None
        parts = token.rsplit(".", 2)
        if len(parts) != 3:
            return None
        user_id, exp_str, sig = parts
        try:
            exp = int(exp_str)
        except ValueError:
            return None
        if exp <= int(time.time()):
            return None
        expected = hmac.new(
            self._secret, f"{user_id}.{exp_str}".encode("utf-8"), hashlib.sha256
        ).hexdigest()
        if not hmac.compare_digest(sig, expected):
            return None
        return user_id


def resolve_static_path(www_dir: Path, rel_path: str) -> Path | None:
    """Resolve a relative URL path safely inside www_dir, blocking path traversal."""
    root = www_dir.resolve()
    clean = rel_path.lstrip("/")
    if not clean:
        candidate = root / "index.html"
    else:
        candidate = (root / clean).resolve()
        if not candidate.is_relative_to(root):
            return None
    if candidate.is_dir():
        candidate = candidate / "index.html"
    if candidate.exists() and candidate.is_file() and candidate.is_relative_to(root):
        return candidate
    return None


def is_request_https(request: web.Request) -> bool:
    """Detect whether the client connected over HTTPS (directly or via reverse proxy)."""
    if request.secure:
        return True
    proto = request.headers.get("X-Forwarded-Proto", "")
    return proto.split(",")[0].strip().lower() == "https"


def _authorize_request(request: web.Request, runtime: TuneMARuntime) -> str | None:
    """Return authenticated HA user_id via signed cookie or HA bearer auth."""
    cookie_val = request.cookies.get(SESSION_COOKIE_NAME)
    user_id = runtime.sessions.verify_session(cookie_val)
    if user_id:
        return user_id
    hass_user = request.get("hass_user")
    if hass_user is not None:
        return str(hass_user.id)
    return None


def _ma_ws_url(ma_http_url: str, ws_path: str) -> str:
    parsed = urlparse(ma_http_url)
    scheme = "wss" if parsed.scheme == "https" else "ws"
    base_path = parsed.path.rstrip("/")
    return f"{scheme}://{parsed.netloc}{base_path}{ws_path}"


async def _authenticate_sendspin_upstream(
    upstream_ws: Any, ma_token: str, client_id: str = ""
) -> bool:
    """Perform Music Assistant's /sendspin proxy first-frame auth handshake."""
    await upstream_ws.send_str(
        json.dumps({"type": "auth", "token": ma_token, "client_id": client_id})
    )
    msg = await asyncio.wait_for(upstream_ws.receive(), timeout=10.0)
    if msg.type != WSMsgType.TEXT:
        return False
    try:
        parsed = json.loads(msg.data)
    except ValueError:
        return False
    return isinstance(parsed, dict) and parsed.get("type") == "auth_ok"


class TuneMABootstrapAuthView(HomeAssistantView):
    """Exchange a single-use HA WS bootstrap code for an HttpOnly session cookie."""

    url = "/api/tunema/auth/bootstrap"
    name = "api:tunema:auth_bootstrap"
    requires_auth = False

    def __init__(self, get_runtime: Any) -> None:
        self._get_runtime = get_runtime

    async def get(self, request: web.Request) -> web.StreamResponse:
        runtime: TuneMARuntime | None = self._get_runtime()
        if runtime is None:
            return web.Response(status=503, text="TuneMA is not configured")

        code = request.query.get("code", "")
        user_id = runtime.sessions.consume_bootstrap_code(code)
        if not user_id:
            # Already have a valid session cookie? Go straight to the app.
            if _authorize_request(request, runtime):
                raise web.HTTPFound("/api/tunema/app/")
            return web.Response(status=401, text="Invalid or expired session bootstrap code")

        token = runtime.sessions.sign_session(user_id)
        resp = web.HTTPFound("/api/tunema/app/")
        resp.set_cookie(
            SESSION_COOKIE_NAME,
            token,
            max_age=SESSION_TTL_SECONDS,
            path="/api/tunema/",
            httponly=True,
            samesite="Lax",
            secure=is_request_https(request),
        )
        return resp


class TuneMABootstrapConfigView(HomeAssistantView):
    """Expose non-secret runtime metadata to the authenticated TuneMA SPA."""

    url = "/api/tunema/bootstrap-config"
    name = "api:tunema:bootstrap_config"
    requires_auth = False

    def __init__(self, get_runtime: Any) -> None:
        self._get_runtime = get_runtime

    async def get(self, request: web.Request) -> web.Response:
        runtime: TuneMARuntime | None = self._get_runtime()
        if runtime is None:
            return web.json_response({"error": "not_configured"}, status=503)
        if not _authorize_request(request, runtime):
            return web.json_response({"error": "unauthorized"}, status=401)
        return web.json_response(
            {
                "version": VERSION,
                "sidebarTitle": runtime.sidebar_title or DEFAULT_SIDEBAR_TITLE,
                "hasServerToken": bool(runtime.ma_token),
                "serverTokenSentinel": SERVER_TOKEN_SENTINEL if runtime.ma_token else None,
            }
        )


class TuneMAPreferencesView(HomeAssistantView):
    """Per-HA-user UI preferences (pinned/hidden playlists, sort order, filters)."""

    url = "/api/tunema/preferences"
    name = "api:tunema:preferences"
    requires_auth = False

    def __init__(self, get_runtime: Any) -> None:
        self._get_runtime = get_runtime

    async def get(self, request: web.Request) -> web.Response:
        runtime: TuneMARuntime | None = self._get_runtime()
        if runtime is None:
            return web.json_response({"error": "not_configured"}, status=503)
        user_id = _authorize_request(request, runtime)
        if not user_id:
            return web.json_response({"error": "unauthorized"}, status=401)
        if runtime.preferences is None:
            return web.json_response({"sidebar": {}}, headers={"Cache-Control": "no-store"})
        prefs = await runtime.preferences.async_get(user_id)
        return web.json_response(prefs, headers={"Cache-Control": "no-store"})

    async def patch(self, request: web.Request) -> web.Response:
        runtime: TuneMARuntime | None = self._get_runtime()
        if runtime is None:
            return web.json_response({"error": "not_configured"}, status=503)
        user_id = _authorize_request(request, runtime)
        if not user_id:
            return web.json_response({"error": "unauthorized"}, status=401)
        if request.headers.get(PREFERENCES_CSRF_HEADER) != "1":
            return web.json_response({"error": "csrf_header_required"}, status=403)
        content_type = (request.content_type or "").lower()
        if content_type != "application/json":
            return web.json_response({"error": "json_required"}, status=415)

        raw_body = await request.content.read(PREFERENCES_MAX_BYTES + 1)
        if len(raw_body) > PREFERENCES_MAX_BYTES:
            return web.json_response({"error": "payload_too_large"}, status=413)
        try:
            body = json.loads(raw_body.decode("utf-8"))
        except (UnicodeDecodeError, ValueError):
            return web.json_response({"error": "invalid_json"}, status=400)
        if not isinstance(body, dict):
            return web.json_response({"error": "invalid_payload"}, status=400)

        if runtime.preferences is None:
            return web.json_response(
                merge_user_preferences({}, body), headers={"Cache-Control": "no-store"}
            )
        merged = await runtime.preferences.async_patch(user_id, body)
        return web.json_response(merged, headers={"Cache-Control": "no-store"})


class TuneMAStaticAppView(HomeAssistantView):
    """Serve the compiled TuneMA SPA from custom_components/tunema/www/."""

    url = "/api/tunema/app"
    extra_urls = ["/api/tunema/app/", "/api/tunema/app/{path:.*}"]
    name = "api:tunema:app"
    requires_auth = False

    def __init__(self, get_runtime: Any) -> None:
        self._get_runtime = get_runtime

    async def get(self, request: web.Request, path: str = "") -> web.StreamResponse:
        runtime: TuneMARuntime | None = self._get_runtime()
        if runtime is None:
            return web.Response(status=503, text="TuneMA is not configured")

        if not _authorize_request(request, runtime):
            panel = runtime.panel_path or DEFAULT_PANEL_PATH
            raise web.HTTPFound(f"/{panel}?standalone=1")

        # Redirect bare /api/tunema/app -> /api/tunema/app/ so relative ./assets and ./ma work!
        if request.path == "/api/tunema/app":
            raise web.HTTPFound("/api/tunema/app/")

        target = resolve_static_path(runtime.www_dir, path)
        if target is None:
            # SPA client-side route fallback (only for paths without a file extension)
            if "." not in Path(path).name:
                target = resolve_static_path(runtime.www_dir, "index.html")
        if target is None:
            return web.Response(status=404, text="Not found")

        content_type, _ = mimetypes.guess_type(str(target))
        if not content_type:
            content_type = "application/octet-stream"

        headers: dict[str, str] = {}
        if target.name == "index.html":
            headers["Cache-Control"] = "no-cache, no-store, must-revalidate"
        elif "assets" in target.parts:
            headers["Cache-Control"] = "public, max-age=31536000, immutable"
        else:
            headers["Cache-Control"] = "public, max-age=3600"

        return web.FileResponse(path=target, headers=headers)


class TuneMAWebSocketProxyView(HomeAssistantView):
    """Bi-directional WebSocket proxy for Music Assistant /ws and /sendspin."""

    url = "/api/tunema/app/ma/{ws_endpoint:ws|sendspin}"
    extra_urls = ["/api/tunema/ma/{ws_endpoint:ws|sendspin}"]
    name = "api:tunema:ma_ws_proxy"
    requires_auth = False

    def __init__(self, hass: HomeAssistant, get_runtime: Any) -> None:
        self._hass = hass
        self._get_runtime = get_runtime

    async def get(self, request: web.Request, ws_endpoint: str) -> web.StreamResponse:
        runtime: TuneMARuntime | None = self._get_runtime()
        if runtime is None:
            return web.Response(status=503, text="TuneMA is not configured")
        if not _authorize_request(request, runtime):
            return web.Response(status=401, text="Unauthorized")

        upstream_url = _ma_ws_url(runtime.ma_url, f"/{ws_endpoint}")
        sendspin_client_id = ""
        if ws_endpoint == "sendspin":
            sendspin_client_id = request.query.get("client_id", "")
        elif request.query_string:
            upstream_url = f"{upstream_url}?{request.query_string}"

        client_ws = web.WebSocketResponse(
            autoping=True,
            heartbeat=25.0,
            max_msg_size=16 * 1024 * 1024,
        )
        await client_ws.prepare(request)

        session = async_get_clientsession(self._hass)

        try:
            async with session.ws_connect(
                upstream_url,
                autoping=True,
                heartbeat=25.0,
                max_msg_size=16 * 1024 * 1024,
            ) as upstream_ws:
                if ws_endpoint == "sendspin" and runtime.ma_token:
                    ok = await _authenticate_sendspin_upstream(
                        upstream_ws, runtime.ma_token, sendspin_client_id
                    )
                    if not ok:
                        _LOGGER.warning("TuneMA Sendspin upstream authentication rejected")
                        if not client_ws.closed:
                            await client_ws.close(
                                code=4001, message=b"Sendspin authentication failed"
                            )
                        return client_ws

                async def client_to_upstream() -> None:
                    async for msg in client_ws:
                        if msg.type == WSMsgType.TEXT:
                            data = msg.data
                            if (
                                ws_endpoint == "ws"
                                and runtime.ma_token
                                and SERVER_TOKEN_SENTINEL in data
                            ):
                                try:
                                    parsed = json.loads(data)
                                    if (
                                        isinstance(parsed, dict)
                                        and parsed.get("command") == "auth"
                                        and isinstance(parsed.get("args"), dict)
                                        and parsed["args"].get("token") == SERVER_TOKEN_SENTINEL
                                    ):
                                        parsed["args"]["token"] = runtime.ma_token
                                        data = json.dumps(parsed)
                                except ValueError:
                                    pass
                            await upstream_ws.send_str(data)
                        elif msg.type == WSMsgType.BINARY:
                            await upstream_ws.send_bytes(msg.data)
                        elif msg.type in (WSMsgType.CLOSE, WSMsgType.CLOSING, WSMsgType.CLOSED):
                            break

                async def upstream_to_client() -> None:
                    async for msg in upstream_ws:
                        if msg.type == WSMsgType.TEXT:
                            await client_ws.send_str(msg.data)
                        elif msg.type == WSMsgType.BINARY:
                            await client_ws.send_bytes(msg.data)
                        elif msg.type in (WSMsgType.CLOSE, WSMsgType.CLOSING, WSMsgType.CLOSED):
                            break

                tasks = [
                    asyncio.create_task(client_to_upstream()),
                    asyncio.create_task(upstream_to_client()),
                ]
                done, pending = await asyncio.wait(tasks, return_when=asyncio.FIRST_COMPLETED)
                for task in pending:
                    task.cancel()
                for task in done:
                    exc = task.exception()
                    if exc and not isinstance(exc, (asyncio.CancelledError, ConnectionResetError)):
                        _LOGGER.debug("TuneMA WS relay (%s) ended: %s", ws_endpoint, exc)
        except (aiohttp.ClientError, TimeoutError) as err:
            _LOGGER.warning("TuneMA failed to connect to MA /%s: %s", ws_endpoint, err)
            if not client_ws.closed:
                await client_ws.close(code=1011, message=b"Upstream Music Assistant unreachable")
        finally:
            if not client_ws.closed:
                await client_ws.close()

        return client_ws


class TuneMAHttpProxyView(HomeAssistantView):
    """Reverse proxy HTTP calls (API, imageproxy, auth, streams) to Music Assistant."""

    url = "/api/tunema/app/ma/{path:.*}"
    extra_urls = ["/api/tunema/ma/{path:.*}"]
    name = "api:tunema:ma_http_proxy"
    requires_auth = False

    def __init__(self, hass: HomeAssistant, get_runtime: Any) -> None:
        self._hass = hass
        self._get_runtime = get_runtime

    async def _handle(self, request: web.Request, path: str) -> web.StreamResponse:
        runtime: TuneMARuntime | None = self._get_runtime()
        if runtime is None:
            return web.Response(status=503, text="TuneMA is not configured")
        if not _authorize_request(request, runtime):
            return web.Response(status=401, text="Unauthorized")

        clean_path = path.lstrip("/")
        target_url = f"{runtime.ma_url}/{clean_path}"
        if request.query_string:
            target_url = f"{target_url}?{request.query_string}"

        headers = {
            k: v
            for k, v in request.headers.items()
            if k.lower() not in HOP_BY_HOP_HEADERS
        }
        if runtime.ma_token:
            auth_val = headers.get("Authorization", "")
            if not auth_val or SERVER_TOKEN_SENTINEL in auth_val:
                headers["Authorization"] = f"Bearer {runtime.ma_token}"

        body = await request.read() if request.can_read_body else None
        session = async_get_clientsession(self._hass)

        try:
            async with session.request(
                method=request.method,
                url=target_url,
                headers=headers,
                data=body,
                allow_redirects=False,
                timeout=aiohttp.ClientTimeout(total=60),
            ) as upstream:
                resp_headers = {
                    k: v
                    for k, v in upstream.headers.items()
                    if k.lower() not in RESPONSE_STRIP_HEADERS
                }
                if clean_path.startswith("imageproxy") and upstream.status == 200:
                    resp_headers.setdefault("Cache-Control", "public, max-age=86400")

                stream = web.StreamResponse(status=upstream.status, headers=resp_headers)
                await stream.prepare(request)
                async for chunk in upstream.content.iter_chunked(65536):
                    await stream.write(chunk)
                await stream.write_eof()
                return stream
        except (aiohttp.ClientError, TimeoutError) as err:
            _LOGGER.warning("TuneMA HTTP proxy error for %s: %s", clean_path, err)
            return web.json_response(
                {"error": "upstream_unreachable", "detail": str(err)}, status=502
            )

    async def get(self, request: web.Request, path: str = "") -> web.StreamResponse:
        return await self._handle(request, path)

    async def post(self, request: web.Request, path: str = "") -> web.StreamResponse:
        return await self._handle(request, path)

    async def put(self, request: web.Request, path: str = "") -> web.StreamResponse:
        return await self._handle(request, path)

    async def patch(self, request: web.Request, path: str = "") -> web.StreamResponse:
        return await self._handle(request, path)

    async def delete(self, request: web.Request, path: str = "") -> web.StreamResponse:
        return await self._handle(request, path)
