"""The LED display of the box: switch, brightness and the card of the panel (issue #24)."""

import json
from unittest.mock import Mock

from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers import entity_registry as er
import pytest
import requests

from custom_components.fritzbox_network.const import DOMAIN

SWITCH_UID = "SERIAL1_led_display"
NUMBER_UID = "SERIAL1_led_brightness"


def _box_led(**values) -> dict:
    return {"on": True, "step": 3, "can_dim": True, **values}


def _enable(hass, entry, platform, unique_id) -> None:
    er.async_get(hass).async_get_or_create(platform, DOMAIN, unique_id, config_entry=entry)


async def _setup(hass, entry):
    await hass.config_entries.async_setup(entry.entry_id)
    await hass.async_block_till_done(wait_background_tasks=True)
    coordinator = entry.runtime_data
    await _poll(hass, coordinator)
    return coordinator


async def _poll(hass, coordinator) -> None:
    await coordinator.async_refresh()
    await hass.async_block_till_done(wait_background_tasks=True)


def _entity_id(hass, platform, unique_id) -> str | None:
    return er.async_get(hass).async_get_entity_id(platform, DOMAIN, unique_id)


async def _turn(hass, entity_id, service) -> None:
    await hass.services.async_call("switch", service, {"entity_id": entity_id}, blocking=True)


async def test_the_switch_is_disabled_by_default(hass, fake_client, entry):
    fake_client.led = _box_led()
    await _setup(hass, entry)

    entity_id = _entity_id(hass, "switch", SWITCH_UID)
    assert er.async_get(hass).async_get(entity_id).disabled_by is not None


async def test_a_box_without_the_page_is_asked_once(hass, fake_client, entry):
    coordinator = await _setup(hass, entry)
    for _ in range(12):
        await _poll(hass, coordinator)

    assert _entity_id(hass, "switch", SWITCH_UID) is None
    assert fake_client.led_reads == 1


def _status(code: int) -> requests.HTTPError:
    return requests.HTTPError(response=Mock(status_code=code))


@pytest.mark.parametrize("error", [json.JSONDecodeError("no JSON", "<html>", 0), _status(404)])
async def test_a_page_that_is_refused_is_asked_once(hass, fake_client, entry, error):
    fake_client.led_error = error
    coordinator = await _setup(hass, entry)
    for _ in range(3):
        await _poll(hass, coordinator)

    assert fake_client.led_reads == 1


async def test_a_box_that_does_not_answer_is_asked_again(hass, fake_client, entry):
    fake_client.led_error = requests.ConnectionError("gone")
    coordinator = await _setup(hass, entry)
    fake_client.led_error = None
    fake_client.led = _box_led()
    await _poll(hass, coordinator)

    assert _entity_id(hass, "switch", SWITCH_UID) is not None


async def test_after_a_failed_write_the_next_poll_reads_the_box(hass, fake_client, entry):
    fake_client.led = _box_led()
    _enable(hass, entry, "switch", SWITCH_UID)
    coordinator = await _setup(hass, entry)
    await _poll(hass, coordinator)
    entity_id = _entity_id(hass, "switch", SWITCH_UID)
    # the box takes the change, but the answer gets lost
    fake_client.led_refused = requests.Timeout("late")
    fake_client.led["on"] = False
    with pytest.raises(HomeAssistantError):
        await _turn(hass, entity_id, "turn_off")

    await _poll(hass, coordinator)

    assert hass.states.get(entity_id).state == "off"


async def test_without_the_right_to_change_settings_nothing_is_asked(hass, fake_client, entry):
    fake_client.led = _box_led()
    fake_client.writable = False
    await _setup(hass, entry)

    assert _entity_id(hass, "switch", SWITCH_UID) is None
    assert fake_client.led_reads == 0


async def test_the_switch_turns_the_leds_off_and_on(hass, fake_client, entry):
    fake_client.led = _box_led()
    _enable(hass, entry, "switch", SWITCH_UID)
    await _setup(hass, entry)
    entity_id = _entity_id(hass, "switch", SWITCH_UID)
    assert hass.states.get(entity_id).state == "on"

    await _turn(hass, entity_id, "turn_off")
    assert hass.states.get(entity_id).state == "off"
    await _turn(hass, entity_id, "turn_on")
    assert hass.states.get(entity_id).state == "on"
    assert [c for c in fake_client.calls if c[0] == "led"] == [
        ("led", False, None),
        ("led", True, None),
    ]


async def test_a_failed_read_keeps_the_state(hass, fake_client, entry):
    fake_client.led = _box_led()
    _enable(hass, entry, "switch", SWITCH_UID)
    coordinator = await _setup(hass, entry)
    fake_client.led_error = requests.ConnectionError("gone")
    for _ in range(12):
        await _poll(hass, coordinator)

    assert hass.states.get(_entity_id(hass, "switch", SWITCH_UID)).state == "on"


async def test_a_value_the_box_says_otherwise_is_not_guessed(hass, fake_client, entry):
    fake_client.led = _box_led()
    _enable(hass, entry, "switch", SWITCH_UID)
    coordinator = await _setup(hass, entry)
    fake_client.led = None
    for _ in range(12):
        await _poll(hass, coordinator)

    assert hass.states.get(_entity_id(hass, "switch", SWITCH_UID)).state == "unavailable"


async def test_a_refused_write_is_an_error(hass, fake_client, entry):
    fake_client.led = _box_led()
    fake_client.led_refused = PermissionError("second confirmation")
    _enable(hass, entry, "switch", SWITCH_UID)
    await _setup(hass, entry)
    entity_id = _entity_id(hass, "switch", SWITCH_UID)

    with pytest.raises(HomeAssistantError):
        await _turn(hass, entity_id, "turn_off")
    assert hass.states.get(entity_id).state == "on"


async def test_the_brightness_is_one_of_three_steps(hass, fake_client, entry):
    fake_client.led = _box_led()
    _enable(hass, entry, "number", NUMBER_UID)
    await _setup(hass, entry)
    entity_id = _entity_id(hass, "number", NUMBER_UID)

    state = hass.states.get(entity_id)
    assert state.state == "3"
    limits = [state.attributes[key] for key in ("min", "max", "step")]
    assert limits == [1, 3, 1]

    await hass.services.async_call(
        "number", "set_value", {"entity_id": entity_id, "value": 1}, blocking=True
    )
    assert hass.states.get(entity_id).state == "1"
    assert ("led", None, 1) in fake_client.calls


async def test_a_box_that_cannot_dim_has_no_brightness(hass, fake_client, entry):
    fake_client.led = _box_led(can_dim=False)
    await _setup(hass, entry)

    assert _entity_id(hass, "switch", SWITCH_UID) is not None
    assert _entity_id(hass, "number", NUMBER_UID) is None


async def _call(client, command, **data):
    await client.send_json_auto_id({"type": f"{DOMAIN}/{command}", **data})
    return await client.receive_json()


async def test_the_panel_gets_the_led_display_also_with_the_entities_off(
    hass, hass_ws_client, fake_client, entry
):
    fake_client.led = _box_led()
    await _setup(hass, entry)
    client = await hass_ws_client(hass)
    fake_client.led["on"] = False  # switched in the box since the last poll

    answer = await _call(client, "box/info", entry_id=entry.entry_id)

    assert answer["result"]["led"] == {"on": False, "step": 3, "can_dim": True}


async def test_the_panel_gets_nothing_for_a_box_without_the_page(
    hass, hass_ws_client, fake_client, entry
):
    await _setup(hass, entry)
    client = await hass_ws_client(hass)

    answer = await _call(client, "box/info", entry_id=entry.entry_id)

    assert answer["result"]["led"] is None


async def test_the_panel_sets_the_led_display(hass, hass_ws_client, fake_client, entry):
    fake_client.led = _box_led()
    await _setup(hass, entry)
    client = await hass_ws_client(hass)

    answer = await _call(client, "box/led", entry_id=entry.entry_id, step=2)

    assert answer["result"] == {"led": {"on": True, "step": 2, "can_dim": True}}
    assert ("led", None, 2) in fake_client.calls


async def test_the_panel_may_not_set_it_without_the_right(hass, hass_ws_client, fake_client, entry):
    fake_client.writable = False
    await _setup(hass, entry)
    client = await hass_ws_client(hass)

    answer = await _call(client, "box/led", entry_id=entry.entry_id, on=False)

    assert answer["error"]["code"] == "unauthorized"
    assert not [c for c in fake_client.calls if c[0] == "led"]


async def test_the_panel_is_told_when_the_box_refuses(hass, hass_ws_client, fake_client, entry):
    fake_client.led = _box_led()
    fake_client.led_refused = PermissionError("second confirmation")
    await _setup(hass, entry)
    client = await hass_ws_client(hass)

    answer = await _call(client, "box/led", entry_id=entry.entry_id, on=False)

    assert answer["success"] is False
