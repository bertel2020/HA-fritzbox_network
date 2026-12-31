# FRITZ!Box Cockpit for Home Assistant – User guide

[← Back to the overview](../README.en.md)

Custom Home Assistant integration for the **network devices** of a FRITZ!Box. Every device is tracked by its **MAC address**, the name follows the FRITZ!Box, and each device gets presence, connection data and actions. It is based on TR-064 (`Hosts1`, `X_AVM-DE_HostFilter1`) and the mesh topology of the box, read with [`fritzconnection`](https://github.com/kbr/fritzconnection).

The integration works locally with the FRITZ!Box. It connects to the internet only for the connection test (see [privacy and security](#privacy-and-security)).

## Contents

- [Requirements on the FRITZ!Box](#requirements-on-the-fritzbox)
- [Installation](#installation)
- [Update](#update)
- [Removal](#removal)
- [Options](#options)
- [Entities](#entities)
- [Names and entity ids](#names-and-entity-ids)
- [Deleting and hiding devices](#deleting-and-hiding-devices)
- [Topology card](#topology-card) with the [Wi-Fi card](#wi-fi-card), the [devices card](#devices-card), the [VPN card](#vpn-card) and the [routes card](#routes-card)
- [Side panel](#side-panel)
- [Ring buffer](#ring-buffer)
- [Blueprints](#blueprints)
- [Next to the core integration](#next-to-the-core-integration)
- [Privacy and security](#privacy-and-security)
- [Trademark notice](#trademark-notice)
- [Supported devices](#supported-devices)
- [Use cases](#use-cases)
- [Known limitations](#known-limitations)
- [Troubleshooting](#troubleshooting)
- [Development and tests](#development-and-tests)
- [Changelog](../CHANGELOG.en.md)

## Requirements on the FRITZ!Box

| # | What | Where |
|---|------|-------|
| 1 | Enable TR-064 | Home Network → Network → Network Settings → "Allow access for applications" |
| 2 | A dedicated FRITZ!Box user for Home Assistant | System → FRITZ!Box Users → right "FRITZ!Box settings" (for the internet block, Wake on LAN and other changes on the box, such as a fixed IPv4 address), without access from the internet |
| 3 | The box is the **mesh master** | A mesh repeater does not know all devices; setup refuses it |

Without the right "FRITZ!Box settings" the devices are still shown, but the internet access switches and the Wake on LAN buttons are missing. A notice under **Settings → Repairs** explains this.

On the Home Assistant side, **Home Assistant 2026.8 or newer** is required.

## Installation

### Via HACS (recommended)

[![Open the HACS repository in My Home Assistant](https://my.home-assistant.io/badges/hacs_repository.svg)](https://my.home-assistant.io/redirect/hacs_repository/?owner=bertel2020&repository=HA-fritzbox_network&category=integration)
[![Add FRITZ!Box Cockpit to My Home Assistant](https://my.home-assistant.io/badges/config_flow_start.svg)](https://my.home-assistant.io/redirect/config_flow_start/?domain=fritzbox_network)

1. Use the first button to open the FRITZ!Box Cockpit repository in HACS.
2. Download **FRITZ!Box Cockpit** and restart Home Assistant.
3. Use the second button to add the integration. Alternatively open **Settings → Devices & services → Add integration → FRITZ!Box Cockpit** in Home Assistant.

If the first button does not work, add `https://github.com/bertel2020/HA-fritzbox_network` in HACS under **Integrations → Custom repositories** with the category **Integration**.

### Manual

Copy the directory `custom_components/fritzbox_network` to `/config/custom_components/fritzbox_network` and restart Home Assistant.

### Setup

Enter the host (default `192.168.178.1`), user and password, optionally the port and TLS. The serial number of the box becomes the identifier of the entry; the same box cannot be set up twice. Home Assistant also finds a FRITZ!Box on the network by itself (SSDP) and offers it with the login form; if a known box has a new address, the entry takes it over. Repeaters are not offered.

- **New address of the box**: ⋮ on the entry → **Reconfigure**. Address, port and TLS can be changed, the login stays. A different box is refused.
- **New password**: Home Assistant shows "Re-authenticate"; follow the notice. It appears only once the box has refused the login three times in a row.

## Update

Update through HACS and restart Home Assistant. Entity ids do not change.

**From 1.20.0 or older with a ring buffer set up:** make a backup first and note the ring buffer values of the options. At the first start they move into the storage of the integration and are no longer in the options; going back to the old version loses them. Check them after the start in the panel under Box › Capture, see [Coming from 1.20.0](#coming-from-1200).

## Removal

1. Remove automations, dashboards and blueprints that use entities of the integration.
2. **Settings → Devices & services → FRITZ!Box Cockpit → ⋮ → Delete.** The devices and entities of the entry are removed with it.
3. In HACS: **FRITZ!Box Cockpit → ⋮ → Remove**, then restart Home Assistant. With a manual installation delete the folder `custom_components/fritzbox_network`.
4. Optional: delete the folder `/config/fritzbox_captures` (packet captures) and, on the FRITZ!Box, the user you created for the integration.

## Options

**Settings → Devices & services → FRITZ!Box Cockpit → Configure**

The fields are grouped into five sections, of which only the first is open: **Polling and presence**, **Devices in Home Assistant**, **Device filter**, **Notices** and **Switches and repeaters**.

| Option | Default | Meaning |
|--------|---------|---------|
| Polling interval | 30 s (15–300) | How often the box is asked. The devices come from two requests (host list, mesh); on top come a few for the box itself (such as internet, guest Wi-Fi, VPN) and rarer ones. After repeated failures the interval doubles, up to 5 minutes. |
| Consider home for | 30 s (0–900) | How long a device still counts as home after going offline. |
| Create presence entities (device trackers) | on | Off: no device tracker per device, and the existing ones are removed (the counterpart of "device tracking" of the core integration). The other entities of a device, the panel and the event for new devices stay. |
| Take over device names from the FRITZ!Box | on | The name from the box becomes the device name. Names you set yourself in Home Assistant are never overwritten. |
| Do not create devices for offline hosts | off | The box remembers every device it ever saw. With this option a device is created only when it comes online. Existing devices stay. |
| Show the vendor of a device | off | The vendor comes from the MAC address, from a list that ships with Home Assistant; nothing is sent anywhere. It shows as the manufacturer of the device and in the new device event (`vendor`); the side panel shows the vendor without this option too. Private (randomized) addresses have none. Turning it off does not remove a manufacturer already entered. |
| Wake on LAN also for Wi-Fi devices | off | Without it the **Wake on LAN** button and the **Automatic Wake on LAN** switch exist only for devices not known to be on Wi-Fi: a Wi-Fi device in standby mostly does not hear the signal. Turning it off does not remove what was created. |
| Notify about devices offline for long | off | A repair lists the devices that have been offline longer than the days below and offers to hide them. Nothing is hidden without your choice. Devices without a time on record are left out. Checked every hour, the first time a minute after the start. Dismiss the repair and it stays quiet. |
| Days offline before a device counts as gone | 30 (7–365) | Only used with the option above. |
| Warn when the DSL noise margin stays below | 10 dB (0–60) | A repair reports a margin that stays below it for more than an hour; the note and the colored dot in the panel use the same threshold. 0 turns all of it off. DSL only. |
| Ignore devices in the guest network | off | Guest network devices are not created (existing ones are removed). |
| Ignore devices with a private MAC address | off | Devices with a random ("private") MAC are not created (existing ones are removed). |
| Device filter | all devices | All, only the selected, or all except the selected devices. |
| Hidden devices | empty | Devices deleted by hand. Deselect one to show it again. |
| Create switches for | all | The areas whose entities change something: devices (internet access, priority, Wake on LAN), Wi-Fi networks (box, repeaters, guest network and QR code), port forwardings, WireGuard connections, static routes. An area you turn off gets no switches, and the ones it had are removed when the entry reloads. Needs the right "FRITZ!Box settings". |
| Repeaters to control | none | Repeaters of the mesh that you operate from here, see [controlling repeaters](#controlling-repeaters). |

The box itself and its **repeaters** are never filtered.

## Entities

### Per network device

| Platform | Entity | Default | Note |
|----------|--------|---------|------|
| Device tracker | (device name) | on | Presence; attributes `ip`, `mac`, `host_name`, `interface_type`, `model`, `guest`, `vpn`, `mac_list` |
| Sensor | IP address | on | |
| Sensor | Connection | on | `lan` or `wlan` |
| Sensor | Access point | on | Name of the box or repeater the device is connected to |
| Sensor | Online since | on | Timestamp of going online; unknown while the device is offline. Changes only when going online and survives a restart |
| Sensor | Last online | on | Timestamp of the last poll that saw the device; unknown while it is online. Changes only when going offline and survives a restart |
| Sensor | Address assignment | on | Diagnostic: “Always the same” or “Handed out”. Created once the box has told; not for guest devices |
| Sensor | Vendor | on | Diagnostic; from the MAC address, whatever the vendor option says. Only when the list knows one |
| Switch | Internet access | on | On = may use the internet. Only with the right "FRITZ!Box settings" and only for devices with an IPv4 address. The box sometimes reports the change only after about a minute; the switch shows it at once until then. While a [timed block](#side-panel) runs, the attribute `blocked_until` gives its end. |
| Switch | Automatic Wake on LAN | off | On = the box wakes the device itself when something from the network wants to reach it. Not for devices known to be on Wi-Fi (unless the option **Wake on LAN also for Wi-Fi devices** is on). The setting is not in the host list: every enabled switch asks the box on its own every 10 minutes, one after the other. The action is not verified against every firmware yet |
| Switch | Priority | off | On = the router prefers the device when the line is busy. Only with the right. Set by IPv4 address like the internet access. The names of the action's arguments are read from the description the box gives, the action itself is not verified against every firmware yet |
| Select | Access profile | off | The access profile of the box the device is in, for example "Kids". Only with the right and when the box lists profiles. Set by IPv4 address like the internet access; the profile names are read from the box every 20th poll. The box layout of the list is not verified against every firmware yet. Choosing here yourself ends a [profile for a while](#side-panel) |
| Button | Refresh | on | On the box device: polls the box now instead of at the next interval |
| Button | Wake on LAN | off | Only with the right; not for devices known to be on Wi-Fi (unless the option is on) |
| Binary sensor | Guest network | on for guest devices only | Diagnostic |
| Sensor | Signal strength | off | in dBm, Wi-Fi devices only; how the access point sees the device |
| Sensor | Link rate download / upload | off | in Mbit/s, from the device's point of view |
| Sensor | WAN bytes received / sent | off | internet traffic the box counts for the device, in GB. A fallen counter (for example after a restart of the box) starts anew. Diagnostic; created once the box counts for the device |
| Sensor | Wi-Fi band | off | 2.4 / 5 / 6 GHz |
| Sensor | Network name (SSID) | off | |

Signal strength, link rate, band and SSID come from the mesh data of the box, without an extra request. They are created only for devices the box knows a connection for, and are diagnostic entities.

### Box and repeaters

The FRITZ!Box and every repeater are devices of their own with model and firmware. Each has the sensor **Connected devices** (the number of devices connected to that access point). A repeater is also its entry in the host list, so it is a single device. Every repeater also has the binary sensor **Mesh connection** (off when the box no longer lists it in its mesh; after 10 minutes a repair says so too) and the sensor **Uplink** (what it hangs on; attributes for kind, band, signal and rates), both on by default. What a repeater chosen for control gets in addition is under [controlling repeaters](#controlling-repeaters).

The FRITZ!Box device also counts the devices of your network (after the filters): **Devices online**, **Devices offline** and **Devices total**. Online follows the presence of the device trackers, including the consider-home time.

The box and every repeater also have diagnostic sensors for each of their Wi-Fi bands, off by default: **Channel**, **Channel utilization** (in percent, as the box reports it) and **Noise** (in dBm). They answer "why is the Wi-Fi bad tonight": a busy channel or a high noise level at the access point the device sits on. The guest network shares the radio and is not listed twice. They come from the mesh data that is polled anyway, so they cost no extra request.

The box also has an **Update** entity "Firmware": it shows the running version and a newer one when the box offers it (with a link to what is new). The integration asks about once an hour; With the right "FRITZ!Box settings" the entity also has the **Install** button: the box installs the offered firmware, restarts and is out of reach for a few minutes. The panel names the new version in the notes on the network. If the model says nothing about it, there is no entity. Repeaters have no display of their own, the box only says something about itself.

If the box has a guest network, there is a **Guest Wi-Fi** switch on the device of the box when the user may change settings. It shows the state from the box (also when you change it there) and switches the guest network on and off, for example by automation at night. The integration finds the guest network by the type "guest" the box reports for the access point (`X_AVM-DE_GetWLANExtInfo`).

With the same right every other Wi-Fi network has a switch on the device of the box, one per band: **Wi-Fi 2.4 GHz (network name)** and **Wi-Fi 5 GHz (network name)**, and 6 GHz on boxes that have it. They are on by default, show the state from the box and have the attributes `ssid`, `bssid` and `standard`. The box says which network is on which band; the number of the service does not matter. The state is read every 10 updates, shown at once after a switch and read at every update until the box confirms it. **Careful:** if you switch off the Wi-Fi that Home Assistant uses to reach the box, you lock yourself out. Whether the box passes a switch on to the repeaters has not been checked.

The **Guest Wi-Fi QR code** entity (an image) shows the code a phone scans to join the guest network. It is off by default **because the picture contains the password**: whoever may see the entity can join the guest network. The code is made when the entity is added, then hourly and at once after a new password from the action; for an open network no password is asked for. The image needs the library `segno`, which Home Assistant installs itself.

The box also has sensors for its **internet connection** once it reports one: the connection state (binary sensor "Internet connection") and the **throughput** for download and upload in Mbit/s, both on by default so the history in Home Assistant is there from the start. The throughput is worked out from the byte counters of the box between two updates. Off by default are the connection time, the external IPv4 and IPv6 address and, on DSL, line rate, noise margin, attenuation and FEC and CRC errors, each for download and upload. They let you build automations ("the address changed", "noise margin below 8 dB") and look at the course over days. They cost no extra request, the values come from the read behind the internet page. If "Transmit status information over UPnP" is switched off in the box, Home Assistant shows a notice under **Repairs**; the integration goes on, but internet values may be missing.

More values of the box, without an extra request unless noted:

| Entity | Default | Note |
|---|---|---|
| Sensor **Last restart** | on | when the box last started; the setup reads the uptime along, then hourly and after an outage |
| Sensor **Mesh nodes** | on | number of access points in the mesh, the box included; attributes `repeaters` and `lost_repeaters` |
| Sensor **DHCP range in use** | on | in percent: devices with an address in the range the box hands out; the range is read about once an hour, without it there is no entity |
| Sensors **Internet data received / sent** | off | byte counters since the box started |
| Sensors **Line rate download / upload** | off | only on cable, fibre and mobile; DSL has its own values |
| Sensors **Link rate (as reported by the box)** download / upload | off | the maximum rate of the link the box reports (layer 1), on DSL too; there it lies between the sync rate and the attainable rate and moves without a new sync. The counterpart of the core sensor "Max connection download throughput" |
| Sensor **Internet connected since** | off | the time the connection was set up; the counterpart of the connection uptime of the core integration. It stays the same between polls and changes only with a new connection |
| Sensors **DSL attainable rate download / upload** | off | the rate the DSL line could reach |
| Binary sensor **Line** | off | whether the WAN port has a signal; a connection that drops makes it read at once |
| Sensor **CPU temperature** | off | from the web interface of the box; one web request every 10 updates, **only while the entity is on**; boxes without the sensor get no entity |
| Sensors **CPU load** and **RAM use** | off | in percent, from the "energy monitor" page of the box (one request for both); once at setup, then every 10 updates, **only while one of the two is on**; boxes without these values get no entities |
| Buttons **Restart box** and **Reconnect to the internet** | off | need the right "FRITZ!Box settings"; a button does not ask, the panel does |
| Button **Clean up offline devices** | off | hides the devices offline longer than set in the options; does not ask |

**LED display.** With the right "FRITZ!Box settings" the box has the switch **LED display** and the number **LED brightness** (step 1 to 3: 20, 50 and 100 %; only where the box can dim). Both are **off** by default: enable them on the box device. The panel works without them, on the **Box** page in the **Buttons and LEDs** card. The box has no documented interface for this; the integration sets what System › Buttons and LEDs › LED display sets and reads it back. A change made there shows up to 10 updates later. Tried on a FRITZ!Box 7590 AX. Off at night, on in the morning:

```yaml
triggers:
  - trigger: time
    at: "22:00:00"
    id: "turn_off"
  - trigger: time
    at: "07:00:00"
    id: "turn_on"
actions:
  - action: "switch.{{ trigger.id }}"
    target:
      entity_id: switch.fritz_box_7590_ax_led_display # your entity
```

**Switching port forwardings.** With the right "FRITZ!Box settings" every port forwarding of the box has a switch `switch.fritz_network_port_<protocol>_<port>`, **off** by default because switching one on opens a port to the internet. The box has no action of its own for this: the integration enters the forwarding again with the same protocol and port and the other state, after reading the entry afresh. The forwardings are read only while at least one switch is on, every 10 updates. Forwardings a device opened by UPnP are in the list too; the device may enter them again. If a forwarding disappears from the box its switch becomes unavailable. IPv6 forwardings (firewall) are not switched.

**Button lock and WPS.** With the same right the box has the switch **Button lock** (it locks the buttons on the box, as System › Buttons and LEDs › Button lock) and the button **Start WPS**: for two minutes, a device on which the WPS button is pressed joins the Wi-Fi without the password. Both are **off** by default; the button entity does not ask, so do not put it where someone presses it by accident. The panel does both without them on the **Box** page: WPS is in the **Actions** card, asks first, shows while it runs and can be cancelled; the button lock is in **Buttons and LEDs**. Checked on a FRITZ!Box 7590 AX.

**WireGuard (VPN).** If the box has WireGuard connections, each one gets a binary sensor "VPN <name>": on while the tunnel stands, with the attributes `kind` (`device` or `site` for a link between two networks), `enabled`, `connected_since` and `remote_network`. A new connection set up on the box appears by itself. Besides the binary sensor, each connection has a **status** sensor (connected, on but not connected, off) and a **connected since** sensor; a diagnostic **identifier** sensor (the place of the connection in the box's list) is off until you enable it. The entities know a connection by its **name**: the box numbers its connections by place, so deleting one moves the others up, and the name keeps each entity on its own connection. If you rename a connection on the box, you get a new entity and the old one stays unavailable (remove it by hand); if two connections have the same name, the identifier is added to the key. The dashboard shows the same with switches in the [VPN card](#vpn-card), and the side panel then has a **VPN** tab (`#/vpn`) with the connections, their state (connected, on but not connected, off) and the devices that come into the home network by VPN. The data comes from the web interface of the box, so it needs the same account as the other web reads. The box tells no data volume and no last contact for a tunnel; for the traffic, record the WireGuard interface under Box › Capture. The private key and the pre-shared keys that the same page of the box carries are never read. Each connection also has a switch "VPN <name> enabled" (and the VPN tab a button), if the account may change settings. Switching off ends the tunnel; the integration reads the connection back and reports an error if the box did not take the change.

The box device also has three diagnostic sensors, off by default: **Last update** (the last successful poll), **Failed polls** (how many polls in a row failed) and **Mesh status** (whether the mesh topology came with the last poll). They stay available while the box cannot be reached.

**Static routes.** With the right "FRITZ!Box settings", each static IPv4 route of the box (Home network > Network > Network settings > IPv4 routes) has a switch "Route <network>", for example `10.8.0.0/24`. It is on while the route is switched on and has the attributes `network`, `gateway`, `gateway_device`, `gateway_online`, `interface` and `metric`. The box lists only the routes entered by hand, not those it sets up itself. The routes are not read with every poll but every 10th (about every 5 minutes at 30 seconds) and at once after each switch, add or delete in the panel or by the switch; what someone changes in the box therefore shows up with a delay of up to 5 minutes. A new route gets its switch at the next read. A switch whose route the box no longer lists in two reads in a row is removed; until then it is unavailable. If three reads in a row fail, the switches turn unavailable. Switching reads the routes back and reports an error if the box did not take the change. Adding and deleting are done in the panel under Network > Routes; the [routes card](#routes-card) shows the routes on the dashboard and switches them.

### Ring buffer entities

For the [ring buffer](#ring-buffer) the device of the box has these entities, all on by default. Every [controlled repeater](#controlling-repeaters) has the same set on its device; only the sensors are on from the start there.

| Platform | Entity | On a repeater | Note |
|---|---|---|---|
| Switch | Ring buffer | off | starts and ends it; one that is on comes back after a reload and a restart |
| Button | Save ring buffer | off | saves without ending; reports an error when nothing runs |
| Switch | Ring buffer: save on reload and stop | on the box only | on: for all buffers, also a checkbox in the panel |
| Select | Ring buffer interface | off | name with id, in the language of Home Assistant; the id is in the attribute `interface`. Counts from the next start, like the three settings below |
| Number | Ring buffer duration | off | 1 to 30 minutes |
| Number | Ring buffer size limit | off | 1 to 500 MB |
| Text | Ring buffer packet filter | off | at most 255 characters; a longer one from the panel is left alone |
| Binary sensor | Ring buffer running | on | diagnostic; the attributes tell the start, the settings, what it holds and errors |
| Binary sensor | Ring buffer problem | on | diagnostic; attributes `reason` and `error` |
| Sensor | Last ring buffer save | on | diagnostic; timestamp with file, cause, trigger, size and packets |

The reasons of the problem sensor are under [when something is wrong](#when-something-is-wrong). Entity ids on the box:

| Name | Entity of the box |
|---|---|
| Ring buffer | `switch.fritz_network_ring_buffer` |
| Save ring buffer | `button.fritz_network_ring_save` |
| Ring buffer interface | `select.fritz_network_ring_interface` |
| Ring buffer: save on reload and stop | `switch.fritz_network_ring_save_on_end` |
| Ring buffer duration | `number.fritz_network_ring_minutes` |
| Ring buffer size limit | `number.fritz_network_ring_size` |
| Ring buffer packet filter | `text.fritz_network_ring_filter` |
| Ring buffer running | `binary_sensor.fritz_network_ring_running` |
| Ring buffer problem | `binary_sensor.fritz_network_ring_problem` |
| Last ring buffer save | `sensor.fritz_network_ring_last_save` |

On repeaters the ids are `…fritz_<MAC>_ring_…`; switch, button and settings are disabled at first there, the sensors enabled.

| Sensor | Attributes |
|---|---|
| Ring buffer running | Started by, Running since, Interface, Minutes, Size limit (MB), Packet filter, Device, Held (s), Held (MB), Error (what is held is renewed every minute, not kept in the history) |
| Last ring buffer save | File, Cause, Trigger, Size, Packets |
| Ring buffer problem | Reason, Error |

### Actions

With several boxes, `config_entry_id` (the field "Box" in the editor) names the one meant by `capture`, `ring_save`, `set_route`, `set_guest_wifi_password` and `enable_guest_wifi`; where more than one fits, the action reports an error instead of choosing. The FRITZ!Box device as the target of `capture` records all traffic of that box.

`set_name` and `wake_on_lan` need the right "FRITZ!Box settings" and take a device, an entity or an area as the target. `capture` needs access to the web interface of the box (it is tested with the right "FRITZ!Box settings") and takes a device as the target only if the recording is to be narrowed to it.

| Action | What it does |
|--------|--------------|
| `fritzbox_network.set_name` | Renames the device in the FRITZ!Box itself (`name`). The name in Home Assistant follows if names are taken over; entity ids never change. Refused for devices whose name the box does not let change. |
| `fritzbox_network.wake_on_lan` | Sends the Wake on LAN signal of the box to the device, without the (off by default) button. |
| `fritzbox_network.block_internet` | [Blocks devices from the internet for a while](#side-panel); the access comes back on its own. The target is devices, entities, areas or labels of this integration, plus exactly one of `duration` or `until` (the end; without a time zone it is that of Home Assistant), 7 days at most. Needs the right "FRITZ!Box settings"; for administrators and automations only. Devices that are already blocked are left as they are; if every target is already blocked, the action reports an error. |
| `fritzbox_network.set_temporary_access_profile` | Gives devices another [access profile](#side-panel) for a while; the previous one comes back on its own. The target is as for `block_internet`, plus `profile` (the name as the "Access profile" selection shows it) and exactly one of `duration` or `until` (without a time zone it is that of Home Assistant), 7 days at most. Needs the right "FRITZ!Box settings"; for administrators and automations only. Answers on request (`return_response`) with `pending`, see below. |
| `fritzbox_network.enable_guest_wifi` | Switches the guest Wi-Fi on and off again at the end: `duration` or `until`, at most 7 days. A guest Wi-Fi that is on without an end is left alone (error). A second call sets the end anew. |
| `fritzbox_network.set_route` | Switches a static IPv4 route of the box on or off (`network`, for example `10.8.0.0/24`, and `enabled`). Needs the right "FRITZ!Box settings" and no target; the box is asked afterwards whether the route has the state, and the action reports an error if not. The panel shows the routes under Network › Routes; they are added and deleted in the panel (the input is checked, deleting asks first). |
| `fritzbox_network.set_guest_wifi_password` | Sets the password of the guest Wi-Fi: `password` (8 to 63 characters) or, without one, a random password of `length` characters (8 to 63, default 12). Answers with the password (`return_response`). Needs the right "FRITZ!Box settings". The integration does not write the password to the log; with debug logging on for `fritzconnection` the request to the box shows there, and a password you give is in traces and the event log. |
| `fritzbox_network.capture` | Starts a packet capture in the background: `interface` (name of the interface in the box, preset `1-lan`; the panel lists them under Box › Capture), `duration` in seconds (5 to 600) and `size` in MB, optionally a packet filter in `filter`. With a device as the target only its traffic is kept. Fails if a capture is already running. The file appears in the panel under Box › Capture. |
| `fritzbox_network.ring_save` | Keeps what a ring buffer holds; it goes on recording. Without a target the one of the box, with `all` every running one; as a target also the device of a repeater or one of its ring buffer entities. `delay` (0 to 1790 seconds) records on first; a second call during the wait adds nothing. Fails when none runs. |
| `fritzbox_network.remove_unavailable_vpn` | Removes the entities of WireGuard connections that no longer exist on the box (deleted or renamed ones). Does nothing while the box tells no list of connections. |

Example: block the tablet for one hour.

```yaml
action: fritzbox_network.block_internet
target:
  entity_id: switch.tablet_internet_access
data:
  duration:
    hours: 1
```

Instead of `duration` you can give an end, for example `until: "2027-01-15 07:00:00"`. To allow the access again use the "Internet access" switch; there is no action of its own for that. A new call replaces the earlier end.

Example: put the tablet on the profile "Kids" for two hours.

```yaml
action: fritzbox_network.set_temporary_access_profile
target:
  entity_id: select.tablet_access_profile
data:
  profile: Kids
  duration:
    hours: 2
```

While a time is running, a new call replaces profile and end; the profile remembered stays the one from before the first time. Naming exactly that previous profile goes back at once. If the box cannot be written then, that is no error: the integration tries again after every successful poll, and the answer names those devices as `pending` (for example `{"pending": ["Tablet"]}`, otherwise `{"pending": []}`). With several devices, a failure of one does not stop the others; the error message names those that failed. A device that has the profile already, with no time running, counts as failed.

### Events

When a device is renamed in the box, Home Assistant fires the event `fritzbox_network_device_renamed` with `mac`, `old_name` and `new_name`.

When the box lists a device it did not list before, Home Assistant fires the event `fritzbox_network_new_device` with `mac`, `name`, `ip` and `vendor` (empty unless the vendor option is on). Use it to be notified about new devices in your network. What the box lists at startup fires no event, so devices that joined while Home Assistant was down are not announced (the [side panel](#side-panel) still shows them as new), and neither are devices a filter excludes.

When a device moves to another access point (the box or a repeater), Home Assistant fires `fritzbox_network_device_roamed` with `mac`, `name`, `old_ap`, `old_ap_mac`, `new_ap`, `new_ap_mac`, `link_type`, `band` and `signal_dbm`. The new access point has to show in two polls in a row, so a device that flaps between two does not fire on every poll; with the default interval a very short visit is missed. Seeing a device for the first time is not roaming. Use it for presence by room: the access point of a repeater tells where in the house a phone is.

The internet connection fires `fritzbox_network_internet_disconnected` when the box loses it, `fritzbox_network_internet_reconnected` when it is set up again (also when the box reconnected between two polls, which the online time shows) and `fritzbox_network_internet_ip_changed` with `old_ip` and `new_ip` when the external IPv4 address changes. They also show in the logbook, without the addresses. The first reading after Home Assistant starts fires nothing.

The events for renaming, new devices and roaming also show in the **Logbook** (for example "phone moved from FRITZ!Repeater to FRITZ!Box") and in the history of the device's tracker. To see the raw data, listen to the event name under **Tools → Events**.

## Names and entity ids

The entity id is created once, when the device is added, from the MAC address without colons:

- Tracker: `device_tracker.fritz_3c2af4a1b2c3`
- other entities: `<platform>.fritz_3c2af4a1b2c3_<key>`, e.g. `sensor.fritz_3c2af4a1b2c3_ip_address`, `switch.fritz_3c2af4a1b2c3_internet_access`

After that Home Assistant never changes them by itself. The **name**, on the other hand, follows the box: the name in the FRITZ!Box (display name, else host name, else `fritz_<MAC>`) becomes the device name, and the entities show it. A name you set on the device in Home Assistant takes precedence and is never overwritten.

A laptop on LAN and WLAN has two MAC addresses and appears twice in the box. It is therefore two devices here.

## Deleting and hiding devices

**Delete device** on the device in Home Assistant works for every device that is **not online right now**. The deleted device goes on the list of hidden devices, because the box keeps offline devices forever and would otherwise bring it back with the next poll. The box, repeaters and devices that are online are refused.

**Delete device** in Home Assistant only affects Home Assistant; the device stays in the box. To remove it there too, remove it in the side panel and choose **Also delete in the FRITZ!Box** (see [side panel](#side-panel)), or delete it in the box with the trash icon under **Home Network → Network → Network Connections**.

When a filter in the options excludes a device, its device and entities are removed with the next poll. They come back when the filter includes them again.

## Topology card

The integration ships five dashboard cards, the topology card and four more: [Wi-Fi](#wi-fi-card), [devices](#devices-card), [VPN](#vpn-card) and [routes](#routes-card). The topology card shows at a glance who hangs on which access point: the box and every repeater as a group, the devices below with an online dot, Wi-Fi or LAN and signal. Online devices come first. Search, filters, details and actions live in the [side panel](#side-panel): a tap on a device opens its page there, a tap on the heading opens the overview.

Add it in the dashboard editor under **Add card → FRITZ!Box Cockpit topology**, or in YAML:

```yaml
type: custom:fritzbox-network-topology-card
title: Network
```

| Option | Meaning |
|--------|---------|
| `title` | Heading of the card |
| `entry_id` | Only needed with more than one box: the id of the config entry |
| `collapsed` | `true`: the access points start collapsed (default `false`) |
| `max_height` | Maximum height of the list in pixels, it scrolls beyond that; 0 or empty: no limit |
| `weak_threshold` | Weak signal at this value in dBm or below (−100 to −40, default −75) |

All options are also in the visual editor of the card. The options `default_filter`, `compact`, `hide_vendor`, `hide_rate`, `hide_signal`, `hide_radio` and `tap_action` of an earlier version are gone; existing cards still load, the values are ignored.

A device is on a weak link when it is online, on Wi-Fi and its signal is −75 dBm or weaker (adjustable with `weak_threshold`); the card marks it with a warning icon that shows the dBm value. Cable devices are never weak. The rate does not count: many devices run slowly on purpose when idle. The numbers next to an access point are shown / total; as the card neither searches nor filters, both are the same. Devices the box does not assign to an access point are listed at the end. Without a mesh topology there are no access points and all devices sit in that group. Channel and load of the radios are in the [Wi-Fi card](#wi-fi-card), actions like block internet in the [devices card](#devices-card).

The card needs an administrator account because it shows MAC and IP addresses. It loads automatically, a hard refresh of the browser after the update brings the new version.

### Wi-Fi card

<p align="center"><img src="../screenshots-en/radio-light.png" alt="Wi-Fi card" width="45%"></p>

The Wi-Fi card shows, per access point and band, the channel, the load as a bar (in the warning color from 70 %), the noise and the number of devices that are online on that band right now. It shows which radio is overloaded or sits on a noisy channel. The data come from the mesh topology of the box; you do not have to enable the radio sensors.

```yaml
type: custom:fritzbox-network-radio-card
```

| Option | Meaning |
|--------|---------|
| `title` | Heading of the card |
| `entry_id` | Only needed with more than one box: the id of the config entry |
| `hide_noise` | Hide the noise (default `false`) |
| `hide_clients` | Hide the number of devices (default `false`) |

The box does not report load and noise for every band; missing values stay empty. Without a mesh topology the card says that the box reports no radio data. On narrow cards (up to 400 px) the noise is left out.

### Devices card

<p align="center"><img src="../screenshots-en/devices-light.png" alt="Devices card" width="45%"></p>

The devices card shows chosen devices with status, access point, link rate and signal, and the actions **block or allow internet**, priority and Wake on LAN. With two or more devices that have an internet switch there is one more button that blocks them all at once (when all may go online) or allows them (otherwise the blocked ones). The actions are the same switches and buttons as on the device and need the same "FRITZ!Box settings" permission; an action only shows when its entity exists and is enabled.

```yaml
type: custom:fritzbox-network-device-card
title: Kids
entities:
  - device_tracker.fritz_3c2af4a1b2c3
  - device_tracker.fritz_3c2af4a1b2c4
```

| Option | Meaning |
|--------|---------|
| `entities` | The device trackers of the devices, in the order of the card. A picker in the editor. A device that no longer exists shows as "Unknown device" |
| `title` | Heading of the card |
| `label` | A group (label): also shows every device of that group, also ones added later |
| `entry_id` | Only needed with more than one box |
| `hide_rate`, `hide_signal` | Hide the rate or the signal (default `false`) |

A tap on the name opens the more-info dialog of Home Assistant for the device tracker. On narrow cards (up to 400 px) the rate and the name of the access point are left out. All cards need an administrator account like the topology card and load themselves.

### VPN card

<p align="center"><img src="../screenshots-en/vpncard-light.png" alt="VPN card" width="45%"></p>

The VPN card shows the WireGuard connections of the box, split into devices and links between sites, with state (Connected, Ready, Off), duration and a switch for each connection. Below are the devices that are in the home network from outside. The switch only shows for connections that can be changed and needs the "FRITZ!Box settings" permission. Switching off ends the tunnel. A link at the bottom leads to the VPN page in the side panel.

```yaml
type: custom:fritzbox-network-vpn-card
title: VPN
```

| Option | Meaning |
|--------|---------|
| `title` | Heading of the card |
| `entry_id` | Only needed with more than one box |
| `show_remote` | Show the "From outside in the home network" block (default `true`) |
| `only_active` | Hide connections that are switched off (default `false`) |

### Routes card

<p align="center"><img src="../screenshots-en/routescard-light.png" alt="Routes card" width="45%"></p>

The routes card shows the static routes of the box as "target → gateway" with the device of the gateway, its state, the metric and a switch for each route. If an enabled route points to a gateway that is offline, a notice shows at the top. The routes are read from the box once when the card is shown. Adding and deleting stay in the side panel; a link leads there.

```yaml
type: custom:fritzbox-network-routes-card
```

| Option | Meaning |
|--------|---------|
| `title` | Heading of the card |
| `entry_id` | Only needed with more than one box |

## Side panel

The integration adds a **FRITZ!Box** entry to the sidebar; it opens the panel "FRITZ!Box Cockpit". It shows the whole network and the box and is only visible to administrators. The devices come over the same connection as for the dashboard cards, without an extra query; some pages (such as Box, Wi-Fi, Routes, Port forwarding and Event log) ask the box themselves when opened. When the box stops answering, the header says "No answer since …" with the time of the last answer; the values shown are that old.

**Overview.** The panel starts on the **Overview** (`#/` or `#/overview`), the first tab. At the top are tiles for **Internet** (download now, connected since), **Devices** (online of all, new and blocked ones), **Wi-Fi** (devices on Wi-Fi and the verdict of the Wi-Fi check), **Box** (running for, CPU load and temperature once read) and, when FRITZ!Box Telefon is found, **Phone** (calls today, missed ones, new messages, numbers that are not registered); each tile opens its page, many show the course as a small line or bar. Below, **What stands out** gathers in one list what the single pages report: the notes on the connection, a box that is restarting or does not answer afterwards, radios and mesh, a new firmware, routes that lead nowhere, open port forwardings, new devices and devices offline for long, and from the phone missed calls, new messages and numbers that are not registered. Each row gives the text of its page and a link there; when nothing stands out it says "All is well". Under **Last 24 hours** are the events of the internet connection, new devices, a restart of the box and numbers that registered or unregistered; the card **Data volume** names the five devices that moved the most (day, week, month). The **Quick actions** are **Check the connection** (opens the connection test and runs it), **Read the devices again** (asks the box at once), **Reconnect** and **Restart the box** (both ask first and need the right to change settings) and, when the box has a guest network, a **Guest Wi-Fi** switch. For the box, Wi-Fi, the routes and the port forwardings the overview reads the same data as their pages, when it opens at most every 5 minutes, at once with **Read the devices again**.

**Ring buffers in the overview.** When a ring buffer of the box or of a repeater needs a look (it gets nothing, the login is refused, it ended, a save failed, or a trigger is set while none runs), it is listed under **What stands out** and the **Box** tab carries an orange dot. **Last 24 hours** names the last save of each device with its trigger, and failed saves and refused packet filters. While all is well, the **Box** tab carries a blue ring and the **Box** tile says that ring buffers run. While a single capture runs, the **Box** tab carries a pulsing red dot and the overview shows it first with the time left; afterwards it is listed under **Last 24 hours**.

**Search and commands.** `Ctrl`+`K` (`⌘`+`K` on a Mac) or the magnifier in the header opens a search over everything: **Devices** (name, IP, MAC, hostname, vendor and former IPv4 addresses), **Pages** (the sub-pages and the settings too, in German and English) and **Actions** (check the connection, reconnect the internet, restart the box, capture, guest access for a while, LED display, WPS, button lock, appearance; for the best device match "Capture the traffic of …"). `↑` `↓` select, `Enter` opens, `Tab` jumps to the next group, `Esc` closes and gives the focus back. On narrow screens the search fills the whole screen. The `/` key still jumps into the search of the device list.

**Links with a choice.** An address can say what its page should show chosen: `#/device/<MAC>` opens a device (the MAC with colons too), `#/capture?mac=<MAC>` the capture with the device chosen, `#/net?filter=new` the device list with a filter (`online`, `offline`, `wlan`, `lan`, `guest`, `private`, `blocked`, `weak`, `new`, `stale`, `unassigned`, `update`) and `#/net?q=<text>` with a search. The search, the overview and "Record" on the device page use the same addresses.

**Box.** At the top are six tiles: running for, last restart and FRITZ!OS, below them CPU load, CPU temperature and RAM use. Below that, one chart each shows the course of these three values; you read a value with the mouse (on a phone by touching and dragging, with the keyboard by the arrow keys), and a switch picks **day**, **week** or **month**. The box keeps the **day** itself; the panel reads it when the page opens and stores nothing. The box has no **week** or **month**: Home Assistant writes them down **when you switch the recording on next to the switch** (off by default). It asks the box every 5 minutes and keeps the values for a month; there are no values from before it was switched on, the charts stay empty there. The data is in `/config/.storage/fritzbox_network.utilization.<entry>` and goes with the entry. Next to it are **Restart** (asks first) and the **Line** card: whether the line is in sync and the counters since the restart, with a link to Internet › Connection, where line quality, addresses and **Reconnect** are. Above the page you switch between **Status**, **Connection test**, **Event log** and **Capture**.

**Loading and errors.** While a page reads its data it shows a grey placeholder card. Where it cannot read them, a card names the reason and has a **Try again** button that reads exactly that data again; the same applies when the panel itself gets no connection.

**Phone.** If the integration "FRITZ!Box Telefon" (`fritzbox_phone`) is set up, the panel has a **Phone** tab after Box. It only reads that integration's entities and calls its actions: today's numbers, the call list with filters, the answering machine with a player, the phone book (closed by default; open it with a tap on the heading, then filter by All, VIP or With calls, search, call, see how often a contact called, and add, edit and delete contacts; "Add to phone book" on a call can also add the number to an existing contact. Editing, deleting and adding to a contact need a current `fritzbox_phone`), a banner for a call in progress, dialling, blocking and statistics (calls per day, busiest times, talk time, missed rate, top callers). As far as `fritzbox_phone` supplies them, there are also cards for call forwarding (switches, also for a while), your numbers, the phones (change the phone of the dial help, make one ring) and the block list. Without the **call history** of `fritzbox_phone` the statistics reach only as far as the call list there (default 7 days and 50 calls); with the call history switched on they reach further back and offer quarter and year too. The page says how far back the data go. The privacy mode of `fritzbox_phone` applies here too: names and numbers show as dots until you tap a row. When you dial, the phone of the dial help of the box rings first; if `fritzbox_phone` (2.4 or newer) reports the phones, you also choose in the **Call** dialog which one rings. If the serial number of the `fritzbox_phone` entry does not match the chosen box but belongs to another box of the same mesh (say the one with the DECT base), the page marks it “in the mesh”. Otherwise it asks “another box?”; **Hide this note** removes that question in this browser. Without `fritzbox_phone` the tab stays at the top but is a little paler; the bar at the bottom of narrow screens has it only when `fritzbox_phone` is found: its page says whether the integration is missing or only needs to be set up, and links to HACS (add the repository) and to the setup. **Hide tab** hides it in this browser until the integration runs; the page stays reachable at `#/phone` and shows the tab again.

**Network.** The tab has the pages **Devices** (`#/net`), **Wi-Fi** (`#/wlan`), **Addresses** (`#/addresses`) and **Routes** (`#/routes`). At the top of the Devices page, in one row, are the search (name, IP, MAC or vendor; the `/` key jumps into it from every page), a choice each for sorting (name, address, signal, rate, data volume, last online, connection) and grouping (flat, access point, band / LAN, group; flat is preset) and the switch **List | Network map**; on narrow screens the row wraps. The panel remembers sorting, grouping, rows per page and the view you chose last in this browser; the first time it shows the list. Search, filters and groups apply to both views, sorting and grouping only to the list.

Below are the filters: **All**, **Online** and **Offline** as fixed buttons with the number of devices, plus **More ▾**. The menu holds the other filters (Wi-Fi, LAN, Guest, Locally assigned MAC, Blocked, Weak link, New, Long offline, No access point, Firmware update). **Guest** is always there; when "Ignore devices in the guest network" is on, the menu says that such devices are left out. **Locally assigned MAC** shows the devices whose MAC address has a 2, 6, A or E as second character: the vendor did not assign it, on phones it is mostly random (a private address) and can change; the filter appears as soon as there are such devices, or when the option leaves them out. Below them the menu holds the groups, each with a count; filters with no match stay away (except Guest and the chosen one). It works with the arrow keys and Esc, and on a phone it opens as a sheet from the bottom. A filter chosen in the menu stands as a button of its own with ×; a tap on it shows all again. The row wraps when it must and never scrolls sideways. The numbers on the buttons replace the former line "N devices · M online"; only during a search does a note next to them say how many devices are shown ("3 of 15 shown").

Above the search are **notes on the network** when something stands out: a radio at 70 % load or more, a repeater linked by Wi-Fi at −75 dBm or less (all devices behind it share that link), a repeater the box no longer lists in its mesh, and a new firmware. The card is folded to one line: the first note and "+N more"; a tap unfolds all of them. Notes about radios and repeaters lead to the Wi-Fi check with **Details under Wi-Fi**. Without anything unusual the card is missing.

The **list** is, when flat, a table with the columns Device, Address, Connection, Rate / signal, Last 24 h, Volume (7 d) and Last online; the column heads sort, a page shows 25, 50 (preset), 100 or all rows, and columns drop on narrow screens. Grouped by access point, every access point is a card with a summary ("1 Wi-Fi · 3 LAN · min. 52 Mbit/s"), channel, load and noise of its radios and the devices; in the grouped views a pencil renames a device and a bin removes an offline one. Online devices come first; only when sorted by address the online state does not count, and devices without an address come last. The box and the repeaters are access points and are not in the list otherwise: the switch **Show box and repeaters** adds them to the flat list, marked "Box" or "Repeater"; search, filters, counts and sorting then include them. Their rows open no device page. The switch is off at first, and the panel remembers it in this browser.

The button **Columns** chooses what the flat list shows: a tick shows or hides a column, the grip on the left drags it into place, and the arrows ↑/↓ move it by one place (by keyboard too). Escape breaks a drag off. The device name always comes first; MAC address and vendor are off at first and cannot be sorted by. With your own choice no columns drop on narrow screens any more; the list then scrolls sideways. The panel remembers the choice in this browser, and **Restore default** resets it. **Compact** in the same menu shows one line per device: vendor and "Last online" under the name are left out (both exist as columns), and the data volume stands side by side. On a phone the marks "Blocked", "Guest" and "weak" go to a second line when there is no room beside the name.

The **network map** has two views, **Layers** (preset) and **Orbit**; the switch is in the head of the map, and the panel remembers the choice in this browser. In both, colour stands for the kind of link (LAN, Wi-Fi 5 GHz, 6 GHz, 2.4 GHz, unknown), yellow means a weak link and red internet blocked; the legend below the map explains colours and shapes. Every device has an icon for its kind, guessed from name, hostname and vendor (unknown: a chip); on the [device page](#side-panel) you choose another one under **Icon** (administrators only). A tap on a device opens its page. Pointing at or focusing something shows a short info and highlights the way to the internet, for the box and repeaters (which do not open) with channel, load and IP; the arrow keys go from device to device, Esc closes the short info. **Offline devices** are collapsed into a bar below the map, sorted into "Today", "This week" and "Longer ago"; the filter "Offline" and a search unfold it. "Read as list" switches to the list.

**Layers** shows the internet with state, rates and their course at the top, the FRITZ!Box below and the repeaters below that. The line to a repeater is solid for cable, dashed for Wi-Fi and dotted when the box does not say. The devices hang as tiles on one line each for LAN and the Wi-Fi bands; its head names channel, load and count and collapses the group. **Cards | Compact** chooses the size of the tiles (remembered). Devices that search or filter leave out are missing, and the area then says "N hidden by the filter". On a phone the devices stand below each other on a trunk at the left, and a group of 7 devices or more shows 4 and "Show n more".

**Orbit** shows the box and every repeater as a circle with a sector per kind of link; stronger signals stand further in, a cable device is square, and arcs around the middle show the load of the radios. You zoom with the buttons, `Ctrl`/`⌘` + mouse wheel, two fingers or the keys `+` `-` `0` (the keys while the focus is in the orbit) and move by dragging. Search and filters hide nothing here but dim, so the arrangement stays. On narrow screens you choose the access point with tabs; below them are its circle without names and the list of its devices (with a search or filter, the hits of all access points). When the box reports no mesh, Orbit cannot be chosen. Devices without a known access point are under "Not assigned" in both views.

- **New** and **Long offline** (30 days) are only known to Home Assistant. "Long offline" only counts devices whose last time online is known.
- **Ticking off new devices:** A device is new until you tick it off; there is no time limit. On the update that brings this feature and on a new setup, all devices the box then lists count as known. What joins later is new, also if Home Assistant was down at the time. A device you also delete in the FRITZ!Box from the panel is new again when it next connects; if you delete it in the box's own web interface, it stays known. To tick off, the filter "New" has **Known** in every row (on narrow screens just the tick) and **Mark all as known**, and the page of a device has **Known** too; **Undo** in the notice that follows takes the tick back. Only administrators can do this, and nothing changes on the box. Phones with a private MAC address can appear as new again after the address changes. **Last 24 hours** on the overview remains a log, and the [new device event](#events) does not depend on the tick.
- **Blocked** means the box reports no internet access for the device. When it reports nothing, the device does not count as blocked.

**Wi-Fi.** The page switches the radio networks of the box per band (the panel asks before switching off, and for the last network says what you lose) and the guest access. With the guest access are its connected devices, **Change password** (also with a generated one) and the **QR code** with the password, which is only loaded on request. Switching, password and QR code need the right "FRITZ!Box settings". Below follow the Wi-Fi check (see below) and the card **Radio channel and environment**.

**Guest access for a while.** While the guest access is off, **Switch on for …** turns it on for 30 minutes, 1 or 2 hours, until 07:00 tomorrow or until a time. While the time runs, the end and the time left are there, with **+30 min** and **Keep on**. Switching it off earlier (in the panel, in Home Assistant or in the box) ends the timer; switching it on by hand keeps it on. A guest access that is on without an end is given none. **Home Assistant** switches it off, not the box: if Home Assistant is not running at the end, it stays on until it runs again. A failed switch-off is tried again after every poll, and after ten minutes a repair notice appears. Disabling or removing the integration switches it off first; if the box cannot be reached then, a repair notice appears and you switch it off in the box. The action `fritzbox_network.enable_guest_wifi` does the same.

**Radio channel and environment.** The card shows one row per band of the box: the channel, **automatic** or **fixed**, the width, interference the box reports and how many foreign networks overlap yours. The box does not tell the width of foreign networks: each is drawn and counted as 20 MHz wide, so the card says "At least … networks overlap" or "No overlap detected". A band that is switched off says "Wi-Fi off". A tap on the row opens the band: **Channel use** as a chart with the time of the box's last search, the **Networks nearby** with name, channel and signal (the four strongest, **Show all …** shows the rest), the **Load** of the last 10 minutes (sent by the box, and received and foreign traffic) and below it the **Radio channel** to set (see below) or, where that does not work, the reason and the link to the web interface of the FRITZ!Box. The list of networks comes from the last search of the box, which can be days or weeks old; the date is shown when the band is opened. It is read when the Wi-Fi page opens and after every change or search; otherwise open the page again for a new state. While the box is searching by itself, the card waits a moment. It covers the radios of the box, not those of repeaters. The box gives the Wi-Fi environment only to a user with the right "FRITZ!Box settings"; without it the card shows only the channel and whether it is automatic. If a box tells no Wi-Fi environment, the card says so. The names of foreign networks are not stored. Like the whole panel, the card is for administrators only.

**Setting the radio channel.** In an opened band, pick a channel or switch on **Choose automatically** to let the box decide. **Apply** asks first, **Discard** drops the choice. Devices on that band lose the connection for a moment. On channels with a radar check (marked with ○) 5 GHz sends only after about 1 minute, in the weather radar range after up to 10 minutes; the confirmation says so. The card reports success once the box reports the new channel back. If the box does not confirm it, asks for an extra confirmation, or a change or search is already running, the panel says so; every change is sent only once.

**New search.** The button at the top of the card has the box search the Wi-Fi environment anew, after a confirmation. The search briefly interrupts all Wi-Fi connections and takes about a minute. If you are connected over this Wi-Fi, the panel reloads afterwards.

**When nothing is offered.** Setting and searching need the right "FRITZ!Box settings" for the box user of the integration. Neither is offered when

- the box chooses the channel settings fully automatically (choose **Adjust radio channel settings** in the web interface of the box),
- one of the two radio bands is switched off or locked,
- the box works as a repeater or belongs to the mesh of another device,
- the box has only one band, or 6 GHz as well,
- the box tells no Wi-Fi environment.

**Addresses.** The page shows 256 addresses (a /24). At the top stand the network (gateway, mask, DHCP, usage) and for each zone (fixed zone below, DHCP range, fixed zone above) the range, its use and the **Next free** address. Below follow the search, the filters (All, Fixed, Dynamic, Entries, Free, Online, Offline) and three views: the **Map** (in tens, 20 addresses a row, 10 when narrow), **Names** (from 700 px of width: the same map with the device in each tile, rows that are all free folded) and the **List** (divided into the zones; the filter "Free" puts consecutive free addresses into one row). The colour says fixed or dynamic, a filled tile means online, an outline offline; your own entries are dashed and carry an icon, the DHCP range is outlined, an address group underlined. The page opens with the map. From 1000 px of width, **Things to look at** (such as an address used twice, a fixed address inside the DHCP range or a reservation without a device), **Address groups** and the chosen address stand beside the map, the chosen address taking the place of the things to look at and the groups; narrower, the address opens as a popup. **+ Entry** adds an entry of your own. Which addresses are fixed the integration reads from the web interface of the box; if the box does not say, they show as dynamic. An address the box still keeps for a device that has another one now stays free, but has a ring mark, names that device with the last use, and is not offered as the first free address. Addresses the box has given to the **WireGuard** connections of single devices are taken for good and carry a shield: filled while connected, an outline while the connection is down or switched off. Notes, display names, your own entries (Planned, Reserved, Not recorded) and **Address groups** stay in Home Assistant and change nothing in the box. With the right you can change the **DHCP range** of the box (with a preview and a confirmation). **Export and print** gives CSV, JSON and an A4 sheet to print; it is made in the browser. You change the fixed address of a single device on its [device page](#side-panel). If the network of the box is larger than a /24 (for example `255.255.248.0`, /21), **Address block** above the page (buttons for up to eight blocks, a list beyond that) chooses which 256 addresses you see; it opens with the block of the box and names for each block the number of devices and whether the DHCP range or the box lies in it. Map, names, list, hints, entries, groups and export are those of the chosen block, the numbers of the DHCP range count for the whole network, and a new DHCP range is typed as whole addresses. The search also lists hits in the other blocks (a click goes there), and an address used twice in another block is listed under **Things to look at**.

**Routes.** The page shows the static routes with gateway, state and the way of the traffic; with the right you can switch them, add (with a check of the entries) and delete them (with a confirmation), see [box and repeaters](#box-and-repeaters).

**Internet.** In the network map the internet is a button with the state of the connection, the current rates and their course. A tap opens the page `#/internet` (back or Esc returns to the map). The Internet tab has the pages **Connection** (`#/internet`), **Data volume** (`#/volume`), **Port forwarding** (`#/ports`) and, where the box has WireGuard, **VPN** (`#/vpn`). The connection shows:

- **Connection:** connected or disconnected, access type (DSL, cable …), time online, external IPv4, IPv6 prefix, DNS servers and the last error.
- **Load now** as a bar against the line rate, and a course of the last hours. The box does not report the throughput itself: the panel works it out from the byte counters of the box between two updates, so the first rate shows after the second update. The course is kept in the memory of Home Assistant and starts again after a restart.
- **Line quality** (DSL only): line rate and what the line could do, noise margin, attenuation and the errors since synchronisation (FEC, CRC) and a chart of the signal over the frequency for download and upload. The height is relative; gaps are bands the line does not use, dips point at interference on a frequency. If the noise margin falls or the errors rise, the line is the cause, not a device.
- **Notes** at the top of the page when something stands out: no connection, a noise margin below the threshold of the options (preset 10 dB; below 6 dB, or below a lower threshold, as serious; never with 0), five or more new connections in 24 hours and a line that was full in the last measurements.
- **Actions:** **Reconnect** in the card of the connection (the box hangs up and dials in again, usually with a new external IPv4; afterwards the card shows the address before and now) and **Restart** on the Box page. Both interrupt the network and ask first in a dialog; they need the right "FRITZ!Box settings". Both also exist as buttons on the device of the box, off by default; a button does not ask. After a restart the panel shows the data of the box again in a few minutes.
- **Data volume** (a page of its own): today, 7 and 30 days and the month so far, below them the volume per day over the whole width and the devices that used the most; the switch picks day, week, month or year. The tiles name **Download** and **Upload** in words (percent in brackets). Where two devices carry the same name, **LAN** or **WLAN** follows it, in this list too.
- **Port forwardings** (a page of its own): All forwardings of the box, set by hand (read from the page "Port forwardings" of the web interface, also for IPv6 and as a port range) or opened by a device through UPnP, with protocol, port and the device they lead to (a tap opens it). Where the box cannot deliver the page, the card lists only those opened by UPnP and says so. At the top are tiles (open, closed, devices) and filters (All, Open, Closed, IPv6, UPnP); the forwardings are grouped by device, and the same forwarding for IPv4 and IPv6 is one row. Limited ones name their duration, switched-off ones are pale. View only: closing or changing them is done in the box. They are read when you open the page, not at every poll. Look at entries you do not know.
- **Repairs:** If a problem lasts, the integration also reports it under Settings → Repairs (not fixable, they go away by themselves): a noise margin below the threshold of the options (preset 10 dB) for over an hour and five or more new connections in 24 hours.
- **Recent events:** connection lost or set up again and a new external IPv4. The integration notices them itself; the list shows the last 20 and is kept over restarts. They show in the logbook too, without the addresses.
- **Address history:** the former external addresses (IPv4, IPv6, IPv6 prefix) with the time they were in use; kept over restarts. If Dynamic DNS or MyFRITZ is set up in the box, a card names its details.
- **VPN** (a page of its own): the WireGuard connections with switches (see [box and repeaters](#box-and-repeaters)) and **statistics** of when each one stood (day, week, month, year), recorded by the integration.

Which values the box gives depends on the model and the connection; what it does not report is missing on the page. The access type is named (DSL, Ethernet, fibre, cable, mobile), an unknown one as the box writes it. It was developed and tested on a DSL box; on cable, fibre and mobile the page shows the connection, addresses, throughput and the rate of the link, and the line quality section is DSL only. If something is missing on your connection, the diagnostics file helps in an issue (see [privacy and security](#privacy-and-security)). The integration reads two small values more per update for this (status and the counters of the box, which are mostly 64 bit; on a box without that answer it is two separate counters), addresses and line only every ten updates or right after a new connection. If the connection is missing altogether, the node stays a plain word.

**Device.** A tap on a device opens its page (address `#/device/<MAC without colons>`, the back button of the browser works). It takes the place of the list or the map, on every screen width. The button at the top left is named after the view you came from ("List" or "Network map") and takes you back there, with the same filter, the same scroll position and the focus on the device; Esc does the same. With ‹ › or the keys `j` and `k` you page through the devices shown there ("20 / 79"). At the top is the **connection path** (internet → FRITZ!Box → repeater → device, with lines as in the map), below it rate, highest rate, signal and band (the port for LAN). For a new device the "New" chip and the **Known** button are there too. In the master data the MAC and IP address can be copied, and for a device that is online **Open web page** opens its page in a new tab (the address the box names for the device, else `http://<IP>`; not every device has one). When the box reports a firmware update for the device, the chip **Firmware update available** stands at the top, and the filter "Firmware update" lists all such devices; it is not installed from here. Next to the name are **Rename**, **In the network map** (shows the device marked in the map) and **Record** (opens Box › Capture with the device chosen); the rare ones are behind **⋯**: **In Home Assistant**, **Logbook in HA**, **History in HA** and **Remove**. On narrow screens they move under the name. From 900 px wide the controls and the master data stand side by side; the explanations of groups and history are one **Note** under the master data. The actions (those of the **Controls** card work at the box itself and need no entity in Home Assistant):

| Action | Note |
|--------|------|
| Internet access | Switch, without a question: blocking and allowing can be undone at any time |
| Priority | Switch |
| Access profile | Choice among the profiles of the box, when the box supplies profiles |
| Profile for a while | Another access profile for a while, then the previous one, see below |
| Wake on LAN | button **Wake**; only for devices that are offline |
| Fixed IPv4 address | **Set …**, **Change …** and **Remove**; asks first. The address must lie in the home network and must not be listed for another device; afterwards it is read back from the box. After a change of address the device keeps the old one until it asks again, for example after reconnecting. Not for the box, repeaters and guests. It uses the web interface of the box; the request was recorded on a 7590 AX with FRITZ!OS 8.25, other versions may differ If the box refuses an address because it has it for another device, the panel names that device. Older addresses the box keeps beside the present one stand in the master data as **Other addresses**; the panel cannot delete them, do that in the FRITZ!Box under **Home Network → Network → Network Connections**. |
| Rename | Dialog; calls the `set_name` action and needs the device tracker for it |
| In Home Assistant | opens the device in the settings |

The controls are off and say why when the box user lacks the "FRITZ!Box settings" right or the device has no IPv4 address (Wake on LAN needs none). Entities that are switched off in Home Assistant you turn on in the **In Home Assistant** card. With more than one box you pick the box at the top right.

**Blocking the internet for a while.** A device or a group has no internet for a chosen time and is free again on its own afterwards. This needs the right "FRITZ!Box settings" and a device with an IPv4 address that Home Assistant knows as a device.

- **One device:** choose **Block for …** on the device page: 30 minutes, 1 hour, 2 hours, Until 07:00 tomorrow or Until a time (the next such time, today or tomorrow, in the time zone of Home Assistant).
- **A group:** while the group is the filter in the network, the button **Block all for …** stands next to "Block all". The panel names the devices first. Those already blocked are skipped and named.
- **While it runs:** the device page shows the timed block with the time left and the buttons **+30 min**, **Allow now** and **Block for good**. The device list says "until 18:30" instead of "Blocked" (with "tomorrow" or the date when the end is not today).

Rules:

- A device the box already reports as blocked (by the switch or by its access profile) gets no timed block. So if the time window of the profile ends earlier than you wanted, the device is online earlier too.
- Allowing the access does not lift a block by the access profile.
- The switch set to "on" or **Allow now** ends the timed block. The switch set to "off", **Block for good** or **Block all** turns it into a block without an end.
- A device blocked in the box since the last poll can still be given a timed block; it is then allowed at its end.
- If you allow the device in the interface of the box, the integration forgets the timed block.
- If the box does not answer the block command, the panel or the action reports an error. The integration remembers the end all the same, because the command may have arrived: then the device is allowed at its end; if the box lists it as free instead, the timed block is forgotten shortly after. A device that had a timed block already keeps the old end.
- With several devices, a failure of one does not stop the others; the message names those that failed.
- If the device changes its IP address, it stays blocked and is allowed through the new one.
- Reloads and restarts do not change the end. **If Home Assistant is not running at the end, the device stays blocked until it runs again.**
- If the box cannot be reached at the end, the device shows **Release pending**; the integration tries again after every poll.
- When the integration is disabled or removed, it first lifts all timed blocks, as far as the box answers. Otherwise a repair names the devices that may stay blocked.

These issues can appear under **Settings → System → Repairs**:

| Issue | Meaning |
|-------|---------|
| A timed internet block could not be lifted | The end is more than 10 minutes ago and allowing the access has not worked yet. Check the box or allow it there; goes away once the block is lifted. |
| An internet block was not lifted automatically | The box does not list the device any more and its address belongs to another one now. It is left alone; if needed, allow the device in the box. |
| A device may still be blocked from the internet | The block could not be lifted while the integration was disabled or removed. Allow the device in the box; after that you can ignore the issue. |
| A timed internet block cannot be lifted at the moment | The integration could not be started (box not reachable, login refused) while devices have a timed block. It is lifted once the integration runs again; if you disable the integration before that, allow the devices in the box. |

**An access profile for a while.** A device gets another access profile for a while and then the previous one again on its own, for example "one hour on TEST, then Standard again".

- **Start:** on the device page, in the row **Profile for a while**, choose **For a while …**, pick the profile (all but the current one are offered) and the duration: 30 minutes, 1 hour, 2 hours, until 07:00 tomorrow or until a time, in the time zone of Home Assistant. Below the choice you see when the time ends and what applies then. 7 days are the most (the choice itself reaches no further than until tomorrow; longer through **+30 min** or the [action](#actions)).
- **While it runs:** the row names the profile, the end, the profile after it and the time left. **+30 min** extends, **Go back now** sets the previous profile at once, **Keep it** keeps the temporary profile and forgets the end. The device list says for example "TEST until 18:30".
- **Where it is missing:** for guests, for the box and repeaters, without access profiles of the box, without the right "FRITZ!Box settings" (a time already running stays visible; only **Keep it** can still be used, as it writes nothing to the box). Without an IPv4 address the button to start is off.

Rules:

- The integration remembers as the previous profile the one the box lists for the device at the start. If it cannot read it, or the device has the wanted profile already, nothing changes and you get a message.
- If you extend, or choose another temporary profile while the time runs, the original profile stays remembered.
- If you choose the access profile yourself (selection in the panel or entity in Home Assistant), the time is over. If you change it in the FRITZ!Box, the integration notices shortly after and leaves your profile.
- At the end the previous profile is only set if the device still has the temporary one, through the address it has then.
- A device that is switched off is still set back, as long as the box lists it with an address of its own. Nothing is written when the box does not answer or refuses the change, no longer lists the device or gives no address for it, its address is also listed for another device at the moment (unless only this device is online), or the profiles cannot be read or do not show our last change yet. The page shows **Going back is pending**, and it is tried again after every successful poll.
- If the device is in the guest network at the end, nothing is written either; the integration waits until it is back in the home network.
- If the panel no longer shows a device with an open time (for example because the box does not list it any more), it stands in the **notes on the network** at the top, with **Keep it** to forget the time.
- If the previous profile has been deleted in the box meanwhile, the integration leaves the device alone, forgets the time and reports it under Repairs.
- If Home Assistant was not running at the end, going back is made up for at the start. **Until then the temporary profile stays.** Reloads and restarts do not change the end.
- When the integration is disabled or removed, it first sets all previous profiles, as far as the box answers; otherwise a repair names the devices.
- A block of the internet access is independent of this and stays as it is. If the temporary profile itself blocks the internet, there is no new timed block meanwhile.

These issues can appear under **Settings → System → Repairs**:

| Issue | Meaning |
|-------|---------|
| A previous access profile could not be set | The end is more than 10 minutes ago and going back has not worked yet. Check box and device, or choose the profile in the box; goes away once the time is dealt with. |
| A previous access profile no longer exists | The profile from before was deleted in the box. Choose the profile the device should have; the issue goes away once it has another one. |
| A device may still have a temporary access profile | The previous profile could not be set while the integration was disabled or removed. Choose the profile in the box; after that you can ignore the issue. |
| A previous access profile cannot be set at the moment | The integration could not be started (box not reachable, login refused) while devices have a profile for a while. Going back happens once the integration runs again. |

**Groups.** A group is a Home Assistant **label**, put on the "Internet access" switch of the device (not on the device: a label on the device would also reach the priority switch). On the device page you set groups with a tap or make a new one; the label is then also visible and usable in Home Assistant itself. In the network every group with devices appears in the "More" menu as a filter with a count and as the grouping "Group". While a group is the filter, a button at the top says **Block all** (when all may go online) or **Allow all** (otherwise the blocked ones): it names the devices first, and the server switches exactly those switches, not "everything with the label". The same group works in the devices card (option `label`) and in the schedule blueprint (input "Group"). A device without the "Internet access" entity cannot be in a group.

**History.** The **History** card of the device page shows signal (Wi-Fi only) and rate for the last **day** or **week** and the data volume of today, 7 and 30 days. The integration records this itself, independently of the sensors (a point every five minutes, hourly for the week), and keeps it over restarts. Its file is written at most every 30 minutes (which spares SD cards) and also on a stop or a reload; after a crash or a power cut up to 30 minutes are missing. If the data volume is wrong, **⋯ → Reset data volume** deletes the stored days of the device, all of them or from a date on. **Logbook in HA** and **History in HA** in the ⋯ menu lead to the logbook and the history of Home Assistant for the device. Roaming and the times online are there; in Home Assistant signal and rate only have a history if you enable their sensors in the device settings (they are off by default).

**In Home Assistant.** The **In Home Assistant** card of the device page shows what Home Assistant knows of the device: the entities of this integration on the device (device tracker, internet access, priority, Wake on LAN, access profile and the sensors), each with its entity ID to copy, "active" (with home or away for the tracker) or "off", and a switch to turn it on or off in Home Assistant. An entity the integration made but left off is shown as "off"; **Enable all** turns those on, not the ones you turned off yourself ("off (by you)"). Turning one off asks first and names where the entity is used. Below are **Area**, **Labels** and **Used in**: the automations, scripts, scenes, groups and persons that name the entities of the device, as Home Assistant knows them. Dashboards and templates are missing there because Home Assistant does not say where they use an entity. You change area and labels in Home Assistant (*In Home Assistant*). When a device has a locally assigned MAC and its tracker is off, a note says the address can change. The switches work in Home Assistant only; you control the device itself in the card above. After a change Home Assistant reloads the integration in about 30 seconds. On wide screens each entity is one line (name with type, ID, status, switch), on narrow ones the ID stands under the name.

**Settings.** The pages **Include**, **Clean up**, **Appearance** (and **Switch over** while FRITZ!Box Tools is set up) open from the **Settings** gear at the top right of the header; on narrow screens **Settings** is the last entry of the bar at the bottom. A sidebar with the groups **Devices**, **Home Assistant** and **Panel** (on narrow screens first a list of the pages with what each is set to, each page with the way back) switches between them (addresses `#/filter`, `#/cleanup`, `#/migrate` and `#/look`); the entry **Integration** in the group **Home Assistant** leads to the settings of the integration. Under **Appearance** you choose the colour scheme (Ocean, Forest, Graphite), light or dark (like Home Assistant, light, dark) and the size of the type; the browser remembers it. **Help and info** names the versions, leads to the guide, the changes, bug reports, the source code and ways to support the project, and downloads the diagnostics (`#/about`). The count on the gear is the number of devices that have been offline for long.

**Box › Connection test, Event log, Capture.** The tools to find out what happens in the network are pages of the Box tab (formerly the Diagnosis tab): **Connection test** (`#/check`; the old address `#/diagnose` leads here), **Event log** (`#/log`) and **Capture** (`#/capture`). Each reads its data only when you open it.

- **Connection test.** "Check the connection" tries, from Home Assistant, the box (the TR-064 port), the internet by an address (`1.1.1.1`, port 443), resolving a name (DNS), a website by its name (`example.org`) and IPv6, one after another. The verdict names the first step that fails; a missing IPv6 is no fault. "Record the course" repeats the check every 5 minutes and shows one strip per step (fast, slow, failed) with the last and the usual time, for 24 hours (a bar is 15 minutes) or 3 days. The course is **off until you switch it on**; the times are kept for three days and over restarts.
- **Wi-Fi check** (under Network › Wi-Fi; the connection test shows only its verdict with the link **Details under Wi-Fi**). Every access point with its radios: channel, load as a bar (orange from 70 %, red from 85 %), noise, the number of devices on it and how many of them are on a weak link. Also how a repeater is linked (cable, or Wi-Fi with band and signal). The overall verdict counts what stands out and lists each item below it (which radio is too busy, where devices are on a weak link, which repeater is linked weakly to the box). It uses only values the panel has anyway. When a radio of the box itself is too busy, **View channel** leads to its band in the card **Radio channel and environment**; the panel search finds the card too.
- **Event log.** The messages of the box by group (network, Wi-Fi, system, phone, USB), the newest 100. The box gives the log only to a user with the right "FRITZ!Box settings". Buttons highlight what stands out, with the count of the last 24 hours: radar events (channel changes of the 5 GHz radios), DSL messages, failed logins, IPv6 prefix changes and messages about the internet connection. A tap shows only those messages. They are found by the text of the message (German and English); a message in another language gets no mark.
- **Capture.** Records the traffic of one interface of the box into a file. The panel reads the choice from the box itself and names it plainly, such as "Wi-Fi 5 GHz", "LAN port 1" or "Whole home network"; the box's own id follows in brackets and is the one the `capture` action takes (internet connections, LAN ports, Wi-Fi access points, the WireGuard connections and the routing interfaces that carry all traffic). 5 to 600 seconds (preset 60), size limit up to 200 MB (preset 50); the recording ends after the time, at the limit or with "Stop". The box and each repeater record one thing at a time: a capture, the ring buffer or the Wi-Fi band detection. A recording without traffic says "no data", for example for the guest network or unused ports.
  - **Detect Wi-Fi bands:** the box names its access points only `vap0` and `vap1`. Until measured, the panel shows the usual order (2.4 and 5 GHz) marked "assumed". The button records about ten seconds on each and counts which devices packets are sent to; the mesh knows their band. An access point gets the band when at least two devices were seen and at least 80 % of them are on the same band. Otherwise it stays unnamed (and the message says so). Devices that show up on both access points do not count. The result is kept over restarts. No capture runs during the detection. Tested on a FRITZ!Box 7590 AX; on other boxes the access points may be named differently.
  - **On a repeater:** when a repeater is chosen for control in the options, choose the box or the repeater under **Recording device**. Its Wi-Fi access points and its network are offered. This also works while the box records. Tried with the FRITZ!Repeater 1200 AX (`1-ath0` = 2.4 GHz, `1-ath1` = 5 GHz); other models may name the interfaces differently. The action records on the box only.
  - **Finding a device:** in **Only traffic of** and **Add a device** you type part of the name, IP address or MAC; the arrow keys and Enter choose. Devices online come first.
  - **Ring buffer:** it works like a dashcam: it records all the time, keeps only the last minutes (1 to 30, preset 5; size limit up to 500 MB, preset 100) in the memory of Home Assistant and writes a file only when saved. The card “Ring buffer” lists each recording device with its state at the top, the box first; a running buffer is saved there with **Save now** and ended with **Stop and save**; **Discard** ends it after asking, without saving. Below, **Save settings** keeps the settings of the chosen device (they count from the next start), and you start it there. In the folding section **Save automatically**, which applies to all ring buffers, you choose a trigger (entity, a state from the list and the seconds recorded afterwards): it saves every running buffer but starts none. A buffer that is on comes back after a reload and a restart; its content starts anew then. The same settings exist as [entities on the device](#ring-buffer-entities). In detail and with pictures: [The ring buffer](#ring-buffer).
  - **Ring buffer on a repeater:** under **Settings for** in the card “Ring buffer” choose the box or a controlled repeater; each has its own settings. Several can run at once, their size limits may add up to at most 500 MB. The ring buffer on a repeater has not been tried over a long time yet.
  - **Packet filter:** for a capture and for the ring buffer you can enter a filter in the syntax of tcpdump, for example `host 192.168.178.21 and not port 22` (more examples on the [ring buffer page](#packet-filter)). The box applies it itself, only matching packets arrive. **Add a device** appends `host <IP>`, for the box and the repeaters too; such a filter does not catch the IPv6 traffic of the device. At most 512 characters, no quotation marks, and on home network and Wi-Fi interfaces (`1-…`) only: on the internet connection the box records everything in spite of a filter, so the field is locked there. A capture in which nothing matched until its end is listed as “failed”. If the box refuses the expression, the capture or ring buffer ends with a message. Tried with one box and one repeater; AVM does not document the filter for other programs.
  - **Existing recordings:** the last 30 files are in `/config/fritzbox_captures/<id of the entry>/` and can be downloaded (format "modified tcpdump", Wireshark opens it) or deleted. Each file shows the number of packets, the duration, why the recording ended, the interface, the device and, for the ring buffer, the entity that triggered the save. A recording that failed or kept nothing is listed as "failed" with the reason until you hide it.
  - **Download** saves the file as `date-time_device_interface.pcap`, with `-ring` for a ring buffer; in the folder of Home Assistant it keeps its name.
  - **Analyse** shows packets, data and duration, the protocols with their shares, the biggest conversations as a table (your device on the left, the other end on the right) and the DNS names asked for. Devices are named as the box knows them, with IPv6 recognised by the MAC address in the packet; other ends after the DNS answers and the connection setup (TLS) in the file itself. Nothing is asked outside; without a name stays what was resolved or connected before the capture, encrypted DNS and mostly QUIC. Encrypted traffic shows who talked and how much, not what.
  - **Only this device** (or "Record" on the page of a device) keeps only the traffic of that device, found by its MAC and IP address. On the internet side every device has the address of the box: choose LAN or Wi-Fi then.
  - **Important:** a recording can contain passwords and other private data. The files are in the configuration folder and so also in backups of Home Assistant. Delete them when you no longer need them. The action `fritzbox_network.capture` starts a recording from an automation.

**Clean up.** The box remembers every device it has ever seen. Here are the offline devices whose last time online is known, with buttons for the days (3, 7, 14, 30, 90 days, 1 year) (preset to the step nearest to the option "Days offline before a device counts as gone"). Pick devices or all of them and tap "Remove N devices": a dialog names the devices and the consequences, and only then are they removed from Home Assistant with their entities (they stay in the box). The server refuses online devices, the box and repeaters, even if the panel offered them. Below is the list **Removed devices** with "Add again", which reloads the integration. It is the same list as "Hidden devices" in the options and the repair for long-offline devices.

**Also delete in the FRITZ!Box.** When you remove a single offline device with the bin in the grouped network list or on its page, the dialog can also delete it from the device list of the box. The box is never ticked in advance and stays locked if the box lists the device as connected, no longer knows it or does not allow deleting it. The box deletes first, Home Assistant only if that worked; it cannot be undone. The device does not go to "Removed devices": if it connects again, it is a new one. This uses the web interface of the box and may break with a FRITZ!OS update. "Clean up" deletes nothing in the box.

**Filter.** The device filter of the options (all devices, only selected, all except selected, ignore guest network and private MAC addresses) with a **preview**: it shows which devices stay, come back or are **removed with their entities** before anything is written. "Apply changes" asks again with the names of the devices that disappear. The preview appears as a bar at the bottom as soon as the choice differs from the saved setting. When you leave the page without applying, the panel asks: **Apply**, **Discard** or **Keep editing**. On reload or closing the tab the browser asks itself. If you switch through Home Assistant's sidebar, your draft is still there when you come back, as long as the page is not reloaded. The panel sends the list you saw: if it changed meanwhile (a device went online, the box lists another one), the server writes nothing and you see the new preview. Removed devices lose their own names, their entity ids and their history; references in automations then point nowhere. "Do not create devices for offline hosts" stays in the options only.

**Switch over.** While the core integration "FRITZ!Box Tools" is set up for the same box, the page shows which of its entities have a counterpart here (take over), which have none, which two fit the same one (conflict) and which belong to another box (skipped). Each row shows the new ID here and the automations that use the old one. **Carry over settings …** copies the name, icon, area, labels and aliases you set on the core entity to the entity here, where nothing is set yet there, and the same for the area, name and labels of the device. **Nothing is deleted, moved or switched off:** the entities here keep their IDs (and their own history), and FRITZ!Box Tools keeps running. Automations, dashboards and persons that name the old IDs you change by hand to the new ones; then you switch FRITZ!Box Tools off. The panel sends the list you saw, and the server writes nothing if it changed meanwhile. What was copied is in `/config/.storage/fritzbox_network.core_migration.<entry>`; **Undo …** takes exactly that away again.

The panel follows the look of the author's other panels, follows the light and dark theme of Home Assistant unless you choose otherwise under Appearance, and needs no sideways scrolling down to 360 px wide.

## Ring buffer

### What it is

The ring buffer is a continuous capture that keeps only the last minutes, like a dashcam: when something goes wrong you save what happened **before** it. It is held in the memory of Home Assistant and writes a file only when saved.

![How the ring buffer works](images/ringpuffer/en-prinzip.svg)

The same requirements as for a [capture](#side-panel): the box user must be allowed to use the web interface. A repeater must be chosen under “Repeaters to control” in the options. If its password differs from that of the box, enter it in the repair, see [Controlling repeaters](#controlling-repeaters).

### Quick start

1. Sidebar **FRITZ!Box → Box → Capture**, card **Ring buffer**.
2. Under **Settings** choose the interface (mostly `1-lan`), the time span and the largest size, a packet filter if wished. With repeaters the section is called **Settings per device**; there you first choose the device at **Settings for**. Above it each device is listed with its state, the box first.
3. **Start ring buffer**.
4. When something goes wrong: **Save now**.
5. To save automatically, unfold **Save automatically** (folded, it shows the saved trigger as a sentence; it applies to all ring buffers), choose the entity, the state at **Save when it** and the seconds at **Keep recording**, then **Save trigger**.

### Settings

![One set of settings for panel and device](images/ringpuffer/en-werte.svg)

Panel and device show and change the same values. Changes count **from the next start**; while the buffer runs with old values the panel offers **Restart now (saves first)**. When you change something in the panel while the buffer runs, **Save settings and restart** does it too.

| Setting | Limits | Preset | Panel | Device |
|---|---|---|---|---|
| Interface | as in the packet capture of the box | box `1-lan`, repeater `1-ath0` | yes | yes |
| Duration | 1 to 30 minutes | 5 | yes | yes |
| Size limit | 1 to 500 MB, all buffers together at most 500 MB | 100 | yes | yes |
| Packet filter | up to 512 characters, 255 on the device | empty | yes | yes |
| Only traffic of (one device, searched in the panel by name, IP or MAC) | applied when saving | all | yes | no |
| Trigger (one for all) | entity, state, 0 to 1790 s (shorter than the time span) | none, 30 s | yes | no, automation |
| Save on reload and stop | for all buffers | on | yes | switch on the box |

### On and off

![The states on and off](images/ringpuffer/en-zustaende.svg)

- A buffer that is on comes back after the integration is reloaded (also by saving the options) and after Home Assistant restarts. Its content starts anew then.
- It ends by itself only when the box refuses the packet filter or something unexpected fails.
- Each recording device runs one thing at a time: ring buffer, capture or Wi-Fi band detection. Box and repeaters are independent.

### Saving

![Ways to a file](images/ringpuffer/en-sichern.svg)

| Cause in the list | Brought about by | Afterwards |
|---|---|---|
| `ring buffer, by <entity>` | trigger | keeps running |
| ring buffer, by action | `fritzbox_network.ring_save` | keeps running |
| ring buffer, by button | button or “Save now” | keeps running |
| ring buffer, saved on ending it | switch off, “Stop and save” | off |
| ring buffer, saved on reload of the integration | reload, saving the options | comes back |
| ring buffer, saved on stop of Home Assistant | stop or restart of Home Assistant | comes back |

**Ending without a file:** **Discard** in the ring buffer card ends a running buffer after asking, without saving. What it holds and a save that still waits are gone; files saved before stay. It is in the panel only, the switch saves when turned off.

Reload and stop save only while **Save on reload and stop** is on (checkbox in the panel or switch on the device of the box).

### The trigger

![Steps of the trigger](images/ringpuffer/en-ausloeser.svg)

- It **starts nothing**. Without a running buffer nothing happens; the panel and the problem sensor point that out.
- In the panel you search the entity by name or id and pick it from the list below the field; its current state is shown below. **×** empties the field.
- It saves **every** running buffer.
- **Save when it** offers the states that fit the entity, with the translation and the internal value, such as “Off (off)”. **changes (any change)** takes every change. With **Other value …** you enter the internal value yourself. There are no thresholds for numbers: use an automation with `fritzbox_network.ring_save` for that.
- **Keep recording** is the time between the event and the save, so the file shows what happened afterwards too. Example: with a time span of 5 minutes and 30 seconds it holds about 270 s before and 30 s after. At most 10 s less than the time span, so 1790 s with 30 minutes. While a save waits, no second one is added. A ring buffer with a shorter time span, for example on a repeater, saves earlier (10 s less than it holds), so the moment of the event is in every file. One that is ended or discarded during the wait is not saved.
- **Remove trigger** switches it off.
- Being unavailable or unknown alone triggers nothing. `on` → unavailable → `off` counts, `on` → unavailable → `on` does not.

### Automations

The action `fritzbox_network.ring_save` (“Save ring buffer”) saves without ending the buffer:

| Field | Effect |
|---|---|
| none | the buffer of the box |
| target: device or ring buffer entity | exactly that one, also of a repeater |
| `all: true` | every running one |
| `delay: 0` to `1790` | records on first; a second call during the wait adds nothing. The wait is at most 10 s shorter than the ring buffer holds, so the moment of the call stays in the file |

```yaml
action: fritzbox_network.ring_save
data:
  delay: 30
  all: true
```

The action fails when none runs. Switch on and off with `switch.turn_on` and `switch.turn_off` on the switch.

The blueprint **Save the ring buffer on an event** asks for entity, state and wait. Unlike the built-in trigger it never counts a change **from** unavailable. Do not set up both for the same event.

[![Import the blueprint](https://my.home-assistant.io/badges/blueprint_import.svg)](https://my.home-assistant.io/redirect/blueprint_import/?blueprint_url=https://github.com/bertel2020/HA-fritzbox_network/blob/main/blueprints/automation/fritzbox_network/ring_buffer_save.yaml)

### In the overview and menu

| State | Mark at the **Box** tab | Overview |
|---|---|---|
| A ring buffer needs a look | orange dot | listed under **What stands out**, with device and reason |
| A single capture is running | red, pulsing dot | stands first, with the time left |
| Ring buffers are running | blue ring | the **Box** tile says so |

Where several apply, the upper row counts. **Last 24 hours** names for each device the last save with its trigger and the last capture, and what failed.

### In the panel

The pictures show sample data.

**Off:** settings and trigger

<p align="center"><img src="images/ringpuffer/en-panel-aus.png" alt="Ring buffer card, off" width="640"></p>

**Running,** with settings changed meanwhile

<p align="center"><img src="images/ringpuffer/en-panel-laeuft.png" alt="Ring buffer card, running" width="640"></p>

**Saved and failed recordings** in the list of the capture

<p align="center"><img src="images/ringpuffer/en-panel-liste.png" alt="List with ring buffer files" width="640"></p>

### Packet filter

The syntax of tcpdump; the box applies it itself.

```text
host 192.168.178.21
host 192.168.178.21 or host 192.168.178.25
tcp port 443
udp port 53
icmp or arp
host 192.168.178.21 and not port 22
```

- On home network and Wi-Fi interfaces (`1-…`) only. On the internet connection the box ignores it, so it is locked there.
- A `host` filter with an IPv4 address does not catch the IPv6 traffic of the device.
- When nothing matches, the buffer runs on quietly; old packets still leave the time window.
- When the box refuses the expression, the buffer ends without a file.
- AVM does not document the filter for other programs. Tried with one box and one repeater.

### When something is wrong

| Reason in Ring buffer problem | Meaning | What to do |
|---|---|---|
| Gets nothing | box or repeater deliver nothing; new tries after 5 s, 15 s, then every 60 s | check connection, interface and user rights |
| Saving failed | such as nothing held yet, or the chosen device was silent | read the reason in the list of the panel |
| Filter refused | the buffer has ended | correct the filter, start again |
| Stopped unexpectedly | internal error, the buffer is off | look at the log of Home Assistant |
| Could not start | device busy, over 500 MB or invalid settings | check the settings, start again |
| Trigger set, no ring buffer runs | nothing would be saved; also shown when you run the buffer only at times on purpose | switch on or clear the trigger |

A refused filter, an unexpected end, a failed start and a failed save are also said by the ring buffer card of the panel.

### Limits and privacy

- Crash or power loss: what the buffer holds is lost.
- The size limit takes memory of your Home Assistant machine.
- The newest 30 files are kept, captures and ring buffers together; the list holds 10 failures.
- Files are in `/config/fritzbox_captures/<id of the entry>/` and so also in backups. They may contain passwords and other private data.
- Two saves within the same second: the second fails.

### Coming from 1.20.0

The former ring buffer options are taken over **once** at the first start; an autostart becomes “on”. They are no longer in the options afterwards. Going back to 1.20.0, the ring buffer settings are gone there; note them before the update if you need them. Where they cannot be stored during the update, the options stay as they are and the integration is not set up; the log says so.

After the update check the settings and the trigger in the panel, and that the buffer runs if the autostart was on.

## Blueprints

Three automation blueprints ship with the integration. Import them with the buttons; they appear under **Settings → Automations & scenes → Blueprints**.

| Blueprint | What it does | Import |
|-----------|--------------|--------|
| New device notification | Sends a notification for every `fritzbox_network_new_device` event | [![Import new device notification](https://my.home-assistant.io/badges/blueprint_import.svg)](https://my.home-assistant.io/redirect/blueprint_import/?blueprint_url=https://github.com/bertel2020/HA-fritzbox_network/blob/main/blueprints/automation/fritzbox_network/new_device_notification.yaml) |
| Internet access schedule | Blocks the internet access of devices at one time and allows it at another, on chosen days | [![Import internet access schedule](https://my.home-assistant.io/badges/blueprint_import.svg)](https://my.home-assistant.io/redirect/blueprint_import/?blueprint_url=https://github.com/bertel2020/HA-fritzbox_network/blob/main/blueprints/automation/fritzbox_network/internet_schedule.yaml) |
| Save the ring buffer on an event | When an entity changes to a state, the action `ring_save` keeps the ring buffer after a wait. Preset: state `off`, 30 seconds, all ring buffers. The ring buffer must run | [![Import the ring buffer blueprint](https://my.home-assistant.io/badges/blueprint_import.svg)](https://my.home-assistant.io/redirect/blueprint_import/?blueprint_url=https://github.com/bertel2020/HA-fritzbox_network/blob/main/blueprints/automation/fritzbox_network/ring_buffer_save.yaml) |

The ring buffer blueprint and the trigger in the panel do similar things; do not set up both for the same event (differences under [automations](#automations)).

The schedule needs the right "FRITZ!Box settings". If the address of a device changed since the last update, that device is not switched and the run reports an error. Nothing happens at startup, so a restart during the blocked period leaves the access as it is. Instead of single devices you can choose a **group** (a label on the "Internet access" switches); the schedule then covers every switch with that label, also ones added later.

## Next to the core integration

The core integration "AVM FRITZ!Box Tools" can run in parallel. Since Home Assistant 2026.8 every device belongs to exactly one integration; you therefore get **two separate devices** per network device, with duplicate trackers and double the load on the box (each integration loads the description of the box and keeps asking it; a slow load can come from that). Turn the core integration off once you have switched to this one; "How to switch over" says how.

There is no automatic change of the references (automations, dashboards, persons): the entities here keep their ids, and the core entities are not renamed or moved. The panel (Settings › Switch over) shows where the core entities are used and copies their settings.

### What the core integration does and where it is here

| Core "FRITZ!Box Tools" | Here |
|---|---|
| Device trackers, "device tracking" (option) | Device trackers by MAC, with "Consider home" (30 s); new devices get it turned on (Home Assistant 2026.11 turns the trackers of routers off otherwise). The option "Create presence entities (device trackers)" is the counterpart of device tracking |
| Internet connection, IP, throughput, bytes, DSL values | Internet sensors and the Internet page of the panel; connection state and throughput on, the rest off |
| Connection time, maximum rate of the link | "Internet connected since" and "Link rate (as reported by the box)" (off) |
| Line (`is_linked`) | Binary sensor "Line" (off) |
| Restart, reconnect | Buttons (off) and the panel with a confirmation |
| Cleanup | Button "Clean up offline devices" (off) and the panel |
| Uptime, CPU temperature | "Last restart" and "CPU temperature" |
| Firmware update | Update entity, with Install |
| Wi-Fi switches, guest Wi-Fi | A switch per band and the guest Wi-Fi of the box; the Wi-Fi switches of a repeater are off because in a mesh the box sets the Wi-Fi |
| Guest Wi-Fi QR, set password | Image (off) and the action `set_guest_wifi_password` |
| Internet access, priority, Wake on LAN per device | yes, plus access profiles as a selection |
| Port forwarding switches (only for the Home Assistant computer) | A switch per port forwarding, off by default |
| Discovery | SSDP |
| Call deflections, `dial` | **not covered**; telephony stays with `fritzbox_phone` or "FRITZ!Box Tools" |
| Repeater as an entry of its own (restart, Wi-Fi, update of the repeaters) | Repeaters can be chosen for control in the options (see below); they stay devices of the box |

On top of that there are VPN, routes, mesh topology, history and the side panel here.

### How to switch over

1. **Run both** and compare: in the panel under *Settings › Switch over* you see which core entity has a counterpart here and where the core entities are used.
2. **Carry over settings** (there): copies name, icon, area, labels and aliases of the core entities (and area, name and labels of their devices) to the ones here, where nothing is set yet there. Nothing is deleted.
3. **Change the references** by hand: automations, dashboards and persons that name core entities, to the new ids. Think of **labels** too: if another integration or a script uses a label (for example to pick entities), it sits on the core entities only until you set it here; "Carry over settings" does that for the ones carried over. Also note the entities that are off by default here (CPU temperature, restart, guest Wi-Fi QR): whoever knows them from the core turns them on here.
4. **Wait a day or two** to see whether automations switch cleanly with the new trackers. "Consider home" is 30 seconds here and 180 in the core: whoever wants it longer sets it in the options.
5. **Turn the core off, do not delete it** (Settings › Devices & services › FRITZ!Box Tools › ⋮ › Disable), also the entry of a repeater. That leaves a way back. Delete it only when everything works.

The history of the core entities stays in Home Assistant but does not grow any more; the entities here start their history anew.

### Controlling repeaters

In the options of the box, choose under **Repeaters to control** the repeaters from the mesh that you want to operate from here. A repeater is already a device of the box; the chosen ones get on that device in addition:

- the sensor **Last restart** (on),
- the button **Restart** (off),
- the **Wi-Fi switches** per band (**off**, see below) and, if the repeater reports a guest network, the **Guest Wi-Fi** switch (**off**),
- the image **Guest Wi-Fi QR code** (off, because it shows the password, like the one of the box),
- the sensor **CPU temperature** (off; only for repeaters that show it, and only read while it is on),
- the **Update** entity "Firmware" with the Install button,
- the [ring buffer entities](#ring-buffer-entities) (sensors on, the rest **off**); in the panel the repeater can also be chosen as the recording device.

**A password of its own on the repeater:** where you newly choose a repeater in the options that does not accept the user and password of the box, a further step asks for its password right away (“Enter nothing” saves without). Later you change or remove the login there with **Change the login of a repeater**. Where a repeater refuses the login twice in a row, “A repeater does not accept the login” also appears under Settings › Repairs. In both, enter the password of its web interface, and the user only where the login with a user is switched on at the repeater; left empty, the integration tries the user the repeater lists, the one of the box and none. It checks what you entered, keeps it for this repeater only (not in the diagnostics download) and reloads. While the login is refused the repeater is asked only every 6 hours, its entities are unavailable and it records nothing; if you change the password back at the repeater, reload the integration so as not to wait. Deselecting the repeater deletes its entry. Tried with a FRITZ!Repeater 1200 AX with a password of its own, not with a user switched on.

The integration logs in to the repeater itself for this, with the **user and password of the box**; that worked on a FRITZ!Repeater 1200 AX. The address comes from the device list of the box, so a new address is followed. A repeater is asked every 5 minutes, independently of the box; if it cannot be reached only its own entities are unavailable. It needs the right "FRITZ!Box settings". The Wi-Fi switches of a repeater are therefore **off by default**: a repeater in the mesh takes its Wi-Fi settings from the box, and it is not checked whether the box sets a Wi-Fi back that you switch at the repeater at the next synchronisation. You switch the networks at the box (the switch per band and the guest Wi-Fi of the box). If you need the switches at the repeater after all, for example for a repeater outside a mesh, turn them on under Settings › Devices & services › Entities.

## Privacy and security

- Communication with the FRITZ!Box stays on your local network (HTTP or, if chosen, HTTPS). The integration makes no connection to the internet, except for the **connection test** under Box › Connection test: it connects to `1.1.1.1`, the IPv6 address of the same service and `example.org` when you press the button, and every 5 minutes if you switch the course on. Likewise the **recording** of the Box page (only if you switch it on) asks the box itself every 5 minutes for CPU load, temperature and RAM; it stays on the local network.
- The credentials are stored in the entry in Home Assistant. Create a dedicated user for the integration with only the necessary right, without access from the internet.
- MAC and IP addresses and device names appear as entity attributes in Home Assistant; whoever has access there can see them.
- The **diagnostics** (⋮ on the entry → Download diagnostics, or in the panel under Settings › Help and info) remove credentials, the address of the box and the MAC and IP addresses and names of the devices. They also show how long the last and the slowest poll took, and the internet connection (state, rates, DSL values, kind of the last events) without the external addresses, DNS servers and the line spectrum, plus guest Wi-Fi, firmware offer and the state of the ring buffers (without file names, filters and error texts). For the devices of the mesh data they list the interfaces and connections: each MAC address is replaced by a label, with the vendor of the address and a reference to the entry in the device list of the file, so that a report shows why a device has no access point. For models that behave differently they also name the model, FRITZ!OS, the rights of the login, the kind of reads that failed and how the web interface answered (page, names of the fields, error code). Where the box refuses one of its settings, its reason is included; addresses and quoted text are removed from it. Your settings of the integration are part of the file, such as a stored capture filter or the entity of a trigger, and Wi-Fi names may be in it. Look through the file before you share it anyway.
- **Packet captures** contain the traffic of the recorded interface, passwords and other private data included as far as it is unencrypted. They are in `/config/fritzbox_captures` and so in backups. In the panel only administrators can record, analyse and download, and the actions `capture` and `ring_save` refuse other users. The switch **Ring buffer** and the button **Save ring buffer**, however, can be operated by whoever may operate these entities in Home Assistant, and automations and the trigger save too.
- The integration can block the internet access of devices. Whoever may operate switches in Home Assistant can do that too.

## Trademark notice

The integration ships its own icon in the local directory `custom_components/fritzbox_network/brand/` that Home Assistant supports, but no trademarks or logos of AVM.

> **Trademark notice:** This project is an independent, unofficial integration and not affiliated with AVM or FRITZ! GmbH. FRITZ!, FRITZ!Box and FRITZ!OS are registered trademarks of their respective owners. "Home Assistant" is a trademark of the Open Home Foundation.

## Supported devices

- **FRITZ!Box** routers with TR-064 turned on (see the requirements). Further features (mesh, WireGuard, address assignment, packet capture) need a current FRITZ!OS and are skipped where the box does not offer them.
- **FRITZ!Repeater** and other mesh access points as long as the box lists them in its mesh.
- Not supported: a repeater as the target of the setup (connect to the mesh master), and routers of other makers.

## Use cases

- Presence: a device tracker per network device, tracked by MAC address, for automations such as "lights off when the last phone leaves".
- Parental control: block the internet access of a device on a schedule with the switch.
- Wake on LAN: start a PC or server from a dashboard or an automation.
- Line watch: notice an internet outage, a changed external address or a lost repeater from sensors, events and repairs, and get notified by an automation of your own.
- Diagnosis: Wi-Fi check, topology, packet capture and the connection check from the side panel.
- Catching faults: let the [ring buffer](#ring-buffer) run and save it when an entity shows the fault.

## Known limitations

- The data come by polling (default every 30 seconds), so a change shows up with a delay. The box itself reports some changes only after about a minute.
- Internet access can only be blocked for devices with an IPv4 address; the box takes the command by address, the block then follows the device.
- A [timed block](#side-panel) is lifted by Home Assistant, not by the box: if Home Assistant is not running at the end, the device stays blocked until it runs again.
- A [profile for a while](#side-panel) is likewise set back by Home Assistant, not by the box: if Home Assistant is not running at the end, the profile stays until it runs again. It is not offered for guest devices.
- Anything beyond TR-064 (VPN, address assignment, capture) is read from the web interface of the box. AVM can change it with a FRITZ!OS update; the entities then become unavailable or stay empty until the integration is adapted.
- The fixed IPv4 address of a device is written through the web interface of the box. The request was recorded on a FRITZ!Box 7590 AX with FRITZ!OS 8.25; other models and versions may differ.
- Private (randomized) MAC addresses count as new devices when they change.
- A ring buffer lives in memory only: after a crash or a power cut its content is lost. The box applies a packet filter on the home network and Wi-Fi only.
- Settings can only be changed by a user with the right "FRITZ!Box settings".
- A repeater is not set up as an entry of its own; repeaters are controlled through the options of the box.
- Only one FRITZ!Box per entry; the core integration "AVM FRITZ!Box Tools" has to be separated (see above).

## Troubleshooting

| Problem | Check |
|---------|-------|
| The integration is not found | The target folder is named exactly `custom_components/fritzbox_network`; `manifest.json` is directly inside it; Home Assistant was restarted |
| "Connection failed" during setup | Host reachable, TR-064 enabled, check the input for TLS or a different port |
| "User name or password wrong" | Sign in to the web interface of the box with the same data; the user needs the right "FRITZ!Box settings" |
| "Mesh repeater" during setup | Connect to the box that is the mesh master |
| Switches and Wake on LAN buttons are missing | Give the user the right "FRITZ!Box settings" (notice under Repairs) |
| A device is missing | Check the device filter, guest network, private MACs and the option for offline devices; look under "Hidden devices" |
| A deleted device comes back | It was online, or it was shown again in the options. A device you also delete in the FRITZ!Box from the panel is new again when it next connects; if you delete it in the box's own web interface, it stays known. |
| The internet access switch shows the old state | The box sometimes reports changes only after about a minute; the switch shows the new position at once until then |
| Internet access cannot be switched | The device needs an IPv4 address; IPv6-only devices cannot be blocked. The box takes the command by address (the block then follows the device): if the address changed since the last update, the switch refuses and works again after the next update |
| A device appears twice | It has two MAC addresses (LAN and WLAN), or a private MAC has changed; delete the extra device or hide it with the filter |
| The capture says "no data" | The interface had no traffic in that time (guest network, unused ports) or does not exist; choose another or record longer |
| A filtered capture is listed as "failed" | No packet matched until its end, or the box refused the expression; the list gives the reason |
| "Ring buffer problem" is on, or the trigger saves nothing | The trigger starts no buffer. The reasons are under [when something is wrong](#when-something-is-wrong) |
| "Also delete in the FRITZ!Box" is locked | The note next to it says why: the box lists the device as connected or no longer lists it, does not allow deleting it, or could not be asked |
| The event log stays empty or is refused | Give the user the right "FRITZ!Box settings" |
| The card "Radio channel and environment" shows only the channel | Give the user the right "FRITZ!Box settings"; if the user has it, the box tells no Wi-Fi environment |
| Too many entities | Turn on "Do not create devices for offline hosts", use the filter |

For detailed messages search **Settings → System → Logs** for `fritzbox_network`. With log level `debug` for `custom_components.fritzbox_network` the duration of every poll shows up.

## Development and tests

```bash
python3 -m venv .venv
.venv/bin/pip install -r requirements-dev.txt
.venv/bin/ruff check custom_components tests
.venv/bin/ruff format --check custom_components tests
.venv/bin/pytest
node --test tests/js/*.test.mjs
```

The last line tests the logic of the cards and the side panel and needs Node.js. Home Assistant 2026.8 and newer need Python 3.14.

The tests run against a fake client with anonymised captures of a FRITZ!Box (`tests/fixtures/`). No FRITZ!Box is needed for them.

How to contribute is described in [CONTRIBUTING.md](../CONTRIBUTING.md).
