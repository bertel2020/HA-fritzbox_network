"""The icon the user chose for a device, where the automatic one is not the right one."""

from __future__ import annotations

import logging
import re
from typing import Any

from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers.device_registry import format_mac
from homeassistant.helpers.storage import Store

from .const import DOMAIN

_LOGGER = logging.getLogger(__name__)

STORAGE_VERSION = 1
# a choice is the user's work: written soon
SAVE_DELAY = 10
# the panel knows which kinds there are; here only what may be stored
KIND_PATTERN = re.compile(r"[a-z0-9-]{1,24}")
# format_mac leaves what it does not know as it is
MAC_PATTERN = re.compile(r"(?:[0-9a-f]{2}:){5}[0-9a-f]{2}")


class DeviceKinds:
    """The chosen kind by MAC address of one box, kept over restarts; it never touches the box."""

    def __init__(self, store: Store, kinds: dict[str, str]) -> None:
        self._store = store
        self._kinds = kinds
        self._changed = False

    @classmethod
    async def async_load(cls, hass: HomeAssistant, entry_id: str) -> DeviceKinds:
        store: Store = Store(hass, STORAGE_VERSION, f"{DOMAIN}.kinds.{entry_id}")
        try:
            stored = await store.async_load()
            kinds = {
                format_mac(mac): kind
                for mac, kind in (stored["kinds"].items() if stored is not None else ())
                if MAC_PATTERN.fullmatch(format_mac(mac))
                and isinstance(kind, str)
                and KIND_PATTERN.fullmatch(kind)
            }
        except Exception:  # noqa: BLE001 - whatever is wrong with the file, the setup goes on
            _LOGGER.warning("The chosen device icons could not be read; all are automatic again")
            kinds = {}
        return cls(store, kinds)

    def get(self, mac: str) -> str | None:
        """The chosen kind; None where it is found automatically."""
        return self._kinds.get(format_mac(mac))

    @callback
    def async_set(self, mac: str, kind: str | None) -> None:
        """Keep the choice; None forgets it."""
        mac = format_mac(mac)
        if self._kinds.get(mac) == kind:
            return
        if kind is None:
            del self._kinds[mac]
        else:
            self._kinds[mac] = kind
        self._changed = True
        self._store.async_delay_save(self._data, SAVE_DELAY)

    async def async_flush(self) -> None:
        if self._changed:
            await self._store.async_save(self._data())

    def _data(self) -> dict[str, Any]:
        return {"kinds": dict(sorted(self._kinds.items()))}
