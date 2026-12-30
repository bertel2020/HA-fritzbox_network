"""The Wi-Fi environment of the box: its channels, the foreign networks and how busy it is.

Turns the answer of the undocumented page "chan" of data.lua into a small, stable dict. The page
differs between models and versions, so a part that is missing or strange is left empty and nothing
here raises. The MAC addresses of the foreign networks are not taken over.
"""

from __future__ import annotations

from typing import Any

BAND_KEYS = {"24ghz": "2_4ghz", "5ghz": "5ghz", "6ghz": "6ghz"}
FINISHED = ("0", "3")
# the box gives one pair per second, newest first: ten minutes in steps of half a minute
LOAD_PAIRS = 600
LOAD_BUCKET = 30
MAX_SIGNAL = 5


def parse_environment(answer: Any) -> dict[str, Any] | None:
    """The bands with their networks; not ready while the box searches, None if not understood."""
    data = answer.get("data") if isinstance(answer, dict) else None
    if not isinstance(data, dict) or "scanstate" not in data:
        return None
    if data["scanstate"] not in FINISHED:
        return {"ready": False, "bands": []}
    names, found = data.get("bands"), data.get("scanlist")
    if not isinstance(names, list) or not isinstance(found, list):
        return None
    bands = {
        name: _band(name, data.get(name))
        for name in names
        if isinstance(name, str) and name in BAND_KEYS
    }
    for entry in found:
        # only foreign networks carry the mark; the own ones are not part of the environment
        if not isinstance(entry, dict) or entry.get("isEnvNet") is not True:
            continue
        band_id = entry.get("bandId")
        channel = _int(entry.get("channel"))
        signal = _int(entry.get("nrssi"))
        if not isinstance(band_id, str) or band_id not in bands:
            continue
        if channel is None or signal is None or signal < 0:
            continue
        ssid = entry.get("ssid")
        bands[band_id]["networks"].append(
            {
                "name": ssid if isinstance(ssid, str) else "",
                "channel": channel,
                "signal": min(signal, MAX_SIGNAL),
            }
        )
    return {"ready": True, "bands": list(bands.values())}


def _band(name: str, band: Any) -> dict[str, Any]:
    """One band without its networks."""
    if not isinstance(band, dict):
        band = {}
    listed = band.get("channels")
    channels = [
        (value, channel)
        for channel in (listed if isinstance(listed, list) else [])
        if isinstance(channel, dict) and (value := _int(channel.get("value"))) is not None
    ]
    own = [(value, channel) for value, channel in channels if channel.get("chanRange") is True]
    last_scan = band.get("lastScantime")
    return {
        "key": BAND_KEYS[name],
        "width": _int(own[0][1].get("channelwidth")) if own else None,
        "own": sorted(value for value, _ in own),
        "channels": sorted(value for value, _ in channels),
        "noise": sorted(value for value, channel in channels if channel.get("noise") is True),
        "radar": sorted(value for value, channel in channels if channel.get("dfs") is True),
        "weather": sorted(value for value, channel in channels if channel.get("weather") is True),
        "counts": {
            str(value): count
            for value, channel in channels
            if (count := _int(channel.get("envApCount"))) is not None
        },
        "last_scan": last_scan if isinstance(last_scan, str) and last_scan else None,
        "load": _load(band.get("airtimedata")),
        "networks": [],
    }


def _load(airtime: Any) -> list[list[float]]:
    """ "time,interval,count,rx:tx,..." (newest first) as averages per half minute, oldest first."""
    if not isinstance(airtime, str):
        return []
    fields = airtime.split(",")
    # another interval than one second would make the ten minutes wrong
    if len(fields) < 4 or fields[1] != "1":
        return []
    try:
        newest = [field.split(":") for field in fields[3:][:LOAD_PAIRS]]
        pairs = [(int(rx), int(tx)) for rx, tx in newest]
        buckets = [
            pairs[start : start + LOAD_BUCKET] for start in range(0, len(pairs), LOAD_BUCKET)
        ]
        return [
            [round(sum(column) / len(bucket), 1) for column in zip(*bucket, strict=True)]
            for bucket in reversed(buckets)
        ]
    except (ValueError, OverflowError):
        return []


def _int(value: Any) -> int | None:
    """A number the box sends as such or as text."""
    if isinstance(value, bool) or not isinstance(value, int | str):
        return None
    try:
        number = int(value)
    except ValueError:
        return None
    # no channel, width or signal is anywhere near that; a far bigger one could not even be sent on
    return number if 0 <= number < 100_000 else None
