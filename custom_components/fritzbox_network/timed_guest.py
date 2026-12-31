"""Guest Wi-Fi for a while: until when it is on, kept over restarts.

Only the bookkeeping, the timers and the repairs: it never touches the box.
"""

from __future__ import annotations

from collections.abc import Awaitable, Callable
from datetime import datetime
import logging

from homeassistant.core import CALLBACK_TYPE, HomeAssistant, callback
from homeassistant.helpers import issue_registry as ir
from homeassistant.helpers.event import async_track_point_in_utc_time
from homeassistant.helpers.storage import Store
from homeassistant.util import dt as dt_util

from .const import DOMAIN
from .timed_block import OVERDUE_AFTER

_LOGGER = logging.getLogger(__name__)

# the time is over and the guest network could not be switched off
ISSUE_OVERDUE = "timed_guest_overdue"
# the integration does not run, so nothing will switch it off
ISSUE_UNCONNECTED = "timed_guest_unconnected"
# the integration was removed with the guest network still on
ISSUE_STUCK = "timed_guest_stuck"


@callback
def async_set_guest_issue(hass: HomeAssistant, entry_id: str, key: str, present: bool) -> None:
    """Show or remove one of the repairs; kept over restarts."""
    issue_id = f"{key}_{entry_id}"
    if not present:
        ir.async_delete_issue(hass, DOMAIN, issue_id)
        return
    ir.async_create_issue(
        hass,
        DOMAIN,
        issue_id,
        is_fixable=False,
        is_persistent=True,
        severity=ir.IssueSeverity.WARNING,
        translation_key=key,
    )


class TimedGuest:
    """The end of the guest access that was switched on for a while, if there is one."""

    def __init__(self, hass: HomeAssistant, store: Store, until: datetime | None) -> None:
        self._hass = hass
        self._store = store
        self.until = until
        self._on_end: Callable[[], Awaitable[None]] | None = None
        self._on_overdue: Callable[[], None] | None = None
        self._timers: list[CALLBACK_TYPE] = []

    @classmethod
    async def async_load(cls, hass: HomeAssistant, entry_id: str) -> TimedGuest:
        store: Store = Store(hass, 1, f"{DOMAIN}.guest.{entry_id}")
        stored = await store.async_load()
        until = None
        if isinstance(stored, dict) and isinstance(text := stored.get("until"), str):
            until = dt_util.parse_datetime(text)
        # without a time zone it cannot be compared with the clock
        if stored is not None and (until is None or until.tzinfo is None):
            _LOGGER.warning(
                "The stored end of the guest Wi-Fi cannot be read; switch the guest Wi-Fi off"
                " in the FRITZ!Box if it is still on"
            )
            until = None
        return cls(hass, store, until)

    @property
    def over(self) -> bool:
        return self.until is not None and self.until <= dt_util.utcnow()

    @callback
    def async_watch(
        self, on_end: Callable[[], Awaitable[None]], on_overdue: Callable[[], None]
    ) -> None:
        """Call ``on_end`` when the time ends and ``on_overdue`` if it is still open later.

        A time that has ended already gets no end timer: the polls take care of it.
        """
        self._on_end, self._on_overdue = on_end, on_overdue
        self._arm()

    @callback
    def async_stop(self) -> None:
        """Cancel the timers; the end stays stored."""
        self._on_end = self._on_overdue = None
        self._disarm()

    @callback
    def _arm(self) -> None:
        self._disarm()
        if self.until is None or (on_end := self._on_end) is None:
            return
        if (on_overdue := self._on_overdue) is None:
            return

        async def _end(_: datetime) -> None:
            await on_end()

        @callback
        def _overdue(_: datetime) -> None:
            on_overdue()

        now = dt_util.utcnow()
        self._timers = [
            async_track_point_in_utc_time(self._hass, action, when)
            for action, when in ((_end, self.until), (_overdue, self.until + OVERDUE_AFTER))
            if when > now
        ]

    @callback
    def _disarm(self) -> None:
        for cancel in self._timers:
            cancel()
        self._timers = []

    async def async_set(self, until: datetime | None) -> None:
        """Remember the end, or forget it with None."""
        if until is None and self.until is None:
            return
        self.until = until
        self._arm()
        if until is None:
            await self._store.async_remove()
        else:
            await self._store.async_save({"until": until.isoformat()})
