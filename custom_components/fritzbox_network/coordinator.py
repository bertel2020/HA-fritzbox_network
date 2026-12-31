"""DataUpdateCoordinator for the FRITZ!Box network integration."""

from __future__ import annotations

import asyncio
from collections import deque
from collections.abc import Callable, Coroutine
from dataclasses import replace
from datetime import datetime, timedelta
import json
import logging
import re
import time
from typing import Any, Literal
from xml.etree import ElementTree as ET

from fritzconnection.core.exceptions import (
    FritzAuthorizationError,
    FritzConnectionException,
    FritzSecurityError,
)
from homeassistant.config_entries import ConfigEntry, ConfigEntryState
from homeassistant.core import HomeAssistant, callback
from homeassistant.exceptions import (
    ConfigEntryAuthFailed,
    HomeAssistantError,
    ServiceValidationError,
)
from homeassistant.helpers import device_registry as dr, issue_registry as ir
from homeassistant.helpers.device_registry import CONNECTION_NETWORK_MAC
from homeassistant.helpers.storage import Store
from homeassistant.helpers.update_coordinator import DataUpdateCoordinator, UpdateFailed
from homeassistant.util import dt as dt_util
from homeassistant.util.hass_dict import HassKey
import requests

from .addresses import AddressNotes
from .api import ROUTE_INTERFACE, FritzNetworkClient
from .const import (
    BACKOFF_AFTER_FAILURES,
    CONF_ADOPT_NAMES,
    CONF_CONSIDER_HOME,
    CONF_NOISE_WARN_DB,
    CONF_SCAN_INTERVAL,
    CONF_SHOW_VENDOR,
    CONF_SKIP_OFFLINE,
    CONF_WAKE_ON_LAN_WIFI,
    DEFAULT_ADOPT_NAMES,
    DEFAULT_CONSIDER_HOME,
    DEFAULT_NOISE_WARN_DB,
    DEFAULT_SCAN_INTERVAL,
    DEFAULT_SHOW_VENDOR,
    DEFAULT_SKIP_OFFLINE,
    DEFAULT_WAKE_ON_LAN_WIFI,
    DOMAIN,
    EVENT_DEVICE_RENAMED,
    EVENT_DEVICE_ROAMED,
    EVENT_INTERNET_DISCONNECTED,
    EVENT_INTERNET_IP_CHANGED,
    EVENT_INTERNET_RECONNECTED,
    EVENT_NEW_DEVICE,
    FILTER_PROFILE_REFRESH_POLLS,
    FIRMWARE_REFRESH_POLLS,
    INTERNET_DETAIL_POLLS,
    INTERNET_EVENTS,
    INTERNET_HISTORY,
    MAX_BACKOFF_SECONDS,
    MESH_KEEP_POLLS,
    RESERVATION_PER_POLL,
    RESERVATION_REFRESH_SECONDS,
    ROAM_CONFIRM_POLLS,
    ROUTES_FAILED_READS,
    ROUTES_GONE_READS,
    ROUTES_POLLS,
    VPN_EMPTY_POLLS,
    VPN_VERIFY_SECONDS,
    WAN_OVERRIDE_SECONDS,
    vpn_identifier,
)
from .device_kinds import DeviceKinds
from .filters import select_hosts
from .history import DeviceHistory
from .known_devices import KnownDevices
from .latency import LatencyMonitor
from .models import (
    HOST_LINKS,
    ClientLink,
    FirmwareInfo,
    Host,
    InternetInfo,
    MeshNode,
    MeshTopology,
    NetworkData,
    PortRule,
    VpnConnection,
    WifiNetwork,
    dhcp_pool_of,
    parse_firmware,
    parse_internet,
    parse_vpn,
    profile_names,
)
from .routes import RouteRefused, home_network, validate_route
from .timed_block import (
    OVERDUE_AFTER,
    TimedBlock,
    TimedBlocks,
    async_create_foreign_issue,
    async_create_stuck_issue,
    async_delete_device_issues,
    async_delete_settled_issues,
    async_lift_all,
    async_update_overdue_issue,
    block_name,
    listed_address,
    release_target,
)
from .timed_guest import (
    ISSUE_OVERDUE as ISSUE_GUEST_OVERDUE,
    ISSUE_STUCK as ISSUE_GUEST_STUCK,
    ISSUE_UNCONNECTED as ISSUE_GUEST_UNCONNECTED,
    TimedGuest,
    async_set_guest_issue,
)
from .timed_profile import (
    ProfileTimes,
    TimedProfile,
    async_create_gone_issue,
    async_delete_gone_issue,
    async_delete_stuck_profile_issue,
    async_note_stuck_profiles,
    async_restore_all,
    async_update_profile_overdue_issue,
    chosen_gone_issues,
    may_set_previous,
    own_profiles,
)
from .utilization import UtilizationMonitor
from .vendor import vendor_of

_LOGGER = logging.getLogger(__name__)

type FritzNetworkConfigEntry = ConfigEntry[FritzNetworkCoordinator]

# seconds the time the connection was set up may differ between polls before it counts as new
INTERNET_SINCE_TOLERANCE = 10
# What a write to the box can raise: the fritzconnection errors, and the network errors of requests,
# which fritzconnection passes on as they are (a box that is down, a timeout).
ACTION_ERRORS = (FritzConnectionException, OSError)
_FETCH_ERRORS = (FritzConnectionException, OSError, ET.ParseError, ValueError, KeyError)

# the byte counters of the box are 32 bit on some models and wrap around
_COUNTER_WRAP = 2**32
# a rate beyond this (kbit/s) is a counter that jumped, not traffic
_MAX_RATE_KBIT = 10_000_000


# a single refusal happens, for one right after the box restarted: only this many in a row
# make Home Assistant ask the user to sign in again
AUTH_ATTEMPTS = 3
# outlives the coordinator, so the count holds over retries of the setup
_REFUSALS: HassKey[dict[str, int]] = HassKey(f"{DOMAIN}_refused_logins")


def login_refused_for_good(hass: HomeAssistant, entry_id: str) -> bool:
    """Count a refused login; True once it was refused too often in a row."""
    refusals = hass.data.setdefault(_REFUSALS, {})
    refusals[entry_id] = refusals.get(entry_id, 0) + 1
    return refusals[entry_id] >= AUTH_ATTEMPTS


def login_accepted(hass: HomeAssistant, entry_id: str) -> None:
    hass.data.get(_REFUSALS, {}).pop(entry_id, None)


# what became of going back to the previous access profile
EndResult = Literal["set", "pending", "dropped"]


def _unconfirmed_profiles(running: TimedProfile, new: str) -> tuple[str, ...]:
    """The own profiles a device may have while ``new`` is not confirmed, besides ``new``.

    Any change without an answer may have arrived, so all of them since the last confirmed one.
    """
    sent = dict.fromkeys((*running.replaced, running.temporary))
    return tuple(profile for profile in sent if profile not in (new, running.previous))


def _refuses_page(err: Exception) -> bool:
    """Whether a read of the web interface says that there is no such page."""
    if isinstance(err, json.JSONDecodeError):
        return True
    status = getattr(getattr(err, "response", None), "status_code", None)
    return status in (400, 403, 404)


class FritzNetworkCoordinator(DataUpdateCoordinator[NetworkData]):
    """Polls the host list and the mesh topology of the box."""

    def __init__(
        self,
        hass: HomeAssistant,
        entry: FritzNetworkConfigEntry,
        client: FritzNetworkClient,
        serial: str,
        can_write: bool,
        box_device_id: str,
        history: DeviceHistory | None = None,
    ) -> None:
        self._base_interval = entry.options.get(CONF_SCAN_INTERVAL, DEFAULT_SCAN_INTERVAL)
        super().__init__(
            hass,
            _LOGGER,
            config_entry=entry,
            name=DOMAIN,
            update_interval=timedelta(seconds=self._base_interval),
        )
        self.client = client
        self.serial = serial
        self.can_write = can_write
        self.box_device_id = box_device_id
        self.history = history
        # what the user noted about the address space; set up with the entry
        self.addresses: AddressNotes | None = None
        # the devices the user ticked off; set up with the entry, before the first poll
        self.known_devices: KnownDevices | None = None
        self.device_kinds: DeviceKinds | None = None
        self.latency: LatencyMonitor | None = None
        # the timed internet blocks; set up with the entry. One lock for all that switches the
        # internet access, so that of two requests the last one wins
        self.blocks: TimedBlocks | None = None
        self.timed_guest: TimedGuest | None = None
        self._guest_lock = asyncio.Lock()
        # as for the blocks: when the box was last told to switch on for a while, and by which poll
        self._guest_sent: tuple[int, float] = (0, 0.0)
        # what the last poll read, without what is only shown until the box shows it
        self._guest_polled: bool | None = None
        self._access_lock = asyncio.Lock()
        # polls are numbered as they start: a list read before a block was sent does not show it.
        # mac -> (the number of the last poll started before the block, monotonic deadline): until
        # both are past, a list that says "free" does not mean that the block was released
        self._polls_started = 0
        self._hosts_poll = 0  # the poll that read all_hosts
        self._hosts_read = 0.0  # and when it began, monotonic
        self._block_sent: dict[str, tuple[int, float]] = {}
        # the timed access profiles; set up with the entry, switched under the same lock.
        # mac -> the same pair as above, for a profile that was just sent
        self.profile_times: ProfileTimes | None = None
        self._profile_sent: dict[str, tuple[int, float]] = {}
        self.utilization_history: UtilizationMonitor | None = None
        # Unfiltered host list: the options flow offers it for selection.
        self.all_hosts: dict[str, Host] = {}
        # None until the first poll: what the box lists then is not new.
        self._known_macs: set[str] | None = None
        # devices deleted in the box: mac -> when, so that a poll that ran then cannot bring
        # them back; and the ones the entities are being told about right now
        self._deleted_at: dict[str, float] = {}
        self.deleted_macs: set[str] = set()
        # the access point each device is confirmed at, and one it was seen at since
        self._access_points: dict[str, str] = {}
        self._pending_roam: dict[str, tuple[str, int]] = {}
        # the repeaters the user chose to control, by the MAC of their mesh node; see repeater.py
        self.repeaters: dict[str, Any] = {}
        self.last_active: dict[str, datetime] = {}
        self._failures = 0
        self.last_success: datetime | None = None
        # (mac, Host field) -> (value, monotonic deadline): see WAN_OVERRIDE_SECONDS
        self._overrides: dict[tuple[str, str], tuple[Any, float]] = {}
        # id -> name of the access profiles of the box, read now and then
        self.filter_profiles: dict[str, str] = {}
        # also those deleted since: a repair names them
        self._seen_profiles: dict[str, str] = {}
        self._polls = 0
        # the reads that failed, each with the last time it did, for the diagnostics
        self.read_problems: dict[str, dict[str, Any]] = {}
        self._mesh_failures = 0  # reads of the mesh that failed in a row
        # the nodes of the mesh read last, kept over restarts for a setup whose read fails
        self._node_store: Store[list[dict[str, Any]]] = Store(
            hass, 1, f"{DOMAIN}.mesh.{entry.entry_id}"
        )
        self._stored_nodes: list[dict[str, Any]] = []
        # when the box started, as far as known; moved only if it differs by more than a minute
        # (the uptime is read now and then, and each read is a little different)
        self.box_boot: datetime | None = None
        # when the internet connection was set up, and the reading it was worked out from
        self.internet_since: datetime | None = None
        self._since_info: InternetInfo | None = None
        self._uptime_stale = False
        # the CPU temperature: whether the box has the sensor (None = not asked yet), the last
        # value, and how many entities want it; it is read only while one does
        # whether the box passes status information over UPnP (the internet values come from it)
        self.upnp_enabled: bool | None = None
        self.cpu_supported: bool | None = None
        self.cpu_temperature: int | None = None
        self._cpu_demand = 0
        self._cpu_stale = False
        # CPU load and RAM from one page: whether the box has them (None = not asked yet), the
        # last values and how many entities want them
        self.util_supported: bool | None = None
        self.utilization: dict[str, int] = {}
        self._util_demand = 0
        self._util_stale = False
        # the LED display of the box; None while nothing is known
        self.led: dict[str, Any] | None = None
        self.led_supported: bool | None = None
        self._led_demand = 0
        self._led_stale = False
        # WPS is read for the panel only; the button lock as the LED display
        self.wps: dict[str, str] | None = None
        self.wps_supported: bool | None = None
        self.button_lock: bool | None = None
        self.button_lock_supported: bool | None = None
        self._lock_demand = 0
        self._lock_stale = False
        self.note_uptime(getattr(client, "uptime", None))
        # The first poll reads only what the devices and the internet card need, so the setup is
        # not held up by the web interface of the box; a second poll right after it reads the rest.
        self._lean = True
        # polls in a row that gave no WireGuard list although there had been one
        self._vpn_empty = 0
        # the static routes: failed reads in a row, reads in a row that missed a route that was
        # seen before, and the networks whose route is gone (their entities are removed)
        self._routes_failed = 0
        self._routes_missing: dict[str, int] = {}
        self._routes_force = False
        self._routes_generation = 0  # counts the routes written from the event loop
        self.routes_gone: set[str] = set()
        # the internet connection: the slow part of the last read, the byte counters of the poll
        # before, the throughput since then, the last hour of it and what happened to the line
        self._internet_slow: dict[str, Any] = {}
        self._internet_counters: tuple[float, int, int] | None = None
        self.internet_rate: tuple[float, float] | None = None
        # (value, monotonic deadline) of a guest Wi-Fi switch the box has not shown yet
        self._guest_override: tuple[bool, float] | None = None
        # when the guest password was last set from here, for what shows it (the QR code)
        self.guest_password_changed: datetime | None = None
        # the other Wi-Fi networks, read every tenth poll; a switch just made shows at once
        self._wifi: dict[str, WifiNetwork] | None = None
        self._wifi_overrides: dict[str, tuple[bool, float]] = {}
        self._wifi_force = False
        # the port forwardings: read once to see what there is, then only while a switch is on
        self._port_rules: dict[str, PortRule] | None = None
        self._port_overrides: dict[str, tuple[bool, float]] = {}
        self._port_demand = 0
        self._port_stale = False
        # the firmware offer of the box, asked for now and then
        self._firmware: FirmwareInfo | None = None
        # the DHCP range of the box, asked for now and then
        self._dhcp_pool: tuple[int, int] | None = None
        # whether the box always gives a device the same address: mac -> (when read, fixed or None)
        self.ip_reservations: dict[str, tuple[float, bool | None]] = {}
        # the home network as the box described it last: mask, gateway, DHCP range, reserved
        self.network: dict[str, Any] | None = None
        # the repeaters the box did not list, and since when
        self.repeaters_lost_since: dict[str, datetime] = {}
        # since when the noise margin of the DSL line has been below the limit
        self.internet_low_margin_since: datetime | None = None
        self.internet_samples: deque[tuple[float, float, float]] = deque(maxlen=INTERNET_HISTORY)
        self.internet_events: deque[dict[str, Any]] = deque(
            history.connection_events()[:INTERNET_EVENTS] if history else (), maxlen=INTERNET_EVENTS
        )
        # How long the last and the slowest poll took, shown in the diagnostics.
        # set while a poll runs into a box that is gone, so it stops asking
        self._gone: requests.RequestException | None = None
        self._failures = 0
        # the FRITZ!OS the connection was made with, as the mesh names it
        self._connected_version: str | None = None
        self.last_fetch_seconds: float | None = None
        # when the box last answered a poll, for the panel to say how old its data are
        self.last_success: datetime | None = None
        self.slowest_fetch_seconds: float = 0.0
        # Options at setup: removing a device only adds to the hidden list and
        # needs no reload (see __init__._async_update_listener).
        self.options_snapshot = dict(entry.options)
        # the logins of repeaters kept in the data, as set at the setup
        self.logins_snapshot: dict[str, dict[str, str]] = {}

    @property
    def _options(self):
        return self.config_entry.options

    def _read[T](self, call: Callable[..., T], *args: Any, **kwargs: Any) -> T:
        """One read of the poll; a box that is gone is not asked for the rest of it.

        Each read handles its own errors, so without this every one of them would wait for the
        timeout. What is skipped counts as failed, like the read that noticed it. One failure is
        not enough: a connection may drop, and a long list may take long on a box that is there.
        """
        if self._gone is not None:
            raise self._gone
        try:
            result = call(*args, **kwargs)
        except (requests.ConnectionError, requests.Timeout) as err:
            self._failures += 1
            if self._failures >= 2:
                self._gone = err
            raise
        self._failures = 0
        return result

    def _read_web[T](self, call: Callable[..., T], *args: Any, **kwargs: Any) -> T:
        """A read of the web interface: skipped with the others, but its failure says nothing
        about the box, as it has a port and a session of its own."""
        if self._gone is not None:
            raise self._gone
        return call(*args, **kwargs)

    def _fetch_internet(self) -> tuple[dict[str, Any], dict[str, Any]] | None:
        """The internet connection; it must never fail the poll of the devices."""
        previous = self.data.internet if self.data else None
        try:
            details = not self._internet_slow or self._polls % INTERNET_DETAIL_POLLS == 0
            fast, slow = self._read(self.client.get_internet, details)
            uptime = int(fast.get("GetStatusInfo", {}).get("NewUptime", 0))
            # a new connection may have a new address: read it now, not at the next round
            status = fast.get("GetStatusInfo", {}).get("NewConnectionStatus")
            if (
                not details
                and previous
                and (
                    (previous.uptime is not None and uptime < previous.uptime)
                    # a line that dropped: its state is read now, not at the tenth poll
                    or (previous.connected and status is not None and status != "Connected")
                )
            ):
                slow = self._read(self.client.get_internet, True)[1]
        except (*_FETCH_ERRORS, TypeError) as err:
            self._unavailable("Internet connection", err)
            return None
        return fast, slow

    def _fetch_firmware(self) -> None:
        """The firmware offer, now and then; what was known stays if the box does not answer."""
        if self._polls % FIRMWARE_REFRESH_POLLS:
            return
        try:
            offer = parse_firmware(self._read(self.client.get_firmware))
        except (*_FETCH_ERRORS, TypeError) as err:
            self._unavailable("Firmware offer", err)
            return
        if offer is not None:
            self._firmware = offer

    def note_uptime(self, seconds: int | None) -> None:
        """When the box started, from how long it has run; kept while it moves by a minute."""
        if seconds is None:
            return
        boot = (dt_util.utcnow() - timedelta(seconds=seconds)).replace(second=0, microsecond=0)
        if self.box_boot is None or abs((boot - self.box_boot).total_seconds()) > 60:
            self.box_boot = boot

    def internet_connected_since(self, info: InternetInfo) -> datetime | None:
        """When the internet connection was set up, from its uptime; None while it is down.

        Kept still while the connection stays: each poll reads the uptime a little differently,
        and a state that moves with every poll is no state. It moves when the value differs by
        more than ten seconds, that is when the connection was set up anew.
        """
        if self._since_info is info:
            return self.internet_since
        self._since_info = info
        if info.connected is not True or info.uptime is None:
            self.internet_since = None
            return None
        since = (dt_util.utcnow() - timedelta(seconds=info.uptime)).replace(microsecond=0)
        if (
            self.internet_since is None
            or abs((since - self.internet_since).total_seconds()) > INTERNET_SINCE_TOLERANCE
        ):
            self.internet_since = since
        return self.internet_since

    def _fetch_uptime(self) -> None:
        """How long the box has run, now and then and after it was unreachable or restarted.

        The setup read it already, so the first poll does not. The answer of the box is large
        (its event log), hence not at every poll.
        """
        if not self._uptime_stale and (self._polls == 0 or self._polls % FIRMWARE_REFRESH_POLLS):
            return
        try:
            self.note_uptime(self._read(self.client.read_uptime))
        except (*_FETCH_ERRORS, TypeError) as err:
            self._unavailable("Uptime", err)
            return
        self._uptime_stale = False

    @callback
    def async_want_cpu_temperature(self) -> Callable[[], None]:
        """An entity wants the temperature: it is read from the next poll on, until it is gone."""
        self._cpu_demand += 1
        self._cpu_stale = True

        @callback
        def _release() -> None:
            self._cpu_demand -= 1

        return _release

    @callback
    def async_want_utilization(self) -> Callable[[], None]:
        """An entity wants CPU load or RAM: read from the next poll on, until it is gone."""
        self._util_demand += 1
        self._util_stale = True

        @callback
        def _release() -> None:
            self._util_demand -= 1

        return _release

    def _fetch_utilization(self) -> None:
        """CPU load and RAM, if the box tells them and an entity wants them (as the temperature)."""
        if self.util_supported is False:
            return
        probing = self.util_supported is None
        if not probing and not (
            self._util_demand and (self._util_stale or self._polls % INTERNET_DETAIL_POLLS == 0)
        ):
            return
        try:
            found = self._read_web(self.client.get_utilization)
        except (*_FETCH_ERRORS, requests.RequestException, PermissionError, TypeError) as err:
            self._unavailable("CPU load and RAM", err)
            return
        self._util_stale = False
        if not found:
            if probing:
                self.util_supported = False
            return
        self.util_supported = True
        self.utilization = found

    @callback
    def async_want_led(self) -> Callable[[], None]:
        """An entity wants the LED display: read from the next poll on, until it is gone."""
        self._led_demand += 1
        self._led_stale = True

        @callback
        def _release() -> None:
            self._led_demand -= 1

        return _release

    def _fetch_led(self) -> None:
        """The LED display: asked once, then only while an entity wants it (as the load).

        The setting is changed with the right to do so only, so without it nothing is asked.
        """
        if not self.can_write or self.led_supported is False:
            return
        probing = self.led_supported is None
        if not probing and not (
            self._led_demand and (self._led_stale or self._polls % INTERNET_DETAIL_POLLS == 0)
        ):
            return
        try:
            found = self._read_web(self.client.get_led)
        except (json.JSONDecodeError, requests.HTTPError) as err:
            self._unavailable("LED display", err)
            # no JSON or no such page, also with a new session: this box has no such setting
            if probing and _refuses_page(err):
                self.led_supported = False
            return
        except (*_FETCH_ERRORS, requests.RequestException, PermissionError, ValueError) as err:
            self._unavailable("LED display", err)
            return
        self._led_stale = False
        if probing:
            self.led_supported = found is not None
        self.led = found

    async def async_read_led(self) -> dict[str, Any] | None:
        """The LED display as the box has it now, for the panel; the last known if it fails."""
        if not self.led_supported:
            return self.led
        try:
            self.led = await self.hass.async_add_executor_job(self.client.get_led)
        except (*_FETCH_ERRORS, requests.RequestException, PermissionError, ValueError) as err:
            self._unavailable("LED display", err)
        else:
            self.async_update_listeners()
        return self.led

    async def async_set_led(self, on: bool | None = None, step: int | None = None) -> None:
        """Set the LED display or its brightness and show what the box then says."""
        try:
            found = await self.hass.async_add_executor_job(self.client.set_led, on, step)
        except (*_FETCH_ERRORS, requests.RequestException, PermissionError, ValueError) as err:
            # the box may have taken it all the same: the next poll reads it
            self._led_stale = True
            raise HomeAssistantError(
                translation_domain=DOMAIN,
                translation_key="action_failed",
                translation_placeholders={"error": str(err)},
            ) from err
        self.led = found
        self.async_update_listeners()

    def _fetch_wps(self) -> None:
        """Whether the box has WPS: asked until it has answered, with the right to start it."""
        if not self.can_write or self.wps_supported is not None:
            return
        try:
            found = self._read_web(self.client.get_wps)
        except (*_FETCH_ERRORS, requests.RequestException, PermissionError, ValueError) as err:
            self._unavailable("WPS", err)
            return
        self.wps_supported = found is not None
        self.wps = found

    async def async_read_wps(self) -> dict[str, str] | None:
        """Whether WPS runs now: it can be started and ends at the box as well."""
        if not self.wps_supported:
            return None
        try:
            self.wps = await self.hass.async_add_executor_job(self.client.get_wps)
        except (*_FETCH_ERRORS, requests.RequestException, PermissionError, ValueError) as err:
            self._unavailable("WPS", err)
        return self.wps

    async def async_set_wps(self, start: bool) -> None:
        action = self.client.start_wps if start else self.client.stop_wps
        try:
            self.wps = await self.hass.async_add_executor_job(action)
        except (*_FETCH_ERRORS, requests.RequestException, PermissionError, ValueError) as err:
            raise HomeAssistantError(
                translation_domain=DOMAIN,
                translation_key="action_failed",
                translation_placeholders={"error": str(err)},
            ) from err

    @callback
    def async_want_button_lock(self) -> Callable[[], None]:
        """An entity wants the button lock: read from the next poll on, until it is gone."""
        self._lock_demand += 1
        self._lock_stale = True

        @callback
        def _release() -> None:
            self._lock_demand -= 1

        return _release

    def _fetch_button_lock(self) -> None:
        """The button lock: asked once, then only while an entity wants it (as the LEDs)."""
        if not self.can_write or self.button_lock_supported is False:
            return
        probing = self.button_lock_supported is None
        if not probing and not (
            self._lock_demand and (self._lock_stale or self._polls % INTERNET_DETAIL_POLLS == 0)
        ):
            return
        try:
            found = self._read_web(self.client.get_button_lock)
        except (json.JSONDecodeError, requests.HTTPError) as err:
            self._unavailable("Button lock", err)
            if probing and _refuses_page(err):
                self.button_lock_supported = False
            return
        except (*_FETCH_ERRORS, requests.RequestException, PermissionError, ValueError) as err:
            self._unavailable("Button lock", err)
            return
        self._lock_stale = False
        if probing:
            self.button_lock_supported = found is not None
        self.button_lock = found

    async def async_read_button_lock(self) -> bool | None:
        """The button lock as the box has it now, for the panel; the last known if it fails."""
        if not self.button_lock_supported:
            return self.button_lock
        try:
            self.button_lock = await self.hass.async_add_executor_job(self.client.get_button_lock)
        except (*_FETCH_ERRORS, requests.RequestException, PermissionError, ValueError) as err:
            self._unavailable("Button lock", err)
        else:
            self.async_update_listeners()
        return self.button_lock

    async def async_set_button_lock(self, locked: bool) -> None:
        try:
            found = await self.hass.async_add_executor_job(self.client.set_button_lock, locked)
        except (*_FETCH_ERRORS, requests.RequestException, PermissionError, ValueError) as err:
            # the box may have taken it all the same: the next poll reads it
            self._lock_stale = True
            raise HomeAssistantError(
                translation_domain=DOMAIN,
                translation_key="action_failed",
                translation_placeholders={"error": str(err)},
            ) from err
        self.button_lock = found
        self.async_update_listeners()

    def _fetch_cpu_temperature(self) -> None:
        """The CPU temperature, if the box has the sensor and an entity wants it.

        Asked once to see whether the sensor is there, then at every ``INTERNET_DETAIL_POLLS``-th
        poll while an entity is on (a web request each). A box that says it has none is not asked
        again until the next setup; a read that fails is tried again.
        """
        if self.cpu_supported is False:
            return
        probing = self.cpu_supported is None
        if not probing and not (
            self._cpu_demand and (self._cpu_stale or self._polls % INTERNET_DETAIL_POLLS == 0)
        ):
            return
        try:
            value = self._read_web(self.client.get_cpu_temperature)
        except (*_FETCH_ERRORS, requests.RequestException, PermissionError, TypeError) as err:
            self._unavailable("CPU temperature", err)
            return
        self._cpu_stale = False
        if value is None:
            if probing:
                self.cpu_supported = False
            return
        self.cpu_supported = True
        self.cpu_temperature = value

    def _fetch_upnp(self) -> None:
        """Whether UPnP status information is on, now and then; the last answer stays otherwise."""
        if self._polls % FIRMWARE_REFRESH_POLLS:
            return
        try:
            enabled = self._read(self.client.get_upnp_enabled)
        except (*_FETCH_ERRORS, TypeError) as err:
            self._unavailable("UPnP status", err)
            return
        if enabled is not None:
            self.upnp_enabled = enabled

    def _fetch_dhcp_pool(self) -> None:
        """The DHCP range, now and then; what was known stays if the box does not answer."""
        if self._polls % FIRMWARE_REFRESH_POLLS:
            return
        try:
            network = self._read(self.client.get_network)
        except (*_FETCH_ERRORS, TypeError) as err:
            self._unavailable("DHCP range", err)
            return
        if network is not None:
            self._dhcp_pool = dhcp_pool_of(network)
            self.network = network

    def _fetch_reservations(self, hosts: list[Host]) -> None:
        """Read the fixed-address state of the devices never read or read longer ago than an hour.

        The box tells it only in its web interface. One request answers for all devices; those it
        leaves open take a request each, so a poll reads no more than ``RESERVATION_PER_POLL`` of
        them, the ones never read and online first. A device the box does not answer for is asked
        again after the same time as the others.
        """
        now = time.monotonic()
        due = sorted(
            (
                h
                for h in hosts
                if (read := self.ip_reservations.get(h.mac)) is None
                or now - read[0] > RESERVATION_REFRESH_SECONDS
            ),
            key=lambda h: (h.mac in self.ip_reservations, not h.active),
        )
        if not due:
            return
        macs = [h.mac for h in due]
        try:
            found = self._read_web(
                self.client.get_ip_reservations, macs, max_age=0, limit=RESERVATION_PER_POLL
            )
        except (*_FETCH_ERRORS, requests.RequestException, PermissionError, TypeError) as err:
            self._unavailable("Fixed addresses", err)
            found = dict.fromkeys(macs[:RESERVATION_PER_POLL])
        for mac, reservation in found.items():
            self.ip_reservations[mac] = (
                now,
                reservation["fixed"] if isinstance(reservation, dict) else None,
            )

    def _fetch_routes(self) -> list[dict[str, Any]] | None:
        """The static routes, read every ``ROUTES_POLLS`` polls; the last stay if a read fails.

        Only read where there are entities for them, that is with the right to change settings.
        After ``ROUTES_FAILED_READS`` failed reads in a row the routes count as unknown, so their
        entities turn unavailable instead of showing a state nobody has checked for a long time.
        """
        if not self.can_write:
            return None
        previous = self.data.routes if self.data else None
        if previous is not None and not self._routes_force and self._polls % ROUTES_POLLS:
            return previous
        self._routes_force = False
        try:
            found = self._read(self.client.get_routes)
        except (*_FETCH_ERRORS, requests.RequestException, TypeError) as err:
            self._unavailable("Static routes", err)
            self._routes_failed += 1
            return previous if self._routes_failed < ROUTES_FAILED_READS else None
        self._routes_failed = 0
        return found

    def _note_routes(self, found: list[dict[str, Any]]) -> None:
        """Count the reads that miss a route seen before; two in a row make it gone."""
        networks = {route["network"] for route in found}
        for network in networks:
            self._routes_missing[network] = 0
        for network in list(self._routes_missing):
            if network in networks:
                continue
            self._routes_missing[network] += 1
            if self._routes_missing[network] >= ROUTES_GONE_READS:
                del self._routes_missing[network]
                self.routes_gone.add(network)

    def _fetch_vpn(self) -> list[VpnConnection] | None:
        """The WireGuard connections; what was known stays if the box does not answer.

        A list that is empty or missing although there were connections is not believed at once:
        the box answers like that while it starts up or when the session was dropped. It is taken
        after ``VPN_EMPTY_POLLS`` polls in a row.
        """
        previous = self.data.vpn if self.data else None
        try:
            found = parse_vpn(self._read_web(self.client.get_vpn))
        except (*_FETCH_ERRORS, requests.RequestException, PermissionError, TypeError) as err:
            self._unavailable("WireGuard connections", err)
            return previous
        if previous and not found:
            self._vpn_empty += 1
            if self._vpn_empty < VPN_EMPTY_POLLS:
                _LOGGER.debug(
                    "No WireGuard list from the box (%d), keeping the last", self._vpn_empty
                )
                return previous
        else:
            self._vpn_empty = 0
        return found

    def _fetch_wifi(self) -> None:
        """The Wi-Fi networks by band, now and then; the last stay if the box does not answer.

        Only where there are switches for them, that is with the right to change settings.
        """
        if not self.can_write:
            return
        # a switch just made is read at every poll until the box shows it, then every tenth poll
        due = self._wifi_force or bool(self._wifi_overrides)
        if self._wifi is not None and not due and self._polls % INTERNET_DETAIL_POLLS:
            return
        self._wifi_force = False
        try:
            found = self._read(self.client.get_wifi_networks)
        except (*_FETCH_ERRORS, TypeError) as err:
            self._unavailable("Wi-Fi networks", err)
            return
        self._wifi = found or self._wifi

    @callback
    def async_want_port_rules(self) -> Callable[[], None]:
        """A switch for a forwarding is on: the forwardings are read from the next poll on."""
        self._port_demand += 1
        self._port_stale = True

        @callback
        def _release() -> None:
            self._port_demand -= 1

        return _release

    def _fetch_port_rules(self) -> None:
        """The port forwardings: once to see what there is, then while a switch is on.

        The read costs a request for each forwarding, so it is not made for switches that are
        off (they are off by default). A switch just made is read at every poll until the box
        shows it. Only with the right to change settings, which switching needs.
        """
        if not self.can_write:
            return
        first = self._port_rules is None
        due = (
            self._port_stale
            or bool(self._port_overrides)
            or (self._port_demand and self._polls % INTERNET_DETAIL_POLLS == 0)
        )
        if not first and not due:
            return
        try:
            found = self._read(self.client.get_port_rules)
        except (*_FETCH_ERRORS, TypeError) as err:
            self._unavailable("Port forwardings", err)
            return
        self._port_stale = False
        self._port_rules = found

    def _apply_port_overrides(self) -> dict[str, PortRule] | None:
        """The forwardings, with a switch just made shown until the box shows it too."""
        if self._port_rules is None:
            return None
        shown = dict(self._port_rules)
        for key, (value, deadline) in list(self._port_overrides.items()):
            rule = shown.get(key)
            if rule is None or rule.enabled == value or time.monotonic() > deadline:
                del self._port_overrides[key]
            else:
                shown[key] = replace(rule, enabled=value)
        return shown

    def _apply_wifi_overrides(self) -> dict[str, WifiNetwork] | None:
        """The networks, with a switch just made shown until the box shows it too."""
        if self._wifi is None:
            return None
        shown = dict(self._wifi)
        for key, (value, deadline) in list(self._wifi_overrides.items()):
            network = shown.get(key)
            if network is None or network.enabled == value or time.monotonic() > deadline:
                del self._wifi_overrides[key]
            else:
                shown[key] = replace(network, enabled=value)
        return shown

    def _fetch_guest_wifi(self) -> bool | None:
        try:
            return self._read(self.client.get_guest_wifi)
        except (*_FETCH_ERRORS, TypeError) as err:
            self._unavailable("Guest Wi-Fi", err)
            return None

    async def async_load_nodes(self) -> None:
        """Read the nodes of the mesh as they were last; before the first refresh."""
        self._stored_nodes = await self._node_store.async_load() or []

    async def _async_store_nodes(self, mesh: MeshTopology | None) -> None:
        """Keep who the box and the repeaters are; written only when that changed."""
        if mesh is None or not mesh.nodes:
            return
        nodes = [
            {
                "uid": node.uid,
                "mac": node.mac,
                "name": node.name,
                "model": node.model,
                "firmware": node.firmware,
                "role": node.role,
                "macs": sorted(node.macs),
            }
            for node in mesh.nodes.values()
        ]
        if nodes != self._stored_nodes:
            self._stored_nodes = nodes
            await self._node_store.async_save(nodes)

    def _mesh_after_failure(self, err: Exception) -> MeshTopology | None:
        """The mesh to go on with after a read that failed (a box without a mesh answers None).

        Without it the box and the repeaters would pass for ordinary devices, with switches that
        block them. So the mesh read last stays for some polls, then only its nodes. At the setup
        the nodes kept from before the restart stand in; with none, the box is asked once more.
        """
        if self.data is None:
            if self._stored_nodes:
                nodes = (
                    MeshNode(**{**node, "macs": frozenset(node["macs"])})
                    for node in self._stored_nodes
                )
                return MeshTopology(nodes={node.uid: node for node in nodes})
            try:
                return self._read(self.client.get_mesh)
            except _FETCH_ERRORS:
                return None
        known = self.data.mesh
        if known is None:
            return None
        self._mesh_failures += 1
        if self._mesh_failures <= MESH_KEEP_POLLS:
            return known
        return MeshTopology(
            nodes={uid: replace(node, radios={}) for uid, node in known.nodes.items()}
        )

    def _fetch(
        self,
    ) -> tuple[
        list[Host],
        MeshTopology | None,
        tuple[dict, dict] | None,
        bool | None,
        list[VpnConnection] | None,
        list[dict[str, Any]] | None,
    ]:
        lean = self._lean
        self._gone, self._failures = None, 0
        hosts = self._read(self.client.get_hosts)
        try:
            mesh = self._read(self.client.get_mesh)
        except FritzAuthorizationError:
            raise
        except _FETCH_ERRORS as err:
            self._unavailable("Mesh topology", err)
            mesh = self._mesh_after_failure(err)
        else:
            self._mesh_failures = 0
        if self.can_write and self._polls % FILTER_PROFILE_REFRESH_POLLS == 0:
            try:
                self.filter_profiles = self._read(self.client.get_filter_profiles)
                self._seen_profiles.update(self.filter_profiles)
            except FritzAuthorizationError:
                raise
            except _FETCH_ERRORS as err:
                self._unavailable("Access profiles", err)
        internet = self._fetch_internet()
        guest = self._guest_polled = self._fetch_guest_wifi()
        if lean:
            # the VPN, the routes, the firmware, the DHCP range and the fixed addresses wait for the
            # poll that follows; it counts as the first, so everything that is due then is read
            vpn, routes = self.data.vpn if self.data else None, None
            self._lean = False
        else:
            vpn = self._fetch_vpn()
            routes = self._fetch_routes()
            self._fetch_firmware()
            self._fetch_dhcp_pool()
            self._fetch_upnp()
            self._fetch_uptime()
            self._fetch_wifi()
            self._fetch_port_rules()
            self._fetch_cpu_temperature()
            self._fetch_utilization()
            self._fetch_led()
            self._fetch_wps()
            self._fetch_button_lock()
            self._fetch_reservations([h for h in hosts if h.ip and not h.guest])
            self._polls += 1
        return hosts, mesh, internet, guest, vpn, routes

    async def _async_update_data(self) -> NetworkData:
        started = time.monotonic()
        self._polls_started += 1
        poll = self._polls_started
        routes_generation = self._routes_generation
        try:
            hosts, mesh, wan, guest, vpn, routes = await self.hass.async_add_executor_job(
                self._fetch
            )
        except (FritzAuthorizationError, FritzSecurityError) as err:
            self._register_failure()
            if login_refused_for_good(self.hass, self.config_entry.entry_id):
                raise ConfigEntryAuthFailed(str(err)) from err
            raise UpdateFailed(f"The FRITZ!Box refused the login: {err}") from err
        except _FETCH_ERRORS as err:
            self._register_failure()
            raise UpdateFailed(f"Error talking to the FRITZ!Box: {err}") from err

        self.last_fetch_seconds = round(time.monotonic() - started, 2)
        self.slowest_fetch_seconds = max(self.slowest_fetch_seconds, self.last_fetch_seconds)
        _LOGGER.debug("Poll took %.2f s for %d hosts", self.last_fetch_seconds, len(hosts))
        self._reset_failures()
        login_accepted(self.hass, self.config_entry.entry_id)
        self.last_success = dt_util.utcnow()
        if routes is not None and (self.data is None or routes is not self.data.routes):
            # a read of this poll (the other answers are the routes known): counted here, in the
            # event loop, where the changes from the panel are counted too
            if routes_generation == self._routes_generation:
                self._note_routes(routes)
        if routes_generation != self._routes_generation and self.data is not None:
            # routes were written while this poll ran: what it read may be older
            routes = self.data.routes
        self.last_success = dt_util.utcnow()
        hosts = [h for h in hosts if self._deleted_at.get(h.mac, float("-inf")) < started]
        self.all_hosts = {h.mac: h for h in hosts}
        self._hosts_poll = poll
        self._hosts_read = started
        if self.known_devices is not None:
            self.known_devices.async_baseline(self.all_hosts)
        selected = self._apply_filters(hosts, mesh)
        self._drop_listed_overrides(selected)
        self._fire_new_devices(selected)
        self._fire_roaming(selected, mesh)
        self._apply_overrides(selected)

        now = dt_util.utcnow()
        for host in selected.values():
            if host.active:
                self.last_active[host.mac] = now

        self._record_history(selected, mesh)
        self._record_vpn(vpn)
        self._remove_filtered_devices(selected)
        self._sync_names(selected)
        self._sync_box_version(mesh)
        await self._async_reconnect_after_update(mesh)
        await self._async_store_nodes(mesh)
        return NetworkData(
            hosts=selected,
            mesh=mesh,
            internet=self._update_internet(wan),
            guest_wifi=self._apply_guest_override(guest),
            wifi=self._apply_wifi_overrides(),
            port_rules=self._apply_port_overrides(),
            firmware=self._firmware,
            vpn=vpn,
            routes=routes,
            dhcp_pool=self._dhcp_pool,
        )

    def _unavailable(self, what: str, err: Exception) -> None:
        """Log a failed read and keep its kind: the message may name the box or a device."""
        _LOGGER.debug("%s unavailable: %s", what, err)
        code = re.search(r"errorCode: (\d+)", str(err))
        self.read_problems[what] = {
            "error": type(err).__name__.lstrip("_"),
            "code": code.group(1) if code else None,
            "status": getattr(getattr(err, "response", None), "status_code", None),
            "poll": self._polls,
        }

    def read_problem_report(self) -> dict[str, dict[str, Any]]:
        return {
            what: {k: v for k, v in note.items() if k != "poll"}
            | {"polls_ago": self._polls - note["poll"]}
            for what, note in dict(self.read_problems).items()
        }

    @property
    def installed_firmware(self) -> str | None:
        """The firmware the box runs now; the device description is read only at the connect."""
        if self.data and self.data.mesh and (version := self.data.mesh.master_version):
            return version
        return self.client.system_version

    def _sync_box_version(self, mesh: MeshTopology | None) -> None:
        """Keep the firmware version of the box device current after an update of the box."""
        version = (mesh.master_version if mesh else None) or None
        if not version:
            return
        devices = dr.async_get(self.hass)
        device = devices.async_get_device_by_identifier(
            (DOMAIN, self.serial), self.config_entry.entry_id
        )
        if device and device.sw_version != version:
            devices.async_update_device(device.id, sw_version=version)

    async def _async_reconnect_after_update(self, mesh: MeshTopology | None) -> None:
        """A new FRITZ!OS may offer other services than the description read at the connect."""
        now = mesh.master_version if mesh else None
        if not now or now == self._connected_version:
            return
        if self._connected_version is not None:
            try:
                await self.hass.async_add_executor_job(self.client.connect)
            except (*_FETCH_ERRORS, requests.RequestException) as err:
                _LOGGER.debug("Connecting again after the update to %s failed: %s", now, err)
                return
        self._connected_version = now

    def _record_history(self, selected: dict[str, Host], mesh: MeshTopology | None) -> None:
        """Note online, signal and rate of every device for the sparklines."""
        if self.history is None:
            return
        now = dt_util.utcnow().timestamp()
        for host in selected.values():
            link = mesh.links.get(host.mac) if mesh else None
            rate = link.rate_download if link and link.rate_download else host.speed
            self.history.record(
                now,
                host.mac,
                self.is_connected(host),
                link.signal_dbm if link else None,
                rate or None,
            )
        if mesh:
            day = dt_util.as_local(dt_util.utcnow()).date().isoformat()
            boot = self.box_boot.timestamp() if self.box_boot else None
            for mac in selected:
                if counted := mesh.traffic.get(mac):
                    self.history.record_traffic(day, mac, *counted, now, boot)
        self.history.prune(now)

    def _record_vpn(self, vpn: list[VpnConnection] | None) -> None:
        """Note which WireGuard tunnels stand, for the statistics of the VPN page."""
        if self.history is None or vpn is None:
            return
        now = dt_util.utcnow().timestamp()
        for connection in vpn:
            self.history.note_vpn(
                now, connection.key, connection.connected, connection.since, connection.active
            )

    def _apply_guest_override(self, polled: bool | None) -> bool | None:
        """Show a guest Wi-Fi switch just made until the box shows it too."""
        if self._guest_override is None:
            return polled
        value, deadline = self._guest_override
        if polled is None or polled == value or time.monotonic() > deadline:
            self._guest_override = None
            return polled
        return value

    def _update_internet(self, wan: tuple[dict, dict] | None) -> InternetInfo | None:
        """The internet connection, its throughput since the poll before and what changed."""
        previous = self.data.internet if self.data else None
        if wan is None:
            return previous
        fast, slow = wan
        if slow:
            self._internet_slow = slow
        info = parse_internet(fast, self._internet_slow)
        if info is None:
            return previous
        reconnected = bool(
            previous
            and previous.uptime is not None
            and info.uptime is not None
            and info.uptime < previous.uptime
        )
        self._note_internet_changes(previous, info, reconnected)
        self._note_addresses(info)
        self._track_line_margin(info)
        self._measure_throughput(info, reconnected)
        return info

    def _note_internet_changes(
        self, previous: InternetInfo | None, info: InternetInfo, reconnected: bool
    ) -> None:
        """Keep what happened to the connection for the panel and announce it."""
        if previous is None:
            return
        if previous.connected and info.connected is False:
            self._internet_event("disconnected", EVENT_INTERNET_DISCONNECTED)
        elif reconnected or (previous.connected is False and info.connected):
            self._internet_event("reconnected", EVENT_INTERNET_RECONNECTED)
        if (
            previous.external_ipv4
            and info.external_ipv4
            and previous.external_ipv4 != info.external_ipv4
        ):
            self._internet_event(
                "ip_changed",
                EVENT_INTERNET_IP_CHANGED,
                info.external_ipv4,
                {"old_ip": previous.external_ipv4, "new_ip": info.external_ipv4},
            )

    def _note_addresses(self, info: InternetInfo) -> None:
        """Keep which external addresses were in use and since when."""
        if self.history is None:
            return
        now = dt_util.utcnow().isoformat()
        self.history.note_address(now, "ipv4", info.external_ipv4)
        self.history.note_address(now, "ipv6", info.external_ipv6)
        self.history.note_address(now, "prefix", info.ipv6_prefix)

    def _track_line_margin(self, info: InternetInfo) -> None:
        margins = (
            [m for m in (info.dsl.noise_margin_down, info.dsl.noise_margin_up) if m is not None]
            if info.dsl
            else []
        )
        limit = self.config_entry.options.get(CONF_NOISE_WARN_DB, DEFAULT_NOISE_WARN_DB)
        if limit and margins and min(margins) < limit:
            self.internet_low_margin_since = self.internet_low_margin_since or dt_util.utcnow()
        else:
            self.internet_low_margin_since = None

    def _internet_event(
        self,
        kind: str,
        event_type: str,
        detail: str | None = None,
        data: dict[str, Any] | None = None,
    ) -> None:
        event = {"time": dt_util.utcnow().isoformat(), "kind": kind, "detail": detail}
        self.internet_events.appendleft(event)
        if self.history is not None:
            self.history.record_connection_event(event["time"], kind, detail)
        self.hass.bus.async_fire(event_type, data or {})

    def _measure_throughput(self, info: InternetInfo, reconnected: bool) -> None:
        """The rate between this and the last poll, from the byte counters of the box."""
        now = time.monotonic()
        previous, self._internet_counters = (
            self._internet_counters,
            (
                (now, info.bytes_sent, info.bytes_received)
                if info.bytes_sent is not None and info.bytes_received is not None
                else None
            ),
        )
        self.internet_rate = None
        if previous is None or self._internet_counters is None or reconnected:
            return
        seconds = now - previous[0]
        if seconds < 1:
            return
        rates = []
        for old, new in zip(previous[1:], self._internet_counters[1:], strict=True):
            delta = new - old
            if delta < 0 and old < _COUNTER_WRAP:
                delta += _COUNTER_WRAP
            rate = delta * 8 / 1000 / seconds
            if not 0 <= rate <= _MAX_RATE_KBIT:
                return
            rates.append(rate)
        # sent goes to the internet (upload), received comes from it (download)
        up, down = rates
        self.internet_rate = (down, up)
        self.internet_samples.append((dt_util.utcnow().timestamp(), down, up))

    def _apply_overrides(self, hosts: dict[str, Host]) -> None:
        """Show what was just asked for until the box shows it too."""
        now = time.monotonic()
        for (mac, attr), (value, deadline) in list(self._overrides.items()):
            host = hosts.get(mac)
            # a device the options hide is not among the devices shown: it keeps the value
            if host is None and mac in self.all_hosts and now <= deadline:
                continue
            if host is None or getattr(host, attr) == value or now > deadline:
                del self._overrides[(mac, attr)]
            else:
                hosts[mac] = replace(host, **{attr: value})

    def _drop_listed_overrides(self, shown: dict[str, Host]) -> None:
        """For the devices not shown: forget what was asked for once the box lists it."""
        for (mac, attr), (value, _) in list(self._overrides.items()):
            if mac not in shown and getattr(self.all_hosts.get(mac), attr, None) == value:
                del self._overrides[(mac, attr)]

    @property
    def failed_polls(self) -> int:
        """How many polls in a row failed."""
        return self._failures

    def _register_failure(self) -> None:
        self._failures += 1
        # the box may have restarted while it did not answer
        self._uptime_stale = True
        if self._failures >= BACKOFF_AFTER_FAILURES:
            factor = 2 ** (self._failures - BACKOFF_AFTER_FAILURES + 1)
            seconds = min(self._base_interval * factor, MAX_BACKOFF_SECONDS)
            self.update_interval = timedelta(seconds=seconds)

    def _reset_failures(self) -> None:
        if self._failures:
            self._failures = 0
            self.update_interval = timedelta(seconds=self._base_interval)

    def _apply_filters(self, hosts: list[Host], mesh: MeshTopology | None) -> dict[str, Host]:
        return select_hosts(hosts, mesh, self._options)

    def wants_wake_on_lan(self, host: Host) -> bool:
        """Whether the device gets the Wake on LAN controls.

        Not the ones known to sit on Wi-Fi, where a magic packet mostly does not arrive, unless the
        option says so. An offline device has no interface type and always gets them.
        """
        return host.interface_type != "802.11" or self._options.get(
            CONF_WAKE_ON_LAN_WIFI, DEFAULT_WAKE_ON_LAN_WIFI
        )

    def lost_repeaters(self) -> list[tuple[str, str]]:
        """The repeaters with a device here that the box does not list in its mesh now.

        (MAC, name) of each. Empty while there is no topology: then nothing is known.
        """
        mesh = self.data.mesh if self.data else None
        if mesh is None:
            return []
        lost = []
        for device in dr.async_entries_for_config_entry(
            dr.async_get(self.hass), self.config_entry.entry_id
        ):
            macs = {mac for domain, mac in device.identifiers if domain == DOMAIN}
            macs.discard(self.serial)
            macs.discard(vpn_identifier(self.serial))
            if not macs:
                continue
            mac = next(iter(macs))
            if mesh.node_by_mac(mac) is None:
                lost.append((mac, device.name_by_user or device.name or mac))
        return sorted(lost, key=lambda item: item[1].lower())

    def vendor(self, mac: str) -> str | None:
        """The vendor of a MAC address, if the option to show it is on."""
        if not self._options.get(CONF_SHOW_VENDOR, DEFAULT_SHOW_VENDOR):
            return None
        return vendor_of(mac)

    @staticmethod
    def panel_vendor(mac: str) -> str | None:
        """The vendor of a MAC address for the panel, which shows it whatever the option says."""
        return vendor_of(mac)

    def link_name(self, link: ClientLink) -> str | None:
        """The name of the box or repeater a link leads to, as the panel names it."""
        mesh = self.data.mesh if self.data else None
        node = mesh.nodes.get(link.ap_uid) if mesh else None
        return self.node_name(node) if node else link.ap_name or link.ap_mac

    def host_link_of(self, node: MeshNode) -> str | None:
        """How the host list names the link of a repeater, "lan" or "wlan"; for where the
        mesh names none."""
        return next(
            (
                HOST_LINKS[host.interface_type]
                for host in self.all_hosts.values()
                if {host.mac, *host.mac_list} & node.macs and host.interface_type in HOST_LINKS
            ),
            None,
        )

    def node_name(self, node: MeshNode) -> str:
        """The name of a mesh node: the one its host entry has, else the mesh name."""
        for host in self.all_hosts.values():
            if {host.mac, *host.mac_list} & node.macs:
                return host.name
        return node.name

    def wants_device(self, host: Host) -> bool:
        """Whether a device should be created for this host now.

        With "skip offline" a host that is offline and has no device yet waits
        until it comes online; existing devices are never touched.
        """
        if host.active or not self._options.get(CONF_SKIP_OFFLINE, DEFAULT_SKIP_OFFLINE):
            return True
        registry = dr.async_get(self.hass)
        return (
            registry.async_get_device_by_connection(
                (CONNECTION_NETWORK_MAC, host.mac), self.config_entry.entry_id
            )
            is not None
        )

    def _remove_filtered_devices(self, selected: dict[str, Host]) -> None:
        """Drop the devices of hosts a filter now excludes.

        Only hosts the box still lists count: a host that is merely gone from the
        list is not touched here.
        """
        registry = dr.async_get(self.hass)
        for device in dr.async_entries_for_config_entry(registry, self.config_entry.entry_id):
            # a repeater is part of the network whatever the filters say, also while the box does
            # not list it: its mesh entities tell that it is gone
            if any(domain == DOMAIN for domain, _ in device.identifiers):
                continue
            mac = next(
                (m for kind, m in device.connections if kind == CONNECTION_NETWORK_MAC), None
            )
            if mac in self.all_hosts and mac not in selected:
                # a device of another integration with the same MAC stays
                registry.async_update_device(
                    device.id, remove_config_entry_id=self.config_entry.entry_id
                )

    def _fire_new_devices(self, selected: dict[str, Host]) -> None:
        """Announce hosts the box lists for the first time since the integration runs.

        Hosts a filter excludes are not announced, and not again if they get
        selected later; devices that joined while Home Assistant was down are not
        announced either.
        """
        known, self._known_macs = self._known_macs, set(self.all_hosts)
        if known is None:
            return
        for mac in self._known_macs - known:
            if (host := selected.get(mac)) is not None:
                self.hass.bus.async_fire(
                    EVENT_NEW_DEVICE,
                    {"mac": mac, "name": host.name, "ip": host.ip, "vendor": self.vendor(mac)},
                )

    def _fire_roaming(self, selected: dict[str, Host], mesh: MeshTopology | None) -> None:
        """Announce a device that moved to another access point.

        The new access point has to show in several polls in a row, so a device
        that flaps between two does not fire on every poll. Seeing a device for the
        first time sets its access point and fires nothing.
        """
        if mesh is None:
            return
        names = {n.mac: self.node_name(n) for n in mesh.nodes.values()}
        for mac, host in selected.items():
            link = mesh.links.get(mac)
            if link is None or link.ap_mac is None:
                continue
            confirmed = self._access_points.get(mac)
            if confirmed is None or link.ap_mac == confirmed:
                self._access_points[mac] = link.ap_mac
                self._pending_roam.pop(mac, None)
                continue
            seen_at, count = self._pending_roam.get(mac, (None, 0))
            count = count + 1 if seen_at == link.ap_mac else 1
            if count < ROAM_CONFIRM_POLLS:
                self._pending_roam[mac] = (link.ap_mac, count)
                continue
            self._access_points[mac] = link.ap_mac
            self._pending_roam.pop(mac, None)
            self.hass.bus.async_fire(
                EVENT_DEVICE_ROAMED,
                {
                    "mac": mac,
                    "name": host.name,
                    "old_ap_mac": confirmed,
                    "old_ap": names.get(confirmed, confirmed),
                    "new_ap_mac": link.ap_mac,
                    "new_ap": names.get(link.ap_mac, link.ap_name or link.ap_mac),
                    "link_type": link.link_type.lower(),
                    "band": link.band,
                    "signal_dbm": link.signal_dbm,
                },
            )

    def _sync_names(self, hosts: dict[str, Host]) -> None:
        """Carry names changed in the box over to the device registry.

        Only `name` is written: a name set by the user (`name_by_user`) keeps
        winning in the UI.
        """
        if not self._options.get(CONF_ADOPT_NAMES, DEFAULT_ADOPT_NAMES):
            return
        registry = dr.async_get(self.hass)
        for host in hosts.values():
            device = registry.async_get_device_by_connection(
                (CONNECTION_NETWORK_MAC, host.mac), self.config_entry.entry_id
            )
            if device is None or device.name == host.name:
                continue
            old_name = device.name
            registry.async_update_device(device.id, name=host.name)
            self.hass.bus.async_fire(
                EVENT_DEVICE_RENAMED,
                {"mac": host.mac, "old_name": old_name, "new_name": host.name},
            )

    def is_connected(self, host: Host) -> bool:
        """Presence including the consider-home grace period."""
        if host.active:
            return True
        last = self.last_active.get(host.mac)
        if last is None:
            return False
        grace = self._options.get(CONF_CONSIDER_HOME, DEFAULT_CONSIDER_HOME)
        return (dt_util.utcnow() - last).total_seconds() < grace

    async def _async_set_by_ip(
        self, host: Host, attr: str, value: Any, action: Any, *, refresh: bool = True
    ) -> None:
        """Run an action the box takes by IPv4 address and show its result at once."""
        await self._async_call_by_ip(host, value, action)
        await self._async_show_now(host.mac, attr, value, refresh=refresh)

    async def _async_call_by_ip(self, host: Host, value: Any, action: Any) -> None:
        """Run an action the box takes by IPv4 address.

        If DHCP gave the address to another device since the last poll, the action
        would hit the wrong one. A small window between this check and the action
        remains.
        """
        if await self.hass.async_add_executor_job(self.client.get_host_ip, host.mac) != host.ip:
            raise HomeAssistantError(translation_domain=DOMAIN, translation_key="ip_changed")
        await self.hass.async_add_executor_job(action, host.ip, value)

    async def _async_show_now(
        self, mac: str, attr: str, value: Any, *, refresh: bool = True
    ) -> None:
        """Show a value just set until the box lists it too, and poll again."""
        self._overrides[(mac, attr)] = (value, time.monotonic() + WAN_OVERRIDE_SECONDS)
        hosts = dict(self.data.hosts)
        self._apply_overrides(hosts)
        self.async_set_updated_data(replace(self.data, hosts=hosts))
        if refresh:
            await self.async_request_refresh()

    async def async_set_name(self, host: Host, name: str) -> None:
        """Rename a device in the box; the device in Home Assistant follows."""
        if host.name_writeable is False:
            raise HomeAssistantError(
                translation_domain=DOMAIN,
                translation_key="name_not_writeable",
                translation_placeholders={"name": host.name},
            )
        await self.hass.async_add_executor_job(self.client.set_friendly_name, host.mac, name)
        await self._async_show_now(host.mac, "name", name)

    async def async_delete_from_box(self, host: Host) -> str:
        """Delete a device in the box and, only if that worked, in Home Assistant.

        The device is not put on the hidden list: if it connects again, it is a new one.
        Returns what ``delete_box_device`` says, "failed" when the box could not be asked.
        """
        try:
            result = await self.hass.async_add_executor_job(self.client.delete_box_device, host.mac)
        except (*_FETCH_ERRORS, requests.RequestException, TypeError) as err:
            _LOGGER.warning("Deleting %s in the box failed: %s", host.mac, err)
            return "failed"
        if result == "deleted":
            self._forget_host(host.mac)
            await self.async_request_refresh()
        return result

    async def async_set_reservation(self, mac: str, expected_ip: str, ip: str, fixed: bool) -> str:
        """Set or lift the fixed IPv4 address of a device in the box.

        Returns what ``set_box_reservation`` says, "failed" when the box could not be asked.
        """
        try:
            result = await self.hass.async_add_executor_job(
                self.client.set_box_reservation, mac, expected_ip, ip, fixed
            )
        except (*_FETCH_ERRORS, requests.RequestException, TypeError) as err:
            _LOGGER.warning("Setting the fixed IP of %s failed: %s", mac, err)
            return "failed"
        if result == "saved":
            self.ip_reservations[mac] = (time.monotonic(), fixed)
        elif result in ("failed", "refused", "unverified"):
            # the box may have taken some of it: forget what was read, the next poll asks first
            self.ip_reservations.pop(mac, None)
        else:
            return result
        await self.async_request_refresh()
        return result

    def _forget_host(self, mac: str) -> None:
        """Take a device the box no longer lists out of Home Assistant."""
        self._deleted_at[mac] = time.monotonic()
        self.all_hosts.pop(mac, None)
        self.last_active.pop(mac, None)
        if self._known_macs is not None:
            self._known_macs.discard(mac)
        if self.known_devices is not None:
            self.known_devices.async_set([mac], False)
        registry = dr.async_get(self.hass)
        device = registry.async_get_device_by_connection(
            (CONNECTION_NETWORK_MAC, mac), self.config_entry.entry_id
        )
        if device is not None:
            registry.async_update_device(
                device.id, remove_config_entry_id=self.config_entry.entry_id
            )
        hosts = {m: h for m, h in self.data.hosts.items() if m != mac}
        self.deleted_macs.add(mac)
        try:
            self.async_set_updated_data(replace(self.data, hosts=hosts))
        finally:
            self.deleted_macs.discard(mac)

    async def _async_shielded[T](self, coro: Coroutine[Any, Any, T], name: str) -> T:
        """Run what switches the internet access to its end, also if the caller gives up.

        A cancelled caller would free the lock while its box call is still under way, which could
        then arrive after the next one: the last request must win.
        """
        return await asyncio.shield(
            self.config_entry.async_create_task(self.hass, coro, f"{DOMAIN}_{name}")
        )

    async def async_set_internet_access(self, host: Host, allowed: bool) -> None:
        """Switch the internet access for good: a timed block of the device is over."""

        async def _switch() -> None:
            async with self._access_lock:
                await self._async_call_by_ip(host, allowed, self.client.set_internet_access)
                await self.blocks.async_drop(host.mac)
                async_delete_device_issues(self.hass, self.config_entry.entry_id, host.mac)
                self._async_update_blocks_issue()
                await self._async_show_now(host.mac, "wan_access", allowed, refresh=False)

        await self._async_shielded(_switch(), "internet_access")
        await self.async_request_refresh()

    async def async_load_blocks(self) -> None:
        """Read the timed blocks and wait for their ends."""
        self.blocks = await TimedBlocks.async_load(self.hass, self.config_entry.entry_id)
        self.blocks.async_watch(self.hass, self._async_end_block, self._async_update_blocks_issue)
        # a reload may come right after blocking: the box gets the same time to list it
        for block in self.blocks.all():
            self._note_block_sent(block.mac)
        # also those overdue already: no timer comes for them, and maybe no poll either
        self._async_update_blocks_issue()

    async def async_load_timed_guest(self) -> None:
        """Read the end of a guest access that was switched on for a while and wait for it."""
        self.timed_guest = await TimedGuest.async_load(self.hass, self.config_entry.entry_id)
        self.timed_guest.async_watch(self._async_end_guest, self._async_update_guest_issue)
        # a reload may come right after switching: the box gets the same time to show it
        self._note_guest_sent()
        self._async_update_guest_issue()
        for key in (ISSUE_GUEST_UNCONNECTED, ISSUE_GUEST_STUCK):
            async_set_guest_issue(self.hass, self.config_entry.entry_id, key, False)

    @property
    def guest_until(self) -> datetime | None:
        """Until when the guest Wi-Fi was switched on; kept until it is off again."""
        return self.timed_guest.until if self.timed_guest else None

    @callback
    def _async_update_guest_issue(self) -> None:
        until = self.guest_until
        overdue = until is not None and until + OVERDUE_AFTER <= dt_util.utcnow()
        async_set_guest_issue(self.hass, self.config_entry.entry_id, ISSUE_GUEST_OVERDUE, overdue)

    def _note_guest_sent(self) -> None:
        self._guest_sent = (self._polls_started, time.monotonic() + WAN_OVERRIDE_SECONDS)

    def _guest_confirmed_off(self) -> bool:
        """Whether a poll since the last switching on, with time for the box, read it off."""
        poll, deadline = self._guest_sent
        return (
            self._guest_polled is False and self._hosts_poll > poll and time.monotonic() >= deadline
        )

    async def async_guest_wifi_until(self, until: datetime) -> bool:
        """Switch the guest Wi-Fi on until a time.

        False, with nothing done, where it is on without an end: that must not be switched off.
        """
        switched = await self._async_shielded(self._async_guest_until(until), "guest_until")
        if switched:
            await self.async_request_refresh()
        return switched

    async def _async_guest_until(self, until: datetime) -> bool:
        async with self._guest_lock:
            if self.data.guest_wifi is None:
                raise ServiceValidationError(
                    translation_domain=DOMAIN, translation_key="no_guest_wifi"
                )
            previous = self.guest_until
            if previous is None:
                # read now: it may have been switched on in the box since the last poll
                on = self.data.guest_wifi
                if self._guest_override is None:
                    on = await self.hass.async_add_executor_job(self.client.get_guest_wifi)
                if on:
                    return False
            # stored first: an open guest network nobody remembers would never be closed
            await self.timed_guest.async_set(until)
            self._note_guest_sent()
            try:
                await self._async_switch_guest_wifi(True)
            except Exception as err:
                if previous is not None:
                    await self.timed_guest.async_set(previous)
                elif isinstance(err, FritzConnectionException):
                    # the box said no
                    await self.timed_guest.async_set(None)
                # else the answer may just be lost: the end stays, a poll forgets it if need be
                raise
            finally:
                # the time for the box counts from when the call is over
                self._note_guest_sent()
        self.async_update_listeners()
        return True

    async def _async_end_guest(self) -> None:
        """Switch the guest Wi-Fi off if its time is over; called by the timer and after polls."""
        if await self._async_shielded(self._async_guest_ended(), "end_guest"):
            await self.async_request_refresh()

    async def _async_guest_ended(self) -> bool:
        async with self._guest_lock:
            # replaced or gone while this waited
            if not self.timed_guest.over:
                return False
            try:
                await self._async_switch_guest_wifi(False)
            except (HomeAssistantError, *ACTION_ERRORS) as err:
                _LOGGER.warning(
                    "The guest Wi-Fi could not be switched off at the end of its time: %s", err
                )
                return False
            await self.timed_guest.async_set(None)
        self._async_update_guest_issue()
        self.async_update_listeners()
        return True

    async def _async_forget_guest(self) -> None:
        async with self._guest_lock:
            # switched on again while this waited
            if not self._guest_confirmed_off():
                return
            await self.timed_guest.async_set(None)
        self._async_update_guest_issue()
        self.async_update_listeners()

    async def async_close_guest(self) -> None:
        """Before the integration stops for longer: nothing would switch it off then."""
        await self._async_shielded(self._async_close_guest(), "close_guest")

    async def _async_close_guest(self) -> None:
        async with self._guest_lock:
            if self.timed_guest is None or self.timed_guest.until is None:
                return
            try:
                await self._async_switch_guest_wifi(False)
            except (HomeAssistantError, *ACTION_ERRORS) as err:
                _LOGGER.warning("The guest Wi-Fi could not be switched off: %s", err)
                async_set_guest_issue(
                    self.hass, self.config_entry.entry_id, ISSUE_GUEST_STUCK, True
                )
                return
            await self.timed_guest.async_set(None)
        self._async_update_guest_issue()

    @callback
    def _async_look_after_guest(self) -> None:
        """After each poll: switch off what is due, forget an end the box no longer needs."""
        if self.timed_guest is None or self.guest_until is None:
            return
        self._async_update_guest_issue()
        if not self.last_update_success or self._guest_lock.locked():
            return
        if self._guest_confirmed_off():
            # switched off in the box
            self.config_entry.async_create_task(
                self.hass, self._async_forget_guest(), f"{DOMAIN}_forget_guest"
            )
        elif self.timed_guest.over:
            self.config_entry.async_create_task(
                self.hass, self._async_end_guest(), f"{DOMAIN}_end_guest"
            )

    def _note_block_sent(self, mac: str) -> None:
        self._block_sent[mac] = (self._polls_started, time.monotonic() + WAN_OVERRIDE_SECONDS)

    def blocked_until(self, mac: str) -> datetime | None:
        """The end of the timed block of a device; kept until it is lifted."""
        block = self.blocks.get(mac)
        return block.until if block else None

    def release_pending(self, mac: str) -> bool:
        """Whether the block of a device has ended but could not be lifted yet."""
        block = self.blocks.get(mac)
        return block is not None and block.until <= dt_util.utcnow()

    async def async_block_until(self, host: Host, until: datetime) -> bool:
        """Block the internet access of a device until a time.

        False, with nothing done, for a device that is blocked for good.
        """
        blocked = await self._async_shielded(self._async_block_until(host, until), "block_until")
        if blocked:
            # outside the lock: the poll must not hold up the releases that are due
            await self.async_request_refresh()
        return blocked

    async def _async_block_until(self, host: Host, until: datetime) -> bool:
        async with self._access_lock:
            # what it is now: the caller may have waited for another request
            host = self.data.hosts.get(host.mac, host)
            if not host.ip:
                raise HomeAssistantError(
                    translation_domain=DOMAIN, translation_key="no_ipv4_address"
                )
            previous = self.blocks.get(host.mac)
            if previous is None and host.wan_access is False:
                return False
            # stored first: a block the box has but nobody remembers would never end
            await self.blocks.async_put(TimedBlock(host.mac, host.ip, until))
            sent = False

            def _block(ip: str, allowed: bool) -> None:
                nonlocal sent
                sent = True
                self.client.set_internet_access(ip, allowed)

            try:
                await self._async_call_by_ip(host, False, _block)
            except Exception as err:
                if previous is not None:
                    await self.blocks.async_put(previous)
                elif not sent or isinstance(err, (FritzConnectionException, HomeAssistantError)):
                    # never sent, or the box said no
                    await self.blocks.async_drop(host.mac)
                else:
                    # no answer (a timeout, say): the box may have the block. Kept, it is lifted
                    # at its end, or forgotten once the box lists the device as free
                    self._note_block_sent(host.mac)
                    self._async_update_blocks_issue()
                raise
            # the box has the block now: what fails from here on must not forget it
            self._note_block_sent(host.mac)
            async_delete_device_issues(self.hass, self.config_entry.entry_id, host.mac)
            self._async_update_blocks_issue()
            await self._async_show_now(host.mac, "wan_access", False, refresh=False)
            return True

    async def async_release(self, mac: str) -> bool:
        """End the timed block of a device now.

        False if there is none or the box could not be told; then it is tried after every poll.
        """
        released = await self._async_shielded(self._async_release(mac), "release")
        if released:
            await self.async_request_refresh()
        return released

    async def _async_release(self, mac: str) -> bool:
        async with self._access_lock:
            if (block := self.blocks.get(mac)) is None:
                return False
            now = dt_util.utcnow()
            if block.until > now:
                block = replace(block, until=now)
                await self.blocks.async_put(block)
            return await self._async_send_release(block)

    async def _async_end_block(self, mac: str) -> None:
        """The timer of a block ran out."""
        if await self._async_shielded(self._async_ended(mac), "end_block"):
            await self.async_request_refresh()

    async def _async_ended(self, mac: str) -> bool:
        """Whether the block was lifted."""
        async with self._access_lock:
            block = self.blocks.get(mac)
            # replaced or gone while this waited
            if block is None or block.until > dt_util.utcnow():
                return False
            released = await self._async_send_release(block)
            if not released and self.blocks.get(mac):
                _LOGGER.warning(
                    "The timed internet block of %s could not be lifted yet; trying again", mac
                )
            return released

    async def async_reconcile_blocks(self) -> None:
        """After a poll: lift the blocks that are due, forget those released in the box."""
        await self._async_shielded(self._async_reconcile(), "reconcile")

    async def _async_reconcile(self) -> None:
        async with self._access_lock:
            # an empty list says nothing about any device
            if self.all_hosts:
                now = dt_util.utcnow()
                for block in self.blocks.all():
                    try:
                        await self._async_reconcile_block(block, now)
                    except Exception:
                        _LOGGER.exception("Checking the internet block of %s failed", block.mac)
            self._async_update_blocks_issue()

    async def _async_reconcile_block(self, block: TimedBlock, now: datetime) -> None:
        # the list as polled, without what is only shown until the box lists it
        host = self.all_hosts.get(block.mac)
        if host is None or block.until <= now:
            # no extra poll: a box that does not answer would be asked without a pause
            await self._async_send_release(block)
        elif host.wan_access is True:
            # released in the box, unless the block is just not listed yet
            poll, deadline = self._block_sent.get(block.mac, (0, 0.0))
            if self._hosts_poll > poll and time.monotonic() >= deadline:
                await self.blocks.async_drop(block.mac)

    async def _async_send_release(self, block: TimedBlock) -> bool:
        """Lift a block and drop it; False if that has to be tried again or cannot be done."""
        if not self.all_hosts:
            return False
        host = self.all_hosts.get(block.mac)
        ip, foreign = release_target(block, self.all_hosts)
        if foreign:
            async_create_foreign_issue(self.hass, self.config_entry.entry_id, block)
            await self.blocks.async_drop(block.mac)
            self._async_update_blocks_issue()
            return False
        if ip is None:
            return False
        try:
            if host is None:
                await self.hass.async_add_executor_job(self.client.set_internet_access, ip, True)
            else:
                await self._async_call_by_ip(host, True, self.client.set_internet_access)
        except (HomeAssistantError, *ACTION_ERRORS) as err:
            _LOGGER.debug("Lifting the internet block of %s failed: %s", block.mac, err)
            return False
        # done once the box took it: a device an access profile blocks stays listed as blocked
        await self.blocks.async_drop(block.mac)
        async_delete_device_issues(self.hass, self.config_entry.entry_id, block.mac)
        self._async_update_blocks_issue()
        if host is not None:
            await self._async_show_now(block.mac, "wan_access", True, refresh=False)
        return True

    async def async_lift_blocks(self) -> None:
        """Lift all timed blocks: the integration is being disabled."""

        async def _lift() -> None:
            async with self._access_lock:
                for block in await async_lift_all(self.hass, self.client, self.blocks):
                    async_create_foreign_issue(self.hass, self.config_entry.entry_id, block)
                for block in self.blocks.all():
                    async_create_stuck_issue(self.hass, self.config_entry.entry_id, block)

        await self._async_shielded(_lift(), "lift_blocks")

    @callback
    def _async_update_blocks_issue(self) -> None:
        now = dt_util.utcnow()
        overdue = [
            host.name if (host := self.all_hosts.get(block.mac)) else block.mac
            for block in self.blocks.all()
            if now - block.until >= OVERDUE_AFTER
        ]
        async_update_overdue_issue(self.hass, self.config_entry.entry_id, overdue)

    @callback
    def _async_refresh_finished(self) -> None:
        """Look after the timed blocks and access profiles after each poll."""
        self._async_look_after_blocks()
        self._async_look_after_guest()
        self._async_look_after_profiles()
        self._async_look_after_gone_issues()

    @callback
    def _async_look_after_blocks(self) -> None:
        if self.blocks is None:
            return
        if self.last_update_success:
            async_delete_settled_issues(
                self.hass, self.config_entry.entry_id, self.all_hosts, self.blocks
            )
        if not self.blocks.all():
            return
        # also after a poll that failed: a box that does not answer is a reason a block is overdue
        self._async_update_blocks_issue()
        if self.last_update_success:
            self.config_entry.async_create_task(
                self.hass, self.async_reconcile_blocks(), f"{DOMAIN}_reconcile_blocks"
            )

    @callback
    def _async_look_after_profiles(self) -> None:
        if self.profile_times is None or not self.profile_times.all():
            return
        # also after a poll that failed, as for the blocks
        self._async_update_profiles_issue()
        if self.last_update_success:
            self.config_entry.async_create_task(
                self.hass, self.async_reconcile_profiles(), f"{DOMAIN}_reconcile_profiles"
            )

    @callback
    def _async_look_after_gone_issues(self) -> None:
        if self.profile_times is None or not self.last_update_success:
            return

        def _settled(mac: str) -> bool:
            # a running time changes the profile itself
            return self.profile_times.get(mac) is None and self._profile_list_current(mac)

        entry_id = self.config_entry.entry_id
        if chosen := chosen_gone_issues(self.hass, entry_id, self.all_hosts, _settled):
            self.config_entry.async_create_task(
                self.hass,
                self._async_delete_gone_issues(chosen),
                f"{DOMAIN}_chosen_gone_issues",
            )

    async def _async_delete_gone_issues(self, chosen: list[tuple[str, str]]) -> None:
        # a box that deleted the temporary profile moved the device itself: nobody chose
        if (found := await self._async_read_profiles()) is None:
            return
        for issue_id, temporary in chosen:
            if temporary in found:
                ir.async_delete_issue(self.hass, DOMAIN, issue_id)

    async def async_set_priority(self, host: Host, enabled: bool) -> None:
        await self._async_set_by_ip(host, "priority", enabled, self.client.set_priority)

    async def async_set_filter_profile(self, host: Host, profile_id: str) -> None:
        """Choose the access profile for good: a timed one of the device is over."""

        async def _switch() -> None:
            async with self._access_lock:
                self._check_in_use()
                self._check_address_is_own(host)
                await self._async_call_by_ip(host, profile_id, self.client.set_filter_profile)
                await self._async_forget_time(host.mac)
                async_delete_gone_issue(self.hass, self.config_entry.entry_id, host.mac)
                self._async_update_profiles_issue()
                await self._async_show_now(host.mac, "filter_profile", profile_id, refresh=False)

        await self._async_shielded(_switch(), "filter_profile")
        await self.async_request_refresh()

    def _check_address_is_own(self, host: Host, hosts: dict[str, Host] | None = None) -> None:
        """Refuse an address another device carries: its profile would be changed instead."""
        if listed_address(host.mac, self.all_hosts if hosts is None else hosts) != host.ip:
            raise HomeAssistantError(translation_domain=DOMAIN, translation_key="ip_changed")

    async def async_load_profile_times(self) -> None:
        """Read the timed access profiles."""
        self.profile_times = await ProfileTimes.async_load(self.hass, self.config_entry.entry_id)
        self.profile_times.async_watch(self._async_end_profile, self._async_update_profiles_issue)
        # a reload may come right after a start: the box gets the same time to list it
        for item in self.profile_times.all():
            self._note_profile_sent(item.mac)
            # the box may not have it any more
            if item.previous_name:
                self._seen_profiles.setdefault(item.previous, item.previous_name)
            # looked after again, after the integration was disabled
            async_delete_stuck_profile_issue(self.hass, self.config_entry.entry_id, item.mac)
        # also those overdue already: no timer comes for them, and maybe no poll either
        self._async_update_profiles_issue()

    def _note_profile_sent(self, mac: str) -> None:
        self._profile_sent[mac] = (self._polls_started, time.monotonic() + WAN_OVERRIDE_SECONDS)

    def profile_time(self, mac: str) -> TimedProfile | None:
        """The running or pending timed access profile of a device."""
        return self.profile_times.get(mac)

    def profile_label(self, profile_id: str) -> str:
        """The name of a profile as the entity and the actions show it, also of a deleted one."""
        return profile_names(self.filter_profiles).get(profile_id) or profile_names(
            self._seen_profiles
        ).get(profile_id, profile_id)

    def profile_time_allowed(self, host: Host) -> bool:
        """Whether a device can be given an access profile until a time.

        Not guests, and not the box and the repeaters, which are no clients.
        """
        mesh = self.data.mesh
        return (
            self.can_write
            and bool(self.filter_profiles)
            and not host.guest
            and not (mesh and mesh.node_of(host) is not None)
        )

    async def async_set_profile_until(self, host: Host, profile_id: str, until: datetime) -> None:
        """Give a device an access profile until a time; the previous one comes back after it.

        While a time runs, the profile remembered stays the original one; choosing that one ends
        the time at once.
        """
        await self._async_shielded(
            self._async_set_profile_until(host, profile_id, until), "set_profile_until"
        )
        # outside the lock: the poll must not hold up what is due
        await self.async_request_refresh()

    def _check_in_use(self) -> None:
        """Refuse a change of a profile by a box that unloads or has been reloaded.

        A start would never be ended, and whatever it stores would overwrite what the reloaded
        integration keeps. Under the lock: the entry may have gone while the caller waited.
        """
        entry = self.config_entry
        if (
            entry.state is not ConfigEntryState.LOADED
            or getattr(entry, "runtime_data", None) is not self
        ):
            raise HomeAssistantError(translation_domain=DOMAIN, translation_key="not_loaded")

    async def _async_set_profile_until(self, host: Host, profile_id: str, until: datetime) -> None:
        async with self._access_lock:
            self._check_in_use()
            # what it is now: the caller may have waited for another request, and the profile
            # may have been changed in the box since the last poll
            try:
                hosts, read = await self._async_read_hosts()
            except _FETCH_ERRORS as err:
                running = self.profile_times.get(host.mac)
                if running is not None and profile_id == running.previous:
                    # going back is no error: it becomes due and is tried after the polls
                    await self._async_end_profile_now(running)
                    return
                if isinstance(err, ACTION_ERRORS):
                    raise
                raise HomeAssistantError(
                    translation_domain=DOMAIN,
                    translation_key="action_failed",
                    translation_placeholders={"error": str(err)},
                ) from err
            shown = dict(hosts)
            self._apply_overrides(shown)
            host = shown.get(host.mac) or self.data.hosts.get(host.mac, host)
            if not self.profile_time_allowed(host):
                raise ServiceValidationError(
                    translation_domain=DOMAIN, translation_key="profile_time_not_possible"
                )
            if profile_id not in self.filter_profiles:
                raise ServiceValidationError(
                    translation_domain=DOMAIN, translation_key="unknown_profile"
                )
            running = self.profile_times.get(host.mac)
            # changed in the box meanwhile: that time is over, this is a new one
            if running is not None:
                await self._async_drop_if_over(running, hosts, read)
                running = self.profile_times.get(host.mac)
            if running is not None and profile_id == running.previous:
                await self._async_end_profile_now(running)
                return
            if not host.ip:
                raise HomeAssistantError(
                    translation_domain=DOMAIN, translation_key="no_ipv4_address"
                )
            self._check_address_is_own(host, hosts)
            if running is not None:
                item = replace(
                    running,
                    temporary=profile_id,
                    until=until,
                    replaced=_unconfirmed_profiles(running, profile_id),
                )
            elif not host.filter_profile:
                raise ServiceValidationError(
                    translation_domain=DOMAIN, translation_key="profile_time_not_possible"
                )
            elif host.filter_profile == profile_id:
                raise ServiceValidationError(
                    translation_domain=DOMAIN, translation_key="profile_already_set"
                )
            else:
                item = TimedProfile(
                    host.mac,
                    profile_id,
                    host.filter_profile,
                    until,
                    previous_name=self.filter_profiles.get(host.filter_profile, ""),
                )
            # only the end is new; not after an unanswered change away from a listed profile,
            # which may still arrive
            listed = host.filter_profile == profile_id and (
                running is None or not running.replaced or running.temporary == profile_id
            )
            if listed:
                # host shows what was just asked for too: only the box list confirms it
                raw = hosts.get(host.mac)
                confirmed = raw is not None and raw.filter_profile == profile_id
                if confirmed and self._profile_list_current(host.mac, read):
                    item = replace(item, replaced=())
            # stored first: a profile the box has but nobody remembers would never go back
            await self.profile_times.async_put(item)
            self._async_update_profiles_issue()
            if listed:
                self.async_update_listeners()
                return
            sent = False

            def _set(ip: str, profile: str) -> None:
                nonlocal sent
                sent = True
                self.client.set_filter_profile(ip, profile)

            try:
                await self._async_call_by_ip(host, profile_id, _set)
            except Exception as err:
                refused = isinstance(err, (FritzConnectionException, HomeAssistantError))
                if not sent or refused:
                    # never sent, or the box said no
                    if running is not None:
                        await self.profile_times.async_put(running)
                    else:
                        await self.profile_times.async_drop(host.mac)
                else:
                    # no answer (a timeout, say): the box may have the profile
                    self._note_profile_sent(host.mac)
                raise
            # what was replaced is forgotten once the list shows the new one
            self._note_profile_sent(host.mac)
            await self._async_show_now(host.mac, "filter_profile", profile_id, refresh=False)

    def profile_time_pending(self, mac: str) -> bool:
        """Whether the time of a device has ended but the previous profile is not set yet."""
        item = self.profile_times.get(mac)
        return item is not None and item.until <= dt_util.utcnow()

    async def async_end_profile_time(self, mac: str) -> EndResult:
        """Go back to the previous access profile now.

        "set": the device has the previous profile. "pending": the box could not be told yet; the
        entry stays, as due. "dropped": there is nothing to go back from: no time runs, or the
        profile was changed or the previous one deleted in the box.
        """
        result = await self._async_shielded(self._async_end_profile_time(mac), "end_profile_time")
        if result != "pending":
            await self.async_request_refresh()
        return result

    async def _async_end_profile_time(self, mac: str) -> EndResult:
        async with self._access_lock:
            self._check_in_use()
            if (item := self.profile_times.get(mac)) is None:
                return "dropped"
            return await self._async_end_profile_now(item)

    async def _async_end_profile(self, mac: str) -> None:
        """The timer of a timed access profile ran out."""
        try:
            result = await self._async_shielded(self._async_profile_ended(mac), "end_profile")
        except Exception:
            _LOGGER.exception("Setting the previous access profile of %s failed", mac)
            return
        if result not in (None, "pending"):
            await self.async_request_refresh()

    async def _async_profile_ended(self, mac: str) -> EndResult | None:
        """What became of the time that ran out; None if it was not due any more."""
        async with self._access_lock:
            item = self.profile_times.get(mac)
            # replaced or gone while this waited
            if item is None or item.until > dt_util.utcnow():
                return None
            result = await self._async_end_profile_now(item)
            if result == "pending":
                _LOGGER.warning(
                    "The previous access profile of %s could not be set yet; trying again", mac
                )
            return result

    async def async_reconcile_profiles(self) -> None:
        """After a poll: set the previous profiles that are due, forget the times that are over."""
        await self._async_shielded(self._async_reconcile_times(), "reconcile_profiles")

    async def _async_reconcile_times(self) -> None:
        async with self._access_lock:
            # an empty list says nothing about any device
            if self.all_hosts:
                now = dt_util.utcnow()
                for item in self.profile_times.all():
                    try:
                        if item.until <= now:
                            # no extra poll, as for the blocks
                            await self._async_end_profile_now(item)
                        else:
                            await self._async_drop_if_over(item)
                    except Exception:
                        _LOGGER.exception("Checking the access profile of %s failed", item.mac)
            self._async_update_profiles_issue()

    async def _async_read_hosts(self) -> tuple[dict[str, Host], float]:
        """The host list as the box has it now, and when the read began."""
        started = time.monotonic()
        hosts = await self.hass.async_add_executor_job(self.client.get_hosts)
        return {h.mac: h for h in hosts}, started

    def _profile_list_current(self, mac: str, read: float | None = None) -> bool:
        """Whether the list was read late enough to show what was last sent to the box.

        ``read`` is when a list read just now began; without it the list of the last poll is meant.
        Not the age of the check but of the read counts: a timer may come long after the last poll.
        """
        poll, deadline = self._profile_sent.get(mac, (0, 0.0))
        if read is not None:
            return read >= deadline
        return self._hosts_poll > poll and self._hosts_read >= deadline

    async def _async_read_profiles(self) -> dict[str, str] | None:
        """Read the profiles of the box; None if it cannot tell them."""
        try:
            found = await self.hass.async_add_executor_job(self.client.get_filter_profiles)
        except _FETCH_ERRORS as err:
            self._unavailable("Access profiles", err)
            return None
        if not found:
            return None
        self.filter_profiles = found
        self._seen_profiles.update(found)
        return found

    async def _async_profile_deleted(self, profile_id: str) -> bool:
        """Whether the box has profiles, but not this one any more."""
        if not self.filter_profiles or profile_id in self.filter_profiles:
            return False
        # the list is read only now and then: it may be older than the profile
        found = await self._async_read_profiles()
        return found is not None and profile_id not in found

    async def _async_drop_if_over(
        self,
        item: TimedProfile,
        hosts: dict[str, Host] | None = None,
        read: float | None = None,
    ) -> bool:
        """Forget a time there is nothing to go back from; True if it was dropped. Under the lock.

        That is one whose previous profile is deleted, or whose device got another profile in the
        box. A temporary profile the box lists is confirmed: what it replaced is forgotten.

        A device listed as a guest shows the profile of the guest network, which says nothing.
        ``hosts`` is a list read at ``read``; without them the one of the last poll counts.
        """
        if hosts is None:
            hosts = self.all_hosts
        if not hosts:
            return False
        host = hosts.get(item.mac)
        # nothing to go by: unlisted, a guest, or the list may not show our own change yet
        listed = host.filter_profile if host and not host.guest else None
        if listed and not self._profile_list_current(item.mac, read):
            listed = None
        # somebody chose another one in the box: nothing is missed, whatever became of the previous
        chosen = listed is not None and listed not in (*own_profiles(item), item.previous)
        if chosen:
            # not if the temporary one is deleted: then the box itself moved the device. The list
            # of the profiles is read only now and then, so ask anew
            found = await self._async_read_profiles()
            chosen = found is None or item.temporary in found
        if not chosen and await self._async_profile_deleted(item.previous):
            async_create_gone_issue(
                self.hass,
                self.config_entry.entry_id,
                item.mac,
                host.name if host else block_name(self.hass, self.config_entry.entry_id, item.mac),
                profile_names(self._seen_profiles).get(item.previous, item.previous),
                item.temporary,
                (*own_profiles(item), *filter(None, [host.filter_profile if host else None])),
            )
        elif not chosen:
            if listed == item.temporary and item.replaced:
                await self.profile_times.async_put(replace(item, replaced=()))
            # back to the previous one in the box: over as well
            if listed is None or listed in own_profiles(item):
                return False
        await self._async_forget_time(item.mac)
        self._async_update_profiles_issue()
        self.async_update_listeners()
        return True

    async def _async_end_profile_now(self, item: TimedProfile) -> EndResult:
        """Make an entry due and set the previous profile; under the lock.

        Judged by the host list read now: since the last poll the profile may have been changed in
        the box and the address may have gone to another device.
        """
        now = dt_util.utcnow()
        if item.until > now:
            item = replace(item, until=now)
            await self.profile_times.async_put(item)
        if not self.filter_profiles:
            await self._async_read_profiles()
        try:
            hosts, read = await self._async_read_hosts()
        except _FETCH_ERRORS as err:
            _LOGGER.debug("Setting the previous access profile of %s waits: %s", item.mac, err)
            self.async_update_listeners()
            return "pending"
        if await self._async_drop_if_over(item, hosts, read):
            host = hosts.get(item.mac)
            back = (
                host is not None
                and not host.guest
                and host.filter_profile == item.previous
                and item.previous in self.filter_profiles
            )
            return "set" if back else "dropped"
        item = self.profile_times.get(item.mac)
        # another profile while our own change may not be listed yet: wait for a current list
        if not may_set_previous(item, hosts, self.filter_profiles):
            self.async_update_listeners()
            return "pending"
        try:
            await self._async_call_by_ip(
                hosts[item.mac], item.previous, self.client.set_filter_profile
            )
        except (HomeAssistantError, *ACTION_ERRORS) as err:
            _LOGGER.debug("Setting the previous access profile of %s failed: %s", item.mac, err)
            self.async_update_listeners()
            return "pending"
        self._note_profile_sent(item.mac)
        await self._async_forget_time(item.mac)
        self._async_update_profiles_issue()
        await self._async_show_now(item.mac, "filter_profile", item.previous, refresh=False)
        return "set"

    async def _async_forget_time(self, mac: str) -> None:
        """The device is settled: its entry and the repair about being stuck go."""
        await self.profile_times.async_drop(mac)
        async_delete_stuck_profile_issue(self.hass, self.config_entry.entry_id, mac)

    async def async_restore_profiles(self) -> None:
        """Set all previous access profiles: the integration is being disabled."""

        def _settled(mac: str) -> bool:
            # the list is read anew: only our own change of just now may be missing from it
            return time.monotonic() >= self._profile_sent.get(mac, (0, 0.0))[1]

        async def _restore() -> None:
            async with self._access_lock:
                stored, known = self.profile_times.all(), dict(self._seen_profiles)
                failed = await async_restore_all(
                    self.hass, self.client, self.profile_times, known, _settled
                )
                async_note_stuck_profiles(
                    self.hass, self.config_entry.entry_id, stored, failed, known
                )

        await self._async_shielded(_restore(), "restore_profiles")

    @callback
    def _async_update_profiles_issue(self) -> None:
        now = dt_util.utcnow()
        entry_id = self.config_entry.entry_id
        overdue = []
        for item in self.profile_times.all():
            if now - item.until >= OVERDUE_AFTER:
                host = self.all_hosts.get(item.mac)
                name = host.name if host else block_name(self.hass, entry_id, item.mac)
                previous = profile_names(self._seen_profiles).get(item.previous, item.previous)
                overdue.append(f"{name} ({previous})")
        async_update_profile_overdue_issue(self.hass, entry_id, overdue)

    async def async_keep_profile(self, mac: str) -> None:
        """Keep the temporary access profile: forget the end, write nothing."""

        async def _keep() -> None:
            async with self._access_lock:
                self._check_in_use()
                await self._async_forget_time(mac)
                self._async_update_profiles_issue()
                self.async_update_listeners()

        await self._async_shielded(_keep(), "keep_profile")

    async def async_set_wifi(self, key: str, enabled: bool) -> None:
        """Switch the Wi-Fi network of a band, show it at once and read the box at the next poll."""
        await self.hass.async_add_executor_job(self.client.set_wifi_enabled, key, enabled)
        self._wifi_overrides[key] = (enabled, time.monotonic() + WAN_OVERRIDE_SECONDS)
        self._wifi_force = True
        self.async_set_updated_data(replace(self.data, wifi=self._apply_wifi_overrides()))

    async def async_set_port_rule(self, key: str, enabled: bool) -> None:
        """Switch a port forwarding, show it at once and read the box at the next poll."""
        await self.hass.async_add_executor_job(self.client.set_port_rule_enabled, key, enabled)
        self._port_overrides[key] = (enabled, time.monotonic() + WAN_OVERRIDE_SECONDS)
        self._port_stale = True
        self.async_set_updated_data(replace(self.data, port_rules=self._apply_port_overrides()))

    async def async_set_guest_wifi_password(self, password: str | None, length: int) -> str:
        """Set the guest Wi-Fi password and return it; the password is never logged."""
        if self.data.guest_wifi is None:
            raise ServiceValidationError(translation_domain=DOMAIN, translation_key="no_guest_wifi")
        new = await self.hass.async_add_executor_job(
            self.client.set_guest_wifi_password, password, length
        )
        self.guest_password_changed = dt_util.utcnow()
        return new

    async def async_set_guest_wifi(self, enabled: bool) -> None:
        """Switch the guest Wi-Fi for good: an end it was given no longer counts."""

        async def _switch() -> None:
            async with self._guest_lock:
                await self._async_switch_guest_wifi(enabled)
                if self.timed_guest is not None:
                    await self.timed_guest.async_set(None)
            self._async_update_guest_issue()
            self.async_update_listeners()

        await self._async_shielded(_switch(), "guest_wifi")
        await self.async_request_refresh()

    async def _async_switch_guest_wifi(self, enabled: bool) -> None:
        """Switch the guest Wi-Fi and show the new state until the box does."""
        await self.hass.async_add_executor_job(self.client.set_guest_wifi, enabled)
        self._guest_override = (enabled, time.monotonic() + WAN_OVERRIDE_SECONDS)
        self.async_set_updated_data(replace(self.data, guest_wifi=enabled))

    def vpn_by_key(self, key: str) -> VpnConnection | None:
        """A WireGuard connection by what the entities know it by (see ``VpnConnection.key``)."""
        return next((c for c in self.data.vpn or () if c.key == key), None)

    async def async_set_vpn(self, key: str, enabled: bool) -> None:
        """Switch a WireGuard connection and show what the box then reports.

        The connection is found by its name, not by the identifier it had when the entity was
        made: the box numbers its connections by place, so deleting one moves the others up.
        The box takes the change without an answer that says so, so the connection is read
        back: if it is not in the state asked for, the action failed.
        """
        known = self.vpn_by_key(key)
        if known is None or not known.editable:
            raise HomeAssistantError(translation_domain=DOMAIN, translation_key="vpn_unknown")
        try:
            await self.hass.async_add_executor_job(self.client.set_vpn, known.uid, enabled)
            await asyncio.sleep(VPN_VERIFY_SECONDS)
            found = parse_vpn(await self.hass.async_add_executor_job(self.client.get_vpn))
        except (*_FETCH_ERRORS, requests.RequestException, PermissionError) as err:
            raise HomeAssistantError(
                translation_domain=DOMAIN,
                translation_key="action_failed",
                translation_placeholders={"error": str(err)},
            ) from err
        now = next((c for c in found or () if c.key == key), None)
        if found is not None:
            self.async_set_updated_data(replace(self.data, vpn=found))
        if now is None or now.active != enabled:
            raise HomeAssistantError(translation_domain=DOMAIN, translation_key="vpn_not_changed")

    async def async_set_route(self, network: str, enabled: bool) -> list[dict[str, Any]]:
        """Switch a static route by its network ("10.8.0.0/24"); returns the routes read back.

        The box takes the switch without an answer that says so, so the routes are read again: if
        the route is not in the state asked for, the action failed. Routes that share a network
        and differ only in their source switch together.
        """
        try:
            routes = await self.hass.async_add_executor_job(self.client.get_routes)
            matches = [route for route in routes if route["network"] == network]
            if not matches:
                raise ServiceValidationError(
                    translation_domain=DOMAIN,
                    translation_key="route_unknown",
                    translation_placeholders={"network": network},
                )
            for route in matches:
                if route["enabled"] != enabled:
                    await self.hass.async_add_executor_job(
                        self.client.set_route_enabled, route, enabled
                    )
            routes = await self.hass.async_add_executor_job(self.client.get_routes)
        except _FETCH_ERRORS as err:
            raise HomeAssistantError(
                translation_domain=DOMAIN,
                translation_key="action_failed",
                translation_placeholders={"error": str(err)},
            ) from err
        now = [route for route in routes if route["network"] == network]
        if not now or any(route["enabled"] != enabled for route in now):
            raise HomeAssistantError(translation_domain=DOMAIN, translation_key="route_not_changed")
        self._store_routes(routes)
        return routes

    async def async_add_route(
        self, network: str, gateway: str, metric: int
    ) -> list[dict[str, Any]]:
        """Add a static route after the checks of ``validate_route``; returns the routes read back.

        The box makes a new route switched off (read on FRITZ!OS 8.25), so it is switched on
        afterwards. It answers without saying whether it took the route: if the route is not in the
        list, switched on, afterwards, the action failed.
        """
        try:
            info = await self.hass.async_add_executor_job(self.client.get_network)
            home = home_network(info)
            if home is None:
                raise HomeAssistantError(
                    translation_domain=DOMAIN, translation_key="route_home_unknown"
                )
            routes = await self.hass.async_add_executor_job(self.client.get_routes)
            try:
                target, via = validate_route(network, gateway, metric, routes, home)
            except RouteRefused as err:
                raise ServiceValidationError(
                    translation_domain=DOMAIN, translation_key=f"route_{err.code}"
                ) from err
            interface = next((r["interface"] for r in routes if r["interface"]), ROUTE_INTERFACE)
            await self.hass.async_add_executor_job(
                self.client.add_route, target, via, metric, interface
            )
            routes = await self.hass.async_add_executor_job(self.client.get_routes)
            added = next((r for r in routes if r["network"] == str(target)), None)
            if added is not None and not added["enabled"]:
                await self.hass.async_add_executor_job(self.client.set_route_enabled, added, True)
                routes = await self.hass.async_add_executor_job(self.client.get_routes)
        except _FETCH_ERRORS as err:
            raise HomeAssistantError(
                translation_domain=DOMAIN,
                translation_key="action_failed",
                translation_placeholders={"error": str(err)},
            ) from err
        now = next((r for r in routes if r["network"] == str(target)), None)
        if now is None or not now["enabled"]:
            raise HomeAssistantError(translation_domain=DOMAIN, translation_key="route_not_changed")
        self._store_routes(routes)
        return routes

    async def async_delete_route(self, network: str) -> list[dict[str, Any]]:
        """Delete a static route by its network; returns the routes read back."""
        try:
            routes = await self.hass.async_add_executor_job(self.client.get_routes)
            matches = [route for route in routes if route["network"] == network]
            if not matches:
                raise ServiceValidationError(
                    translation_domain=DOMAIN,
                    translation_key="route_unknown",
                    translation_placeholders={"network": network},
                )
            for route in matches:
                await self.hass.async_add_executor_job(self.client.delete_route, route)
            routes = await self.hass.async_add_executor_job(self.client.get_routes)
        except _FETCH_ERRORS as err:
            raise HomeAssistantError(
                translation_domain=DOMAIN,
                translation_key="action_failed",
                translation_placeholders={"error": str(err)},
            ) from err
        if any(route["network"] == network for route in routes):
            raise HomeAssistantError(translation_domain=DOMAIN, translation_key="route_not_changed")
        # deleted here on purpose: the entity goes at once, not after two more reads
        self._routes_missing.pop(network, None)
        self.routes_gone.add(network)
        self._store_routes(routes)
        return routes

    @callback
    def _store_routes(self, routes: list[dict[str, Any]]) -> None:
        """Show routes read back after a change to the entities, and count the read."""
        self._routes_failed = 0
        self._routes_force = True  # read the routes again with the next poll
        self._routes_generation += 1
        self._note_routes(routes)
        if self.data is not None:
            self.async_set_updated_data(replace(self.data, routes=routes))

    async def async_install_firmware(self) -> None:
        """Let the box install the firmware it offers; the polls fail while it restarts."""
        await self.hass.async_add_executor_job(self.client.install_firmware)

    async def async_reboot(self) -> None:
        """Restart the box; the polls fail for a few minutes and the backoff takes care of it."""
        await self.hass.async_add_executor_job(self.client.reboot)
        self._uptime_stale = True

    async def async_reconnect(self) -> None:
        """Hang up and dial in again, then read the connection once the box has had a moment."""
        await self.hass.async_add_executor_job(self.client.reconnect)
        await self.async_request_refresh()

    async def async_wake_on_lan(self, host: Host) -> None:
        await self.hass.async_add_executor_job(self.client.wake_on_lan, host.mac)
