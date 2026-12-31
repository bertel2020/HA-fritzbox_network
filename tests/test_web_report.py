"""What the diagnostics say about the web interface, for models that answer differently."""

import logging
from unittest.mock import Mock

from fritzconnection.core.exceptions import FritzActionError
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


def _answer(status, content, content_type="application/json"):
    response = requests.Response()
    response.status_code = status
    response._content = content
    response.headers["Content-Type"] = content_type
    response.url = "http://192.168.1.1/api/v0/generic/box"
    return response


def _rest_client(*answers):
    client = _client()
    client._web_sid = "0123456789abcdef"
    client._web_base = lambda: "http://192.168.1.1"
    client._connection.session.request.side_effect = list(answers)
    return client


def test_a_refused_call_keeps_what_the_box_said_about_it():
    body = (
        b'{"errors":[{"code":3001,"message":"unknown path for 192.168.1.1 AA:BB:CC:DD:EE:FF",'
        b'"name":"Anna-Phone"}]}'
    )
    client = _rest_client(_answer(400, body))
    with pytest.raises(requests.HTTPError):
        client.get_button_lock()
    note = client.web_problems["GET /api/v0/generic/box"]
    assert note == {
        "error": "HTTPError",
        "status": 400,
        "detail": {"code": "3001", "message": "unknown path for … …"},
    }


def test_a_body_that_is_no_json_is_only_measured():
    client = _rest_client(_answer(400, b"<html>secret</html>", "text/html"))
    with pytest.raises(requests.HTTPError):
        client.get_button_lock()
    assert client.web_problems["GET /api/v0/generic/box"]["detail"] == {
        "content_type": "text/html",
        "length": 19,
    }


def test_a_call_that_works_again_is_no_longer_a_problem():
    client = _rest_client(_answer(400, b"{}"), _answer(200, b'{"keylock_enabled":"0"}'))
    with pytest.raises(requests.HTTPError):
        client.get_button_lock()
    client._web_sid = "0123456789abcdef"
    client.get_button_lock()
    assert client.web_problems == {}


def test_the_id_of_a_device_is_not_part_of_a_path():
    client = _rest_client(_answer(400, b"{}"))
    with pytest.raises(requests.HTTPError):
        client._web_rest("DELETE", "/api/v0/landevice/landevice/landevice4711")
    assert list(client.web_problems) == ["DELETE /api/v0/landevice/landevice/{id}"]


def test_a_page_that_is_no_json_is_a_problem():
    client = _client()
    client._web_sid = "0123456789abcdef"
    client._web_post = lambda *args, **kwargs: "<html>login</html>"
    client._web_login = lambda: "0123456789abcdef"
    with pytest.raises(ValueError):
        client._web_data(page="chan")
    assert client.web_problems == {"page chan": {"error": "JSONDecodeError", "status": None}}


def test_wps_tells_how_it_stands_without_the_pin():
    client = _client()
    client._connection.call_action.return_value = {
        "NewX_AVM-DE_WPSStatus": "off",
        "NewX_AVM-DE_WPSMode": "pbc",
        "NewX_AVM-DE_WPSClientPIN": "12345678",
    }
    client.get_wps()
    note = client.web_report["wps"]
    assert note["values"] == {"NewX_AVM-DE_WPSStatus": "off", "NewX_AVM-DE_WPSMode": "pbc"}
    assert "12345678" not in str(note)


def test_wps_that_the_box_refuses_keeps_the_kind_of_error():
    client = _client()
    client._connection.call_action.side_effect = FritzActionError("UPnPError: errorCode: 401")
    assert client.get_wps() is None
    assert client.web_report["wps"] == {"error": "FritzActionError", "code": "401"}


async def test_the_diagnostics_list_the_problems(hass, fake_client, entry):
    fake_client.web_problems = {"page chan": {"error": "JSONDecodeError", "status": None}}
    await _setup(hass, entry)
    box = (await async_get_config_entry_diagnostics(hass, entry))["box"]
    assert box["web_problems"] == fake_client.web_problems


async def test_the_diagnostics_tell_which_read_failed_last(hass, fake_client, entry):
    def _refused():
        raise requests.ConnectionError("http://192.168.1.1/x refused")

    fake_client.get_vpn = _refused
    coordinator = await _setup(hass, entry)
    await coordinator.async_refresh()
    problems = (await async_get_config_entry_diagnostics(hass, entry))["box"]["read_problems"]
    note = problems["WireGuard connections"]
    assert note["error"] == "ConnectionError"
    assert note["code"] is None
    assert note["polls_ago"] >= 0
    assert "192.168" not in str(problems)


def test_the_rights_of_the_login_are_kept():
    client = _client()
    client._connection.call_action.return_value = {
        "NewX_AVM-DE_CurrentUserRights": (
            "<rights><path>BoxAdmin</path><access>readonly</access></rights>"
        )
    }
    assert client.can_write() is False
    assert client.rights == {"BoxAdmin": "readonly"}


async def test_the_diagnostics_name_model_system_and_rights(hass, fake_client, entry):
    fake_client.rights = {"BoxAdmin": "readwrite"}
    await _setup(hass, entry)
    box = (await async_get_config_entry_diagnostics(hass, entry))["box"]
    assert box["model"] == fake_client.model_name
    assert box["fritzos"] == fake_client.system_version
    assert box["rights"] == {"BoxAdmin": "readwrite"}
