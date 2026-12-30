"""The description of the services of the box, kept on disk between two connects.

The real fritzconnection reads a made-up box here: only the requests are replaced.
"""

from __future__ import annotations

from dataclasses import replace
import json
import os
from pathlib import Path
import time
from unittest.mock import patch

import fritzconnection
from fritzconnection.core.exceptions import FritzConnectionException
import pytest
import requests

from custom_components.fritzbox_network.api import FritzNetworkClient

from .conftest import FakeClient

WEEK = 7 * 86400

TR64 = """<?xml version="1.0"?>
<root xmlns="urn:dslforum-org:device-1-0">
<specVersion><major>1</major><minor>0</minor></specVersion>
<systemVersion><HW>256</HW><Major>154</Major><Minor>{minor}</Minor><Patch>0</Patch>
<Buildnumber>1</Buildnumber><Display>154.{minor}</Display></systemVersion>
<device>
<deviceType>urn:dslforum-org:device:InternetGatewayDevice:1</deviceType>
<modelName>FRITZ!Box 7590</modelName>
<serviceList><service>
<serviceType>urn:dslforum-org:service:DeviceInfo:1</serviceType>
<serviceId>urn:DeviceInfo-com:serviceId:DeviceInfo1</serviceId>
<controlURL>/upnp/control/deviceinfo</controlURL>
<eventSubURL>/upnp/control/deviceinfo</eventSubURL>
<SCPDURL>/deviceinfoSCPD.xml</SCPDURL>
</service></serviceList>
</device></root>"""

SCPD = """<?xml version="1.0"?>
<scpd xmlns="urn:dslforum-org:service-1-0">
<specVersion><major>1</major><minor>0</minor></specVersion>
<actionList><action><name>GetInfo</name><argumentList><argument>
<name>NewModelName</name><direction>out</direction>
<relatedStateVariable>ModelName</relatedStateVariable>
</argument></argumentList></action></actionList>
<serviceStateTable><stateVariable sendEvents="no">
<name>ModelName</name><dataType>string</dataType>
</stateVariable></serviceStateTable>
</scpd>"""


class _Response:
    def __init__(self, text: str, kind: str = "text/xml") -> None:
        self.text = text
        self.headers = {"Content-type": kind}

    def __enter__(self):
        return self

    def __exit__(self, *exc) -> None:
        return None


class Box:
    """Answers the requests of a connect and notes them."""

    def __init__(self) -> None:
        self.minor = "08.00"
        self.asked: list[str] = []
        self.boxinfo_error: Exception | None = None

    def get(self, url) -> _Response:
        name = url.rsplit("/", 1)[1]
        self.asked.append(name)
        if name == "tr64desc.xml":
            return _Response(TR64.format(minor=self.minor))
        if name == "deviceinfoSCPD.xml":
            return _Response(SCPD)
        if name == "jason_boxinfo.xml":
            if self.boxinfo_error:
                raise self.boxinfo_error
            return _Response(
                '<?xml version="1.0"?><j:BoxInfo xmlns:j="http://jason.avm.de/updatecheck/">'
                f"<j:Name>FRITZ!Box 7590</j:Name><j:Version>154.{self.minor}</j:Version>"
                "</j:BoxInfo>"
            )
        return _Response("<html></html>", "text/html")  # no igddesc


@pytest.fixture
def box(monkeypatch):
    box = Box()
    monkeypatch.setattr(requests.Session, "get", lambda session, url, **kwargs: box.get(url))
    return box


def _connect(directory, host: str = "192.0.2.1") -> FritzNetworkClient:
    client = FritzNetworkClient(
        host=host,
        port=None,
        username="user",
        password="secret",
        use_tls=False,
        verify_tls=False,
        cache_dir=directory,
    )
    client.connect()
    return client


def _cache_file(directory):
    files = list(directory.rglob("*.json"))
    assert len(files) == 1, files
    return files[0]


def test_the_second_connect_asks_the_box_only_for_its_version(tmp_path, box):
    directory = tmp_path / "entry" / "1.0"
    _connect(directory)
    assert "deviceinfoSCPD.xml" in box.asked
    box.asked.clear()

    client = _connect(directory)

    assert box.asked == ["jason_boxinfo.xml"]
    assert client.service_names() == ["DeviceInfo1"]
    assert client.system_version == "08.00.0"
    assert client._connection.services["DeviceInfo1"].actions["GetInfo"]
    assert "secret" not in _cache_file(directory).read_text()


def test_a_new_firmware_is_read_again(tmp_path, box):
    _connect(tmp_path / "e" / "1")
    box.minor = "08.20"
    box.asked.clear()

    client = _connect(tmp_path / "e" / "1")

    assert "tr64desc.xml" in box.asked
    assert client.system_version == "08.20.0"


@pytest.mark.parametrize("broken", ['[{"cut', "[]", '[{"attributes": 1}]', ""])
def test_a_broken_file_does_not_stop_the_connect(tmp_path, box, broken):
    directory = tmp_path / "e" / "1"
    _connect(directory)
    _cache_file(directory).write_text(broken)

    client = _connect(directory)

    assert client.service_names() == ["DeviceInfo1"]
    assert all(json.loads(file.read_text()) for file in directory.rglob("*.json"))


def test_a_file_older_than_a_week_is_read_again(tmp_path, box):
    directory = tmp_path / "e" / "1"
    _connect(directory)
    old = time.time() - WEEK - 60
    os.utime(_cache_file(directory), (old, old))
    box.asked.clear()

    _connect(directory)

    assert "deviceinfoSCPD.xml" in box.asked
    assert _cache_file(directory).stat().st_mtime > old


def test_what_an_earlier_version_kept_is_removed(tmp_path, box):
    _connect(tmp_path / "e" / "1")
    _connect(tmp_path / "e" / "2")

    assert not (tmp_path / "e" / "1").exists()
    assert _cache_file(tmp_path / "e" / "2")


def test_without_a_directory_nothing_is_kept(tmp_path, box):
    _connect(None)
    box.asked.clear()

    _connect(None)

    assert "deviceinfoSCPD.xml" in box.asked


def test_a_version_the_box_does_not_tell_over_the_web_means_reading_it_all(tmp_path, box):
    directory = tmp_path / "e" / "1"
    _connect(directory)
    box.boxinfo_error = requests.ConnectionError("port closed")
    box.asked.clear()

    client = _connect(directory)

    assert client.service_names() == ["DeviceInfo1"]
    assert "deviceinfoSCPD.xml" in box.asked
    assert _cache_file(directory)  # nothing is wrong with it


def test_a_box_that_is_not_there_leaves_the_file_alone(tmp_path, monkeypatch, box):
    directory = tmp_path / "e" / "1"
    _connect(directory)

    def gone(session, url, **kwargs):
        raise requests.ConnectTimeout("off")

    monkeypatch.setattr(requests.Session, "get", gone)

    with pytest.raises(FritzConnectionException):
        _connect(directory)

    assert _cache_file(directory)


def test_a_slow_version_check_does_not_stop_the_connect(tmp_path, box):
    directory = tmp_path / "e" / "1"
    _connect(directory)
    box.boxinfo_error = requests.ReadTimeout("the web interface hangs")

    client = _connect(directory)

    assert client.service_names() == ["DeviceInfo1"]
    assert _cache_file(directory)


def test_a_broken_answer_costs_only_the_file_of_that_box(tmp_path, monkeypatch, box):
    directory = tmp_path / "e" / "1"
    _connect(directory)
    _connect(directory, host="192.0.2.2")
    assert len(list(directory.rglob("*.json"))) == 2

    def garbled(session, url, **kwargs):
        if url.endswith("jason_boxinfo.xml"):
            return _Response("garbled <", "text/plain")
        return box.get(url)

    monkeypatch.setattr(requests.Session, "get", garbled)
    _connect(directory, host="192.0.2.2")

    assert [f.name for f in directory.rglob("*.json")] == ["192_0_2_1_cache.json"]


def test_a_new_connect_looks_for_the_services_again(tmp_path, box):
    client = _connect(tmp_path / "e" / "1")
    client._wifi_services = {"guest": "WLANConfiguration3"}
    client._port_service_name = "WANIPConn1"

    client.connect()

    assert client._wifi_services is None
    assert client._port_service_name is None


async def test_the_entry_keeps_the_description_in_its_own_folder(hass, entry):
    fake = FakeClient()
    with patch("custom_components.fritzbox_network.FritzNetworkClient", return_value=fake) as cls:
        await hass.config_entries.async_setup(entry.entry_id)
        await hass.async_block_till_done(wait_background_tasks=True)

        folder = Path(hass.config.path(".storage", f"fritzbox_network_api_{entry.entry_id}"))
        directory = cls.call_args.kwargs["cache_dir"]
        assert directory.parent == folder
        assert fritzconnection.__version__ in directory.name

        directory.mkdir(parents=True)
        await hass.config_entries.async_remove(entry.entry_id)
        await hass.async_block_till_done()
        assert not folder.exists()


async def test_a_new_firmware_while_running_connects_again(hass, fake_client, entry):
    await hass.config_entries.async_setup(entry.entry_id)
    await hass.async_block_till_done(wait_background_tasks=True)
    coordinator = entry.runtime_data
    connects: list[bool] = []
    fake_client.connect = lambda: connects.append(True)

    await coordinator.async_refresh()
    assert not connects

    fake_client.mesh = replace(fake_client.mesh, nodes=_updated(fake_client.mesh.nodes))
    await coordinator.async_refresh()
    await coordinator.async_refresh()

    assert connects == [True]


async def test_a_failed_connect_after_an_update_is_tried_again(hass, fake_client, entry):
    await hass.config_entries.async_setup(entry.entry_id)
    await hass.async_block_till_done(wait_background_tasks=True)
    coordinator = entry.runtime_data
    connects: list[bool] = []

    def connect() -> None:
        connects.append(True)
        if len(connects) == 1:
            raise requests.ConnectionError("still starting")

    fake_client.connect = connect
    fake_client.mesh = replace(fake_client.mesh, nodes=_updated(fake_client.mesh.nodes))
    for _ in range(3):
        await coordinator.async_refresh()

    assert connects == [True, True]


def _updated(nodes):
    return {
        uid: replace(node, firmware="999.01.02") if node.role == "master" else node
        for uid, node in nodes.items()
    }
