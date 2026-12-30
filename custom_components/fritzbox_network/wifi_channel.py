"""The form the page of the box sends to set a radio channel.

The box takes the settings of the page "chan" of data.lua only as a whole, so every value is sent
back as it was read. Where one is missing or strange, or the box is in a state that was not tried,
there is no form and nothing gets written.
"""

from __future__ import annotations

from typing import Any

# band of the panel -> band of the box
BOX_BANDS = {"2_4ghz": "24ghz", "5ghz": "5ghz"}
FIELD = {band: f"chan{name}" for band, name in BOX_BANDS.items()}


def channel_form(answer: Any) -> tuple[dict[str, str] | None, str | None]:
    """The current values as a form (answer of xhrId=all), or why the channel cannot be set."""
    data = answer.get("data") if isinstance(answer, dict) else None
    if not isinstance(data, dict) or not _two_bands(data):
        return None, "unsupported"
    # these first: a box in such a state may well leave values empty
    reason = _state(data)
    if reason is not None:
        return None, reason
    fields = _fields(data)
    if fields is None:
        return None, "unsupported"
    _set_use1213(fields, data)
    return fields, None


def with_channel(fields: dict[str, str], answer: Any, band: str, channel: int) -> dict[str, str]:
    """A copy of the form with another channel for one band; 0 leaves the choice to the box."""
    changed = {**fields, FIELD[band]: str(channel)}
    _set_use1213(changed, answer["data"])
    return changed


def _two_bands(data: dict[str, Any]) -> bool:
    """A box with one of the two bands only, or with 6 GHz, was never tried."""
    listed = data.get("bands")
    if not isinstance(listed, list) or not all(isinstance(name, str) for name in listed):
        return False
    return set(listed) == set(BOX_BANDS.values())


def _state(data: dict[str, Any]) -> str | None:
    """The state of the box that rules out setting a channel; a missing value is not judged."""
    if data.get("isWdsRepeater") or data.get("isAdopted"):
        return "repeater"
    mode = data.get("channelSelectMode")
    if type(mode) in (int, str) and mode not in ("", "manual"):
        return "auto_mode"
    for name in BOX_BANDS.values():
        node = data.get(name)
        if isinstance(node, dict) and (not node.get("active") or node.get("disabledSettings")):
            return "band_off"
    return None


def _fields(data: dict[str, Any]) -> dict[str, str] | None:
    """All of the form but use1213; None where the box did not give a value for it."""
    power, steering = data.get("powerLevel"), data.get("bandSteering")
    nodes = {name: data.get(name) for name in BOX_BANDS.values()}
    if not all(isinstance(node, dict) for node in (power, steering, *nodes.values())):
        return None
    values = {
        "channelSelectMode": data.get("channelSelectMode"),
        "autopowerlevel": power.get("current"),
        "airslot": nodes["24ghz"].get("airSlot"),
    }
    for name, node in nodes.items():
        values[f"chan{name}"] = node.get("currentChannel")
        values[f"wlanMode{name}"] = node.get("currentWlanMode")
    # only a number or a text that is not empty can be sent back as it was
    if not all(type(value) in (int, str) and value != "" for value in values.values()):
        return None
    fields = {key: str(value) for key, value in values.items()}
    boxes = [data.get("coexist")]
    if not steering.get("disabled"):
        boxes.append(steering)
    if data.get("auto1213") is not None:
        boxes.append(data["auto1213"])
    # a check box without a clear value would be switched off by writing it
    if not all(isinstance(box, dict) and type(box.get("on")) is bool for box in boxes):
        return None
    fields["coexist"] = _on_off(data["coexist"])
    if not steering.get("disabled"):
        fields["bandsteering"] = _on_off(steering)
    for name, node in nodes.items():
        if node.get("useable"):
            fields[f"useable_{name}"] = "1"
        if node.get("active"):
            fields[f"bandActive{name}"] = "on"
    return fields


def _set_use1213(fields: dict[str, str], data: dict[str, Any]) -> None:
    """The page sends this box only while 2.4 GHz picks its channel itself."""
    fields.pop("use1213", None)
    if fields[FIELD["2_4ghz"]] == "0" and data.get("auto1213") is not None:
        fields["use1213"] = _on_off(data["auto1213"])


def _on_off(node: dict[str, Any]) -> str:
    """A check box of the page as the form sends it."""
    return "on" if node["on"] else "off"
