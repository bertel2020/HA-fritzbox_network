"""The actions: rename a device in the box, wake a device up."""

from dataclasses import replace
from datetime import timedelta
from unittest.mock import patch

from fritzconnection.core.exceptions import FritzServiceError
from homeassistant.core import Context
from homeassistant.exceptions import HomeAssistantError, ServiceValidationError, Unauthorized
from homeassistant.helpers import device_registry as dr, entity_registry as er
from homeassistant.helpers.device_registry import CONNECTION_NETWORK_MAC
from homeassistant.util import dt as dt_util
import pytest
from pytest_homeassistant_custom_component.common import MockConfigEntry
import voluptuous as vol

from custom_components.fritzbox_network.capture import KEY_CAPTURES
from custom_components.fritzbox_network.const import DOMAIN

from .conftest import LAN, WLAN, FakeClient
from .test_routes import _route


async def _setup(hass, entry):
    await hass.config_entries.async_setup(entry.entry_id)
    await hass.async_block_till_done(wait_background_tasks=True)
    return entry.runtime_data


def _device_id(hass, entry, mac):
    return (
        dr.async_get(hass)
        .async_get_device_by_connection((CONNECTION_NETWORK_MAC, mac), entry.entry_id)
        .id
    )


async def test_set_name_renames_in_the_box_and_shows_the_name(hass, fake_client, entry):
    await _setup(hass, entry)

    await hass.services.async_call(
        DOMAIN,
        "set_name",
        {"name": "  Garden camera ", "device_id": _device_id(hass, entry, WLAN)},
        blocking=True,
    )
    await hass.async_block_till_done()

    assert fake_client.calls[-1] == ("name", WLAN, "Garden camera")
    device = dr.async_get(hass).async_get(_device_id(hass, entry, WLAN))
    assert device.name == "Garden camera"
    # the entity id stays
    assert hass.states.get("device_tracker.fritz_020000000003")


async def test_set_name_by_entity(hass, fake_client, entry):
    await _setup(hass, entry)

    await hass.services.async_call(
        DOMAIN,
        "set_name",
        {"name": "TV", "entity_id": "device_tracker.fritz_020000000004"},
        blocking=True,
    )

    assert fake_client.calls[-1] == ("name", LAN, "TV")


async def test_set_name_refuses_a_name_the_box_does_not_let_change(hass, fake_client, entry):
    fake_client.hosts = [
        replace(h, name_writeable=False) if h.mac == WLAN else h for h in fake_client.hosts
    ]
    await _setup(hass, entry)

    with pytest.raises(HomeAssistantError):
        await hass.services.async_call(
            DOMAIN,
            "set_name",
            {"name": "x", "device_id": _device_id(hass, entry, WLAN)},
            blocking=True,
        )
    assert not [c for c in fake_client.calls if c[0] == "name"]


async def test_actions_need_the_right_to_change_settings(hass, fake_client, entry):
    fake_client.writable = False
    await _setup(hass, entry)

    for service, data in (("set_name", {"name": "x"}), ("wake_on_lan", {})):
        with pytest.raises(HomeAssistantError):
            await hass.services.async_call(
                DOMAIN,
                service,
                {**data, "device_id": _device_id(hass, entry, WLAN)},
                blocking=True,
            )
    # reads of the poll are no action: nothing was written
    reads = {("cpu_temperature",), ("utilization",), ("read_uptime",)}
    assert [call for call in fake_client.calls if call not in reads] == []


async def test_wake_on_lan_by_device(hass, fake_client, entry):
    await _setup(hass, entry)

    await hass.services.async_call(
        DOMAIN, "wake_on_lan", {"device_id": _device_id(hass, entry, LAN)}, blocking=True
    )

    assert fake_client.calls[-1] == ("wol", LAN)


async def test_an_action_without_a_device_of_ours_is_an_error(hass, fake_client, entry):
    await _setup(hass, entry)

    with pytest.raises(ServiceValidationError):
        await hass.services.async_call(
            DOMAIN, "wake_on_lan", {"entity_id": "light.somewhere"}, blocking=True
        )


async def test_the_guest_password_can_be_given_or_made_and_comes_back_as_the_response(
    hass, fake_client, entry
):
    await _setup(hass, entry)

    given = await hass.services.async_call(
        DOMAIN,
        "set_guest_wifi_password",
        {"password": "correct horse"},
        blocking=True,
        return_response=True,
    )
    assert given == {"password": "correct horse"}
    made = await hass.services.async_call(
        DOMAIN, "set_guest_wifi_password", {"length": 20}, blocking=True, return_response=True
    )
    assert len(made["password"]) == 20
    assert ("guest_password", None, 20) in fake_client.calls


async def test_a_guest_password_must_be_a_valid_passphrase(hass, fake_client, entry):
    await _setup(hass, entry)
    for data in ({"password": "short"}, {"password": "x" * 64}, {"length": 7}, {"length": 64}):
        with pytest.raises(vol.Invalid):
            await hass.services.async_call(
                DOMAIN, "set_guest_wifi_password", data, blocking=True, return_response=True
            )
    assert not any(call[0] == "guest_password" for call in fake_client.calls)


async def test_the_guest_password_needs_the_right_and_a_guest_network(hass, fake_client, entry):
    fake_client.guest_wifi = None
    await _setup(hass, entry)
    with pytest.raises(ServiceValidationError):
        await hass.services.async_call(
            DOMAIN, "set_guest_wifi_password", {}, blocking=True, return_response=True
        )


async def test_the_guest_password_is_refused_without_the_right_to_change_settings(
    hass, fake_client, entry
):
    fake_client.writable = False
    await _setup(hass, entry)
    with pytest.raises(HomeAssistantError):
        await hass.services.async_call(
            DOMAIN, "set_guest_wifi_password", {}, blocking=True, return_response=True
        )
    assert not any(call[0] == "guest_password" for call in fake_client.calls)


async def test_a_refusal_of_the_box_does_not_leak_the_password_into_the_error(
    hass, fake_client, entry
):
    await _setup(hass, entry)
    fake_client.fail_actions = True
    with pytest.raises(HomeAssistantError) as err:
        await hass.services.async_call(
            DOMAIN,
            "set_guest_wifi_password",
            {"password": "sehr geheim 123"},
            blocking=True,
            return_response=True,
        )
    assert "sehr geheim" not in str(err.value)


async def test_the_actions_refuse_a_user_who_is_no_administrator(
    hass, fake_client, entry, hass_read_only_user
):
    await _setup(hass, entry)
    device_id = _device_id(hass, entry, WLAN)
    calls = (
        ("set_name", {"name": "TV", "device_id": device_id}),
        ("wake_on_lan", {"device_id": device_id}),
        ("set_route", {"network": "10.8.0.0/24", "enabled": True}),
        ("set_guest_wifi_password", {"length": 12}),
        ("remove_unavailable_vpn", {}),
        ("enable_guest_wifi", {"duration": {"hours": 1}}),
        ("block_internet", {"duration": {"hours": 1}, "device_id": device_id}),
    )
    for service, data in calls:
        with pytest.raises(Unauthorized):
            await hass.services.async_call(
                DOMAIN,
                service,
                data,
                blocking=True,
                context=Context(user_id=hass_read_only_user.id),
            )
    assert not [c for c in fake_client.calls if c[0] in ("name", "internet")]


async def test_the_actions_run_for_an_administrator(hass, fake_client, entry, hass_admin_user):
    await _setup(hass, entry)
    await hass.services.async_call(
        DOMAIN,
        "set_name",
        {"name": "TV", "device_id": _device_id(hass, entry, WLAN)},
        blocking=True,
        context=Context(user_id=hass_admin_user.id),
    )
    assert fake_client.calls[-1] == ("name", WLAN, "TV")


async def test_the_guest_password_must_be_printable_ascii_like_in_the_panel(
    hass, fake_client, entry
):
    import voluptuous as vol

    await _setup(hass, entry)
    with pytest.raises(vol.Invalid):
        await hass.services.async_call(
            DOMAIN,
            "set_guest_wifi_password",
            {"password": "Gäste-Netz1"},
            blocking=True,
            return_response=True,
        )
    assert not any(call[0] == "guest_password" for call in fake_client.calls)


async def test_the_box_device_is_no_client_of_itself(hass, fake_client, entry):
    coordinator = await _setup(hass, entry)
    box = dr.async_get(hass).async_get_device_by_identifier(
        (DOMAIN, coordinator.serial), entry.entry_id
    )

    with pytest.raises(ServiceValidationError):
        await hass.services.async_call(
            DOMAIN, "set_name", {"name": "XYZ", "device_id": box.id}, blocking=True
        )
    assert not [c for c in fake_client.calls if c[0] == "name"]

    await hass.services.async_call(DOMAIN, "capture", {"device_id": box.id}, blocking=True)
    job = hass.data[KEY_CAPTURES][entry.entry_id].job
    assert job.device is None


@pytest.mark.parametrize(
    ("service", "data"),
    [
        ("set_guest_wifi_password", {}),
        ("capture", {}),
        ("set_route", {"network": "10.8.0.0/24", "enabled": True}),
    ],
)
async def test_with_two_boxes_an_action_wants_to_know_which(
    hass, fake_client, entry, service, data
):
    second = MockConfigEntry(
        domain=DOMAIN,
        unique_id="SERIAL2",
        title="Box B",
        data={"host": "192.168.2.1", "username": "u", "password": "p"},
    )
    second.add_to_hass(hass)
    other = FakeClient()
    other.serial_number = "SERIAL2"
    for box in (fake_client, other):
        box.routes = [_route("10.8.0.0/24", "10.8.0.0", "255.255.255.0", "192.0.2.5", False)]
    with patch(
        "custom_components.fritzbox_network.FritzNetworkClient",
        side_effect=lambda **kw: other if kw["host"] == "192.168.2.1" else fake_client,
    ):
        await _setup(hass, entry)
    before = len(fake_client.calls), len(other.calls)

    with pytest.raises(ServiceValidationError) as err:
        await hass.services.async_call(DOMAIN, service, data, blocking=True)
    assert err.value.translation_key == "box_ambiguous"
    assert (len(fake_client.calls), len(other.calls)) == before

    await hass.services.async_call(
        DOMAIN, service, {**data, "config_entry_id": second.entry_id}, blocking=True
    )
    await hass.async_block_till_done()
    assert len(fake_client.calls) == before[0]


# online and free; the LAN device of the capture is blocked in the box already
OTHER = "02:00:00:00:00:0b"


def _switched(client):
    return [call for call in client.calls if call[0] == "internet"]


def _ip(client, mac):
    return next(h.ip for h in client.hosts if h.mac == mac)


async def _block(hass, entry, *macs, **data):
    await hass.services.async_call(
        DOMAIN,
        "block_internet",
        {**data, "device_id": [_device_id(hass, entry, mac) for mac in macs]},
        blocking=True,
    )


async def test_block_internet_for_a_duration(hass, fake_client, entry, freezer):
    coordinator = await _setup(hass, entry)

    await _block(hass, entry, WLAN, duration={"minutes": 30})

    assert _switched(fake_client) == [("internet", _ip(fake_client, WLAN), False)]
    assert coordinator.blocked_until(WLAN) == dt_util.utcnow() + timedelta(minutes=30)
    state = hass.states.get("switch.fritz_020000000003_internet_access")
    assert state.attributes["blocked_until"] == coordinator.blocked_until(WLAN).isoformat()
    other = hass.states.get("switch.fritz_020000000004_internet_access")
    assert other.attributes["blocked_until"] is None


async def test_block_internet_until_a_time(hass, fake_client, entry, freezer):
    coordinator = await _setup(hass, entry)
    until = dt_util.utcnow().replace(microsecond=0) + timedelta(hours=3)
    # without a time zone it is the time of Home Assistant, as the date and time field sends it
    local = dt_util.as_local(until).strftime("%Y-%m-%d %H:%M:%S")

    await _block(hass, entry, WLAN, until=local)

    assert coordinator.blocked_until(WLAN) == until


@pytest.mark.parametrize("data", [{}, {"duration": {"hours": 1}, "until": "2099-01-01 00:00:00"}])
async def test_block_internet_needs_exactly_one_of_duration_and_until(
    hass, fake_client, entry, data
):
    await _setup(hass, entry)

    with pytest.raises(vol.Invalid):
        await _block(hass, entry, WLAN, **data)
    assert _switched(fake_client) == []


async def test_block_internet_refuses_more_than_7_days_and_the_past(
    hass, fake_client, entry, freezer
):
    coordinator = await _setup(hass, entry)
    now = dt_util.utcnow()

    for data, key in (
        ({"duration": {"days": 7, "seconds": 1}}, "block_too_long"),
        ({"until": (now + timedelta(days=8)).isoformat()}, "block_too_long"),
        ({"duration": {"seconds": 0}}, "block_in_past"),
        ({"until": (now - timedelta(minutes=1)).isoformat()}, "block_in_past"),
    ):
        with pytest.raises(ServiceValidationError) as err:
            await _block(hass, entry, WLAN, **data)
        assert err.value.translation_key == key, data
    assert _switched(fake_client) == []

    await _block(hass, entry, WLAN, duration={"days": 7})
    assert coordinator.blocked_until(WLAN) == now + timedelta(days=7)


async def test_block_internet_skips_permanently_blocked(hass, fake_client, entry):
    fake_client.hosts = [
        replace(h, wan_access=False) if h.mac == WLAN else h for h in fake_client.hosts
    ]
    coordinator = await _setup(hass, entry)

    await _block(hass, entry, WLAN, OTHER, duration={"hours": 1})

    assert _switched(fake_client) == [("internet", _ip(fake_client, OTHER), False)]
    assert coordinator.blocked_until(WLAN) is None
    assert coordinator.blocked_until(OTHER) is not None


async def test_block_internet_raises_when_nothing_was_blocked(hass, fake_client, entry):
    fake_client.hosts = [
        replace(h, wan_access=False) if h.mac == WLAN else h for h in fake_client.hosts
    ]
    await _setup(hass, entry)

    with pytest.raises(ServiceValidationError) as err:
        await _block(hass, entry, WLAN, duration={"hours": 1})

    assert err.value.translation_key == "already_blocked"
    assert _switched(fake_client) == []


async def test_block_internet_needs_admin_and_write_rights(
    hass, fake_client, entry, hass_read_only_user, hass_admin_user
):
    coordinator = await _setup(hass, entry)
    data = {"duration": {"hours": 1}, "device_id": _device_id(hass, entry, WLAN)}

    with pytest.raises(Unauthorized):
        await hass.services.async_call(
            DOMAIN,
            "block_internet",
            data,
            blocking=True,
            context=Context(user_id=hass_read_only_user.id),
        )
    coordinator.can_write = False
    with pytest.raises(HomeAssistantError) as err:
        await hass.services.async_call(DOMAIN, "block_internet", data, blocking=True)
    assert err.value.translation_key == "no_write_rights"
    assert _switched(fake_client) == []

    coordinator.can_write = True
    await hass.services.async_call(
        DOMAIN,
        "block_internet",
        data,
        blocking=True,
        context=Context(user_id=hass_admin_user.id),
    )
    assert len(_switched(fake_client)) == 1


async def test_block_internet_of_a_device_whose_entities_are_all_disabled(hass, fake_client, entry):
    coordinator = await _setup(hass, entry)
    device_id = _device_id(hass, entry, WLAN)
    registry = er.async_get(hass)
    for found in er.async_entries_for_device(registry, device_id):
        registry.async_update_entity(found.entity_id, disabled_by=er.RegistryEntryDisabler.USER)
    await hass.async_block_till_done()

    await _block(hass, entry, WLAN, duration={"hours": 1})

    assert coordinator.blocked_until(WLAN) is not None


async def test_block_internet_with_two_boxes_only_the_devices_box(hass, fake_client, entry):
    second = MockConfigEntry(
        domain=DOMAIN,
        unique_id="SERIAL2",
        title="Box B",
        data={"host": "192.168.2.1", "username": "u", "password": "p"},
    )
    second.add_to_hass(hass)
    other = FakeClient()
    other.serial_number = "SERIAL2"
    with patch(
        "custom_components.fritzbox_network.FritzNetworkClient",
        side_effect=lambda **kw: other if kw["host"] == "192.168.2.1" else fake_client,
    ):
        coordinator = await _setup(hass, entry)

    await _block(hass, second, WLAN, duration={"hours": 1})

    assert _switched(fake_client) == []
    assert _switched(other) == [("internet", _ip(other, WLAN), False)]
    assert coordinator.blocked_until(WLAN) is None
    assert second.runtime_data.blocked_until(WLAN) is not None


async def test_block_internet_tries_every_device_and_names_the_failed(hass, fake_client, entry):
    coordinator = await _setup(hass, entry)
    bad, record = _ip(fake_client, WLAN), fake_client.set_internet_access

    def _set(ip, allowed):
        if ip == bad:
            raise FritzServiceError("refused")
        record(ip, allowed)

    fake_client.set_internet_access = _set

    with pytest.raises(HomeAssistantError) as err:
        await _block(hass, entry, WLAN, OTHER, duration={"hours": 1})

    assert err.value.translation_key == "block_failed"
    assert err.value.translation_placeholders == {"names": coordinator.data.hosts[WLAN].name}
    assert _switched(fake_client) == [("internet", _ip(fake_client, OTHER), False)]
    assert coordinator.blocked_until(OTHER) is not None
    assert coordinator.blocked_until(WLAN) is None


TEST = "filtprof4963"
GUEST = "02:00:00:00:00:0d"
PROFILE_ACTION = "set_temporary_access_profile"


def _with_profiles(fake_client, **more):
    fake_client.profiles = {"filtprof1": "Standard", "filtprof2": "Gast", TEST: "TEST", **more}


def _profiles_sent(fake_client):
    return [call for call in fake_client.calls if call[0] == "profile"]


async def _profile(hass, entry, *macs, profile="TEST", response=False, **data):
    if not {"duration", "until"} & set(data):
        data["duration"] = {"hours": 1}
    return await hass.services.async_call(
        DOMAIN,
        PROFILE_ACTION,
        {**data, "profile": profile, "device_id": [_device_id(hass, entry, m) for m in macs]},
        blocking=True,
        return_response=response,
    )


async def test_service_sets_until(hass, fake_client, entry, freezer):
    _with_profiles(fake_client)
    coordinator = await _setup(hass, entry)

    response = await _profile(hass, entry, WLAN, response=True)

    assert _profiles_sent(fake_client) == [("profile", _ip(fake_client, WLAN), TEST)]
    assert coordinator.profile_time(WLAN).until == dt_util.utcnow() + timedelta(hours=1)
    assert response == {"pending": []}


async def test_service_reads_until_without_zone_as_ha_time(hass, fake_client, entry, freezer):
    _with_profiles(fake_client)
    coordinator = await _setup(hass, entry)
    until = dt_util.utcnow().replace(microsecond=0) + timedelta(hours=3)
    local = dt_util.as_local(until).strftime("%Y-%m-%d %H:%M:%S")

    await _profile(hass, entry, WLAN, until=local)

    assert coordinator.profile_time(WLAN).until == until


async def test_service_limits(hass, fake_client, entry, freezer):
    _with_profiles(fake_client)
    coordinator = await _setup(hass, entry)
    now = dt_util.utcnow()

    for data, key in (
        ({"duration": {"days": 7, "seconds": 1}}, "block_too_long"),
        ({"until": (now + timedelta(days=8)).isoformat()}, "block_too_long"),
        ({"duration": {"seconds": 0}}, "block_in_past"),
        ({"until": (now - timedelta(minutes=1)).isoformat()}, "block_in_past"),
    ):
        with pytest.raises(ServiceValidationError) as err:
            await _profile(hass, entry, WLAN, **data)
        assert err.value.translation_key == key, data
    assert _profiles_sent(fake_client) == []
    assert coordinator.profile_time(WLAN) is None


@pytest.mark.parametrize("data", [{}, {"duration": {"hours": 1}, "until": "2099-01-01 00:00:00"}])
async def test_service_needs_exactly_one_of_duration_and_until(hass, fake_client, entry, data):
    _with_profiles(fake_client)
    await _setup(hass, entry)

    with pytest.raises(vol.Invalid):
        await hass.services.async_call(
            DOMAIN,
            PROFILE_ACTION,
            {**data, "profile": "TEST", "device_id": _device_id(hass, entry, WLAN)},
            blocking=True,
        )
    assert _profiles_sent(fake_client) == []


async def test_service_without_write_rights_says_so(hass, fake_client, entry):
    _with_profiles(fake_client)
    await _setup(hass, entry)
    coordinator = entry.runtime_data
    # without the right the profiles are not read
    coordinator.can_write, coordinator.filter_profiles = False, {}

    with pytest.raises(HomeAssistantError) as err:
        await _profile(hass, entry, WLAN)

    assert err.value.translation_key == "no_write_rights"
    assert _profiles_sent(fake_client) == []


async def test_service_unknown_profile_name(hass, fake_client, entry):
    _with_profiles(fake_client)
    await _setup(hass, entry)

    for macs in ((WLAN,), (WLAN, LAN)):
        with pytest.raises(ServiceValidationError) as err:
            await _profile(hass, entry, *macs, profile="Nope")
        assert err.value.translation_key == "unknown_profile"
    assert _profiles_sent(fake_client) == []


async def test_service_duplicate_names_use_the_suffix(hass, fake_client, entry):
    _with_profiles(fake_client, filtprof9="TEST")
    await _setup(hass, entry)

    with pytest.raises(ServiceValidationError):
        await _profile(hass, entry, WLAN)
    await _profile(hass, entry, WLAN, profile="TEST (filtprof9)")

    assert _profiles_sent(fake_client) == [("profile", _ip(fake_client, WLAN), "filtprof9")]


async def test_service_one_failing_device_does_not_stop_the_others(hass, fake_client, entry):
    _with_profiles(fake_client)
    coordinator = await _setup(hass, entry)
    name = coordinator.data.hosts[WLAN].name

    with pytest.raises(HomeAssistantError) as err:
        await _profile(hass, entry, WLAN, GUEST)

    assert err.value.translation_key == "profile_time_failed"
    assert err.value.translation_placeholders == {"names": coordinator.data.hosts[GUEST].name}
    assert name not in err.value.translation_placeholders["names"]
    assert coordinator.profile_time(WLAN) is not None


async def test_service_a_single_failing_device_says_why(hass, fake_client, entry):
    _with_profiles(fake_client)
    await _setup(hass, entry)

    with pytest.raises(ServiceValidationError) as err:
        await _profile(hass, entry, WLAN, profile="Standard")

    assert err.value.translation_key == "profile_already_set"


async def test_service_tells_about_a_way_back_that_is_pending(hass, fake_client, entry, caplog):
    _with_profiles(fake_client)
    coordinator = await _setup(hass, entry)
    await _profile(hass, entry, WLAN)
    working = fake_client.set_filter_profile

    def _refuse_wlan(ip, profile_id):
        if ip == _ip(fake_client, WLAN):
            raise FritzServiceError("refused")
        working(ip, profile_id)

    fake_client.set_filter_profile = _refuse_wlan
    # the original profile of the running time, which cannot be written now
    response = await _profile(hass, entry, WLAN, profile="Standard", response=True)

    assert response == {"pending": [coordinator.data.hosts[WLAN].name]}
    assert coordinator.profile_time_pending(WLAN)
    assert "not set yet" in caplog.text


async def test_service_needs_admin_and_write_rights(hass, fake_client, entry, hass_read_only_user):
    _with_profiles(fake_client)
    coordinator = await _setup(hass, entry)
    data = {"duration": {"hours": 1}, "profile": "TEST"}
    data["device_id"] = _device_id(hass, entry, WLAN)

    with pytest.raises(Unauthorized):
        await hass.services.async_call(
            DOMAIN,
            PROFILE_ACTION,
            data,
            blocking=True,
            context=Context(user_id=hass_read_only_user.id),
        )
    coordinator.can_write = False
    with pytest.raises(HomeAssistantError) as err:
        await hass.services.async_call(DOMAIN, PROFILE_ACTION, data, blocking=True)
    assert err.value.translation_key == "no_write_rights"
    assert _profiles_sent(fake_client) == []
