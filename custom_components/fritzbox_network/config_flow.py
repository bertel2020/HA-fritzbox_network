"""Config flow for the FRITZ!Box network integration."""

from __future__ import annotations

from collections.abc import Mapping
import ipaddress
import logging
import re
from typing import Any
from urllib.parse import urlparse

from fritzconnection.core.exceptions import (
    FritzAuthorizationError,
    FritzConnectionException,
    FritzSecurityError,
)
from homeassistant.config_entries import ConfigFlow, ConfigFlowResult, OptionsFlow
from homeassistant.const import CONF_HOST, CONF_PASSWORD, CONF_PORT, CONF_USERNAME
from homeassistant.core import HomeAssistant
from homeassistant.data_entry_flow import section
from homeassistant.helpers import selector
from homeassistant.helpers.service_info.ssdp import (
    ATTR_UPNP_FRIENDLY_NAME,
    ATTR_UPNP_MODEL_NAME,
    ATTR_UPNP_UDN,
    SsdpServiceInfo,
)
import voluptuous as vol

from .api import FritzNetworkClient
from .capture import (
    DEFAULT_INTERFACES,
    INTERFACE_RE,
    KEY_CAPTURES,
    REPEATER_FALLBACK,
    RING_MAX_MB,
    RING_MAX_MINUTES,
    RING_MIN_MINUTES,
    InvalidFilter,
    check_filter,
)
from .const import (
    CONF_ADOPT_NAMES,
    CONF_CONSIDER_HOME,
    CONF_DEVICE_TRACKING,
    CONF_FILTER_DEVICES,
    CONF_FILTER_MODE,
    CONF_HIDDEN_MACS,
    CONF_IGNORE_GUESTS,
    CONF_IGNORE_PRIVATE_MACS,
    CONF_NOISE_WARN_DB,
    CONF_REPEATERS,
    CONF_RING_AFTER,
    CONF_RING_AUTOSTART,
    CONF_RING_FILTER,
    CONF_RING_INTERFACE,
    CONF_RING_MB,
    CONF_RING_MINUTES,
    CONF_RING_REPEATER,
    CONF_RING_REPEATER_AUTOSTART,
    CONF_RING_REPEATER_FILTER,
    CONF_RING_REPEATER_INTERFACE,
    CONF_RING_REPEATER_MB,
    CONF_RING_SAVE_ON_END,
    CONF_RING_TRIGGER,
    CONF_RING_TRIGGER_STATE,
    CONF_SCAN_INTERVAL,
    CONF_SHOW_VENDOR,
    CONF_SKIP_OFFLINE,
    CONF_STALE_DAYS,
    CONF_STALE_REPAIR,
    CONF_SWITCH_AREAS,
    CONF_USE_TLS,
    CONF_VERIFY_TLS,
    CONF_WAKE_ON_LAN_WIFI,
    DEFAULT_ADOPT_NAMES,
    DEFAULT_CONSIDER_HOME,
    DEFAULT_DEVICE_TRACKING,
    DEFAULT_IGNORE_GUESTS,
    DEFAULT_IGNORE_PRIVATE_MACS,
    DEFAULT_NOISE_WARN_DB,
    DEFAULT_RING_AFTER,
    DEFAULT_RING_INTERFACE,
    DEFAULT_RING_MB,
    DEFAULT_RING_MINUTES,
    DEFAULT_RING_REPEATER_INTERFACE,
    DEFAULT_SCAN_INTERVAL,
    DEFAULT_SHOW_VENDOR,
    DEFAULT_SKIP_OFFLINE,
    DEFAULT_STALE_DAYS,
    DEFAULT_STALE_REPAIR,
    DEFAULT_WAKE_ON_LAN_WIFI,
    DOMAIN,
    FILTER_ALL,
    FILTER_EXCLUDE,
    FILTER_INCLUDE,
    SWITCH_AREAS,
)
from .coordinator import FritzNetworkConfigEntry

_LOGGER = logging.getLogger(__name__)

# how a detected Wi-Fi band reads behind the name of an interface
BAND_LABELS = {"2_4ghz": "2.4 GHz", "5ghz": "5 GHz", "6ghz": "6 GHz"}

# the section of the options form that holds the ring buffer; its fields are stored with the others
SECTION_RING = "ring"
SECTION_RING_REPEATER = "ring_repeater_section"
RING_REPEATER_OPTIONS = (
    CONF_RING_REPEATER,
    CONF_RING_REPEATER_AUTOSTART,
    CONF_RING_REPEATER_INTERFACE,
    CONF_RING_REPEATER_FILTER,
    CONF_RING_REPEATER_MB,
)

_PORT = vol.All(int, vol.Range(min=1, max=65535))


def _number(minimum: int, maximum: int, unit: str) -> vol.All:
    """A whole number typed into a field with its unit; a slider would not show the value."""
    return vol.All(
        selector.NumberSelector(
            selector.NumberSelectorConfig(
                min=minimum,
                max=maximum,
                step=1,
                unit_of_measurement=unit,
                mode=selector.NumberSelectorMode.BOX,
            )
        ),
        vol.Coerce(int),
    )


STEP_USER_DATA_SCHEMA = vol.Schema(
    {
        vol.Required(CONF_HOST, default="192.168.178.1"): str,
        vol.Required(CONF_USERNAME): str,
        vol.Required(CONF_PASSWORD): selector.TextSelector(
            selector.TextSelectorConfig(type=selector.TextSelectorType.PASSWORD)
        ),
        vol.Optional(CONF_USE_TLS, default=False): bool,
        vol.Optional(CONF_VERIFY_TLS, default=False): bool,
        vol.Optional(CONF_PORT): _PORT,
    }
)


async def _validate_input(hass: HomeAssistant, data: Mapping[str, Any]) -> dict[str, Any]:
    """Connect and log in; blocking calls run in the executor, errors propagate."""
    client = FritzNetworkClient(
        host=data[CONF_HOST],
        port=data.get(CONF_PORT),
        username=data[CONF_USERNAME],
        password=data[CONF_PASSWORD],
        use_tls=data.get(CONF_USE_TLS, False),
        verify_tls=data.get(CONF_VERIFY_TLS, False),
    )

    def _connect_and_check() -> dict[str, Any]:
        client.connect()
        return {
            "serial": client.serial_number,
            "model": client.model_name,
            "repeater": client.is_mesh_repeater(),
        }

    return await hass.async_add_executor_job(_connect_and_check)


# the confirmation of a box found by discovery: its address is known, the login is not
STEP_CONFIRM_DATA_SCHEMA = vol.Schema(
    {
        vol.Required(CONF_USERNAME): str,
        vol.Required(CONF_PASSWORD): selector.TextSelector(
            selector.TextSelectorConfig(type=selector.TextSelectorType.PASSWORD)
        ),
        vol.Optional(CONF_USE_TLS, default=False): bool,
        vol.Optional(CONF_VERIFY_TLS, default=False): bool,
        vol.Optional(CONF_PORT): _PORT,
    }
)

# the serial number of a box is its MAC address, which its UDN ends with: "...-<12 hex digits>"
_UDN_SERIAL = re.compile(r"[0-9A-Fa-f]{12}$")


def _error_for(err: Exception) -> str:
    if isinstance(err, (FritzAuthorizationError, FritzSecurityError)):
        return "invalid_auth"
    if isinstance(err, (FritzConnectionException, OSError)):
        return "cannot_connect"
    return "unknown"


class FritzNetworkConfigFlow(ConfigFlow, domain=DOMAIN):
    """Handle a config flow for FRITZ!Box network."""

    VERSION = 1

    _host: str | None = None
    _name: str | None = None

    async def async_step_ssdp(self, discovery_info: SsdpServiceInfo) -> ConfigFlowResult:
        """A box found by SSDP: its address and, from the UDN, which box it is."""
        host = urlparse(discovery_info.ssdp_location or "").hostname
        try:
            address = ipaddress.ip_address(host) if host else None
        except ValueError:
            address = None  # a name
        if not host or (address is not None and address.is_link_local):
            return self.async_abort(reason="ignore_ip6_link_local")
        upnp = discovery_info.upnp
        model = upnp.get(ATTR_UPNP_MODEL_NAME) or ""
        if "repeater" in model.lower():
            # only the mesh master knows all devices; the repeaters are asked through it
            return self.async_abort(reason="mesh_repeater")

        udn = (upnp.get(ATTR_UPNP_UDN) or "").removeprefix("uuid:")
        if serial := _UDN_SERIAL.search(udn):
            await self.async_set_unique_id(serial.group(0).upper())
            # a known box is not offered again. Its address is NOT taken over from the answer: any
            # device of the network can claim the UDN (it is the public MAC), and the next login
            # would then go to it. A new address is entered under "Reconfigure".
            self._abort_if_unique_id_configured()
        self._async_abort_entries_match({CONF_HOST: host})
        self._host = host
        self._name = upnp.get(ATTR_UPNP_FRIENDLY_NAME) or model or host
        if self.hass.config_entries.flow.async_has_matching_flow(self):
            return self.async_abort(reason="already_in_progress")
        self.context.update(
            {
                "title_placeholders": {"name": self._name.replace("FRITZ!Box ", "")},
                "configuration_url": f"http://{host}",
            }
        )
        return await self.async_step_confirm()

    def is_matching(self, other_flow: ConfigFlow) -> bool:
        """Two flows for the same address are the same box."""
        return getattr(other_flow, "_host", None) == self._host

    async def async_step_confirm(
        self, user_input: dict[str, Any] | None = None
    ) -> ConfigFlowResult:
        """The login for a box found by discovery."""
        errors: dict[str, str] = {}
        if user_input is not None:
            data = {CONF_HOST: self._host, **user_input}
            try:
                info = await _validate_input(self.hass, data)
            except Exception as err:  # noqa: BLE001
                errors["base"] = _error_for(err)
                if errors["base"] == "unknown":
                    _LOGGER.exception("Unexpected error while testing the connection")
            else:
                if info["repeater"]:
                    return self.async_abort(reason="mesh_repeater")
                await self.async_set_unique_id(str(info["serial"] or self._host))
                self._abort_if_unique_id_configured()
                return self.async_create_entry(title=f"{info['model']} ({self._host})", data=data)
        return self.async_show_form(
            step_id="confirm",
            data_schema=self.add_suggested_values_to_schema(STEP_CONFIRM_DATA_SCHEMA, user_input),
            errors=errors,
            description_placeholders={"name": self._name or "", "host": self._host or ""},
        )

    async def async_step_user(self, user_input: dict[str, Any] | None = None) -> ConfigFlowResult:
        errors: dict[str, str] = {}
        if user_input is not None:
            try:
                info = await _validate_input(self.hass, user_input)
            except Exception as err:  # noqa: BLE001
                errors["base"] = _error_for(err)
                if errors["base"] == "unknown":
                    _LOGGER.exception("Unexpected error while testing the connection")
            else:
                if info["repeater"]:
                    errors["base"] = "mesh_repeater"
                    return self.async_show_form(
                        step_id="user",
                        data_schema=self.add_suggested_values_to_schema(
                            STEP_USER_DATA_SCHEMA, user_input
                        ),
                        errors=errors,
                    )
                await self.async_set_unique_id(str(info["serial"] or user_input[CONF_HOST]))
                self._abort_if_unique_id_configured()
                return self.async_create_entry(
                    title=f"{info['model']} ({user_input[CONF_HOST]})", data=user_input
                )

        return self.async_show_form(
            step_id="user",
            data_schema=self.add_suggested_values_to_schema(STEP_USER_DATA_SCHEMA, user_input),
            errors=errors,
        )

    async def async_step_reauth(self, entry_data: Mapping[str, Any]) -> ConfigFlowResult:
        return await self.async_step_reauth_confirm()

    async def async_step_reauth_confirm(
        self, user_input: dict[str, Any] | None = None
    ) -> ConfigFlowResult:
        errors: dict[str, str] = {}
        entry = self._get_reauth_entry()
        if user_input is not None:
            data = {**entry.data, **user_input}
            try:
                info = await _validate_input(self.hass, data)
            except Exception as err:  # noqa: BLE001
                errors["base"] = _error_for(err)
                if errors["base"] == "unknown":
                    _LOGGER.exception("Unexpected error while testing the connection")
            else:
                await self.async_set_unique_id(str(info["serial"] or data[CONF_HOST]))
                self._abort_if_unique_id_mismatch(reason="wrong_device")
                return self.async_update_reload_and_abort(entry, data=data)

        return self.async_show_form(
            step_id="reauth_confirm",
            data_schema=vol.Schema(
                {
                    vol.Required(CONF_USERNAME, default=entry.data[CONF_USERNAME]): str,
                    vol.Required(CONF_PASSWORD): selector.TextSelector(
                        selector.TextSelectorConfig(type=selector.TextSelectorType.PASSWORD)
                    ),
                }
            ),
            errors=errors,
            description_placeholders={"host": entry.data[CONF_HOST]},
        )

    async def async_step_reconfigure(
        self, user_input: dict[str, Any] | None = None
    ) -> ConfigFlowResult:
        """Change host, port and TLS, for example after the box got a new address."""
        errors: dict[str, str] = {}
        entry = self._get_reconfigure_entry()
        if user_input is not None:
            # the port is optional: an empty field drops the saved one
            data = {k: v for k, v in entry.data.items() if k != CONF_PORT} | user_input
            try:
                info = await _validate_input(self.hass, data)
            except Exception as err:  # noqa: BLE001
                errors["base"] = _error_for(err)
                if errors["base"] == "unknown":
                    _LOGGER.exception("Unexpected error while testing the connection")
            else:
                await self.async_set_unique_id(str(info["serial"] or data[CONF_HOST]))
                self._abort_if_unique_id_mismatch(reason="wrong_device")
                return self.async_update_reload_and_abort(
                    entry, data=data, title=f"{info['model']} ({data[CONF_HOST]})"
                )

        schema = vol.Schema(
            {
                vol.Required(CONF_HOST): str,
                vol.Optional(CONF_USE_TLS): bool,
                vol.Optional(CONF_VERIFY_TLS): bool,
                vol.Optional(CONF_PORT): _PORT,
            }
        )
        return self.async_show_form(
            step_id="reconfigure",
            data_schema=self.add_suggested_values_to_schema(schema, entry.data),
            errors=errors,
        )

    @staticmethod
    def async_get_options_flow(config_entry: FritzNetworkConfigEntry) -> OptionsFlow:
        return FritzNetworkOptionsFlow()


def _ring_error(data: dict[str, Any]) -> str | None:
    """What is wrong with the ring buffer settings, as the key of the error; None if nothing."""
    interfaces = [data.get(CONF_RING_INTERFACE, DEFAULT_RING_INTERFACE)]
    if data.get(CONF_RING_REPEATER):
        interfaces.append(data.get(CONF_RING_REPEATER_INTERFACE, DEFAULT_RING_REPEATER_INTERFACE))
    if not all(INTERFACE_RE.match(i) for i in interfaces):
        return "invalid_interface"
    filters = [data.get(CONF_RING_FILTER)]
    if data.get(CONF_RING_REPEATER):
        filters.append(data.get(CONF_RING_REPEATER_FILTER))
    for interface, text in zip(interfaces, filters, strict=False):
        try:
            check_filter(interface, text)
        except InvalidFilter:
            return "invalid_filter"
    both = data.get(CONF_RING_AUTOSTART) and data.get(CONF_RING_REPEATER_AUTOSTART)
    if both and data[CONF_RING_MB] + data[CONF_RING_REPEATER_MB] > RING_MAX_MB:
        return "ring_total"
    return None


class FritzNetworkOptionsFlow(OptionsFlow):
    """Polling, presence, filters and hidden devices."""

    def _device_options(self, macs: set[str]) -> list[selector.SelectOptionDict]:
        hosts = {}
        if getattr(self.config_entry, "runtime_data", None) is not None:
            hosts = self.config_entry.runtime_data.all_hosts
        options = [
            selector.SelectOptionDict(
                value=mac, label=f"{hosts[mac].name} ({mac})" if mac in hosts else mac
            )
            for mac in macs
        ]
        return sorted(options, key=lambda o: o["label"].lower())

    def _repeater_options(self, chosen: list[str]) -> list[selector.SelectOptionDict]:
        """The repeaters of the mesh, and those chosen earlier that the box does not list now."""
        coordinator = getattr(self.config_entry, "runtime_data", None)
        mesh = coordinator.data.mesh if coordinator is not None and coordinator.data else None
        found = {
            node.mac: f"{coordinator.node_name(node)} ({node.model or node.mac})"
            for node in (mesh.nodes.values() if mesh else ())
            if node.role != "master"
        }
        for mac in chosen:
            found.setdefault(mac, mac)
        return sorted(
            (selector.SelectOptionDict(value=mac, label=label) for mac, label in found.items()),
            key=lambda o: o["label"].lower(),
        )

    async def _ring_interface_options(
        self, chosen: str, source: str | None = None
    ) -> list[selector.SelectOptionDict]:
        """The interfaces for a ring buffer, and the chosen one if it is not listed.

        Those of the box, or with ``source`` those of that repeater. The names are theirs; a Wi-Fi
        band is added where it is known.
        """
        manager = self.hass.data.get(KEY_CAPTURES, {}).get(self.config_entry.entry_id)
        if manager is not None and source is not None:
            manager = manager.repeaters.get(source)
        if manager is None:
            found, bands = (DEFAULT_INTERFACES if source is None else REPEATER_FALLBACK), {}
        else:
            found = await self.hass.async_add_executor_job(manager.interfaces)
            bands = manager.bands
        labels = {}
        for item in found:
            band = bands.get(item["id"]) or item.get("band")
            name = ", ".join(filter(None, (item["label"], BAND_LABELS.get(band))))
            labels[item["id"]] = f"{name} ({item['id']})"
        labels.setdefault(chosen, chosen)
        return [selector.SelectOptionDict(value=key, label=label) for key, label in labels.items()]

    async def _ring_repeater_schema(self, repeaters: list[str]) -> vol.Schema | None:
        """The ring buffer of one repeater; None where none is controlled yet."""
        if not repeaters:
            return None
        options = self.config_entry.options
        chosen = options.get(CONF_RING_REPEATER)
        if chosen not in repeaters:
            chosen = repeaters[0] if len(repeaters) == 1 else None
        interface = options.get(CONF_RING_REPEATER_INTERFACE, DEFAULT_RING_REPEATER_INTERFACE)
        return vol.Schema(
            {
                vol.Optional(
                    CONF_RING_REPEATER, description={"suggested_value": chosen}
                ): selector.SelectSelector(
                    selector.SelectSelectorConfig(
                        options=self._repeater_options(repeaters),
                        mode=selector.SelectSelectorMode.DROPDOWN,
                    )
                ),
                vol.Optional(
                    CONF_RING_REPEATER_AUTOSTART,
                    default=options.get(CONF_RING_REPEATER_AUTOSTART, False),
                ): bool,
                vol.Optional(
                    CONF_RING_REPEATER_INTERFACE, default=interface
                ): selector.SelectSelector(
                    selector.SelectSelectorConfig(
                        options=await self._ring_interface_options(interface, chosen or ""),
                        custom_value=True,
                        mode=selector.SelectSelectorMode.DROPDOWN,
                    )
                ),
                vol.Optional(
                    CONF_RING_REPEATER_FILTER,
                    description={"suggested_value": options.get(CONF_RING_REPEATER_FILTER)},
                ): selector.TextSelector(),
                vol.Required(
                    CONF_RING_REPEATER_MB,
                    default=options.get(CONF_RING_REPEATER_MB, DEFAULT_RING_MB),
                ): _number(1, RING_MAX_MB, "MB"),
            }
        )

    async def async_step_init(self, user_input: dict[str, Any] | None = None) -> Any:
        errors: dict[str, str] = {}
        if user_input is not None:
            data = {
                **user_input,
                **user_input.get(SECTION_RING, {}),
                **user_input.get(SECTION_RING_REPEATER, {}),
            }
            data.pop(SECTION_RING, None)
            data.pop(SECTION_RING_REPEATER, None)
            if data.get(CONF_RING_REPEATER) not in data.get(CONF_REPEATERS, []):
                # none chosen, or the repeater is no longer controlled: nothing of it stays
                for key in RING_REPEATER_OPTIONS:
                    data.pop(key, None)
            # the form shows an error of a field inside a section only for the form as a whole
            if error := _ring_error(data):
                errors["base"] = error
            else:
                return self.async_create_entry(title="", data=data)

        options = self.config_entry.options
        known: set[str] = set()
        if getattr(self.config_entry, "runtime_data", None) is not None:
            known = set(self.config_entry.runtime_data.all_hosts)
        selected = list(options.get(CONF_FILTER_DEVICES, []))
        hidden = list(options.get(CONF_HIDDEN_MACS, []))
        repeaters = list(options.get(CONF_REPEATERS, []))
        ring_interface = options.get(CONF_RING_INTERFACE, DEFAULT_RING_INTERFACE)
        ring_interfaces = await self._ring_interface_options(ring_interface)
        multi = selector.SelectSelectorConfig(
            options=self._device_options(known | set(selected)),
            multiple=True,
            mode=selector.SelectSelectorMode.DROPDOWN,
        )
        hidden_multi = selector.SelectSelectorConfig(
            options=self._device_options(set(hidden)),
            multiple=True,
            mode=selector.SelectSelectorMode.DROPDOWN,
        )
        ring = vol.Schema(
            {
                vol.Optional(
                    CONF_RING_AUTOSTART, default=options.get(CONF_RING_AUTOSTART, False)
                ): bool,
                vol.Optional(CONF_RING_INTERFACE, default=ring_interface): selector.SelectSelector(
                    selector.SelectSelectorConfig(
                        options=ring_interfaces,
                        custom_value=True,
                        mode=selector.SelectSelectorMode.DROPDOWN,
                    )
                ),
                vol.Optional(
                    CONF_RING_FILTER,
                    description={"suggested_value": options.get(CONF_RING_FILTER)},
                ): selector.TextSelector(),
                vol.Required(
                    CONF_RING_MINUTES,
                    default=options.get(CONF_RING_MINUTES, DEFAULT_RING_MINUTES),
                ): _number(RING_MIN_MINUTES, RING_MAX_MINUTES, "min"),
                vol.Required(
                    CONF_RING_MB, default=options.get(CONF_RING_MB, DEFAULT_RING_MB)
                ): _number(1, RING_MAX_MB, "MB"),
                vol.Optional(
                    CONF_RING_TRIGGER,
                    description={"suggested_value": options.get(CONF_RING_TRIGGER)},
                ): selector.EntitySelector(),
                vol.Optional(
                    CONF_RING_TRIGGER_STATE,
                    description={"suggested_value": options.get(CONF_RING_TRIGGER_STATE)},
                ): selector.TextSelector(),
                vol.Required(
                    CONF_RING_AFTER, default=options.get(CONF_RING_AFTER, DEFAULT_RING_AFTER)
                ): _number(0, 300, "s"),
                vol.Optional(
                    CONF_RING_SAVE_ON_END, default=options.get(CONF_RING_SAVE_ON_END, True)
                ): bool,
            }
        )
        ring_repeater = await self._ring_repeater_schema(repeaters)
        schema = vol.Schema(
            {
                vol.Optional(
                    CONF_SCAN_INTERVAL,
                    default=options.get(CONF_SCAN_INTERVAL, DEFAULT_SCAN_INTERVAL),
                ): vol.All(int, vol.Range(min=15, max=300)),
                vol.Optional(
                    CONF_CONSIDER_HOME,
                    default=options.get(CONF_CONSIDER_HOME, DEFAULT_CONSIDER_HOME),
                ): vol.All(int, vol.Range(min=0, max=900)),
                vol.Optional(
                    CONF_DEVICE_TRACKING,
                    default=options.get(CONF_DEVICE_TRACKING, DEFAULT_DEVICE_TRACKING),
                ): bool,
                vol.Optional(
                    CONF_ADOPT_NAMES,
                    default=options.get(CONF_ADOPT_NAMES, DEFAULT_ADOPT_NAMES),
                ): bool,
                vol.Optional(
                    CONF_SKIP_OFFLINE,
                    default=options.get(CONF_SKIP_OFFLINE, DEFAULT_SKIP_OFFLINE),
                ): bool,
                vol.Optional(
                    CONF_SHOW_VENDOR,
                    default=options.get(CONF_SHOW_VENDOR, DEFAULT_SHOW_VENDOR),
                ): bool,
                vol.Optional(
                    CONF_WAKE_ON_LAN_WIFI,
                    default=options.get(CONF_WAKE_ON_LAN_WIFI, DEFAULT_WAKE_ON_LAN_WIFI),
                ): bool,
                vol.Optional(
                    CONF_STALE_REPAIR,
                    default=options.get(CONF_STALE_REPAIR, DEFAULT_STALE_REPAIR),
                ): bool,
                vol.Optional(
                    CONF_STALE_DAYS,
                    default=options.get(CONF_STALE_DAYS, DEFAULT_STALE_DAYS),
                ): vol.All(int, vol.Range(min=7, max=365)),
                vol.Required(
                    CONF_NOISE_WARN_DB,
                    default=options.get(CONF_NOISE_WARN_DB, DEFAULT_NOISE_WARN_DB),
                ): _number(0, 60, "dB"),
                # a section must not have a default: the frontend would start it with that, and not
                # with the defaults and suggested values of its fields
                vol.Required(SECTION_RING): section(ring, {"collapsed": True}),
                **(
                    {
                        vol.Required(SECTION_RING_REPEATER): section(
                            ring_repeater, {"collapsed": True}
                        )
                    }
                    if ring_repeater
                    else {}
                ),
                vol.Optional(
                    CONF_IGNORE_GUESTS,
                    default=options.get(CONF_IGNORE_GUESTS, DEFAULT_IGNORE_GUESTS),
                ): bool,
                vol.Optional(
                    CONF_IGNORE_PRIVATE_MACS,
                    default=options.get(CONF_IGNORE_PRIVATE_MACS, DEFAULT_IGNORE_PRIVATE_MACS),
                ): bool,
                vol.Optional(
                    CONF_FILTER_MODE, default=options.get(CONF_FILTER_MODE, FILTER_ALL)
                ): selector.SelectSelector(
                    selector.SelectSelectorConfig(
                        options=[FILTER_ALL, FILTER_INCLUDE, FILTER_EXCLUDE],
                        translation_key=CONF_FILTER_MODE,
                        mode=selector.SelectSelectorMode.DROPDOWN,
                    )
                ),
                vol.Optional(CONF_FILTER_DEVICES, default=selected): selector.SelectSelector(multi),
                vol.Optional(CONF_HIDDEN_MACS, default=hidden): selector.SelectSelector(
                    hidden_multi
                ),
                vol.Optional(
                    CONF_SWITCH_AREAS, default=options.get(CONF_SWITCH_AREAS, SWITCH_AREAS)
                ): selector.SelectSelector(
                    selector.SelectSelectorConfig(
                        options=SWITCH_AREAS,
                        multiple=True,
                        translation_key=CONF_SWITCH_AREAS,
                        mode=selector.SelectSelectorMode.LIST,
                    )
                ),
                vol.Optional(CONF_REPEATERS, default=repeaters): selector.SelectSelector(
                    selector.SelectSelectorConfig(
                        options=self._repeater_options(repeaters),
                        multiple=True,
                        mode=selector.SelectSelectorMode.DROPDOWN,
                    )
                ),
            }
        )
        return self.async_show_form(step_id="init", data_schema=schema, errors=errors)
