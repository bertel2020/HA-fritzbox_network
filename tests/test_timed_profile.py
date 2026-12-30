"""Timed access profiles: what is kept in the store, and the rules of start and end."""

import asyncio
from dataclasses import replace
from datetime import UTC, datetime, timedelta
from unittest.mock import patch
from xml.etree import ElementTree as ET

from fritzconnection.core.exceptions import FritzActionError
from homeassistant.config_entries import ConfigEntryDisabler, ConfigEntryState
from homeassistant.exceptions import HomeAssistantError, ServiceValidationError
from homeassistant.helpers import issue_registry as ir
from homeassistant.util import dt as dt_util
import pytest
from pytest_homeassistant_custom_component.common import async_fire_time_changed
import requests

from custom_components.fritzbox_network.const import CONF_HIDDEN_MACS, DOMAIN
from custom_components.fritzbox_network.models import profile_names
from custom_components.fritzbox_network.timed_block import TimedBlock
from custom_components.fritzbox_network.timed_profile import ProfileTimes, TimedProfile

from .conftest import BOX, LAN, OFFLINE, WLAN

UNTIL = datetime(2026, 12, 30, 18, 30, tzinfo=UTC)
KEY = "fritzbox_network.profile_times.e1"


def _item(mac=WLAN, until=UNTIL):
    return TimedProfile(mac, "filtprof4963", "filtprof1", until)


async def test_put_survives_a_reload(hass, hass_storage):
    times = await ProfileTimes.async_load(hass, "e1")
    item = _item()
    await times.async_put(item)

    assert hass_storage[KEY]["data"] == {
        "times": [
            {
                "mac": WLAN,
                "temporary": "filtprof4963",
                "previous": "filtprof1",
                "until": UNTIL.isoformat(),
            }
        ]
    }
    reloaded = await ProfileTimes.async_load(hass, "e1")
    assert reloaded.get(WLAN) == item
    assert reloaded.all() == [item]


async def test_put_replaces_the_one_of_the_device(hass, hass_storage):
    times = await ProfileTimes.async_load(hass, "e1")
    await times.async_put(_item())
    later = _item(until=UNTIL + timedelta(hours=1))
    await times.async_put(later)

    assert (await ProfileTimes.async_load(hass, "e1")).all() == [later]


async def test_drop_removes(hass, hass_storage):
    times = await ProfileTimes.async_load(hass, "e1")
    await times.async_put(_item())
    await times.async_put(_item(LAN))
    await times.async_drop(WLAN)

    assert times.get(WLAN) is None
    reloaded = await ProfileTimes.async_load(hass, "e1")
    assert reloaded.get(WLAN) is None
    assert reloaded.all() == [_item(LAN)]


async def test_damaged_entries_are_skipped(hass, hass_storage, caplog):
    good = {
        "mac": LAN,
        "temporary": "filtprof4963",
        "previous": "filtprof1",
        "until": UNTIL.isoformat(),
    }
    hass_storage[KEY] = {
        "version": 1,
        "key": KEY,
        "data": {
            "times": [
                {k: v for k, v in good.items() if k != "previous"},
                {**good, "until": "2026-12-30T18:30:00"},
                {**good, "until": "soon"},
                {**good, "temporary": None},
                "nonsense",
                good,
            ]
        },
    }

    times = await ProfileTimes.async_load(hass, "e1")

    assert times.all() == [_item(LAN)]
    assert caplog.text.count("stored timed access profile") == 1


async def _pass_time(hass, freezer, delta):
    freezer.tick(delta)
    async_fire_time_changed(hass, dt_util.utcnow())
    await hass.async_block_till_done()


async def _watched(hass):
    times = await ProfileTimes.async_load(hass, "e1")
    ended = []

    async def _end(mac):
        ended.append(mac)

    times.async_watch(_end)
    return times, ended


async def test_end_is_told_once_at_the_time(hass, hass_storage, freezer):
    times = await ProfileTimes.async_load(hass, "e1")
    await times.async_put(_item(until=dt_util.utcnow() + timedelta(hours=1)))
    ended = []

    async def _end(mac):
        ended.append(mac)

    times.async_watch(_end)
    await _pass_time(hass, freezer, timedelta(minutes=59))
    assert ended == []
    await _pass_time(hass, freezer, timedelta(minutes=2))
    await _pass_time(hass, freezer, timedelta(hours=1))
    assert ended == [WLAN]


async def test_new_end_replaces_the_timer(hass, hass_storage, freezer):
    times, ended = await _watched(hass)
    now = dt_util.utcnow()
    await times.async_put(_item(until=now + timedelta(hours=1)))
    await times.async_put(_item(until=now + timedelta(hours=2)))

    await _pass_time(hass, freezer, timedelta(hours=1, seconds=1))
    assert ended == []
    await _pass_time(hass, freezer, timedelta(hours=1))
    assert ended == [WLAN]


async def test_drop_and_stop_cancel_the_timers(hass, hass_storage, freezer):
    times, ended = await _watched(hass)
    until = dt_util.utcnow() + timedelta(hours=1)
    await times.async_put(_item(until=until))
    await times.async_put(_item(LAN, until=until))
    await times.async_drop(WLAN)

    await _pass_time(hass, freezer, timedelta(hours=1, seconds=1))
    assert ended == [LAN]

    later = dt_util.utcnow() + timedelta(hours=1)
    await times.async_put(_item(until=later))
    times.async_stop()
    await times.async_put(_item(LAN, until=later))
    await _pass_time(hass, freezer, timedelta(hours=1, seconds=1))

    assert ended == [LAN]
    assert len(times.all()) == 2


async def test_no_timer_for_an_end_in_the_past(hass, hass_storage, freezer):
    times, ended = await _watched(hass)
    await times.async_put(_item(until=dt_util.utcnow() - timedelta(minutes=1)))

    await _pass_time(hass, freezer, timedelta(minutes=1))

    assert ended == []


GUEST = "02:00:00:00:00:0d"
TEST = "filtprof4963"


async def _setup(hass, entry, fake_client):
    fake_client.profiles = {
        "filtprof1": "Standard",
        "filtprof2": "Gast",
        "filtprof3": "Kinder",
        TEST: "TEST",
    }
    await hass.config_entries.async_setup(entry.entry_id)
    await hass.async_block_till_done(wait_background_tasks=True)
    return entry.runtime_data


def _sent(fake_client):
    return [call for call in fake_client.calls if call[0] == "profile"]


def _later(hours=1):
    return dt_util.utcnow() + timedelta(hours=hours)


def _raising(error):
    def _set(*args):
        raise error

    return _set


async def _start(coordinator, profile=TEST, until=None, mac=WLAN):
    await coordinator.async_set_profile_until(
        coordinator.data.hosts[mac], profile, until or _later()
    )


async def test_start_remembers_the_listed_profile_and_sets_the_other(hass, fake_client, entry):
    coordinator = await _setup(hass, entry, fake_client)
    host = coordinator.data.hosts[WLAN]
    until = _later()

    await coordinator.async_set_profile_until(host, TEST, until)

    assert _sent(fake_client) == [("profile", host.ip, TEST)]
    assert coordinator.profile_time(WLAN) == TimedProfile(WLAN, TEST, "filtprof1", until)
    assert coordinator.data.hosts[WLAN].filter_profile == TEST


async def test_the_entry_is_stored_before_the_box_is_told(hass, fake_client, entry, hass_storage):
    coordinator = await _setup(hass, entry, fake_client)
    seen = []
    fake_client.set_filter_profile = lambda ip, profile: seen.append(_stored(hass_storage, entry))

    await _start(coordinator)

    assert seen == [[WLAN]]


async def test_a_second_start_keeps_the_original_profile(hass, fake_client, entry):
    coordinator = await _setup(hass, entry, fake_client)
    await _start(coordinator)
    await _start(coordinator, "filtprof3")

    assert coordinator.profile_time(WLAN).previous == "filtprof1"
    assert coordinator.profile_time(WLAN).temporary == "filtprof3"

    until = _later(2)
    await _start(coordinator, "filtprof3", until)

    # the list does not show the change yet, so the one before it stays ours
    kept = TimedProfile(WLAN, "filtprof3", "filtprof1", until, (TEST,))
    assert coordinator.profile_time(WLAN) == kept
    assert [call[2] for call in _sent(fake_client)] == [TEST, "filtprof3"]


async def test_the_original_profile_ends_the_time_at_once(hass, fake_client, entry):
    coordinator = await _setup(hass, entry, fake_client)
    host = coordinator.data.hosts[WLAN]
    await _start(coordinator)

    await _start(coordinator, "filtprof1")

    assert _sent(fake_client)[-1] == ("profile", host.ip, "filtprof1")
    assert coordinator.profile_time(WLAN) is None
    assert coordinator.data.hosts[WLAN].filter_profile == "filtprof1"


async def test_the_present_profile_is_refused(hass, fake_client, entry):
    coordinator = await _setup(hass, entry, fake_client)

    with pytest.raises(ServiceValidationError) as err:
        await _start(coordinator, "filtprof1")

    assert err.value.translation_key == "profile_already_set"
    assert _sent(fake_client) == []
    assert coordinator.profile_time(WLAN) is None


async def test_a_device_without_a_listed_profile_is_refused(hass, fake_client, entry):
    fake_client.hosts = [
        replace(h, filter_profile=None) if h.mac == WLAN else h for h in fake_client.hosts
    ]
    coordinator = await _setup(hass, entry, fake_client)

    with pytest.raises(ServiceValidationError) as err:
        await _start(coordinator)

    assert err.value.translation_key == "profile_time_not_possible"
    assert _sent(fake_client) == []


async def test_an_unknown_profile_is_refused(hass, fake_client, entry):
    coordinator = await _setup(hass, entry, fake_client)

    with pytest.raises(ServiceValidationError) as err:
        await _start(coordinator, "filtprof99")

    assert err.value.translation_key == "unknown_profile"
    assert _sent(fake_client) == []


@pytest.mark.parametrize("mac", [GUEST, BOX])
async def test_guest_and_mesh_node_are_refused(hass, fake_client, entry, mac):
    coordinator = await _setup(hass, entry, fake_client)

    # the box is not among the selected hosts
    host = coordinator.all_hosts[mac]

    assert not coordinator.profile_time_allowed(host)
    with pytest.raises(ServiceValidationError) as err:
        await coordinator.async_set_profile_until(host, TEST, _later())

    assert err.value.translation_key == "profile_time_not_possible"
    assert _sent(fake_client) == []
    assert coordinator.profile_time(mac) is None


async def test_not_offered_without_rights_or_profiles(hass, fake_client, entry):
    coordinator = await _setup(hass, entry, fake_client)
    host = coordinator.data.hosts[WLAN]
    assert coordinator.profile_time_allowed(host)

    coordinator.can_write = False
    assert not coordinator.profile_time_allowed(host)
    coordinator.can_write = True
    coordinator.filter_profiles = {}
    assert not coordinator.profile_time_allowed(host)


async def test_a_device_without_an_address_is_refused(hass, fake_client, entry):
    fake_client.hosts = [replace(h, ip=None) if h.mac == WLAN else h for h in fake_client.hosts]
    coordinator = await _setup(hass, entry, fake_client)

    with pytest.raises(HomeAssistantError) as err:
        await _start(coordinator)

    assert err.value.translation_key == "no_ipv4_address"
    assert coordinator.profile_time(WLAN) is None


@pytest.mark.parametrize(
    ("call", "error"),
    [
        ("set_filter_profile", FritzActionError("refused")),
        ("get_host_ip", OSError("box is away")),
    ],
)
async def test_a_refused_call_forgets_the_entry(hass, fake_client, entry, call, error):
    coordinator = await _setup(hass, entry, fake_client)
    setattr(fake_client, call, _raising(error))

    with pytest.raises(type(error)):
        await _start(coordinator)

    assert coordinator.profile_time(WLAN) is None


async def test_a_call_without_answer_keeps_the_entry(hass, fake_client, entry):
    coordinator = await _setup(hass, entry, fake_client)
    fake_client.set_filter_profile = _raising(requests.Timeout("no answer"))

    with pytest.raises(requests.Timeout):
        await _start(coordinator)

    assert coordinator.profile_time(WLAN).previous == "filtprof1"


async def test_a_failed_change_of_a_running_time_keeps_the_old_one(hass, fake_client, entry):
    coordinator = await _setup(hass, entry, fake_client)
    await _start(coordinator)
    running = coordinator.profile_time(WLAN)
    fake_client.set_filter_profile = _raising(FritzActionError("refused"))

    with pytest.raises(FritzActionError):
        await _start(coordinator, "filtprof3", _later(2))

    assert coordinator.profile_time(WLAN) == running


async def test_back_now(hass, fake_client, entry):
    coordinator = await _setup(hass, entry, fake_client)
    host = coordinator.data.hosts[WLAN]
    await _start(coordinator)

    assert await coordinator.async_end_profile_time(WLAN) == "set"

    assert _sent(fake_client)[-1] == ("profile", host.ip, "filtprof1")
    assert coordinator.profile_time(WLAN) is None
    assert await coordinator.async_end_profile_time(WLAN) == "dropped"


@pytest.mark.parametrize("why", ["unlisted", "contested", "moved", "refused"])
async def test_back_now_that_cannot_write_stays_due(hass, fake_client, entry, why):
    coordinator = await _setup(hass, entry, fake_client)
    await _start(coordinator)
    if why == "unlisted":
        fake_client.hosts = [h for h in fake_client.hosts if h.mac != WLAN]
    elif why == "contested":
        _box_lists(fake_client, LAN, ip=_ip(coordinator), active=True)
    elif why == "moved":
        fake_client.get_host_ip = lambda mac: "192.0.2.99"
    else:
        fake_client.set_filter_profile = _raising(FritzActionError("refused"))
    calls = len(_sent(fake_client))

    assert await coordinator.async_end_profile_time(WLAN) == "pending"

    assert len(_sent(fake_client)) == calls
    assert coordinator.profile_time(WLAN).until <= dt_util.utcnow()


async def test_choosing_a_profile_by_hand_ends_the_time(hass, fake_client, entry):
    coordinator = await _setup(hass, entry, fake_client)
    host = coordinator.data.hosts[WLAN]
    await _start(coordinator)

    await coordinator.async_set_filter_profile(host, "filtprof3")

    assert coordinator.profile_time(WLAN) is None
    assert [call[2] for call in _sent(fake_client)] == [TEST, "filtprof3"]


async def test_a_failed_choice_by_hand_keeps_the_time(hass, fake_client, entry):
    coordinator = await _setup(hass, entry, fake_client)
    host = coordinator.data.hosts[WLAN]
    await _start(coordinator)
    fake_client.set_filter_profile = _raising(FritzActionError("refused"))

    with pytest.raises(FritzActionError):
        await coordinator.async_set_filter_profile(host, "filtprof3")

    assert coordinator.profile_time(WLAN) is not None


async def test_keep_forgets_without_writing(hass, fake_client, entry):
    coordinator = await _setup(hass, entry, fake_client)
    await _start(coordinator)
    calls = list(fake_client.calls)

    await coordinator.async_keep_profile(WLAN)
    await coordinator.async_keep_profile(OFFLINE)

    assert coordinator.profile_time(WLAN) is None
    assert fake_client.calls == calls


async def test_start_and_choice_by_hand_wait_for_the_lock(hass, fake_client, entry):
    coordinator = await _setup(hass, entry, fake_client)
    host = coordinator.data.hosts[WLAN]
    async with coordinator._access_lock:
        tasks = [
            hass.async_create_task(_start(coordinator)),
            hass.async_create_task(coordinator.async_set_filter_profile(host, "filtprof3")),
        ]
        for _ in range(5):
            await asyncio.sleep(0)
        assert _sent(fake_client) == []
    await asyncio.gather(*tasks)

    assert [call[2] for call in _sent(fake_client)] == [TEST, "filtprof3"]
    assert coordinator.profile_time(WLAN) is None


async def test_the_entry_survives_a_reload(hass, fake_client, entry, hass_storage):
    coordinator = await _setup(hass, entry, fake_client)
    await _start(coordinator)
    running = coordinator.profile_time(WLAN)

    await hass.config_entries.async_reload(entry.entry_id)
    await hass.async_block_till_done()

    assert entry.runtime_data is not coordinator
    assert entry.runtime_data.profile_time(WLAN) == running
    assert len(_sent(fake_client)) == 1


def test_profiles_with_the_same_name_get_the_id():
    assert profile_names({"a": "Kids", "b": "Kids", "c": "TEST"}) == {
        "a": "Kids (a)",
        "b": "Kids (b)",
        "c": "TEST",
    }


def _contest_address(fake_client):
    """The offline device keeps the address that an online one carries now."""
    taken = next(h.ip for h in fake_client.hosts if h.mac == LAN)
    fake_client.hosts = [replace(h, ip=taken) if h.mac == OFFLINE else h for h in fake_client.hosts]


async def test_start_on_a_contested_address_writes_nothing(hass, fake_client, entry):
    _contest_address(fake_client)
    coordinator = await _setup(hass, entry, fake_client)

    with pytest.raises(HomeAssistantError) as err:
        await _start(coordinator, mac=OFFLINE)

    assert err.value.translation_key == "ip_changed"
    assert _sent(fake_client) == []
    assert coordinator.profile_time(OFFLINE) is None


async def test_choice_by_hand_on_a_contested_address_writes_nothing(hass, fake_client, entry):
    _contest_address(fake_client)
    coordinator = await _setup(hass, entry, fake_client)

    with pytest.raises(HomeAssistantError) as err:
        await coordinator.async_set_filter_profile(coordinator.data.hosts[OFFLINE], TEST)

    assert err.value.translation_key == "ip_changed"
    assert _sent(fake_client) == []


def _listed(coordinator, profile):
    """What the box and the list of the last poll show for the WLAN device from now on."""
    hosts = coordinator.data.hosts
    hosts[WLAN] = replace(hosts[WLAN], filter_profile=profile)
    _box_lists(coordinator.client, filter_profile=profile)


async def _unanswered(coordinator, fake_client, profile):
    working = fake_client.set_filter_profile
    fake_client.set_filter_profile = _raising(requests.Timeout("no answer"))
    with pytest.raises(requests.Timeout):
        await _start(coordinator, profile)
    fake_client.set_filter_profile = working


async def test_an_unanswered_change_remembers_the_replaced_profile(
    hass, fake_client, entry, hass_storage
):
    coordinator = await _setup(hass, entry, fake_client)
    await _start(coordinator)

    await _unanswered(coordinator, fake_client, "filtprof3")

    item = coordinator.profile_time(WLAN)
    assert (item.temporary, item.replaced, item.previous) == ("filtprof3", (TEST,), "filtprof1")
    reloaded = await ProfileTimes.async_load(hass, entry.entry_id)
    assert reloaded.get(WLAN) == item


async def test_an_unanswered_first_start_replaces_nothing(hass, fake_client, entry):
    coordinator = await _setup(hass, entry, fake_client)

    await _unanswered(coordinator, fake_client, TEST)

    assert coordinator.profile_time(WLAN).replaced == ()


async def test_a_confirmed_change_forgets_the_replaced_profile(hass, fake_client, entry, freezer):
    coordinator = await _setup(hass, entry, fake_client)
    await _start(coordinator)
    await _unanswered(coordinator, fake_client, "filtprof3")

    await _start(coordinator, "filtprof2")

    # the answer alone does not: the list may show the older one for a moment
    assert coordinator.profile_time(WLAN).replaced == (TEST, "filtprof3")
    _box_lists(fake_client, filter_profile="filtprof2")
    await _poll(hass, coordinator, freezer)

    assert coordinator.profile_time(WLAN).replaced == ()
    assert coordinator.profile_time(WLAN).temporary == "filtprof2"


@pytest.mark.parametrize(
    "listed",
    # whatever the list shows: either of the two may have arrived, or arrive later
    [TEST, "filtprof1", "filtprof3"],
)
async def test_two_unanswered_changes_keep_all_own_profiles(hass, fake_client, entry, listed):
    coordinator = await _setup(hass, entry, fake_client)
    await _start(coordinator)
    await _unanswered(coordinator, fake_client, "filtprof3")
    _listed(coordinator, listed)

    await _unanswered(coordinator, fake_client, "filtprof2")

    item = coordinator.profile_time(WLAN)
    assert (item.temporary, item.replaced) == ("filtprof2", (TEST, "filtprof3"))


async def test_going_back_to_the_replaced_profile_is_sent(hass, fake_client, entry):
    coordinator = await _setup(hass, entry, fake_client)
    await _start(coordinator)
    await _unanswered(coordinator, fake_client, "filtprof3")
    _listed(coordinator, TEST)

    # unanswered again: the device has one of the two, neither may be lost
    await _unanswered(coordinator, fake_client, TEST)

    item = coordinator.profile_time(WLAN)
    assert (item.temporary, item.replaced) == (TEST, ("filtprof3",))


async def test_a_listed_change_needs_no_call_and_replaces_nothing(
    hass, fake_client, entry, freezer
):
    coordinator = await _setup(hass, entry, fake_client)
    await _start(coordinator)
    await _unanswered(coordinator, fake_client, "filtprof3")
    # past the time in which what was asked for first is still shown
    freezer.tick(timedelta(seconds=150))
    _listed(coordinator, "filtprof3")
    calls = len(_sent(fake_client))

    await _start(coordinator, "filtprof3", _later(2))

    assert len(_sent(fake_client)) == calls
    assert coordinator.profile_time(WLAN).replaced == ()


async def test_a_refused_change_keeps_what_was_replaced(hass, fake_client, entry):
    coordinator = await _setup(hass, entry, fake_client)
    await _start(coordinator)
    await _unanswered(coordinator, fake_client, "filtprof3")
    running = coordinator.profile_time(WLAN)
    fake_client.set_filter_profile = _raising(FritzActionError("refused"))

    with pytest.raises(FritzActionError):
        await _start(coordinator, "filtprof2")

    assert coordinator.profile_time(WLAN) == running


@pytest.mark.parametrize(
    ("stored", "loaded"),
    [
        ({}, ()),
        ({"replaced": 7}, ()),
        # as stored before there could be several
        ({"replaced": "filtprof3"}, ("filtprof3",)),
        ({"replaced": ["filtprof3", 7, "filtprof2"]}, ("filtprof3", "filtprof2")),
    ],
)
async def test_replaced_of_old_or_damaged_entries(hass, hass_storage, stored, loaded):
    item = {
        "mac": WLAN,
        "temporary": TEST,
        "previous": "filtprof1",
        "until": UNTIL.isoformat(),
        **stored,
    }
    hass_storage[KEY] = {"version": 1, "key": KEY, "data": {"times": [item]}}

    times = await ProfileTimes.async_load(hass, "e1")

    assert times.get(WLAN).replaced == loaded


async def _poll(hass, coordinator, freezer, delta=timedelta(seconds=150)):
    """A poll, by default after the grace time of a change."""
    freezer.tick(delta)
    await coordinator.async_refresh()
    await hass.async_block_till_done()


def _box_lists(fake_client, mac=WLAN, **changes):
    """What the host list of the box says from now on."""
    fake_client.hosts = [replace(h, **changes) if h.mac == mac else h for h in fake_client.hosts]


async def _started(hass, fake_client, entry, hours=1):
    """A running time, which the box lists."""
    coordinator = await _setup(hass, entry, fake_client)
    await _start(coordinator, until=_later(hours))
    _box_lists(fake_client, filter_profile=TEST)
    await coordinator.async_refresh()
    return coordinator


def _issue(hass, entry, key):
    return ir.async_get(hass).async_get_issue(DOMAIN, f"{key}_{entry.entry_id}")


def _gone_issue(hass, entry, mac=WLAN):
    return ir.async_get(hass).async_get_issue(DOMAIN, f"timed_profile_gone_{entry.entry_id}_{mac}")


def _ip(coordinator, mac=WLAN):
    return coordinator.all_hosts[mac].ip


async def test_the_end_sets_the_previous_profile(hass, fake_client, entry, freezer):
    coordinator = await _started(hass, fake_client, entry)

    await _pass_time(hass, freezer, timedelta(hours=1, seconds=1))

    assert _sent(fake_client)[-1] == ("profile", _ip(coordinator), "filtprof1")
    assert len(_sent(fake_client)) == 2
    assert coordinator.profile_time(WLAN) is None


async def test_the_end_uses_the_present_address(hass, fake_client, entry, freezer):
    coordinator = await _started(hass, fake_client, entry)
    _box_lists(fake_client, ip="192.168.178.222")
    await _poll(hass, coordinator, freezer)

    await _pass_time(hass, freezer, timedelta(hours=1))

    assert _sent(fake_client)[-1] == ("profile", "192.168.178.222", "filtprof1")
    assert coordinator.profile_time(WLAN) is None


async def test_a_change_in_the_box_drops_the_entry(hass, fake_client, entry, freezer):
    coordinator = await _started(hass, fake_client, entry)
    _box_lists(fake_client, filter_profile="filtprof3")

    await _poll(hass, coordinator, freezer)

    assert coordinator.profile_time(WLAN) is None
    await _pass_time(hass, freezer, timedelta(hours=1))
    assert len(_sent(fake_client)) == 1


async def test_back_now_after_a_change_in_the_box_writes_nothing(hass, fake_client, entry, freezer):
    coordinator = await _started(hass, fake_client, entry)
    await _poll(hass, coordinator, freezer)
    # a list that no reconciliation has seen yet
    _box_lists(fake_client, filter_profile="filtprof3")

    assert await coordinator.async_end_profile_time(WLAN) == "dropped"

    assert len(_sent(fake_client)) == 1
    assert coordinator.profile_time(WLAN) is None


async def test_a_start_after_a_change_in_the_box_is_a_new_time(hass, fake_client, entry, freezer):
    coordinator = await _started(hass, fake_client, entry)
    await _poll(hass, coordinator, freezer)
    _box_lists(fake_client, filter_profile="filtprof3")

    await _start(coordinator, "filtprof2")

    assert coordinator.profile_time(WLAN).previous == "filtprof3"


async def test_the_grace_keeps_our_own_unlisted_change(hass, fake_client, entry, freezer):
    coordinator = await _setup(hass, entry, fake_client)
    await _start(coordinator)

    await _poll(hass, coordinator, freezer, timedelta(seconds=10))
    assert coordinator.profile_time(WLAN) is not None

    # still the old one after the grace time: somebody set it back in the box
    await _poll(hass, coordinator, freezer)
    assert coordinator.profile_time(WLAN) is None
    assert len(_sent(fake_client)) == 1


async def test_a_third_profile_in_the_grace_waits(hass, fake_client, entry, freezer):
    coordinator = await _started(hass, fake_client, entry)
    # as after a restart: changed in the box meanwhile, and the grace time has just begun
    coordinator._note_profile_sent(WLAN)
    _box_lists(fake_client, filter_profile="filtprof3")
    await _poll(hass, coordinator, freezer, timedelta(seconds=10))

    assert await coordinator.async_end_profile_time(WLAN) == "pending"
    assert len(_sent(fake_client)) == 1
    assert coordinator.profile_time(WLAN) is not None

    await _poll(hass, coordinator, freezer)
    assert coordinator.profile_time(WLAN) is None
    assert len(_sent(fake_client)) == 1


async def test_a_replaced_profile_is_still_ours(hass, fake_client, entry, freezer):
    coordinator = await _started(hass, fake_client, entry)
    await _unanswered(coordinator, fake_client, "filtprof3")

    await _poll(hass, coordinator, freezer)

    assert coordinator.profile_time(WLAN).replaced == (TEST,)
    _box_lists(fake_client, filter_profile="filtprof3")
    await _poll(hass, coordinator, freezer)
    assert coordinator.profile_time(WLAN).replaced == ()
    stored = await ProfileTimes.async_load(hass, entry.entry_id)
    assert stored.get(WLAN).replaced == ()


async def test_a_contested_address_writes_nothing(hass, fake_client, entry, freezer):
    coordinator = await _started(hass, fake_client, entry)
    _box_lists(fake_client, LAN, ip=_ip(coordinator), active=True)
    await _poll(hass, coordinator, freezer)

    await _pass_time(hass, freezer, timedelta(hours=1))
    await _poll(hass, coordinator, freezer)

    assert len(_sent(fake_client)) == 1
    assert coordinator.profile_time_pending(WLAN) is True


async def test_an_unlisted_device_is_pending_then_restored(hass, fake_client, entry, freezer):
    coordinator = await _started(hass, fake_client, entry)
    await _poll(hass, coordinator, freezer)
    device = next(h for h in fake_client.hosts if h.mac == WLAN)
    fake_client.hosts = [h for h in fake_client.hosts if h.mac != WLAN]
    assert coordinator.profile_time_pending(WLAN) is False

    await _poll(hass, coordinator, freezer)
    assert len(_sent(fake_client)) == 1
    await _pass_time(hass, freezer, timedelta(hours=1))

    assert coordinator.profile_time_pending(WLAN) is True
    assert _issue(hass, entry, "timed_profile_overdue") is None
    await _pass_time(hass, freezer, timedelta(minutes=10))
    issue = _issue(hass, entry, "timed_profile_overdue")
    assert issue.translation_placeholders["names"].endswith("(Standard)")
    assert len(_sent(fake_client)) == 1

    fake_client.hosts = [*fake_client.hosts, device]
    await _poll(hass, coordinator, freezer)

    assert _sent(fake_client)[-1] == ("profile", device.ip, "filtprof1")
    assert coordinator.profile_time(WLAN) is None
    assert _issue(hass, entry, "timed_profile_overdue") is None


async def test_overdue_without_polls(hass, fake_client, entry, freezer):
    await _started(hass, fake_client, entry)
    coordinator = entry.runtime_data
    fake_client.set_filter_profile = _raising(FritzActionError("refused"))
    # as after a refused login: no more polls
    coordinator.update_interval = None
    coordinator._async_unsub_refresh()

    await _pass_time(hass, freezer, timedelta(hours=1, seconds=1))
    await _pass_time(hass, freezer, timedelta(minutes=10))

    assert _issue(hass, entry, "timed_profile_overdue") is not None


async def test_a_failed_poll_updates_the_overdue_repair(hass, fake_client, entry, freezer):
    coordinator = await _started(hass, fake_client, entry)
    # no timer: only the poll can raise it
    coordinator.profile_times.async_stop()
    fake_client.get_hosts = _raising(OSError("box is away"))

    await _poll(hass, coordinator, freezer, timedelta(hours=1, minutes=11))

    assert _issue(hass, entry, "timed_profile_overdue") is not None
    assert len(_sent(fake_client)) == 1


async def test_keep_removes_the_overdue_repair(hass, fake_client, entry, freezer):
    coordinator = await _started(hass, fake_client, entry)
    fake_client.hosts = [h for h in fake_client.hosts if h.mac != WLAN]
    await _poll(hass, coordinator, freezer)
    await _pass_time(hass, freezer, timedelta(hours=1, minutes=11))
    assert _issue(hass, entry, "timed_profile_overdue") is not None

    await coordinator.async_keep_profile(WLAN)

    assert _issue(hass, entry, "timed_profile_overdue") is None


@pytest.mark.parametrize("empty", ["hosts", "profiles"])
async def test_empty_lists_change_nothing(hass, fake_client, entry, freezer, empty):
    coordinator = await _started(hass, fake_client, entry)
    await _poll(hass, coordinator, freezer)
    if empty == "hosts":
        fake_client.hosts = []
    else:
        fake_client.profiles = {}
        coordinator.filter_profiles = {}

    await _poll(hass, coordinator, freezer)
    await _pass_time(hass, freezer, timedelta(hours=1))
    await _poll(hass, coordinator, freezer)

    assert len(_sent(fake_client)) == 1
    assert coordinator.profile_time(WLAN) is not None
    assert _gone_issue(hass, entry) is None


@pytest.mark.parametrize("by", ["poll", "timer", "back"])
async def test_a_deleted_previous_profile_is_reported(hass, fake_client, entry, freezer, by):
    coordinator = await _started(hass, fake_client, entry)
    await _poll(hass, coordinator, freezer)
    del fake_client.profiles["filtprof1"]
    coordinator.filter_profiles = dict(fake_client.profiles)

    if by == "poll":
        await _poll(hass, coordinator, freezer)
    elif by == "timer":
        await _pass_time(hass, freezer, timedelta(hours=1))
    else:
        assert await coordinator.async_end_profile_time(WLAN) == "dropped"

    assert len(_sent(fake_client)) == 1
    assert coordinator.profile_time(WLAN) is None
    issue = _gone_issue(hass, entry)
    assert issue.translation_placeholders["profile"] == "Standard"
    assert issue.translation_placeholders["name"] == coordinator.all_hosts[WLAN].name
    assert issue.is_persistent

    await coordinator.async_set_filter_profile(coordinator.data.hosts[WLAN], "filtprof3")
    assert _gone_issue(hass, entry) is None


async def test_a_new_profile_missing_in_the_cached_list_is_not_gone(
    hass, fake_client, entry, freezer
):
    coordinator = await _started(hass, fake_client, entry)
    # created in the box after the list of the profiles was read
    del coordinator.filter_profiles["filtprof1"]

    await _poll(hass, coordinator, freezer)

    assert coordinator.profile_time(WLAN) is not None
    assert _gone_issue(hass, entry) is None


async def test_an_internet_block_stays(hass, fake_client, entry, freezer):
    coordinator = await _started(hass, fake_client, entry)
    _box_lists(fake_client, wan_access=False)
    await _poll(hass, coordinator, freezer)

    await _pass_time(hass, freezer, timedelta(hours=1))

    assert coordinator.profile_time(WLAN) is None
    assert [call for call in fake_client.calls if call[0] == "internet"] == []


async def test_one_failing_device_does_not_stop_the_others(hass, fake_client, entry, freezer):
    coordinator = await _started(hass, fake_client, entry)
    await _start(coordinator, mac=LAN)
    _box_lists(fake_client, LAN, filter_profile=TEST)
    await _poll(hass, coordinator, freezer)
    working = fake_client.get_host_ip

    def _get(mac):
        if mac == WLAN:
            raise RuntimeError("odd answer")
        return working(mac)

    fake_client.get_host_ip = _get

    await _poll(hass, coordinator, freezer, timedelta(hours=2))

    assert coordinator.profile_time(LAN) is None
    assert coordinator.profile_time(WLAN) is not None


async def test_an_end_missed_while_off_is_caught_up(
    hass, fake_client, entry, freezer, hass_storage
):
    coordinator = await _started(hass, fake_client, entry)
    await hass.config_entries.async_unload(entry.entry_id)
    freezer.tick(timedelta(hours=2))

    await hass.config_entries.async_setup(entry.entry_id)
    await hass.async_block_till_done(wait_background_tasks=True)
    coordinator = entry.runtime_data
    await _poll(hass, coordinator, freezer)

    assert _sent(fake_client)[-1][2] == "filtprof1"
    assert coordinator.profile_time(WLAN) is None


async def test_unload_clears_the_overdue_repair(hass, fake_client, entry, freezer):
    coordinator = await _started(hass, fake_client, entry)
    fake_client.hosts = [h for h in fake_client.hosts if h.mac != WLAN]
    await _poll(hass, coordinator, freezer)
    await _pass_time(hass, freezer, timedelta(hours=1, minutes=11))

    await hass.config_entries.async_unload(entry.entry_id)

    assert _issue(hass, entry, "timed_profile_overdue") is None


async def test_a_list_read_within_the_grace_does_not_drop_later(hass, fake_client, entry, freezer):
    coordinator = await _setup(hass, entry, fake_client)
    # the poll of the start reads the list before the box shows the change, and no other follows
    await _start(coordinator)
    _box_lists(fake_client, filter_profile=TEST)
    coordinator.update_interval = None
    coordinator._async_unsub_refresh()

    await _pass_time(hass, freezer, timedelta(hours=1, seconds=1))

    assert _sent(fake_client)[-1][2] == "filtprof1"
    assert coordinator.profile_time(WLAN) is None


async def test_an_earlier_unanswered_change_that_arrived_is_ours(hass, fake_client, entry, freezer):
    coordinator = await _started(hass, fake_client, entry)
    # "Kinder" arrives without an answer, "Gast" does not arrive
    await _unanswered(coordinator, fake_client, "filtprof3")
    _box_lists(fake_client, filter_profile="filtprof3")
    await _unanswered(coordinator, fake_client, "filtprof2")

    await _poll(hass, coordinator, freezer)

    assert coordinator.profile_time(WLAN) is not None
    stored = await ProfileTimes.async_load(hass, entry.entry_id)
    assert stored.get(WLAN) == coordinator.profile_time(WLAN)
    await _pass_time(hass, freezer, timedelta(hours=1))
    assert _sent(fake_client)[-1][2] == "filtprof1"
    assert coordinator.profile_time(WLAN) is None


@pytest.mark.parametrize("refused", [False, True])
async def test_a_new_start_keeps_the_gone_repair(hass, fake_client, entry, freezer, refused):
    coordinator = await _started(hass, fake_client, entry)
    del fake_client.profiles["filtprof1"]
    coordinator.filter_profiles = dict(fake_client.profiles)
    await _poll(hass, coordinator, freezer)
    assert _gone_issue(hass, entry) is not None

    if refused:
        fake_client.set_filter_profile = _raising(FritzActionError("refused"))
        with pytest.raises(FritzActionError):
            await _start(coordinator, "filtprof3")
    else:
        await _start(coordinator, "filtprof3")
        _box_lists(fake_client, filter_profile="filtprof3")
        await _poll(hass, coordinator, freezer)
        await _pass_time(hass, freezer, timedelta(hours=1))
        assert coordinator.profile_time(WLAN) is None

    assert _gone_issue(hass, entry) is not None


async def test_a_device_in_the_guest_wifi_is_left_for_later(hass, fake_client, entry, freezer):
    coordinator = await _started(hass, fake_client, entry)
    _box_lists(fake_client, guest=True, filter_profile="filtprof2")
    await _poll(hass, coordinator, freezer)
    assert coordinator.profile_time(WLAN) is not None

    await _pass_time(hass, freezer, timedelta(hours=1))
    await _poll(hass, coordinator, freezer)

    assert await coordinator.async_end_profile_time(WLAN) == "pending"
    assert len(_sent(fake_client)) == 1
    assert coordinator.profile_time(WLAN) is not None

    _box_lists(fake_client, guest=False, filter_profile=TEST)
    await _poll(hass, coordinator, freezer)

    assert _sent(fake_client)[-1][2] == "filtprof1"
    assert coordinator.profile_time(WLAN) is None


async def test_a_guest_with_the_temporary_profile_gets_no_write(hass, fake_client, entry, freezer):
    coordinator = await _started(hass, fake_client, entry)
    _box_lists(fake_client, guest=True)
    await _poll(hass, coordinator, freezer)

    await _pass_time(hass, freezer, timedelta(hours=1))

    assert len(_sent(fake_client)) == 1
    assert coordinator.profile_time(WLAN) is not None


def _stuck(hass, entry, mac=WLAN):
    return ir.async_get(hass).async_get_issue(DOMAIN, f"timed_profile_stuck_{entry.entry_id}_{mac}")


def _stored(hass_storage, entry):
    data = hass_storage.get(f"fritzbox_network.profile_times.{entry.entry_id}")
    return [item["mac"] for item in data["data"]["times"]] if data else []


async def _disable(hass, entry):
    await hass.config_entries.async_set_disabled_by(entry.entry_id, ConfigEntryDisabler.USER)
    await hass.async_block_till_done()


async def _enable(hass, entry):
    await hass.config_entries.async_set_disabled_by(entry.entry_id, None)
    await hass.async_block_till_done()


async def _remove(hass, entry):
    await hass.config_entries.async_remove(entry.entry_id)
    await hass.async_block_till_done()


@pytest.mark.parametrize("listed", [TEST, "filtprof1"])
async def test_disable_restores(hass, fake_client, entry, hass_storage, listed):
    coordinator = await _started(hass, fake_client, entry)
    ip = _ip(coordinator)
    # "filtprof1": the list may not show the temporary profile yet, or not any more
    _box_lists(fake_client, filter_profile=listed)

    await _disable(hass, entry)

    assert _sent(fake_client)[-1] == ("profile", ip, "filtprof1")
    assert len(_sent(fake_client)) == 2
    assert _stored(hass_storage, entry) == []
    assert _stuck(hass, entry) is None


async def test_disable_restores_from_a_replaced_profile(hass, fake_client, entry, hass_storage):
    await _started(hass, fake_client, entry)
    await _unanswered(entry.runtime_data, fake_client, "filtprof3")

    await _disable(hass, entry)

    assert _sent(fake_client)[-1][2] == "filtprof1"
    assert _stored(hass_storage, entry) == []


async def test_disable_leaves_a_foreign_profile(hass, fake_client, entry, freezer, hass_storage):
    coordinator = await _started(hass, fake_client, entry)
    freezer.tick(timedelta(seconds=150))
    assert coordinator.profile_time(WLAN) is not None
    _box_lists(fake_client, filter_profile="filtprof3")

    await _disable(hass, entry)

    assert len(_sent(fake_client)) == 1
    assert _stored(hass_storage, entry) == []
    assert _stuck(hass, entry) is None


async def test_disable_right_after_a_change_names_a_third_profile(
    hass, fake_client, entry, hass_storage
):
    """A third profile right after a change: nothing is given up."""
    await _started(hass, fake_client, entry)
    await _start(entry.runtime_data, "filtprof2")
    _box_lists(fake_client, filter_profile="filtprof3")

    await _disable(hass, entry)

    assert len(_sent(fake_client)) == 2
    assert _stored(hass_storage, entry) == [WLAN]
    assert _stuck(hass, entry) is not None


@pytest.mark.parametrize("going", [_disable, _remove])
async def test_right_after_a_change_the_older_temporary_profile_is_ours(
    hass, fake_client, entry, hass_storage, going
):
    await _started(hass, fake_client, entry)
    # the box took the change, the list still shows the profile from before it
    await _start(entry.runtime_data, "filtprof2")

    await going(hass, entry)

    assert _sent(fake_client)[-1][2] == "filtprof1"
    assert _stuck(hass, entry) is None


async def test_more_time_right_after_a_change_keeps_the_older_profile_ours(
    hass, fake_client, entry, hass_storage
):
    await _started(hass, fake_client, entry)
    await _start(entry.runtime_data, "filtprof2")
    # "+30 min": the list still shows the profile from before the change
    await _start(entry.runtime_data, "filtprof2", _later(2))

    assert entry.runtime_data.profile_time(WLAN).replaced == (TEST,)
    await _disable(hass, entry)

    assert _sent(fake_client)[-1][2] == "filtprof1"
    assert _stuck(hass, entry) is None


async def test_both_profiles_deleted_is_not_a_choice_in_the_box(hass, fake_client, entry, freezer):
    coordinator = await _started(hass, fake_client, entry)
    await _poll(hass, coordinator, freezer)
    # the box moves the device to its default profile; the cached list is older than that
    del fake_client.profiles["filtprof1"]
    del fake_client.profiles[TEST]
    _box_lists(fake_client, filter_profile="filtprof2")

    await _poll(hass, coordinator, freezer)

    assert coordinator.profile_time(WLAN) is None
    assert _gone_issue(hass, entry) is not None
    await _poll(hass, coordinator, freezer)
    assert _gone_issue(hass, entry) is not None


async def test_the_gone_repair_stays_when_the_box_takes_the_temporary_profile_away(
    hass, fake_client, entry, freezer
):
    coordinator = await _started(hass, fake_client, entry)
    del fake_client.profiles["filtprof1"]
    coordinator.filter_profiles = dict(fake_client.profiles)
    await _poll(hass, coordinator, freezer)
    assert _gone_issue(hass, entry) is not None

    del fake_client.profiles[TEST]
    _box_lists(fake_client, filter_profile="filtprof2")
    await _poll(hass, coordinator, freezer)

    assert _gone_issue(hass, entry) is not None


async def test_removal_leaves_a_foreign_profile(hass, fake_client, entry, hass_storage):
    await _started(hass, fake_client, entry)
    _box_lists(fake_client, filter_profile="filtprof3")

    await _remove(hass, entry)

    assert len(_sent(fake_client)) == 1
    assert _stored(hass_storage, entry) == []
    assert _stuck(hass, entry) is None


async def test_disable_restores_the_profiles_although_lifting_the_blocks_fails(
    hass, fake_client, entry
):
    coordinator = await _started(hass, fake_client, entry)

    with patch.object(coordinator, "async_lift_blocks", side_effect=RuntimeError("odd")):
        await _disable(hass, entry)

    assert _sent(fake_client)[-1][2] == "filtprof1"
    # the failed unload leaves the coordinator running
    coordinator.update_interval = None
    coordinator._async_unsub_refresh()


async def test_no_choice_by_hand_once_unloaded(hass, fake_client, entry):
    coordinator = await _setup(hass, entry, fake_client)
    host = coordinator.data.hosts[WLAN]
    await hass.config_entries.async_unload(entry.entry_id)

    with pytest.raises(HomeAssistantError) as err:
        await coordinator.async_set_filter_profile(host, "filtprof3")

    assert err.value.translation_key == "not_loaded"
    assert _sent(fake_client) == []


async def test_a_profile_chosen_in_the_box_needs_no_gone_repair(hass, fake_client, entry, freezer):
    coordinator = await _started(hass, fake_client, entry)
    await _poll(hass, coordinator, freezer)
    del fake_client.profiles["filtprof1"]
    coordinator.filter_profiles = dict(fake_client.profiles)
    _box_lists(fake_client, filter_profile="filtprof3")

    await _poll(hass, coordinator, freezer)

    assert coordinator.profile_time(WLAN) is None
    assert _gone_issue(hass, entry) is None


@pytest.mark.parametrize("reload", [False, True])
async def test_the_gone_repair_goes_once_a_profile_is_chosen_in_the_box(
    hass, fake_client, entry, freezer, reload
):
    coordinator = await _started(hass, fake_client, entry)
    del fake_client.profiles["filtprof1"]
    coordinator.filter_profiles = dict(fake_client.profiles)
    await _poll(hass, coordinator, freezer)
    if reload:
        await hass.config_entries.async_reload(entry.entry_id)
        await hass.async_block_till_done()
        coordinator = entry.runtime_data
    await _poll(hass, coordinator, freezer)
    # still the temporary one: the repair is needed
    assert _gone_issue(hass, entry) is not None

    _box_lists(fake_client, filter_profile="filtprof3")
    await _poll(hass, coordinator, freezer)

    assert _gone_issue(hass, entry) is None


async def test_the_name_of_a_deleted_previous_profile_survives_a_restart(
    hass, fake_client, entry, freezer
):
    coordinator = await _started(hass, fake_client, entry)
    await hass.config_entries.async_unload(entry.entry_id)
    del fake_client.profiles["filtprof1"]
    await hass.config_entries.async_setup(entry.entry_id)
    await hass.async_block_till_done(wait_background_tasks=True)
    coordinator = entry.runtime_data
    assert coordinator.profile_label("filtprof1") == "Standard"

    await _poll(hass, coordinator, freezer)

    assert _gone_issue(hass, entry).translation_placeholders["profile"] == "Standard"


async def test_removal_names_a_previous_profile_the_box_does_not_have(hass, fake_client, entry):
    coordinator = await _started(hass, fake_client, entry)
    name = coordinator.all_hosts[WLAN].name
    del fake_client.profiles["filtprof1"]

    await _remove(hass, entry)

    assert _stuck(hass, entry).translation_placeholders == {"names": f"{name} (Standard)"}


async def _hidden(hass, fake_client, entry):
    hass.config_entries.async_update_entry(
        entry, options={**entry.options, CONF_HIDDEN_MACS: [WLAN]}
    )
    coordinator = await _setup(hass, entry, fake_client)
    assert WLAN not in coordinator.data.hosts
    return coordinator


async def test_a_hidden_device_starts_from_the_profile_just_chosen(
    hass, fake_client, entry, freezer
):
    coordinator = await _hidden(hass, fake_client, entry)
    await coordinator.async_set_filter_profile(coordinator.all_hosts[WLAN], "filtprof3")
    # the box does not list the choice yet
    await _poll(hass, coordinator, freezer, timedelta(seconds=2))

    await coordinator.async_set_profile_until(coordinator.all_hosts[WLAN], TEST, _later())

    assert coordinator.profile_time(WLAN).previous == "filtprof3"


async def test_a_hidden_device_follows_the_box_once_it_listed_the_choice(
    hass, fake_client, entry, freezer
):
    coordinator = await _hidden(hass, fake_client, entry)
    await coordinator.async_set_filter_profile(coordinator.all_hosts[WLAN], "filtprof3")
    _box_lists(fake_client, filter_profile="filtprof3")
    await _poll(hass, coordinator, freezer, timedelta(seconds=2))
    _box_lists(fake_client, filter_profile="filtprof2")

    await coordinator.async_set_profile_until(coordinator.all_hosts[WLAN], TEST, _later())

    assert coordinator.profile_time(WLAN).previous == "filtprof2"


@pytest.mark.parametrize(
    "why", ["unlisted", "contested", "guest", "moved", "refused", "no_hosts", "no_profiles"]
)
async def test_what_cannot_be_restored_is_named(hass, fake_client, entry, hass_storage, why):
    coordinator = await _started(hass, fake_client, entry)
    name = coordinator.all_hosts[WLAN].name
    ip = _ip(coordinator)
    if why == "unlisted":
        fake_client.hosts = [h for h in fake_client.hosts if h.mac != WLAN]
    elif why == "contested":
        _box_lists(fake_client, LAN, ip=ip, active=True)
    elif why == "guest":
        _box_lists(fake_client, guest=True)
    elif why == "moved":
        fake_client.get_host_ip = lambda mac: "192.0.2.99"
    elif why == "refused":
        fake_client.set_filter_profile = _raising(FritzActionError("refused"))
    elif why == "no_hosts":
        fake_client.hosts = []
    else:
        fake_client.profiles = {}

    await _disable(hass, entry)

    assert len(_sent(fake_client)) == 1
    assert _stored(hass_storage, entry) == [WLAN]
    issue = _stuck(hass, entry)
    assert issue.is_persistent
    # read at the setup: the name of the profile is known even if the box lists none now
    assert issue.translation_placeholders == {"names": f"{name} (Standard)"}


async def test_one_failing_restore_does_not_stop_the_others(hass, fake_client, entry, hass_storage):
    await _started(hass, fake_client, entry)
    await _start(entry.runtime_data, mac=LAN)
    working = fake_client.get_host_ip

    def _get(mac):
        if mac == WLAN:
            raise RuntimeError("odd answer")
        return working(mac)

    fake_client.get_host_ip = _get

    await _disable(hass, entry)

    assert _stored(hass_storage, entry) == [WLAN]
    assert _stuck(hass, entry) is not None
    assert _stuck(hass, entry, LAN) is None


async def test_disable_with_a_deleted_previous_profile(hass, fake_client, entry, hass_storage):
    await _started(hass, fake_client, entry)
    del fake_client.profiles["filtprof1"]

    await _disable(hass, entry)

    assert len(_sent(fake_client)) == 1
    assert _stored(hass_storage, entry) == []
    assert _stuck(hass, entry) is not None

    # the repair stays when the integration goes: nothing else tells about the device
    await _remove(hass, entry)
    assert _stuck(hass, entry) is not None


@pytest.mark.parametrize("by", ["enable", "keep", "choice", "end"])
async def test_the_stuck_repair_goes_with_what_settles_it(hass, fake_client, entry, freezer, by):
    await _started(hass, fake_client, entry)
    working = fake_client.set_filter_profile
    fake_client.set_filter_profile = _raising(FritzActionError("refused"))
    await _disable(hass, entry)
    assert _stuck(hass, entry) is not None
    fake_client.set_filter_profile = working

    # the integration looks after the entry again
    await _enable(hass, entry)
    assert _stuck(hass, entry) is None
    if by == "enable":
        return

    # as left behind for a device whose entry is settled now
    coordinator = entry.runtime_data
    ir.async_create_issue(
        hass,
        DOMAIN,
        f"timed_profile_stuck_{entry.entry_id}_{WLAN}",
        is_fixable=False,
        severity=ir.IssueSeverity.WARNING,
        translation_key="timed_profile_stuck",
    )
    if by == "keep":
        await coordinator.async_keep_profile(WLAN)
    elif by == "choice":
        await coordinator.async_set_filter_profile(coordinator.data.hosts[WLAN], "filtprof3")
    else:
        assert await coordinator.async_end_profile_time(WLAN) == "set"

    assert _stuck(hass, entry) is None


async def test_remove_restores_and_deletes_the_store(
    hass, fake_client, entry, freezer, hass_storage
):
    coordinator = await _started(hass, fake_client, entry)
    ip = _ip(coordinator)
    await _start(coordinator, mac=LAN)
    # given up earlier: the device may still have the temporary profile, only this names it
    ir.async_create_issue(
        hass,
        DOMAIN,
        f"timed_profile_gone_{entry.entry_id}_{OFFLINE}",
        is_fixable=False,
        is_persistent=True,
        severity=ir.IssueSeverity.WARNING,
        translation_key="timed_profile_gone",
    )

    await _remove(hass, entry)

    assert ("profile", ip, "filtprof1") in _sent(fake_client)
    assert len(_sent(fake_client)) == 4
    assert f"fritzbox_network.profile_times.{entry.entry_id}" not in hass_storage
    gone = f"timed_profile_gone_{entry.entry_id}_{OFFLINE}"
    assert [i[1] for i in ir.async_get(hass).issues if i[1].startswith("timed_profile")] == [gone]
    assert ir.async_get(hass).async_get_issue(DOMAIN, gone).is_persistent


@pytest.mark.parametrize("call", ["connect", "get_hosts", "set_filter_profile"])
async def test_what_cannot_be_restored_at_removal_is_named(
    hass, fake_client, entry, hass_storage, call
):
    coordinator = await _started(hass, fake_client, entry)
    name = coordinator.all_hosts[WLAN].name
    setattr(fake_client, call, _raising(OSError("box is away")))

    await _remove(hass, entry)

    assert f"fritzbox_network.profile_times.{entry.entry_id}" not in hass_storage
    issue = _stuck(hass, entry)
    assert issue.is_persistent
    # also without the box: the name of the profile is stored with the time
    assert issue.translation_placeholders == {"names": f"{name} (Standard)"}


@pytest.mark.parametrize("failing", ["blocks", "profiles"])
async def test_blocks_and_profiles_do_not_stop_each_other_at_removal(
    hass, fake_client, entry, failing
):
    coordinator = await _started(hass, fake_client, entry)
    await coordinator.blocks.async_put(TimedBlock(LAN, _ip(coordinator, LAN), _later()))
    fake_client.calls.clear()
    target = "async_lift_all" if failing == "blocks" else "async_restore_all"

    with patch(f"custom_components.fritzbox_network.{target}", side_effect=RuntimeError("odd")):
        await _remove(hass, entry)

    other = "profile" if failing == "blocks" else "internet"
    assert [call[0] for call in fake_client.calls if call[0] in ("profile", "internet")] == [other]


@pytest.mark.parametrize("call", ["connect", "get_hosts"])
async def test_a_failed_setup_names_open_devices(hass, hass_storage, fake_client, entry, call):
    item = {
        "mac": WLAN,
        "temporary": TEST,
        "previous": "filtprof1",
        "until": _later().isoformat(),
    }
    key = f"fritzbox_network.profile_times.{entry.entry_id}"
    hass_storage[key] = {"version": 1, "key": key, "data": {"times": [item]}}
    working = getattr(fake_client, call)
    setattr(fake_client, call, _raising(OSError("box is away")))

    assert not await hass.config_entries.async_setup(entry.entry_id)
    await hass.async_block_till_done(wait_background_tasks=True)

    issue = _issue(hass, entry, "timed_profile_unconnected")
    assert issue.is_persistent
    assert issue.translation_placeholders == {"names": WLAN}
    assert _issue(hass, entry, "timed_block_unconnected") is None

    setattr(fake_client, call, working)
    await _disable(hass, entry)
    await _enable(hass, entry)
    assert _issue(hass, entry, "timed_profile_unconnected") is None


async def test_removing_a_never_connected_entry_drops_the_unconnected_repair(
    hass, hass_storage, fake_client, entry
):
    item = {
        "mac": WLAN,
        "temporary": TEST,
        "previous": "filtprof1",
        "until": _later().isoformat(),
    }
    key = f"fritzbox_network.profile_times.{entry.entry_id}"
    hass_storage[key] = {"version": 1, "key": key, "data": {"times": [item]}}
    fake_client.connect = _raising(OSError("box is away"))
    assert not await hass.config_entries.async_setup(entry.entry_id)
    await hass.async_block_till_done(wait_background_tasks=True)

    await _remove(hass, entry)

    assert _issue(hass, entry, "timed_profile_unconnected") is None
    assert _stuck(hass, entry) is not None


async def test_a_restore_at_disable_settles_an_earlier_stuck_repair(hass, fake_client, entry):
    await _started(hass, fake_client, entry)
    # as left by an earlier disable whose entry was given up
    ir.async_create_issue(
        hass,
        DOMAIN,
        f"timed_profile_stuck_{entry.entry_id}_{WLAN}",
        is_fixable=False,
        is_persistent=True,
        severity=ir.IssueSeverity.WARNING,
        translation_key="timed_profile_stuck",
    )

    await _disable(hass, entry)

    assert _stuck(hass, entry) is None


@pytest.mark.parametrize("action", ["start", "back", "keep"])
async def test_nothing_happens_once_the_entry_unloads_while_waiting(
    hass, fake_client, entry, action
):
    coordinator = await _setup(hass, entry, fake_client)
    if action != "start":
        await _start(coordinator)
    running, calls = coordinator.profile_time(WLAN), len(_sent(fake_client))
    call = {
        "start": lambda: _start(coordinator),
        "back": lambda: coordinator.async_end_profile_time(WLAN),
        "keep": lambda: coordinator.async_keep_profile(WLAN),
    }[action]

    async with coordinator._access_lock:
        task = hass.async_create_task(call())
        for _ in range(5):
            await asyncio.sleep(0)
        entry.mock_state(hass, ConfigEntryState.UNLOAD_IN_PROGRESS)
    with pytest.raises(HomeAssistantError) as err:
        await task
    entry.mock_state(hass, ConfigEntryState.LOADED)

    assert err.value.translation_key == "not_loaded"
    assert coordinator.profile_time(WLAN) == running
    assert len(_sent(fake_client)) == calls


@pytest.mark.parametrize("action", ["start", "back", "keep"])
async def test_the_coordinator_of_before_a_reload_writes_nothing(hass, fake_client, entry, action):
    old = await _setup(hass, entry, fake_client)
    await _start(old)
    await hass.config_entries.async_reload(entry.entry_id)
    await hass.async_block_till_done()
    running, calls = entry.runtime_data.profile_time(WLAN), len(_sent(fake_client))
    call = {
        "start": lambda: _start(old, "filtprof3"),
        "back": lambda: old.async_end_profile_time(WLAN),
        "keep": lambda: old.async_keep_profile(WLAN),
    }[action]

    with pytest.raises(HomeAssistantError) as err:
        await call()

    assert err.value.translation_key == "not_loaded"
    assert len(_sent(fake_client)) == calls
    reloaded = await ProfileTimes.async_load(hass, entry.entry_id)
    assert reloaded.get(WLAN) == running


# The list of the last poll is old by the time something is written: it is read anew


async def _run_out(hass, coordinator, freezer, how):
    """End the time: by its timer, without a poll in between, or with "back now"."""
    if how == "timer":
        coordinator.update_interval = None
        coordinator._async_unsub_refresh()
        await _pass_time(hass, freezer, timedelta(hours=1, seconds=1))
    else:
        await coordinator.async_end_profile_time(WLAN)


@pytest.mark.parametrize("how", ["timer", "back"])
async def test_a_change_in_the_box_since_the_poll_is_not_overwritten(
    hass, fake_client, entry, freezer, how
):
    coordinator = await _started(hass, fake_client, entry)
    await _poll(hass, coordinator, freezer)
    _box_lists(fake_client, filter_profile="filtprof3")

    await _run_out(hass, coordinator, freezer, how)

    assert len(_sent(fake_client)) == 1
    assert coordinator.profile_time(WLAN) is None


@pytest.mark.parametrize("how", ["timer", "back"])
async def test_an_address_taken_since_the_poll_gets_no_write(
    hass, fake_client, entry, freezer, how
):
    coordinator = await _started(hass, fake_client, entry)
    _box_lists(fake_client, active=False)
    await _poll(hass, coordinator, freezer)
    # the device is off and keeps the address in the list; another one has it now
    _box_lists(fake_client, LAN, ip=_ip(coordinator), active=True)

    await _run_out(hass, coordinator, freezer, how)

    assert len(_sent(fake_client)) == 1
    assert coordinator.profile_time_pending(WLAN) is True


@pytest.mark.parametrize("how", ["timer", "back"])
async def test_a_list_that_cannot_be_read_writes_nothing(hass, fake_client, entry, freezer, how):
    coordinator = await _started(hass, fake_client, entry)
    await _poll(hass, coordinator, freezer)
    fake_client.get_hosts = _raising(OSError("box is away"))

    await _run_out(hass, coordinator, freezer, how)

    assert len(_sent(fake_client)) == 1
    assert coordinator.profile_time_pending(WLAN) is True


async def test_missing_profiles_are_read_when_a_time_is_due(hass, fake_client, entry):
    coordinator = await _started(hass, fake_client, entry)
    # as after a start at which they could not be read
    coordinator.filter_profiles = {}

    assert await coordinator.async_end_profile_time(WLAN) == "set"

    assert _sent(fake_client)[-1][2] == "filtprof1"


async def test_a_start_remembers_what_the_box_lists_now(hass, fake_client, entry):
    coordinator = await _setup(hass, entry, fake_client)
    _box_lists(fake_client, filter_profile="filtprof3")

    await _start(coordinator)

    assert coordinator.profile_time(WLAN).previous == "filtprof3"


async def test_a_start_right_after_a_choice_remembers_the_choice(hass, fake_client, entry):
    coordinator = await _setup(hass, entry, fake_client)
    # the box does not list it yet
    await coordinator.async_set_filter_profile(coordinator.data.hosts[WLAN], "filtprof3")

    await _start(coordinator)

    assert coordinator.profile_time(WLAN).previous == "filtprof3"


async def test_a_start_without_a_current_list_is_refused(hass, fake_client, entry):
    coordinator = await _setup(hass, entry, fake_client)
    fake_client.get_hosts = _raising(OSError("box is away"))

    with pytest.raises(OSError):
        await _start(coordinator)

    assert _sent(fake_client) == []
    assert coordinator.profile_time(WLAN) is None


# What "back now" answers


@pytest.mark.parametrize(
    ("why", "answer"),
    [
        ("nothing", "set"),
        ("already", "set"),
        ("changed", "dropped"),
        ("deleted", "dropped"),
        ("unlisted", "pending"),
        ("refused", "pending"),
    ],
)
async def test_back_now_says_what_happened(hass, fake_client, entry, freezer, why, answer):
    coordinator = await _started(hass, fake_client, entry)
    await _poll(hass, coordinator, freezer)
    if why == "already":
        _box_lists(fake_client, filter_profile="filtprof1")
    elif why == "changed":
        _box_lists(fake_client, filter_profile="filtprof3")
    elif why == "deleted":
        del fake_client.profiles["filtprof1"]
        coordinator.filter_profiles = dict(fake_client.profiles)
    elif why == "unlisted":
        fake_client.hosts = [h for h in fake_client.hosts if h.mac != WLAN]
    elif why == "refused":
        fake_client.set_filter_profile = _raising(FritzActionError("refused"))

    assert await coordinator.async_end_profile_time(WLAN) == answer


async def test_back_now_without_a_time_is_dropped(hass, fake_client, entry):
    coordinator = await _setup(hass, entry, fake_client)

    assert await coordinator.async_end_profile_time(WLAN) == "dropped"


@pytest.mark.parametrize("error", [OSError("box is away"), ET.ParseError("odd answer")])
async def test_going_back_by_a_start_without_a_list_stays_due(hass, fake_client, entry, error):
    coordinator = await _started(hass, fake_client, entry)
    fake_client.get_hosts = _raising(error)

    await _start(coordinator, "filtprof1")

    assert len(_sent(fake_client)) == 1
    assert coordinator.profile_time_pending(WLAN) is True


@pytest.mark.parametrize("error", [ET.ParseError("odd"), ValueError("odd"), KeyError("odd")])
async def test_an_odd_list_at_a_start_is_a_translated_error(hass, fake_client, entry, error):
    coordinator = await _setup(hass, entry, fake_client)
    fake_client.get_hosts = _raising(error)

    with pytest.raises(HomeAssistantError) as err:
        await _start(coordinator)

    assert err.value.translation_key == "action_failed"
    assert _sent(fake_client) == []
    assert coordinator.profile_time(WLAN) is None
