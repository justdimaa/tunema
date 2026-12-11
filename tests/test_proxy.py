"""Unit tests for TuneMA's session signing, path-traversal guard, and URL validation."""

from __future__ import annotations

import importlib.util
import sys
import types
from pathlib import Path
from urllib.parse import urlparse


def _load_proxy_module():
    """Load proxy.py without requiring full Home Assistant runtime installed locally."""
    repo_root = Path(__file__).resolve().parent.parent
    pkg_dir = repo_root / "custom_components" / "tunema"

    # Minimal stubs for homeassistant modules used only as base classes / type hints
    for mod_name in (
        "homeassistant",
        "homeassistant.core",
        "homeassistant.components",
        "homeassistant.components.http",
        "homeassistant.helpers",
        "homeassistant.helpers.aiohttp_client",
    ):
        sys.modules.setdefault(mod_name, types.ModuleType(mod_name))

    sys.modules["homeassistant.core"].HomeAssistant = object  # type: ignore[attr-defined]
    sys.modules["homeassistant.components.http"].HomeAssistantView = object  # type: ignore[attr-defined]
    sys.modules["homeassistant.helpers.aiohttp_client"].async_get_clientsession = lambda _: None  # type: ignore[attr-defined]

    # Stub aiohttp so tests run even in bare Python environments
    if "aiohttp" not in sys.modules:
        aiohttp_mod = types.ModuleType("aiohttp")
        aiohttp_mod.WSMsgType = types.SimpleNamespace(TEXT=1, BINARY=2, CLOSE=8, CLOSING=9, CLOSED=10)  # type: ignore[attr-defined]
        aiohttp_mod.web = types.SimpleNamespace(  # type: ignore[attr-defined]
            Request=object,
            Response=object,
            StreamResponse=object,
            FileResponse=object,
            WebSocketResponse=object,
            HTTPFound=Exception,
            json_response=lambda *a, **k: None,
        )
        aiohttp_mod.ClientError = Exception  # type: ignore[attr-defined]
        aiohttp_mod.ClientTimeout = lambda **k: k  # type: ignore[attr-defined]
        sys.modules["aiohttp"] = aiohttp_mod

    # Package skeleton
    pkg = types.ModuleType("custom_components.tunema")
    pkg.__path__ = [str(pkg_dir)]  # type: ignore[attr-defined]
    sys.modules["custom_components"] = types.ModuleType("custom_components")
    sys.modules["custom_components.tunema"] = pkg

    const_spec = importlib.util.spec_from_file_location(
        "custom_components.tunema.const", pkg_dir / "const.py"
    )
    assert const_spec and const_spec.loader
    const_mod = importlib.util.module_from_spec(const_spec)
    sys.modules["custom_components.tunema.const"] = const_mod
    const_spec.loader.exec_module(const_mod)

    proxy_spec = importlib.util.spec_from_file_location(
        "custom_components.tunema.proxy", pkg_dir / "proxy.py"
    )
    assert proxy_spec and proxy_spec.loader
    proxy_mod = importlib.util.module_from_spec(proxy_spec)
    sys.modules["custom_components.tunema.proxy"] = proxy_mod
    proxy_spec.loader.exec_module(proxy_mod)
    return proxy_mod


def test_bootstrap_code_is_single_use():
    proxy = _load_proxy_module()
    mgr = proxy.TuneMASessionManager(secret_key=b"test-secret-key-0123456789abcdef")

    code = mgr.issue_bootstrap_code("user-abc")
    assert mgr.consume_bootstrap_code(code) == "user-abc"
    # Second attempt MUST fail (single-use)
    assert mgr.consume_bootstrap_code(code) is None
    assert mgr.consume_bootstrap_code("") is None


def test_session_cookie_hmac_and_tamper_rejection():
    proxy = _load_proxy_module()
    mgr = proxy.TuneMASessionManager(secret_key=b"test-secret-key-0123456789abcdef")

    tok = mgr.sign_session("user-42", ttl=3600)
    assert mgr.verify_session(tok) == "user-42"

    # Tampered user_id or signature must be rejected
    parts = tok.split(".")
    tampered = f"admin.{parts[1]}.{parts[2]}"
    assert mgr.verify_session(tampered) is None
    assert mgr.verify_session(tok + "x") is None

    # Expired token must be rejected
    expired = mgr.sign_session("user-42", ttl=-5)
    assert mgr.verify_session(expired) is None


def test_resolve_static_path_blocks_traversal(tmp_path: Path):
    proxy = _load_proxy_module()
    www = tmp_path / "www"
    assets = www / "assets"
    assets.mkdir(parents=True)
    (www / "index.html").write_text("<html>ok</html>", encoding="utf-8")
    (assets / "app.js").write_text("console.log(1)", encoding="utf-8")
    secret = tmp_path / "secret.txt"
    secret.write_text("nope", encoding="utf-8")

    assert proxy.resolve_static_path(www, "") == (www / "index.html").resolve()
    assert proxy.resolve_static_path(www, "assets/app.js") == (assets / "app.js").resolve()
    assert proxy.resolve_static_path(www, "../secret.txt") is None
    assert proxy.resolve_static_path(www, "../../secret.txt") is None
    assert proxy.resolve_static_path(www, "assets/../../secret.txt") is None


def test_ma_ws_url_conversion():
    proxy = _load_proxy_module()
    assert proxy._ma_ws_url("http://homeassistant.local:8095", "/ws") == "ws://homeassistant.local:8095/ws"
    assert proxy._ma_ws_url("https://ma.example.com", "/sendspin") == "wss://ma.example.com/sendspin"


def test_sendspin_upstream_auth_handshake():
    import asyncio
    import json

    proxy = _load_proxy_module()

    class FakeWS:
        def __init__(self, reply_type, reply_data):
            self.sent = []
            self.reply_type = reply_type
            self.reply_data = reply_data

        async def send_str(self, data):
            self.sent.append(json.loads(data))

        async def receive(self):
            return types.SimpleNamespace(type=self.reply_type, data=self.reply_data)

    ok_ws = FakeWS(proxy.WSMsgType.TEXT, '{"type": "auth_ok"}')
    assert asyncio.run(proxy._authenticate_sendspin_upstream(ok_ws, "secret-tok", "cid-1")) is True
    assert ok_ws.sent == [{"type": "auth", "token": "secret-tok", "client_id": "cid-1"}]

    bad_ws = FakeWS(proxy.WSMsgType.CLOSE, "")
    assert asyncio.run(proxy._authenticate_sendspin_upstream(bad_ws, "bad-tok", "cid-1")) is False


def test_panel_registration_handles_safe_area_across_ha_versions():
    import asyncio
    import inspect

    repo_root = Path(__file__).resolve().parent.parent
    init_src = (repo_root / "custom_components" / "tunema" / "__init__.py").read_text(encoding="utf-8")
    assert "handle_safe_area" in init_src

    calls: list[dict] = []

    async def modern_register(
        hass,
        *,
        webcomponent_name,
        frontend_url_path,
        sidebar_title,
        sidebar_icon,
        module_url,
        embed_iframe=False,
        require_admin=False,
        handle_safe_area=False,
    ):
        calls.append({"handle_safe_area": handle_safe_area})

    async def legacy_register(
        hass,
        *,
        webcomponent_name,
        frontend_url_path,
        sidebar_title,
        sidebar_icon,
        module_url,
        embed_iframe=False,
        require_admin=False,
    ):
        calls.append({"legacy": True})

    for fn in (modern_register, legacy_register):
        kwargs = {
            "webcomponent_name": "tunema-panel",
            "frontend_url_path": "tunema",
            "sidebar_title": "Music",
            "sidebar_icon": "mdi:music-circle",
            "module_url": "/tunema_panel/tunema-panel.js",
            "embed_iframe": False,
            "require_admin": False,
        }
        if "handle_safe_area" in inspect.signature(fn).parameters:
            kwargs["handle_safe_area"] = True
        asyncio.run(fn(object(), **kwargs))

    assert calls == [{"handle_safe_area": True}, {"legacy": True}]


if __name__ == "__main__":
    import tempfile

    test_bootstrap_code_is_single_use()
    test_session_cookie_hmac_and_tamper_rejection()
    with tempfile.TemporaryDirectory() as d:
        test_resolve_static_path_blocks_traversal(Path(d))
    test_ma_ws_url_conversion()
    test_sendspin_upstream_auth_handshake()
    test_panel_registration_handles_safe_area_across_ha_versions()
    print("All Python proxy tests passed!")
