"""Repeaters the user chose to control: their own login, slow poll and entities on their device."""

from dataclasses import replace
from pathlib import Path
from unittest.mock import patch

from fritzconnection.core.exceptions import FritzActionError, FritzConnectionException
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers import device_registry as dr, entity_registry as er
import pytest

from custom_components.fritzbox_network.capture import (
    FILE_RE,
    CaptureManager,
    RepeaterClient,
    curate_repeater_interfaces,
)
from custom_components.fritzbox_network.const import DOMAIN
from custom_components.fritzbox_network.models import WifiNetwork

from .conftest import REPEATER

ID = REPEATER.replace(":", "")
# the header of an empty capture of Ethernet frames
PCAP = b"\xd4\xc3\xb2\xa1\x02\x00\x04\x00" + b"\0" * 8 + b"\xff\xff\0\0\x01\0\0\0"


class FakeRepeater:
    """What a repeater answers: only a few services, the login of the box works."""

    instances: list["FakeRepeater"] = []

    def __init__(self, host, port, username, password, use_tls=False, verify_tls=False):
        self.args = (host, port, username, password, use_tls)
        self.calls: list[tuple] = []
        self.uptime = 3 * 3600
        self.cpu = 65
        self.fail = False
        self.wifi = {
            "2_4ghz": WifiNetwork(True, "Home", "02:aa", "ax"),
            "5ghz": WifiNetwork(True, "Home", "02:ab", "ax"),
        }
        self.firmware = {"NewUpgradeAvailable": False}
        self.guest = None
        FakeRepeater.instances.append(self)

    def connect(self):
        self.calls.append(("connect",))
        if self.fail:
            raise FritzConnectionException("down")

    def read_uptime(self):
        return self.uptime

    def get_wifi_networks(self):
        return dict(self.wifi)

    def get_firmware(self):
        return dict(self.firmware)

    def get_guest_wifi_info(self):
        return None if self.guest is None else {"enabled": self.guest, "ssid": "Gast"}

    def set_guest_wifi(self, enabled):
        self.calls.append(("guest", enabled))
        self.guest = enabled

    def get_guest_wifi_qr(self):
        return b"\x89PNG-repeater"

    def get_cpu_temperature(self):
        self.calls.append(("cpu",))
        return self.cpu

    def set_wifi_enabled(self, key, enabled):
        self.calls.append(("wifi", key, enabled))
        if self.fail:
            raise FritzActionError("refused")

    def reboot(self):
        self.calls.append(("reboot",))
        if self.fail:
            raise FritzActionError("refused")

    def install_firmware(self):
        self.calls.append(("install",))


_plain_init = FakeRepeater.__init__


def _guest_init(self, *args, **kwargs):
    _plain_init(self, *args, **kwargs)
    self.guest = True


@pytest.fixture(autouse=True)
def repeater_client():
    FakeRepeater.instances = []
    with patch("custom_components.fritzbox_network.repeater.FritzNetworkClient", FakeRepeater):
        yield FakeRepeater


def _with_repeater(fake_client):
    fake_client.hosts = [
        *fake_client.hosts,
        replace(
            fake_client.hosts[0],
            mac=REPEATER,
            mac_list=[REPEATER],
            name="repeater",
            ip="192.0.2.77",
            active=True,
        ),
    ]


async def _setup(hass, entry, chosen=(REPEATER,)):
    hass.config_entries.async_update_entry(entry, options={"repeaters": list(chosen)})
    await hass.config_entries.async_setup(entry.entry_id)
    # the first poll of each repeater runs as a background task; wait for it, or the entities
    # of the repeater may not exist yet
    await hass.async_block_till_done(wait_background_tasks=True)
    return entry.runtime_data


async def _enable(hass, entry, *entity_ids):
    """Turn entities that are off by default on, and load the entry again, as the user would."""
    registry = er.async_get(hass)
    for entity_id in entity_ids:
        registry.async_update_entity(entity_id, disabled_by=None)
    await hass.config_entries.async_reload(entry.entry_id)
    await hass.async_block_till_done(wait_background_tasks=True)


async def test_a_chosen_repeater_is_asked_with_the_login_of_the_box_at_its_own_address(
    hass, fake_client, entry
):
    _with_repeater(fake_client)
    await _setup(hass, entry)

    (client,) = FakeRepeater.instances
    assert client.args == ("192.0.2.77", None, "user", "secret", False)


async def test_the_repeater_gets_its_entities_on_the_device_the_mesh_made(hass, fake_client, entry):
    _with_repeater(fake_client)
    await _setup(hass, entry)
    registry = er.async_get(hass)

    uptime = hass.states.get(f"sensor.fritz_{ID}_box_uptime")
    assert uptime is not None and uptime.state != "unknown"
    # its Wi-Fi comes from the box in a mesh: the switches are there but off by default
    for band in ("2_4ghz", "5ghz"):
        wifi = registry.async_get(f"switch.fritz_{ID}_wifi_{band}")
        assert wifi is not None and wifi.disabled_by == er.RegistryEntryDisabler.INTEGRATION
        assert hass.states.get(f"switch.fritz_{ID}_wifi_{band}") is None
    assert hass.states.get(f"update.fritz_{ID}_firmware").state == "off"
    reboot = registry.async_get(f"button.fritz_{ID}_reboot")
    assert reboot is not None and reboot.disabled_by == er.RegistryEntryDisabler.INTEGRATION
    # one device: the one of the mesh node, not a second one
    device = dr.async_get(hass).async_get_device_by_identifier((DOMAIN, REPEATER), entry.entry_id)
    assert device is not None
    entities = er.async_entries_for_device(registry, device.id, include_disabled_entities=True)
    assert {e.unique_id for e in entities} >= {
        f"SERIAL1_{REPEATER}_wifi_5ghz",
        f"SERIAL1_{REPEATER}_box_uptime",
    }


async def test_a_repeater_that_is_not_chosen_is_not_asked_and_has_no_controls(
    hass, fake_client, entry
):
    _with_repeater(fake_client)
    await _setup(hass, entry, chosen=())

    assert FakeRepeater.instances == []
    assert hass.states.get(f"switch.fritz_{ID}_wifi_5ghz") is None


async def test_a_wifi_switch_of_the_repeater_switches_and_shows_at_once(hass, fake_client, entry):
    _with_repeater(fake_client)
    await _setup(hass, entry)
    entity_id = f"switch.fritz_{ID}_wifi_5ghz"
    await _enable(hass, entry, entity_id)
    (client,) = FakeRepeater.instances[-1:]

    await hass.services.async_call("switch", "turn_off", {"entity_id": entity_id}, blocking=True)
    await hass.async_block_till_done()

    assert ("wifi", "5ghz", False) in client.calls
    assert hass.states.get(entity_id).state == "off"


async def test_the_repeater_restarts_and_installs_firmware_when_asked(hass, fake_client, entry):
    _with_repeater(fake_client)
    await _setup(hass, entry)
    (client,) = FakeRepeater.instances
    registry = er.async_get(hass)
    registry.async_update_entity(f"button.fritz_{ID}_reboot", disabled_by=None)
    await hass.config_entries.async_reload(entry.entry_id)
    await hass.async_block_till_done()
    client = FakeRepeater.instances[-1]
    client.firmware = {"NewUpgradeAvailable": True, "NewX_AVM-DE_Version": "8.30"}
    await entry.runtime_data.repeaters[REPEATER].async_refresh()
    await hass.async_block_till_done()

    await hass.services.async_call(
        "button", "press", {"entity_id": f"button.fritz_{ID}_reboot"}, blocking=True
    )
    assert ("reboot",) in client.calls
    await hass.services.async_call(
        "update", "install", {"entity_id": f"update.fritz_{ID}_firmware"}, blocking=True
    )
    assert ("install",) in client.calls

    client.fail = True
    with pytest.raises(HomeAssistantError):
        await hass.services.async_call(
            "button", "press", {"entity_id": f"button.fritz_{ID}_reboot"}, blocking=True
        )


async def test_the_cpu_temperature_is_asked_once_and_read_only_while_its_sensor_is_on(
    hass, fake_client, entry
):
    _with_repeater(fake_client)
    await _setup(hass, entry)
    (client,) = FakeRepeater.instances
    registry = er.async_get(hass)
    reg = registry.async_get(f"sensor.fritz_{ID}_cpu_temperature")
    assert reg is not None and reg.disabled_by == er.RegistryEntryDisabler.INTEGRATION
    assert client.calls.count(("cpu",)) == 1

    registry.async_update_entity(reg.entity_id, disabled_by=None)
    await hass.config_entries.async_reload(entry.entry_id)
    await hass.async_block_till_done()
    coordinator = entry.runtime_data.repeaters[REPEATER]
    await coordinator.async_refresh()
    await hass.async_block_till_done()
    assert hass.states.get(f"sensor.fritz_{ID}_cpu_temperature").state == "65"


async def test_a_repeater_without_the_sensor_gets_no_temperature_entity(hass, fake_client, entry):
    _with_repeater(fake_client)
    with patch.object(FakeRepeater, "get_cpu_temperature", lambda self: None):
        await _setup(hass, entry)
    assert er.async_get(hass).async_get(f"sensor.fritz_{ID}_cpu_temperature") is None


async def test_a_repeater_that_does_not_answer_makes_only_its_own_entities_unavailable(
    hass, fake_client, entry
):
    _with_repeater(fake_client)
    await _setup(hass, entry)
    await _enable(hass, entry, f"switch.fritz_{ID}_wifi_5ghz")
    coordinator = entry.runtime_data
    repeater = coordinator.repeaters[REPEATER]
    repeater.client = None  # connect again, as after any failure
    with patch.object(FakeRepeater, "connect", side_effect=FritzConnectionException("down")):
        await repeater.async_refresh()
        await hass.async_block_till_done()

    assert hass.states.get(f"switch.fritz_{ID}_wifi_5ghz").state == "unavailable"
    assert hass.states.get("sensor.fritz_network_devices_total").state != "unavailable"


async def test_a_new_address_of_the_repeater_is_followed(hass, fake_client, entry):
    _with_repeater(fake_client)
    coordinator = await _setup(hass, entry)
    fake_client.hosts = [
        replace(h, ip="192.0.2.99") if h.mac == REPEATER else h for h in fake_client.hosts
    ]
    await coordinator.async_refresh()
    await hass.async_block_till_done()
    await coordinator.repeaters[REPEATER].async_refresh()

    assert FakeRepeater.instances[-1].args[0] == "192.0.2.99"


async def test_without_the_right_to_change_settings_no_repeater_is_controlled(
    hass, fake_client, entry
):
    fake_client.writable = False
    _with_repeater(fake_client)
    coordinator = await _setup(hass, entry)

    assert coordinator.repeaters == {}
    assert FakeRepeater.instances == []


async def test_the_options_offer_the_repeaters_of_the_mesh(hass, fake_client, entry):
    _with_repeater(fake_client)
    await _setup(hass, entry, chosen=())
    result = await hass.config_entries.options.async_init(entry.entry_id)

    schema = {str(k): k for k in result["data_schema"].schema}
    field = result["data_schema"].schema[schema["repeaters"]]
    values = [o["value"] for o in field.config["options"]]
    assert REPEATER in values


async def test_a_repeater_with_a_guest_network_gets_its_switch_and_qr_code(
    hass, fake_client, entry
):
    _with_repeater(fake_client)
    with patch.object(FakeRepeater, "__init__", _guest_init):
        await _setup(hass, entry)
        switch_id = f"switch.fritz_{ID}_guest_wifi"
        assert hass.states.get(switch_id) is None  # off by default, like the bands
        await _enable(hass, entry, switch_id)
    (client,) = FakeRepeater.instances[-1:]
    assert hass.states.get(switch_id).state == "on"
    assert hass.states.get(f"image.fritz_{ID}_guest_wifi_qr") is None  # off by default

    await hass.services.async_call("switch", "turn_off", {"entity_id": switch_id}, blocking=True)
    await hass.async_block_till_done()
    assert ("guest", False) in client.calls
    assert hass.states.get(switch_id).state == "off"


async def test_a_repeater_without_a_guest_network_gets_neither(hass, fake_client, entry):
    _with_repeater(fake_client)
    await _setup(hass, entry)
    assert hass.states.get(f"switch.fritz_{ID}_guest_wifi") is None


async def test_a_capture_is_recorded_on_a_repeater(
    hass, hass_ws_client, fake_client, repeater_client, entry, monkeypatch
):
    def interfaces(self):
        return [
            {"id": "1-ath0", "label": "ath0"},
            {"id": "1-ath1", "label": "ath1"},
            {"id": "1-lan", "label": "lan"},
            {"id": "1-wifi0", "label": "wifi0"},
            {"id": "4-131", "label": "AP (2.4 GHz, ath0) - Schnittstelle 0"},
        ]

    def capture(self, interface, path, seconds, max_bytes, stop, progress, sink=None):
        Path(path).write_bytes(PCAP)
        progress(len(PCAP))
        return "time"

    monkeypatch.setattr(repeater_client, "get_capture_interfaces", interfaces, raising=False)
    monkeypatch.setattr(repeater_client, "capture", capture, raising=False)
    _with_repeater(fake_client)
    await _setup(hass, entry)
    client = await hass_ws_client(hass)

    async def call(command, **data):
        await client.send_json_auto_id(
            {"type": f"{DOMAIN}/capture/{command}", "entry_id": entry.entry_id, **data}
        )
        return await client.receive_json()

    status = (await call("status"))["result"]
    [source] = status["repeaters"]
    assert source["source"] == REPEATER
    assert [(i["id"], i["band"]) for i in source["interfaces"]] == [
        ("1-ath0", "2_4ghz"),
        ("1-ath1", None),
        ("1-lan", None),
    ]

    started = await call("start", source=REPEATER, interface="1-ath0", seconds=30, mb=10)
    assert started["success"]
    await hass.async_block_till_done()

    status = (await call("status"))["result"]
    assert status["job"] is None  # the box recorded nothing
    assert status["repeaters"][0]["job"]["state"] == "done"
    [kept] = status["files"]
    assert kept["source"] == REPEATER
    assert kept["interface_id"] == "1-ath0"
    assert FILE_RE.match(kept["name"]) and kept["name"].startswith("r")
    assert not [c for c in fake_client.calls if c[0] == "capture"]

    assert (await call("delete", name=kept["name"]))["success"]
    unknown = await call("start", source="00:00:00:00:00:00", interface="1-lan", seconds=30, mb=10)
    assert unknown["error"]["code"] == "not_found"
    await hass.config_entries.async_unload(entry.entry_id)


async def test_a_repeater_is_listed_by_the_name_it_has_now(hass, tmp_path):
    """At the setup the mesh may not tell the name yet: it must not stay the MAC."""
    known = [REPEATER]
    box = CaptureManager(hass, "entry", None)
    repeater = box.add_repeater(REPEATER, lambda: None, lambda: known[0])
    assert repeater.source_name == REPEATER
    assert box.name_of(REPEATER, "Kept") == "Kept"  # not known now: what the entry kept

    known[0] = "Repeater Flur"
    box._remember_failure("1-lan", "x")
    repeater._remember_failure("1-ath0", "y")
    assert repeater.source_name == "Repeater Flur"
    assert box.name_of(REPEATER, REPEATER) == "Repeater Flur"
    assert box.name_of("00:00:00:00:00:00", "Gone") == "Gone"
    assert [f["source_name"] for f in box.failure_list()] == ["Repeater Flur", None]


async def test_a_repeater_without_a_connection_says_so(tmp_path):
    source = RepeaterClient(lambda: None)
    with pytest.raises(ValueError, match="not connected"):
        source.get_capture_interfaces()


def test_a_repeater_without_access_points_of_the_known_name_offers_its_network():
    found = [{"id": "1-wl0", "label": "wl0"}, {"id": "4-1", "label": "Radio"}]
    assert [i["id"] for i in curate_repeater_interfaces(found)] == ["1-wl0"]
