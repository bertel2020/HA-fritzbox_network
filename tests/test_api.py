"""The client against a mocked fritzconnection."""

import contextlib
import http.server
import json
from pathlib import Path
import threading
import time
from unittest.mock import MagicMock, patch

from fritzconnection.core.exceptions import (
    FritzActionError,
    FritzArrayIndexError,
    FritzConnectionException,
    FritzLookUpError,
    FritzServiceError,
)
import pytest
import requests

from custom_components.fritzbox_network import api
from custom_components.fritzbox_network.api import (
    LIST_READ_TIMEOUT,
    REQUEST_TIMEOUT,
    ChannelError,
    FritzNetworkClient,
)

from .test_wifi_channel import FORM as CHAN_FORM, answer as chan_answer


def _client() -> FritzNetworkClient:
    client = FritzNetworkClient("192.168.178.1", None, "user", "secret")
    client._fc = MagicMock()
    client._fc.services = {"X_AVM-DE_HostFilter1": object()}
    client._fc.call_action.side_effect = FritzLookUpError("714")
    return client


def test_allowing_an_address_that_is_not_blocked_is_not_an_error():
    _client().set_internet_access("192.0.2.1", True)


def test_blocking_still_raises_on_a_lookup_error():
    with pytest.raises(FritzLookUpError):
        _client().set_internet_access("192.0.2.1", False)


def test_downloads_carry_a_timeout():
    client = _client()
    response = client._fc.session.get.return_value.__enter__.return_value
    response.text = "<x/>"

    assert client._download("/hosts.xml") == "<x/>"
    assert client._fc.session.get.call_args.kwargs["timeout"] == (
        REQUEST_TIMEOUT,
        LIST_READ_TIMEOUT,
    )


def test_polling_and_switching_never_talk_to_the_box_at_the_same_time():
    client = _client()
    inside = 0
    overlaps = 0
    guard = threading.Lock()

    def call_action(*args, **kwargs):
        nonlocal inside, overlaps
        with guard:
            inside += 1
            overlaps += inside > 1
        time.sleep(0.01)
        with guard:
            inside -= 1
        return {"NewX_AVM-DE_HostListPath": "/hosts.xml"}

    client._fc.call_action.side_effect = call_action
    client._fc.session.get.return_value.__enter__.return_value.text = "<List/>"

    workers = [threading.Thread(target=client.get_hosts) for _ in range(4)] + [
        threading.Thread(target=client.set_internet_access, args=("192.0.2.1", False))
        for _ in range(4)
    ]
    for worker in workers:
        worker.start()
    for worker in workers:
        worker.join()

    assert overlaps == 0


def test_host_ip_asks_for_the_one_host():
    client = _client()
    client._fc.call_action.side_effect = None
    client._fc.call_action.return_value = {"NewIPAddress": "192.0.2.7"}

    assert client.get_host_ip("02:00:00:00:00:03") == "192.0.2.7"
    client._fc.call_action.assert_called_once_with(
        "Hosts1", "GetSpecificHostEntry", NewMACAddress="02:00:00:00:00:03".upper()
    )


def test_host_ip_is_none_without_an_address_or_an_entry():
    client = _client()
    client._fc.call_action.side_effect = None
    client._fc.call_action.return_value = {"NewIPAddress": ""}
    assert client.get_host_ip("02:00:00:00:00:03") is None

    client._fc.call_action.side_effect = FritzLookUpError("714")
    assert client.get_host_ip("02:00:00:00:00:03") is None


def test_filter_profiles_and_setting_one():
    client = _client()
    client._fc.services = {"X_AVM-DE_HostFilter1": object()}
    client._fc.call_action.side_effect = None
    client._fc.call_action.return_value = {
        "NewFilterProfileList": (
            "<List><Item><ProfileID>p1</ProfileID><Name>Kids</Name></Item></List>"
        )
    }

    assert client.get_filter_profiles() == {"p1": "Kids"}
    client.set_filter_profile("192.0.2.1", "p1")
    client._fc.call_action.assert_called_with(
        "X_AVM-DE_HostFilter1",
        "AddHostEntryToFilterProfile",
        NewIPv4Address="192.0.2.1",
        NewFilterProfileID="p1",
    )


def test_no_filter_profiles_without_the_service():
    client = _client()
    client._fc.services = {}

    assert client.get_filter_profiles() == {}


def _priority_client(argument_names):
    client = _client()
    client._fc.call_action.side_effect = None
    arguments = {n: MagicMock(direction="in") for n in argument_names}
    action = MagicMock(arguments=arguments)
    client._fc.services = {"Hosts1": MagicMock(actions={"X_AVM-DE_SetPrioritizationByIP": action})}
    return client


def test_priority_finds_the_argument_names_in_the_box_description():
    client = _priority_client(["NewPrioritization", "NewIPAddress"])

    client.set_priority("192.0.2.1", True)

    client._fc.call_action.assert_called_once_with(
        "Hosts1",
        "X_AVM-DE_SetPrioritizationByIP",
        NewIPAddress="192.0.2.1",
        NewPrioritization=True,
    )


def test_priority_refuses_arguments_it_does_not_understand():
    with pytest.raises(FritzServiceError):
        _priority_client(["NewA", "NewB"]).set_priority("192.0.2.1", True)


def test_auto_wake_on_lan_reads_and_writes_by_mac():
    client = _client()
    client._fc.call_action.side_effect = None
    client._fc.call_action.return_value = {"NewAutoWOLEnabled": True}

    assert client.get_auto_wol("02:00:00:00:00:03") is True
    client.set_auto_wol("02:00:00:00:00:03", False)

    client._fc.call_action.assert_called_with(
        "Hosts1",
        "X_AVM-DE_SetAutoWakeOnLANByMACAddress",
        NewMACAddress="02:00:00:00:00:03".upper(),
        NewAutoWOLEnabled=False,
    )


def test_set_friendly_name_by_mac():
    client = _client()
    client._fc.call_action.side_effect = None

    client.set_friendly_name("02:00:00:00:00:03", "TV")

    client._fc.call_action.assert_called_once_with(
        "Hosts1",
        "X_AVM-DE_SetFriendlyNameByMAC",
        NewMACAddress="02:00:00:00:00:03".upper(),
        **{"NewX_AVM-DE_FriendlyName": "TV"},
    )


def test_connect_opens_the_connection_with_a_timeout():
    client = FritzNetworkClient("192.168.178.1", 49000, "user", "secret", use_tls=True)
    with patch("custom_components.fritzbox_network.api.FritzConnection") as connection:
        client.connect()

    assert connection.call_args.kwargs["timeout"] == REQUEST_TIMEOUT
    assert connection.call_args.kwargs["use_tls"] is True
    assert client.model_name == connection.return_value.modelname
    assert client.system_version == connection.return_value.system_version


def test_using_the_client_before_connecting_is_an_error():
    client = FritzNetworkClient("192.168.178.1", None, "user", "secret")
    with pytest.raises(RuntimeError):
        _ = client.model_name


def test_serial_number_is_none_when_empty():
    client = _client()
    client._fc.call_action.side_effect = None
    client._fc.call_action.return_value = {"NewSerialNumber": ""}
    assert client.serial_number is None
    client._fc.call_action.return_value = {"NewSerialNumber": "ABC"}
    assert client.serial_number == "ABC"


def test_can_write_needs_readwrite_box_admin():
    client = _client()
    client._fc.call_action.side_effect = None
    with patch("custom_components.fritzbox_network.api.parse_rights") as rights:
        rights.return_value = {"BoxAdmin": "readwrite"}
        assert client.can_write() is True
        rights.return_value = {"BoxAdmin": "readonly"}
        assert client.can_write() is False

    client._fc.call_action.side_effect = FritzActionError("denied")
    assert client.can_write() is False


def test_mesh_is_none_when_the_box_has_none():
    client = _client()
    client._fc.call_action.side_effect = FritzServiceError("no")
    assert client.get_mesh() is None


def test_mesh_is_downloaded_and_parsed():
    client = _client()
    client._fc.call_action.side_effect = None
    client._fc.call_action.return_value = {"NewX_AVM-DE_MeshListPath": "/mesh.json"}
    client._fc.session.get.return_value.__enter__.return_value.text = '{"nodes": []}'

    assert client.get_mesh() is not None


@pytest.mark.parametrize(
    ("serial", "role", "expected"),
    [("ABC", "master", False), ("", "slave", False), ("021234567890", "slave", True)],
)
def test_repeater_is_found_by_the_serial_number(serial, role, expected):
    client = _client()
    node = MagicMock(macs=["02:12:34:56:78:90"], role=role)
    with (
        patch.object(
            FritzNetworkClient, "serial_number", new_callable=lambda: property(lambda s: serial)
        ),
        patch.object(FritzNetworkClient, "get_mesh", return_value=MagicMock(nodes={"n": node})),
    ):
        assert client.is_mesh_repeater() is expected


def test_no_mesh_means_no_repeater():
    client = _client()
    with (
        patch.object(
            FritzNetworkClient,
            "serial_number",
            new_callable=lambda: property(lambda s: "021234567890"),
        ),
        patch.object(FritzNetworkClient, "get_mesh", return_value=None),
    ):
        assert client.is_mesh_repeater() is False


def test_filter_profiles_are_empty_when_the_action_fails():
    client = _client()
    client._fc.call_action.side_effect = FritzActionError("no")
    assert client.get_filter_profiles() == {}


def test_setting_a_filter_profile_needs_the_service():
    client = _client()
    client._fc.services = {}
    with pytest.raises(FritzServiceError):
        client.set_filter_profile("192.0.2.1", "p1")
    with pytest.raises(FritzServiceError):
        client.set_internet_access("192.0.2.1", True)


def test_wake_on_lan_by_mac():
    client = _client()
    client._fc.call_action.side_effect = None

    client.wake_on_lan("02:00:00:00:00:03")

    client._fc.call_action.assert_called_once_with(
        "Hosts1", "X_AVM-DE_WakeOnLANByMACAddress", NewMACAddress="02:00:00:00:00:03".upper()
    )


def _guest_client(types: dict[str, str]) -> FritzNetworkClient:
    """A box whose WLANConfiguration services have these access point types."""
    client = FritzNetworkClient("192.168.178.1", None, "user", "secret")
    client._fc = MagicMock()
    state = {"NewEnable": False}

    def call(service, action, **args):
        if service not in types:
            raise FritzServiceError("no such service")
        if action == "SetEnable":
            state["NewEnable"] = args["NewEnable"]
            return {}
        if action == "X_AVM-DE_GetWLANExtInfo":
            # as in the description of the box: the type is here and not in GetInfo
            return {"NewX_AVM-DE_APType": types[service], "NewX_AVM-DE_APEnabled": True}
        return dict(state)

    client._fc.call_action.side_effect = call
    return client


def test_the_guest_wifi_is_the_service_whose_type_says_so():
    client = _guest_client(
        {
            "WLANConfiguration1": "normal",
            "WLANConfiguration2": "normal",
            "WLANConfiguration3": "guest",
        }
    )
    assert client.get_guest_wifi() is False
    client.set_guest_wifi(True)
    assert client.get_guest_wifi() is True
    client._fc.call_action.assert_any_call("WLANConfiguration3", "SetEnable", NewEnable=True)
    # the services are searched once, not at every read
    searches = [
        c
        for c in client._fc.call_action.call_args_list
        if c.args[0] == "WLANConfiguration1" and c.args[1] == "X_AVM-DE_GetWLANExtInfo"
    ]
    assert len(searches) == 1


def test_a_box_without_a_guest_network_says_none_and_refuses_to_set_it():
    client = _guest_client({"WLANConfiguration1": "normal", "WLANConfiguration2": "normal"})
    assert client.get_guest_wifi() is None
    with pytest.raises(FritzServiceError):
        client.set_guest_wifi(True)


def _reconnect_client(services, error=None):
    client = FritzNetworkClient("192.168.178.1", None, "user", "secret")
    client._fc = MagicMock()
    client._fc.services = dict.fromkeys(services)
    client._fc.call_action.side_effect = error
    return client


def test_reconnect_hangs_up_the_connection_the_box_has():
    client = _reconnect_client(["WANPPPConnection1"])
    client.reconnect()
    client._fc.call_action.assert_called_once_with("WANPPPConnection1", "ForceTermination")

    client = _reconnect_client(["WANIPConn1", "WANPPPConnection1"])
    client.reconnect()
    client._fc.call_action.assert_called_once_with("WANIPConn1", "ForceTermination")


def test_reconnect_accepts_that_the_box_is_already_hanging_up_but_not_other_refusals():
    # UPnP error 707: the disconnect is in progress, which is what was asked for
    _reconnect_client(
        ["WANIPConn1"], FritzActionError("UPnPError: errorCode: 707 DisconnectInProgress")
    ).reconnect()
    with pytest.raises(FritzActionError):
        _reconnect_client(["WANIPConn1"], FritzActionError("errorCode: 501")).reconnect()
    with pytest.raises(FritzServiceError):
        _reconnect_client([]).reconnect()


def test_the_guest_password_is_set_with_a_key_from_the_allowed_characters_and_no_wep_keys():
    client = _wifi_client(
        {"WLANConfiguration1": ("normal", "2400"), "WLANConfiguration2": ("guest", "2400")}
    )
    original = client._fc.call_action.side_effect

    def call(service, action, **args):
        if action == "GetInfo":
            return {"NewAllowedCharsPSK": "0123456789abcdef", "NewMaxCharsPSK": 64}
        return original(service, action, **args)

    client._fc.call_action.side_effect = call
    given = client.set_guest_wifi_password("pass word 1")
    assert given == "pass word 1"
    made = client.set_guest_wifi_password(None, 16)
    assert len(made) == 16 and all(c.isalnum() or c in "@#" for c in made)

    sets = [c for c in client._fc.call_action.call_args_list if c.args[1] == "SetSecurityKeys"]
    assert len(sets) == 2 and all(c.args[0] == "WLANConfiguration2" for c in sets)
    kwargs = sets[0].kwargs
    assert kwargs["NewKeyPassphrase"] == "pass word 1"
    assert len(kwargs["NewPreSharedKey"]) == 64
    assert set(kwargs["NewPreSharedKey"]) <= set("0123456789ABCDEF")
    assert [kwargs[f"NewWEPKey{i}"] for i in range(4)] == ["", "", "", ""]


def test_a_box_without_a_guest_network_has_no_password_to_set():
    client = _wifi_client({"WLANConfiguration1": ("normal", "2400")})
    with pytest.raises(FritzServiceError):
        client.set_guest_wifi_password("whatever 123")


def _port_client(rows, services=("WANPPPConnection1", "WANIPConn1"), fail_add=None):
    """A box whose connection services list these forwardings (a list of dicts)."""
    client = FritzNetworkClient("192.168.178.1", None, "user", "secret")
    client._fc = MagicMock()

    def call(service, action, **args):
        if service not in services:
            raise FritzServiceError("no such service")
        if action == "GetPortMappingNumberOfEntries":
            return {"NewPortMappingNumberOfEntries": len(rows)}
        if action == "GetGenericPortMappingEntry":
            if args["NewPortMappingIndex"] >= len(rows):
                raise FritzArrayIndexError("713")
            return rows[args["NewPortMappingIndex"]]
        if action == "AddPortMapping":
            if fail_add:
                raise fail_add
            return {}
        raise AssertionError(action)

    client._fc.call_action.side_effect = call
    return client


WIREGUARD = {
    "NewRemoteHost": "0.0.0.0",
    "NewExternalPort": 51820,
    "NewProtocol": "UDP",
    "NewInternalPort": 51820,
    "NewInternalClient": "192.0.2.10",
    "NewEnabled": False,
    "NewPortMappingDescription": "Wireguard",
    "NewLeaseDuration": 0,
}


def test_the_forwardings_come_from_the_connection_service_that_has_them():
    # a DSL box: the PPP service lists them, the IP service does not know the action
    client = _port_client([WIREGUARD], services=("WANPPPConnection1",))
    rules = client.get_port_rules()
    assert list(rules) == ["udp_51820"]
    assert rules["udp_51820"].internal_client == "192.0.2.10"
    assert rules["udp_51820"].enabled is False
    assert all(c.args[0] == "WANPPPConnection1" for c in client._fc.call_action.call_args_list)

    cable = _port_client([WIREGUARD], services=("WANIPConn1",))
    assert list(cable.get_port_rules()) == ["udp_51820"]
    assert _port_client([WIREGUARD], services=()).get_port_rules() == {}


def test_switching_a_forwarding_enters_it_again_with_everything_else_unchanged():
    client = _port_client([WIREGUARD])
    client.set_port_rule_enabled("udp_51820", True)
    add = next(c for c in client._fc.call_action.call_args_list if c.args[1] == "AddPortMapping")
    assert add.args[0] == "WANPPPConnection1"
    assert add.kwargs == {
        "NewRemoteHost": "0.0.0.0",
        "NewExternalPort": 51820,
        "NewProtocol": "UDP",
        "NewInternalPort": 51820,
        "NewInternalClient": "192.0.2.10",
        "NewEnabled": "1",
        "NewPortMappingDescription": "Wireguard",
        "NewLeaseDuration": 0,
    }
    client.set_port_rule_enabled("udp_51820", False)
    adds = [c for c in client._fc.call_action.call_args_list if c.args[1] == "AddPortMapping"]
    assert adds[-1].kwargs["NewEnabled"] == "0"


def test_a_forwarding_that_is_gone_is_not_entered_again():
    client = _port_client([WIREGUARD])
    with pytest.raises(FritzServiceError):
        client.set_port_rule_enabled("tcp_1", True)
    assert not [c for c in client._fc.call_action.call_args_list if c.args[1] == "AddPortMapping"]


def test_forwardings_with_the_same_port_on_other_remote_hosts_have_other_keys():
    other = {**WIREGUARD, "NewRemoteHost": "203.0.113.5"}
    rules = _port_client([WIREGUARD, other]).get_port_rules()
    assert list(rules) == ["udp_51820", "udp_51820_203_0_113_5"]


def test_a_row_the_box_gives_without_its_target_is_left_out():
    broken = {k: v for k, v in WIREGUARD.items() if k != "NewInternalClient"}
    assert _port_client([broken]).get_port_rules() == {}


def _wifi_client(boxes: dict[str, tuple[str, str]], enabled: bool = True) -> FritzNetworkClient:
    """A box whose services have this (access point type, band), as X_AVM-DE_GetWLANExtInfo says."""
    client = FritzNetworkClient("192.168.178.1", None, "user", "secret")
    client._fc = MagicMock()

    def call(service, action, **args):
        if service not in boxes:
            raise FritzServiceError("no such service")
        if action == "X_AVM-DE_GetWLANExtInfo":
            kind, band = boxes[service]
            return {"NewX_AVM-DE_APType": kind, "NewX_AVM-DE_FrequencyBand": band}
        if action == "SetEnable":
            return {}
        return {"NewEnable": enabled, "NewSSID": service, "NewBSSID": "AA", "NewStandard": "ax"}

    client._fc.call_action.side_effect = call
    return client


def test_the_wifi_networks_are_named_by_what_the_box_says_not_by_the_index():
    # the guest network is not the last one here, and the 5 GHz one is not the second
    client = _wifi_client(
        {
            "WLANConfiguration1": ("normal", "5000"),
            "WLANConfiguration2": ("guest", "2400"),
            "WLANConfiguration3": ("normal", "2400"),
        }
    )
    networks = client.get_wifi_networks()
    assert {k: v.ssid for k, v in networks.items()} == {
        "5ghz": "WLANConfiguration1",
        "2_4ghz": "WLANConfiguration3",
    }
    assert client.get_guest_wifi() is True
    client.set_wifi_enabled("5ghz", False)
    client._fc.call_action.assert_any_call("WLANConfiguration1", "SetEnable", NewEnable=False)
    client.set_guest_wifi(True)
    client._fc.call_action.assert_any_call("WLANConfiguration2", "SetEnable", NewEnable=True)


def test_a_second_service_on_a_band_or_an_unknown_band_gets_no_switch():
    client = _wifi_client(
        {
            "WLANConfiguration1": ("normal", "2400"),
            "WLANConfiguration2": ("normal", "5000"),
            "WLANConfiguration3": ("normal", "5000"),
            "WLANConfiguration4": ("normal", "60000"),
        }
    )
    assert client.get_wifi_networks().keys() == {"2_4ghz", "5ghz"}


def test_a_box_without_the_ext_info_has_no_wifi_networks_and_refuses_to_switch():
    client = FritzNetworkClient("192.168.178.1", None, "user", "secret")
    client._fc = MagicMock()
    client._fc.call_action.side_effect = FritzServiceError("no such service")
    assert client.get_wifi_networks() == {}
    with pytest.raises(FritzServiceError):
        client.set_wifi_enabled("5ghz", True)
    with pytest.raises(FritzServiceError):
        client.set_wifi_enabled("guest", True)


def test_the_port_mappings_are_read_until_the_box_runs_out():
    client = FritzNetworkClient("192.168.178.1", None, "user", "secret")
    client._fc = MagicMock()
    rows = [
        {
            "NewPortMappingDescription": "Web",
            "NewProtocol": "TCP",
            "NewExternalPort": 443,
            "NewInternalPort": 8443,
            "NewInternalClient": "192.0.2.10",
            "NewEnabled": True,
            "NewLeaseDuration": 0,
        },
        {"NewProtocol": "UDP", "NewExternalPort": 1, "NewInternalPort": 1, "NewEnabled": False},
    ]

    def call(service, action, **args):
        index = args["NewPortMappingIndex"]
        if index >= len(rows):
            raise FritzArrayIndexError("713")
        return rows[index]

    client._fc.call_action.side_effect = call
    entries = client.get_port_mappings()

    assert [e["external_port"] for e in entries] == [443, 1]
    assert entries[0]["description"] == "Web" and entries[0]["client"] == "192.0.2.10"
    assert entries[1]["description"] is None and entries[1]["enabled"] is False


def test_the_port_mappings_are_empty_where_the_box_has_no_upnp_service():
    client = FritzNetworkClient("192.168.178.1", None, "user", "secret")
    client._fc = MagicMock()
    client._fc.call_action.side_effect = FritzServiceError("no such service")
    assert client.get_port_mappings() == []


def test_the_routes_are_read_as_networks_and_say_nothing_of_type_or_status():
    client = FritzNetworkClient("192.168.178.1", None, "user", "secret")
    client._fc = MagicMock()
    rows = [
        {
            "NewEnable": False,
            "NewStatus": "Enabled",
            "NewType": "Host",
            "NewDestIPAddress": "10.8.0.0",
            "NewDestSubnetMask": "255.255.255.0",
            "NewSourceIPAddress": "0.0.0.0",
            "NewSourceSubnetMask": "0.0.0.0",
            "NewGatewayIPAddress": "192.0.2.5",
            "NewInterface": "LanHostConfigManagement1",
            "NewForwardingMetric": 0,
        },
        {
            "NewEnable": True,
            "NewDestIPAddress": "172.16.3.4",
            "NewDestSubnetMask": "255.255.0.0",
            "NewGatewayIPAddress": "0.0.0.0",
            "NewForwardingMetric": 20,
        },
    ]

    def call(service, action, **args):
        if action == "GetForwardNumberOfEntries":
            return {"NewForwardNumberOfEntries": 2}
        return rows[args["NewForwardingIndex"]]

    client._fc.call_action.side_effect = call
    routes = client.get_routes()

    assert [r["network"] for r in routes] == ["10.8.0.0/24", "172.16.0.0/16"]
    assert [r["enabled"] for r in routes] == [False, True]
    assert routes[0]["gateway"] == "192.0.2.5" and routes[1]["gateway"] is None
    assert routes[0]["source"] == "0.0.0.0" and routes[0]["source_mask"] == "0.0.0.0"
    assert routes[1]["metric"] == 20 and routes[0]["interface"] == "LanHostConfigManagement1"
    assert "status" not in routes[0] and "type" not in routes[0]


def test_the_routes_stop_where_the_box_runs_out_and_keep_an_odd_mask_readable():
    client = FritzNetworkClient("192.168.178.1", None, "user", "secret")
    client._fc = MagicMock()

    def call(service, action, **args):
        if action == "GetForwardNumberOfEntries":
            return {"NewForwardNumberOfEntries": 5}  # more than it lists
        if args["NewForwardingIndex"] > 0:
            raise FritzArrayIndexError("713")
        return {"NewDestIPAddress": "10.0.0.0", "NewDestSubnetMask": "bad", "NewEnable": True}

    client._fc.call_action.side_effect = call
    routes = client.get_routes()

    assert len(routes) == 1 and routes[0]["network"] == "10.0.0.0/bad"


def test_the_port_forwardings_set_by_hand_are_read_from_the_page_of_the_web_interface():
    import json
    from pathlib import Path

    page = json.loads(
        (Path(__file__).parent / "fixtures" / "portoverview.json").read_text(encoding="utf-8")
    )
    client = FritzNetworkClient("192.168.178.1", None, "user", "secret")
    client._fc = MagicMock()
    client._web_data = MagicMock(return_value=page)

    rules = client.get_port_forwardings()

    client._web_data.assert_called_once_with(page="portoverview")
    assert [r["uid"] for r in rules] == ["forw1", "forw2", "forw3", "forw4", "forw5"]
    first, _, v4, v6, ranged = rules
    assert first["description"] == "OpenVPN" and first["protocol"] == "UDP"
    assert first["client"] == "192.168.178.40" and first["mac"] == "02:00:00:00:00:40"
    assert first["enabled"] is False and v4["enabled"] is True
    assert first["external_port"] == first["internal_port"] == 1194
    assert first["external_port_end"] is None and first["family"] == "ipv4"
    # a rule of IPv6 is for the address of the device, not for its IPv4 one
    assert v6["family"] == "ipv6" and v6["client"] == "2001:db8:0:1::4521"
    # a range keeps both ends, and the port at the device differs from the one from outside
    assert (ranged["external_port"], ranged["external_port_end"]) == (27015, 27030)
    assert (ranged["internal_port"], ranged["internal_port_end"]) == (27000, 27015)
    # rules that are no port rule (a MyFRITZ share) are not listed
    assert all(r["uid"] != "forw6" for r in rules)


def test_the_page_of_the_port_forwardings_is_none_where_it_is_not_the_expected_one():
    client = FritzNetworkClient("192.168.178.1", None, "user", "secret")
    client._fc = MagicMock()
    for page in ({"pid": "overview"}, {"pid": "portoverview", "data": {}}, "x", None):
        client._web_data = MagicMock(return_value=page)
        assert client.get_port_forwardings() is None
    client._web_data = MagicMock(return_value={"pid": "portoverview", "data": {"devices": []}})
    assert client.get_port_forwardings() == []


def _internet_client(answers: dict[str, dict]) -> tuple[FritzNetworkClient, list[str]]:
    """A box that answers the actions named in ``answers`` and refuses all others."""
    client = FritzNetworkClient("192.168.178.1", None, "user", "secret")
    client._fc = MagicMock()
    asked: list[str] = []

    def call(service, action, **args):
        asked.append(action)
        if action not in answers:
            raise FritzActionError("401")
        return answers[action]

    client._fc.call_action.side_effect = call
    return client, asked


def test_the_add_on_info_replaces_the_two_counter_actions():
    client, asked = _internet_client(
        {"GetStatusInfo": {"NewUptime": 1}, "GetAddonInfos": {"NewX_AVM_DE_TotalBytesSent64": 7}}
    )
    fast, slow = client.get_internet(details=False)
    assert set(fast) == {"GetStatusInfo", "GetAddonInfos"} and slow == {}
    assert "GetTotalBytesSent" not in asked


def test_a_box_without_the_add_on_info_is_asked_for_the_counters():
    client, asked = _internet_client(
        {
            "GetStatusInfo": {"NewUptime": 1},
            "GetTotalBytesSent": {"NewTotalBytesSent": 1},
            "GetTotalBytesReceived": {"NewTotalBytesReceived": 2},
        }
    )
    fast, _ = client.get_internet(details=False)
    assert set(fast) == {"GetStatusInfo", "GetTotalBytesSent", "GetTotalBytesReceived"}
    assert asked.count("GetAddonInfos") == 1


def test_the_web_login_asks_for_the_challenge_with_a_get():
    """A POST without a body is refused by the box with a plain text error."""
    from types import SimpleNamespace

    from custom_components.fritzbox_network.api import FritzNetworkClient, web_login_response

    challenge = "2$10000$aa$2000$bb"
    calls = []

    class Response:
        def __init__(self, text):
            self.text = text

        def raise_for_status(self):
            return None

    class Session:
        def get(self, url, **kwargs):
            calls.append(("get", url))
            sid = "0" * 16
            return Response(
                f"<SessionInfo><SID>{sid}</SID><Challenge>{challenge}</Challenge></SessionInfo>"
            )

        def post(self, url, data=None, **kwargs):
            calls.append(("post", url, data))
            if not data:
                return Response("getcgivars(): Unsupported Content-Type.\n")
            return Response("<SessionInfo><SID>0123456789abcdef</SID></SessionInfo>")

    client = FritzNetworkClient("192.0.2.1", None, "user", "secret")
    client._fc = SimpleNamespace(session=Session(), system_version="8.25")  # noqa: SLF001

    assert client._web_login() == "0123456789abcdef"  # noqa: SLF001
    assert calls[0][0] == "get"
    assert calls[1][2]["response"] == web_login_response(challenge, "secret")


class _LoginBox:
    """A web interface that answers the login with the SIDs it is given, one per attempt."""

    def __init__(self, *sids: str, block: int = 0):
        self.sids = list(sids)
        self.block = block
        self.asked = 0

    def session(self):
        from types import SimpleNamespace

        box = self

        class Response:
            def __init__(self, text):
                self.text = text

            def raise_for_status(self):
                return None

        class Session:
            def get(self, url, **kwargs):
                return Response(
                    "<SessionInfo><Challenge>2$10000$aa$2000$bb</Challenge></SessionInfo>"
                )

            def post(self, url, data=None, **kwargs):
                box.asked += 1
                sid = box.sids.pop(0)
                return Response(
                    f"<SessionInfo><SID>{sid}</SID><BlockTime>{box.block}</BlockTime></SessionInfo>"
                )

        return SimpleNamespace(session=Session(), system_version="8.25")


def _login_client(box, monkeypatch):
    from custom_components.fritzbox_network import api

    clock = [1000.0]
    monkeypatch.setattr(api.time, "monotonic", lambda: clock[0])
    client = api.FritzNetworkClient("192.0.2.1", None, "user", "secret")
    client._fc = box.session()  # noqa: SLF001
    return client, clock


def test_a_refused_web_login_is_not_asked_again_before_the_pause_is_over(monkeypatch):
    """A poll reads the web interface several times: a refusal is not repeated each time."""
    box = _LoginBox("0" * 16, "0" * 16, "0123456789abcdef", block=120)
    client, clock = _login_client(box, monkeypatch)

    with pytest.raises(PermissionError, match="did not accept"):
        client._web_login()  # noqa: SLF001
    assert box.asked == 1
    # the box said 120 s: nothing is sent while that lasts, and the refusal is still a refusal
    for _ in range(5):
        with pytest.raises(PermissionError, match="no login"):
            client._web_login()  # noqa: SLF001
    assert box.asked == 1
    clock[0] += 119
    with pytest.raises(PermissionError, match="no login"):
        client._web_login()  # noqa: SLF001
    assert box.asked == 1
    clock[0] += 2
    with pytest.raises(PermissionError, match="did not accept"):
        client._web_login()  # noqa: SLF001
    assert box.asked == 2


def test_the_pause_after_refused_web_logins_grows_and_ends_with_a_login(monkeypatch):
    from custom_components.fritzbox_network.const import (
        LOGIN_RETRY_MAX_SECONDS,
        LOGIN_RETRY_MIN_SECONDS,
    )

    box = _LoginBox(*["0" * 16] * 12, "0123456789abcdef", "0" * 16)
    client, clock = _login_client(box, monkeypatch)

    pauses = []
    for _ in range(8):
        with pytest.raises(PermissionError, match="did not accept"):
            client._web_login()  # noqa: SLF001
        pauses.append(client._login_blocked_until - clock[0])  # noqa: SLF001
        clock[0] = client._login_blocked_until + 0.1  # noqa: SLF001
    # without a BlockTime of the box: doubling from the least pause up to the most
    assert pauses[0] == LOGIN_RETRY_MIN_SECONDS
    assert pauses[1] == 2 * LOGIN_RETRY_MIN_SECONDS
    assert pauses == sorted(pauses)
    assert pauses[-1] == LOGIN_RETRY_MAX_SECONDS

    # the box lets the login through again: the pause is over for good
    while box.sids[0] == "0" * 16:
        with pytest.raises(PermissionError):
            client._web_login()  # noqa: SLF001
        clock[0] = client._login_blocked_until + 0.1  # noqa: SLF001
    assert client._web_login() == "0123456789abcdef"  # noqa: SLF001
    assert client._login_blocked_until == 0.0  # noqa: SLF001
    box.asked = 0
    with pytest.raises(PermissionError, match="did not accept"):
        client._web_login()  # noqa: SLF001
    assert client._login_blocked_until - clock[0] == LOGIN_RETRY_MIN_SECONDS  # noqa: SLF001


def test_a_blocked_web_login_is_not_repeated_by_the_polls(monkeypatch):
    """The reads of one poll together send one login, not one each."""
    box = _LoginBox(*["0" * 16] * 20, block=0)
    client, _ = _login_client(box, monkeypatch)
    client._fc.call_action = lambda *args, **kwargs: {}  # noqa: SLF001

    for read in (
        lambda: client.get_vpn(),
        lambda: client.get_utilization(),
        lambda: client.get_cpu_temperature(),
        lambda: client.get_ip_reservations(["aa:bb:cc:00:00:01", "aa:bb:cc:00:00:02"], max_age=0),
    ):
        try:
            read()
        except PermissionError:
            pass
    assert box.asked == 1


BOX_CLOSED = threading.Event()
STOPPED: list[str] = []


@contextlib.contextmanager
def _box(script):
    """A local web server that plays the capture of a box: ``script(handler)`` writes the answer."""
    import http.server
    import threading

    class Handler(http.server.BaseHTTPRequestHandler):
        protocol_version = "HTTP/1.0"

        def do_GET(self):  # noqa: N802
            if "iface=stopall" in self.path:
                STOPPED.append(self.path)
                self.send_response(200)
                self.end_headers()
                self.wfile.write(b"ok")
                return
            script(self)

        def log_message(self, *args):
            return None

    class Server(http.server.ThreadingHTTPServer):
        daemon_threads = False  # server_close() waits for the handlers

    BOX_CLOSED.clear()
    STOPPED.clear()
    server = Server(("127.0.0.1", 0), Handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    try:
        yield f"127.0.0.1:{server.server_port}"
    finally:
        BOX_CLOSED.set()
        server.shutdown()
        server.server_close()


def _capture(host, tmp_path, seconds, max_bytes=10_000_000, stop=None):
    import threading

    from custom_components.fritzbox_network.api import FritzNetworkClient

    client = FritzNetworkClient(host, None, "user", "secret")
    client._web_sid = "0123456789abcdef"  # noqa: SLF001
    client._web_login = lambda: "0123456789abcdef"  # noqa: SLF001
    path = tmp_path / "x.pcap"
    reason = client.capture(
        "1-lan", path, seconds, max_bytes, stop or threading.Event(), lambda n: None
    )
    return reason, path


PCAP_HEAD = b"\xd4\xc3\xb2\xa1" + b"\0" * 20


def _stream(handler, quiet=False):
    handler.send_response(200)
    handler.end_headers()
    handler.wfile.write(PCAP_HEAD)
    handler.wfile.flush()
    try:
        for _ in range(100):
            if BOX_CLOSED.wait(0.2):
                return
            if not quiet:
                handler.wfile.write(b"x" * 50)
                handler.wfile.flush()
    except OSError:
        return


@pytest.mark.usefixtures("socket_enabled")
def test_a_capture_answered_with_text_names_what_the_box_said(tmp_path):
    import pytest

    def refuse(handler):
        handler.send_response(200)
        handler.end_headers()
        handler.wfile.write(b"Permission denied for this user\n")

    with _box(refuse) as host, pytest.raises(ValueError, match="Permission denied"):
        _capture(host, tmp_path, 5)


@pytest.mark.usefixtures("socket_enabled")
def test_a_capture_that_never_ends_stops_when_the_time_is_up(tmp_path):
    started = time.monotonic()
    with _box(_stream) as host:
        reason, path = _capture(host, tmp_path, 1)

    assert reason == "time"
    assert time.monotonic() - started < 5
    assert len(STOPPED) == 1  # the box was told to end the capture
    assert path.read_bytes().startswith(PCAP_HEAD)


@pytest.mark.usefixtures("socket_enabled")
def test_a_quiet_capture_stops_when_the_user_stops_it(tmp_path):
    import threading

    stop = threading.Event()
    threading.Timer(0.5, stop.set).start()
    started = time.monotonic()
    with _box(lambda h: _stream(h, quiet=True)) as host:
        reason, _ = _capture(host, tmp_path, 60, stop=stop)

    assert reason == "stopped"
    assert time.monotonic() - started < 5


@pytest.mark.usefixtures("socket_enabled")
def test_a_capture_stops_at_the_size_limit(tmp_path):
    with _box(_stream) as host:
        reason, path = _capture(host, tmp_path, 30, max_bytes=100)

    assert reason == "size"
    assert path.stat().st_size >= 100


@pytest.mark.usefixtures("socket_enabled")
def test_the_modified_tcpdump_header_of_the_box_is_accepted(tmp_path):
    import struct

    head = struct.pack(">IHHiIII", 0xA1B2CD34, 2, 4, 0, 0, 2048, 1)

    def modified(handler):
        handler.send_response(200)
        handler.end_headers()
        handler.wfile.write(head)

    with _box(modified) as host:
        reason, path = _capture(host, tmp_path, 5)

    assert reason == "ended"  # the box closed the stream itself, long before the time was up
    assert path.read_bytes() == head


@pytest.mark.usefixtures("socket_enabled")
def test_a_capture_the_box_cuts_off_keeps_what_came(tmp_path):
    import socket
    import struct

    def cut(handler):
        handler.send_response(200)
        handler.end_headers()
        handler.wfile.write(PCAP_HEAD + b"x" * 500)
        handler.wfile.flush()
        time.sleep(0.3)
        # a reset instead of an orderly end: the read on our side fails with an error
        handler.connection.setsockopt(socket.SOL_SOCKET, socket.SO_LINGER, struct.pack("ii", 1, 0))
        handler.connection.close()

    with _box(cut) as host:
        reason, path = _capture(host, tmp_path, 30)

    assert reason == "error"
    assert path.read_bytes().startswith(PCAP_HEAD + b"x" * 500)


@pytest.mark.usefixtures("socket_enabled")
def test_a_capture_with_a_session_the_box_dropped_logs_in_again(tmp_path):
    sids = []

    def answer(handler):
        sids.append("old" if "sid=0123456789abcdef" in handler.path else "new")
        if sids[-1] == "old":
            handler.send_response(403)
            handler.end_headers()
            return
        handler.send_response(200)
        handler.end_headers()
        handler.wfile.write(PCAP_HEAD)

    from custom_components.fritzbox_network.api import FritzNetworkClient

    with _box(answer) as host:
        client = FritzNetworkClient(host, None, "user", "secret")
        client._web_sid = "0123456789abcdef"  # noqa: SLF001
        client._web_login = lambda: "fedcba9876543210"  # noqa: SLF001
        path = tmp_path / "x.pcap"
        reason = client.capture("1-lan", path, 5, 10_000, threading.Event(), lambda n: None)

    assert sids == ["old", "new"]
    assert reason == "ended"
    assert path.read_bytes() == PCAP_HEAD


@pytest.mark.usefixtures("socket_enabled")
def test_a_refused_capture_drops_the_session_only_once(tmp_path):
    def refuse(handler):
        handler.send_response(403)
        handler.end_headers()

    with _box(refuse) as host, pytest.raises(ValueError, match="403"):
        client = FritzNetworkClient(host, None, "user", "secret")
        client._web_sid = "0123456789abcdef"  # noqa: SLF001
        logins = []
        client._web_login = lambda: logins.append(1) or "fedcba9876543210"  # noqa: SLF001
        try:
            client.capture("1-lan", tmp_path / "x.pcap", 5, 10_000, threading.Event(), print)
        finally:
            assert logins == [1]


def test_the_certificate_of_the_box_is_checked_only_when_asked_and_with_tls():
    import ssl
    from types import SimpleNamespace

    from custom_components.fritzbox_network.api import FritzNetworkClient

    seen = []

    class Session:
        verify = False

        def get(self, url, **kwargs):
            seen.append(kwargs.get("verify"))
            return SimpleNamespace(text="", raise_for_status=lambda: None)

    for use_tls, verify_tls, expected in (
        (True, True, True),
        (True, False, False),
        (False, True, False),  # nothing to check on a plain connection
    ):
        seen.clear()
        client = FritzNetworkClient("192.0.2.1", None, "u", "p", use_tls, verify_tls)
        client._fc = SimpleNamespace(session=Session())  # noqa: SLF001
        client._web_get("/x")  # noqa: SLF001
        assert seen == [expected]

    checked = FritzNetworkClient("192.0.2.1", None, "u", "p", True, True)
    context = checked._new_connection()._context  # noqa: SLF001
    assert context.verify_mode == ssl.CERT_REQUIRED
    unchecked = FritzNetworkClient("192.0.2.1", None, "u", "p", True, False)
    assert unchecked._new_connection()._context.verify_mode == ssl.CERT_NONE  # noqa: SLF001


def test_connecting_sets_the_session_to_the_choice_about_the_certificate():
    from unittest.mock import patch

    from custom_components.fritzbox_network.api import FritzNetworkClient

    for verify_tls in (True, False):
        with patch("custom_components.fritzbox_network.api.FritzConnection") as connection:
            client = FritzNetworkClient("192.0.2.1", None, "u", "p", True, verify_tls)
            client.connect()
            assert connection.return_value.session.verify is verify_tls


@pytest.mark.parametrize(
    ("version", "md5_allowed"),
    [("6.93", True), ("7.12", True), ("7.24", False), ("8.25", False), (None, False), ("x", False)],
)
def test_only_a_box_with_an_old_firmware_gets_the_md5_login(version, md5_allowed):
    from types import SimpleNamespace

    from custom_components.fritzbox_network.api import FritzNetworkClient

    client = FritzNetworkClient("192.0.2.1", None, "user", "secret")
    client._fc = SimpleNamespace(system_version=version)  # noqa: SLF001

    assert client._old_login_firmware() is md5_allowed  # noqa: SLF001


@pytest.mark.parametrize(
    "name", ["FritzActionFailedError", "FritzInternalError", "FritzSecurityError"]
)
def test_an_action_the_box_fails_is_left_out_like_a_refused_one(name):
    from fritzconnection.core import exceptions

    error = getattr(exceptions, name)
    client, _ = _internet_client({"GetStatusInfo": {"NewUptime": 1}})
    real = client._fc.call_action.side_effect  # noqa: SLF001

    def call(service, action, **kwargs):
        if action == "GetAddonInfos":
            raise error("fails")
        return real(service, action, **kwargs)

    client._fc.call_action.side_effect = call  # noqa: SLF001
    fast, _ = client.get_internet(details=False)
    assert "GetStatusInfo" in fast and "GetAddonInfos" not in fast


def test_the_session_id_is_not_in_the_error_of_a_web_get():
    from types import SimpleNamespace

    import requests

    from custom_components.fritzbox_network.api import FritzNetworkClient

    class Session:
        def get(self, url, **kwargs):
            raise requests.ConnectionError(f"HTTPConnectionPool: Max retries with url: {url}")

    client = FritzNetworkClient("192.0.2.1", None, "user", "secret")
    client._fc = SimpleNamespace(session=Session(), system_version="8.25")  # noqa: SLF001
    with pytest.raises(requests.ConnectionError) as err:
        client._web_get("/query.lua?sid=0123456789abcdef&CPUTEMP=x")  # noqa: SLF001
    assert "0123456789abcdef" not in str(err.value)
    assert "sid=***" in str(err.value)


def test_the_wifi_password_of_a_request_stays_out_of_the_fritzconnection_log(caplog):
    import logging

    import custom_components.fritzbox_network.api  # noqa: F401  (puts the filter on the logger)

    envelope = "<s:Body><NewKeyPassphrase>hunter2hunter2</NewKeyPassphrase><NewSSID>x</NewSSID>"
    with caplog.at_level(logging.DEBUG, logger="fritzconnection"):
        logging.getLogger("fritzconnection").debug(envelope)
    assert "hunter2hunter2" not in caplog.text
    assert "<NewKeyPassphrase>******</NewKeyPassphrase>" in caplog.text
    assert "<NewSSID>x</NewSSID>" in caplog.text


def _filtered(host, tmp_path, seconds, bpf="host 192.168.178.21 and tcp port 443"):
    import threading

    from custom_components.fritzbox_network.api import FritzNetworkClient

    client = FritzNetworkClient(host, None, "user", "secret")
    client._web_sid = "0123456789abcdef"  # noqa: SLF001
    client._web_login = lambda: "0123456789abcdef"  # noqa: SLF001
    path = tmp_path / "x.pcap"
    reason = client.capture(
        "1-lan", path, seconds, 10_000_000, threading.Event(), lambda n: None, bpf=bpf
    )
    return reason, path


@pytest.mark.usefixtures("socket_enabled")
def test_a_filter_goes_to_the_box_with_spaces_as_percent_20(tmp_path):
    asked = []

    def stream(handler):
        asked.append(handler.path)
        _stream(handler)

    with _box(stream) as host:
        reason, _ = _filtered(host, tmp_path, 1)

    assert reason == "time"
    assert "filter=host%20192.168.178.21%20and%20tcp%20port%20443&" in asked[0]


@pytest.mark.usefixtures("socket_enabled")
def test_a_filter_the_box_refuses_is_told_apart(tmp_path):
    from custom_components.fritzbox_network.api import FilterRejected

    def refuse(handler):
        handler.send_response(200)
        handler.end_headers()

    with _box(refuse) as host, pytest.raises(FilterRejected):
        _filtered(host, tmp_path, 30)


@pytest.mark.usefixtures("socket_enabled")
def test_a_filtered_capture_waits_through_silence_and_says_that_nothing_matched(
    tmp_path, monkeypatch
):
    from custom_components.fritzbox_network import api

    # longer than a quiet capture without a filter would be waited for
    monkeypatch.setattr(api, "CAPTURE_READ_TIMEOUT", 0.2)

    def nothing(handler):
        handler.send_response(200)
        handler.end_headers()
        handler.wfile.flush()
        BOX_CLOSED.wait(10)

    started = time.monotonic()
    with _box(nothing) as host, pytest.raises(api.NoMatch):
        _filtered(host, tmp_path, 1)

    assert time.monotonic() - started >= 0.9


def _upnp_error(code: str) -> FritzConnectionException:
    """A SOAP error as the library words it where it has no class for the code."""
    return FritzConnectionException(f"UPnPError: \nerrorCode: {code}\nerrorDescription: x")


def _refusing_client(
    refused: dict[tuple[str, str], Exception], optional_wifi: bool = True
) -> FritzNetworkClient:
    """A repeater with 2.4 GHz, 5 GHz and a guest network that refuses some (service, action)."""
    client = _wifi_client(
        {
            "WLANConfiguration1": ("normal", "2400"),
            "WLANConfiguration2": ("normal", "5000"),
            "WLANConfiguration3": ("guest", "2400"),
        }
    )
    client._optional_wifi = optional_wifi
    answer = client._fc.call_action.side_effect

    def call(service, action, **args):
        if (service, action) in refused:
            raise refused[(service, action)]
        return answer(service, action, **args)

    client._fc.call_action.side_effect = call
    return client


@pytest.mark.parametrize("error", [_upnp_error("504"), FritzActionError("errorCode: 401")])
@pytest.mark.parametrize("action", ["X_AVM-DE_GetWLANExtInfo", "GetInfo"])
def test_a_repeater_that_refuses_a_wifi_read_still_tells_the_other_networks(action, error):
    client = _refusing_client({("WLANConfiguration3", action): error})

    assert set(client.get_wifi_networks()) == {"2_4ghz", "5ghz"}
    assert client.get_guest_wifi_info() is None  # unknown, not off

    client = _refusing_client({("WLANConfiguration2", action): error})
    assert set(client.get_wifi_networks()) == {"2_4ghz"}
    assert client.get_guest_wifi_info() is not None


def test_a_network_that_answered_504_is_looked_for_again():
    refused = {("WLANConfiguration2", "X_AVM-DE_GetWLANExtInfo"): _upnp_error("504")}
    client = _refusing_client(refused)
    assert set(client.get_wifi_networks()) == {"2_4ghz"}

    refused.clear()

    assert set(client.get_wifi_networks()) == {"2_4ghz", "5ghz"}


@pytest.mark.parametrize("action", ["X_AVM-DE_GetWLANExtInfo", "GetInfo"])
@pytest.mark.parametrize(
    ("optional_wifi", "error"),
    [
        (False, _upnp_error("504")),
        (True, _upnp_error("5040")),
        (True, FritzConnectionException("Unable to perform operation.")),
        (True, TimeoutError()),
    ],
)
def test_other_wifi_errors_and_those_of_the_main_box_are_raised(action, optional_wifi, error):
    client = _refusing_client({("WLANConfiguration1", action): error}, optional_wifi)

    with pytest.raises(type(error)):
        client.get_wifi_networks()


def _environment_client() -> FritzNetworkClient:
    """A box with a guest network and two bands whose channel it tells."""
    client = _wifi_client(
        {
            "WLANConfiguration1": ("normal", "5000"),
            "WLANConfiguration2": ("normal", "2400"),
            "WLANConfiguration3": ("guest", "2400"),
        }
    )
    base = client._fc.call_action.side_effect
    channels = {"WLANConfiguration1": (36, False), "WLANConfiguration2": (11, True)}

    def call(service, action, **args):
        if action == "GetChannelInfo":
            channel, auto = channels[service]
            return {"NewChannel": channel, "NewX_AVM-DE_AutoChannelEnabled": auto}
        return base(service, action, **args)

    client._fc.call_action.side_effect = call
    return client


def _environment_page() -> dict:
    return json.loads((Path(__file__).parent / "fixtures" / "wifi_environment.json").read_text())


def test_the_wifi_environment_is_asked_of_the_page_and_gets_the_channel_of_each_band():
    client = _environment_client()
    client._web_data = MagicMock(return_value=_environment_page())

    result = client.get_wifi_environment("de")

    client._web_data.assert_called_once_with(
        read_timeout=25,
        page="chan",
        xhrId="environment",
        requestCount="0",
        useajax="1",
        lang="de",
    )
    assert result["supported"] is True and result["ready"] is True
    assert {b["key"]: (b["channel"], b["auto"]) for b in result["bands"]} == {
        "2_4ghz": (11, True),
        "5ghz": (36, False),
    }
    assert all("networks" in band for band in result["bands"])


@pytest.mark.parametrize("page", [json.JSONDecodeError("no JSON", "", 0), {"data": {}}])
def test_without_an_environment_the_channels_are_still_told(page):
    client = _environment_client()
    client._web_data = MagicMock(
        side_effect=page if isinstance(page, Exception) else None, return_value=page
    )

    assert client.get_wifi_environment("en") == {
        "supported": False,
        "ready": True,
        "bands": [
            {"key": "2_4ghz", "channel": 11, "auto": True},
            {"key": "5ghz", "channel": 36, "auto": False},
        ],
    }


def test_a_running_search_is_passed_on_as_not_ready():
    client = _environment_client()
    client._web_data = MagicMock(return_value={"data": {"scanstate": "1"}})

    assert client.get_wifi_environment("en") == {"supported": True, "ready": False, "bands": []}


def test_a_band_whose_channel_cannot_be_read_does_not_fail_the_environment():
    client = _environment_client()
    base = client._fc.call_action.side_effect

    def call(service, action, **args):
        if action == "GetChannelInfo" and service == "WLANConfiguration1":
            raise FritzActionError("refused")
        return base(service, action, **args)

    client._fc.call_action.side_effect = call
    client._web_data = MagicMock(return_value=_environment_page())

    bands = {b["key"]: b for b in client.get_wifi_environment("en")["bands"]}

    assert (bands["5ghz"]["channel"], bands["5ghz"]["auto"]) == (None, None)
    assert bands["2_4ghz"]["channel"] == 11


def test_a_refused_login_is_no_box_without_an_environment():
    client = _environment_client()
    client._web_data = MagicMock(side_effect=PermissionError("refused"))

    with pytest.raises(PermissionError):
        client.get_wifi_environment("en")


def _web_box(client, *answers, sid="old"):
    """Let data.lua give these answers (text, status or error) and count its posts and logins."""
    posts, logins = [], []
    left = list(answers)

    def post(url, data=None, timeout=None, **kwargs):
        posts.append((data["sid"], timeout))
        answer = left.pop(0)
        if isinstance(answer, Exception):
            raise answer
        response = requests.Response()
        response.status_code = answer if isinstance(answer, int) else 200
        response._content = b"" if isinstance(answer, int) else answer.encode()
        return response

    def login():
        logins.append(1)
        client._web_sid = f"new{len(logins)}"
        return client._web_sid

    client._fc.session.post = post
    client._web_login = login
    client._web_sid = sid
    return posts, logins


@pytest.mark.parametrize("status", [401, 403])
def test_a_page_refused_to_the_user_leaves_the_channels_and_the_session(status):
    client = _environment_client()
    posts, logins = _web_box(client, status, status)

    result = client.get_wifi_environment("en")

    assert result["supported"] is False
    assert [band["channel"] for band in result["bands"]] == [11, 36]
    # the old session may have ended: one new login, which then stays for the other requests
    assert [sid for sid, _ in posts] == ["old", "new1"]
    assert client._web_sid == "new1"


def test_a_page_refused_to_a_new_session_is_not_asked_again():
    client = _environment_client()
    posts, logins = _web_box(client, 403, sid=None)

    assert client.get_wifi_environment("en")["supported"] is False
    assert (len(posts), len(logins)) == (1, 1)


def test_an_ended_session_is_renewed_for_the_environment():
    client = _environment_client()
    _web_box(client, 403, json.dumps(_environment_page()))

    assert client.get_wifi_environment("en")["supported"] is True


def test_the_environment_has_its_own_timeout_and_is_not_repeated_after_it():
    client = _environment_client()
    posts, logins = _web_box(client, requests.ReadTimeout("slow"))

    with pytest.raises(requests.Timeout):
        client.get_wifi_environment("en")

    assert posts == [("old", (10, 25))]
    assert not logins
    assert client._web_sid == "old"


def test_other_web_requests_are_still_repeated_after_a_timeout():
    client = _environment_client()
    posts, logins = _web_box(client, requests.ReadTimeout("slow"), "{}")

    assert client._web_data(page="netDev") == {}
    assert posts == [("old", 10), ("new1", 10)]


def test_another_http_error_of_the_environment_is_an_error():
    client = _environment_client()
    _web_box(client, 500, 500)

    with pytest.raises(requests.HTTPError):
        client.get_wifi_environment("en")


@pytest.mark.parametrize(
    "error",
    [
        ValueError("the login page did not answer with XML"),
        requests.HTTPError(response=MagicMock(status_code=403)),
    ],
)
def test_a_broken_login_is_no_box_without_an_environment(error):
    client = _environment_client()
    _web_box(client, sid=None)
    client._web_login = MagicMock(side_effect=error)

    with pytest.raises(type(error)):
        client.get_wifi_environment("en")


def _chan_page(chan24=0, chan5=0, **data) -> dict:
    """The answer of page=chan, xhrId=all: the settings of the radio channels."""
    page = chan_answer()
    page["data"]["24ghz"] |= {"currentChannel": chan24, "channels": [{"value": 1}, {"value": "6"}]}
    page["data"]["5ghz"] |= {"currentChannel": chan5, "channels": [{"value": 36}, {"value": 100}]}
    page["data"] |= data
    return page


def _chan_box(client, *answers, sid="old"):
    """Let data.lua give these answers (dict, text, status or error) and keep what was posted."""
    posts = []
    left = list(answers)

    def post(url, data=None, timeout=None, **kwargs):
        posts.append({"data": data, "timeout": timeout, **kwargs})
        answer = left.pop(0)
        if isinstance(answer, Exception):
            raise answer
        response = requests.Response()
        response.status_code = answer if isinstance(answer, int) else 200
        if isinstance(answer, dict):
            answer = json.dumps(answer)
        response._content = b"" if isinstance(answer, int) else answer.encode()
        return response

    client._fc.session.post = post
    client._web_login = MagicMock(side_effect=AssertionError("no login expected"))
    client._web_sid = sid
    return posts


def _writes(posts) -> list[dict]:
    return [p["data"] for p in posts if "apply" in p["data"] or "refresh" in p["data"]]


@pytest.fixture
def quick_confirm(monkeypatch):
    monkeypatch.setattr(api, "CHANNEL_CONFIRM_PAUSE", 0)


def test_a_channel_is_written_once_and_read_back(quick_confirm):
    client = _environment_client()
    posts = _chan_box(
        client,
        _chan_page(),
        {"sid": "fresh", "data": {}},
        _chan_page(),
        _chan_page(chan24=6),
    )

    client.set_wifi_channel("2_4ghz", 6)

    expected = {k: v for k, v in CHAN_FORM.items() if k != "use1213"} | {"chan24ghz": "6"}
    assert _writes(posts) == [
        {"xhr": "1", "sid": "old", "lang": "de", "page": "chan", "apply": "", **expected}
    ]
    assert posts[1]["timeout"] == (REQUEST_TIMEOUT, 40)
    assert posts[1]["allow_redirects"] is False
    assert [p["data"].get("xhrId") for p in posts] == ["all", None, "all", "all"]


def test_the_new_session_id_of_the_answer_is_used(quick_confirm):
    client = _environment_client()
    posts = _chan_box(client, _chan_page(), {"sid": "fresh", "data": {}}, _chan_page(chan5=36))

    client.set_wifi_channel("5ghz", 36)

    assert posts[2]["data"]["sid"] == "fresh"
    assert client._web_sid == "fresh"


def test_a_second_factor_is_not_repeated(quick_confirm):
    client = _environment_client()
    posts = _chan_box(client, _chan_page(), {"sid": "fresh", "data": {"twofactor": "button"}})

    with pytest.raises(ChannelError) as raised:
        client.set_wifi_channel("2_4ghz", 6)

    assert raised.value.code == "confirmation"
    assert len(posts) == 2


@pytest.mark.parametrize(
    "answer", [requests.ReadTimeout("late"), "<html>", 403, {"data": {}}, "[]"]
)
def test_an_unreadable_or_late_write_answer_is_not_sent_again(monkeypatch, answer):
    monkeypatch.setattr(api, "CHANNEL_CONFIRM_PAUSE", 0)
    client = _environment_client()
    posts = _chan_box(client, _chan_page(), answer, _chan_page(chan24=6))
    client._web_login = MagicMock(return_value="new")

    client.set_wifi_channel("2_4ghz", 6)

    assert len(_writes(posts)) == 1
    # without a session id of the answer the old one is not used again
    assert posts[2]["data"]["sid"] == "new"

    monkeypatch.setattr(api, "CHANNEL_CONFIRM_SECONDS", 0)
    posts = _chan_box(client, _chan_page(), answer, _chan_page())
    client._web_login = MagicMock(return_value="new")
    with pytest.raises(ChannelError) as raised:
        client.set_wifi_channel("2_4ghz", 6)
    assert raised.value.code == "not_confirmed"
    assert len(_writes(posts)) == 1


def test_a_read_back_that_fails_counts_as_not_yet(quick_confirm):
    client = _environment_client()
    late = requests.ReadTimeout("restarting")
    posts = _chan_box(
        client,
        _chan_page(),
        {"sid": "fresh"},
        late,
        {"data": {}},
        _chan_page(chan24=6),
    )

    client.set_wifi_channel("2_4ghz", 6)

    assert len(posts) == 5


@pytest.mark.parametrize(
    ("page", "channel", "reason"),
    [
        (_chan_page(channelSelectMode="auto"), 6, "auto_mode"),
        (_chan_page(isAdopted=True), 6, "repeater"),
        (_chan_page(), 11, "unsupported"),
        ("<html>", 6, "unsupported"),
    ],
)
def test_nothing_is_written_where_the_box_offers_nothing(page, channel, reason):
    client = _environment_client()
    posts = _chan_box(client, page, page)
    client._web_login = MagicMock(return_value="new")

    with pytest.raises(ChannelError) as raised:
        client.set_wifi_channel("2_4ghz", channel)

    assert (raised.value.code, raised.value.reason) == ("not_changeable", reason)
    assert _writes(posts) == []


def test_a_second_write_is_refused(quick_confirm):
    client = _environment_client()
    codes = []

    def during(*args, **kwargs):
        for second in (lambda: client.set_wifi_channel("5ghz", 36), client.start_wifi_scan):
            with pytest.raises(ChannelError) as raised:
                second()
            codes.append(raised.value.code)
        # the other requests of the box are not kept waiting between the read-backs
        assert not client._lock.locked()

    posts = _chan_box(client, _chan_page(), {"sid": "fresh"}, _chan_page(), _chan_page(chan24=6))
    with patch.object(api.time, "sleep", during):
        client.set_wifi_channel("2_4ghz", 6)

    assert codes == ["busy", "busy"]
    assert len(_writes(posts)) == 1
    # free again afterwards
    _chan_box(client, _chan_page(), {"data": {"refresh": ""}})
    client.start_wifi_scan()


SEARCH_ACTIONS = [
    lambda client: client.set_wifi_channel("2_4ghz", 6),
    lambda client: client.start_wifi_scan(),
]


@pytest.mark.parametrize("action", SEARCH_ACTIONS, ids=["channel", "scan"])
@pytest.mark.parametrize("state", ["1", "2", 0, None])
def test_nothing_is_written_while_the_box_searches(action, state):
    client = _environment_client()
    posts = _chan_box(client, _chan_page(scanstate=state))

    with pytest.raises(ChannelError) as raised:
        action(client)

    assert raised.value.code == "busy"
    assert _writes(posts) == []


@pytest.mark.parametrize("state", ["0", "3"])
def test_a_finished_search_does_not_block_a_write(quick_confirm, state):
    client = _environment_client()
    posts = _chan_box(
        client, _chan_page(scanstate=state), {"sid": "s", "data": {}}, _chan_page(chan24=6)
    )
    client.set_wifi_channel("2_4ghz", 6)
    assert len(_writes(posts)) == 1

    posts = _chan_box(client, _chan_page(scanstate=state), {"data": {"refresh": ""}})
    client.start_wifi_scan()
    assert len(_writes(posts)) == 1


def test_the_settings_of_a_searching_box_are_still_read():
    client = _environment_client()
    pages = {"environment": _environment_page(), "all": _chan_page(chan5=36, scanstate="1")}
    client._web_data = MagicMock(side_effect=lambda **kw: pages[kw["xhrId"]])

    assert client.get_wifi_environment("de", settings=True)["change"] is None


def test_a_scan_sends_the_form_with_refresh():
    client = _environment_client()
    posts = _chan_box(client, _chan_page(), {"sid": "fresh", "data": {"refresh": ""}})

    client.start_wifi_scan()

    assert _writes(posts) == [
        {"xhr": "1", "sid": "old", "lang": "de", "page": "chan", "refresh": "", **CHAN_FORM}
    ]
    assert len(posts) == 2
    assert client._web_sid == "fresh"


@pytest.mark.parametrize(
    ("answer", "code"),
    [
        ({"sid": "s", "data": {"twofactor": "button"}}, "confirmation"),
        (requests.ReadTimeout("late"), "not_confirmed"),
    ],
)
def test_a_scan_that_was_not_taken_is_told(answer, code):
    client = _environment_client()
    posts = _chan_box(client, _chan_page(), answer)

    with pytest.raises(ChannelError) as raised:
        client.start_wifi_scan()

    assert raised.value.code == code
    assert len(posts) == 2


def test_the_environment_tells_what_can_be_changed():
    client = _environment_client()
    pages = {"environment": _environment_page(), "all": _chan_page(chan5=36)}
    client._web_data = MagicMock(side_effect=lambda **kw: pages[kw["xhrId"]])

    result = client.get_wifi_environment("de", settings=True)
    assert result["change"] is None
    assert {b["key"]: b["set"] for b in result["bands"]} == {"2_4ghz": 0, "5ghz": 36}

    pages["all"] = _chan_page(channelSelectMode="auto")
    result = client.get_wifi_environment("de", settings=True)
    assert result["change"] == "auto_mode"
    assert [b["set"] for b in result["bands"]] == [None, None]

    client._web_data.reset_mock()
    result = client.get_wifi_environment("de")
    assert "change" not in result
    assert all("set" not in band for band in result["bands"])
    assert client._web_data.call_count == 1


@pytest.mark.parametrize(
    "error", [requests.ReadTimeout("late"), json.JSONDecodeError("no", "", 0), PermissionError()]
)
def test_settings_that_cannot_be_read_leave_the_environment(error):
    client = _environment_client()
    client._web_data = MagicMock(side_effect=[_environment_page(), error])

    result = client.get_wifi_environment("de", settings=True)

    assert result["supported"] is True and result["bands"]
    assert result["change"] == "unsupported"
    assert [b["set"] for b in result["bands"]] == [None, None]


def test_the_settings_are_not_read_while_the_box_searches():
    client = _environment_client()
    client._web_data = MagicMock(return_value={"data": {"scanstate": "1"}})

    result = client.get_wifi_environment("de", settings=True)

    assert result == {"supported": True, "ready": False, "bands": []}
    assert client._web_data.call_count == 1


@pytest.mark.usefixtures("socket_enabled")
@pytest.mark.parametrize("status", [401, 307])
def test_the_form_arrives_once_even_where_requests_would_send_it_again(monkeypatch, status):
    """A digest challenge or a redirect makes requests repeat a POST on its own."""
    received = []

    class Handler(http.server.BaseHTTPRequestHandler):
        def do_POST(self):  # noqa: N802
            received.append(self.rfile.read(int(self.headers["Content-Length"])))
            self.send_response(status)
            if status == 401:
                self.send_header("WWW-Authenticate", 'Digest realm="box", nonce="n", qop="auth"')
            else:
                self.send_header("Location", "/data.lua")
            self.send_header("Content-Length", "0")
            self.end_headers()

        def log_message(self, *args):
            return None

    server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    monkeypatch.setattr(api, "CHANNEL_CONFIRM_SECONDS", 0)
    client = _environment_client()
    client._host = f"127.0.0.1:{server.server_port}"
    # as fritzconnection sets it up: the session signs a request anew after a 401
    with requests.Session() as session:
        session.trust_env = False
        session.auth = requests.auth.HTTPDigestAuth("user", "secret")
        client._fc.session = session
        client._web_sid = "old"
        client._web_data = MagicMock(return_value=_chan_page())
        try:
            with pytest.raises(ChannelError):
                client.set_wifi_channel("2_4ghz", 6)
        finally:
            server.shutdown()
            server.server_close()

    assert len(received) == 1


def test_a_scan_is_taken_by_what_the_box_answers_not_by_a_new_session():
    client = _environment_client()
    _chan_box(client, _chan_page(), {"data": {"refresh": "", "scanstate": "1"}})

    client.start_wifi_scan()

    assert client._web_sid is None


@pytest.mark.parametrize(
    "answer", [{"data": {}}, {"sid": "fresh", "data": {"scanstate": "0"}}, {"sid": "fresh"}]
)
def test_a_scan_answered_without_a_refresh_is_not_a_success(answer):
    client = _environment_client()
    posts = _chan_box(client, _chan_page(), answer)

    with pytest.raises(ChannelError) as raised:
        client.start_wifi_scan()

    assert raised.value.code == "not_confirmed"
    assert len(posts) == 2


def test_without_an_environment_the_settings_are_not_read():
    client = _environment_client()
    client._web_data = MagicMock(return_value={"data": {}})

    result = client.get_wifi_environment("de", settings=True)

    assert result["change"] == "unsupported"
    assert [b["set"] for b in result["bands"]] == [None, None]
    assert client._web_data.call_count == 1


def test_no_read_back_is_started_that_would_end_past_the_time(monkeypatch):
    now = [0.0]
    monkeypatch.setattr(api.time, "monotonic", lambda: now[0])
    monkeypatch.setattr(api.time, "sleep", lambda seconds: now.__setitem__(0, now[0] + seconds))
    client = _environment_client()
    client._web_data = MagicMock(return_value=_chan_page())

    with pytest.raises(ChannelError):
        client._confirm_channel("2_4ghz", 6)

    # one at once and one after each pause that ends before the 90 s are over
    assert client._web_data.call_count == 18
    assert now[0] == 85
