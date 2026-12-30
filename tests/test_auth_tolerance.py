"""A single refused login does not ask the user to sign in again; three in a row do."""

from fritzconnection.core.exceptions import FritzAuthorizationError
from homeassistant.config_entries import SOURCE_REAUTH, ConfigEntryState

from custom_components.fritzbox_network.const import DOMAIN


def _refuse(*args, **kwargs):
    raise FritzAuthorizationError("401")


def _reauth(hass):
    flows = hass.config_entries.flow.async_progress_by_handler(DOMAIN)
    return [f for f in flows if f["context"]["source"] == SOURCE_REAUTH]


async def _setup(hass, entry):
    await hass.config_entries.async_setup(entry.entry_id)
    await hass.async_block_till_done(wait_background_tasks=True)
    return getattr(entry, "runtime_data", None)


async def _poll(hass, coordinator):
    await coordinator.async_refresh()
    await hass.async_block_till_done()


async def test_the_third_refused_poll_in_a_row_asks_to_sign_in(hass, fake_client, entry):
    coordinator = await _setup(hass, entry)
    fake_client.get_hosts = _refuse

    for _ in range(2):
        await _poll(hass, coordinator)
        assert not coordinator.last_update_success
        assert _reauth(hass) == []

    await _poll(hass, coordinator)
    assert len(_reauth(hass)) == 1


async def test_a_good_poll_starts_the_count_again(hass, fake_client, entry):
    coordinator = await _setup(hass, entry)
    good = fake_client.get_hosts

    for _ in range(3):
        fake_client.get_hosts = _refuse
        await _poll(hass, coordinator)
        await _poll(hass, coordinator)
        fake_client.get_hosts = good
        await _poll(hass, coordinator)

    assert _reauth(hass) == []


async def test_the_count_holds_over_retries_of_the_setup(hass, fake_client, entry):
    fake_client.connect = _refuse

    await _setup(hass, entry)
    assert entry.state is ConfigEntryState.SETUP_RETRY
    await hass.config_entries.async_reload(entry.entry_id)
    await hass.async_block_till_done()
    assert entry.state is ConfigEntryState.SETUP_RETRY
    assert _reauth(hass) == []

    await hass.config_entries.async_reload(entry.entry_id)
    await hass.async_block_till_done()
    assert entry.state is ConfigEntryState.SETUP_ERROR
    assert len(_reauth(hass)) == 1
