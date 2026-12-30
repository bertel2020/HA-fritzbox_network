"""Timed access profiles: what is kept in the store."""

from datetime import UTC, datetime, timedelta

from homeassistant.util import dt as dt_util
from pytest_homeassistant_custom_component.common import async_fire_time_changed

from custom_components.fritzbox_network.timed_profile import ProfileTimes, TimedProfile

from .conftest import LAN, WLAN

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
    times.async_stop()
    await times.async_put(_item(until=until))

    await _pass_time(hass, freezer, timedelta(hours=1, seconds=1))

    assert ended == []
    assert len(times.all()) == 2


async def test_no_timer_for_an_end_in_the_past(hass, hass_storage, freezer):
    times, ended = await _watched(hass)
    await times.async_put(_item(until=dt_util.utcnow() - timedelta(minutes=1)))

    await _pass_time(hass, freezer, timedelta(minutes=1))

    assert ended == []
