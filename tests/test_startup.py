"""What Home Assistant has to wait for when it starts."""

from __future__ import annotations

import asyncio
import threading

from pytest_homeassistant_custom_component.common import MockConfigEntry

from .conftest import FakeClient


async def test_start_does_not_wait_for_the_reads_after_the_setup(
    hass, entry: MockConfigEntry, fake_client: FakeClient
) -> None:
    """The second poll and the list of the ring buffer take long on some boxes."""
    release = threading.Event()
    reads: list[str] = []
    get_hosts = fake_client.get_hosts

    def slow_hosts():
        reads.append("hosts")
        if len(reads) > 1:
            release.wait(10)
        return get_hosts()

    def slow_interfaces():
        release.wait(10)
        return []

    fake_client.get_hosts = slow_hosts
    fake_client.get_capture_interfaces = slow_interfaces
    entry.add_to_hass(hass)
    try:
        assert await hass.config_entries.async_setup(entry.entry_id)
        # what the start of Home Assistant waits for: all but the background tasks
        await asyncio.wait_for(hass.async_block_till_done(), 2)
    finally:
        release.set()
        await hass.async_block_till_done(wait_background_tasks=True)
    assert len(reads) == 2
