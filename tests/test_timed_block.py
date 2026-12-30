"""Timed internet blocks: what is kept in the store."""

import asyncio
from dataclasses import replace
from datetime import UTC, datetime, timedelta
import threading
import time
from unittest.mock import patch
from xml.etree.ElementTree import ParseError

from fritzconnection.core.exceptions import (
    FritzAuthorizationError,
    FritzConnectionException,
    FritzSecurityError,
    FritzServiceError,
)
from homeassistant.config_entries import ConfigEntryDisabler
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers import issue_registry as ir
from homeassistant.util import dt as dt_util
import pytest
from pytest_homeassistant_custom_component.common import async_fire_time_changed
import requests

from custom_components.fritzbox_network.const import DOMAIN, WAN_OVERRIDE_SECONDS
from custom_components.fritzbox_network.timed_block import TimedBlock, TimedBlocks

from .conftest import LAN, OFFLINE, WLAN

UNTIL = datetime(2026, 12, 23, 7, 0, tzinfo=UTC)


async def test_put_survives_a_reload_of_the_store(hass, hass_storage):
    blocks = await TimedBlocks.async_load(hass, "entry1")
    block = TimedBlock(WLAN, "192.168.178.30", UNTIL)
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


async def test_damaged_store_loads_what_is_readable(hass, hass_storage, caplog):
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
    assert caplog.text.count("stored timed internet block") == 1


async def _setup(hass, entry):
    await hass.config_entries.async_setup(entry.entry_id)
    await hass.async_block_till_done(wait_background_tasks=True)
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
    assert coordinator.blocked_until(WLAN) is None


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


def _raising(error):
    def _set(*args):
        raise error

    return _set


@pytest.mark.parametrize(
    "error",
    [
        OSError("box is away"),
        requests.ReadTimeout("no answer"),
        requests.ConnectionError("reset"),
        ParseError("half an answer"),
    ],
)
@pytest.mark.parametrize("arrived", [True, False])
async def test_block_without_an_answer_is_remembered(
    hass, fake_client, entry, freezer, error, arrived
):
    """The box may have carried the command out: the block must not be left without an end."""
    coordinator = await _setup(hass, entry)
    host = coordinator.data.hosts[WLAN]
    until = dt_util.utcnow() + timedelta(hours=1)
    working = fake_client.set_internet_access
    fake_client.set_internet_access = _raising(error)

    with pytest.raises(type(error)):
        await coordinator.async_block_until(host, until)
    fake_client.set_internet_access = working
    assert coordinator.blocked_until(WLAN) == until
    if arrived:
        _set_access(fake_client, WLAN, False)

    await _poll(hass, coordinator, freezer)
    assert coordinator.blocked_until(WLAN) == until
    freezer.tick(timedelta(seconds=WAN_OVERRIDE_SECONDS))
    await _poll(hass, coordinator, freezer)

    if not arrived:
        assert coordinator.blocked_until(WLAN) is None
        return
    await _pass_time(hass, freezer, timedelta(hours=1))
    assert _switched(fake_client)[-1] == ("internet", host.ip, True)
    assert coordinator.blocked_until(WLAN) is None


@pytest.mark.parametrize(
    ("call", "error"),
    [
        ("set_internet_access", FritzServiceError("refused")),
        ("set_internet_access", FritzSecurityError("not allowed")),
        ("set_internet_access", FritzConnectionException("refused")),
        # before the block command: nothing was sent
        ("get_host_ip", OSError("box is away")),
        ("get_host_ip", None),
    ],
)
async def test_refused_block_leaves_nothing_behind(hass, fake_client, entry, call, error):
    coordinator = await _setup(hass, entry)
    setattr(fake_client, call, _raising(error) if error else lambda mac: "192.168.178.99")

    with pytest.raises(type(error) if error else HomeAssistantError):
        await coordinator.async_block_until(
            coordinator.data.hosts[WLAN], dt_util.utcnow() + timedelta(hours=1)
        )

    assert coordinator.blocks.all() == []


async def test_refresh_after_block_and_release_is_outside_the_lock(
    hass, fake_client, entry, freezer
):
    coordinator = await _setup(hass, entry)
    locked = []

    async def _refresh():
        locked.append(coordinator._access_lock.locked())

    with patch.object(coordinator, "async_request_refresh", _refresh):
        host = coordinator.data.hosts[WLAN]
        await coordinator.async_block_until(host, dt_util.utcnow() + timedelta(hours=1))
        await coordinator.async_release(WLAN)
        await coordinator.async_block_until(
            coordinator.data.hosts[OFFLINE], dt_util.utcnow() + timedelta(seconds=5)
        )
        await _pass_time(hass, freezer, timedelta(seconds=6))

    assert locked == [False] * 4


def _box_refuses_login(fake_client):
    """From now on the login fails, after which Home Assistant stops polling."""
    fake_client.set_internet_access = _refuse
    fake_client.get_hosts = _raising(FritzAuthorizationError("login"))


async def test_overdue_repair_without_any_further_poll(hass, fake_client, entry, freezer):
    coordinator = await _setup(hass, entry)
    host = coordinator.data.hosts[WLAN]
    await coordinator.async_block_until(host, dt_util.utcnow() + timedelta(hours=1))
    _box_refuses_login(fake_client)

    await _pass_time(hass, freezer, timedelta(hours=1, seconds=1))
    assert _issue(hass, entry, "timed_block_overdue") is None
    await _pass_time(hass, freezer, timedelta(minutes=10))

    assert _issue(hass, entry, "timed_block_overdue").translation_placeholders == {
        "names": host.name
    }


@pytest.mark.parametrize("ended", [timedelta(minutes=5), timedelta(minutes=15)])
async def test_overdue_repair_for_a_block_loaded_at_setup(
    hass, hass_storage, fake_client, entry, freezer, ended
):
    _store_block(hass_storage, entry, dt_util.utcnow() - ended)
    fake_client.set_internet_access = _refuse
    await _setup(hass, entry)
    fake_client.get_hosts = _raising(FritzAuthorizationError("login"))

    await _pass_time(hass, freezer, timedelta(minutes=6))

    assert _issue(hass, entry, "timed_block_overdue") is not None


def _store_block(hass_storage, entry, until):
    key = f"fritzbox_network.blocks.{entry.entry_id}"
    hass_storage[key] = {
        "version": 1,
        "key": key,
        "data": {"blocks": [{"mac": WLAN, "ip": "192.168.178.30", "until": until.isoformat()}]},
    }


@pytest.mark.parametrize(
    ("call", "error"),
    [
        ("connect", OSError("box is away")),
        ("connect", FritzAuthorizationError("login")),
        ("get_hosts", OSError("box is away")),
    ],
)
async def test_failed_setup_leaves_a_repair_for_open_blocks(
    hass, hass_storage, fake_client, entry, call, error
):
    _store_block(hass_storage, entry, dt_util.utcnow() + timedelta(hours=1))
    working = getattr(fake_client, call)
    setattr(fake_client, call, _raising(error))

    await _setup_failing(hass, entry)

    issue = _issue(hass, entry, "timed_block_unconnected")
    assert issue.is_persistent
    assert issue.translation_placeholders == {"names": WLAN}

    # disabling while the setup is retried does not unload anything: the repair stays
    await hass.config_entries.async_set_disabled_by(entry.entry_id, ConfigEntryDisabler.USER)
    await hass.async_block_till_done()
    assert _issue(hass, entry, "timed_block_unconnected") is not None

    setattr(fake_client, call, working)
    await hass.config_entries.async_set_disabled_by(entry.entry_id, None)
    await hass.async_block_till_done()
    assert _issue(hass, entry, "timed_block_unconnected") is None


async def _setup_failing(hass, entry):
    assert not await hass.config_entries.async_setup(entry.entry_id)
    await hass.async_block_till_done(wait_background_tasks=True)


async def test_failed_setup_without_blocks_has_no_repair(hass, fake_client, entry):
    fake_client.connect = _raising(OSError("box is away"))
    await _setup_failing(hass, entry)
    assert _issue(hass, entry, "timed_block_unconnected") is None


async def test_removing_a_never_connected_entry_removes_the_repair(
    hass, hass_storage, fake_client, entry
):
    _store_block(hass_storage, entry, dt_util.utcnow() + timedelta(hours=1))
    working = fake_client.connect
    fake_client.connect = _raising(OSError("box is away"))
    await _setup_failing(hass, entry)
    fake_client.connect = working

    await hass.config_entries.async_remove(entry.entry_id)
    await hass.async_block_till_done()

    assert _issue(hass, entry, "timed_block_unconnected") is None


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


async def test_failed_release_is_retried_at_the_next_poll(hass, fake_client, entry, freezer):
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
    assert coordinator.release_pending(WLAN) is True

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


def _ip(fake_client, mac):
    return next(h.ip for h in fake_client.hosts if h.mac == mac)


def _set_ip(fake_client, mac, ip):
    fake_client.hosts = [replace(h, ip=ip) if h.mac == mac else h for h in fake_client.hosts]


def _unlist(fake_client, mac):
    fake_client.hosts = [h for h in fake_client.hosts if h.mac != mac]


def _refuse(ip, allowed):
    raise OSError("box is away")


def _issue(hass, entry, key):
    return ir.async_get(hass).async_get_issue(DOMAIN, f"{key}_{entry.entry_id}")


def _foreign_issue(hass, entry, mac=WLAN):
    return ir.async_get(hass).async_get_issue(
        DOMAIN, f"timed_block_foreign_ip_{entry.entry_id}_{mac}"
    )


async def test_release_succeeds_even_if_the_box_still_reports_blocked(
    hass, fake_client, entry, freezer
):
    """An access profile keeps the device blocked: the timed block is over all the same."""
    coordinator = await _setup(hass, entry)
    host = coordinator.data.hosts[WLAN]
    await coordinator.async_block_until(host, dt_util.utcnow() + timedelta(hours=1))
    _set_access(fake_client, WLAN, False)

    await _pass_time(hass, freezer, timedelta(hours=1, seconds=1))
    await _poll(hass, coordinator, freezer)
    await _pass_time(hass, freezer, timedelta(minutes=11))
    await _poll(hass, coordinator, freezer)

    assert coordinator.blocked_until(WLAN) is None
    assert coordinator.release_pending(WLAN) is False
    assert _switched(fake_client).count(("internet", host.ip, True)) == 1
    assert _issue(hass, entry, "timed_block_overdue") is None


@pytest.mark.parametrize("box_gone", [False, True])
async def test_repair_after_ten_minutes_and_gone_after_release(
    hass, fake_client, entry, freezer, box_gone
):
    _box_follows(fake_client)
    coordinator = await _setup(hass, entry)
    host = coordinator.data.hosts[WLAN]
    await coordinator.async_block_until(host, dt_util.utcnow() + timedelta(hours=1))
    working, listing = fake_client.set_internet_access, fake_client.get_hosts
    fake_client.set_internet_access = _refuse
    if box_gone:

        def _no_hosts():
            raise OSError("box is away")

        fake_client.get_hosts = _no_hosts

    await _pass_time(hass, freezer, timedelta(hours=1, seconds=1))
    await _poll(hass, coordinator, freezer)
    assert _issue(hass, entry, "timed_block_overdue") is None

    freezer.tick(timedelta(minutes=10))
    await _poll(hass, coordinator, freezer)
    await _poll(hass, coordinator, freezer)
    issue = _issue(hass, entry, "timed_block_overdue")
    assert issue.translation_placeholders == {"names": host.name}

    fake_client.set_internet_access, fake_client.get_hosts = working, listing
    await _poll(hass, coordinator, freezer)

    assert coordinator.blocked_until(WLAN) is None
    assert _issue(hass, entry, "timed_block_overdue") is None


async def test_release_in_the_box_forgets_the_block(hass, fake_client, entry, freezer):
    _box_follows(fake_client)
    coordinator = await _setup(hass, entry)
    host = coordinator.data.hosts[WLAN]
    await coordinator.async_block_until(host, dt_util.utcnow() + timedelta(hours=1))
    await _poll(hass, coordinator, freezer)

    _set_access(fake_client, WLAN, True)
    freezer.tick(timedelta(seconds=WAN_OVERRIDE_SECONDS))
    await _poll(hass, coordinator, freezer)

    assert coordinator.blocked_until(WLAN) is None
    await _pass_time(hass, freezer, timedelta(hours=1, seconds=1))
    assert _switched(fake_client) == [("internet", host.ip, False)]


async def test_poll_right_after_blocking_does_not_forget_it(hass, fake_client, entry, freezer):
    coordinator = await _setup(hass, entry)
    until = dt_util.utcnow() + timedelta(hours=1)
    await coordinator.async_block_until(coordinator.data.hosts[WLAN], until)

    # the box still says free
    await coordinator.async_refresh()
    await hass.async_block_till_done()

    assert coordinator.blocked_until(WLAN) == until


async def test_list_polled_before_the_block_does_not_forget_it(hass, fake_client, entry):
    coordinator = await _setup(hass, entry)
    until = dt_util.utcnow() + timedelta(hours=1)

    async def _no_refresh():
        return None

    with patch.object(coordinator, "async_request_refresh", _no_refresh):
        await coordinator.async_block_until(coordinator.data.hosts[WLAN], until)
    coordinator._overrides.clear()
    await coordinator.async_reconcile_blocks()

    assert coordinator.blocked_until(WLAN) == until


async def test_ip_change_releases_by_the_current_address(hass, fake_client, entry, freezer):
    _box_follows(fake_client)
    coordinator = await _setup(hass, entry)
    old = coordinator.data.hosts[WLAN].ip
    await coordinator.async_block_until(
        coordinator.data.hosts[WLAN], dt_util.utcnow() + timedelta(hours=1)
    )
    _set_ip(fake_client, WLAN, "192.168.178.250")
    await _poll(hass, coordinator, freezer)

    await _pass_time(hass, freezer, timedelta(hours=1, seconds=1))

    assert _switched(fake_client) == [
        ("internet", old, False),
        ("internet", "192.168.178.250", True),
    ]
    assert coordinator.blocked_until(WLAN) is None


async def test_foreign_address_is_never_allowed(hass, fake_client, entry, freezer):
    _box_follows(fake_client)
    coordinator = await _setup(hass, entry)
    old = coordinator.data.hosts[WLAN].ip
    await coordinator.async_block_until(
        coordinator.data.hosts[WLAN], dt_util.utcnow() + timedelta(hours=1)
    )
    _unlist(fake_client, WLAN)
    _set_ip(fake_client, LAN, old)

    await _poll(hass, coordinator, freezer)
    await _pass_time(hass, freezer, timedelta(hours=1, seconds=1))

    assert _switched(fake_client) == [("internet", old, False)]
    assert coordinator.blocked_until(WLAN) is None
    assert _foreign_issue(hass, entry).translation_placeholders == {"ip": old, "mac": WLAN}


async def test_deleted_device_releases_its_address(hass, fake_client, entry, freezer):
    _box_follows(fake_client)
    coordinator = await _setup(hass, entry)
    ip = coordinator.data.hosts[WLAN].ip
    await coordinator.async_block_until(
        coordinator.data.hosts[WLAN], dt_util.utcnow() + timedelta(hours=1)
    )
    _unlist(fake_client, WLAN)
    fake_client.set_internet_access = _refuse

    await _poll(hass, coordinator, freezer)
    assert coordinator.blocked_until(WLAN) is not None

    # the box answers again; it has no host entry for the address, so only the call is recorded
    del fake_client.set_internet_access
    await _poll(hass, coordinator, freezer)

    assert _switched(fake_client)[-1] == ("internet", ip, True)
    assert coordinator.blocked_until(WLAN) is None
    assert _foreign_issue(hass, entry) is None


async def test_empty_host_list_is_not_acted_on(hass, fake_client, entry, freezer):
    _box_follows(fake_client)
    coordinator = await _setup(hass, entry)
    host = coordinator.data.hosts[WLAN]
    until = dt_util.utcnow() + timedelta(hours=1)
    await coordinator.async_block_until(host, until)
    fake_client.hosts = []

    await _poll(hass, coordinator, freezer)

    assert coordinator.blocked_until(WLAN) == until
    assert _switched(fake_client) == [("internet", host.ip, False)]


async def test_one_failing_device_does_not_stop_the_others(hass, fake_client, entry, freezer):
    _box_follows(fake_client)
    coordinator = await _setup(hass, entry)
    until = dt_util.utcnow() + timedelta(hours=1)
    ips = [coordinator.data.hosts[mac].ip for mac in (WLAN, OFFLINE)]
    for mac in (WLAN, OFFLINE):
        assert await coordinator.async_block_until(coordinator.data.hosts[mac], until)
    record = fake_client.set_internet_access

    def _set(ip, allowed):
        if ip == ips[0]:
            raise RuntimeError("unexpected")
        record(ip, allowed)

    fake_client.set_internet_access = _set
    coordinator.blocks.async_stop()
    freezer.tick(timedelta(hours=1, seconds=1))
    await coordinator.async_reconcile_blocks()

    assert coordinator.blocked_until(WLAN) is not None
    assert coordinator.blocked_until(OFFLINE) is None


@pytest.mark.parametrize("first", ["block", "release"])
async def test_cancelled_request_still_keeps_its_turn(hass, fake_client, entry, first):
    """The box answers slowly, the caller gives up: the request made after it still wins."""
    _box_follows(fake_client)
    coordinator = await _setup(hass, entry)
    host = coordinator.data.hosts[WLAN]
    until = dt_util.utcnow() + timedelta(hours=1)
    if first == "release":
        await coordinator.async_block_until(host, until)
        await hass.async_block_till_done()
    called, answer = threading.Event(), threading.Event()
    record = fake_client.set_internet_access

    def _set(ip, allowed):
        if not called.is_set():
            called.set()
            answer.wait(5)
        record(ip, allowed)

    fake_client.set_internet_access = _set
    block = coordinator.async_block_until(host, until)
    release = coordinator.async_release(WLAN)
    slow, fast = (block, release) if first == "block" else (release, block)
    task = asyncio.create_task(slow)
    await _cancel_once(task, hass.async_add_executor_job(called.wait, 5))
    second = asyncio.create_task(fast)
    for _ in range(10):
        await asyncio.sleep(0)
    assert not second.done()
    answer.set()
    await second
    await hass.async_block_till_done()

    assert _switched(fake_client)[-1] == ("internet", host.ip, first == "block")


async def test_disabling_releases_reloading_does_not(hass, fake_client, entry, freezer):
    _box_follows(fake_client)
    coordinator = await _setup(hass, entry)
    ip = coordinator.data.hosts[WLAN].ip
    until = dt_util.utcnow() + timedelta(hours=1)
    await coordinator.async_block_until(coordinator.data.hosts[WLAN], until)

    await hass.config_entries.async_reload(entry.entry_id)
    await hass.async_block_till_done()
    assert ("internet", ip, True) not in _switched(fake_client)
    assert entry.runtime_data.blocked_until(WLAN) == until

    # the address moved since the last poll: what the box says now counts
    _set_ip(fake_client, WLAN, "192.168.178.250")
    await hass.config_entries.async_set_disabled_by(entry.entry_id, ConfigEntryDisabler.USER)
    await hass.async_block_till_done()

    assert _switched(fake_client)[-1] == ("internet", "192.168.178.250", True)
    assert (await TimedBlocks.async_load(hass, entry.entry_id)).all() == []


async def test_disabling_with_the_box_away_keeps_the_block(hass, fake_client, entry):
    _box_follows(fake_client)
    coordinator = await _setup(hass, entry)
    await coordinator.async_block_until(
        coordinator.data.hosts[WLAN], dt_util.utcnow() + timedelta(hours=1)
    )
    fake_client.set_internet_access = _refuse

    assert await hass.config_entries.async_set_disabled_by(entry.entry_id, ConfigEntryDisabler.USER)
    await hass.async_block_till_done()

    assert [b.mac for b in (await TimedBlocks.async_load(hass, entry.entry_id)).all()] == [WLAN]


@pytest.mark.parametrize("box_away", [False, True])
async def test_removing_the_entry_releases_and_deletes_the_store(
    hass, hass_storage, fake_client, entry, box_away
):
    _box_follows(fake_client)
    coordinator = await _setup(hass, entry)
    ip = coordinator.data.hosts[WLAN].ip
    await coordinator.async_block_until(
        coordinator.data.hosts[WLAN], dt_util.utcnow() + timedelta(hours=1)
    )
    if box_away:
        fake_client.set_internet_access = _refuse

    await hass.config_entries.async_remove(entry.entry_id)
    await hass.async_block_till_done()

    assert (("internet", ip, True) in _switched(fake_client)) is not box_away
    assert f"fritzbox_network.blocks.{entry.entry_id}" not in hass_storage


async def test_a_second_block_does_not_forget_the_first(hass, fake_client, entry, freezer):
    coordinator = await _setup(hass, entry)
    until = dt_util.utcnow() + timedelta(hours=1)
    for mac in (WLAN, OFFLINE):
        assert await coordinator.async_block_until(coordinator.data.hosts[mac], until)

    # the box still says free for both
    await _poll(hass, coordinator, freezer)

    assert coordinator.blocked_until(WLAN) == until
    assert coordinator.blocked_until(OFFLINE) == until


async def test_reload_right_after_blocking_keeps_the_block(hass, fake_client, entry, freezer):
    coordinator = await _setup(hass, entry)
    until = dt_util.utcnow() + timedelta(hours=1)
    await coordinator.async_block_until(coordinator.data.hosts[WLAN], until)

    # the box does not show the block yet
    await hass.config_entries.async_reload(entry.entry_id)
    await hass.async_block_till_done()
    reloaded = entry.runtime_data
    await _poll(hass, reloaded, freezer)
    assert reloaded.blocked_until(WLAN) == until

    freezer.tick(timedelta(seconds=WAN_OVERRIDE_SECONDS))
    await _poll(hass, reloaded, freezer)
    assert reloaded.blocked_until(WLAN) is None


def _hand_address_over(fake_client, ip):
    """The blocked device is offline with its old address, which LAN carries now."""
    fake_client.hosts = [
        replace(h, active=False) if h.mac == WLAN else h for h in fake_client.hosts
    ]
    _set_ip(fake_client, LAN, ip)


def _stuck_issue(hass, entry, mac=WLAN):
    return ir.async_get(hass).async_get_issue(DOMAIN, f"timed_block_stuck_{entry.entry_id}_{mac}")


async def test_stale_address_of_a_listed_device_is_not_allowed(hass, fake_client, entry, freezer):
    _box_follows(fake_client)
    coordinator = await _setup(hass, entry)
    ip = coordinator.data.hosts[WLAN].ip
    await coordinator.async_block_until(
        coordinator.data.hosts[WLAN], dt_util.utcnow() + timedelta(hours=1)
    )
    _hand_address_over(fake_client, ip)

    await _poll(hass, coordinator, freezer)
    await _pass_time(hass, freezer, timedelta(hours=1, minutes=11))
    await _poll(hass, coordinator, freezer)

    assert ("internet", ip, True) not in _switched(fake_client)
    assert coordinator.release_pending(WLAN) is True
    assert _issue(hass, entry, "timed_block_overdue") is not None


async def test_disabling_does_not_allow_a_stale_address(hass, fake_client, entry):
    _box_follows(fake_client)
    coordinator = await _setup(hass, entry)
    ip = coordinator.data.hosts[WLAN].ip
    await coordinator.async_block_until(
        coordinator.data.hosts[WLAN], dt_util.utcnow() + timedelta(hours=1)
    )
    _hand_address_over(fake_client, ip)

    await hass.config_entries.async_set_disabled_by(entry.entry_id, ConfigEntryDisabler.USER)
    await hass.async_block_till_done()

    assert ("internet", ip, True) not in _switched(fake_client)
    assert _stuck_issue(hass, entry) is not None


@pytest.mark.parametrize("how", ["listed_free", "switch", "block"])
async def test_foreign_repair_goes_away(hass, fake_client, entry, freezer, how):
    _box_follows(fake_client)
    coordinator = await _setup(hass, entry)
    device = next(h for h in fake_client.hosts if h.mac == WLAN)
    await coordinator.async_block_until(
        coordinator.data.hosts[WLAN], dt_util.utcnow() + timedelta(hours=1)
    )
    _unlist(fake_client, WLAN)
    _set_ip(fake_client, LAN, device.ip)
    await _poll(hass, coordinator, freezer)
    assert _foreign_issue(hass, entry) is not None

    # it is back, with a new address, and the box still blocks it
    back = replace(device, ip="192.168.178.250", wan_access=how == "listed_free")
    fake_client.hosts.append(back)
    await _poll(hass, coordinator, freezer)
    if how == "switch":
        await coordinator.async_set_internet_access(coordinator.data.hosts[WLAN], True)
    elif how == "block":
        coordinator.data.hosts[WLAN] = replace(coordinator.data.hosts[WLAN], wan_access=True)
        await coordinator.async_block_until(back, dt_util.utcnow() + timedelta(hours=1))

    assert _foreign_issue(hass, entry) is None


async def test_disabling_with_the_box_away_leaves_a_repair_until_released(
    hass, fake_client, entry, freezer
):
    _box_follows(fake_client)
    coordinator = await _setup(hass, entry)
    name = coordinator.data.hosts[WLAN].name
    await coordinator.async_block_until(
        coordinator.data.hosts[WLAN], dt_util.utcnow() + timedelta(hours=1)
    )
    working = fake_client.set_internet_access
    fake_client.set_internet_access = _refuse
    await hass.config_entries.async_set_disabled_by(entry.entry_id, ConfigEntryDisabler.USER)
    await hass.async_block_till_done()

    issue = _stuck_issue(hass, entry)
    assert issue.is_persistent
    assert issue.translation_placeholders["names"] == name

    fake_client.set_internet_access = working
    await hass.config_entries.async_set_disabled_by(entry.entry_id, None)
    await hass.async_block_till_done()
    assert _stuck_issue(hass, entry) is not None

    await _pass_time(hass, freezer, timedelta(hours=1, seconds=1))
    assert _stuck_issue(hass, entry) is None


@pytest.mark.parametrize("away", ["call", "list", "connect"])
async def test_removing_with_the_box_away_leaves_a_repair(hass, fake_client, entry, away):
    _box_follows(fake_client)
    coordinator = await _setup(hass, entry)
    name = coordinator.data.hosts[WLAN].name
    await coordinator.async_block_until(
        coordinator.data.hosts[WLAN], dt_util.utcnow() + timedelta(hours=1)
    )

    def _away():
        raise OSError("box is away")

    if away == "call":
        fake_client.set_internet_access = _refuse
    elif away == "list":
        fake_client.get_hosts = _away
    else:
        fake_client.connect = _away

    await hass.config_entries.async_remove(entry.entry_id)
    await hass.async_block_till_done()

    issue = _stuck_issue(hass, entry)
    assert issue.is_persistent
    assert issue.translation_placeholders["names"] == name
