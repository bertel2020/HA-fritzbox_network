"""The Wi-Fi environment of the box: its channels, the foreign networks and how busy it is."""

import copy
import json
from pathlib import Path

import pytest

from custom_components.fritzbox_network.wifi_environment import parse_environment

FIXTURE = Path(__file__).parent / "fixtures" / "wifi_environment.json"


def fixture():
    return json.loads(FIXTURE.read_text(encoding="utf-8"))


def test_the_bands_of_the_box():
    bands = parse_environment(fixture())["bands"]
    assert [b["key"] for b in bands] == ["2_4ghz", "5ghz"]
    assert bands[0]["own"] == list(range(5, 14)) and bands[0]["width"] == 40
    assert bands[0]["noise"] == [3, 4]
    assert [n["channel"] for n in bands[1]["networks"]] == [104]


def test_the_whole_of_a_band():
    answer = parse_environment(fixture())
    assert answer["ready"] is True
    band = answer["bands"][0]
    assert band["channels"] == list(range(1, 14))
    assert band["last_scan"] == "30. Dezember 2026, 07:24:00 Uhr"
    assert band["networks"] == [
        {"name": "Nachbar Nord", "channel": 1, "signal": 4},
        {"name": "Cafe Beispiel", "channel": 6, "signal": 2},
        {"name": "", "channel": 6, "signal": 1},
    ]


def test_only_foreign_networks_and_no_mac():
    result = parse_environment(fixture())
    assert len(result["bands"][0]["networks"]) == 3
    assert "00:00:00" not in str(result)


def test_load_is_twenty_buckets_oldest_first():
    load = parse_environment(fixture())["bands"][1]["load"]
    assert len(load) == 20 and load[0] == [0, 0]
    assert load[-1] == [round(4 / 30, 1), round(2 / 30, 1)]


def test_load_takes_only_the_newest_ten_minutes():
    answer = fixture()
    answer["data"]["5ghz"]["airtimedata"] = "1,1,900," + ",".join(["30:60"] * 600 + ["90:90"] * 300)
    assert parse_environment(answer)["bands"][1]["load"] == [[30, 60]] * 20


def test_load_of_a_box_that_has_not_run_ten_minutes():
    answer = fixture()
    answer["data"]["5ghz"]["airtimedata"] = "1,1,600," + ",".join(["3:6"] * 45)
    # newest first: the oldest bucket is the one that is not full
    assert parse_environment(answer)["bands"][1]["load"] == [[3, 6], [3, 6]]


@pytest.mark.parametrize("number", [-1, 100_000, 10**400, "-7", "9" * 40])
def test_a_number_no_box_means_is_left_out(number):
    answer = fixture()
    answer["data"]["scanlist"][1]["channel"] = number
    for channel in answer["data"]["24ghz"]["channels"]:
        channel["channelwidth"] = number
    band = parse_environment(answer)["bands"][0]
    assert band["width"] is None
    assert [n["channel"] for n in band["networks"]] == [6, 6]


@pytest.mark.parametrize("state", ["1", "2", 0, None, [], {}])
def test_a_running_search_is_not_ready(state):
    assert parse_environment({"data": {"scanstate": state}}) == {"ready": False, "bands": []}


def test_the_other_finished_state_is_ready_too():
    answer = fixture()
    answer["data"]["scanstate"] = "3"
    assert parse_environment(answer)["ready"] is True


@pytest.mark.parametrize(
    "answer",
    [
        None,
        "<html>",
        [],
        {},
        {"data": "x"},
        {"data": {}},
        {"data": {"bands": [], "scanlist": []}},
        {"data": {"scanstate": "0"}},
        {"data": {"scanstate": "0", "bands": "x", "scanlist": []}},
        {"data": {"scanstate": "0", "bands": [], "scanlist": {}}},
    ],
)
def test_an_answer_of_another_shape_is_none(answer):
    assert parse_environment(answer) is None


@pytest.mark.parametrize(
    "changed",
    [{"channel": "x"}, {"bandId": "60ghz"}, {"bandId": []}, {"nrssi": -1}, {"nrssi": None}],
)
def test_a_network_that_cannot_be_placed_is_left_out(changed):
    answer = fixture()
    answer["data"]["scanlist"][1].update(changed)
    bands = parse_environment(answer)["bands"]
    names = [n["name"] for band in bands for n in band["networks"]]
    assert names == ["Cafe Beispiel", "", "Werkstatt Muster"]


def test_the_signal_is_at_most_five():
    answer = fixture()
    answer["data"]["scanlist"][1]["nrssi"] = 9
    assert parse_environment(answer)["bands"][0]["networks"][0]["signal"] == 5


@pytest.mark.parametrize(
    "airtime",
    [
        None,
        7,
        "",
        "x",
        "1,1,600",
        "1,1,600,4",
        "1,1,600,a:b",
        "1,1,600,1:2:3",
        "1,5,600,4:2",
        "1,1,600," + "9" * 400 + ":0",
    ],
)
def test_broken_airtime_data_gives_no_load(airtime):
    answer = fixture()
    answer["data"]["24ghz"]["airtimedata"] = airtime
    assert parse_environment(answer)["bands"][0]["load"] == []


def test_a_band_that_is_switched_off_has_no_range_and_no_width():
    answer = fixture()
    for channel in answer["data"]["24ghz"]["channels"]:
        channel["chanRange"] = False
    band = parse_environment(answer)["bands"][0]
    assert band["own"] == [] and band["width"] is None


def _paths(node, path=()):
    yield path
    if isinstance(node, dict):
        for key, child in node.items():
            yield from _paths(child, (*path, key))
    elif isinstance(node, list):
        # the first two entries stand for all of them
        for index, child in enumerate(node[:2]):
            yield from _paths(child, (*path, index))


@pytest.mark.parametrize("strange", [None, True, -1, 10**400, 1.5, "", "x", [], [[]], {}, {"a": 1}])
def test_a_strange_value_anywhere_never_raises(strange):
    original = fixture()
    for path in _paths(original):
        if not path:
            continue
        answer = copy.deepcopy(original)
        node = answer
        for step in path[:-1]:
            node = node[step]
        node[path[-1]] = strange
        result = parse_environment(answer)
        assert result is None or set(result) == {"ready", "bands"}
        json.dumps(result)


def test_radar_weather_and_counts_of_each_channel():
    bands = parse_environment(fixture())["bands"]
    assert bands[0]["radar"] == [] and bands[0]["weather"] == []
    assert bands[1]["radar"] == list(range(52, 65, 4)) + list(range(100, 141, 4))
    assert bands[1]["weather"] == [120, 124, 128]
    assert bands[0]["counts"] == {str(n): {1: 1, 6: 2}.get(n, 0) for n in range(1, 14)}
    assert bands[1]["counts"]["104"] == 1


@pytest.mark.parametrize("strange", [None, True, -1, 10**400, 1.5, "", "x", [], {}])
def test_a_strange_count_or_mark_is_left_out(strange):
    answer = fixture()
    channel = answer["data"]["5ghz"]["channels"][13]
    assert channel["value"] == 120
    channel.update({"envApCount": strange, "dfs": strange, "weather": strange})
    if strange is True:
        channel.update({"dfs": "true", "weather": 1})
    band = parse_environment(answer)["bands"][1]
    assert 120 not in band["radar"] and 120 not in band["weather"]
    assert "120" not in band["counts"] and "124" in band["counts"]
