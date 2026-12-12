"""Constants for the TuneMA integration."""

from __future__ import annotations

DOMAIN = "tunema"
VERSION = "0.1.12"

CONF_MA_URL = "ma_url"
CONF_MA_TOKEN = "ma_token"
CONF_SIDEBAR_TITLE = "sidebar_title"
CONF_SIDEBAR_ICON = "sidebar_icon"
CONF_PANEL_PATH = "panel_path"

DEFAULT_MA_URL = "http://homeassistant.local:8095"
DEFAULT_SIDEBAR_TITLE = "Music"
DEFAULT_SIDEBAR_ICON = "mdi:music-circle"
DEFAULT_PANEL_PATH = "tunema"

PANEL_STATIC_URL = "/tunema_panel"
PANEL_COMPONENT_NAME = "tunema-panel"

SESSION_COOKIE_NAME = "tunema_session"
SESSION_TTL_SECONDS = 12 * 3600
BOOTSTRAP_CODE_TTL_SECONDS = 45
SERVER_TOKEN_SENTINEL = "__tunema_server_token__"
