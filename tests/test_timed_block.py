"""Timed internet blocks: what is kept in the store."""

from datetime import UTC, datetime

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
