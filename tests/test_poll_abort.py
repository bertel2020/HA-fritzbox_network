"""A box that goes away in the middle of a poll is not asked for everything else."""

from __future__ import annotations

import pytest
import requests

from .conftest import FakeClient

# what a full poll reads after the list of the devices and the mesh
LATER = (
    "get_filter_profiles",
    "get_guest_wifi",
    "get_vpn",
    "get_routes",
    "get_firmware",
    "get_network",
    "get_upnp_enabled",
    "read_uptime",
    "get_wifi_networks",
    "get_port_rules",
    "get_cpu_temperature",
    "get_utilization",
    "get_ip_reservations",
)


async def _ready(hass, entry):
    await hass.config_entries.async_setup(entry.entry_id)
    await hass.async_block_till_done(wait_background_tasks=True)
    coordinator = entry.runtime_data
    coordinator._polls = 0  # everything is due
    return coordinator


def _record(client: FakeClient, errors: dict[str, Exception]) -> list[str]:
    asked: list[str] = []
    for name in ("get_internet", *LATER):
        real = getattr(client, name, None)

        def read(*args, _name=name, _real=real, **kwargs):
            asked.append(_name)
            if _name in errors:
                raise errors[_name]
            return _real(*args, **kwargs) if _real else None

        setattr(client, name, read)
    return asked


@pytest.mark.parametrize(
    "error",
    [
        requests.ConnectionError("gone"),
        requests.ConnectTimeout("gone"),
        requests.ReadTimeout("hangs"),
    ],
)
async def test_the_poll_stops_asking_a_box_that_is_gone(hass, fake_client, entry, error):
    coordinator = await _ready(hass, entry)
    asked = _record(fake_client, {name: error for name in ("get_internet", *LATER)})

    await coordinator.async_refresh()

    assert asked == ["get_filter_profiles", "get_internet"]
    assert coordinator.last_update_success


@pytest.mark.parametrize("error", [requests.ConnectionError("reset"), requests.ReadTimeout("slow")])
async def test_one_failed_answer_does_not_stop_the_poll(hass, fake_client, entry, error):
    coordinator = await _ready(hass, entry)
    asked = _record(fake_client, {"get_internet": error})

    await coordinator.async_refresh()

    assert "get_wifi_networks" in asked
    assert "get_firmware" in asked


async def test_a_web_interface_that_refuses_does_not_stop_the_poll(hass, fake_client, entry):
    """The VPN, the CPU and the fixed addresses come from another port than TR-064."""
    coordinator = await _ready(hass, entry)
    web = ("get_vpn", "get_cpu_temperature", "get_utilization", "get_ip_reservations")
    asked = _record(fake_client, {name: requests.ConnectionError("closed") for name in web})

    await coordinator.async_refresh()

    assert "get_routes" in asked
    assert "get_firmware" in asked
    assert "get_wifi_networks" in asked


async def test_the_next_poll_asks_again(hass, fake_client, entry):
    coordinator = await _ready(hass, entry)
    errors = {name: requests.ConnectionError("gone") for name in ("get_internet", *LATER)}
    asked = _record(fake_client, errors)
    await coordinator.async_refresh()
    errors.clear()
    asked.clear()

    await coordinator.async_refresh()

    assert "get_guest_wifi" in asked
