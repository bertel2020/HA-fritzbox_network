"""Synchronous TR-064 client for the FRITZ!Box host list and mesh topology.

All methods on FritzNetworkClient perform blocking network I/O and must only
be called from an executor thread (see coordinator.py). A lock serializes the
calls, the box never sees two requests at once.

Per poll the client reads two documents, never one request per host:
- Hosts1 / X_AVM-DE_GetHostListPath: XML with all known hosts
- Hosts1 / X_AVM-DE_GetMeshListPath: JSON with the mesh topology
"""

from __future__ import annotations

from collections.abc import Callable, Iterator
import contextlib
from functools import partial
import hashlib
import http.client
import ipaddress
import json
import logging
from pathlib import Path
import re
import secrets
import socket
import ssl
import string
import threading
import time
from typing import Any
from urllib.parse import quote, urlencode
import xml.etree.ElementTree as ET

from fritzconnection import FritzConnection
from fritzconnection.core.exceptions import (
    FritzActionError,
    FritzActionFailedError,
    FritzArgumentError,
    FritzArrayIndexError,
    FritzAuthorizationError,
    FritzConnectionException,
    FritzInternalError,
    FritzLookUpError,
    FritzSecurityError,
    FritzServiceError,
)
from homeassistant.helpers.device_registry import format_mac
import requests

from . import pcap
from .api_cache import open_connection
from .const import (
    HOST_FILTER_SERVICE_PREFIX,
    HOSTS_SERVICE,
    LOGIN_RETRY_MAX_SECONDS,
    LOGIN_RETRY_MIN_SECONDS,
    RESERVATION_BULK_RETRY_SECONDS,
)
from .models import (
    Host,
    MeshTopology,
    PortRule,
    WifiNetwork,
    parse_capture_interfaces,
    parse_device_log,
    parse_filter_profiles,
    parse_hosts,
    parse_ip_form,
    parse_landevice_nodes,
    parse_mesh,
    parse_network,
    parse_old_addresses,
    parse_port_rules,
    parse_reservation_list,
    parse_rights,
    port_rule_key,
)
from .wifi_channel import BOX_BANDS, FIELD, channel_form, with_channel
from .wifi_environment import FINISHED as SEARCH_FINISHED, parse_environment
from .wifi_qr import security_of, wifi_qr_png

_LOGGER = logging.getLogger(__name__)

_SECRET_TAG = re.compile(r"(<(New(?:WEPKey\d+|PreSharedKey|KeyPassphrase))>)[^<]*(</\2>)")


_SID = re.compile(r"sid=[0-9a-fA-F]+")


def _mask_sid(text: str) -> str:
    return _SID.sub("sid=***", text)


def _login_xml(text: str) -> ET.Element:
    """Parse an answer of the login page; a box that is starting sends something else."""
    try:
        return ET.fromstring(text)
    except ET.ParseError as err:
        raise ValueError(f"the login page did not answer with XML: {err}") from None


class _PageRefusedError(requests.HTTPError):
    """The web interface refuses a page to a session it has just opened: the user lacks a right."""


class ChannelError(Exception):
    """A radio channel was not set or a search not started.

    ``code`` is "not_changeable" (then ``reason`` says why, as ``channel_form`` does),
    "confirmation" (the box asks for a second factor), "not_confirmed" or "busy".
    """

    def __init__(self, code: str, reason: str | None = None) -> None:
        super().__init__(f"{code}: {reason}" if reason else code)
        self.code = code
        self.reason = reason


class _RedactSecrets(logging.Filter):
    """Keep the Wi-Fi passwords and session IDs out of the debug log of fritzconnection.

    The library redacts what the box answers when asked to (``redact_debug_log``), but not the
    request it sends: ``SetSecurityKeys`` carries the new password in it. The paths the box
    answers with carry a session ID, and so do the request lines urllib3 logs.
    """

    def filter(self, record: logging.LogRecord) -> bool:
        message = record.getMessage()
        if "<New" in message or "sid=" in message:
            record.msg = _mask_sid(_SECRET_TAG.sub(r"\1******\3", message))
            record.args = None
        return True


# the filter sits on the loggers of the libraries, and only once however often the module is loaded
for _name in ("fritzconnection", "urllib3.connectionpool"):
    _library_logger = logging.getLogger(_name)
    if not any(isinstance(f, _RedactSecrets) for f in _library_logger.filters):
        _library_logger.addFilter(_RedactSecrets())

DEVICEINFO_SERVICE = "DeviceInfo1"
# the frequency band the box names for a WLANConfiguration service, as the key of its network
WIFI_BANDS = {"2400": "2_4ghz", "5000": "5ghz", "6000": "6ghz"}
# how the library words a SOAP error with the UPnP code 504, for which it has no class of its own
_UPNP_504 = re.compile(r"errorCode:\s*504\b")
# the actions that read the internet connection: (service, action), at every poll or now and then
INTERNET_FAST = (
    ("WANIPConn1", "GetStatusInfo"),
    # the byte counters, 64 bit on most boxes; where this action is missing the two below do
    ("WANCommonIFC1", "GetAddonInfos"),
)
INTERNET_COUNTERS = (
    ("WANCommonIFC1", "GetTotalBytesSent"),
    ("WANCommonIFC1", "GetTotalBytesReceived"),
)
INTERNET_SLOW = (
    ("WANCommonIFC1", "GetCommonLinkProperties"),
    ("WANIPConn1", "GetExternalIPAddress"),
    ("WANIPConn1", "X_AVM_DE_GetExternalIPv6Address"),
    ("WANIPConn1", "X_AVM_DE_GetIPv6Prefix"),
    ("WANIPConn1", "X_AVM_DE_GetDNSServer"),
    ("WANIPConn1", "X_AVM_DE_GetIPv6DNSServer"),
    ("WANDSLInterfaceConfig1", "X_AVM-DE_GetDSLInfo"),
    # the dynamic DNS entry of the box (without its password) and the MyFRITZ name; the results
    # are by action name, so "GetInfo" here is only the one of MyFRITZ
    ("X_AVM-DE_RemoteAccess1", "GetDDNSInfo"),
    ("X_AVM-DE_MyFritz1", "GetInfo"),
)
SECURITY_SERVICE = "LANConfigSecurity1"
RIGHT_ADMIN = "BoxAdmin"

# the most port forwardings read: the box lists a few dozen at the most
MAX_PORT_MAPPINGS = 128

# the most static routes read: the table of the box is a short list entered by hand
MAX_ROUTES = 128
ROUTES_SERVICE = "Layer3Forwarding1"
# what the box itself writes into the entries it makes for the routes entered in its web interface
# (read on FRITZ!OS 8.25, also for routes to a whole network); a new route gets the same
ROUTE_TYPE = "Host"
ROUTE_INTERFACE = "LanHostConfigManagement1"

# seconds for connecting and for each read
REQUEST_TIMEOUT = 10
# seconds to wait for the answer of a list the box builds on request (mesh, hosts, event log):
# a FRITZ!Box 7590 with a second box in the mesh took more than 10 s for the mesh list (issue #10)
LIST_READ_TIMEOUT = 60
# the Wi-Fi environment: 6 s were measured on a FRITZ!Box 7590 AX, a slower box takes longer
ENVIRONMENT_READ_TIMEOUT = 25
# seconds the box may take to answer the settings of the radio channels: 13 to 18 were measured
CHANNEL_WRITE_TIMEOUT = 40
# seconds within which a new channel has to show up, and the pause between two looks
CHANNEL_CONFIRM_SECONDS = 90
CHANNEL_CONFIRM_PAUSE = 5
# seconds without a byte from a capture before it counts as ended: a quiet line sends nothing
CAPTURE_READ_TIMEOUT = 20
# with a packet filter silence is normal: the box sends nothing until a packet matches. A capture
# waits until its end; one without an end (the ring buffer) connects anew after this time
FILTER_READ_TIMEOUT = 300
# a box that does not take a filter answers with nothing and closes at once
FILTER_REFUSAL_SECONDS = 5


# the answers of the box to a capture asked with a session it has dropped
SESSION_REFUSED = (301, 302, 303, 307, 401, 403)


class _SessionRefused(ValueError):
    """The box refused the capture before it began; a new session may help."""


class FilterRejected(ValueError):
    """The box did not take the packet filter."""


class NoMatch(ValueError):
    """No packet matched the packet filter, so nothing was recorded."""


VPN_UID_RE = re.compile(r"[A-Za-z0-9_]{1,64}")
LANDEVICE_PATH = "/api/v0/generic/landevice"
LANDEVICE_UID_RE = re.compile(r"landevice[0-9]{1,12}")
# how many devices one request to query.lua asks the address list of
OLD_ADDRESSES_PER_REQUEST = 20
# what the "home network" tab of a device writes in one request
RESERVATION_FIELDS = ("static_dhcp", "ipv6_ifid", "allow_pcp_and_upnp", "ip")


def _keep_headers(request: requests.PreparedRequest) -> requests.PreparedRequest:
    """Per-request auth that adds nothing.

    The session is the one of fritzconnection, whose digest auth would otherwise replace the
    ``Authorization`` header of a call to the REST interface once TR-064 has logged in with it.
    """
    return request


WEB_LOGIN_MIN_ROUNDS = 10000
WEB_LOGIN_MIN_ROUNDS_2 = 2000
WEB_LOGIN_MAX_ROUNDS = 1_000_000


def web_login_response(challenge: str, password: str, *, allow_md5: bool = True) -> str:
    """The answer to the challenge of the login of the web interface (PBKDF2 or the old MD5).

    ``allow_md5`` is False for a box that is known to do PBKDF2: a challenge without the ``2$``
    would then come from somebody else, who asks for the cheap answer.
    """
    if challenge.startswith("2$"):
        _, iterations_1, salt_1, iterations_2, salt_2 = challenge.split("$")
        # a box asks for 10000 and 2000 rounds; a host that asks for far fewer would get an answer
        # that is cheap to crack, one that asks for far more would hold the executor
        if not (
            WEB_LOGIN_MIN_ROUNDS <= int(iterations_1) <= WEB_LOGIN_MAX_ROUNDS
            and WEB_LOGIN_MIN_ROUNDS_2 <= int(iterations_2) <= WEB_LOGIN_MAX_ROUNDS
        ):
            raise PermissionError("the box asks for an unusual number of rounds at the login")
        hash_1 = hashlib.pbkdf2_hmac(
            "sha256", password.encode(), bytes.fromhex(salt_1), int(iterations_1)
        )
        hash_2 = hashlib.pbkdf2_hmac("sha256", hash_1, bytes.fromhex(salt_2), int(iterations_2))
        return f"{salt_2}${hash_2.hex()}"
    if not allow_md5:
        raise PermissionError("the box asks for the old login although its firmware knows the new")
    digest = hashlib.md5(f"{challenge}-{password}".encode("utf-16-le")).hexdigest()  # noqa: S324
    return f"{challenge}-{digest}"


def _refuse_while_searching(answer: Any) -> None:
    """Raise ChannelError("busy") while the box still searches; no "scanstate" means it does not.

    The search runs on in the box long after start_wifi_scan has returned.
    """
    data = answer["data"]
    if "scanstate" in data and data["scanstate"] not in SEARCH_FINISHED:
        raise ChannelError("busy")


# what the page "led" calls the LEDs lit and dark; its brightness steps are 20, 50 and 100 %
LED_ON, LED_OFF = "0", "2"
LED_STEPS = ("1", "2", "3")
# seconds before each read-back of a write
LED_VERIFY_WAITS = (0, 1, 2)


BOX_PATH = "/api/v0/generic/box"
BUTTON_LOCK_FIELD = "button_events_disable"

# WPS is a matter of the whole box; the first Wi-Fi service speaks for it
WPS_SERVICE = "WLANConfiguration1"
WPS_MODE = "NewX_AVM-DE_WPSMode"
WPS_STATUS = "NewX_AVM-DE_WPSStatus"


def parse_wps(answer: Any) -> dict[str, str] | None:
    """Whether WPS runs; every status but "active" means it does not."""
    status = answer.get(WPS_STATUS) if isinstance(answer, dict) else None
    if status is None:
        return None
    return {"state": "active" if status == "active" else "off"}


def parse_led(page: Any) -> dict[str, Any] | None:
    """The LED display from the page ``led``; None where the box has none or says it otherwise.

    A box that cannot dim may send no brightness step; it is None then.
    """
    data = page.get("data") if isinstance(page, dict) else None
    settings = data.get("ledSettings") if isinstance(data, dict) else None
    if not isinstance(settings, dict):
        return None
    display, step = str(settings.get("ledDisplay")), str(settings.get("dimValue"))
    can_dim = str(settings.get("canDim")) == "1"
    if display not in (LED_ON, LED_OFF) or (can_dim and step not in LED_STEPS):
        return None
    return {
        "on": display == LED_ON,
        "step": int(step) if step in LED_STEPS else None,
        "can_dim": can_dim,
    }


# the settings whose value tells a model apart; everything else is described by its names only
_REPORTED_VALUES = ("ledDisplay", "dimValue", "canDim", BUTTON_LOCK_FIELD)


def answer_shape(answer: Any, understood: bool) -> dict[str, Any]:
    """An answer of the web interface for the diagnostics: the page, the names of its fields and
    the few values above. The answers hold names, addresses and passwords, which stay out."""
    page = answer.get("pid") if isinstance(answer, dict) else None
    data = answer.get("data", answer) if isinstance(answer, dict) else None
    fields: list[str] = []
    values: dict[str, str] = {}

    def _walk(item: Any, path: str, depth: int) -> None:
        if not isinstance(item, dict):
            return
        for key, value in item.items():
            name = f"{path}{key}"
            # a key with a digit run or an @ may stand for a device, not for a field
            if re.search(r"\d{3}|[@:]|\d+\.\d+", str(key)):
                continue
            fields.append(name)
            if key in _REPORTED_VALUES:
                values[key] = str(value)[:20]
            if depth < 2:
                _walk(value, f"{name}.", depth + 1)

    _walk(data, "", 0)
    return {
        "page": str(page)[:40] if page else None,
        "fields": sorted(fields)[:60],
        "values": values,
        "understood": understood,
    }


# the fields of an error answer that say what the box did not like
_ERROR_FIELDS = ("code", "errorCode", "message", "errorMessage", "msg", "error", "reason", "detail")
# what such a text may name and a shared diagnostics file should not
_PRIVATE = re.compile(
    r"https?://\S+|\S+@\S+|(?:[0-9A-Fa-f]{2}[:-]){5}[0-9A-Fa-f]{2}|(?:\d{1,3}\.){3}\d{1,3}"
    r"|(?:[0-9A-Fa-f]{0,4}:){2,}[0-9A-Fa-f]{0,4}|\b[0-9A-Fa-f]{16,}\b|'[^']*'|\"[^\"]*\""
)


def error_detail(response: Any) -> dict[str, Any]:
    """What a refused call answered: the error fields of its JSON, else only kind and size."""
    try:
        body = response.json()
    except ValueError:
        return {
            "content_type": response.headers.get("Content-Type", "").split(";")[0],
            "length": len(response.content),
        }
    found: dict[str, str] = {}

    def _walk(item: Any, depth: int) -> None:
        if depth > 3:
            return
        if isinstance(item, list):
            for entry in item[:3]:
                _walk(entry, depth + 1)
        elif isinstance(item, dict):
            for key, value in item.items():
                if key in _ERROR_FIELDS and isinstance(value, str | int):
                    found.setdefault(key, _PRIVATE.sub("…", str(value))[:120])
                else:
                    _walk(value, depth + 1)

    _walk(body, 0)
    return found


def parse_button_lock(answer: Any) -> bool | None:
    """Whether the buttons are locked; None where the answer does not say."""
    value = answer.get(BUTTON_LOCK_FIELD) if isinstance(answer, dict) else None
    return value == "1" if value in ("0", "1") else None


def parse_utilization(page: Any) -> dict[str, int] | None:
    """CPU load and RAM use in percent from the page ``ecoStat``; None where it has neither.

    The page holds a series for each, the newest value last: the load in the first series of
    ``cpuutil``, the RAM in the last of the three of ``ramusage`` (they are stacked, so the last
    is what is used altogether).
    """
    data = page.get("data") if isinstance(page, dict) else None
    if not isinstance(data, dict):
        return None
    found: dict[str, int] = {}
    for key, section, index in (("cpu", "cpuutil", 0), ("ram", "ramusage", -1)):
        try:
            value = int(float(data[section]["series"][index][-1]))
        except (KeyError, IndexError, TypeError, ValueError):
            continue
        if 0 <= value <= 100:
            found[key] = value
    return found or None


def parse_utilization_series(page: Any) -> dict[str, list[int | None]] | None:
    """The whole course of the CPU load, the temperature and the RAM use from ``ecoStat``.

    {"cpu": [...], "temp": [...], "ram": [...]}, each oldest first, a value that is not a number
    in its range is None; a part the page does not have is left out, None where it has none.
    The RAM has fewer values than the others (24 against 240 on a 7590 AX).
    """
    data = page.get("data") if isinstance(page, dict) else None
    if not isinstance(data, dict):
        return None
    found: dict[str, list[int | None]] = {}
    for key, section, index, low, high in (
        ("cpu", "cpuutil", 0, 0, 100),
        ("temp", "cputemp", 0, 1, 130),
        ("ram", "ramusage", -1, 0, 100),
    ):
        try:
            raw = list(data[section]["series"][index])
        except (KeyError, IndexError, TypeError):
            continue
        values: list[int | None] = []
        for item in raw:
            try:
                number = int(float(item))
            except (TypeError, ValueError):
                number = None
            values.append(number if number is not None and low <= number <= high else None)
        if values:
            found[key] = values
    return found or None


def _port_rule(row: dict[str, Any]) -> PortRule | None:
    """A forwarding from the answer of the box; None if it is not one that can be entered again."""
    try:
        protocol = str(row["NewProtocol"])
        external = int(row["NewExternalPort"])
        internal = int(row["NewInternalPort"])
        client = str(row["NewInternalClient"])
    except (KeyError, TypeError, ValueError):
        return None
    remote = str(row.get("NewRemoteHost") or "")
    return PortRule(
        key=port_rule_key(protocol, external, remote),
        description=row.get("NewPortMappingDescription") or None,
        protocol=protocol,
        external_port=external,
        internal_port=internal,
        internal_client=client,
        remote_host=remote,
        lease=int(row.get("NewLeaseDuration") or 0),
        enabled=bool(row.get("NewEnabled")),
    )


def _uptime_of(info: dict[str, Any]) -> int | None:
    value = info.get("NewUpTime")
    return int(value) if isinstance(value, (int, str)) and str(value).isdigit() else None


class FritzNetworkClient:
    """Thin wrapper around fritzconnection."""

    def __init__(
        self,
        host: str,
        port: int | None,
        username: str,
        password: str,
        use_tls: bool = False,
        verify_tls: bool = False,
        optional_wifi: bool = False,
        cache_dir: Path | None = None,
    ) -> None:
        # a repeater may refuse its WLAN reads while all else answers: then they are left out
        self._optional_wifi = optional_wifi
        # where the description of the services is kept; None: read at every connect
        self._cache_dir = cache_dir
        self._host = host
        self._port = port
        self._username = username
        self._password = password
        self._use_tls = use_tls
        # the certificate of a box is self-signed unless the user gave it a trusted one: checking it
        # is the user's choice, off by default
        self._verify_tls = use_tls and verify_tls
        self._lock = threading.Lock()
        self._fc: FritzConnection | None = None
        # how long the box has run, as the last read of DeviceInfo1 said (the setup reads it)
        self.uptime: int | None = None
        # the WLANConfiguration services by network ("guest", "2_4ghz", "5ghz", "6ghz"): looked
        # for once, then known
        self._wifi_services: dict[str, str] | None = None
        # the connection service that lists the port forwardings, found once
        self._port_service_name: str | None = None
        # the session of the web interface, which the fixed addresses are read from
        self._web_sid: str | None = None
        # how the web interface answered, by feature, for the diagnostics
        # what the login may do, as the box lists it
        self.rights: dict[str, str] = {}
        self.web_report: dict[str, dict[str, Any]] = {}
        # the calls of the web interface that failed the last time they were made
        self.web_problems: dict[str, dict[str, Any]] = {}
        # held while the radio channels are written and read back: a second write is refused
        self._channel_lock = threading.Lock()
        # a refused login of the web interface: no new one is tried before this time (monotonic),
        # and how many were refused in a row; the box blocks logins the longer, the more fail
        self._login_blocked_until = 0.0
        self._login_refusals = 0
        self._web_uids: dict[str, str] = {}
        # what the edit forms said, per MAC: (when, answer); the address page reads many
        self._reservations: dict[str, tuple[float, dict[str, Any] | None]] = {}
        # what the one request for all devices said last: (when, {MAC: fixed}), empty if it failed
        self._reservation_list: tuple[float, dict[str, bool]] | None = None
        # the older addresses of all devices: (when, rows), None as rows if the box did not tell.
        # Its own lock: reading them takes several requests, and the poll may go in between.
        self._old_addresses: tuple[float, list[dict[str, Any]] | None] | None = None
        self._old_addresses_broke = False
        self._old_addresses_lock = threading.Lock()

    def connect(self) -> None:
        """Open the connection; raises fritzconnection exceptions on failure."""
        with self._lock:
            # they are looked for anew: a new FRITZ!OS may offer them elsewhere
            self._wifi_services = self._port_service_name = None
            self._fc = open_connection(
                partial(
                    FritzConnection,
                    address=self._host,
                    port=self._port,
                    user=self._username,
                    password=self._password,
                    use_tls=self._use_tls,
                    timeout=REQUEST_TIMEOUT,
                    redact_debug_log=True,
                ),
                self._cache_dir and self._cache_dir / re.sub(r"\W", "_", self._host),
            )
            # fritzconnection turns the check off for its session; every request follows this
            self._fc.session.verify = self._verify_tls

    @property
    def _connection(self) -> FritzConnection:
        if self._fc is None:
            raise RuntimeError("connect() has not been called")
        return self._fc

    @property
    def model_name(self) -> str:
        return self._connection.modelname

    @property
    def system_version(self) -> str | None:
        return self._connection.system_version

    @property
    def serial_number(self) -> str | None:
        with self._lock:
            info = self._connection.call_action(DEVICEINFO_SERVICE, "GetInfo")
        # the same answer tells how long the box runs: no second read at the setup
        self.uptime = _uptime_of(info)
        return info.get("NewSerialNumber") or None

    def read_uptime(self) -> int | None:
        """How long the box has run in seconds; the answer also holds its whole event log."""
        with self._lock:
            info = self._connection.call_action(DEVICEINFO_SERVICE, "GetInfo")
        self.uptime = _uptime_of(info)
        return self.uptime

    def can_write(self) -> bool:
        """Return True if the user may change settings (BoxAdmin: readwrite)."""
        with self._lock:
            try:
                result = self._connection.call_action(SECURITY_SERVICE, "X_AVM-DE_GetCurrentUser")
            except (FritzActionError, FritzServiceError):
                return False
        self.rights = parse_rights(result.get("NewX_AVM-DE_CurrentUserRights"))
        return self.rights.get(RIGHT_ADMIN) == "readwrite"

    def _download(self, path: str) -> str:
        fc = self._connection
        try:
            with fc.session.get(
                f"{fc.address}:{fc.port}{path}", timeout=(REQUEST_TIMEOUT, LIST_READ_TIMEOUT)
            ) as response:
                response.raise_for_status()
                return response.text
        except requests.RequestException as err:
            # the paths the box hands out carry a session ID, and the error text names the URL
            raise type(err)(_mask_sid(str(err))) from None

    def _web_base(self) -> str:
        return f"{'https' if self._use_tls else 'http'}://{self._host}"

    def _web_post(
        self,
        path: str,
        data: dict[str, str],
        read_timeout: int | None = None,
        once: bool = False,
    ) -> str:
        """POST to the web interface; with ``once`` requests may not send it a second time."""
        options: dict[str, Any] = {}
        if once:
            # the session signs a request anew after a digest challenge (fritzconnection sets
            # that up), and a redirect may repeat it: a no-op in place of the auth, as None would
            # fall back to the one of the session
            options = {"auth": lambda request: request, "allow_redirects": False}
        session = self._connection.session
        response = session.post(
            f"{self._web_base()}{path}",
            data=data,
            timeout=(REQUEST_TIMEOUT, read_timeout) if read_timeout else REQUEST_TIMEOUT,
            verify=self._verify_tls,
            **options,
        )
        response.raise_for_status()
        return response.text

    def _note_problem(self, call: str, err: Exception) -> None:
        """Keep a failed call for the diagnostics, without its message: that names the box."""
        response = getattr(err, "response", None)
        note: dict[str, Any] = {
            "error": type(err).__name__.lstrip("_"),
            "status": getattr(response, "status_code", None),
        }
        # only the settings of the box: an answer about a device may repeat its name
        if response is not None and "/api/v0/generic/" in call:
            note["detail"] = error_detail(response)
        self.web_problems[call] = note

    def _web_get(self, path: str) -> str:
        session = self._connection.session
        try:
            response = session.get(
                f"{self._web_base()}{path}",
                timeout=REQUEST_TIMEOUT,
                verify=self._verify_tls,
            )
            response.raise_for_status()
        except requests.RequestException as err:
            self._note_problem(f"GET {path.split('?')[0]}", err)
            # the session ID is part of the URL of a GET, and the error text names the URL
            raise type(err)(_mask_sid(str(err))) from None
        self.web_problems.pop(f"GET {path.split('?')[0]}", None)
        return response.text

    def login_page(self) -> tuple[str | None, int]:
        """The user the login page lists (the one logged in last) and the seconds it blocks.

        Asked without a login; None where users are not listed.
        """
        root = _login_xml(self._web_get("/login_sid.lua?version=2"))
        users = root.findall("Users/User")
        user = next((u for u in users if u.get("last") == "1"), users[0] if users else None)
        return (user.text if user is not None else None), int(root.findtext("BlockTime") or 0)

    @property
    def tr064_user(self) -> str:
        """The user TR-064 logs in with: where none was given, the one fritzconnection chose."""
        return getattr(self._connection.soaper, "user", None) or ""

    def _old_login_firmware(self) -> bool:
        """Whether the firmware is older than FRITZ!OS 7.24, the first with the PBKDF2 login.

        Only such a box may be answered with MD5; with an unknown version it is not.
        """
        try:
            major, minor = (int(part) for part in str(self.system_version).split(".")[:2])
        except (TypeError, ValueError):
            return False
        return (major, minor) < (7, 24)

    def _web_login(self) -> str:
        """Log in to the web interface with the account of the integration.

        After a refusal no new login is tried for the time the box names (``BlockTime``) or, at
        least, a pause that grows with each refusal: every poll asks for the web interface several
        times, and each failed login makes the box block logins for longer.
        """
        if (wait := self._login_blocked_until - time.monotonic()) > 0:
            raise PermissionError(f"no login to the web interface for another {wait:.0f} s")
        url = "/login_sid.lua?version=2"
        # the challenge is asked with a GET: a POST without a body is refused by the box
        # ("getcgivars(): Unsupported Content-Type") and its answer is no XML
        root = _login_xml(self._web_get(url))
        challenge = root.findtext("Challenge") or ""
        answer = _login_xml(
            self._web_post(
                url,
                {
                    "username": self._username,
                    "response": web_login_response(
                        challenge, self._password, allow_md5=self._old_login_firmware()
                    ),
                },
            )
        )
        sid = answer.findtext("SID") or ""
        if not sid or set(sid) == {"0"}:
            try:
                blocked = int(answer.findtext("BlockTime") or 0)
            except ValueError:
                blocked = 0
            pause = min(LOGIN_RETRY_MIN_SECONDS * 2**self._login_refusals, LOGIN_RETRY_MAX_SECONDS)
            self._login_refusals += 1
            self._login_blocked_until = time.monotonic() + max(blocked, pause)
            raise PermissionError("the box did not accept the login to the web interface")
        self._login_refusals = 0
        self._login_blocked_until = 0.0
        self._web_sid = sid
        return sid

    def _web_data(self, *, read_timeout: int | None = None, **fields: str) -> Any:
        """One answer of data.lua, see ``_web_data_read``; a failure is noted by its page."""
        call = f"page {fields.get('page')}"
        try:
            answer = self._web_data_read(read_timeout=read_timeout, **fields)
        except Exception as err:
            self._note_problem(call, err)
            raise
        self.web_problems.pop(call, None)
        return answer

    def _web_data_read(self, *, read_timeout: int | None = None, **fields: str) -> Any:
        """One answer of data.lua; the session is renewed once when the box has dropped it.

        A page the box takes long for gets its own ``read_timeout``. Such a read is not repeated
        after a timeout, and a page refused to a new session raises ``_PageRefusedError``; the
        session is good in both cases and is kept for the other requests.
        """
        for attempt in (0, 1):
            renewed = not self._web_sid
            sid = self._web_sid or self._web_login()
            try:
                return json.loads(
                    self._web_post(
                        "/data.lua",
                        {"sid": sid, "xhr": "1", "lang": "en", **fields},
                        read_timeout=read_timeout,
                    )
                )
            except (requests.RequestException, ValueError) as err:
                if read_timeout is not None:
                    if isinstance(err, requests.Timeout):
                        raise
                    status = getattr(getattr(err, "response", None), "status_code", None)
                    # an old session may just have ended, which the box answers the same way
                    if renewed and status in (401, 403):
                        raise _PageRefusedError(str(err), response=err.response) from None
                self._web_sid = None
                if attempt:
                    raise
        return None  # pragma: no cover

    def _new_connection(self) -> http.client.HTTPConnection:
        """A connection to the web interface for a stream: the box serves it over plain HTTP/1.0."""
        if self._use_tls:
            return http.client.HTTPSConnection(
                self._host,
                timeout=REQUEST_TIMEOUT,
                context=(
                    ssl.create_default_context()
                    if self._verify_tls
                    else ssl._create_unverified_context()  # noqa: S323, SLF001
                ),
            )
        return http.client.HTTPConnection(self._host, timeout=REQUEST_TIMEOUT)

    def get_capture_interfaces(self) -> list[dict[str, str]]:
        """The interfaces the capture page of the box lists for a packet capture.

        A session the box has dropped answers with a refusal or with the login page, which lists
        nothing: the login is renewed once before that is believed.
        """
        problem: ValueError | None = None
        for _attempt in range(2):
            with self._lock:
                sid = self._web_sid or self._web_login()
            connection = self._new_connection()
            try:
                connection.request("GET", f"/capture.lua?{urlencode({'sid': sid})}")
                response = connection.getresponse()
                if response.status == 200:
                    problem = None
                    if found := parse_capture_interfaces(
                        response.read().decode("utf-8", "replace")
                    ):
                        return found
                else:
                    problem = ValueError(f"the box answered {response.status} {response.reason}")
            finally:
                connection.close()
            with self._lock:
                if self._web_sid == sid:
                    self._web_sid = None
        if problem:
            raise problem
        return []

    def stop_captures(self, sid: str | None = None) -> None:
        """Ask the box to end every capture that still runs (the page of the box does the same).

        Best effort: a capture the connection of which was cut may run on in the box and load it.
        """
        try:
            if sid is None:
                with self._lock:
                    sid = self._web_sid or self._web_login()
            query = urlencode({"iface": "stopall", "capture": "Stop", "sid": sid})
            connection = self._new_connection()
            try:
                connection.request("GET", f"/cgi-bin/capture_notimeout?{query}")
                connection.getresponse().read()
            finally:
                connection.close()
        except (
            OSError,
            http.client.HTTPException,
            ValueError,
            PermissionError,
            ET.ParseError,
        ) as err:
            _LOGGER.debug("The captures could not be stopped: %s", err)

    def capture(
        self,
        interface: str,
        path: Any,
        seconds: int,
        max_bytes: int,
        stop: threading.Event,
        progress: Any,
        sink: Any = None,
        bpf: str = "",
    ) -> str:
        """Record the traffic on an interface of the box into a pcap file; returns why it ended.

        With ``sink`` the bytes go to that callable instead of the file (the ring buffer cuts
        them into segments itself); ``path`` is then not used.

        ``bpf`` is a packet filter in the syntax of tcpdump, which the box applies itself. Raises
        FilterRejected when the box does not take it, NoMatch when nothing matched it.

        The box streams the capture while the connection is open. Only the login holds the lock:
        a capture runs for minutes and must not keep the polling waiting. A session the box has
        dropped is renewed once: it answers with a refusal before the first byte of the capture.
        Why it ended: time, size, stopped, quiet (nothing came for a while), ended (the box
        closed the stream itself) or error (the connection broke; what came is kept).
        """
        deadline = time.monotonic() + seconds
        for attempt in (0, 1):
            with self._lock:
                sid = self._web_sid or self._web_login()
            try:
                return self._capture_once(
                    interface, path, deadline, max_bytes, stop, progress, sink, sid, bpf
                )
            except _SessionRefused:
                self._web_sid = None
                if attempt or stop.is_set() or time.monotonic() >= deadline:
                    raise
        raise AssertionError("unreachable")  # pragma: no cover

    def _capture_once(
        self,
        interface: str,
        path: Any,
        deadline: float,
        max_bytes: int,
        stop: threading.Event,
        progress: Any,
        sink: Any,
        sid: str,
        bpf: str,
    ) -> str:
        fields = {"ifaceorminor": interface, "snaplen": "1600"}
        if bpf:
            fields["filter"] = bpf
        # spaces as %20, as the page of the box sends them: a filter with "+" is refused
        query = urlencode({**fields, "capture": "Start", "sid": sid}, quote_via=quote)
        connection = self._new_connection()
        written = 0
        reason = "time"
        finished = threading.Event()
        cut: list[str] = []
        sock: socket.socket | None = None

        def watch() -> None:
            """End the stream at the time limit or on stop; a blocked read cannot be asked to."""
            while not finished.is_set():
                if stop.is_set() or time.monotonic() >= deadline:
                    cut.append("stopped" if stop.is_set() else "time")
                    with contextlib.suppress(OSError, AttributeError):
                        sock.shutdown(socket.SHUT_RDWR)
                    return
                finished.wait(0.2)

        try:
            connection.request("GET", f"/cgi-bin/capture_notimeout?{query}")
            # the connection forgets its socket for an answer that ends by closing; keep it
            sock = connection.sock
            response = connection.getresponse()
            if response.status in SESSION_REFUSED:
                raise _SessionRefused(f"the box answered {response.status} {response.reason}")
            if response.status != 200:
                raise ValueError(f"the box answered {response.status} {response.reason}")
            timeout: float = CAPTURE_READ_TIMEOUT
            if bpf:
                left = deadline - time.monotonic()
                timeout = left + 10 if left <= 3600 else FILTER_READ_TIMEOUT
            sock.settimeout(timeout)
            began = time.monotonic()
            threading.Thread(target=watch, daemon=True).start()
            with open(path, "wb") if sink is None else contextlib.nullcontext() as target:
                while True:
                    try:
                        # read1 returns as soon as something has arrived
                        chunk = response.read1(65536)
                    except (OSError, http.client.HTTPException) as err:
                        if cut:
                            break  # the watcher closed the connection
                        if isinstance(err, TimeoutError) and written:
                            reason = "quiet"
                            break
                        if isinstance(err, TimeoutError) and bpf:
                            reason = "quiet"
                            break
                        if isinstance(err, TimeoutError):
                            raise ValueError(
                                f"the box sent nothing for {CAPTURE_READ_TIMEOUT} s "
                                "(a quiet interface?)"
                            ) from None
                        if written:
                            # what came is a capture all the same: keep it and say why it ended
                            _LOGGER.warning(
                                "The capture on %s broke off after %s bytes: %s",
                                interface,
                                written,
                                err,
                            )
                            reason = "error"
                            break
                        raise
                    if not chunk:
                        if (
                            bpf
                            and not written
                            and not cut
                            and time.monotonic() - began < FILTER_REFUSAL_SECONDS
                        ):
                            raise FilterRejected("the box refused the packet filter")
                        if not cut and time.monotonic() < deadline - 1:
                            reason = "ended"  # the box closed the stream before the time was up
                        break
                    if written == 0 and chunk[:4] not in pcap.MAGICS:
                        # a refusal comes as text; anything else is shown as bytes
                        raise _SessionRefused(
                            f"the box did not send a capture: {chunk[:32].hex(' ')} "
                            f"({chunk[:60].decode('utf-8', 'replace').strip()})"
                        )
                    if sink is None:
                        target.write(chunk)
                    else:
                        sink(chunk)
                    written += len(chunk)
                    progress(written)
                    if written >= max_bytes:
                        reason = "size"
                        break
        finally:
            finished.set()
            connection.close()
            # the box ends a capture when the connection closes; make sure it did
            self.stop_captures(sid)
        if cut and reason == "time":
            reason = cut[0]
        if written == 0 and bpf:
            raise NoMatch("no packet matched the filter")
        if written == 0:
            raise ValueError("the box sent no data (an unused or quiet interface?)")
        return reason

    def get_device_log(self, group: str | None = None) -> list[dict[str, Any]]:
        """The event log of the box (DSL, network, Wi-Fi, phone, system), newest first.

        ``group`` is one of the groups the box knows: sys, net, fon, wlan, usb.
        """
        with self._lock:
            result = self._connection.call_action("DeviceInfo1", "X_AVM-DE_GetDeviceLogPath")
            path = result["NewDeviceLogPath"]
            if group:
                path = f"{path}&filter={group}"
            return parse_device_log(self._download(path))

    def get_network(self) -> dict[str, Any] | None:
        """Mask, gateway, DHCP range and reserved addresses of the home network, or None."""
        with self._lock:
            try:
                result = self._connection.call_action("LANHostConfigManagement1", "GetInfo")
            except (FritzActionError, FritzServiceError, FritzLookUpError):
                return None
        return parse_network(result)

    def set_address_range(self, first: str, last: str) -> None:
        """Set the range the DHCP server of the box hands out."""
        with self._lock:
            self._connection.call_action(
                "LANHostConfigManagement1",
                "SetAddressRange",
                NewMinAddress=first,
                NewMaxAddress=last,
            )

    def get_ip_reservations(
        self, macs: list[str], max_age: float = 600, limit: int | None = None
    ) -> dict[str, Any]:
        """The fixed-address state of several devices, {MAC: {"fixed", ...} or None}.

        One request tells all devices; a device it leaves open is read from its edit form, which
        takes a request each. Both are kept for ``max_age`` seconds. With ``limit`` no more edit
        forms than that are read, and the devices beyond it are missing in the answer.
        """
        listed = self._read_reservation_list(max_age)
        now = time.monotonic()
        result: dict[str, Any] = {}
        forms = 0
        for mac in macs:
            if mac in listed:
                result[mac] = {"fixed": listed[mac]}
                continue
            cached = self._reservations.get(mac)
            if cached and now - cached[0] < max_age:
                result[mac] = cached[1]
                continue
            if limit is not None and forms >= limit:
                continue
            forms += 1
            result[mac] = self._read_edit_form(mac)
            self._reservations[mac] = (now, result[mac])
        return result

    def get_ip_reservation(self, mac: str) -> dict[str, Any] | None:
        """Whether the box gives a device always the same IP address, read now: {"fixed", ...}.

        Read from the web interface, which has no counterpart in TR-064; None where the box does
        not tell (another firmware, no right for the interface).
        """
        return self.get_ip_reservations([mac], max_age=0)[mac]

    def _read_reservation_list(self, max_age: float) -> dict[str, bool]:
        """The reservations of all devices in one request to query.lua, as {MAC: fixed}.

        ``query.lua`` is not a public interface: where it does not answer, the result is empty and
        it is left alone for ``RESERVATION_BULK_RETRY_SECONDS``. A session the box dropped gets
        the login page instead of an answer, so it is renewed once before that is believed.
        """
        with self._lock:
            if self._reservation_list is not None:
                when, listed = self._reservation_list
                if time.monotonic() - when < (
                    max_age if listed else RESERVATION_BULK_RETRY_SECONDS
                ):
                    return listed
            listed = {}
            try:
                for _ in range(2):
                    sid = self._web_sid or self._web_login()
                    try:
                        listed = parse_reservation_list(
                            json.loads(
                                self._web_get(
                                    f"/query.lua?sid={sid}"
                                    "&network=landevice:settings/landevice/list(mac,static_dhcp)"
                                )
                            )
                        )
                    except (requests.RequestException, ValueError) as err:
                        _LOGGER.debug("The list of fixed IPs could not be read: %s", err)
                    if listed:
                        break
                    self._web_sid = None
            except (
                requests.RequestException,
                ValueError,
                PermissionError,
                TypeError,
                ET.ParseError,
            ) as err:
                _LOGGER.debug("No login for the list of fixed IPs: %s", err)
            self._reservation_list = (time.monotonic(), listed)
            return listed

    def _query(self, params: dict[str, str]) -> dict[str, Any]:
        """Ask query.lua; a dropped session gets the login page, so it is renewed once."""
        with self._lock:
            for attempt in range(2):
                sid = self._web_sid or self._web_login()
                query = "".join(f"&{key}={value}" for key, value in params.items())
                try:
                    answer = json.loads(self._web_get(f"/query.lua?sid={sid}{query}"))
                except (ValueError, requests.HTTPError):
                    answer = None
                if isinstance(answer, dict) and any(key in answer for key in params):
                    return answer
                if not attempt:
                    self._web_sid = None
        raise ValueError("query.lua did not answer")

    def _read_old_addresses(self) -> list[dict[str, Any]]:
        listing = {"hosts": "landevice:settings/landevice/list(UID,mac,ip)"}
        nodes = parse_landevice_nodes(self._query(listing))
        if not nodes:
            raise ValueError("query.lua lists no devices")
        answers: dict[str, Any] = {}
        names = list(nodes)
        size = OLD_ADDRESSES_PER_REQUEST
        while names:
            chunk, names = names[:size], names[size:]
            answer = self._query(
                {
                    node: f"landevice:settings/{node}/iplist/entry/list(ip,dhcp,lastused,addrtype)"
                    for node in chunk
                }
            )
            answers |= {node: answer[node] for node in chunk if node in answer}
            # a box that answers only one query of a request is asked one by one
            if size > 1 and any(node not in answer for node in chunk):
                size = 1
                names = [node for node in chunk if node not in answer] + names
        # a node is a place in the list: what moved while we asked is left out
        after = parse_landevice_nodes(self._query(listing))
        return [
            {"mac": mac, "ip": ip, "last_used": used, "current": present}
            for node, (uid, mac, present) in nodes.items()
            if after.get(node, ("", "", ""))[:2] == (uid, mac)
            for ip, used in parse_old_addresses(answers.get(node), present)
        ]

    def get_old_addresses(self, max_age: float = 600) -> list[dict[str, Any]] | None:
        """The addresses the box keeps for devices beside their present one.

        One entry per device and address: {"mac", "ip", "last_used", "current"}. The box does not
        give such an address to another device. None where it does not tell (query.lua is not a
        public interface); it is then left alone for ``RESERVATION_BULK_RETRY_SECONDS``.
        """
        with self._old_addresses_lock:
            if self._old_addresses is not None:
                when, rows = self._old_addresses
                wait = RESERVATION_BULK_RETRY_SECONDS if rows is None else max_age
                # a line that broke once says nothing about the box: ask again when a fresh
                # list is wanted
                if rows is None and not max_age and self._old_addresses_broke:
                    wait = 0
                if time.monotonic() - when < wait:
                    return rows
            rows = None
            self._old_addresses_broke = False
            try:
                rows = self._read_old_addresses()
            except (
                requests.RequestException,
                ValueError,
                PermissionError,
                TypeError,
                ET.ParseError,
            ) as err:
                _LOGGER.debug("The older addresses could not be read: %s", err)
                self._old_addresses_broke = isinstance(
                    err, (requests.ConnectionError, requests.Timeout)
                )
            self._old_addresses = (time.monotonic(), rows)
            return rows

    def _read_edit_form(self, mac: str) -> dict[str, Any] | None:
        """What the edit form of one device says: {"fixed", "editable"}, or None."""
        with self._lock:
            try:
                uid = self._web_uids.get(mac)
                if uid is None:
                    listed = self._web_data(page="netDev", xhrId="all")["data"]
                    self._web_uids = {
                        format_mac(str(d["mac"])): str(d["UID"])
                        for group in ("active", "passive")
                        for d in listed.get(group, [])
                        if d.get("mac") and d.get("UID")
                    }
                    uid = self._web_uids.get(mac)
                if uid is None:
                    return None
                return parse_ip_form(self._web_data(page="edit_device", dev=uid))
            except (
                requests.RequestException,
                ValueError,
                KeyError,
                TypeError,
                PermissionError,
                ET.ParseError,
            ) as err:
                _LOGGER.debug("The fixed IP of %s could not be read: %s", mac, err)
                return None

    def get_hosts(self) -> list[Host]:
        with self._lock:
            result = self._connection.call_action(HOSTS_SERVICE, "X_AVM-DE_GetHostListPath")
            return parse_hosts(self._download(result["NewX_AVM-DE_HostListPath"]))

    def get_internet(self, details: bool) -> tuple[dict[str, Any], dict[str, Any]]:
        """The results of the actions that read the internet connection, by action name.

        The status and the byte counters are read every time, the addresses, link rates and DSL
        line only with ``details``. An action the box or the user's rights refuse is left out:
        which ones work differs by model and by provider (DSL, cable, fibre).
        """

        def read(actions: tuple[tuple[str, str], ...]) -> dict[str, Any]:
            results: dict[str, Any] = {}
            for service, action in actions:
                try:
                    results[action] = self._connection.call_action(service, action)
                except (
                    FritzActionError,
                    FritzActionFailedError,
                    FritzArgumentError,
                    FritzAuthorizationError,
                    FritzInternalError,
                    FritzSecurityError,
                    FritzServiceError,
                    KeyError,
                ) as err:
                    _LOGGER.debug("The box does not answer %s/%s: %s", service, action, err)
            return results

        with self._lock:
            fast = read(INTERNET_FAST)
            if "GetAddonInfos" not in fast:
                fast.update(read(INTERNET_COUNTERS))
            slow = read(INTERNET_SLOW) if details else {}
        return fast, slow

    def get_firmware(self) -> dict[str, Any]:
        """What the box says about a newer firmware, as the action answers; empty if nothing."""
        with self._lock:
            try:
                return self._connection.call_action("UserInterface1", "GetInfo")
            except (FritzActionError, FritzServiceError, FritzAuthorizationError, KeyError):
                return {}

    def service_names(self) -> list[str]:
        """The TR-064 services the box offers; from the description read at the connection."""
        return sorted(self._connection.services)

    def get_upnp_enabled(self) -> bool | None:
        """Whether the box passes status information over UPnP; None where it does not say."""
        with self._lock:
            try:
                info = self._connection.call_action("X_AVM-DE_UPnP1", "GetInfo")
            except (FritzActionError, FritzServiceError, KeyError):
                return None
        enabled = info.get("NewEnable")
        return None if enabled is None else bool(enabled)

    def get_cpu_temperature(self) -> int | None:
        """The CPU temperature in degrees Celsius from the web interface; None where it has none.

        ``query.lua`` is not a public interface. It answers with the last values, the newest
        first. A box without the sensor answers without the value, with an empty list or 0; a
        session the box dropped looks the same, so it is renewed once before that is believed.
        """
        with self._lock:
            for attempt in (0, 1):
                sid = self._web_sid or self._web_login()
                try:
                    data = json.loads(
                        # a GET: the box answers a POST with an empty list (checked on a 7590 AX)
                        self._web_get(f"/query.lua?sid={sid}&CPUTEMP=cpu:status/StatTemperature")
                    )
                except (requests.RequestException, ValueError):
                    self._web_sid = None
                    if attempt:
                        raise
                    continue
                values = data.get("CPUTEMP") if isinstance(data, dict) else None
                if values is not None:
                    first = str(values).split(",")[0].strip()
                    return int(first) if first.isdigit() and int(first) > 0 else None
                self._web_sid = None
        return None

    def get_utilization(self) -> dict[str, int] | None:
        """CPU load and RAM use in percent from the web interface; None where it has none."""
        return self._reported(
            "utilization", lambda: self._web_data(page="ecoStat"), parse_utilization
        )

    def get_utilization_history(self) -> dict[str, list[int | None]] | None:
        """The course of CPU load, temperature and RAM the box keeps; None where it has none."""
        with self._lock:
            return parse_utilization_series(self._web_data(page="ecoStat"))

    def install_firmware(self) -> None:
        """Start the installation of the firmware the box offers; the box restarts by itself."""
        with self._lock:
            self._connection.call_action("UserInterface1", "X_AVM-DE_DoUpdate")

    def get_vpn(self) -> dict[str, Any] | None:
        """The WireGuard connections as the VPN page of the web interface lists them.

        The page also carries the private key and the pre-shared keys of the box; only the list of
        connections leaves this method. None where the box has no such page.
        """
        with self._lock:
            page = self._web_data(page="shareWireguard")
        if not isinstance(page, dict) or page.get("pid") != "shareWireguard":
            return None
        try:
            connections = page["data"]["init"]["boxConnections"]
        except (KeyError, TypeError):
            return None
        return {"data": {"init": {"boxConnections": connections}}}

    def get_led(self) -> dict[str, Any] | None:
        """The LED display of the box; None where it has no such setting."""
        return self._reported("led", lambda: self._web_data(page="led"), parse_led)

    def _reported[T](
        self, feature: str, read: Callable[[], Any], parse: Callable[[Any], T | None]
    ) -> T | None:
        """Read and parse one setting of the web interface and note how the box answered."""
        try:
            with self._lock:
                answer = read()
        except Exception as err:
            status = getattr(getattr(err, "response", None), "status_code", None)
            # without the message: it names the address of the box
            self.web_report[feature] = {"error": type(err).__name__.lstrip("_"), "status": status}
            raise
        found = parse(answer)
        self.web_report[feature] = answer_shape(answer, found is not None)
        if found is None:
            _LOGGER.debug("Answer for %s not understood: %s", feature, self.web_report[feature])
        return found

    def set_led(self, on: bool | None = None, step: int | None = None) -> dict[str, Any]:
        """Set the LED display, the brightness or both, and return what the box then says.

        The page takes both values together, so what is not given is sent as it is. A box that
        sends no step takes the display alone.
        """
        with self._lock:
            now = parse_led(self._web_data(page="led"))
            if now is None:
                raise ValueError("this box offers no setting of its LED display")
            if step is not None and not now["can_dim"]:
                raise ValueError("this box cannot dim its LEDs")
            lit = now["on"] if on is None else on
            wanted = now["step"] if step is None else step
            answer = self._web_data(
                page="led",
                ledDisplay=LED_ON if lit else LED_OFF,
                **({} if wanted is None else {"dimValue": str(wanted)}),
                apply="",
            )
            # the answer of a write may carry a new session
            self._web_sid = answer.get("sid") or self._web_sid
            data = answer.get("data") or {}
            if "twofactor" in data or data.get("apply") == "twofactor":
                raise PermissionError("the box asks for a second confirmation")
        # the box may take a moment; other requests can go in between
        for wait in LED_VERIFY_WAITS:
            if wait:
                time.sleep(wait)
            found = self.get_led()
            if found and (found["on"], found["step"]) == (lit, wanted):
                return found
        raise ValueError("the box did not take the setting of the LED display")

    def get_wps(self) -> dict[str, str] | None:
        """Whether WPS runs; None where the box has no WPS over TR-064."""
        with self._lock:
            try:
                answer = self._wps_call("X_AVM-DE_GetWPSInfo")
            except (FritzActionError, FritzServiceError, KeyError):
                return None
        return parse_wps(answer)

    def _wps_call(self, action: str, **arguments: Any) -> Any:
        """One WPS action over TR-064, noted for the diagnostics without the PIN of a client."""
        try:
            answer = self._connection.call_action(WPS_SERVICE, action, **arguments)
        except Exception as err:
            code = re.search(r"errorCode: (\d+)", str(err))
            self.web_report["wps"] = {
                "error": type(err).__name__,
                "code": code.group(1) if code else None,
            }
            raise
        if isinstance(answer, dict):
            self.web_report["wps"] = {
                "fields": sorted(answer),
                "values": {k: str(answer[k]) for k in (WPS_STATUS, WPS_MODE) if k in answer},
            }
        return answer

    def _set_wps(self, mode: str) -> dict[str, str] | None:
        with self._lock:
            return parse_wps(self._wps_call("X_AVM-DE_SetWPSConfig", arguments={WPS_MODE: mode}))

    def start_wps(self) -> dict[str, str]:
        """Let a device join by the push of its WPS button, for the two minutes of the box."""
        found = self._set_wps("pbc")
        if not found or found["state"] != "active":
            raise ValueError("the box did not start WPS")
        return found

    def stop_wps(self) -> dict[str, str]:
        found = self._set_wps("stop")
        if not found or found["state"] == "active":
            raise ValueError("the box did not stop WPS")
        return found

    def get_button_lock(self) -> bool | None:
        """Whether the buttons of the box are locked; None where it does not say."""
        return self._reported(
            "button_lock", lambda: self._web_rest("GET", BOX_PATH).json(), parse_button_lock
        )

    def set_button_lock(self, locked: bool) -> bool:
        """Lock or free the buttons of the box, and return what the box then says."""
        with self._lock:
            self._web_rest("PUT", BOX_PATH, {BUTTON_LOCK_FIELD: "1" if locked else "0"})
        for wait in LED_VERIFY_WAITS:
            if wait:
                time.sleep(wait)
            if self.get_button_lock() is locked:
                return locked
        raise ValueError("the box did not take the button lock")

    def set_vpn(self, uid: str, enabled: bool) -> None:
        """Switch a WireGuard connection on or off, as the web interface of the box does.

        The interface sends a PUT with the session id as AVM-SID to the REST path of the
        connection. A session the box has dropped is renewed once.
        """
        if not VPN_UID_RE.fullmatch(uid):
            raise ValueError("not the identifier of a VPN connection")
        with self._lock:
            for attempt in (0, 1):
                sid = self._web_sid or self._web_login()
                base = self._web_base()
                response = self._connection.session.put(
                    f"{base}/api/v0/generic/vpn/connection/{uid}",
                    json={"activated": 1 if enabled else 0},
                    headers={
                        "Authorization": f"AVM-SID {sid}",
                        "Accept": "*/*",
                        "Client-Name": "WebGUI",
                        "Origin": base,
                        "Referer": f"{base}/",
                    },
                    auth=_keep_headers,
                    timeout=REQUEST_TIMEOUT,
                    verify=self._verify_tls,
                )
                if response.status_code in (401, 403) and not attempt:
                    self._web_sid = None
                    continue
                response.raise_for_status()
                return

    def _web_rest(
        self, method: str, path: str, body: dict[str, str] | None = None
    ) -> requests.Response:
        """One call of the REST interface of the web interface, with the session id as AVM-SID.

        A session the box has dropped is renewed once. The caller holds the lock.
        """
        for attempt in (0, 1):
            sid = self._web_sid or self._web_login()
            base = self._web_base()
            response = self._connection.session.request(
                method,
                f"{base}{path}",
                json=body,
                headers={
                    "Authorization": f"AVM-SID {sid}",
                    "Accept": "*/*",
                    "Client-Name": "WebGUI",
                    "Origin": base,
                    "Referer": f"{base}/",
                },
                auth=_keep_headers,
                timeout=REQUEST_TIMEOUT,
                verify=self._verify_tls,
            )
            if response.status_code in (401, 403) and not attempt:
                self._web_sid = None
                continue
            break
        # without the id of a device at the end of the path
        call = f"{method} {re.sub(r'/[A-Za-z]*\d+$', '/{id}', path)}"
        try:
            response.raise_for_status()
        except requests.HTTPError as err:
            self._note_problem(call, err)
            raise
        self.web_problems.pop(call, None)
        return response

    def _box_entries(self, mac: str) -> list[dict[str, Any]]:
        """The entries the network list of the box has for a MAC address."""
        listed = self._web_rest("GET", LANDEVICE_PATH).json()["landevice"]
        return [d for d in listed if d.get("mac") and format_mac(str(d["mac"])) == mac]

    @staticmethod
    def _box_state(entries: list[dict[str, Any]]) -> str:
        """Whether the entries of a device can be deleted: "ok", "missing", "online" or "locked"."""
        if not entries:
            return "missing"
        if any(str(d.get("active")) != "0" for d in entries):
            return "online"
        if any(
            "device_not_deleteable" in str(d.get("modification_flags") or "").split(",")
            or not LANDEVICE_UID_RE.fullmatch(str(d.get("UID")))
            for d in entries
        ):
            return "locked"
        return "ok"

    def get_box_device_state(self, mac: str) -> str:
        with self._lock:
            return self._box_state(self._box_entries(mac))

    def delete_box_device(self, mac: str) -> str:
        """Delete an offline device from the network list of the box, as its web interface does.

        The list is read right before, and again afterwards: "deleted" only once the entry is
        gone. "refused" when the box kept it, else the state that forbids the deletion.
        """
        with self._lock:
            entries = self._box_entries(mac)
            if (state := self._box_state(entries)) != "ok":
                return state
            for entry in entries:
                self._web_rest("DELETE", f"{LANDEVICE_PATH}/landevice/{entry['UID']}")
            if self._box_entries(mac):
                return "refused"
            self._web_uids.pop(mac, None)
            self._old_addresses = None
            return "deleted"

    def set_box_reservation(self, mac: str, expected_ip: str, ip: str, fixed: bool) -> str:
        """Set or lift the fixed IPv4 address of one device, as the web interface of the box does.

        The interface writes the four fields of its "home network" tab at once, so the two that
        are not about the address are sent back as the entry has them right before. Nothing is
        written unless the box lists the device once, still with ``expected_ip``, and no other
        entry has ``ip``; the present address may stand at another entry, as long as that one
        does not have it fixed. "saved" only once the entry read afterwards says so; else
        "refused", "unverified" (written, but not read back), "missing", "ambiguous", "locked",
        "changed", "taken" or "unsupported" (the entry lacks a field, another firmware).
        """
        with self._lock:
            listed = self._web_rest("GET", LANDEVICE_PATH).json()["landevice"]
            own = [d for d in listed if d.get("mac") and format_mac(str(d["mac"])) == mac]
            if not own:
                return "missing"
            if len(own) > 1:
                return "ambiguous"
            entry = own[0]
            if not LANDEVICE_UID_RE.fullmatch(str(entry.get("UID"))):
                return "locked"
            if any(not isinstance(entry.get(key), str) for key in RESERVATION_FIELDS):
                return "unsupported"
            if entry["ip"] != expected_ip:
                return "changed"
            # another address must be nobody's; the present one may stand at an old entry too,
            # but not be fixed twice
            others = [d for d in listed if d is not entry and d.get("ip") == ip]
            if others and (
                ip != expected_ip or (fixed and any(d.get("static_dhcp") == "1" for d in others))
            ):
                return "taken"
            body = {key: entry[key] for key in RESERVATION_FIELDS}
            body |= {"static_dhcp": "1" if fixed else "0", "ip": ip}
            # what was read before no longer holds, whatever the box makes of the write
            self._reservations.pop(mac, None)
            self._reservation_list = None
            self._old_addresses = None
            self._web_rest("PUT", f"{LANDEVICE_PATH}/landevice/{entry['UID']}", body)
            try:
                now = self._box_entries(mac)
            except (requests.RequestException, ValueError, KeyError, TypeError) as err:
                _LOGGER.debug("The fixed IP of %s could not be read back: %s", mac, err)
                return "unverified"
            stored = len(now) == 1 and all(
                now[0].get(key) == body[key] for key in ("static_dhcp", "ip")
            )
            return "saved" if stored else "refused"

    def get_port_forwardings(self) -> list[dict[str, Any]] | None:
        """The port forwardings set in the box (and those of IPv6), read from its web interface.

        TR-064 knows only the ones opened by UPnP. None where the page is not there or not the
        expected one (another firmware, no right for the web interface).
        """
        with self._lock:
            page = self._web_data(page="portoverview")
        return parse_port_rules(page)

    def get_port_mappings(self) -> list[dict[str, Any]]:
        """The port forwardings of the box, those set by hand and those a device opened by UPnP."""
        entries: list[dict[str, Any]] = []
        with self._lock:
            for index in range(MAX_PORT_MAPPINGS):
                try:
                    result = self._connection.call_action(
                        "WANIPConn1", "GetGenericPortMappingEntry", NewPortMappingIndex=index
                    )
                except (FritzArrayIndexError, FritzActionError):
                    break  # past the last entry the box answers with an error
                except (FritzServiceError, KeyError):
                    break  # no UPnP status information on the box: there is no such service
                entries.append(
                    {
                        "description": result.get("NewPortMappingDescription") or None,
                        "protocol": result.get("NewProtocol"),
                        "external_port": result.get("NewExternalPort"),
                        "internal_port": result.get("NewInternalPort"),
                        "client": result.get("NewInternalClient") or None,
                        "enabled": bool(result.get("NewEnabled")),
                        "lease": result.get("NewLeaseDuration") or 0,
                    }
                )
        return entries

    def _port_service(self) -> str | None:
        """The connection service that lists the forwardings: PPP or IP, whichever answers.

        Which one it is depends on the connection of the box (a DSL line with PPP, a cable or
        fibre line with IP), so the first that knows the action is taken and then kept.
        """
        if self._port_service_name is None:
            for service in ("WANPPPConnection1", "WANIPConn1"):
                try:
                    self._connection.call_action(service, "GetPortMappingNumberOfEntries")
                except (FritzActionError, FritzServiceError, KeyError):
                    continue
                self._port_service_name = service
                break
        return self._port_service_name

    def get_port_rules(self) -> dict[str, PortRule]:
        """The port forwardings of the box by key, as the connection service lists them."""
        rules: dict[str, PortRule] = {}
        with self._lock:
            if (service := self._port_service()) is None:
                return rules
            for index in range(MAX_PORT_MAPPINGS):
                try:
                    row = self._connection.call_action(
                        service, "GetGenericPortMappingEntry", NewPortMappingIndex=index
                    )
                except (FritzArrayIndexError, FritzActionError):
                    break  # past the last entry the box answers with an error
                rule = _port_rule(row)
                if rule is not None:
                    rules[rule.key] = rule
        return rules

    def set_port_rule_enabled(self, key: str, enabled: bool) -> None:
        """Switch a port forwarding on or off.

        The box has no action for that: the forwarding is entered again with the same protocol and
        external port, which replaces it, with the other state. The entry is read again first, so
        what it forwards to is what the box has now and not what was read some polls ago.
        """
        with self._lock:
            if (service := self._port_service()) is None:
                raise FritzServiceError("The box lists no port forwardings")
            for index in range(MAX_PORT_MAPPINGS):
                try:
                    row = self._connection.call_action(
                        service, "GetGenericPortMappingEntry", NewPortMappingIndex=index
                    )
                except (FritzArrayIndexError, FritzActionError):
                    break
                rule = _port_rule(row)
                if rule is None or rule.key != key:
                    continue
                self._connection.call_action(
                    service,
                    "AddPortMapping",
                    NewRemoteHost=rule.remote_host,
                    NewExternalPort=rule.external_port,
                    NewProtocol=rule.protocol,
                    NewInternalPort=rule.internal_port,
                    NewInternalClient=rule.internal_client,
                    NewEnabled="1" if enabled else "0",
                    NewPortMappingDescription=rule.description or "",
                    NewLeaseDuration=rule.lease,
                )
                return
            raise FritzServiceError(f"The box has no port forwarding {key}")

    def get_routes(self) -> list[dict[str, Any]]:
        """The static IPv4 routes of the box, the table of Home network > Network settings.

        The box lists only those entered by hand, not the routes it sets up itself (home network,
        internet, VPN). Its ``NewType`` ("Host" even for a network) and ``NewStatus`` ("Enabled"
        even for a switched-off route) say nothing, so they are not passed on; what counts is the
        mask and ``NewEnable``. A route is named by destination, mask and source, which the later
        switching needs, so the source comes along.
        """
        entries: list[dict[str, Any]] = []
        with self._lock:
            count = self._connection.call_action(ROUTES_SERVICE, "GetForwardNumberOfEntries").get(
                "NewForwardNumberOfEntries"
            )
            limit = min(count, MAX_ROUTES) if isinstance(count, int) else MAX_ROUTES
            for index in range(limit):
                try:
                    row = self._connection.call_action(
                        ROUTES_SERVICE, "GetGenericForwardingEntry", NewForwardingIndex=index
                    )
                except (FritzArrayIndexError, FritzActionError):
                    break  # past the last entry the box answers with an error
                destination = row.get("NewDestIPAddress") or ""
                mask = row.get("NewDestSubnetMask") or ""
                try:
                    network = str(ipaddress.IPv4Network(f"{destination}/{mask}", strict=False))
                except ValueError:
                    network = f"{destination}/{mask}"
                gateway = row.get("NewGatewayIPAddress") or None
                entries.append(
                    {
                        "network": network,
                        "destination": destination,
                        "mask": mask,
                        "source": row.get("NewSourceIPAddress") or "0.0.0.0",
                        "source_mask": row.get("NewSourceSubnetMask") or "0.0.0.0",
                        "gateway": None if gateway in (None, "0.0.0.0") else gateway,
                        "interface": row.get("NewInterface") or None,
                        "metric": row.get("NewForwardingMetric") or 0,
                        "enabled": bool(row.get("NewEnable")),
                    }
                )
        return entries

    def set_route_enabled(self, route: dict[str, Any], enabled: bool) -> None:
        """Switch a static route on or off; ``route`` is one of ``get_routes()``.

        The box names a route by destination, mask and source. It answers the switch with nothing,
        so the caller reads the routes back to see whether it took.
        """
        with self._lock:
            self._connection.call_action(
                ROUTES_SERVICE,
                "SetForwardingEntryEnable",
                NewDestIPAddress=route["destination"],
                NewDestSubnetMask=route["mask"],
                NewSourceIPAddress=route["source"],
                NewSourceSubnetMask=route["source_mask"],
                NewEnable=enabled,
            )

    def add_route(
        self,
        network: ipaddress.IPv4Network,
        gateway: ipaddress.IPv4Address,
        metric: int,
        interface: str = ROUTE_INTERFACE,
    ) -> None:
        """Add a static route (checked by ``routes.validate_route``) in the form the box writes.

        The source stays empty (0.0.0.0/0.0.0.0): the route holds for every sender. The box answers
        with nothing, so the caller reads the routes back.
        """
        with self._lock:
            self._connection.call_action(
                ROUTES_SERVICE,
                "AddForwardingEntry",
                NewType=ROUTE_TYPE,
                NewDestIPAddress=str(network.network_address),
                NewDestSubnetMask=str(network.netmask),
                NewSourceIPAddress="0.0.0.0",
                NewSourceSubnetMask="0.0.0.0",
                NewGatewayIPAddress=str(gateway),
                NewInterface=interface,
                NewForwardingMetric=metric,
            )

    def delete_route(self, route: dict[str, Any]) -> None:
        """Delete a static route; ``route`` is one of ``get_routes()``."""
        with self._lock:
            self._connection.call_action(
                ROUTES_SERVICE,
                "DeleteForwardingEntry",
                NewDestIPAddress=route["destination"],
                NewDestSubnetMask=route["mask"],
                NewSourceIPAddress=route["source"],
                NewSourceSubnetMask=route["source_mask"],
            )

    def _find_wifi_services(self) -> dict[str, str]:
        """The WLANConfiguration service of each network, found once.

        The access point type ("guest" or "normal") and the band are told by
        ``X_AVM-DE_GetWLANExtInfo``, not by ``GetInfo``. The index of a service differs by model,
        so the network is named by what the box says. A service that is neither the guest network
        nor on a band that is known, or a second one on the same band, gets no entry.
        """
        if self._wifi_services is None:
            found: dict[str, str] = {}
            complete = True
            for number in range(1, 6):
                service = f"WLANConfiguration{number}"
                try:
                    info = self._connection.call_action(service, "X_AVM-DE_GetWLANExtInfo")
                except (FritzActionError, FritzServiceError, FritzAuthorizationError, KeyError):
                    continue
                except FritzConnectionException as err:
                    if not self._wifi_unavailable(err):
                        raise
                    complete = False  # it may answer next time: look again then
                    continue
                kind = info.get("NewX_AVM-DE_APType")
                key = (
                    "guest"
                    if kind == "guest"
                    else WIFI_BANDS.get(str(info.get("NewX_AVM-DE_FrequencyBand")))
                )
                if kind in ("guest", "normal") and key and key not in found:
                    found[key] = service
            if not complete:
                return found
            self._wifi_services = found
        return self._wifi_services

    def _wifi_unavailable(self, err: FritzConnectionException) -> bool:
        """Whether a failed WLAN read only means that a repeater has no such data to give."""
        return self._optional_wifi and (
            isinstance(err, FritzActionError) or _UPNP_504.search(str(err)) is not None
        )

    def _guest_wifi_service(self) -> str | None:
        """The service of the guest Wi-Fi: the one whose access point type says "guest"."""
        return self._find_wifi_services().get("guest")

    def get_wifi_networks(self) -> dict[str, WifiNetwork]:
        """The Wi-Fi networks that are no guest network, by band; one read each."""
        networks: dict[str, WifiNetwork] = {}
        with self._lock:
            for key, service in self._find_wifi_services().items():
                if key == "guest":
                    continue
                try:
                    info = self._connection.call_action(service, "GetInfo")
                except (FritzActionError, FritzServiceError, KeyError):
                    continue
                except FritzConnectionException as err:
                    if not self._wifi_unavailable(err):
                        raise
                    continue
                networks[key] = WifiNetwork(
                    enabled=bool(info.get("NewEnable")),
                    ssid=info.get("NewSSID") or None,
                    bssid=info.get("NewBSSID") or None,
                    standard=info.get("NewStandard") or None,
                )
        return networks

    def get_wifi_environment(self, language: str, settings: bool = False) -> dict[str, Any]:
        """The channels and the foreign networks as the box sees them; only read, on demand.

        ``supported`` is False where the box has no such page or refuses it to the user: then only
        the channel of each network is told. The names of the foreign networks go to the caller
        and nowhere else.

        With ``settings`` the answer also tells what can be set: ``change`` is None or why no
        channel can be set, and ``set`` of a band is the channel set in the box (0: the box
        chooses). Neither is told while the box searches.
        """
        with self._lock:
            try:
                page = self._web_data(
                    read_timeout=ENVIRONMENT_READ_TIMEOUT,
                    page="chan",
                    xhrId="environment",
                    requestCount="0",
                    useajax="1",
                    lang=language,
                )
            except (json.JSONDecodeError, _PageRefusedError):
                # a box without the page answers with something that is no JSON
                page = None
            environment = parse_environment(page)
            services = self._find_wifi_services()
            if environment is None:
                bands = [{"key": key} for key in sorted(services) if key != "guest"]
            else:
                bands = environment["bands"]
            for band in bands:
                band["channel"], band["auto"] = self._channel_of(services.get(band["key"]))
            result = {
                "supported": environment is not None,
                "ready": environment is None or environment["ready"],
                "bands": bands,
            }
            if settings and result["ready"]:
                self._add_channel_settings(result)
        return result

    def _add_channel_settings(self, result: dict[str, Any]) -> None:
        """Add what can be set to the environment; a failed read offers nothing.

        Where the box has no environment the settings are not asked for at all.
        """
        fields, reason = None, "unsupported"
        if result["supported"]:
            try:
                _answer, fields = self._read_channel_form()
                reason = None
            except ChannelError as err:
                reason = err.reason
            except (requests.RequestException, ValueError, PermissionError):
                pass
        result["change"] = reason
        for band in result["bands"]:
            value = (fields or {}).get(FIELD.get(band["key"], ""), "")
            band["set"] = int(value) if value.isdecimal() else None

    def _read_channel_form(self) -> tuple[Any, dict[str, str]]:
        """The settings of the radio channels and the form made of them; the caller holds _lock."""
        try:
            answer = self._web_data(read_timeout=ENVIRONMENT_READ_TIMEOUT, page="chan", xhrId="all")
        except (json.JSONDecodeError, _PageRefusedError):
            answer = None
        fields, reason = channel_form(answer)
        if fields is None:
            raise ChannelError("not_changeable", reason)
        return answer, fields

    def set_wifi_channel(self, band: str, channel: int) -> None:
        """Set a fixed channel for "2_4ghz" or "5ghz", 0 to let the box choose; read back.

        Raises ChannelError. The box needs up to half a minute, and longer where it has to be read
        back several times; other requests may go in between.
        """
        with self._one_channel_write():
            with self._lock:
                answer, fields = self._read_channel_form()
                _refuse_while_searching(answer)
                node = answer["data"].get(BOX_BANDS.get(band))
                listed = node.get("channels") if node else None
                offered = {
                    str(entry.get("value"))
                    for entry in (listed if isinstance(listed, list) else [])
                    if isinstance(entry, dict)
                }
                if node is None or (channel != 0 and str(channel) not in offered):
                    raise ChannelError("not_changeable", "unsupported")
                self._post_channel_form(with_channel(fields, answer, band, channel), "apply")
            # an answer that got lost says nothing: only what the box then holds counts
            self._confirm_channel(band, channel)

    def start_wifi_scan(self) -> None:
        """Have the box search the Wi-Fi environment anew; raises ChannelError.

        The search runs on in the box after this returns.
        """
        with self._one_channel_write(), self._lock:
            answer, fields = self._read_channel_form()
            _refuse_while_searching(answer)
            answer = self._post_channel_form(fields, "refresh")
            data = answer.get("data") if answer else None
            # what the box answers a search it takes; whether it also hands out a new session
            # then was never measured
            if not isinstance(data, dict) or "refresh" not in data:
                raise ChannelError("not_confirmed")

    @contextlib.contextmanager
    def _one_channel_write(self) -> Iterator[None]:
        """Refuse a second write while one runs, rather than queue it."""
        if not self._channel_lock.acquire(blocking=False):
            raise ChannelError("busy")
        try:
            yield
        finally:
            self._channel_lock.release()

    def _post_channel_form(self, fields: dict[str, str], button: str) -> dict[str, Any] | None:
        """Send the form once, never again; None where the box gave no readable answer.

        The caller holds _lock. The box hands out a new session with its answer.
        """
        sid = self._web_sid or self._web_login()
        try:
            answer = json.loads(
                self._web_post(
                    "/data.lua",
                    {"xhr": "1", "sid": sid, "lang": "de", "page": "chan", **fields, button: ""},
                    read_timeout=CHANNEL_WRITE_TIMEOUT,
                    once=True,
                )
            )
        except (requests.RequestException, ValueError):
            answer = None
        if not isinstance(answer, dict):
            self._web_sid = None
            return None
        new = answer.get("sid")
        self._web_sid = new if isinstance(new, str) and new.strip("0") else None
        data = answer.get("data")
        if isinstance(data, dict) and "twofactor" in data:
            raise ChannelError("confirmation")
        return answer

    def _confirm_channel(self, band: str, channel: int) -> None:
        """Read until the box holds the channel; raises ChannelError when it does not in time."""
        deadline = time.monotonic() + CHANNEL_CONFIRM_SECONDS
        while True:
            # the box may be busy changing its radio: a read that fails means "not yet"
            with contextlib.suppress(
                requests.RequestException, ValueError, PermissionError, KeyError, TypeError
            ):
                with self._lock:
                    page = self._web_data(
                        read_timeout=ENVIRONMENT_READ_TIMEOUT, page="chan", xhrId="all"
                    )
                if str(page["data"][BOX_BANDS[band]]["currentChannel"]) == str(channel):
                    return
            # no further read where the pause before it would already take up the time
            if time.monotonic() + CHANNEL_CONFIRM_PAUSE >= deadline:
                raise ChannelError("not_confirmed")
            time.sleep(CHANNEL_CONFIRM_PAUSE)

    def _channel_of(self, service: str | None) -> tuple[int | None, bool | None]:
        """The channel of a network and whether the box picks it itself; None where not told."""
        if service is None:
            return None, None
        try:
            info = self._connection.call_action(service, "GetChannelInfo")
        except (FritzConnectionException, KeyError):
            return None, None
        auto = info.get("NewX_AVM-DE_AutoChannelEnabled")
        return info.get("NewChannel"), None if auto is None else bool(auto)

    def set_wifi_enabled(self, key: str, enabled: bool) -> None:
        """Switch the Wi-Fi network of a band on or off."""
        with self._lock:
            if (service := self._find_wifi_services().get(key)) is None or key == "guest":
                raise FritzServiceError(f"The box has no Wi-Fi network {key}")
            self._connection.call_action(service, "SetEnable", NewEnable=enabled)

    def get_guest_wifi_secret(self) -> dict[str, Any] | None:
        """Name, security and password of the guest Wi-Fi; None where the box has no guest network.

        The password is read only for a network that has one. Whoever gets this can join the
        network: it goes to the caller and nowhere else, and is never logged here.
        """
        with self._lock:
            if (service := self._guest_wifi_service()) is None:
                return None
            info = self._connection.call_action(service, "GetInfo")
            security = security_of(info.get("NewBeaconType"))
            password = None
            if security != "nopass":
                keys = self._connection.call_action(service, "GetSecurityKeys")
                password = keys.get("NewKeyPassphrase") or None
        return {"ssid": info.get("NewSSID") or "", "security": security, "password": password}

    def get_guest_wifi_info(self) -> dict[str, Any] | None:
        """Whether the guest Wi-Fi is on and its name; None where the box has none.

        Also None where a repeater does not give this data now: unknown, not off.
        """
        with self._lock:
            if (service := self._guest_wifi_service()) is None:
                return None
            try:
                info = self._connection.call_action(service, "GetInfo")
            except FritzConnectionException as err:
                if not self._wifi_unavailable(err):
                    raise
                return None
        return {
            "enabled": bool(info.get("NewEnable")),
            "ssid": info.get("NewSSID") or None,
            # how the network is secured, as the box names it (WPA, 11i, WPA3, OWE, None …)
            "beacon": info.get("NewBeaconType") or None,
        }

    def get_guest_wifi_qr(self) -> bytes | None:
        """The PNG of the QR code for the guest Wi-Fi; None where the box has no guest network.

        Two reads: the network name and type, and the password of a network that has one. The
        image holds the password: whoever may look at it can join the network.
        """
        secret = self.get_guest_wifi_secret()
        if secret is None:
            return None
        return wifi_qr_png(secret["ssid"], secret["password"], secret["security"])

    def set_guest_wifi_password(self, password: str | None = None, length: int = 12) -> str:
        """Set the password of the guest Wi-Fi, a random one of ``length`` if none is given.

        The box wants a pre-shared key beside the passphrase; it is made from the characters the
        box allows. Returns the passphrase, which is the only place it is told: the caller must not
        log it. The WEP keys are emptied, as the web interface does.
        """
        with self._lock:
            if (service := self._guest_wifi_service()) is None:
                raise FritzServiceError("The box has no guest Wi-Fi")
            info = self._connection.call_action(service, "GetInfo")
            allowed = info.get("NewAllowedCharsPSK") or string.hexdigits
            size = int(info.get("NewMaxCharsPSK") or 64)
            if not password:
                # letters, digits and two signs that are easy to type: strength comes from length
                alphabet = string.ascii_letters + string.digits + "@#"
                password = "".join(secrets.choice(alphabet) for _ in range(length))
            preshared = "".join(secrets.choice(allowed) for _ in range(size)).upper()
            self._connection.call_action(
                service,
                "SetSecurityKeys",
                NewKeyPassphrase=password,
                NewPreSharedKey=preshared,
                NewWEPKey0="",
                NewWEPKey1="",
                NewWEPKey2="",
                NewWEPKey3="",
            )
        return password

    def get_guest_wifi(self) -> bool | None:
        """Whether the guest Wi-Fi is on; None where the box has none."""
        with self._lock:
            if (service := self._guest_wifi_service()) is None:
                return None
            return bool(self._connection.call_action(service, "GetInfo").get("NewEnable"))

    def set_guest_wifi(self, enabled: bool) -> None:
        with self._lock:
            if (service := self._guest_wifi_service()) is None:
                raise FritzServiceError("The box has no guest Wi-Fi")
            self._connection.call_action(service, "SetEnable", NewEnable=enabled)

    def reconnect(self) -> None:
        """Hang up and dial in again, which usually brings a new external address.

        The box answers 707 while it is already hanging up: that is what was asked for. A box
        whose connection is not ``WANIPConn1`` (UPnP off, PPP) is asked at ``WANPPPConnection1``.
        """
        with self._lock:
            for service in ("WANIPConn1", "WANPPPConnection1"):
                if service not in self._connection.services:
                    continue
                try:
                    self._connection.call_action(service, "ForceTermination")
                except FritzActionError as err:
                    if "707" not in str(err):
                        raise
                return
            raise FritzServiceError("The box has no connection to hang up")

    def reboot(self) -> None:
        """Restart the box."""
        with self._lock:
            self._connection.call_action("DeviceConfig1", "Reboot")

    def get_host_ip(self, mac: str) -> str | None:
        """The IPv4 address the box has for this MAC now; None if it has none or no entry.

        One small request instead of the whole host list.
        """
        with self._lock:
            try:
                result = self._connection.call_action(
                    HOSTS_SERVICE, "GetSpecificHostEntry", NewMACAddress=mac.upper()
                )
            except FritzLookUpError:
                return None
        return result.get("NewIPAddress") or None

    def get_mesh(self) -> MeshTopology | None:
        """Read the mesh topology; None if this box does not provide one."""
        with self._lock:
            try:
                result = self._connection.call_action(HOSTS_SERVICE, "X_AVM-DE_GetMeshListPath")
            except (FritzActionError, FritzServiceError):
                _LOGGER.debug("The box provides no mesh topology")
                return None
            return parse_mesh(self._download(result["NewX_AVM-DE_MeshListPath"]))

    def is_mesh_repeater(self) -> bool:
        """Whether this device is a mesh repeater, whose host list is incomplete.

        The serial number of a FRITZ!Box is its MAC address; the mesh topology
        tells which role the node with that MAC has.
        """
        serial = self.serial_number
        if not serial or not re.fullmatch(r"[0-9A-Fa-f]{12}", serial):
            return False
        mesh = self.get_mesh()
        if mesh is None:
            return False
        mac = format_mac(serial)
        node = next((n for n in mesh.nodes.values() if mac in n.macs), None)
        return node is not None and node.role == "slave"

    def _host_filter_service(self) -> str | None:
        return next(
            (n for n in self._connection.services if n.startswith(HOST_FILTER_SERVICE_PREFIX)),
            None,
        )

    def get_filter_profiles(self) -> dict[str, str]:
        """The access profiles of the box as {id: name}; empty if it has none to offer."""
        with self._lock:
            if (service := self._host_filter_service()) is None:
                return {}
            try:
                result = self._connection.call_action(service, "GetFilterProfiles")
            except (FritzActionError, FritzServiceError):
                _LOGGER.debug("The box provides no access profiles")
                return {}
        return parse_filter_profiles(result.get("NewFilterProfileList"))

    def set_filter_profile(self, ip: str, profile_id: str) -> None:
        """Put the host with this IPv4 address into an access profile."""
        with self._lock:
            if (service := self._host_filter_service()) is None:
                raise FritzServiceError("The box provides no host filter service")
            self._connection.call_action(
                service,
                "AddHostEntryToFilterProfile",
                NewIPv4Address=ip,
                NewFilterProfileID=profile_id,
            )

    def set_internet_access(self, ip: str, allowed: bool) -> None:
        """Allow or block the internet access of the host with this IPv4 address."""
        with self._lock:
            fc = self._connection
            service = self._host_filter_service()
            if service is None:
                raise FritzServiceError("The box provides no host filter service")
            try:
                fc.call_action(
                    service,
                    "DisallowWANAccessByIP",
                    NewIPv4Address=ip,
                    NewDisallow=not allowed,
                )
            except FritzLookUpError:
                # Error 714: the box keeps blocked addresses in a list. Allowing
                # an address that is not on it is already what was asked for.
                if not allowed:
                    raise
                _LOGGER.debug("%s was not blocked, nothing to allow", ip)

    def set_priority(self, ip: str, enabled: bool) -> None:
        """Give the host with this IPv4 address priority in the router, or take it away.

        The argument names are looked up in the description the box gives of the
        action: the address is the one with "ip" in its name, the other one is the flag.
        """
        with self._lock:
            fc = self._connection
            action_name = "X_AVM-DE_SetPrioritizationByIP"
            action = fc.services[HOSTS_SERVICE].actions[action_name]
            names = [n for n, a in action.arguments.items() if a.direction == "in"]
            ip_names = [n for n in names if "ip" in n.lower()]
            if len(names) != 2 or len(ip_names) != 1:
                raise FritzServiceError(f"Unexpected arguments of {action_name}: {names}")
            flag_name = next(n for n in names if n != ip_names[0])
            fc.call_action(HOSTS_SERVICE, action_name, **{ip_names[0]: ip, flag_name: enabled})

    def get_auto_wol(self, mac: str) -> bool:
        """Whether the box wakes the device itself when something wants to reach it."""
        with self._lock:
            result = self._connection.call_action(
                HOSTS_SERVICE, "X_AVM-DE_GetAutoWakeOnLANByMACAddress", NewMACAddress=mac.upper()
            )
        return bool(result["NewAutoWOLEnabled"])

    def set_auto_wol(self, mac: str, enabled: bool) -> None:
        with self._lock:
            self._connection.call_action(
                HOSTS_SERVICE,
                "X_AVM-DE_SetAutoWakeOnLANByMACAddress",
                NewMACAddress=mac.upper(),
                NewAutoWOLEnabled=enabled,
            )

    def set_friendly_name(self, mac: str, name: str) -> None:
        """Rename the device in the box itself."""
        with self._lock:
            self._connection.call_action(
                HOSTS_SERVICE,
                "X_AVM-DE_SetFriendlyNameByMAC",
                NewMACAddress=mac.upper(),
                **{"NewX_AVM-DE_FriendlyName": name},
            )

    def wake_on_lan(self, mac: str) -> None:
        with self._lock:
            self._connection.call_action(
                HOSTS_SERVICE,
                "X_AVM-DE_WakeOnLANByMACAddress",
                NewMACAddress=mac.upper(),
            )
