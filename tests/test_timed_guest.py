"""Guest Wi-Fi for a while: switched on, and off again at the end."""

import asyncio
from datetime import timedelta
import time

from homeassistant.config_entries import ConfigEntryDisabler
from homeassistant.exceptions import ServiceValidationError
from homeassistant.helpers import issue_registry as ir
from homeassistant.util import dt as dt_util
import pytest
import requests

from custom_components.fritzbox_network.const import DOMAIN, WAN_OVERRIDE_SECONDS

from .test_timed_block import _pass_time, _poll, _setup

SWITCH = "switch.fritz_network_guest_wifi"
HOUR = timedelta(hours=1)


def _switched(fake_client):
    return [
        enabled for name, *rest in fake_client.calls if name == "guest_wifi" for enabled in rest
    ]


async def _start(hass, fake_client, **data):
    await hass.services.async_call(
        DOMAIN, "enable_guest_wifi", data or {"duration": HOUR}, blocking=True
    )
    fake_client.guest_wifi = True
    await hass.async_block_till_done()


async def test_it_is_on_for_the_time_and_off_at_the_end(hass, fake_client, entry, freezer):
    coordinator = await _setup(hass, entry)
    until = dt_util.utcnow() + HOUR

    await _start(hass, fake_client)
    assert _switched(fake_client) == [True]
    assert coordinator.guest_until == until
    assert hass.states.get(SWITCH).attributes["until"] == until.isoformat()

    await _pass_time(hass, freezer, HOUR + timedelta(seconds=1))
    assert _switched(fake_client) == [True, False]
    assert coordinator.guest_until is None
    assert hass.states.get(SWITCH).state == "off"


async def test_on_for_good_already_is_not_given_an_end(hass, fake_client, entry):
    fake_client.guest_wifi = True
    coordinator = await _setup(hass, entry)

    with pytest.raises(ServiceValidationError) as err:
        await _start(hass, fake_client)
    assert err.value.translation_key == "guest_already_on"
    assert coordinator.guest_until is None
    assert _switched(fake_client) == []


async def test_a_second_call_replaces_the_end(hass, fake_client, entry, freezer):
    coordinator = await _setup(hass, entry)
    await _start(hass, fake_client)
    until = dt_util.utcnow() + 2 * HOUR
    await _start(hass, fake_client, duration=2 * HOUR)
    assert coordinator.guest_until == until


@pytest.mark.parametrize("service", ["turn_on", "turn_off"])
async def test_the_switch_ends_the_timer(hass, fake_client, entry, service):
    coordinator = await _setup(hass, entry)
    await _start(hass, fake_client)
    await hass.services.async_call("switch", service, {"entity_id": SWITCH}, blocking=True)
    assert coordinator.guest_until is None


async def test_switched_off_in_the_box_forgets_the_timer(hass, fake_client, entry, freezer):
    coordinator = await _setup(hass, entry)
    await _start(hass, fake_client)
    await _poll(hass, coordinator, freezer)
    assert coordinator.guest_until is not None

    fake_client.guest_wifi = False
    freezer.tick(timedelta(seconds=WAN_OVERRIDE_SECONDS))
    await _poll(hass, coordinator, freezer)
    assert coordinator.guest_until is None
    assert _switched(fake_client) == [True]


async def test_a_failed_end_is_tried_again_and_reported(hass, fake_client, entry, freezer):
    coordinator = await _setup(hass, entry)
    await _start(hass, fake_client)
    fake_client.fail_actions = True
    await _pass_time(hass, freezer, HOUR + timedelta(seconds=1))
    assert coordinator.guest_until is not None
    await _pass_time(hass, freezer, timedelta(minutes=11))
    issues = ir.async_get(hass).issues
    assert (DOMAIN, f"timed_guest_overdue_{entry.entry_id}") in issues

    fake_client.fail_actions = False
    await _poll(hass, coordinator, freezer)
    assert coordinator.guest_until is None
    assert _switched(fake_client)[-1] is False
    assert (DOMAIN, f"timed_guest_overdue_{entry.entry_id}") not in issues


async def test_the_end_is_kept_over_a_reload(hass, fake_client, entry, freezer):
    await _setup(hass, entry)
    await _start(hass, fake_client)
    await hass.config_entries.async_reload(entry.entry_id)
    await hass.async_block_till_done(wait_background_tasks=True)
    assert entry.runtime_data.guest_until is not None

    await _pass_time(hass, freezer, HOUR + timedelta(seconds=1))
    assert _switched(fake_client) == [True, False]


async def test_an_end_that_passed_while_away_is_done_after_the_start(
    hass, fake_client, entry, freezer
):
    await _setup(hass, entry)
    await _start(hass, fake_client)
    await hass.config_entries.async_unload(entry.entry_id)
    freezer.tick(2 * HOUR)
    coordinator = await _setup(hass, entry)
    await _poll(hass, coordinator, freezer)
    assert _switched(fake_client) == [True, False]
    assert coordinator.guest_until is None


async def test_removing_the_integration_switches_it_off(hass, fake_client, entry):
    await _setup(hass, entry)
    await _start(hass, fake_client)
    await hass.config_entries.async_remove(entry.entry_id)
    await hass.async_block_till_done()
    assert _switched(fake_client) == [True, False]


async def test_no_guest_network_is_an_error(hass, fake_client, entry):
    fake_client.guest_wifi = None
    await _setup(hass, entry)
    with pytest.raises(ServiceValidationError) as err:
        await hass.services.async_call(
            DOMAIN, "enable_guest_wifi", {"duration": HOUR}, blocking=True
        )
    assert err.value.translation_key == "no_guest_wifi"


async def test_the_wlan_list_tells_the_end(hass, fake_client, entry, hass_ws_client):
    coordinator = await _setup(hass, entry)
    await _start(hass, fake_client)
    ws = await hass_ws_client(hass)
    await ws.send_json_auto_id({"type": f"{DOMAIN}/wlan/list", "entry_id": entry.entry_id})
    result = (await ws.receive_json())["result"]
    assert result["guest"]["until"] == coordinator.guest_until.isoformat()


def _away(fake_client, applies=True):
    """A box that takes the next command but whose answer is lost."""

    def _set(enabled):
        fake_client.calls.append(("guest_wifi", enabled))
        raise requests.ReadTimeout("no answer")

    fake_client.set_guest_wifi = _set


@pytest.mark.parametrize("reachable", [True, False])
async def test_disabling_the_integration_does_not_leave_it_open(
    hass, fake_client, entry, reachable
):
    await _setup(hass, entry)
    await _start(hass, fake_client)
    fake_client.fail_actions = not reachable
    await hass.config_entries.async_set_disabled_by(entry.entry_id, ConfigEntryDisabler.USER)
    await hass.async_block_till_done()
    assert _switched(fake_client) == [True, False]
    stuck = (DOMAIN, f"timed_guest_stuck_{entry.entry_id}") in ir.async_get(hass).issues
    assert stuck is not reachable


async def test_a_lost_answer_keeps_the_end(hass, fake_client, entry, freezer):
    coordinator = await _setup(hass, entry)
    _away(fake_client)
    with pytest.raises(requests.ReadTimeout):
        await coordinator.async_guest_wifi_until(dt_util.utcnow() + HOUR)
    # the box is late: it still says off
    await _poll(hass, coordinator, freezer)
    assert coordinator.guest_until is not None


async def test_a_reload_right_after_switching_keeps_the_end(hass, fake_client, entry, freezer):
    await _setup(hass, entry)
    await hass.services.async_call(DOMAIN, "enable_guest_wifi", {"duration": HOUR}, blocking=True)
    await hass.config_entries.async_reload(entry.entry_id)
    await hass.async_block_till_done(wait_background_tasks=True)
    await _poll(hass, entry.runtime_data, freezer)
    assert entry.runtime_data.guest_until is not None


async def test_a_failed_read_does_not_end_the_wait_for_the_box(hass, fake_client, entry, freezer):
    coordinator = await _setup(hass, entry)
    await hass.services.async_call(DOMAIN, "enable_guest_wifi", {"duration": HOUR}, blocking=True)
    fake_client.guest_wifi = None
    await _poll(hass, coordinator, freezer)
    fake_client.guest_wifi = False
    await _poll(hass, coordinator, freezer)
    assert coordinator.guest_until is not None


async def test_a_caller_that_gives_up_does_not_lose_the_end(hass, fake_client, entry):
    coordinator = await _setup(hass, entry)
    record = fake_client.set_guest_wifi

    def _slow(enabled):
        time.sleep(0.2)
        record(enabled)

    fake_client.set_guest_wifi = _slow
    task = hass.async_create_task(coordinator.async_guest_wifi_until(dt_util.utcnow() + HOUR))
    await asyncio.sleep(0.05)
    task.cancel()
    await coordinator.async_refresh()
    await hass.async_block_till_done()
    await asyncio.sleep(0.3)
    assert _switched(fake_client) == [True]
    assert coordinator.guest_until is not None


async def test_switched_off_in_the_box_clears_an_overdue_end(hass, fake_client, entry, freezer):
    coordinator = await _setup(hass, entry)
    await _start(hass, fake_client)
    fake_client.fail_actions = True
    await _pass_time(hass, freezer, HOUR + timedelta(minutes=11))
    fake_client.guest_wifi = False
    await _poll(hass, coordinator, freezer)
    assert coordinator.guest_until is None
    assert (DOMAIN, f"timed_guest_overdue_{entry.entry_id}") not in ir.async_get(hass).issues


async def test_switched_on_in_the_box_just_now_is_not_given_an_end(hass, fake_client, entry):
    coordinator = await _setup(hass, entry)
    fake_client.guest_wifi = True
    assert await coordinator.async_guest_wifi_until(dt_util.utcnow() + HOUR) is False


async def test_the_wlan_list_agrees_with_itself_while_the_box_is_late(
    hass, fake_client, entry, hass_ws_client
):
    await _setup(hass, entry)
    await hass.services.async_call(DOMAIN, "enable_guest_wifi", {"duration": HOUR}, blocking=True)
    ws = await hass_ws_client(hass)
    await ws.send_json_auto_id({"type": f"{DOMAIN}/wlan/list", "entry_id": entry.entry_id})
    assert (await ws.receive_json())["result"]["guest"]["enabled"] is True
