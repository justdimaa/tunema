"""TuneMA — YouTube Music-style Home Assistant sidebar UI for Music Assistant."""

from __future__ import annotations

import inspect
import logging
from pathlib import Path
from typing import Any

import voluptuous as vol
from homeassistant.components import frontend, panel_custom, websocket_api
from homeassistant.components.http import StaticPathConfig
from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant
from homeassistant.helpers.typing import ConfigType

from .const import (
    CONF_MA_TOKEN,
    CONF_MA_URL,
    CONF_SIDEBAR_ICON,
    CONF_SIDEBAR_TITLE,
    DEFAULT_MA_URL,
    DEFAULT_PANEL_PATH,
    DEFAULT_SIDEBAR_ICON,
    DEFAULT_SIDEBAR_TITLE,
    DOMAIN,
    PANEL_COMPONENT_NAME,
    PANEL_STATIC_URL,
    VERSION,
)
from .proxy import (
    TuneMABootstrapAuthView,
    TuneMABootstrapConfigView,
    TuneMAHttpProxyView,
    TuneMAPreferencesStore,
    TuneMAPreferencesView,
    TuneMARuntime,
    TuneMASessionManager,
    TuneMAStaticAppView,
    TuneMAWebSocketProxyView,
)

_LOGGER = logging.getLogger(__name__)

_DATA_KEY_REGISTERED = "_views_registered"
_DATA_KEY_RUNTIME = "runtime"
_DATA_KEY_SESSIONS = "sessions"
_DATA_KEY_PREFERENCES = "preferences"


async def async_setup(hass: HomeAssistant, config: ConfigType) -> bool:
    """Register shared HTTP views, static panel script, and WS command once."""
    domain_data = hass.data.setdefault(DOMAIN, {})
    if domain_data.get(_DATA_KEY_REGISTERED):
        return True

    domain_data[_DATA_KEY_SESSIONS] = TuneMASessionManager()
    domain_data[_DATA_KEY_PREFERENCES] = TuneMAPreferencesStore(hass)

    panel_dir = Path(__file__).parent / "panel"
    await hass.http.async_register_static_paths(
        [StaticPathConfig(PANEL_STATIC_URL, str(panel_dir), cache_headers=False)]
    )

    def get_runtime() -> TuneMARuntime | None:
        return hass.data.get(DOMAIN, {}).get(_DATA_KEY_RUNTIME)

    hass.http.register_view(TuneMABootstrapAuthView(get_runtime))
    hass.http.register_view(TuneMABootstrapConfigView(get_runtime))
    hass.http.register_view(TuneMAPreferencesView(get_runtime))
    hass.http.register_view(TuneMAStaticAppView(get_runtime))
    hass.http.register_view(TuneMAWebSocketProxyView(hass, get_runtime))
    hass.http.register_view(TuneMAHttpProxyView(hass, get_runtime))

    websocket_api.async_register_command(hass, ws_create_session)
    domain_data[_DATA_KEY_REGISTERED] = True
    return True


@websocket_api.websocket_command({vol.Required("type"): "tunema/create_session"})
@websocket_api.async_response
async def ws_create_session(
    hass: HomeAssistant,
    connection: websocket_api.ActiveConnection,
    msg: dict[str, Any],
) -> None:
    """Issue a single-use bootstrap code for the authenticated Home Assistant user."""
    runtime: TuneMARuntime | None = hass.data.get(DOMAIN, {}).get(_DATA_KEY_RUNTIME)
    if runtime is None:
        connection.send_error(msg["id"], "not_configured", "TuneMA is not configured")
        return

    user = connection.user
    if user is None:
        connection.send_error(msg["id"], "unauthorized", "Authentication required")
        return

    code = runtime.sessions.issue_bootstrap_code(str(user.id))
    connection.send_result(msg["id"], {"code": code})


async def async_setup_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    """Set up TuneMA from a config entry."""
    await async_setup(hass, {})
    domain_data = hass.data[DOMAIN]
    merged = {**entry.data, **entry.options}

    ma_url = str(merged.get(CONF_MA_URL, DEFAULT_MA_URL)).strip().rstrip("/")
    ma_token = str(merged.get(CONF_MA_TOKEN, "")).strip()
    sidebar_title = (
        str(merged.get(CONF_SIDEBAR_TITLE, DEFAULT_SIDEBAR_TITLE)).strip()
        or DEFAULT_SIDEBAR_TITLE
    )
    sidebar_icon = (
        str(merged.get(CONF_SIDEBAR_ICON, DEFAULT_SIDEBAR_ICON)).strip()
        or DEFAULT_SIDEBAR_ICON
    )

    domain_data[_DATA_KEY_RUNTIME] = TuneMARuntime(
        ma_url=ma_url,
        ma_token=ma_token,
        sidebar_title=sidebar_title,
        panel_path=DEFAULT_PANEL_PATH,
        www_dir=Path(__file__).parent / "www",
        sessions=domain_data[_DATA_KEY_SESSIONS],
        preferences=domain_data.get(_DATA_KEY_PREFERENCES),
    )

    register_kwargs: dict[str, Any] = {
        "webcomponent_name": PANEL_COMPONENT_NAME,
        "frontend_url_path": DEFAULT_PANEL_PATH,
        "sidebar_title": sidebar_title,
        "sidebar_icon": sidebar_icon,
        "module_url": f"{PANEL_STATIC_URL}/tunema-panel.js?v={VERSION}",
        "embed_iframe": False,
        "require_admin": False,
    }
    if "handle_safe_area" in inspect.signature(panel_custom.async_register_panel).parameters:
        register_kwargs["handle_safe_area"] = True

    await panel_custom.async_register_panel(hass, **register_kwargs)

    entry.async_on_unload(entry.add_update_listener(_async_update_listener))
    _LOGGER.info("TuneMA sidebar panel '%s' connected to %s", sidebar_title, ma_url)
    return True


async def _async_update_listener(hass: HomeAssistant, entry: ConfigEntry) -> None:
    """Reload entry when options change."""
    await hass.config_entries.async_reload(entry.entry_id)


async def async_unload_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    """Unload TuneMA config entry and remove sidebar panel."""
    frontend.async_remove_panel(hass, DEFAULT_PANEL_PATH)
    domain_data = hass.data.get(DOMAIN)
    if domain_data:
        domain_data[_DATA_KEY_RUNTIME] = None
    return True
