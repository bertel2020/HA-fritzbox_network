"""What the diagnostics say about the web interface, for models that answer differently."""

import logging
from unittest.mock import Mock

import pytest
import requests

from custom_components.fritzbox_network.diagnostics import async_get_config_entry_diagnostics

from .test_api_web import _client
from .test_timed_block import _setup


def test_an_led_page_that_is_not_understood_is_described(caplog):
    client = _client()
    page = {"pid": "led", "data": {"ledSettings": {"ledDisplay": "1", "canDim": "1"}, "ssid": "x"}}
    client._web_data = lambda **fields: page
    with caplog.at_level(logging.DEBUG):
        assert client.get_led() is None
    assert client.web_report["led"] == {
        "page": "led",
        "fields": ["ledSettings", "ledSettings.canDim", "ledSettings.ledDisplay", "ssid"],
        "values": {"ledDisplay": "1", "canDim": "1"},
        "understood": False,
    }
    assert "not understood" in caplog.text


def test_only_names_of_fields_are_kept():
    client = _client()
    page = {"pid": "overview", "data": {"net": {"devices": [{"name": "Anna-Phone"}]}}}
    client._web_data = lambda **fields: page
    client.get_utilization()
    note = client.web_report["utilization"]
    assert note["page"] == "overview"
    assert "Anna-Phone" not in str(note)


def test_a_refused_request_keeps_its_status_and_no_address():
    client = _client()
    error = requests.HTTPError(
        "400 Client Error for url: http://192.168.1.1/x", response=Mock(status_code=400)
    )

    def _rest(method, path, body=None):
        raise error

    client._web_rest = _rest
    with pytest.raises(requests.HTTPError):
        client.get_button_lock()
    assert client.web_report["button_lock"] == {"error": "HTTPError", "status": 400}


async def test_the_diagnostics_have_the_web_interface(hass, fake_client, entry):
    fake_client.web_report = {"led": {"page": "led", "understood": False}}
    await _setup(hass, entry)
    web = (await async_get_config_entry_diagnostics(hass, entry))["box"]["web"]
    assert web["led"]["last"] == {"page": "led", "understood": False}
    assert set(web) == {"led", "button_lock", "wps", "utilization"}
    assert web["button_lock"]["state"] in ("supported", "not offered", "not read")


def _led_client(*settings):
    """A client whose box answers the page ``led`` with these settings, one per request."""
    client = _client()
    answers = [{"pid": "led", "data": {"ledSettings": s}} for s in settings]
    sent = []

    def _data(**fields):
        sent.append(fields)
        return answers.pop(0) if len(answers) > 1 else answers[0]

    client._web_data = _data
    return client, sent


# as a FRITZ!Box 6670 Cable answers (issue #24): no brightness, so no step either
NO_DIMMER = {"ledDisplay": "0", "canDim": "0", "hasEnv": "0"}


def test_a_box_that_cannot_dim_has_the_switch_without_a_step():
    client, _ = _led_client(NO_DIMMER)
    assert client.get_led() == {"on": True, "step": None, "can_dim": False}


def test_a_box_that_can_dim_still_needs_the_step():
    client, _ = _led_client({"ledDisplay": "0", "canDim": "1"})
    assert client.get_led() is None


def test_switching_without_a_dimmer_sends_no_step():
    client, sent = _led_client(NO_DIMMER, {}, {**NO_DIMMER, "ledDisplay": "2"})
    assert client.set_led(on=False) == {"on": False, "step": None, "can_dim": False}
    assert sent[1] == {"page": "led", "ledDisplay": "2", "apply": ""}


def test_a_step_for_a_box_without_a_dimmer_is_refused():
    client, sent = _led_client(NO_DIMMER)
    with pytest.raises(ValueError):
        client.set_led(step=2)
    assert len(sent) == 1
