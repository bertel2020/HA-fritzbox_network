# Der Ringpuffer

[← Zurück zur Anleitung](USER-GUIDE.de.md) · [English](RINGBUFFER.md)

## Inhalt

- [Was er ist](#was-er-ist)
- [Schnellstart](#schnellstart)
- [Einstellen](#einstellen)
- [An und aus](#an-und-aus)
- [Sichern](#sichern)
- [Der Auslöser](#der-auslöser)
- [Automationen](#automationen)
- [Im Panel](#im-panel)
- [Entitäten](#entitäten)
- [Paketfilter](#paketfilter)
- [Wenn etwas nicht stimmt](#wenn-etwas-nicht-stimmt)
- [Grenzen und Datenschutz](#grenzen-und-datenschutz)
- [Umstieg von 1.20.0](#umstieg-von-1200)

## Was er ist

Der Ringpuffer ist ein Dauer-Mitschnitt, der nur die letzten Minuten behält, wie eine Dashcam: Tritt ein Fehler auf, sicherst du, was **davor** passiert ist. Er liegt im Arbeitsspeicher von Home Assistant und schreibt erst beim Sichern eine Datei.

![Prinzip des Ringpuffers](images/ringpuffer/de-prinzip.svg)

Voraussetzungen wie beim [Mitschnitt](USER-GUIDE.de.md#seitenpanel): Der Box-Benutzer muss die Weboberfläche nutzen dürfen. Ein Repeater muss in den Optionen unter „Repeater steuern“ ausgewählt sein.

## Schnellstart

1. Seitenleiste **FRITZ!Box Cockpit → Box → Mitschnitt**, Karte **Ringpuffer**.
2. Schnittstelle (meist `1-lan`), Minuten und Größenlimit wählen, auf Wunsch einen Paketfilter.
3. **Ringpuffer starten**.
4. Wenn etwas schiefgeht: **Jetzt sichern**.
5. Zum automatischen Sichern unter **Automatisch sichern** Entität, Zustand und Wartezeit eintragen und speichern.

## Einstellen

![Ein Satz Einstellungen für Panel und Gerät](images/ringpuffer/de-werte.svg)

Panel und Gerät zeigen und ändern dieselben Werte. Änderungen gelten **ab dem nächsten Start**; läuft der Puffer mit alten Werten, bietet das Panel **Jetzt neu starten (sichert vorher)** an.

| Einstellung | Grenzen | Vorbelegt | Panel | Gerät |
|---|---|---|---|---|
| Schnittstelle | wie im Paketmitschnitt der Box | Box `1-lan`, Repeater `1-ath0` | ja | ja |
| Dauer | 1 bis 30 Minuten | 5 | ja | ja |
| Größenlimit | 1 bis 500 MB, alle Puffer zusammen höchstens 500 MB | 100 | ja | ja |
| Paketfilter | bis 512 Zeichen, am Gerät bis 255 | leer | ja | ja |
| Nur dieses Gerät | wird beim Sichern angewandt | alle | ja | nein |
| Auslöser (einer für alle) | Entität, Zustand, 0 bis 300 s | keiner, 30 s | ja | nein, Automation |
| Beim Neuladen und Stopp sichern | gilt für alle Puffer | an | nein | Optionen der Integration |

## An und aus

![Die Zustände an und aus](images/ringpuffer/de-zustaende.svg)

- Ein eingeschalteter Puffer kommt nach dem Neuladen der Integration (auch beim Speichern der Optionen) und nach einem Neustart von Home Assistant wieder. Sein Inhalt beginnt dann neu.
- Von selbst endet er nur, wenn die Box den Paketfilter ablehnt oder ein unerwarteter Fehler auftritt.
- Je Aufnahmegerät läuft nur eines: Ringpuffer, Mitschnitt oder WLAN-Band-Erkennung. Box und Repeater sind voneinander unabhängig.

## Sichern

![Wege zur Datei](images/ringpuffer/de-sichern.svg)

| Anlass in der Liste | Ausgelöst durch | Danach |
|---|---|---|
| `Ringpuffer, durch <entity>` | Auslöser | läuft weiter |
| Ringpuffer, per Aktion | `fritzbox_network.ring_save` | läuft weiter |
| Ringpuffer, per Knopf | Knopf oder „Jetzt sichern“ | läuft weiter |
| Ringpuffer, beim Beenden gesichert | Schalter aus, „Sichern und beenden“ | aus |
| Ringpuffer, beim Neuladen der Integration gesichert | Neuladen, Optionen speichern | kommt wieder |
| Ringpuffer, beim Stopp von Home Assistant gesichert | Stopp oder Neustart von Home Assistant | kommt wieder |

Beim Neuladen und beim Stopp wird nur gesichert, solange die Option **Beim Neuladen und Stopp sichern** an ist.

## Der Auslöser

![Ablauf des Auslösers](images/ringpuffer/de-ausloeser.svg)

- Er **startet nichts**. Läuft kein Puffer, geschieht nichts; Panel und Problem-Sensor weisen darauf hin.
- Er sichert **alle** laufenden Puffer.
- Der Zustand ist der interne Wert wie `on`, `off` oder `home`, nicht die Übersetzung. Leer: jede Änderung.
- „Nicht verfügbar“ oder „unbekannt“ allein löst nichts aus. `on` → nicht verfügbar → `off` zählt, `on` → nicht verfügbar → `on` nicht.

## Automationen

Die Aktion `fritzbox_network.ring_save` („Ringpuffer sichern“) sichert, ohne den Puffer zu beenden:

| Angabe | Wirkung |
|---|---|
| keine | Puffer der Box |
| Ziel: Gerät oder Ringpuffer-Entität | genau dieser, auch der eines Repeaters |
| `all: true` | alle laufenden |
| `delay: 0` bis `300` | erst weiter aufzeichnen; ein zweiter Aufruf während des Wartens kommt nicht dazu |

```yaml
action: fritzbox_network.ring_save
data:
  delay: 30
  all: true
```

Läuft keiner, meldet die Aktion einen Fehler. Ein- und ausgeschaltet wird mit `switch.turn_on` und `switch.turn_off` auf dem Schalter.

Der Blueprint **Ringpuffer bei einem Ereignis sichern** fragt Entität, Zustand und Wartezeit ab. Anders als der eingebaute Auslöser zählt er einen Wechsel **aus** „nicht verfügbar“ nie. Richte nicht beides für dasselbe Ereignis ein.

[![Blueprint importieren](https://my.home-assistant.io/badges/blueprint_import.svg)](https://my.home-assistant.io/redirect/blueprint_import/?blueprint_url=https://github.com/bertel2020/HA-fritzbox_network/blob/main/blueprints/automation/fritzbox_network/ring_buffer_save.yaml)

## Im Panel

Die Bilder zeigen Beispieldaten.

**Aus:** Einstellungen und Auslöser

<p align="center"><img src="images/ringpuffer/de-panel-aus.png" alt="Ringpuffer-Karte, ausgeschaltet" width="640"></p>

**Läuft,** mit inzwischen geänderten Einstellungen

<p align="center"><img src="images/ringpuffer/de-panel-laeuft.png" alt="Ringpuffer-Karte, läuft" width="640"></p>

**Gesicherte und fehlgeschlagene Aufnahmen** in der Liste des Mitschnitts

<p align="center"><img src="images/ringpuffer/de-panel-liste.png" alt="Liste mit Ringpuffer-Dateien" width="640"></p>

## Entitäten

| Name | Entität der Box | Wozu |
|---|---|---|
| Ringpuffer | `switch.fritz_network_ring_buffer` | ein und aus |
| Ringpuffer sichern | `button.fritz_network_ring_save` | jetzt sichern |
| Ringpuffer-Schnittstelle | `select.fritz_network_ring_interface` | Schnittstelle |
| Ringpuffer-Dauer | `number.fritz_network_ring_minutes` | Dauer |
| Ringpuffer-Größenlimit | `number.fritz_network_ring_size` | Größenlimit |
| Ringpuffer-Paketfilter | `text.fritz_network_ring_filter` | Paketfilter, bis 255 Zeichen; ein längerer aus dem Panel bleibt unangetastet |
| Ringpuffer läuft | `binary_sensor.fritz_network_ring_running` | läuft er, und womit |
| Ringpuffer-Problem | `binary_sensor.fritz_network_ring_problem` | braucht er Aufmerksamkeit |
| Letzte Ringpuffer-Sicherung | `sensor.fritz_network_ring_last_save` | wann zuletzt gesichert |

Bei Repeatern heißen die IDs `…fritz_<MAC>_ring_…`; Schalter, Knopf und Werte sind dort anfangs deaktiviert, die Sensoren aktiv.

| Sensor | Attribute |
|---|---|
| Ringpuffer läuft | Gestartet durch, Läuft seit, Schnittstelle, Minuten, Größenlimit (MB), Paketfilter, Gerät, Gehalten (s), Gehalten (MB), Fehler (Gehaltenes jede Minute neu, nicht im Verlauf) |
| Letzte Ringpuffer-Sicherung | Datei, Anlass, Auslöser, Größe, Pakete |
| Ringpuffer-Problem | Grund, Fehler |

## Paketfilter

Syntax wie bei tcpdump; die Box wendet ihn selbst an.

```text
host 192.168.178.21
host 192.168.178.21 or host 192.168.178.25
tcp port 443
udp port 53
icmp or arp
host 192.168.178.21 and not port 22
```

- Nur auf Heimnetz- und WLAN-Schnittstellen (`1-…`). Auf der Internetverbindung ignoriert die Box ihn, deshalb ist er dort gesperrt.
- Ein `host`-Filter mit IPv4-Adresse erfasst den IPv6-Verkehr des Geräts nicht.
- Passt nichts, läuft der Puffer still weiter; alte Pakete fallen trotzdem aus dem Zeitfenster.
- Lehnt die Box den Ausdruck ab, endet der Puffer ohne Datei.
- AVM dokumentiert den Filter nicht für andere Programme. Erprobt mit einer Box und einem Repeater.

## Wenn etwas nicht stimmt

| Grund im Ringpuffer-Problem | Bedeutung | Was tun |
|---|---|---|
| Bekommt nichts | Box oder Repeater liefern nichts; neue Versuche nach 5 s, 15 s, dann alle 60 s | Verbindung, Schnittstelle und Benutzerrechte prüfen |
| Sichern fehlgeschlagen | etwa noch nichts im Puffer, oder das gewählte Gerät war still | Grund in der Liste im Panel lesen |
| Filter abgelehnt | der Puffer ist beendet | Filter korrigieren, neu starten |
| Unerwartet beendet | interner Fehler, der Puffer ist aus | Protokoll von Home Assistant ansehen |
| Konnte nicht starten | Gerät belegt, über 500 MB oder ungültige Werte | Werte prüfen, neu starten |
| Auslöser gesetzt, kein Ringpuffer läuft | es würde nichts gesichert; erscheint auch, wenn du den Puffer absichtlich nur zeitweise laufen lässt | einschalten oder Auslöser leeren |

## Grenzen und Datenschutz

- Absturz oder Stromausfall: Der Inhalt des Puffers ist verloren.
- Das Größenlimit belegt Arbeitsspeicher deines Home-Assistant-Geräts.
- Die 30 neuesten Dateien bleiben, Mitschnitte und Ringpuffer zusammen; die Liste hält 10 Fehlschläge.
- Dateien liegen unter `/config/fritzbox_captures/<ID des Eintrags>/` und damit auch in Backups. Sie können Passwörter und andere private Daten enthalten.
- Zwei Sicherungen in derselben Sekunde: Die zweite schlägt fehl.

## Umstieg von 1.20.0

Die bisherigen Ringpuffer-Optionen werden beim ersten Start **einmal** übernommen; ein Autostart wird zu „eingeschaltet“. Danach stehen sie nicht mehr in den Optionen. Gehst du auf 1.20.0 zurück, sind die Ringpuffer-Einstellungen dort weg; notiere sie dir bei Bedarf vor dem Update. Lassen sie sich beim Update nicht speichern, bleiben die Optionen unverändert und die Integration startet nicht; das Protokoll nennt den Grund.

Prüfe nach dem Update die Werte und den Auslöser im Panel, und ob der Puffer läuft, falls der Autostart an war.
