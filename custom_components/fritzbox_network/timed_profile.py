"""Timed access profiles: which devices have another profile until when, kept over restarts."""

from __future__ import annotations

from collections.abc import Awaitable, Callable
from dataclasses import asdict, dataclass
from datetime import datetime
import logging
from typing import Any

from homeassistant.core import CALLBACK_TYPE, HomeAssistant, callback
from homeassistant.helpers import issue_registry as ir
from homeassistant.helpers.event import async_track_point_in_utc_time
from homeassistant.helpers.storage import Store
from homeassistant.util import dt as dt_util

from .const import DOMAIN
from .timed_block import OVERDUE_AFTER

_LOGGER = logging.getLogger(__name__)

STORAGE_VERSION = 1

ISSUE_OVERDUE = "timed_profile_overdue"
ISSUE_GONE = "timed_profile_gone"


@dataclass(frozen=True)
class TimedProfile:
    """A device with the profile ``temporary`` until a time, ``previous`` again after it.

    ``replaced`` are the temporary profiles sent before ``temporary``, kept while the box has not
    confirmed a change: the device may have any of them.
    """

    mac: str
    temporary: str
    previous: str
    until: datetime
    replaced: tuple[str, ...] = ()


def _as_dict(item: TimedProfile) -> dict[str, Any]:
    data = {**asdict(item), "until": item.until.isoformat()}
    if item.replaced:
        data["replaced"] = list(item.replaced)
    else:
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
    # a single one was stored as a string
    if isinstance(replaced, str):
        replaced = [replaced]
    elif not isinstance(replaced, list):
        replaced = []
    replaced = tuple(value for value in replaced if isinstance(value, str))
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
        # set while watching: who is told that a time ends or is overdue, and the timers by MAC
        self._on_end: Callable[[str], Awaitable[None]] | None = None
        self._on_overdue: Callable[[], None] | None = None
        self._timers: dict[str, list[CALLBACK_TYPE]] = {}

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
    def async_watch(
        self,
        on_end: Callable[[str], Awaitable[None]],
        on_overdue: Callable[[], None] | None = None,
    ) -> None:
        """Call ``on_end`` with the MAC when a time ends and ``on_overdue`` when the entry is still
        there ``OVERDUE_AFTER`` later, until ``async_stop``.

        A time that has ended already gets no end timer: the polls take care of it. The overdue
        one does not depend on them: after a refused login there are no more polls.
        """
        self._on_end, self._on_overdue = on_end, on_overdue
        for item in self.all():
            self._arm(item)

    @callback
    def async_stop(self) -> None:
        """Cancel all timers; the entries stay stored."""
        self._on_end = self._on_overdue = None
        for mac in list(self._timers):
            self._disarm(mac)

    @callback
    def _arm(self, item: TimedProfile) -> None:
        self._disarm(item.mac)
        if (on_end := self._on_end) is None:
            return
        on_overdue = self._on_overdue
        now = dt_util.utcnow()
        timers = self._timers[item.mac] = []

        async def _end(_: datetime) -> None:
            await on_end(item.mac)

        @callback
        def _overdue(_: datetime) -> None:
            on_overdue()

        if item.until > now:
            timers.append(async_track_point_in_utc_time(self._hass, _end, item.until))
        if on_overdue is not None and item.until + OVERDUE_AFTER > now:
            timers.append(
                async_track_point_in_utc_time(self._hass, _overdue, item.until + OVERDUE_AFTER)
            )

    @callback
    def _disarm(self, mac: str) -> None:
        for cancel in self._timers.pop(mac, ()):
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


@callback
def async_update_profile_overdue_issue(
    hass: HomeAssistant, entry_id: str, names: list[str]
) -> None:
    """A repair while previous access profiles could not be set some time after the end."""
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
def async_create_gone_issue(
    hass: HomeAssistant, entry_id: str, mac: str, name: str, profile: str
) -> None:
    """A repair for a time given up because the previous profile was deleted in the box.

    Kept over restarts: nothing is stored that would raise it again.
    """
    ir.async_create_issue(
        hass,
        DOMAIN,
        f"{ISSUE_GONE}_{entry_id}_{mac}",
        is_fixable=False,
        is_persistent=True,
        severity=ir.IssueSeverity.WARNING,
        translation_key=ISSUE_GONE,
        translation_placeholders={"name": name, "profile": profile},
    )


@callback
def async_delete_gone_issue(hass: HomeAssistant, entry_id: str, mac: str) -> None:
    """Once a profile is chosen for the device again."""
    ir.async_delete_issue(hass, DOMAIN, f"{ISSUE_GONE}_{entry_id}_{mac}")
