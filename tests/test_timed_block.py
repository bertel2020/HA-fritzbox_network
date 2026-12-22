"""Timed internet blocks: what is kept in the store."""

import asyncio
from dataclasses import replace
from datetime import UTC, datetime, timedelta
import threading
import time
from unittest.mock import patch

from homeassistant.exceptions import HomeAssistantError
from homeassistant.util import dt as dt_util
import pytest
from pytest_homeassistant_custom_component.common import async_fire_time_changed

from custom_components.fritzbox_network.timed_block import TimedBlock, TimedBlocks

from .conftest import LAN, WLAN

UNTIL = datetime(2026, 12, 23, 7, 0, tzinfo=UTC)


async def test_put_survives_a_reload_of_the_store(hass, hass_storage):
    blocks = await TimedBlocks.async_load(hass, "entry1")
    block = TimedBlock(WLAN, "192.168.178.30", UNTIL, ("192.168.178.29",))
    await blocks.async_put(block)

    assert "fritzbox_network.blocks.entry1" in hass_storage
    reloaded = await TimedBlocks.async_load(hass, "entry1")
    assert reloaded.get(WLAN) == block
    assert reloaded.all() == [block]


async def test_drop_removes(hass, hass_storage):
    blocks = await TimedBlocks.async_load(hass, "entry1")
    await blocks.async_put(TimedBlock(WLAN, "192.168.178.30", UNTIL))
    await blocks.async_put(TimedBlock(LAN, "192.168.178.31", UNTIL))
    await blocks.async_drop(WLAN)

    assert blocks.get(WLAN) is None
    reloaded = await TimedBlocks.async_load(hass, "entry1")
    assert [b.mac for b in reloaded.all()] == [LAN]


async def test_damaged_store_loads_what_is_readable(hass, hass_storage):
    good = {"mac": LAN, "ip": "192.168.178.31", "until": UNTIL.isoformat(), "old_ips": []}
    hass_storage["fritzbox_network.blocks.entry1"] = {
        "version": 1,
        "key": "fritzbox_network.blocks.entry1",
        "data": {
            "blocks": [
                {"mac": WLAN, "ip": "192.168.178.30"},
                {"mac": WLAN, "ip": "192.168.178.30", "until": "soon"},
                {"mac": WLAN, "ip": "192.168.178.30", "until": "2026-12-23T07:00:00"},
                "nonsense",
                good,
            ]
        },
    }

    blocks = await TimedBlocks.async_load(hass, "entry1")

    assert blocks.all() == [TimedBlock(LAN, "192.168.178.31", UNTIL)]


async def test_removing_the_entry_deletes_the_store(hass, hass_storage, fake_client, entry):
    blocks = await TimedBlocks.async_load(hass, entry.entry_id)
    await blocks.async_put(TimedBlock(WLAN, "192.168.178.30", UNTIL))
    key = f"fritzbox_network.blocks.{entry.entry_id}"
    assert key in hass_storage

    await hass.config_entries.async_remove(entry.entry_id)
    await hass.async_block_till_done()

    assert key not in hass_storage


async def _setup(hass, entry):
    await hass.config_entries.async_setup(entry.entry_id)
    await hass.async_block_till_done()
    return entry.runtime_data


def _set_access(fake_client, mac, allowed):
    """What the host list of the box says from now on."""
    fake_client.hosts = [
        replace(h, wan_access=allowed) if h.mac == mac else h for h in fake_client.hosts
    ]


def _box_follows(fake_client, slow=None):
    """A box whose host list shows what was switched; ``slow`` delays the call with that value."""
    record = fake_client.set_internet_access

    def _set(ip, allowed):
        if allowed is slow:
            time.sleep(0.05)
        record(ip, allowed)
        _set_access(fake_client, next(h.mac for h in fake_client.hosts if h.ip == ip), allowed)

    fake_client.set_internet_access = _set


def _switched(fake_client):
    return [call for call in fake_client.calls if call[0] == "internet"]


async def _pass_time(hass, freezer, delta):
    freezer.tick(delta)
    async_fire_time_changed(hass, dt_util.utcnow())
    await hass.async_block_till_done()


async def _poll(hass, coordinator, freezer):
    freezer.tick(timedelta(seconds=30))
    await coordinator.async_refresh()
    await hass.async_block_till_done()


def _switch_id(hass, mac):
    return f"switch.fritz_{mac.replace(':', '')}_internet_access"


async def test_block_until_blocks_and_releases_at_the_end(hass, fake_client, entry, freezer):
    coordinator = await _setup(hass, entry)
    host = coordinator.data.hosts[WLAN]
    until = dt_util.utcnow() + timedelta(hours=1)

    assert await coordinator.async_block_until(host, until) is True
    _set_access(fake_client, WLAN, False)
    await _poll(hass, coordinator, freezer)

    assert _switched(fake_client) == [("internet", host.ip, False)]
    assert coordinator.blocked_until(WLAN) == until

    await _pass_time(hass, freezer, timedelta(hours=1, seconds=1))

    assert _switched(fake_client)[-1] == ("internet", host.ip, True)
    # the box still lists it as blocked
    assert coordinator.blocked_until(WLAN) is not None

    _set_access(fake_client, WLAN, True)
    await _poll(hass, coordinator, freezer)

    assert coordinator.blocked_until(WLAN) is None


async def test_an_override_does_not_count_as_free(hass, fake_client, entry, freezer):
    coordinator = await _setup(hass, entry)
    host = coordinator.data.hosts[WLAN]
    await coordinator.async_block_until(host, dt_util.utcnow() + timedelta(hours=1))
    _set_access(fake_client, WLAN, False)

    await _pass_time(hass, freezer, timedelta(hours=1, seconds=1))
    await _poll(hass, coordinator, freezer)

    # shown as free because it was just asked for, but the box says blocked
    assert coordinator.data.hosts[WLAN].wan_access is True
    assert coordinator.blocked_until(WLAN) is not None


async def test_release_is_not_repeated_before_the_box_was_read_again(
    hass, fake_client, entry, freezer
):
    coordinator = await _setup(hass, entry)
    host = coordinator.data.hosts[WLAN]
    await coordinator.async_block_until(host, dt_util.utcnow() + timedelta(hours=1))
    _set_access(fake_client, WLAN, False)
    await _pass_time(hass, freezer, timedelta(hours=1, seconds=1))
    sent = _switched(fake_client)
    assert sent[-1] == ("internet", host.ip, True)

    # as after a poll that was running while the release was sent: what it read says nothing
    await coordinator.async_reconcile_blocks()

    assert _switched(fake_client) == sent


async def test_block_is_stored_before_the_box_is_asked(
    hass, hass_storage, fake_client, entry, freezer
):
    coordinator = await _setup(hass, entry)
    seen = []

    def _set(ip, allowed):
        stored = hass_storage.get(f"fritzbox_network.blocks.{entry.entry_id}")
        seen.append([b["mac"] for b in stored["data"]["blocks"]] if stored else [])

    fake_client.set_internet_access = _set
    await coordinator.async_block_until(
        coordinator.data.hosts[WLAN], dt_util.utcnow() + timedelta(hours=1)
    )

    assert seen == [[WLAN]]


async def test_failed_block_leaves_nothing_behind(hass, fake_client, entry, freezer):
    coordinator = await _setup(hass, entry)

    def _set(ip, allowed):
        raise OSError("box is away")

    fake_client.set_internet_access = _set
    with pytest.raises(OSError):
        await coordinator.async_block_until(
            coordinator.data.hosts[WLAN], dt_util.utcnow() + timedelta(hours=1)
        )

    assert coordinator.blocked_until(WLAN) is None
    assert coordinator.blocks.all() == []


async def test_failed_new_end_keeps_the_old_one(hass, fake_client, entry, freezer):
    _box_follows(fake_client)
    coordinator = await _setup(hass, entry)
    host = coordinator.data.hosts[WLAN]
    first = dt_util.utcnow() + timedelta(hours=1)
    await coordinator.async_block_until(host, first)
    working = fake_client.set_internet_access

    def _set(ip, allowed):
        raise OSError("box is away")

    fake_client.set_internet_access = _set
    with pytest.raises(OSError):
        await coordinator.async_block_until(host, first + timedelta(hours=1))
    assert coordinator.blocked_until(WLAN) == first

    fake_client.set_internet_access = working
    await _pass_time(hass, freezer, timedelta(hours=1, seconds=1))
    assert _switched(fake_client)[-1] == ("internet", host.ip, True)


async def test_failed_release_keeps_the_block_and_tries_again(hass, fake_client, entry, freezer):
    _box_follows(fake_client)
    coordinator = await _setup(hass, entry)
    host = coordinator.data.hosts[WLAN]
    await coordinator.async_block_until(host, dt_util.utcnow() + timedelta(hours=1))
    working = fake_client.set_internet_access

    def _set(ip, allowed):
        raise OSError("box is away")

    fake_client.set_internet_access = _set
    await _pass_time(hass, freezer, timedelta(hours=1, seconds=1))
    assert coordinator.blocked_until(WLAN) is not None

    fake_client.set_internet_access = working
    await _poll(hass, coordinator, freezer)
    await _poll(hass, coordinator, freezer)

    assert _switched(fake_client)[-1] == ("internet", host.ip, True)
    assert coordinator.blocked_until(WLAN) is None


async def test_permanent_block_is_left_alone(hass, fake_client, entry):
    _set_access(fake_client, WLAN, False)
    coordinator = await _setup(hass, entry)

    result = await coordinator.async_block_until(
        coordinator.data.hosts[WLAN], dt_util.utcnow() + timedelta(hours=1)
    )

    assert result is False
    assert _switched(fake_client) == []
    assert coordinator.blocked_until(WLAN) is None


async def test_block_of_a_device_without_address_is_refused(hass, fake_client, entry):
    coordinator = await _setup(hass, entry)
    host = replace(coordinator.data.hosts[WLAN], ip=None)
    coordinator.data.hosts[WLAN] = host

    with pytest.raises(HomeAssistantError) as err:
        await coordinator.async_block_until(host, dt_util.utcnow() + timedelta(hours=1))

    assert err.value.translation_key == "no_ipv4_address"
    assert coordinator.blocks.all() == []


async def test_second_block_replaces_the_end(hass, fake_client, entry, freezer):
    _box_follows(fake_client)
    coordinator = await _setup(hass, entry)
    host = coordinator.data.hosts[WLAN]
    now = dt_util.utcnow()
    await coordinator.async_block_until(host, now + timedelta(hours=1))

    assert await coordinator.async_block_until(host, now + timedelta(hours=2)) is True
    assert coordinator.blocked_until(WLAN) == now + timedelta(hours=2)

    await _pass_time(hass, freezer, timedelta(hours=1, seconds=1))
    assert ("internet", host.ip, True) not in _switched(fake_client)

    await _pass_time(hass, freezer, timedelta(hours=1))
    assert _switched(fake_client)[-1] == ("internet", host.ip, True)


@pytest.mark.parametrize("release_last", [True, False])
async def test_concurrent_block_and_release_keep_the_last_request(
    hass, fake_client, entry, release_last
):
    # the request made first is the slow one: without waiting its turn it would win
    _box_follows(fake_client, slow=not release_last)
    coordinator = await _setup(hass, entry)
    host = coordinator.data.hosts[WLAN]
    until = dt_util.utcnow() + timedelta(hours=1)
    if not release_last:
        await coordinator.async_block_until(host, until)
    requests = [coordinator.async_block_until(host, until), coordinator.async_release(WLAN)]

    await asyncio.gather(*(requests if release_last else reversed(requests)))
    switched = _switched(fake_client)
    await hass.async_block_till_done()

    blocked, freed = ("internet", host.ip, False), ("internet", host.ip, True)
    assert switched == ([blocked, freed] if release_last else [blocked, freed, blocked])
    box = next(h for h in fake_client.hosts if h.mac == WLAN)
    assert box.wan_access is release_last
    if not release_last:
        assert coordinator.blocked_until(WLAN) == until


async def test_switch_on_ends_the_timed_block(hass, fake_client, entry, freezer):
    _box_follows(fake_client)
    coordinator = await _setup(hass, entry)
    host = coordinator.data.hosts[WLAN]
    await coordinator.async_block_until(host, dt_util.utcnow() + timedelta(hours=1))

    await hass.services.async_call(
        "switch", "turn_on", {"entity_id": _switch_id(hass, WLAN)}, blocking=True
    )
    await hass.async_block_till_done()
    assert coordinator.blocked_until(WLAN) is None

    await _pass_time(hass, freezer, timedelta(hours=1, seconds=1))
    assert _switched(fake_client) == [
        ("internet", host.ip, False),
        ("internet", host.ip, True),
    ]


async def test_switch_off_makes_it_permanent(hass, fake_client, entry, freezer):
    _box_follows(fake_client)
    coordinator = await _setup(hass, entry)
    host = coordinator.data.hosts[WLAN]
    await coordinator.async_block_until(host, dt_util.utcnow() + timedelta(hours=1))

    await hass.services.async_call(
        "switch", "turn_off", {"entity_id": _switch_id(hass, WLAN)}, blocking=True
    )
    await hass.async_block_till_done()
    assert coordinator.blocked_until(WLAN) is None

    await _pass_time(hass, freezer, timedelta(hours=1, seconds=1))
    assert ("internet", host.ip, True) not in _switched(fake_client)


async def _cancel_once(task, reached):
    """Cancel the caller of a request as soon as it got to ``reached``.

    No sleeping: with a frozen clock the event loop would never wake up.
    """
    await reached
    task.cancel()
    with pytest.raises(asyncio.CancelledError):
        await task


async def _timed_block(hass, fake_client, entry):
    _box_follows(fake_client)
    coordinator = await _setup(hass, entry)
    host = coordinator.data.hosts[WLAN]
    await coordinator.async_block_until(host, dt_util.utcnow() + timedelta(hours=1))
    await hass.async_block_till_done()
    return coordinator, host


async def test_cancel_during_the_poll_after_switch_off_stays_permanent(
    hass, fake_client, entry, freezer
):
    coordinator, host = await _timed_block(hass, fake_client, entry)
    polling = asyncio.Event()

    async def _refresh():
        polling.set()
        await asyncio.Event().wait()

    with patch.object(coordinator, "async_request_refresh", _refresh):
        task = asyncio.create_task(coordinator.async_set_internet_access(host, False))
        await _cancel_once(task, polling.wait())

    assert coordinator.blocked_until(WLAN) is None
    await _pass_time(hass, freezer, timedelta(hours=1, seconds=1))
    assert ("internet", host.ip, True) not in _switched(fake_client)


async def test_cancel_during_the_box_call_of_switch_off_stays_permanent(
    hass, fake_client, entry, freezer
):
    coordinator, host = await _timed_block(hass, fake_client, entry)
    called, answer = threading.Event(), threading.Event()
    record = fake_client.set_internet_access

    def _set(ip, allowed):
        called.set()
        answer.wait(5)
        record(ip, allowed)

    fake_client.set_internet_access = _set
    task = asyncio.create_task(coordinator.async_set_internet_access(host, False))
    await _cancel_once(task, hass.async_add_executor_job(called.wait, 5))
    answer.set()
    await hass.async_block_till_done()

    assert coordinator.blocked_until(WLAN) is None
    await _pass_time(hass, freezer, timedelta(hours=1, seconds=1))
    assert ("internet", host.ip, True) not in _switched(fake_client)


async def test_cancel_during_the_save_of_switch_off_still_stores_it(
    hass, hass_storage, fake_client, entry, freezer
):
    coordinator, host = await _timed_block(hass, fake_client, entry)
    saving, finish = asyncio.Event(), asyncio.Event()
    save = coordinator.blocks._async_save

    async def _save():
        saving.set()
        await finish.wait()
        await save()

    with patch.object(coordinator.blocks, "_async_save", _save):
        task = asyncio.create_task(coordinator.async_set_internet_access(host, False))
        await _cancel_once(task, saving.wait())
        finish.set()
        await hass.async_block_till_done()

    assert hass_storage[f"fritzbox_network.blocks.{entry.entry_id}"]["data"] == {"blocks": []}


async def test_error_after_the_box_blocked_keeps_the_block(hass, fake_client, entry, freezer):
    _box_follows(fake_client)
    coordinator = await _setup(hass, entry)
    host = coordinator.data.hosts[WLAN]
    until = dt_util.utcnow() + timedelta(hours=1)

    async def _refresh():
        raise RuntimeError("after the box call")

    with patch.object(coordinator, "async_request_refresh", _refresh), pytest.raises(RuntimeError):
        await coordinator.async_block_until(host, until)

    assert _switched(fake_client) == [("internet", host.ip, False)]
    assert coordinator.blocked_until(WLAN) == until


async def test_reload_keeps_the_block(hass, fake_client, entry, freezer):
    _box_follows(fake_client)
    coordinator = await _setup(hass, entry)
    host = coordinator.data.hosts[WLAN]
    until = dt_util.utcnow() + timedelta(hours=1)
    await coordinator.async_block_until(host, until)

    await hass.config_entries.async_reload(entry.entry_id)
    await hass.async_block_till_done()
    reloaded = entry.runtime_data
    assert reloaded is not coordinator
    assert reloaded.blocked_until(WLAN) == until

    await _pass_time(hass, freezer, timedelta(hours=1, seconds=1))
    # one release: the timer of the coordinator that went is gone
    assert _switched(fake_client).count(("internet", host.ip, True)) == 1


async def test_unload_cancels_the_timer(hass, fake_client, entry, freezer):
    _box_follows(fake_client)
    coordinator = await _setup(hass, entry)
    host = coordinator.data.hosts[WLAN]
    await coordinator.async_block_until(host, dt_util.utcnow() + timedelta(hours=1))

    await hass.config_entries.async_unload(entry.entry_id)
    await _pass_time(hass, freezer, timedelta(hours=1, seconds=1))

    assert ("internet", host.ip, True) not in _switched(fake_client)


async def test_expired_while_stopped_is_released_after_first_poll(
    hass, hass_storage, fake_client, entry
):
    _box_follows(fake_client)
    _set_access(fake_client, WLAN, False)
    ip = next(h.ip for h in fake_client.hosts if h.mac == WLAN)
    key = f"fritzbox_network.blocks.{entry.entry_id}"
    ended = (dt_util.utcnow() - timedelta(minutes=5)).isoformat()
    hass_storage[key] = {
        "version": 1,
        "key": key,
        "data": {"blocks": [{"mac": WLAN, "ip": ip, "until": ended, "old_ips": []}]},
    }

    coordinator = await _setup(hass, entry)

    assert _switched(fake_client) == [("internet", ip, True)]
    await coordinator.async_refresh()
    await hass.async_block_till_done()
    assert coordinator.blocked_until(WLAN) is None
    assert _switched(fake_client) == [("internet", ip, True)]
