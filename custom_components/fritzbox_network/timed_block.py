"""Timed internet blocks: which devices are blocked until when, kept over restarts."""

from __future__ import annotations

from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from datetime import datetime
from typing import Any

from homeassistant.core import CALLBACK_TYPE, HomeAssistant, callback
from homeassistant.helpers.event import async_track_point_in_utc_time
from homeassistant.helpers.storage import Store
from homeassistant.util import dt as dt_util

from .const import DOMAIN

STORAGE_VERSION = 1


@dataclass(frozen=True)
class TimedBlock:
    """A device without internet access until a time.

    ip is the address that was blocked, old_ips are earlier ones of the same block.
    """

    mac: str
    ip: str
    until: datetime
    old_ips: tuple[str, ...] = ()


def _as_dict(block: TimedBlock) -> dict[str, Any]:
    return {
        "mac": block.mac,
        "ip": block.ip,
        "until": block.until.isoformat(),
        "old_ips": list(block.old_ips),
    }


def _from_dict(item: Any) -> TimedBlock | None:
    """One stored block, or None if it cannot be read."""
    try:
        mac, ip = item["mac"], item["ip"]
        until = dt_util.parse_datetime(item["until"])
        old_ips = tuple(item.get("old_ips", ()))
    except (KeyError, TypeError, ValueError):
        return None
    # without a time zone it cannot be compared with the clock
    if until is None or until.tzinfo is None:
        return None
    if not all(isinstance(value, str) for value in (mac, ip, *old_ips)):
        return None
    return TimedBlock(mac, ip, until, old_ips)


class TimedBlocks:
    """The open timed blocks of one box, at most one per device.

    Only the bookkeeping and the timers: it never touches the box. Every change is saved at once,
    so that no block is forgotten when Home Assistant stops.
    """

    def __init__(self, store: Store, blocks: list[TimedBlock]) -> None:
        self._store = store
        self._blocks = {block.mac: block for block in blocks}
        # set while watching: who is told that a block ends, and the timers by MAC
        self._hass: HomeAssistant | None = None
        self._on_end: Callable[[str], Awaitable[None]] | None = None
        self._timers: dict[str, CALLBACK_TYPE] = {}

    @classmethod
    async def async_load(cls, hass: HomeAssistant, entry_id: str) -> TimedBlocks:
        store: Store = Store(hass, STORAGE_VERSION, f"{DOMAIN}.blocks.{entry_id}")
        stored = await store.async_load()
        items = stored.get("blocks") if isinstance(stored, dict) else None
        if not isinstance(items, list):
            items = []
        return cls(store, [block for item in items if (block := _from_dict(item))])

    def get(self, mac: str) -> TimedBlock | None:
        return self._blocks.get(mac)

    def all(self) -> list[TimedBlock]:
        return list(self._blocks.values())

    @callback
    def async_watch(self, hass: HomeAssistant, on_end: Callable[[str], Awaitable[None]]) -> None:
        """Call ``on_end`` with the MAC when a block ends, until ``async_stop``.

        A block that has ended already gets no timer: the polls take care of it.
        """
        self._hass, self._on_end = hass, on_end
        for block in self.all():
            self._arm(block)

    @callback
    def async_stop(self) -> None:
        """Cancel all timers; the blocks stay stored."""
        self._on_end = None
        for mac in list(self._timers):
            self._disarm(mac)

    @callback
    def _arm(self, block: TimedBlock) -> None:
        self._disarm(block.mac)
        if (on_end := self._on_end) is None or block.until <= dt_util.utcnow():
            return

        async def _end(now: datetime) -> None:
            self._timers.pop(block.mac, None)
            await on_end(block.mac)

        self._timers[block.mac] = async_track_point_in_utc_time(self._hass, _end, block.until)

    @callback
    def _disarm(self, mac: str) -> None:
        if cancel := self._timers.pop(mac, None):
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
