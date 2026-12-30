"""Timed internet blocks: which devices are blocked until when, kept over restarts."""

from __future__ import annotations

from collections.abc import Awaitable, Callable, Mapping
from dataclasses import dataclass
from datetime import datetime, timedelta
import logging
from typing import Any

from homeassistant.core import CALLBACK_TYPE, HomeAssistant, callback
from homeassistant.helpers import (
    device_registry as dr,
    issue_registry as ir,
)
from homeassistant.helpers.device_registry import CONNECTION_NETWORK_MAC
from homeassistant.helpers.event import async_track_point_in_utc_time
from homeassistant.helpers.storage import Store
from homeassistant.util import dt as dt_util

from .api import FritzNetworkClient
from .const import DOMAIN
from .models import Host

_LOGGER = logging.getLogger(__name__)

STORAGE_VERSION = 1

ISSUE_OVERDUE = "timed_block_overdue"
ISSUE_FOREIGN_IP = "timed_block_foreign_ip"
ISSUE_STUCK = "timed_block_stuck"
ISSUE_UNCONNECTED = "timed_block_unconnected"
# how long after its end a block that could not be lifted becomes a repair
OVERDUE_AFTER = timedelta(minutes=10)


@dataclass(frozen=True)
class TimedBlock:
    """A device without internet access until a time; ip is the address that was blocked."""

    mac: str
    ip: str
    until: datetime


def _as_dict(block: TimedBlock) -> dict[str, Any]:
    return {
        "mac": block.mac,
        "ip": block.ip,
        "until": block.until.isoformat(),
    }


def _from_dict(item: Any) -> TimedBlock | None:
    """One stored block, or None if it cannot be read."""
    try:
        mac, ip = item["mac"], item["ip"]
        until = dt_util.parse_datetime(item["until"])
    except (KeyError, TypeError, ValueError):
        return None
    # without a time zone it cannot be compared with the clock
    if until is None or until.tzinfo is None:
        return None
    if not (isinstance(mac, str) and isinstance(ip, str)):
        return None
    return TimedBlock(mac, ip, until)


class TimedBlocks:
    """The open timed blocks of one box, at most one per device.

    Only the bookkeeping and the timers: it never touches the box. Every change is saved at once,
    so that no block is forgotten when Home Assistant stops.
    """

    def __init__(self, store: Store, blocks: list[TimedBlock]) -> None:
        self._store = store
        self._blocks = {block.mac: block for block in blocks}
        # set while watching: who is told that a block ends or is overdue, and the timers by MAC
        self._hass: HomeAssistant | None = None
        self._on_end: Callable[[str], Awaitable[None]] | None = None
        self._on_overdue: Callable[[], None] | None = None
        self._timers: dict[str, list[CALLBACK_TYPE]] = {}

    @classmethod
    async def async_load(cls, hass: HomeAssistant, entry_id: str) -> TimedBlocks:
        store: Store = Store(hass, STORAGE_VERSION, f"{DOMAIN}.blocks.{entry_id}")
        stored = await store.async_load()
        items = stored.get("blocks") if isinstance(stored, dict) else None
        if not isinstance(items, list):
            items = []
        blocks = [block for item in items if (block := _from_dict(item))]
        if len(blocks) < len(items):
            _LOGGER.warning(
                "%s stored timed internet block(s) cannot be read; allow the devices in the"
                " FRITZ!Box if they are still blocked",
                len(items) - len(blocks),
            )
        return cls(store, blocks)

    def get(self, mac: str) -> TimedBlock | None:
        return self._blocks.get(mac)

    def all(self) -> list[TimedBlock]:
        return list(self._blocks.values())

    @callback
    def async_watch(
        self,
        hass: HomeAssistant,
        on_end: Callable[[str], Awaitable[None]],
        on_overdue: Callable[[], None],
    ) -> None:
        """Call ``on_end`` with the MAC when a block ends and ``on_overdue`` when one is still
        there ``OVERDUE_AFTER`` later, until ``async_stop``.

        A block that has ended already gets no end timer: the polls take care of it. The overdue
        one does not depend on them: after a refused login there are no more polls.
        """
        self._hass, self._on_end, self._on_overdue = hass, on_end, on_overdue
        for block in self.all():
            self._arm(block)

    @callback
    def async_stop(self) -> None:
        """Cancel all timers; the blocks stay stored."""
        self._on_end = self._on_overdue = None
        for mac in list(self._timers):
            self._disarm(mac)

    @callback
    def _arm(self, block: TimedBlock) -> None:
        self._disarm(block.mac)
        if (on_end := self._on_end) is None or (on_overdue := self._on_overdue) is None:
            return
        now = dt_util.utcnow()

        async def _end(_: datetime) -> None:
            await on_end(block.mac)

        @callback
        def _overdue(_: datetime) -> None:
            on_overdue()

        self._timers[block.mac] = [
            async_track_point_in_utc_time(self._hass, action, when)
            for action, when in ((_end, block.until), (_overdue, block.until + OVERDUE_AFTER))
            if when > now
        ]

    @callback
    def _disarm(self, mac: str) -> None:
        for cancel in self._timers.pop(mac, ()):
            cancel()

    async def async_put(self, block: TimedBlock) -> None:
        """Remember a block, in place of an earlier one of the device."""
        self._blocks[block.mac] = block
        self._arm(block)
        await self._async_save()

    async def async_drop(self, mac: str) -> None:
        self._disarm(mac)
        if self._blocks.pop(mac, None) is not None:
            await self._async_save()

    async def _async_save(self) -> None:
        await self._store.async_save({"blocks": [_as_dict(block) for block in self.all()]})


def listed_address(mac: str, hosts: Mapping[str, Host]) -> str | None:
    """The address the box lists for a device, if it is safe to write to it; else None.

    A listed device can have a stale address: it does not count while another device carries it,
    unless only this one is online.
    """
    if (host := hosts.get(mac)) is None:
        return None
    taken = any(
        other.ip == host.ip and not (host.active and not other.active)
        for other_mac, other in hosts.items()
        if other_mac != mac
    )
    return None if taken else host.ip or None


def release_target(block: TimedBlock, hosts: Mapping[str, Host]) -> tuple[str | None, bool]:
    """The address to allow to lift a block, and whether the remembered one is another device's.

    The box's block follows the device, so it is the address the device has now. A device the box
    does not list any more has only the remembered one, which is never allowed once another device
    carries it. A listed device can have a stale address too: it is not allowed while another
    device carries it, unless only the blocked one is online; (None, False) means to try again.
    ``hosts`` is the whole list of the box and must not be empty.
    """
    if block.mac in hosts:
        return listed_address(block.mac, hosts), False
    if any(other.ip == block.ip for other in hosts.values()):
        return None, True
    return block.ip, False


async def async_lift_all(
    hass: HomeAssistant, client: FritzNetworkClient, blocks: TimedBlocks
) -> list[TimedBlock]:
    """Lift all blocks because the integration goes: it is disabled or removed.

    What the box does not take stays stored, errors are only logged. Returns the blocks dropped
    because their address is another device's now.
    """
    foreign_blocks: list[TimedBlock] = []
    if not blocks.all():
        return foreign_blocks
    try:
        hosts = {h.mac: h for h in await hass.async_add_executor_job(client.get_hosts)}
    except Exception as err:  # noqa: BLE001 - whatever it is: the box cannot be asked
        _LOGGER.warning("The timed internet blocks could not be lifted: %s", err)
        return foreign_blocks
    if not hosts:
        _LOGGER.warning("The timed internet blocks could not be lifted: the box lists no device")
        return foreign_blocks
    for block in blocks.all():
        ip, foreign = release_target(block, hosts)
        try:
            if foreign:
                _LOGGER.warning(
                    "%s of the blocked device %s belongs to another one now; it stays as it is",
                    block.ip,
                    block.mac,
                )
                foreign_blocks.append(block)
            elif ip is None:
                _LOGGER.warning("The timed internet block of %s could not be lifted", block.mac)
                continue
            else:
                await hass.async_add_executor_job(client.set_internet_access, ip, True)
            await blocks.async_drop(block.mac)
        except Exception as err:  # noqa: BLE001 - one device must not stop the others
            _LOGGER.warning("Lifting the internet block of %s failed: %s", block.mac, err)
    return foreign_blocks


@callback
def async_update_overdue_issue(hass: HomeAssistant, entry_id: str, names: list[str]) -> None:
    """A repair while blocks that ended some time ago are still not lifted."""
    issue_id = f"{ISSUE_OVERDUE}_{entry_id}"
    if not names:
        ir.async_delete_issue(hass, DOMAIN, issue_id)
        return
    ir.async_create_issue(
        hass,
        DOMAIN,
        issue_id,
        is_fixable=False,
        severity=ir.IssueSeverity.WARNING,
        translation_key=ISSUE_OVERDUE,
        translation_placeholders={"names": ", ".join(sorted(names, key=str.lower))},
    )


@callback
def async_create_foreign_issue(hass: HomeAssistant, entry_id: str, block: TimedBlock) -> None:
    """A repair for a block given up because its address is another device's now.

    Kept over restarts: nothing is stored that would raise it again.
    """
    ir.async_create_issue(
        hass,
        DOMAIN,
        f"{ISSUE_FOREIGN_IP}_{entry_id}_{block.mac}",
        is_fixable=False,
        is_persistent=True,
        severity=ir.IssueSeverity.WARNING,
        translation_key=ISSUE_FOREIGN_IP,
        translation_placeholders={"ip": block.ip, "mac": block.mac},
    )


@callback
def block_name(hass: HomeAssistant, entry_id: str, mac: str) -> str:
    """The name of a device while the box cannot be asked."""
    device = dr.async_get(hass).async_get_device_by_connection(
        (CONNECTION_NETWORK_MAC, mac), entry_id
    )
    return (device and (device.name_by_user or device.name)) or mac


@callback
def async_update_unconnected_issue(hass: HomeAssistant, entry_id: str, names: list[str]) -> None:
    """A repair while blocks are open and the integration cannot be set up.

    Kept over restarts: a disabled entry raises it no more.
    """
    issue_id = f"{ISSUE_UNCONNECTED}_{entry_id}"
    if not names:
        ir.async_delete_issue(hass, DOMAIN, issue_id)
        return
    ir.async_create_issue(
        hass,
        DOMAIN,
        issue_id,
        is_fixable=False,
        is_persistent=True,
        severity=ir.IssueSeverity.WARNING,
        translation_key=ISSUE_UNCONNECTED,
        translation_placeholders={"names": ", ".join(sorted(names, key=str.lower))},
    )


@callback
def async_create_stuck_issue(hass: HomeAssistant, entry_id: str, block: TimedBlock) -> None:
    """A repair for a block that stays because the integration is going and the box is not reached.

    Kept over restarts: no integration is left running that would raise it again.
    """
    name = block_name(hass, entry_id, block.mac)
    ir.async_create_issue(
        hass,
        DOMAIN,
        f"{ISSUE_STUCK}_{entry_id}_{block.mac}",
        is_fixable=False,
        is_persistent=True,
        severity=ir.IssueSeverity.WARNING,
        translation_key=ISSUE_STUCK,
        translation_placeholders={"names": name, "mac": block.mac},
    )


@callback
def async_delete_device_issues(hass: HomeAssistant, entry_id: str, mac: str) -> None:
    """The repairs about one device, once its access is settled."""
    for key in (ISSUE_FOREIGN_IP, ISSUE_STUCK):
        ir.async_delete_issue(hass, DOMAIN, f"{key}_{entry_id}_{mac}")


@callback
def async_delete_settled_issues(
    hass: HomeAssistant, entry_id: str, hosts: Mapping[str, Host], blocks: TimedBlocks
) -> None:
    """Remove the repairs about devices the box lists as free again and no block is open for.

    Also those an entry that is gone left behind.
    """
    for (domain, issue_id), issue in list(ir.async_get(hass).issues.items()):
        if domain != DOMAIN or not issue_id.startswith((ISSUE_FOREIGN_IP, ISSUE_STUCK)):
            continue
        mac = (issue.translation_placeholders or {}).get("mac")
        host = hosts.get(mac)
        if host is None or host.wan_access is not True or blocks.get(mac) is not None:
            continue
        owner = issue_id.removesuffix(f"_{mac}").rsplit("_", 1)[-1]
        if owner == entry_id or hass.config_entries.async_get_entry(owner) is None:
            ir.async_delete_issue(hass, DOMAIN, issue_id)


@callback
def async_remove_block_issues(hass: HomeAssistant, entry_id: str) -> None:
    """All repairs of the blocks of an entry that is removed."""
    async_update_overdue_issue(hass, entry_id, [])
    async_update_unconnected_issue(hass, entry_id, [])
    prefixes = tuple(f"{key}_{entry_id}_" for key in (ISSUE_FOREIGN_IP, ISSUE_STUCK))
    for domain, issue_id in list(ir.async_get(hass).issues):
        if domain == DOMAIN and issue_id.startswith(prefixes):
            ir.async_delete_issue(hass, DOMAIN, issue_id)
