# The ring buffer

[← Back to the guide](USER-GUIDE.md) · [Deutsch](RINGPUFFER.de.md)

## Contents

- [What it is](#what-it-is)
- [Quick start](#quick-start)
- [Settings](#settings)
- [On and off](#on-and-off)
- [Saving](#saving)
- [The trigger](#the-trigger)
- [Automations](#automations)
- [In the overview and menu](#in-the-overview-and-menu)
- [In the panel](#in-the-panel)
- [Entities](#entities)
- [Packet filter](#packet-filter)
- [When something is wrong](#when-something-is-wrong)
- [Limits and privacy](#limits-and-privacy)
- [Coming from 1.20.0](#coming-from-1200)

## What it is

The ring buffer is a continuous capture that keeps only the last minutes, like a dashcam: when something goes wrong you save what happened **before** it. It is held in the memory of Home Assistant and writes a file only when saved.

![How the ring buffer works](images/ringpuffer/en-prinzip.svg)

The same requirements as for a [capture](USER-GUIDE.md#side-panel): the box user must be allowed to use the web interface. A repeater must be chosen under “Repeaters to control” in the options. If its password differs from that of the box, enter it in the repair, see [Controlling repeaters](USER-GUIDE.md#controlling-repeaters).

## Quick start

1. Sidebar **FRITZ!Box → Box → Capture**, card **Ring buffer**.
2. Under **Settings** choose the interface (mostly `1-lan`), the time span and the largest size, a packet filter if wished. With repeaters the section is called **Settings per device**; there you first choose the device at **Settings for**. Above it each device is listed with its state, the box first.
3. **Start ring buffer**.
4. When something goes wrong: **Save now**.
5. To save automatically, unfold **Save automatically** (folded, it shows the saved trigger as a sentence; it applies to all ring buffers), choose the entity, the state at **Save when it** and the seconds at **Keep recording**, then **Save trigger**.

## Settings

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

## On and off

![The states on and off](images/ringpuffer/en-zustaende.svg)

- A buffer that is on comes back after the integration is reloaded (also by saving the options) and after Home Assistant restarts. Its content starts anew then.
- It ends by itself only when the box refuses the packet filter or something unexpected fails.
- Each recording device runs one thing at a time: ring buffer, capture or Wi-Fi band detection. Box and repeaters are independent.

## Saving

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

## The trigger

![Steps of the trigger](images/ringpuffer/en-ausloeser.svg)

- It **starts nothing**. Without a running buffer nothing happens; the panel and the problem sensor point that out.
- In the panel you search the entity by name or id and pick it from the list below the field; its current state is shown below. **×** empties the field.
- It saves **every** running buffer.
- **Save when it** offers the states that fit the entity, with the translation and the internal value, such as “Off (off)”. **changes (any change)** takes every change. With **Other value …** you enter the internal value yourself. There are no thresholds for numbers: use an automation with `fritzbox_network.ring_save` for that.
- **Keep recording** is the time between the event and the save, so the file shows what happened afterwards too. Example: with a time span of 5 minutes and 30 seconds it holds about 270 s before and 30 s after. At most 10 s less than the time span, so 1790 s with 30 minutes. While a save waits, no second one is added. A ring buffer with a shorter time span, for example on a repeater, saves earlier (10 s less than it holds), so the moment of the event is in every file. One that is ended or discarded during the wait is not saved.
- **Remove trigger** switches it off.
- Being unavailable or unknown alone triggers nothing. `on` → unavailable → `off` counts, `on` → unavailable → `on` does not.

## Automations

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

## In the overview and menu

| State | Mark at the **Box** tab | Overview |
|---|---|---|
| A ring buffer needs a look | orange dot | listed under **What stands out**, with device and reason |
| A single capture is running | red, pulsing dot | stands first, with the time left |
| Ring buffers are running | blue ring | the **Box** tile says so |

Where several apply, the upper row counts. **Last 24 hours** names for each device the last save with its trigger and the last capture, and what failed.

## In the panel

The pictures show sample data.

**Off:** settings and trigger

<p align="center"><img src="images/ringpuffer/en-panel-aus.png" alt="Ring buffer card, off" width="640"></p>

**Running,** with settings changed meanwhile

<p align="center"><img src="images/ringpuffer/en-panel-laeuft.png" alt="Ring buffer card, running" width="640"></p>

**Saved and failed recordings** in the list of the capture

<p align="center"><img src="images/ringpuffer/en-panel-liste.png" alt="List with ring buffer files" width="640"></p>

## Entities

| Name | Entity of the box | Purpose |
|---|---|---|
| Ring buffer | `switch.fritz_network_ring_buffer` | on and off |
| Save ring buffer | `button.fritz_network_ring_save` | save now |
| Ring buffer interface | `select.fritz_network_ring_interface` | interface, by name and id; attribute `interface` |
| Ring buffer: save on reload and stop | `switch.fritz_network_ring_save_on_end` | for all buffers, on the box only |
| Ring buffer duration | `number.fritz_network_ring_minutes` | duration |
| Ring buffer size limit | `number.fritz_network_ring_size` | size limit |
| Ring buffer packet filter | `text.fritz_network_ring_filter` | packet filter, up to 255 characters; a longer one from the panel is left alone |
| Ring buffer running | `binary_sensor.fritz_network_ring_running` | does it run, and with what |
| Ring buffer problem | `binary_sensor.fritz_network_ring_problem` | does it need a look |
| Last ring buffer save | `sensor.fritz_network_ring_last_save` | when it was saved last |

On repeaters the ids are `…fritz_<MAC>_ring_…`; switch, button and settings are disabled at first there, the sensors enabled.

| Sensor | Attributes |
|---|---|
| Ring buffer running | Started by, Running since, Interface, Minutes, Size limit (MB), Packet filter, Device, Held (s), Held (MB), Error (what is held is renewed every minute, not kept in the history) |
| Last ring buffer save | File, Cause, Trigger, Size, Packets |
| Ring buffer problem | Reason, Error |

## Packet filter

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

## When something is wrong

| Reason in Ring buffer problem | Meaning | What to do |
|---|---|---|
| Gets nothing | box or repeater deliver nothing; new tries after 5 s, 15 s, then every 60 s | check connection, interface and user rights |
| Saving failed | such as nothing held yet, or the chosen device was silent | read the reason in the list of the panel |
| Filter refused | the buffer has ended | correct the filter, start again |
| Stopped unexpectedly | internal error, the buffer is off | look at the log of Home Assistant |
| Could not start | device busy, over 500 MB or invalid settings | check the settings, start again |
| Trigger set, no ring buffer runs | nothing would be saved; also shown when you run the buffer only at times on purpose | switch on or clear the trigger |

A refused filter, an unexpected end, a failed start and a failed save are also said by the ring buffer card of the panel.

## Limits and privacy

- Crash or power loss: what the buffer holds is lost.
- The size limit takes memory of your Home Assistant machine.
- The newest 30 files are kept, captures and ring buffers together; the list holds 10 failures.
- Files are in `/config/fritzbox_captures/<id of the entry>/` and so also in backups. They may contain passwords and other private data.
- Two saves within the same second: the second fails.

## Coming from 1.20.0

The former ring buffer options are taken over **once** at the first start; an autostart becomes “on”. They are no longer in the options afterwards. Going back to 1.20.0, the ring buffer settings are gone there; note them before the update if you need them. Where they cannot be stored during the update, the options stay as they are and the integration is not set up; the log says so.

After the update check the settings and the trigger in the panel, and that the buffer runs if the autostart was on.
