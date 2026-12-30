"""The icon chosen by hand for a device: kept per box, in the topology of the panel and card."""

from unittest.mock import patch

import pytest
from pytest_homeassistant_custom_component.common import MockConfigEntry

from custom_components.fritzbox_network.const import DOMAIN
from custom_components.fritzbox_network.websocket_api import build_topology

from .conftest import LAN, WLAN, FakeClient
from .test_panel_api import _call

KIND = f"{DOMAIN}/device_kind"


async def _setup(hass, entry):
    await hass.config_entries.async_setup(entry.entry_id)
    await hass.async_block_till_done()
    return entry.runtime_data


async def _choose(client, entry, kind, mac=LAN):
    return await _call(client, KIND, entry_id=entry.entry_id, mac=mac, kind=kind)


def _kind(hass, entry, mac=LAN):
    topology = build_topology(hass, entry.runtime_data)
    return next(c for c in topology["clients"] if c["mac"] == mac)["icon_kind"]


def _key(entry):
    return f"{DOMAIN}.kinds.{entry.entry_id}"


async def test_a_chosen_kind_comes_back_with_the_topology(hass, hass_ws_client, fake_client, entry):
    await _setup(hass, entry)
    client = await hass_ws_client(hass)
    assert _kind(hass, entry) is None

    # another spelling of the MAC means the same device
    result = await _choose(client, entry, "speaker", mac=LAN.upper().replace(":", "-"))

    assert result["success"] is True
    assert _kind(hass, entry) == "speaker"
    assert _kind(hass, entry, WLAN) is None


async def test_the_open_panel_is_told_at_once(hass, hass_ws_client, fake_client, entry):
    await _setup(hass, entry)
    panel = await hass_ws_client(hass)
    await panel.send_json_auto_id({"type": f"{DOMAIN}/subscribe_topology"})
    await panel.receive_json()
    await panel.receive_json()
    client = await hass_ws_client(hass)

    await _choose(client, entry, "speaker")

    event = (await panel.receive_json())["event"]
    assert next(c for c in event["clients"] if c["mac"] == LAN)["icon_kind"] == "speaker"


async def test_null_forgets_the_choice(hass, hass_ws_client, hass_storage, fake_client, entry):
    await _setup(hass, entry)
    client = await hass_ws_client(hass)
    await _choose(client, entry, "speaker")

    result = await _choose(client, entry, None)

    assert result["success"] is True
    assert _kind(hass, entry) is None
    await hass.config_entries.async_unload(entry.entry_id)
    assert hass_storage[_key(entry)]["data"] == {"kinds": {}}


async def test_only_an_admin_may_choose(hass, hass_ws_client, hass_admin_user, fake_client, entry):
    await _setup(hass, entry)
    hass_admin_user.groups = []
    client = await hass_ws_client(hass)

    result = await _choose(client, entry, "speaker")

    assert result["success"] is False
    assert result["error"]["code"] == "unauthorized"
    assert _kind(hass, entry) is None


@pytest.mark.parametrize("kind", ["", "Speaker", "a b", "x" * 25, "tv\n", 5])
async def test_a_kind_that_is_no_identifier_is_refused(
    hass, hass_ws_client, fake_client, entry, kind
):
    await _setup(hass, entry)
    client = await hass_ws_client(hass)

    result = await _choose(client, entry, kind)

    assert result["error"]["code"] == "invalid_format"
    assert _kind(hass, entry) is None


@pytest.mark.parametrize(
    "mac", ["", "speaker", "x" * 5000, LAN + ":01", LAN + "\n", "02:00:00:00:00:0g"]
)
async def test_what_is_no_mac_is_refused(
    hass, hass_ws_client, hass_storage, fake_client, entry, mac
):
    await _setup(hass, entry)
    client = await hass_ws_client(hass)

    result = await _choose(client, entry, "speaker", mac=mac)

    assert result["error"]["code"] == "invalid_format"
    await hass.config_entries.async_unload(entry.entry_id)
    assert _key(entry) not in hass_storage


async def test_a_choice_touches_only_its_box(hass, hass_ws_client, fake_client, entry):
    second = MockConfigEntry(
        domain=DOMAIN,
        unique_id="SERIAL2",
        title="Box B",
        data={"host": "192.168.2.1", "username": "u", "password": "p"},
    )
    second.add_to_hass(hass)
    other = FakeClient()
    other.serial_number = "SERIAL2"
    with patch(
        "custom_components.fritzbox_network.FritzNetworkClient",
        side_effect=lambda **kw: other if kw["host"] == "192.168.2.1" else fake_client,
    ):
        await _setup(hass, entry)
    client = await hass_ws_client(hass)

    await _choose(client, second, "speaker")

    assert _kind(hass, second) == "speaker"
    assert _kind(hass, entry) is None


async def test_an_unknown_box_is_refused(hass, hass_ws_client, fake_client, entry):
    await _setup(hass, entry)
    client = await hass_ws_client(hass)

    result = await _call(client, KIND, entry_id="nope", mac=LAN, kind="speaker")

    assert result["error"]["code"] == "not_found"


async def test_the_kind_survives_a_reload(hass, hass_ws_client, fake_client, entry):
    await _setup(hass, entry)
    client = await hass_ws_client(hass)
    await _choose(client, entry, "speaker")

    await hass.config_entries.async_reload(entry.entry_id)
    await hass.async_block_till_done()

    assert _kind(hass, entry) == "speaker"


@pytest.mark.parametrize(
    "data", [{"kinds": ["speaker"]}, {"other": 1}, {"kinds": {LAN: 5, WLAN: "No Kind"}}]
)
async def test_a_broken_store_does_not_stop_the_setup(hass, hass_storage, fake_client, entry, data):
    hass_storage[_key(entry)] = {"version": 1, "key": _key(entry), "data": data}

    await _setup(hass, entry)

    assert _kind(hass, entry) is None
    assert _kind(hass, entry, WLAN) is None


async def test_the_store_loads_only_macs(hass, hass_storage, fake_client, entry):
    kinds = {LAN.upper().replace(":", "-"): "speaker", "no mac": "tv", "x" * 5000: "tv"}
    hass_storage[_key(entry)] = {"version": 1, "key": _key(entry), "data": {"kinds": kinds}}

    coordinator = await _setup(hass, entry)

    assert _kind(hass, entry) == "speaker"
    assert coordinator.device_kinds.get("no mac") is None
    assert coordinator.device_kinds.get("x" * 5000) is None


async def test_removing_the_entry_deletes_the_choices(
    hass, hass_ws_client, hass_storage, fake_client, entry
):
    await _setup(hass, entry)
    client = await hass_ws_client(hass)
    await _choose(client, entry, "speaker")

    await hass.config_entries.async_remove(entry.entry_id)
    await hass.async_block_till_done()

    assert _key(entry) not in hass_storage
