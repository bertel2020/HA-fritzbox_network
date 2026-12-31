"""WPS and the button lock of the box: entities and the commands of the panel."""

import json
from unittest.mock import Mock

from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers import entity_registry as er
import pytest
import requests

from custom_components.fritzbox_network.const import DOMAIN

WPS_UID = "SERIAL1_wps"
LOCK_UID = "SERIAL1_button_lock"
OFF = {"state": "off"}


def _enable(hass, entry, platform, unique_id) -> None:
    er.async_get(hass).async_get_or_create(platform, DOMAIN, unique_id, config_entry=entry)


async def _poll(hass, coordinator) -> None:
    await coordinator.async_refresh()
    await hass.async_block_till_done(wait_background_tasks=True)


async def _setup(hass, entry):
    await hass.config_entries.async_setup(entry.entry_id)
    await hass.async_block_till_done(wait_background_tasks=True)
    coordinator = entry.runtime_data
    await _poll(hass, coordinator)
    return coordinator


def _entity_id(hass, platform, unique_id) -> str | None:
    return er.async_get(hass).async_get_entity_id(platform, DOMAIN, unique_id)


async def _call(hass, domain, service, entity_id) -> None:
    await hass.services.async_call(domain, service, {"entity_id": entity_id}, blocking=True)


async def _ws(hass, hass_ws_client, entry, command, **data) -> dict:
    client = await hass_ws_client(hass)
    await client.send_json_auto_id(
        {"type": f"{DOMAIN}/{command}", "entry_id": entry.entry_id, **data}
    )
    return await client.receive_json()


@pytest.mark.parametrize(("platform", "uid"), [("button", WPS_UID), ("switch", LOCK_UID)])
async def test_the_entities_are_disabled_by_default(hass, fake_client, entry, platform, uid):
    fake_client.wps, fake_client.button_lock = OFF, False
    await _setup(hass, entry)

    assert er.async_get(hass).async_get(_entity_id(hass, platform, uid)).disabled_by is not None


async def test_a_box_without_them_is_asked_once(hass, fake_client, entry):
    coordinator = await _setup(hass, entry)
    for _ in range(12):
        await _poll(hass, coordinator)

    assert _entity_id(hass, "button", WPS_UID) is None
    assert _entity_id(hass, "switch", LOCK_UID) is None
    assert (fake_client.wps_reads, fake_client.button_lock_reads) == (1, 1)


@pytest.mark.parametrize(
    "error",
    [
        json.JSONDecodeError("no JSON", "<html>", 0),
        requests.HTTPError(response=Mock(status_code=404)),
    ],
)
async def test_a_refused_button_lock_is_asked_once(hass, fake_client, entry, error):
    fake_client.button_lock_error = error
    coordinator = await _setup(hass, entry)
    for _ in range(3):
        await _poll(hass, coordinator)

    assert fake_client.button_lock_reads == 1


async def test_a_box_that_does_not_answer_is_asked_again(hass, fake_client, entry):
    fake_client.wps_error = fake_client.button_lock_error = requests.ConnectionError("gone")
    coordinator = await _setup(hass, entry)
    fake_client.wps_error = fake_client.button_lock_error = None
    fake_client.wps, fake_client.button_lock = OFF, False
    await _poll(hass, coordinator)

    assert _entity_id(hass, "button", WPS_UID) is not None
    assert _entity_id(hass, "switch", LOCK_UID) is not None


async def test_the_button_starts_wps(hass, fake_client, entry):
    fake_client.wps = OFF
    _enable(hass, entry, "button", WPS_UID)
    await _setup(hass, entry)

    await _call(hass, "button", "press", _entity_id(hass, "button", WPS_UID))

    assert ("wps", "start") in fake_client.calls


async def test_a_refused_start_is_an_error(hass, fake_client, entry):
    fake_client.wps = OFF
    _enable(hass, entry, "button", WPS_UID)
    await _setup(hass, entry)
    fake_client.wps_refused = ValueError("WPS did not start")

    with pytest.raises(HomeAssistantError):
        await _call(hass, "button", "press", _entity_id(hass, "button", WPS_UID))


async def test_the_switch_locks_the_buttons(hass, fake_client, entry):
    fake_client.button_lock = False
    _enable(hass, entry, "switch", LOCK_UID)
    coordinator = await _setup(hass, entry)
    await _poll(hass, coordinator)
    entity_id = _entity_id(hass, "switch", LOCK_UID)
    assert hass.states.get(entity_id).state == "off"

    await _call(hass, "switch", "turn_on", entity_id)

    assert ("button_lock", True) in fake_client.calls
    assert hass.states.get(entity_id).state == "on"


async def test_after_a_failed_lock_the_next_poll_reads_the_box(hass, fake_client, entry):
    fake_client.button_lock = False
    _enable(hass, entry, "switch", LOCK_UID)
    coordinator = await _setup(hass, entry)
    await _poll(hass, coordinator)
    entity_id = _entity_id(hass, "switch", LOCK_UID)
    fake_client.button_lock_refused = requests.Timeout("late")
    fake_client.button_lock = True
    with pytest.raises(HomeAssistantError):
        await _call(hass, "switch", "turn_on", entity_id)

    await _poll(hass, coordinator)

    assert hass.states.get(entity_id).state == "on"


async def test_the_panel_reads_both(hass, hass_ws_client, fake_client, entry):
    fake_client.wps, fake_client.button_lock = OFF, True
    await _setup(hass, entry)

    result = (await _ws(hass, hass_ws_client, entry, "box/info"))["result"]

    assert result["wps"] == OFF
    assert result["button_lock"] is True


@pytest.mark.parametrize(("action", "state"), [("start", "active"), ("stop", "off")])
async def test_the_panel_starts_and_stops_wps(
    hass, hass_ws_client, fake_client, entry, action, state
):
    fake_client.wps = OFF
    await _setup(hass, entry)

    answer = await _ws(hass, hass_ws_client, entry, "box/wps", action=action)

    assert answer["result"] == {"wps": {"state": state}}
    assert ("wps", action) in fake_client.calls


async def test_the_panel_follows_wps(hass, hass_ws_client, fake_client, entry):
    fake_client.wps = OFF
    await _setup(hass, entry)
    fake_client.wps = {"state": "active"}  # started at the box

    answer = await _ws(hass, hass_ws_client, entry, "box/wps", action="status")

    assert answer["result"] == {"wps": {"state": "active"}}
    assert not [c for c in fake_client.calls if c[0] == "wps"]


async def test_the_panel_locks_the_buttons(hass, hass_ws_client, fake_client, entry):
    fake_client.button_lock = False
    await _setup(hass, entry)

    answer = await _ws(hass, hass_ws_client, entry, "box/button_lock", locked=True)

    assert answer["result"] == {"button_lock": True}


@pytest.mark.parametrize(
    ("command", "data"), [("box/wps", {"action": "start"}), ("box/button_lock", {"locked": True})]
)
async def test_without_the_right_nothing_is_changed(
    hass, hass_ws_client, fake_client, entry, command, data
):
    fake_client.wps, fake_client.button_lock = OFF, False
    fake_client.writable = False
    await _setup(hass, entry)

    answer = await _ws(hass, hass_ws_client, entry, command, **data)

    assert answer["success"] is False
    assert not [c for c in fake_client.calls if c[0] in ("wps", "button_lock")]
    assert (fake_client.wps_reads, fake_client.button_lock_reads) == (0, 0)
