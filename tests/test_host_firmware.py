"""What the host list says about the firmware and the web page of a device."""

from dataclasses import replace

import pytest

from custom_components.fritzbox_network.models import parse_hosts
from custom_components.fritzbox_network.websocket_api import build_topology

from .conftest import LAN


def _xml(extra: str) -> str:
    return (
        "<List><Item><MACAddress>02:00:00:00:00:01</MACAddress>"
        f"<HostName>a</HostName>{extra}</Item></List>"
    )


@pytest.mark.parametrize(("flag", "expected"), [("1", True), ("0", False)])
def test_update_flag(flag, expected):
    host = parse_hosts(_xml(f"<X_AVM-DE_UpdateAvailable>{flag}</X_AVM-DE_UpdateAvailable>"))[0]
    assert host.update_available is expected


@pytest.mark.parametrize(
    ("url", "expected"),
    [
        ("http://192.168.178.2", "http://192.168.178.2"),
        ("https://device.fritz.box/ui", "https://device.fritz.box/ui"),
        ("javascript:alert(1)", None),
        ("ftp://192.168.178.2", None),
        ("", None),
    ],
)
def test_only_web_addresses_are_taken_over(url, expected):
    host = parse_hosts(_xml(f"<X_AVM-DE_URL>{url}</X_AVM-DE_URL>"))[0]
    assert host.web_url == expected


async def test_the_panel_gets_both(hass, fake_client, entry):
    fake_client.hosts = [
        replace(h, update_available=True, web_url="http://192.168.178.31") if h.mac == LAN else h
        for h in fake_client.hosts
    ]
    await hass.config_entries.async_setup(entry.entry_id)
    await hass.async_block_till_done(wait_background_tasks=True)

    clients = build_topology(hass, entry.runtime_data)["clients"]

    client = next(c for c in clients if c["mac"] == LAN)
    assert client["update_available"] is True
    assert client["web_url"] == "http://192.168.178.31"
