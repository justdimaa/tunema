"""Config flow for TuneMA."""

from __future__ import annotations

import logging
from typing import Any
from urllib.parse import urlparse

import aiohttp
import voluptuous as vol
from homeassistant import config_entries
from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers.aiohttp_client import async_get_clientsession
from homeassistant.helpers.selector import (
    IconSelector,
    TextSelector,
    TextSelectorConfig,
    TextSelectorType,
)

from .const import (
    CONF_MA_TOKEN,
    CONF_MA_URL,
    CONF_SIDEBAR_ICON,
    CONF_SIDEBAR_TITLE,
    DEFAULT_MA_URL,
    DEFAULT_SIDEBAR_ICON,
    DEFAULT_SIDEBAR_TITLE,
    DOMAIN,
)

_LOGGER = logging.getLogger(__name__)


def discover_music_assistant_url(hass: HomeAssistant) -> str:
    """Auto-discover Music Assistant URL from an installed HA integration."""
    for domain in ("music_assistant", "mass"):
        for entry in hass.config_entries.async_entries(domain):
            candidate = entry.data.get("url") or entry.options.get("url")
            if isinstance(candidate, str) and candidate.strip():
                return candidate.strip().rstrip("/")
    return DEFAULT_MA_URL


def normalize_ma_url(raw_url: str) -> str | None:
    """Validate and normalize a Music Assistant base URL."""
    url = raw_url.strip().rstrip("/")
    parsed = urlparse(url)
    if parsed.scheme not in ("http", "https") or not parsed.netloc:
        return None
    return url


async def validate_ma_connection(hass: HomeAssistant, ma_url: str) -> bool:
    """Verify Music Assistant responds on the configured base URL."""
    session = async_get_clientsession(hass)
    timeout = aiohttp.ClientTimeout(total=8)
    for path in ("/api-docs/commands.json", "/api"):
        try:
            if path == "/api":
                async with session.post(
                    f"{ma_url}{path}",
                    json={"command": "info", "args": {}},
                    timeout=timeout,
                ) as resp:
                    if resp.status in (200, 401, 403):
                        return True
            else:
                async with session.get(f"{ma_url}{path}", timeout=timeout) as resp:
                    if resp.status in (200, 401, 403):
                        return True
        except (aiohttp.ClientError, TimeoutError) as err:
            _LOGGER.debug("TuneMA probe failed for %s%s: %s", ma_url, path, err)
    return False


def _build_schema(defaults: dict[str, Any]) -> vol.Schema:
    return vol.Schema(
        {
            vol.Required(
                CONF_MA_URL, default=defaults.get(CONF_MA_URL, DEFAULT_MA_URL)
            ): TextSelector(TextSelectorConfig(type=TextSelectorType.URL)),
            vol.Optional(
                CONF_MA_TOKEN, default=defaults.get(CONF_MA_TOKEN, "")
            ): TextSelector(TextSelectorConfig(type=TextSelectorType.PASSWORD)),
            vol.Required(
                CONF_SIDEBAR_TITLE,
                default=defaults.get(CONF_SIDEBAR_TITLE, DEFAULT_SIDEBAR_TITLE),
            ): TextSelector(TextSelectorConfig(type=TextSelectorType.TEXT)),
            vol.Required(
                CONF_SIDEBAR_ICON,
                default=defaults.get(CONF_SIDEBAR_ICON, DEFAULT_SIDEBAR_ICON),
            ): IconSelector(),
        }
    )


class TuneMAConfigFlow(config_entries.ConfigFlow, domain=DOMAIN):
    """Handle the TuneMA configuration flow."""

    VERSION = 1

    async def async_step_user(
        self, user_input: dict[str, Any] | None = None
    ) -> config_entries.ConfigFlowResult:
        if self._async_current_entries():
            return self.async_abort(reason="already_configured")

        errors: dict[str, str] = {}
        defaults = {
            CONF_MA_URL: discover_music_assistant_url(self.hass),
            CONF_MA_TOKEN: "",
            CONF_SIDEBAR_TITLE: DEFAULT_SIDEBAR_TITLE,
            CONF_SIDEBAR_ICON: DEFAULT_SIDEBAR_ICON,
        }

        if user_input is not None:
            defaults.update(user_input)
            normalized = normalize_ma_url(user_input.get(CONF_MA_URL, ""))
            if not normalized:
                errors["base"] = "invalid_url"
            elif not await validate_ma_connection(self.hass, normalized):
                errors["base"] = "cannot_connect"
            else:
                return self.async_create_entry(
                    title=user_input.get(CONF_SIDEBAR_TITLE, DEFAULT_SIDEBAR_TITLE).strip()
                    or DEFAULT_SIDEBAR_TITLE,
                    data={
                        CONF_MA_URL: normalized,
                        CONF_MA_TOKEN: user_input.get(CONF_MA_TOKEN, "").strip(),
                        CONF_SIDEBAR_TITLE: user_input.get(
                            CONF_SIDEBAR_TITLE, DEFAULT_SIDEBAR_TITLE
                        ).strip()
                        or DEFAULT_SIDEBAR_TITLE,
                        CONF_SIDEBAR_ICON: user_input.get(
                            CONF_SIDEBAR_ICON, DEFAULT_SIDEBAR_ICON
                        ).strip()
                        or DEFAULT_SIDEBAR_ICON,
                    },
                )

        return self.async_show_form(
            step_id="user",
            data_schema=_build_schema(defaults),
            errors=errors,
        )

    @staticmethod
    @callback
    def async_get_options_flow(
        config_entry: config_entries.ConfigEntry,
    ) -> TuneMAOptionsFlow:
        return TuneMAOptionsFlow(config_entry)


class TuneMAOptionsFlow(config_entries.OptionsFlow):
    """Handle TuneMA options updates."""

    def __init__(self, config_entry: config_entries.ConfigEntry) -> None:
        self._entry = config_entry

    async def async_step_init(
        self, user_input: dict[str, Any] | None = None
    ) -> config_entries.ConfigFlowResult:
        errors: dict[str, str] = {}
        merged = {**self._entry.data, **self._entry.options}

        if user_input is not None:
            merged.update(user_input)
            normalized = normalize_ma_url(user_input.get(CONF_MA_URL, ""))
            if not normalized:
                errors["base"] = "invalid_url"
            elif not await validate_ma_connection(self.hass, normalized):
                errors["base"] = "cannot_connect"
            else:
                return self.async_create_entry(
                    title="",
                    data={
                        CONF_MA_URL: normalized,
                        CONF_MA_TOKEN: user_input.get(CONF_MA_TOKEN, "").strip(),
                        CONF_SIDEBAR_TITLE: user_input.get(
                            CONF_SIDEBAR_TITLE, DEFAULT_SIDEBAR_TITLE
                        ).strip()
                        or DEFAULT_SIDEBAR_TITLE,
                        CONF_SIDEBAR_ICON: user_input.get(
                            CONF_SIDEBAR_ICON, DEFAULT_SIDEBAR_ICON
                        ).strip()
                        or DEFAULT_SIDEBAR_ICON,
                    },
                )

        return self.async_show_form(
            step_id="init",
            data_schema=_build_schema(merged),
            errors=errors,
        )
