"""The devices acknowledged as known: what is new stays new until it is ticked off."""

from dataclasses import replace
from unittest.mock import patch

from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers.storage import Store
from pytest_homeassistant_custom_component.common import MockConfigEntry

from custom_components.fritzbox_network.const import DOMAIN
from custom_components.fritzbox_network.known_devices import KnownDevices

NEW = "02:00:00:00:00:99"


async def _setup(hass, entry):
    await hass.config_entries.async_setup(entry.entry_id)
    await hass.async_block_till_done()
    return entry.runtime_data


def _key(entry):
    return f"{DOMAIN}.known.{entry.entry_id}"


def _join(fake_client, mac=NEW):
    fake_client.hosts = [
        *fake_client.hosts,
        replace(fake_client.hosts[0], mac=mac, mac_list=[mac], name="newcomer"),
    ]


async def _reload(hass, entry):
    await hass.config_entries.async_reload(entry.entry_id)
    await hass.async_block_till_done()
    return entry.runtime_data


async def test_baseline_marks_all_known(hass, hass_storage, fake_client, entry):
    coordinator = await _setup(hass, entry)

    assert coordinator.all_hosts
    assert not any(coordinator.known_devices.is_new(mac) for mac in coordinator.all_hosts)

    await hass.config_entries.async_unload(entry.entry_id)
    stored = hass_storage[_key(entry)]
    assert stored["version"] == 1
    assert sorted(stored["data"]["macs"]) == sorted(h.mac for h in fake_client.hosts)


async def test_later_host_is_new(hass, fake_client, entry):
    coordinator = await _setup(hass, entry)

    _join(fake_client)
    await coordinator.async_refresh()

    assert coordinator.known_devices.is_new(NEW)

    # it joined, and stays new over a restart
    coordinator = await _reload(hass, entry)
    assert coordinator.known_devices.is_new(NEW)


async def test_host_that_joined_while_stopped_is_new(hass, fake_client, entry):
    await _setup(hass, entry)
    await hass.config_entries.async_unload(entry.entry_id)

    _join(fake_client)
    coordinator = await _setup(hass, entry)

    assert coordinator.known_devices.is_new(NEW)


async def test_empty_first_list_sets_no_baseline(hass, hass_storage, fake_client, entry):
    hosts, fake_client.hosts = fake_client.hosts, []
    coordinator = await _setup(hass, entry)
    assert not coordinator.known_devices.is_new(NEW)

    # nothing can be ticked off and nothing is written while there is no baseline
    assert coordinator.known_devices.async_set([NEW], True) == []
    coordinator = await _reload(hass, entry)
    assert _key(entry) not in hass_storage

    fake_client.hosts = hosts
    await coordinator.async_refresh()
    assert not any(coordinator.known_devices.is_new(h.mac) for h in hosts)
    assert coordinator.known_devices.is_new(NEW)


async def test_broken_store_rebaselines(hass, hass_storage, fake_client, entry):
    hass_storage[_key(entry)] = {"version": 1, "key": _key(entry), "data": {"macs": "junk"}}

    coordinator = await _setup(hass, entry)

    assert not any(coordinator.known_devices.is_new(mac) for mac in coordinator.all_hosts)
    assert coordinator.known_devices.is_new(NEW)


async def test_unreadable_store_rebaselines(hass, fake_client, entry):
    load = Store.async_load

    async def _load(store):
        if store.key == _key(entry):
            raise HomeAssistantError("unreadable")
        return await load(store)

    with patch.object(Store, "async_load", _load):
        coordinator = await _setup(hass, entry)

    assert not any(coordinator.known_devices.is_new(mac) for mac in coordinator.all_hosts)
    assert coordinator.known_devices.is_new(NEW)


async def test_set_and_undo_survive_reload(hass, fake_client, entry):
    coordinator = await _setup(hass, entry)
    _join(fake_client)
    await coordinator.async_refresh()
    old = next(iter(coordinator.all_hosts))

    # any spelling; only what changes is told
    assert coordinator.known_devices.async_set([NEW.upper().replace(":", "-"), old], True) == [NEW]
    coordinator = await _reload(hass, entry)
    assert not coordinator.known_devices.is_new(NEW)

    assert coordinator.known_devices.async_set([NEW, NEW], False) == [NEW]
    coordinator = await _reload(hass, entry)
    assert coordinator.known_devices.is_new(NEW)


async def test_deleted_in_box_is_new_again(hass, fake_client, entry):
    coordinator = await _setup(hass, entry)
    host = next(h for h in coordinator.all_hosts.values() if not h.active)

    coordinator._forget_host(host.mac)  # noqa: SLF001

    assert coordinator.known_devices.is_new(host.mac)
    coordinator = await _reload(hass, entry)
    assert coordinator.known_devices.is_new(host.mac)


async def test_missing_host_stays_known(hass, fake_client, entry):
    coordinator = await _setup(hass, entry)
    hosts = fake_client.hosts
    gone = hosts[-1].mac

    fake_client.hosts = hosts[:-1]
    await coordinator.async_refresh()
    fake_client.hosts = hosts
    await coordinator.async_refresh()

    assert not coordinator.known_devices.is_new(gone)


async def test_a_tick_counts_for_its_box_only(hass):
    first = await KnownDevices.async_load(hass, "one")
    second = await KnownDevices.async_load(hass, "two")
    for known in (first, second):
        known.async_baseline(["02:00:00:00:00:01"])

    first.async_set([NEW], True)

    assert not first.is_new(NEW)
    assert second.is_new(NEW)


async def test_remove_entry_deletes_store(hass, hass_storage, fake_client, entry: MockConfigEntry):
    await _setup(hass, entry)

    await hass.config_entries.async_remove(entry.entry_id)
    await hass.async_block_till_done()

    assert _key(entry) not in hass_storage
