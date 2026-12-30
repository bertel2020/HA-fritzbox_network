"""Timed access profiles: which devices have another profile until when, kept over restarts."""

from __future__ import annotations

from collections.abc import Awaitable, Callable, Mapping
from dataclasses import asdict, dataclass, field
from datetime import datetime
import logging
from typing import Any

from homeassistant.core import CALLBACK_TYPE, HomeAssistant, callback
from homeassistant.helpers import issue_registry as ir
from homeassistant.helpers.event import async_track_point_in_utc_time
from homeassistant.helpers.storage import Store
from homeassistant.util import dt as dt_util

from .api import FritzNetworkClient
from .const import DOMAIN
from .models import Host, profile_names
from .timed_block import OVERDUE_AFTER, block_name, listed_address

_LOGGER = logging.getLogger(__name__)

STORAGE_VERSION = 1

ISSUE_OVERDUE = "timed_profile_overdue"
ISSUE_GONE = "timed_profile_gone"
ISSUE_STUCK = "timed_profile_stuck"
ISSUE_UNCONNECTED = "timed_profile_unconnected"


@dataclass(frozen=True)
class TimedProfile:
    """A device with the profile ``temporary`` until a time, ``previous`` again after it.

    ``replaced`` are the temporary profiles sent before ``temporary``, kept while the box has not
    confirmed a change by listing it: the device may have any of them. ``previous_name`` names
    ``previous`` after a restart if the box does not have it any more.
    """

    mac: str
    temporary: str
    previous: str
    until: datetime
    replaced: tuple[str, ...] = ()
    previous_name: str = field(default="", compare=False)


def _as_dict(item: TimedProfile) -> dict[str, Any]:
    data = {**asdict(item), "until": item.until.isoformat()}
    if item.replaced:
        data["replaced"] = list(item.replaced)
    else:
        del data["replaced"]
    if not item.previous_name:
        del data["previous_name"]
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
    name = item.get("previous_name")
    name = name if isinstance(name, str) else ""
    return TimedProfile(mac, temporary, previous, until, replaced, name)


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


def own_profiles(item: TimedProfile) -> tuple[str, ...]:
    """The temporary profiles the device may have because of this time."""
    return (item.temporary, *item.replaced)


def may_set_previous(
    item: TimedProfile, hosts: Mapping[str, Host], profiles: Mapping[str, str]
) -> bool:
    """Whether the previous profile may be written now.

    Only to an address that is the device's now, only with the profiles of the box known, not to
    a guest (it may come back from the guest network with the temporary profile) and not over a
    profile somebody else chose.
    """
    if listed_address(item.mac, hosts) is None or not profiles:
        return False
    host = hosts[item.mac]
    if host.guest or not host.filter_profile:
        return False
    return host.filter_profile in (*own_profiles(item), item.previous)


async def async_restore_all(
    hass: HomeAssistant,
    client: FritzNetworkClient,
    times: ProfileTimes,
    known: dict[str, str] | None = None,
    settled: Callable[[str], bool] = lambda mac: True,
) -> list[TimedProfile]:
    """Set all previous profiles because the integration goes: it is disabled or removed.

    Returns the entries that could not be restored. They stay stored, apart from those whose
    previous profile is deleted. An entry whose device shows a foreign profile is dropped without
    writing, if ``settled`` says the list shows our last change. ``known`` gets the names of the
    profiles of the box. Errors are only logged.
    """
    if not times.all():
        return []
    try:
        hosts = {h.mac: h for h in await hass.async_add_executor_job(client.get_hosts)}
        profiles = await hass.async_add_executor_job(client.get_filter_profiles)
    except Exception as err:  # noqa: BLE001 - whatever it is: the box cannot be asked
        _LOGGER.warning("The previous access profiles could not be set: %s", err)
        return times.all()
    if known is not None:
        known.update(profiles)
    failed: list[TimedProfile] = []
    for item in times.all():
        try:
            if hosts and profiles and item.previous not in profiles:
                failed.append(item)
                await times.async_drop(item.mac)
                continue
            host = hosts.get(item.mac)
            listed = host.filter_profile if host and not host.guest else None
            if listed and listed not in (*own_profiles(item), item.previous) and settled(item.mac):
                await times.async_drop(item.mac)
            elif (
                may_set_previous(item, hosts, profiles)
                # the address may have gone to another device since the list was made
                and await hass.async_add_executor_job(client.get_host_ip, item.mac) == host.ip
            ):
                await hass.async_add_executor_job(client.set_filter_profile, host.ip, item.previous)
                await times.async_drop(item.mac)
            else:
                _LOGGER.warning("The previous access profile of %s could not be set", item.mac)
                failed.append(item)
        except Exception as err:  # noqa: BLE001 - one device must not stop the others
            _LOGGER.warning("Setting the previous access profile of %s failed: %s", item.mac, err)
            failed.append(item)
    return failed


@callback
def async_note_stuck_profiles(
    hass: HomeAssistant,
    entry_id: str,
    stored: list[TimedProfile],
    failed: list[TimedProfile],
    known: Mapping[str, str],
) -> None:
    """After restoring the ``stored`` entries: a repair for each that failed, none for the rest."""
    for item in stored:
        async_delete_stuck_profile_issue(hass, entry_id, item.mac)
    for item in failed:
        _async_create_stuck_issue(hass, entry_id, item, known)


@callback
def _async_create_stuck_issue(
    hass: HomeAssistant, entry_id: str, item: TimedProfile, known: Mapping[str, str]
) -> None:
    """A repair for a temporary profile that stays because the integration is going.

    Kept over restarts: no integration is left running that would raise it again.
    """
    name = block_name(hass, entry_id, item.mac)
    known = {item.previous: item.previous_name, **known}
    if previous := profile_names(known).get(item.previous):
        name = f"{name} ({previous})"
    ir.async_create_issue(
        hass,
        DOMAIN,
        f"{ISSUE_STUCK}_{entry_id}_{item.mac}",
        is_fixable=False,
        is_persistent=True,
        severity=ir.IssueSeverity.WARNING,
        translation_key=ISSUE_STUCK,
        translation_placeholders={"names": name},
    )


@callback
def async_delete_stuck_profile_issue(hass: HomeAssistant, entry_id: str, mac: str) -> None:
    ir.async_delete_issue(hass, DOMAIN, f"{ISSUE_STUCK}_{entry_id}_{mac}")


@callback
def async_update_unconnected_profile_issue(
    hass: HomeAssistant, entry_id: str, names: list[str]
) -> None:
    """A repair while times are open and the integration cannot be set up.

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
def async_remove_profile_issues(hass: HomeAssistant, entry_id: str) -> None:
    """The repairs that make no sense once an entry is removed.

    Those about gone previous profiles and stuck devices stay, as they may still be true and
    nothing else names the device; restoring renews the stuck ones of the stored entries.
    """
    async_update_profile_overdue_issue(hass, entry_id, [])
    async_update_unconnected_profile_issue(hass, entry_id, [])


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
    hass: HomeAssistant,
    entry_id: str,
    mac: str,
    name: str,
    profile: str,
    temporary: str,
    had: tuple[str, ...],
) -> None:
    """A repair for a time given up because the previous profile was deleted in the box.

    Kept over restarts: nothing is stored that would raise it again. ``had`` are the profiles the
    device may have had then; any other one was chosen since.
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
        data={"mac": mac, "temporary": temporary, "had": ",".join(had)},
    )


@callback
def chosen_gone_issues(
    hass: HomeAssistant,
    entry_id: str,
    hosts: Mapping[str, Host],
    settled: Callable[[str], bool],
) -> list[tuple[str, str]]:
    """The repairs about a gone previous profile of devices that got another one in the box
    meanwhile, each with the temporary profile of then. ``settled`` says whether the list can be
    trusted for a device."""
    found = []
    prefix = f"{ISSUE_GONE}_{entry_id}_"
    for (domain, issue_id), issue in list(ir.async_get(hass).issues.items()):
        if domain != DOMAIN or not issue_id.startswith(prefix) or not issue.data:
            continue
        mac = str(issue.data.get("mac"))
        host = hosts.get(mac)
        if host is None or host.guest or not host.filter_profile or not settled(mac):
            continue
        if host.filter_profile not in str(issue.data.get("had")).split(","):
            found.append((issue_id, str(issue.data.get("temporary"))))
    return found


@callback
def async_delete_gone_issue(hass: HomeAssistant, entry_id: str, mac: str) -> None:
    """Once a profile is chosen for the device again."""
    ir.async_delete_issue(hass, DOMAIN, f"{ISSUE_GONE}_{entry_id}_{mac}")
