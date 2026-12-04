"""The ring buffer: a capture that holds the last minutes, saved on demand or by a trigger."""

from datetime import timedelta
import json
import struct
import threading
import time

from homeassistant.util import dt as dt_util
import pytest
from pytest_homeassistant_custom_component.common import async_fire_time_changed

from custom_components.fritzbox_network import pcap
from custom_components.fritzbox_network.api import FilterRejected
from custom_components.fritzbox_network.capture import (
    KEY_CAPTURES,
    InvalidFilter,
    SegmentWriter,
    clean_bpf,
    meta_path,
)
from custom_components.fritzbox_network.const import DOMAIN

STATUS = f"{DOMAIN}/capture/status"
START = f"{DOMAIN}/capture/start"
RING_START = f"{DOMAIN}/capture/ring_start"
RING_STOP = f"{DOMAIN}/capture/ring_stop"
RING_SAVE = f"{DOMAIN}/capture/ring_save"

HEADER = b"\xd4\xc3\xb2\xa1\x02\x00\x04\x00" + b"\0" * 8 + b"\xff\xff\0\0\x01\0\0\0"


def _packet(n: int, size: int = 60) -> bytes:
    return struct.pack("<IIII", 100 + n, 0, size, size) + bytes([n % 256]) * size


class Clock:
    now = 0.0

    def __call__(self) -> float:
        return self.now


def _count(path) -> int:
    return sum(1 for _ in pcap.Reader(path).packets())


def test_the_stream_is_cut_into_segments_and_old_ones_go(tmp_path):
    clock = Clock()
    writer = SegmentWriter(window_seconds=60, max_bytes=10**9, clock=clock)
    stream = HEADER + b"".join(_packet(n) for n in range(10))
    # odd pieces: a packet is never cut where it is written
    for start in range(0, len(stream), 37):
        writer.feed(stream[start : start + 37])
    assert len(writer._segments) == 1
    for n in range(10, 40):
        clock.now += 10  # a segment of 30 s holds three packets
        writer.feed(_packet(n))
    files = writer._segments
    # what is older than the window (60 s) is gone, the newest stays
    assert 2 <= len(files) <= 4
    saved = tmp_path / "saved.pcap"
    writer.save(saved)
    count = _count(saved)
    assert 6 <= count <= 12
    assert writer.status()["bytes"] > 0
    writer.close()
    assert not writer._segments
    assert [p.name for p in tmp_path.iterdir()] == ["saved.pcap"]  # nothing else on the disk


def test_the_size_limit_drops_segments_too(tmp_path):
    clock = Clock()
    writer = SegmentWriter(window_seconds=10**6, max_bytes=2 * 1024 * 1024)
    writer._clock = clock
    writer.new_stream()
    writer.feed(HEADER)
    for n in range(60):
        clock.now += 1
        writer.feed(_packet(n, 60000))
    held = sum(seg["bytes"] for seg in writer._segments)
    assert held <= 2 * 1024 * 1024 + 60016 * 2
    writer.close()


def test_a_ring_that_holds_nothing_cannot_be_saved(tmp_path):
    writer = SegmentWriter(60, 10**6)
    try:
        writer.save(tmp_path / "x.pcap")
    except ValueError:
        return
    raise AssertionError("expected ValueError")


async def _setup(hass, entry):
    await hass.config_entries.async_setup(entry.entry_id)
    await hass.async_block_till_done()


async def _call(client, command, **data):
    await client.send_json_auto_id({"type": command, **data})
    return await client.receive_json()


async def test_the_ring_buffer_runs_is_saved_and_stopped(hass, hass_ws_client, fake_client, entry):
    await _setup(hass, entry)
    client = await hass_ws_client(hass)
    eid = entry.entry_id

    status = (await _call(client, STATUS, entry_id=eid))["result"]
    assert status["ring"] == {"active": False}

    started = await _call(client, RING_START, entry_id=eid, interface="1-lan", minutes=5, mb=50)
    assert started["success"]
    assert started["result"]["ring"]["active"]
    await hass.async_block_till_done(wait_background_tasks=False)

    # the box records one thing at a time
    busy = await _call(client, START, entry_id=eid, interface="1-lan", seconds=30, mb=10)
    assert not busy["success"]
    assert busy["error"]["code"] == "busy"
    again = await _call(client, RING_START, entry_id=eid, interface="1-lan", minutes=5, mb=50)
    assert again["error"]["code"] == "busy"

    # wait until the fake box has delivered its packets
    for _ in range(50):
        manager = hass.data[KEY_CAPTURES][eid]
        if manager.ring and manager.ring.writer.status()["bytes"] > 24:
            break
        await hass.async_add_executor_job(lambda: __import__("time").sleep(0.05))
    saved = await _call(client, RING_SAVE, entry_id=eid)
    assert saved["success"]
    files = saved["result"]["files"]
    assert len(files) == 1
    assert files[0]["ring"] is True
    assert files[0]["name"].endswith("-ring.pcap")
    assert _count(manager.directory / files[0]["name"]) == 3
    assert saved["result"]["ring"]["active"]  # it goes on recording

    stopped = await _call(client, RING_STOP, entry_id=eid)
    assert stopped["success"]
    await hass.async_block_till_done()
    status = (await _call(client, STATUS, entry_id=eid))["result"]
    assert status["ring"] == {"active": False}
    assert not (manager.directory / "ring").exists() or not list(
        (manager.directory / "ring").iterdir()
    )
    # the saved file stays, and a capture can be started again
    assert len(status["files"]) == 1
    again = await _call(client, START, entry_id=eid, interface="1-lan", seconds=30, mb=10)
    assert again["success"]


async def test_saving_an_idle_ring_buffer_is_refused(hass, hass_ws_client, fake_client, entry):
    await _setup(hass, entry)
    client = await hass_ws_client(hass)
    result = await _call(client, RING_SAVE, entry_id=entry.entry_id)
    assert not result["success"]


async def test_the_trigger_entity_saves_the_ring_buffer_after_the_wait(hass, fake_client, entry):
    hass.states.async_set("binary_sensor.nas", "on")
    hass.config_entries.async_update_entry(
        entry,
        options={
            **entry.options,
            "ring_autostart": True,
            "ring_trigger": "binary_sensor.nas",
            "ring_trigger_state": "off",
            "ring_after": 5,
        },
    )
    await _setup(hass, entry)
    manager = hass.data[KEY_CAPTURES][entry.entry_id]
    assert manager.ring_active
    for _ in range(50):
        if manager.ring.writer.status()["bytes"] > 24:
            break
        await hass.async_add_executor_job(lambda: __import__("time").sleep(0.05))

    # a change to another state does nothing
    hass.states.async_set("binary_sensor.nas", "unavailable")
    await hass.async_block_till_done()
    async_fire_time_changed(hass, dt_util.utcnow() + timedelta(seconds=10))
    await hass.async_block_till_done()
    assert manager.files() == []

    hass.states.async_set("binary_sensor.nas", "off")
    await hass.async_block_till_done()
    assert manager.files() == []  # not yet: it waits
    async_fire_time_changed(hass, dt_util.utcnow() + timedelta(seconds=10))
    await hass.async_block_till_done(wait_background_tasks=False)
    assert len(manager.files()) == 1
    assert manager.files()[0]["ring"] is True

    await hass.config_entries.async_unload(entry.entry_id)
    await hass.async_block_till_done()
    assert not (manager.directory / "ring").exists() or not list(
        (manager.directory / "ring").iterdir()
    )


async def test_a_trigger_save_that_fails_is_listed_and_warned(hass, fake_client, entry, caplog):
    hass.states.async_set("binary_sensor.nas", "on")
    hass.config_entries.async_update_entry(
        entry,
        options={**entry.options, "ring_trigger": "binary_sensor.nas", "ring_after": 5},
    )
    await _setup(hass, entry)
    manager = hass.data[KEY_CAPTURES][entry.entry_id]
    # a ring buffer narrowed to a device that sends nothing: the save keeps nothing
    manager.ring_start("1-lan", 5, 50 * 1048576, "aa:bb:cc:dd:ee:99", (), "Drucker")
    for _ in range(50):
        if manager.ring.writer.status()["bytes"] > 24:
            break
        await hass.async_add_executor_job(lambda: __import__("time").sleep(0.05))

    hass.states.async_set("binary_sensor.nas", "off")
    await hass.async_block_till_done()
    async_fire_time_changed(hass, dt_util.utcnow() + timedelta(seconds=10))
    await hass.async_block_till_done(wait_background_tasks=False)

    assert manager.files() == []
    [failure] = manager.failures
    assert failure["ring"] is True
    assert failure["trigger"] == "binary_sensor.nas"
    assert failure["device_name"] == "Drucker"
    assert "ring buffer was not saved after binary_sensor.nas" in caplog.text
    manager.ring_stop()
    await hass.async_block_till_done()


async def test_a_saved_ring_buffer_names_its_trigger_and_packets(hass, fake_client, entry):
    await _setup(hass, entry)
    manager = hass.data[KEY_CAPTURES][entry.entry_id]
    manager.ring_start("1-lan", 5, 50 * 1048576)
    for _ in range(50):
        if manager.ring.writer.status()["bytes"] > 24:
            break
        await hass.async_add_executor_job(lambda: __import__("time").sleep(0.05))

    await manager.async_ring_save(trigger="binary_sensor.nas")
    [item] = await hass.async_add_executor_job(manager.files)
    assert (item["ring"], item["trigger"], item["packets"]) == (True, "binary_sensor.nas", 3)
    assert item["cause"] == "trigger"
    assert item["seconds"] == 2.0
    manager.ring_stop()
    await hass.async_block_till_done()


async def test_ending_the_ring_buffer_saves_what_it_holds() -> None:
    """The ring buffer never drops what it holds: ending it keeps it as a capture first."""
    from custom_components.fritzbox_network.capture import CaptureManager

    class Writer:
        def status(self):
            return {"bytes": 10}

    class Stop:
        def __init__(self):
            self.is_set_ = False

        def set(self):
            self.is_set_ = True

    manager = CaptureManager.__new__(CaptureManager)
    ring = type("R", (), {"writer": Writer(), "stop": Stop()})()
    manager.ring = ring
    saved = []

    async def save(trigger=None, cause="button"):
        saved.append((trigger, cause))
        return "x-ring.pcap"

    manager.async_ring_save = save
    assert await manager.async_ring_stop() == "x-ring.pcap"
    assert saved == [(None, "stop")]
    assert ring.stop.is_set_


async def test_the_ring_buffer_is_saved_and_ended_when_home_assistant_stops(
    hass, fake_client, entry
):
    ended = threading.Event()

    def capture(interface, path, seconds, max_bytes, stop, progress, sink=None):
        sink(HEADER + _packet(1))
        if stop.wait(5):
            ended.set()
        return "stopped"

    fake_client.capture = capture
    await _setup(hass, entry)
    manager = hass.data[KEY_CAPTURES][entry.entry_id]
    ring = manager.ring_start("1-lan", 5, 10 * 1048576)
    for _ in range(100):
        if ring.writer.status()["bytes"]:
            break
        await hass.async_add_executor_job(time.sleep, 0.02)
    directory = manager.directory

    await hass.async_stop(force=True)

    assert ring.stop.is_set()
    assert ended.wait(1)
    [saved] = directory.glob("*-ring.pcap")
    assert json.loads(meta_path(saved).read_text())["cause"] == "shutdown"
    assert entry.entry_id not in hass.data[KEY_CAPTURES]


@pytest.mark.parametrize(
    ("end", "cause"), [("save", "button"), ("stop", "stop"), ("unload", "unload")]
)
async def test_a_saved_ring_buffer_says_what_saved_it(hass, fake_client, entry, end, cause):
    def capture(interface, path, seconds, max_bytes, stop, progress, sink=None):
        sink(HEADER + _packet(1))
        stop.wait(5)
        return "stopped"

    fake_client.capture = capture
    await _setup(hass, entry)
    manager = hass.data[KEY_CAPTURES][entry.entry_id]
    ring = manager.ring_start("1-lan", 5, 10 * 1048576)
    for _ in range(100):
        if ring.writer.status()["bytes"]:
            break
        await hass.async_add_executor_job(time.sleep, 0.02)

    if end == "save":
        await manager.async_ring_save()
    elif end == "stop":
        await manager.async_ring_stop()
    else:
        await hass.config_entries.async_unload(entry.entry_id)

    [item] = await hass.async_add_executor_job(manager.files)
    assert (item["ring"], item["trigger"], item["cause"]) == (True, None, cause)
    manager.ring_stop()
    await hass.async_block_till_done()


def test_a_record_that_claims_too_much_is_not_a_stream(tmp_path):
    import pytest

    writer = SegmentWriter(window_seconds=60, max_bytes=10**9, clock=Clock())
    bad = struct.pack("<IIII", 100, 0, 10**9, 10**9)
    with pytest.raises(ValueError):
        writer.feed(HEADER + bad + b"x" * 100)


@pytest.mark.parametrize("end", ["unload", "shutdown"])
async def test_nothing_is_saved_on_reload_or_stop_when_switched_off(hass, fake_client, entry, end):
    ended = threading.Event()

    def capture(interface, path, seconds, max_bytes, stop, progress, sink=None):
        sink(HEADER + _packet(1))
        if stop.wait(5):
            ended.set()
        return "stopped"

    fake_client.capture = capture
    hass.config_entries.async_update_entry(
        entry, options={**entry.options, "ring_save_on_end": False}
    )
    await _setup(hass, entry)
    manager = hass.data[KEY_CAPTURES][entry.entry_id]
    ring = manager.ring_start("1-lan", 5, 10 * 1048576)
    for _ in range(100):
        if ring.writer.status()["bytes"]:
            break
        await hass.async_add_executor_job(time.sleep, 0.02)
    directory = manager.directory

    if end == "shutdown":
        await hass.async_stop(force=True)
    else:
        await hass.config_entries.async_unload(entry.entry_id)
        await hass.async_block_till_done()

    assert ring.stop.is_set()
    assert ended.wait(1)
    assert list(directory.glob("*.pcap")) == []


def test_a_packet_filter_is_cleaned_and_checked():
    assert clean_bpf("  host 192.168.178.21\n  or (udp port 53) ") == (
        "host 192.168.178.21 or (udp port 53)"
    )
    assert clean_bpf(None) == ""
    for bad in ("host a; reboot", "host $(x)", 'host "a"', "(arp", "arp)", "arp or", "a" * 513):
        with pytest.raises(InvalidFilter):
            clean_bpf(bad)


def test_a_filtered_ring_forgets_old_packets_while_nothing_arrives(tmp_path):
    clock = Clock()
    writer = SegmentWriter(window_seconds=60, max_bytes=10**9, clock=clock, expire=True)
    writer.feed(HEADER + _packet(1))
    clock.now = 59
    assert writer.status()["bytes"] > 0
    clock.now = 61
    assert writer.status()["bytes"] == 0
    with pytest.raises(ValueError):
        writer.save(tmp_path / "x.pcap")
    writer.feed(_packet(2))
    writer.save(tmp_path / "y.pcap")
    assert _count(tmp_path / "y.pcap") == 1


async def test_a_ring_buffer_ends_when_the_box_refuses_its_filter(hass, fake_client, entry):
    asked = []

    def capture(interface, path, seconds, max_bytes, stop, progress, sink=None, bpf=""):
        asked.append(bpf)
        raise FilterRejected("the box refused the packet filter")

    fake_client.capture = capture
    await _setup(hass, entry)
    manager = hass.data[KEY_CAPTURES][entry.entry_id]
    manager.ring_start("1-lan", 5, 10 * 1048576, bpf="hostt  a")
    await hass.async_block_till_done(wait_background_tasks=True)

    assert asked == ["hostt a"]  # asked once, and never without the filter
    assert not manager.ring_active
    [failure] = manager.failure_list()
    assert (failure["cause"], failure["bpf"]) == ("filter", "hostt a")


async def test_the_ring_buffer_of_the_options_starts_with_its_filter(hass, fake_client, entry):
    asked = []

    def capture(interface, path, seconds, max_bytes, stop, progress, sink=None, bpf=""):
        asked.append((interface, bpf))
        sink(HEADER + _packet(1))
        stop.wait(5)
        return "stopped"

    fake_client.capture = capture
    hass.config_entries.async_update_entry(
        entry, options={**entry.options, "ring_autostart": True, "ring_filter": "udp port 53"}
    )
    await _setup(hass, entry)
    manager = hass.data[KEY_CAPTURES][entry.entry_id]
    for _ in range(100):
        if manager.ring and manager.ring.writer.status()["bytes"]:
            break
        await hass.async_add_executor_job(time.sleep, 0.02)

    assert asked == [("1-lan", "udp port 53")]
    assert manager.ring_state()["bpf"] == "udp port 53"
    await manager.async_ring_save()
    [item] = await hass.async_add_executor_job(manager.files)
    assert item["bpf"] == "udp port 53"
    manager.ring_stop()
    await hass.async_block_till_done()
