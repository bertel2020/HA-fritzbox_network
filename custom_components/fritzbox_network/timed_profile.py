"""Timed access profiles: which devices have another profile until when, kept over restarts."""

from __future__ import annotations

from collections.abc import Awaitable, Callable
from dataclasses import asdict, dataclass
from datetime import datetime
import logging
from typing import Any

from homeassistant.core import CALLBACK_TYPE, HomeAssistant, callback
from homeassistant.helpers.event import async_track_point_in_utc_time
from homeassistant.helpers.storage import Store
from homeassistant.util import dt as dt_util

from .const import DOMAIN

_LOGGER = logging.getLogger(__name__)

STORAGE_VERSION = 1


@dataclass(frozen=True)
class TimedProfile:
    """A device with the profile ``temporary`` until a time, ``previous`` again after it.

    ``replaced`` is the temporary profile before ``temporary``, kept while the box has not
    confirmed the change: the device may still have it.
    """

    mac: str
    temporary: str
    previous: str
    until: datetime
    replaced: str | None = None


def _as_dict(item: TimedProfile) -> dict[str, Any]:
    data = {**asdict(item), "until": item.until.isoformat()}
    if item.replaced is None:
        del data["replaced"]
    return data


def _from_dict(item: Any) -> TimedProfile | None:
    """One stored entry, or None if it cannot be read."""
    try:
        mac, temporary, previous = item["mac"], item["temporary"], item["previous"]
        until = dt_util.parse_datetime(item["until"])
    except (KeyError, TypeError, ValueError):
        return None
    # without a time zone it cannot be compared with the clock
    if until is None or until.tzinfo is None:
        return None
    if not all(isinstance(value, str) for value in (mac, temporary, previous)):
        return None
    replaced = item.get("replaced")
    if not isinstance(replaced, str):
        replaced = None
    return TimedProfile(mac, temporary, previous, until, replaced)


class ProfileTimes:
    """The open timed access profiles of one box, at most one per device.

    Only the bookkeeping and the timers: it never touches the box. Every change is saved at once,
    so that no previous profile is forgotten when Home Assistant stops.
    """

    def __init__(self, hass: HomeAssistant, store: Store, items: list[TimedProfile]) -> None:
        self._hass = hass
        self._store = store
        self._items = {item.mac: item for item in items}
        # set while watching: who is told that a time ends, and the timers by MAC
        self._on_end: Callable[[str], Awaitable[None]] | None = None
        self._timers: dict[str, CALLBACK_TYPE] = {}

    @classmethod
    async def async_load(cls, hass: HomeAssistant, entry_id: str) -> ProfileTimes:
        store: Store = Store(hass, STORAGE_VERSION, f"{DOMAIN}.profile_times.{entry_id}")
        stored = await store.async_load()
        entries = stored.get("times") if isinstance(stored, dict) else None
        if not isinstance(entries, list):
            entries = []
        items = [item for entry in entries if (item := _from_dict(entry))]
        if len(items) < len(entries):
            _LOGGER.warning(
                "%s stored timed access profile(s) cannot be read; check the access profiles of"
                " the devices in the FRITZ!Box",
                len(entries) - len(items),
            )
        return cls(hass, store, items)

    def get(self, mac: str) -> TimedProfile | None:
        return self._items.get(mac)

    def all(self) -> list[TimedProfile]:
        return list(self._items.values())

    @callback
    def async_watch(self, end: Callable[[str], Awaitable[None]]) -> None:
        """Call ``end`` with the MAC when a time ends, until ``async_stop``.

        A time that has ended already gets no timer: the polls take care of it.
        """
        self._on_end = end
        for item in self.all():
            self._arm(item)

    @callback
    def async_stop(self) -> None:
        """Cancel all timers; the entries stay stored."""
        self._on_end = None
        for mac in list(self._timers):
            self._disarm(mac)

    @callback
    def _arm(self, item: TimedProfile) -> None:
        self._disarm(item.mac)
        if (on_end := self._on_end) is None or item.until <= dt_util.utcnow():
            return

        async def _end(_: datetime) -> None:
            await on_end(item.mac)

        self._timers[item.mac] = async_track_point_in_utc_time(self._hass, _end, item.until)

    @callback
    def _disarm(self, mac: str) -> None:
        if cancel := self._timers.pop(mac, None):
            cancel()

    async def async_put(self, item: TimedProfile) -> None:
        """Remember an entry, in place of an earlier one of the device."""
        self._items[item.mac] = item
        self._arm(item)
        await self._async_save()

    async def async_drop(self, mac: str) -> None:
        self._disarm(mac)
        if self._items.pop(mac, None) is not None:
            await self._async_save()

    async def _async_save(self) -> None:
        await self._store.async_save({"times": [_as_dict(item) for item in self.all()]})
