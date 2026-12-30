"""The connection to a box, with the description of its services kept on disk.

Without it every connect reads that description anew: some 40 requests, one after the other.
The library checks model and FRITZ!OS of the box against the file at each connect (one request).
The file holds no login. It is never the reason a connect fails.
"""

from __future__ import annotations

from collections.abc import Callable
import logging
from pathlib import Path
import shutil
import time
from typing import Any

import fritzconnection
from fritzconnection.core.exceptions import FritzConnectionException
from homeassistant.core import HomeAssistant
from homeassistant.loader import async_get_integration
import requests

from .const import DOMAIN

_LOGGER = logging.getLogger(__name__)

# a box may change its services without a new FRITZ!OS, which the check of the library misses
MAX_AGE = 7 * 86400


def entry_directory(hass: HomeAssistant, entry_id: str) -> Path:
    """Where the descriptions of one entry are kept: of its box and its repeaters."""
    return Path(hass.config.path(".storage", f"{DOMAIN}_api_{entry_id}"))


async def async_cache_directory(hass: HomeAssistant, entry_id: str) -> Path:
    """A folder per version: what another one wrote may not be read by this one."""
    integration = await async_get_integration(hass, DOMAIN)
    version = f"{integration.version}_{fritzconnection.__version__}"
    return entry_directory(hass, entry_id) / version


def _prepare(directory: Path) -> None:
    """Make the folder of one host, without what an earlier version or too long ago left."""
    versions = directory.parent.parent
    if versions.exists():
        for other in versions.iterdir():
            if other != directory.parent:
                shutil.rmtree(other, ignore_errors=True)
    directory.mkdir(parents=True, exist_ok=True)
    limit = time.time() - MAX_AGE
    for file in directory.iterdir():
        if file.stat().st_mtime < limit:
            file.unlink(missing_ok=True)


def open_connection[T](build: Callable[..., T], directory: Path | None) -> T:
    """``build`` a FritzConnection, from the file in ``directory`` where that works.

    ``build`` takes the arguments of the cache; None as directory keeps nothing. ``directory`` is
    that of one host within that of a version: what fails for one box leaves the others alone.
    """
    plain: dict[str, Any] = {"use_cache": False}
    if directory is None:
        return build(**plain)
    try:
        _prepare(directory)
        # json, never pickle: loading the file must not be able to run code
        return build(use_cache=True, cache_format="json", cache_directory=directory)
    except FritzConnectionException:
        # the login or the box, not the file; where its check fails, the library reads anew itself
        raise
    except requests.RequestException as err:
        # the check asks the web interface, which may hang while TR-064 answers
        _LOGGER.debug("The kept description could not be checked: %s", err)
        return build(**plain)
    except Exception as err:  # noqa: BLE001 - a broken file raises whatever its content leads to
        _LOGGER.debug("The kept description could not be used: %s", err)
        shutil.rmtree(directory, ignore_errors=True)
        return build(**plain)
