"""The history of the devices behind the sparklines."""

from datetime import date, timedelta
from unittest.mock import MagicMock

import pytest

from custom_components.fritzbox_network.const import TRAFFIC_DAYS
from custom_components.fritzbox_network.history import DeviceHistory

NOW = 1_800_000_000.0
MAC = "aa:bb:cc:dd:ee:01"


def _history(data=None):
    return DeviceHistory(MagicMock(), data if data is not None else {})


def test_a_point_is_noted_every_five_minutes_while_online():
    history = _history()
    for step in range(0, 900, 60):
        history.record(NOW + step, MAC, True, -60, 100)
    assert len(history.device(MAC)["day"]) == 3


def test_an_offline_device_is_noted_rarely_but_the_change_at_once():
    history = _history()
    history.record(NOW, MAC, True, -60, 100)
    history.record(NOW + 60, MAC, False, None, None)
    assert [p[1] for p in history.device(MAC)["day"]] == [1.0, 0.0]
    history.record(NOW + 600, MAC, False, None, None)
    assert len(history.device(MAC)["day"]) == 2


def test_the_day_is_trimmed_and_the_week_holds_hours():
    history = _history()
    for step in range(0, 2 * 86400, 300):
        history.record(NOW + step, MAC, True, -60, 100)
    series = history.device(MAC)
    assert len(series["day"]) <= 289
    assert len(series["week"]) >= 47
    assert series["week"][-1][1] == 1.0


def test_the_summary_has_an_hour_per_slot():
    history = _history()
    history.record(NOW, MAC, True, -60, 100)
    history.record(NOW + 300, MAC, True, -70, 200)
    summary = history.summary(NOW + 400)[MAC]
    assert len(summary["signal"]) == 24
    assert summary["signal"][-1] == -65
    assert summary["rate"][-1] == 150
    assert summary["online"][0] is None


def test_what_is_not_noted_for_a_week_is_forgotten():
    history = _history()
    history.record(NOW, MAC, True, None, None)
    history.prune(NOW + 8 * 86400)
    assert history.device(MAC) == {"day": [], "week": [], "traffic": {}}


async def test_the_history_is_kept_by_the_coordinator_and_served(
    hass, fake_client, entry, hass_ws_client
):
    await hass.config_entries.async_setup(entry.entry_id)
    await hass.async_block_till_done(wait_background_tasks=True)
    mac = fake_client.hosts[0].mac
    client = await hass_ws_client(hass)

    await client.send_json_auto_id(
        {"type": "fritzbox_network/history/summary", "entry_id": entry.entry_id}
    )
    summary = (await client.receive_json())["result"]["devices"]
    assert mac in summary and len(summary[mac]["online"]) == 24

    await client.send_json_auto_id(
        {"type": "fritzbox_network/history/device", "entry_id": entry.entry_id, "mac": mac}
    )
    result = (await client.receive_json())["result"]
    assert len(result["day"]) == 1


def test_the_traffic_of_a_device_is_added_up_per_day():
    history = _history()
    _count(history, 1000, 100)
    assert history.traffic(MAC) == {}
    _count(history, 1500, 150)
    _count(history, 1600, 150, day="2026-11-02")
    assert history.traffic(MAC) == {"2026-11-01": [500, 50], "2026-11-02": [100, 0]}


GB = 1_000_000_000
BOOT = NOW - 86400


def _count(history, received, sent, *, day="2026-11-01", at=0.0, boot=BOOT):
    history.record_traffic(day, MAC, received, sent, NOW + at, boot)


def _counted(history):
    return history.traffic(MAC).get("2026-11-01", [0, 0])


@pytest.mark.parametrize("glitch", [76 * GB - 1, 0, GB, 50 * GB])
def test_a_counter_that_falls_without_a_restart_adds_nothing(glitch):
    history = _history()
    _count(history, 76 * GB, 5)
    _count(history, glitch, 5, at=30)
    _count(history, 76 * GB + 10, 5, at=60)
    assert _counted(history) == [10, 0]


def test_a_wavering_counter_of_a_small_value_is_counted_once():
    history = _history()
    _count(history, GB, 0)
    for step in range(20):
        _count(history, GB - 400_000_000, 0, at=step * 60 + 30)
        _count(history, GB, 0, at=step * 60 + 60)
    assert _counted(history) == [0, 0]


def test_a_restart_of_the_box_starts_the_counter_anew():
    history = _history()
    _count(history, 5000, 500)
    _count(history, 200, 20, at=7200, boot=NOW + 7000)
    _count(history, 300, 30, at=7260, boot=NOW + 7000)
    assert _counted(history) == [300, 30]


def test_a_restart_the_uptime_shows_late_is_counted_then():
    history = _history()
    _count(history, 5000, 500)
    _count(history, 200, 20, at=7200)
    _count(history, 300, 30, at=7230, boot=NOW + 7000)
    assert _counted(history) == [300, 30]


def test_a_boot_time_that_moved_a_little_is_no_restart():
    history = _history()
    _count(history, 5000, 500)
    _count(history, 200, 20, at=30, boot=BOOT + 300)
    assert _counted(history) == [0, 0]


def test_a_counter_low_for_hours_is_taken_over_without_adding_it():
    history = _history()
    _count(history, 5000, 500, boot=None)
    _count(history, 200, 500, at=60, boot=None)
    _count(history, 300, 500, at=60 + 6 * 3600, boot=None)
    _count(history, 350, 500, at=90 + 6 * 3600, boot=None)
    assert _counted(history) == [50, 0]


def test_counters_noted_before_the_boot_time_was_kept_are_no_restart():
    history = _history()
    history._traffic[MAC] = {"last": [5000, 500], "days": {}}
    _count(history, 200, 20)
    assert _counted(history) == [0, 0]


def test_the_traffic_of_a_device_is_reset_and_counting_goes_on():
    history = _history()
    history.record(NOW, MAC, True, -60, 100)
    _count(history, 100, 10)
    _count(history, 150, 20)
    assert history.reset_traffic(MAC) is True
    assert history.traffic(MAC) == {}
    assert len(history.device(MAC)["day"]) == 1
    _count(history, 160, 25, at=30)
    assert _counted(history) == [10, 5]


def test_the_traffic_can_be_reset_from_a_day_on():
    history = _history()
    _count(history, 100, 10)
    for number in (1, 2, 3):
        _count(history, 100 + number, 10, day=f"2026-11-0{number}")
    assert history.reset_traffic(MAC, "2026-11-02") is True
    assert list(history.traffic(MAC)) == ["2026-11-01"]
    assert history.reset_traffic(MAC, "2026-12-01") is False
    assert history.reset_traffic("unknown") is False


def test_only_the_last_year_of_traffic_is_kept():
    history = _history()
    start = date(2025, 1, 1)
    for day in range(400):
        _count(history, day, day, day=(start + timedelta(days=day)).isoformat())
    assert len(history.traffic(MAC)) == TRAFFIC_DAYS == 366


def test_the_mesh_reads_the_bytes_counted_per_device():
    from custom_components.fritzbox_network.models import parse_mesh

    mesh = parse_mesh(
        '{"nodes":[{"uid":"n1","device_mac_address":"AA:BB:CC:DD:EE:01",'
        '"metrics":{"wan_counters":{"bytes":{"rx":10,"tx":4}}}},'
        '{"uid":"n2","device_mac_address":"AA:BB:CC:DD:EE:02","metrics":{}}]}'
    )
    assert mesh.traffic == {"aa:bb:cc:dd:ee:01": (10, 4)}


def test_the_traffic_of_all_devices_is_served_per_mac():
    history = _history()
    history.record_traffic("2026-11-01", MAC, 100, 10, NOW, None)
    history.record_traffic("2026-11-01", MAC, 150, 20, NOW, None)
    history.record_traffic("2026-11-01", "aa:bb:cc:dd:ee:02", 5, 5, NOW, None)
    assert history.traffic_all() == {MAC: {"2026-11-01": [50, 10]}}
    history.record_traffic("2026-11-02", MAC, 200, 30, NOW, None)
    assert history.traffic_all(1) == {MAC: {"2026-11-02": [50, 10]}}


def test_an_address_that_changes_closes_the_one_before():
    history = _history()
    history.note_address("2026-01-01T10:00:00+00:00", "ipv4", "203.0.113.7")
    history.note_address("2026-01-01T11:00:00+00:00", "ipv4", "203.0.113.7")
    assert len(history.addresses()["ipv4"]) == 1
    history.note_address("2026-01-02T10:00:00+00:00", "ipv4", "203.0.113.99")
    newest, oldest = history.addresses()["ipv4"]
    assert (newest["value"], newest["until"]) == ("203.0.113.99", None)
    assert (oldest["value"], oldest["until"]) == ("203.0.113.7", "2026-01-02T10:00:00+00:00")


def test_a_box_without_an_address_closes_the_one_before_and_starts_none():
    history = _history()
    history.note_address("2026-01-01T10:00:00+00:00", "ipv6", "2001:db8::1")
    history.note_address("2026-01-01T12:00:00+00:00", "ipv6", None)
    history.note_address("2026-01-01T13:00:00+00:00", "ipv6", None)
    assert [(a["value"], a["until"]) for a in history.addresses()["ipv6"]] == [
        ("2001:db8::1", "2026-01-01T12:00:00+00:00")
    ]


def test_the_connection_events_are_kept_newest_first_and_limited():
    history = _history()
    for n in range(250):
        history.record_connection_event(f"t{n}", "reconnected", None)
    events = history.connection_events()
    assert len(events) == 200
    assert events[0]["time"] == "t249"


def test_vpn_sessions_are_counted_and_summed():
    history = _history()
    history.note_vpn(NOW, "anna", True, int(NOW) - 600)
    history.note_vpn(NOW + 300, "anna", True, int(NOW) - 600)
    history.note_vpn(NOW + 1200, "anna", False, None)
    # up again, then the box tells another start although no poll saw it down
    history.note_vpn(NOW + 2000, "anna", True, int(NOW) + 1800)
    history.note_vpn(NOW + 4000, "anna", True, int(NOW) + 3900)
    stats = history.vpn_stats("anna", NOW + 4100)
    assert stats["sessions_7d"] == stats["sessions_30d"] == 3
    assert stats["longest"] == 2100  # the second session, NOW + 1800 until NOW + 3900
    assert stats["seconds_7d"] == 1800 + 2100 + 200
    assert stats["last_end"] == int(NOW) + 3900
    assert history.vpn_stats("nobody", NOW)["sessions_30d"] == 0


def test_vpn_notes_when_a_connection_is_on_and_gives_the_chart_data():
    history = _history()
    history.note_vpn(NOW, "anna", False, None, True)
    history.note_vpn(NOW + 100, "anna", True, int(NOW) + 50, True)
    history.note_vpn(NOW + 200, "anna", False, None, False)
    history.note_vpn(NOW + 300, "anna", False, None, False)
    history.note_vpn(NOW + 400, "anna", False, None, True)
    chart = history.vpn_chart("anna", NOW + 500)
    assert chart["sessions"] == [[int(NOW) + 50, int(NOW) + 200]]
    assert chart["enabled_periods"] == [[int(NOW), int(NOW) + 200], [int(NOW) + 400, None]]
    assert "sessions" not in history.vpn_stats("anna", NOW + 500)
    # a poll that does not say whether it is on notes nothing about it
    history.note_vpn(NOW + 600, "bob", True, int(NOW) + 600)
    assert history.vpn_chart("bob", NOW + 700)["enabled_periods"] == []


def test_many_vpn_sessions_are_joined_by_the_smallest_gap_not_cut_off():
    history = _history()
    start = NOW
    # 700 short sessions an hour apart; one gap of a day in the middle
    clock = start
    for n in range(700):
        history.note_vpn(clock, "anna", True, int(clock))
        history.note_vpn(clock + 600, "anna", False, None)
        clock += 86400 if n == 300 else 3600
    sessions = history.vpn_chart("anna", clock)["sessions"]
    assert len(sessions) == 500
    # the whole span is still covered, from the first start to the last end
    assert sessions[0][0] == int(start)
    assert sessions[-1][1] == int(clock - 3600 + 600)
    # the one long gap is the last to go: it still divides two sessions
    gaps = [b[0] - a[1] for a, b in zip(sessions, sessions[1:], strict=False)]
    assert max(gaps) > 80000


async def test_the_history_commands_need_an_administrator(
    hass, fake_client, entry, hass_ws_client, hass_admin_user
):
    await hass.config_entries.async_setup(entry.entry_id)
    await hass.async_block_till_done(wait_background_tasks=True)
    mac = fake_client.hosts[0].mac
    hass_admin_user.groups = []
    client = await hass_ws_client(hass)

    for command, extra in (
        ("history/summary", {}),
        ("history/device", {"mac": mac}),
        ("history/traffic", {}),
        ("vpn/history", {}),
    ):
        await client.send_json_auto_id(
            {"type": f"fritzbox_network/{command}", "entry_id": entry.entry_id, **extra}
        )
        result = await client.receive_json()
        assert result["error"]["code"] == "unauthorized", command


def test_a_pending_write_is_not_pushed_out_by_further_changes():
    store = MagicMock()
    history = DeviceHistory(store, {})
    for step in range(0, 600, 60):
        history.record_connection_event(str(step), "reconnect", None)
    assert store.async_delay_save.call_count == 1
    history._snapshot()
    history.record_connection_event("later", "reconnect", None)
    assert store.async_delay_save.call_count == 2


def test_the_history_file_is_written_at_most_every_half_hour():
    # it holds every point of every device, some MB: each write wears an SD card
    store = MagicMock()
    DeviceHistory(store, {}).record_connection_event("now", "reconnect", None)
    assert store.async_delay_save.call_args.args[1] == 1800


async def test_the_panel_resets_the_traffic_of_a_device(hass, fake_client, entry, hass_ws_client):
    await hass.config_entries.async_setup(entry.entry_id)
    await hass.async_block_till_done(wait_background_tasks=True)
    history = entry.runtime_data.history
    for day, counted in (("2026-11-01", 100), ("2026-11-01", 150), ("2026-11-02", 170)):
        history.record_traffic(day, MAC, counted, counted, NOW, None)
    client = await hass_ws_client(hass)
    command = {
        "type": "fritzbox_network/history/traffic/reset",
        "entry_id": entry.entry_id,
        "mac": MAC.upper(),
    }

    await client.send_json_auto_id({**command, "since": "2026-11-02"})
    assert (await client.receive_json())["result"] == {"removed": True}
    assert list(history.traffic(MAC)) == ["2026-11-01"]

    await client.send_json_auto_id(command)
    assert (await client.receive_json())["result"] == {"removed": True}
    assert history.traffic(MAC) == {}

    await client.send_json_auto_id({**command, "since": "nonsense"})
    assert (await client.receive_json())["success"] is False
