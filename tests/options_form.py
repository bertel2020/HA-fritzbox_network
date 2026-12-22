"""The options form as the frontend sends it: the fields grouped into sections."""

SECTIONS = {
    "polling": ("scan_interval", "consider_home", "device_tracking"),
    "devices": ("adopt_names", "show_vendor", "wake_on_lan_wifi", "skip_offline"),
    "filter": (
        "ignore_guests",
        "ignore_private_macs",
        "filter_mode",
        "filter_devices",
        "hidden_macs",
    ),
    "hints": ("stale_repair", "stale_days", "noise_warn_db"),
    "control": ("switch_areas", "repeaters", "repeater_login_edit"),
}


def grouped(**fields):
    """The flat fields of a test in their sections; a section without one is sent empty."""
    unknown = set(fields) - {name for names in SECTIONS.values() for name in names}
    assert not unknown, unknown
    return {
        section: {name: fields[name] for name in names if name in fields}
        for section, names in SECTIONS.items()
    }
