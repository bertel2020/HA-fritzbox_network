"""The devices the user acknowledged as known: what is new stays new until it is ticked off."""

from __future__ import annotations

from collections.abc import Iterable
import logging
from typing import Any

from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers.device_registry import format_mac
from homeassistant.helpers.storage import Store

from .const import DOMAIN

_LOGGER = logging.getLogger(__name__)

STORAGE_VERSION = 1
# a tick is the user's work: written soon, not as late as the histories
SAVE_DELAY = 10


class KnownDevices:
    """The known MAC addresses of one box, kept over restarts; it never touches the box.

    None until there is a baseline, the devices the box listed when this was first set up:
    until then nothing is new and nothing is stored.
    """

    def __init__(self, store: Store, macs: set[str] | None) -> None:
        self._store = store
        self._macs = macs

    @classmethod
    async def async_load(cls, hass: HomeAssistant, entry_id: str) -> KnownDevices:
        store: Store = Store(hass, STORAGE_VERSION, f"{DOMAIN}.known.{entry_id}")
        try:
            stored = await store.async_load()
            macs = stored["macs"] if stored is not None else None
            if macs is not None:
                if not isinstance(macs, list):
                    raise TypeError("macs is not a list")
                macs = {format_mac(mac) for mac in macs}
        except Exception:  # noqa: BLE001 - whatever is wrong with the file, the setup goes on
            _LOGGER.warning("The known devices could not be read; all present ones count as known")
            macs = None
        return cls(store, macs)

    def is_new(self, mac: str) -> bool:
        """Whether the device is not acknowledged yet."""
        return self._macs is not None and format_mac(mac) not in self._macs

    @callback
    def async_baseline(self, macs: Iterable[str]) -> None:
        """Take these as known, once: an empty list waits for the next one."""
        if self._macs is not None:
            return
        if found := {format_mac(mac) for mac in macs}:
            self._macs = found
            self._async_save_soon()

    @callback
    def async_set(self, macs: Iterable[str], known: bool) -> list[str]:
        """Tick devices off, or take the tick back; returns the MACs that changed."""
        if self._macs is None:
            return []
        changed = [
            mac
            for mac in dict.fromkeys(format_mac(mac) for mac in macs)
            if (mac in self._macs) != known
        ]
        if changed:
            self._macs.symmetric_difference_update(changed)
            self._async_save_soon()
        return changed

    async def async_flush(self) -> None:
        if self._macs is not None:
            await self._store.async_save(self._data())

    def _data(self) -> dict[str, Any]:
        return {"macs": sorted(self._macs or ())}

    @callback
    def _async_save_soon(self) -> None:
        self._store.async_delay_save(self._data, SAVE_DELAY)
