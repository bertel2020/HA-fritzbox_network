"""Cases found by the code review of the backend."""

import errno
import json
import logging
import time
from unittest.mock import MagicMock, patch

import pytest
import requests

from custom_components import fritzbox_network as integration
from custom_components.fritzbox_network import pcap
from custom_components.fritzbox_network.api import FritzNetworkClient
from custom_components.fritzbox_network.capture import KEY_CAPTURES

from .test_ring import HEADER, _end, _holding, _holds, _packet, _setup, _until


def _client() -> FritzNetworkClient:
    client = FritzNetworkClient("192.0.2.1", None, "user", "secret")
    client._fc = MagicMock()
    return client


def _manager(hass, entry):
    return hass.data[KEY_CAPTURES][entry.entry_id]


@pytest.mark.parametrize("ask", [FritzNetworkClient._web_login, FritzNetworkClient.login_page])
def test_a_login_answer_that_is_no_xml_is_a_value_error(ask):
    client = _client()
    client._web_get = lambda path: "<html><body>starting"
    with pytest.raises(ValueError):
        ask(client)


async def test_a_capture_that_runs_on_reload_has_ended_before_the_new_manager_loads(
    hass, fake_client, entry
):
    def capture(interface, path, seconds, max_bytes, stop, progress, sink=None, bpf=""):
        stop.wait(5)
        time.sleep(0.3)
        raise ValueError("the box sent no data")

    fake_client.capture = capture
    await _setup(hass, entry)
    old = _manager(hass, entry)
    old.start("1-lan", 60, 5 * 1048576)
    await hass.async_add_executor_job(time.sleep, 0.1)
    await hass.config_entries.async_reload(entry.entry_id)

    assert not old.running
    assert [f["error"] for f in _manager(hass, entry).failures] == ["the box sent no data"]
    assert old._store is None  # the old manager must not write over the new one


async def test_the_save_on_reload_is_the_last_save_of_the_new_manager(hass, fake_client, entry):
    _holding(fake_client)
    await _setup(hass, entry)
    manager = _manager(hass, entry)
    manager.ring_start("1-lan", 5, 10 * 1048576)
    await _until(hass, lambda: _holds(hass, entry))
    await hass.config_entries.async_reload(entry.entry_id)
    await hass.async_block_till_done()

    assert _manager(hass, entry).last_saves[""]["cause"] == "unload"
    await _end(hass, entry)


@pytest.mark.parametrize("device", [None, "02:00:00:00:00:03"])
async def test_a_full_disk_leaves_no_half_ring_file(hass, fake_client, entry, device):
    _holding(fake_client)
    await _setup(hass, entry)
    manager = _manager(hass, entry)
    ring = manager.ring_start("1-lan", 5, 10 * 1048576, device)
    await _until(hass, lambda: _holds(hass, entry))

    def full(target, *args):
        target.write_bytes(HEADER + _packet(1) + b"xx")
        raise OSError(errno.ENOSPC, "No space left")

    if device:
        with patch.object(pcap, "filter_device", lambda src, target, *a: full(target)):
            with pytest.raises(ValueError):
                await manager.async_ring_save()
    else:
        ring.writer.save = full
        with pytest.raises(ValueError):
            await manager.async_ring_save()

    assert list(manager.directory.iterdir()) == []
    await _end(hass, entry)


async def test_a_full_disk_leaves_no_half_file_of_a_device_capture(hass, fake_client, entry):
    def capture(interface, path, *args, **kwargs):
        path.write_bytes(HEADER + _packet(1))
        return "time"

    def full(source, target, *args):
        target.write_bytes(HEADER)
        raise OSError(errno.ENOSPC, "No space left")

    fake_client.capture = capture
    await _setup(hass, entry)
    manager = _manager(hass, entry)
    with patch.object(pcap, "filter_device", full):
        manager.start("1-lan", 5, 1048576, "02:00:00:00:00:03")
        await _until(hass, lambda: not manager.running)
        await hass.async_block_till_done()

    assert list(manager.directory.iterdir()) == []


async def test_dropping_a_repeater_login_in_the_setup_does_not_reload_again(
    hass, fake_client, entry
):
    kept, dropped = "02:00:00:00:00:0e", "02:00:00:00:00:aa"
    login = {"username": "u", "password": "p"}
    hass.config_entries.async_update_entry(
        entry,
        data={**entry.data, "repeater_logins": {kept: login, dropped: login}},
        options={"repeaters": [kept]},
    )
    unloads = []
    real = integration.async_unload_entry

    async def unload(*args):
        unloads.append(args)
        return await real(*args)

    with patch.object(integration, "async_unload_entry", unload):
        await _setup(hass, entry)
        await hass.async_block_till_done(wait_background_tasks=True)
        assert unloads == []
    assert list(entry.data["repeater_logins"]) == [kept]


def _old_address_box(client, refused: str):
    """query.lua that refuses one session with 403 and lists one older address."""

    def login():
        client._web_sid = "new"
        return "new"

    def get(path):
        if f"sid={refused}&" in path:
            raise requests.HTTPError("403 Client Error")
        if "hosts=" in path:
            node = {"_node": "landevice1", "UID": "landevice1", "ip": "192.168.178.2"}
            return json.dumps({"hosts": [node | {"mac": "02:00:00:00:00:01"}]})
        entry = {"ip": "192.168.178.9", "addrtype": "IPv4", "lastused": "5"}
        return json.dumps({"landevice1": [entry]})

    client._web_login = login
    client._web_get = get


def test_a_refused_session_of_query_lua_is_renewed():
    client = _client()
    client._web_sid = "old"
    _old_address_box(client, "old")

    assert client.get_old_addresses()
    assert client._web_sid == "new"


def test_asking_for_a_fresh_list_passes_over_a_broken_line():
    client = _client()
    client._web_login = MagicMock(side_effect=requests.Timeout("slow"))
    assert client.get_old_addresses() is None
    _old_address_box(client, "-")

    assert client.get_old_addresses() is None  # the failure is left alone for a while
    assert client.get_old_addresses(0)


def test_the_session_id_is_masked_in_the_log_of_urllib3(caplog):
    caplog.set_level(logging.DEBUG)
    logging.getLogger("urllib3.connectionpool").debug(
        '%s://%s "%s %s"', "http", "box", "GET", "/query.lua?sid=abcdef0123456789&x=1"
    )

    assert "abcdef0123456789" not in caplog.text
    assert "sid=***" in caplog.text
