"""The form the page of the box sends to set a radio channel."""

import copy
import json

import pytest

from custom_components.fritzbox_network.wifi_channel import FIELD, channel_form, with_channel

FORM = {
    "airslot": "2",
    "autopowerlevel": "1",
    "bandActive24ghz": "on",
    "bandActive5ghz": "on",
    "bandsteering": "on",
    "chan24ghz": "0",
    "chan5ghz": "0",
    "channelSelectMode": "manual",
    "coexist": "off",
    "use1213": "off",
    "useable_24ghz": "1",
    "useable_5ghz": "1",
    "wlanMode24ghz": "26",
    "wlanMode5ghz": "54",
}


def band(mode):
    return {
        "active": True,
        "useable": True,
        "disabledSettings": False,
        "airSlot": 2,
        "currentChannel": 0,
        "currentWlanMode": mode,
    }


def answer():
    return {
        "data": {
            "bands": ["24ghz", "5ghz"],
            "channelSelectMode": "manual",
            "powerLevel": {"current": "1"},
            "coexist": {"on": False},
            "bandSteering": {"on": True, "disabled": False},
            "auto1213": {"on": False},
            "isWdsRepeater": False,
            "isAdopted": False,
            "24ghz": band("26"),
            "5ghz": band("54"),
        }
    }


def changed(path, value):
    """The answer with one value of "data" replaced; ... takes it away."""
    result = answer()
    node = result["data"]
    for step in path[:-1]:
        node = node[step]
    if value is ...:
        del node[path[-1]]
    else:
        node[path[-1]] = value
    return result


def test_the_bands_and_their_fields():
    assert FIELD == {"2_4ghz": "chan24ghz", "5ghz": "chan5ghz"}


def test_the_form_is_what_the_page_of_the_box_sends():
    assert channel_form(answer()) == (FORM, None)


def test_a_fixed_2_4_channel_leaves_out_use1213():
    fields = with_channel(FORM, answer(), "2_4ghz", 6)
    assert fields == {**{k: v for k, v in FORM.items() if k != "use1213"}, "chan24ghz": "6"}
    # a copy: the form as read stays for going back
    assert FORM["chan24ghz"] == "0" and FORM["use1213"] == "off"


def test_back_to_auto_sends_use1213_again():
    fixed, _ = channel_form(changed(("24ghz", "currentChannel"), 6))
    assert "use1213" not in fixed
    fields = with_channel(fixed, changed(("auto1213",), {"on": True}), "2_4ghz", 0)
    assert fields["chan24ghz"] == "0" and fields["use1213"] == "on"


def test_a_5_ghz_channel_keeps_use1213():
    fields = with_channel(FORM, answer(), "5ghz", 44)
    assert fields == {**FORM, "chan5ghz": "44"}


def test_a_box_without_auto1213_is_not_sent_it():
    without = changed(("auto1213",), ...)
    fields, reason = channel_form(without)
    assert reason is None and "use1213" not in fields
    assert "use1213" not in with_channel(fields, without, "2_4ghz", 0)


def test_disabled_band_steering_and_an_unusable_band_are_not_sent():
    fields, _ = channel_form(changed(("bandSteering",), {"on": True, "disabled": True}))
    assert "bandsteering" not in fields
    fields, _ = channel_form(changed(("5ghz", "useable"), False))
    assert "useable_5ghz" not in fields


@pytest.mark.parametrize(
    ("path", "value", "reason"),
    [
        (("bands",), ..., "unsupported"),
        (("bands",), "24ghz", "unsupported"),
        (("bands",), [], "unsupported"),
        (("bands",), ["24ghz"], "unsupported"),
        (("bands",), ["5ghz"], "unsupported"),
        (("bands",), ["24ghz", "5ghz", "6ghz"], "unsupported"),
        (("bands",), ["24ghz", []], "unsupported"),
        (("channelSelectMode",), ..., "unsupported"),
        (("powerLevel",), ..., "unsupported"),
        (("powerLevel",), "1", "unsupported"),
        (("powerLevel", "current"), "", "unsupported"),
        (("powerLevel", "current"), None, "unsupported"),
        (("bandSteering",), ..., "unsupported"),
        (("24ghz",), ..., "unsupported"),
        (("5ghz",), [], "unsupported"),
        (("24ghz", "airSlot"), ..., "unsupported"),
        (("24ghz", "currentChannel"), ..., "unsupported"),
        (("5ghz", "currentChannel"), {}, "unsupported"),
        (("24ghz", "currentWlanMode"), "", "unsupported"),
        (("5ghz", "currentWlanMode"), ..., "unsupported"),
        (("isWdsRepeater",), True, "repeater"),
        (("isAdopted",), True, "repeater"),
        (("channelSelectMode",), "auto", "auto_mode"),
        (("24ghz", "active"), False, "band_off"),
        (("5ghz", "active"), ..., "band_off"),
        (("24ghz", "disabledSettings"), True, "band_off"),
        (("5ghz", "disabledSettings"), True, "band_off"),
    ],
)
def test_reasons(path, value, reason):
    assert channel_form(changed(path, value)) == (None, reason)


@pytest.mark.parametrize("strange", [None, "<html>", [], {}, {"data": None}, {"data": []}])
def test_an_answer_of_another_shape_is_unsupported(strange):
    assert channel_form(strange) == (None, "unsupported")


def test_the_first_reason_wins():
    both = changed(("isAdopted",), True)
    both["data"]["channelSelectMode"] = "auto"
    assert channel_form(both) == (None, "repeater")
    both = changed(("channelSelectMode",), "auto")
    both["data"]["5ghz"]["active"] = False
    assert channel_form(both) == (None, "auto_mode")


@pytest.mark.parametrize("strange", [None, True, -1, 1.5, "", "x", [], [[]], {}, {"a": 1}])
def test_a_strange_value_anywhere_never_raises(strange):
    paths = [(key,) for key in answer()["data"]]
    paths += [(name, key) for name in ("24ghz", "5ghz") for key in band("26")]
    for path in paths:
        fields, reason = channel_form(changed(path, copy.deepcopy(strange)))
        assert (fields is None) != (reason is None)
        json.dumps(fields)


@pytest.mark.parametrize(
    ("path", "field"),
    [(("coexist",), "coexist"), (("bandSteering",), "bandsteering"), (("auto1213",), "use1213")],
)
def test_a_checked_box_is_sent_as_on(path, field):
    node = {"on": True, "disabled": False}
    fields, reason = channel_form(changed(path, node))
    assert reason is None and fields[field] == "on"
    fields, reason = channel_form(changed(path, {**node, "on": False}))
    assert reason is None and fields[field] == "off"


@pytest.mark.parametrize("name", ["coexist", "bandSteering", "auto1213"])
@pytest.mark.parametrize("node", [{}, {"on": None}, {"on": 1}, {"on": "false"}, "on", True, [], 0])
def test_a_check_box_without_a_clear_value_is_not_guessed(name, node):
    assert channel_form(changed((name,), node)) == (None, "unsupported")


def test_a_missing_coexist_is_not_sent_as_off():
    assert channel_form(changed(("coexist",), ...)) == (None, "unsupported")


def test_disabled_band_steering_needs_no_value():
    fields, reason = channel_form(changed(("bandSteering",), {"disabled": True}))
    assert reason is None and "bandsteering" not in fields


@pytest.mark.parametrize(
    ("path", "value", "reason"),
    [
        (("isWdsRepeater",), True, "repeater"),
        (("isAdopted",), True, "repeater"),
        (("channelSelectMode",), "auto", "auto_mode"),
        (("5ghz", "active"), False, "band_off"),
        (("24ghz", "disabledSettings"), True, "band_off"),
    ],
)
def test_a_useful_reason_comes_before_missing_values(path, value, reason):
    page = changed(path, value)
    page["data"]["powerLevel"] = {"current": ""}
    page["data"]["24ghz"]["currentWlanMode"] = ""
    del page["data"]["coexist"]
    assert channel_form(page) == (None, reason)
