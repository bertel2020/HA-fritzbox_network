# FRITZ!Box Cockpit für Home Assistant – Anleitung

[← Zurück zur Übersicht](../README.md)

Benutzerdefinierte Home-Assistant-Integration für die **Netzwerkgeräte** einer FRITZ!Box. Jedes Gerät wird über seine **MAC-Adresse** geführt, der Name folgt der FRITZ!Box, und pro Gerät gibt es Anwesenheit, Verbindungsdaten und Aktionen. Grundlage ist TR-064 (`Hosts1`, `X_AVM-DE_HostFilter1`) und die Mesh-Topologie der Box, gelesen mit [`fritzconnection`](https://github.com/kbr/fritzconnection).

Die Integration arbeitet lokal mit der FRITZ!Box. Ins Internet verbindet sie sich nur für den Verbindungstest (siehe [Datenschutz und Sicherheit](#datenschutz-und-sicherheit)).

## Inhalt

- [Voraussetzungen auf der FRITZ!Box](#voraussetzungen-auf-der-fritzbox)
- [Installation](#installation)
- [Update](#update)
- [Entfernen](#entfernen)
- [Optionen](#optionen)
- [Entitäten](#entitäten)
- [Namen und Entity-IDs](#namen-und-entity-ids)
- [Geräte löschen und ausblenden](#geräte-löschen-und-ausblenden)
- [Topologie-Karte](#topologie-karte) mit [Funk-Karte](#funk-karte), [Geräte-Karte](#geräte-karte), [VPN-Karte](#vpn-karte) und [Routen-Karte](#routen-karte)
- [Seitenpanel](#seitenpanel)
- [Ringpuffer](#ringpuffer)
- [Blueprints](#blueprints)
- [Zusammen mit der Core-Integration](#zusammen-mit-der-core-integration)
- [Datenschutz und Sicherheit](#datenschutz-und-sicherheit)
- [Markenhinweis](#markenhinweis)
- [Unterstützte Geräte](#unterstützte-geräte)
- [Anwendungsfälle](#anwendungsfälle)
- [Bekannte Einschränkungen](#bekannte-einschränkungen)
- [Fehlerbehebung](#fehlerbehebung)
- [Entwicklung und Tests](#entwicklung-und-tests)
- [Änderungsverlauf](../CHANGELOG.md)

## Voraussetzungen auf der FRITZ!Box

| # | Was | Wo |
|---|-----|----|
| 1 | TR-064 aktivieren | Heimnetz → Netzwerk → Netzwerkeinstellungen → „Zugriff für Anwendungen zulassen“ |
| 2 | Eigener FRITZ!Box-Benutzer für Home Assistant | System → FRITZ!Box-Benutzer → Recht „FRITZ!Box Einstellungen“ (für Internetsperre, Wake on LAN und andere Änderungen an der Box, etwa die feste IPv4-Adresse), ohne Zugriff aus dem Internet |
| 3 | Die Box ist der **Mesh-Master** | Ein Mesh-Repeater kennt nicht alle Geräte; die Einrichtung weist ihn ab |

Ohne das Recht „FRITZ!Box Einstellungen“ werden die Geräte trotzdem angezeigt, aber die Schalter für den Internetzugang und die Wake-on-LAN-Buttons fehlen. Ein Hinweis unter **Einstellungen → Reparaturen** erklärt das.

Voraussetzung auf der Home-Assistant-Seite ist **Home Assistant 2026.8 oder neuer**.

## Installation

### Über HACS (empfohlen)

[![HACS-Repository in My Home Assistant öffnen](https://my.home-assistant.io/badges/hacs_repository.svg)](https://my.home-assistant.io/redirect/hacs_repository/?owner=bertel2020&repository=HA-fritzbox_network&category=integration)
[![FRITZ!Box Cockpit zu My Home Assistant hinzufügen](https://my.home-assistant.io/badges/config_flow_start.svg)](https://my.home-assistant.io/redirect/config_flow_start/?domain=fritzbox_network)

1. Über den ersten Button das FRITZ!Box-Netzwerk-Repository in HACS öffnen.
2. **FRITZ!Box Cockpit** herunterladen und Home Assistant neu starten.
3. Über den zweiten Button die Integration hinzufügen. Alternativ in Home Assistant **Einstellungen → Geräte & Dienste → Integration hinzufügen → FRITZ!Box Cockpit** öffnen.

Falls der erste Button nicht funktioniert, in HACS unter **Integrationen → Benutzerdefinierte Repositories** `https://github.com/bertel2020/HA-fritzbox_network` als Kategorie **Integration** eintragen.

### Manuell

Das Verzeichnis `custom_components/fritzbox_network` nach `/config/custom_components/fritzbox_network` kopieren und Home Assistant neu starten.

### Einrichtung

Host (Standard `192.168.178.1`), Benutzer und Kennwort eingeben, optional Port und TLS. Die Seriennummer der Box wird zur Kennung des Eintrags; dieselbe Box lässt sich nicht zweimal einrichten. Home Assistant findet eine FRITZ!Box im Netz auch von selbst (SSDP) und bietet sie mit dem Anmeldeformular an; hat eine bekannte Box eine neue Adresse, übernimmt der Eintrag sie. Repeater werden nicht angeboten.

- **Neue Adresse der Box**: ⋮ am Eintrag → **Neu konfigurieren**. Adresse, Port und TLS lassen sich ändern, die Anmeldung bleibt. Eine andere Box wird abgewiesen.
- **Neues Kennwort**: Home Assistant meldet „Neu anmelden“; dem Hinweis folgen. Die Meldung kommt erst, wenn die Box die Anmeldung dreimal hintereinander abgelehnt hat.

## Update

Über HACS aktualisieren und Home Assistant neu starten. Die Entity-IDs ändern sich dabei nicht.

**Von 1.20.0 oder älter mit eingerichtetem Ringpuffer:** Mach vorher ein Backup und notiere dir die Ringpuffer-Werte aus den Optionen. Beim ersten Start ziehen sie in den Speicher der Integration um und stehen danach nicht mehr in den Optionen; ein Zurück auf die alte Version verliert sie. Prüfe sie nach dem Start im Panel unter Box › Mitschnitt, siehe [Umstieg](#umstieg-von-1200).

## Entfernen

1. Automationen, Dashboards und Blueprints entfernen, die Entitäten der Integration nutzen.
2. **Einstellungen → Geräte & Dienste → FRITZ!Box Cockpit → ⋮ → Löschen.** Geräte und Entitäten des Eintrags verschwinden damit.
3. In HACS: **FRITZ!Box Cockpit → ⋮ → Entfernen**, danach Home Assistant neu starten. Bei manueller Installation den Ordner `custom_components/fritzbox_network` löschen.
4. Optional: den Ordner `/config/fritzbox_captures` (Mitschnitte) und in der FRITZ!Box den für die Integration angelegten Benutzer löschen.

## Optionen

**Einstellungen → Geräte & Dienste → FRITZ!Box Cockpit → Konfigurieren**

Die Felder stehen in fünf Abschnitten, von denen nur der erste offen ist: **Abfrage und Anwesenheit**, **Geräte in Home Assistant**, **Gerätefilter**, **Hinweise** sowie **Schalter und Repeater**.

| Option | Standard | Bedeutung |
|--------|----------|-----------|
| Abfrageintervall | 30 s (15–300) | Wie oft die Box gefragt wird. Die Geräte kommen aus zwei Anfragen (Geräteliste, Mesh); dazu kommen wenige für die Box selbst (etwa Internet, Gast-WLAN, VPN) und seltenere. Bei wiederholten Fehlern verdoppelt sich das Intervall bis höchstens 5 Minuten. |
| Als anwesend werten für | 30 s (0–900) | Wie lange ein Gerät nach dem Offline-Gehen noch als anwesend gilt. |
| Anwesenheits-Entitäten anlegen (Gerätetracker) | an | Aus: kein Gerätetracker je Gerät, vorhandene werden entfernt (Gegenstück zu „Gerätetracking“ der Core-Integration). Die übrigen Entitäten eines Geräts, das Panel und das Ereignis für neue Geräte bleiben. |
| Gerätenamen aus der FRITZ!Box übernehmen | an | Der Name aus der Box wird zum Gerätenamen. Namen, die du in Home Assistant selbst vergibst, werden nie überschrieben. |
| Für Offline-Geräte keine Geräte anlegen | aus | Die Box merkt sich jedes Gerät, das sie je gesehen hat. Mit dieser Option entsteht ein Gerät erst, wenn das Gerät online kommt. Vorhandene Geräte bleiben. |
| Hersteller eines Geräts anzeigen | aus | Der Hersteller stammt aus der MAC-Adresse, aus einer Liste, die mit Home Assistant mitkommt; es wird nichts verschickt. Er erscheint als Hersteller des Geräts und im Ereignis für neue Geräte (`vendor`); das Seitenpanel zeigt den Hersteller auch ohne diese Option. Private (zufällige) Adressen haben keinen. Schaltest du das aus, bleibt ein bereits eingetragener Hersteller stehen. |
| Wake on LAN auch für WLAN-Geräte | aus | Ohne die Option gibt es den Button **Wake on LAN** und den Schalter **Automatisches Wake on LAN** nur für Geräte, die nicht als WLAN bekannt sind: Ein WLAN-Gerät im Standby hört das Signal meist nicht. Ausschalten entfernt nichts Angelegtes. |
| Auf lange offline Geräte hinweisen | aus | Eine Reparatur listet die Geräte auf, die länger als die Tage unten offline sind, und bietet an, sie auszublenden. Ohne deine Auswahl wird nichts ausgeblendet. Geräte ohne Zeitangabe bleiben außen vor. Geprüft wird stündlich, das erste Mal eine Minute nach dem Start. Wischst du die Reparatur weg, bleibt sie still. |
| Tage offline, bis ein Gerät als weg gilt | 30 (7–365) | Nur mit der Option darüber. |
| Warnen, wenn der DSL-Störabstand darunter bleibt | 10 dB (0–60) | Liegt der Störabstand länger als eine Stunde darunter, meldet das eine Reparatur; dieselbe Schwelle gilt für Hinweis und Farbpunkt im Panel. 0 schaltet alles ab. Nur bei DSL. |
| Geräte im Gastnetz ignorieren | aus | Gastnetz-Geräte werden nicht angelegt (vorhandene werden entfernt). |
| Geräte mit privater MAC-Adresse ignorieren | aus | Geräte mit zufälliger („privater“) MAC werden nicht angelegt (vorhandene werden entfernt). |
| Gerätefilter | alle Geräte | Alle, nur die ausgewählten oder alle außer den ausgewählten Geräten. |
| Ausgeblendete Geräte | leer | Von Hand gelöschte Geräte. Abwählen blendet ein Gerät wieder ein. |
| Schalter anlegen für | alle | Die Bereiche, deren Entitäten etwas ändern: Geräte (Internetzugang, Priorität, Wake on LAN), WLAN-Netze (Box, Repeater, Gast-WLAN und QR-Code), Portfreigaben, WireGuard-Verbindungen, statische Routen. Ein ausgeschalteter Bereich bekommt keine Schalter, und die vorhandenen werden beim Neuladen des Eintrags entfernt. Braucht das Recht „FRITZ!Box Einstellungen“. |
| Repeater steuern | keine | Repeater aus dem Mesh, die du von hier aus bedienst, siehe [Repeater steuern](#repeater-steuern). |

Die Box selbst und ihre **Repeater** sind nie gefiltert.

## Entitäten

### Pro Netzwerkgerät

| Plattform | Entität | Standard | Hinweis |
|-----------|---------|----------|---------|
| Device Tracker | (Gerätename) | an | Anwesenheit; Attribute `ip`, `mac`, `host_name`, `interface_type`, `model`, `guest`, `vpn`, `mac_list` |
| Sensor | IP-Adresse | an | |
| Sensor | Verbindung | an | `lan` oder `wlan` |
| Sensor | Access Point | an | Name der Box oder des Repeaters, an dem das Gerät hängt |
| Sensor | Online seit | an | Zeitstempel des Online-Gehens; unbekannt, solange das Gerät offline ist. Ändert sich nur beim Online-Gehen und bleibt nach einem Neustart erhalten |
| Sensor | Zuletzt online | an | Zeitstempel der letzten Abfrage, die das Gerät sah; unbekannt, solange es online ist. Ändert sich nur beim Offline-Gehen und bleibt nach einem Neustart erhalten |
| Sensor | Adresszuweisung | an | Diagnose: „Immer dieselbe“ oder „Dynamisch vergeben“. Entsteht, sobald die Box das gesagt hat; nicht für Gastgeräte |
| Sensor | Hersteller | an | Diagnose; aus der MAC-Adresse, unabhängig von der Option für den Hersteller. Nur wenn die Liste einen kennt |
| Schalter | Internetzugang | an | An = darf ins Internet. Nur mit dem Recht „FRITZ!Box Einstellungen“ und nur für Geräte mit IPv4-Adresse. Die Box meldet die Änderung manchmal erst nach etwa einer Minute; der Schalter zeigt sie bis dahin sofort an. Während einer [Zeitsperre](#seitenpanel) nennt das Attribut `blocked_until` ihr Ende. |
| Schalter | Automatisches Wake on LAN | aus | An = die Box weckt das Gerät selbst, wenn aus dem Netz etwas darauf zugreifen will. Nicht für Geräte, die als WLAN bekannt sind (außer mit der Option **Wake on LAN auch für WLAN-Geräte**). Die Einstellung steht nicht in der Geräteliste: Jeder aktivierte Schalter fragt die Box alle 10 Minuten selbst ab, einer nach dem anderen. Die Aktion ist noch nicht gegen jede Firmware geprüft |
| Schalter | Priorisierung | aus | An = der Router bevorzugt das Gerät, wenn die Leitung ausgelastet ist. Nur mit dem Recht. Gesetzt wird sie über die IPv4-Adresse wie der Internetzugang. Die Namen der Argumente liest die Integration aus der Beschreibung der Box; die Aktion selbst ist noch nicht gegen jede Firmware geprüft |
| Auswahl | Zugangsprofil | aus | Das Zugangsprofil der Box, in dem das Gerät ist, zum Beispiel „Kinder“. Nur mit dem Recht und wenn die Box Profile liefert. Gesetzt wird es über die IPv4-Adresse wie der Internetzugang; die Profilnamen werden bei jeder 20. Abfrage aus der Box gelesen. Das Listenformat der Box ist noch nicht gegen jede Firmware geprüft. Wer hier selbst wählt, beendet ein [Profil auf Zeit](#seitenpanel) |
| Button | Aktualisieren | an | Am Gerät der Box: fragt die Box sofort ab statt erst im nächsten Intervall |
| Button | Wake on LAN | aus | Nur mit dem Recht; nicht für Geräte, die als WLAN bekannt sind (außer mit der Option) |
| Binärsensor | Gastnetz | nur für Gastgeräte an | Diagnose |
| Sensor | Signalstärke | aus | in dBm, nur für WLAN-Geräte; die Sicht des Access Points auf das Gerät |
| Sensor | Link-Rate Download / Upload | aus | in Mbit/s, aus der Sicht des Geräts |
| Sensor | WAN-Bytes empfangen / gesendet | aus | Internet-Datenmenge, die die Box für das Gerät zählt, in GB. Fällt der Zähler (etwa nach einem Neustart der Box), beginnt er neu. Diagnose; entsteht, sobald die Box für das Gerät zählt |
| Sensor | WLAN-Band | aus | 2,4 / 5 / 6 GHz |
| Sensor | Netzwerkname (SSID) | aus | |

Signalstärke, Link-Rate, Band und SSID kommen aus den Mesh-Daten der Box, ohne zusätzliche Abfrage. Sie entstehen nur für Geräte, für die die Box eine Verbindung kennt, und sind Diagnose-Entitäten.

### Box und Repeater

Die FRITZ!Box und jeder Repeater sind eigene Geräte mit Modell und Firmware. Pro Gerät gibt es den Sensor **Verbundene Geräte** (Anzahl der Geräte, die an diesem Access Point hängen). Ein Repeater ist zugleich sein Eintrag in der Geräteliste, also ein einziges Gerät. Jeder Repeater hat außerdem den Binärsensor **Mesh-Verbindung** (aus, wenn die Box ihn nicht mehr in ihrem Mesh listet; nach 10 Minuten meldet das auch eine Reparatur) und den Sensor **Uplink** (woran er hängt; Attribute zu Art, Band, Signal und Raten), beide standardmäßig an. Was ein zum Steuern ausgewählter Repeater zusätzlich bekommt, steht unter [Repeater steuern](#repeater-steuern).

Das Gerät der FRITZ!Box zählt außerdem die Geräte im Netz (nach den Filtern): **Geräte online**, **Geräte offline** und **Geräte gesamt**. „Online“ folgt der Anwesenheit der Device Tracker, einschließlich der Option „Als anwesend werten“.

Die Box und jeder Repeater haben außerdem Diagnose-Sensoren für jedes ihrer WLAN-Bänder, standardmäßig aus: **Kanal**, **Kanalauslastung** (in Prozent, wie die Box sie meldet) und **Rauschen** (in dBm). Sie beantworten „warum ist das WLAN heute Abend schlecht“: ein voller Kanal oder ein hoher Rauschpegel an dem Access Point, an dem das Gerät hängt. Das Gastnetz teilt sich die Funkeinheit und steht nicht doppelt da. Sie kommen aus den Mesh-Daten, die ohnehin abgerufen werden, kosten also keine zusätzliche Anfrage.

Die Box hat außerdem eine **Update**-Entität „Firmware“: Sie zeigt die laufende Version und eine neue, wenn die Box eine anbietet (mit Link zu den Neuerungen). Die Integration fragt etwa stündlich; Mit dem Recht „FRITZ!Box Einstellungen“ hat die Entität auch den Knopf **Installieren**: Die Box spielt die angebotene Firmware ein, startet dabei neu und ist einige Minuten nicht erreichbar. Das Panel nennt die neue Version in den Hinweisen zum Netz. Meldet das Modell nichts dazu, gibt es die Entität nicht. Repeater haben keine eigene Anzeige, die Box sagt nur etwas zu sich selbst.

Besitzt die Box ein Gastnetz, gibt es einen Schalter **Gast-WLAN** am Gerät der Box, wenn der Benutzer Einstellungen ändern darf. Er zeigt den Zustand aus der Box (auch wenn du ihn dort änderst) und schaltet das Gastnetz ein und aus, zum Beispiel per Automation nachts. Die Integration findet das Gastnetz an dem Typ „guest“, den die Box für den Zugangspunkt meldet (`X_AVM-DE_GetWLANExtInfo`).

Mit demselben Recht gibt es für jedes andere WLAN-Netz einen Schalter am Gerät der Box, je Band einen: **WLAN 2,4 GHz (Netzname)** und **WLAN 5 GHz (Netzname)**, bei Boxen mit 6 GHz auch dafür. Sie sind standardmäßig an, zeigen den Zustand aus der Box und haben die Attribute `ssid`, `bssid` und `standard`. Welches Netz zu welchem Band gehört, sagt die Box; die Nummer des Dienstes spielt keine Rolle. Der Zustand wird alle 10 Abfragen gelesen, nach dem Schalten sofort angezeigt und bis zur Bestätigung durch die Box bei jeder Abfrage gelesen. **Vorsicht:** Schaltest du das WLAN aus, über das Home Assistant mit der Box verbunden ist, sperrst du dich aus. Ob die Box das Schalten an die Repeater weitergibt, ist nicht geprüft.

Die Entität **Gast-WLAN-QR-Code** (Bild) zeigt den Code, mit dem ein Handy das Gastnetz beitritt. Sie ist standardmäßig aus, **weil das Bild das Passwort enthält**: Wer die Entität sehen darf, kann dem Gastnetz beitreten. Der Code wird beim Hinzufügen erzeugt, danach stündlich und sofort nach einem neuen Passwort aus der Aktion; für ein offenes Netz wird kein Passwort abgefragt. Das Bild braucht die Bibliothek `segno`, die Home Assistant selbst installiert.

Die Box hat außerdem Sensoren für ihre **Internetverbindung**, sobald sie diese meldet: den Verbindungsstatus (Binärsensor „Internetverbindung“) und den **Durchsatz** für Download und Upload in Mbit/s, beide standardmäßig an, damit der Verlauf in Home Assistant von Anfang an da ist. Der Durchsatz wird aus den Byte-Zählern der Box zwischen zwei Abfragen berechnet. Standardmäßig aus sind die Verbindungszeit, die externe IPv4- und IPv6-Adresse und bei DSL Leitungsrate, Störabstand, Dämpfung sowie FEC- und CRC-Fehler, je für Download und Upload. Damit lassen sich Automationen bauen („IP hat sich geändert“, „Störabstand unter 8 dB“) und Verläufe über Tage ansehen. Sie kosten keine zusätzliche Anfrage, die Werte kommen aus der Abfrage der Internet-Seite. Ist bei der Box „Statusinformationen über UPnP übertragen“ ausgeschaltet, zeigt Home Assistant unter **Reparaturen** einen Hinweis; die Integration arbeitet weiter, aber Internet-Werte können fehlen.

Weitere Werte der Box, ohne zusätzliche Abfrage, wenn nichts anderes steht:

| Entität | Standard | Hinweis |
|---|---|---|
| Sensor **Letzter Neustart** | an | Zeitpunkt des letzten Starts; die Betriebszeit liest das Setup mit, danach stündlich und nach einem Ausfall |
| Sensor **Mesh-Knoten** | an | Zahl der Access Points im Mesh, die Box mitgezählt; Attribute `repeaters` und `lost_repeaters` |
| Sensor **DHCP-Bereich belegt** | an | in Prozent: Geräte mit einer Adresse im Bereich, den die Box vergibt; der Bereich wird etwa stündlich gelesen, ohne ihn gibt es die Entität nicht |
| Sensoren **Internet-Daten empfangen / gesendet** | aus | Byte-Zähler seit dem Start der Box |
| Sensoren **Leitungsrate Download / Upload** | aus | nur bei Kabel, Glasfaser und Mobilfunk; bei DSL gibt es die DSL-Werte |
| Sensoren **Leitungsrate (laut Box)** Download / Upload | aus | der Wert, den die Box als Höchstrate der Leitung meldet (Layer 1), auch bei DSL; er liegt dort zwischen Sync- und möglicher Rate und schwankt auch ohne neue Synchronisation. Entspricht dem Core-Sensor „Max. Verbindungsdurchsatz“ |
| Sensor **Internet verbunden seit** | aus | der Zeitpunkt, an dem die Verbindung aufgebaut wurde; entspricht der Verbindungszeit der Core-Integration. Bleibt zwischen den Abfragen gleich und ändert sich nur bei einer neuen Verbindung |
| Sensoren **DSL-Maximalrate Download / Upload** | aus | die erreichbare Rate der DSL-Leitung |
| Binärsensor **Leitung** | aus | ob am WAN-Anschluss ein Signal anliegt; bricht die Verbindung ab, wird er sofort gelesen |
| Sensor **CPU-Temperatur** | aus | aus der Weboberfläche der Box; ein Web-Aufruf alle 10 Abfragen, **nur solange die Entität eingeschaltet ist**; Boxen ohne den Sensor bekommen keine Entität |
| Sensoren **CPU-Auslastung** und **RAM-Auslastung** | aus | in Prozent, aus der Seite „Energiemonitor“ der Box (eine Abfrage für beide); einmal beim Einrichten, danach alle 10 Abfragen, **nur solange einer der beiden eingeschaltet ist**; Boxen ohne diese Werte bekommen keine Entitäten |
| Buttons **Box neu starten** und **Internetverbindung neu aufbauen** | aus | brauchen das Recht „FRITZ!Box Einstellungen“; ein Button fragt nicht nach, das Panel schon |
| Button **Lange offline Geräte aufräumen** | aus | blendet die Geräte aus, die länger offline sind als in den Optionen eingestellt; fragt nicht nach |

**LED-Anzeige.** Mit dem Recht „FRITZ!Box Einstellungen“ hat die Box den Schalter **LED-Anzeige** und den Regler **LED-Helligkeit** (Stufe 1 bis 3: 20, 50 und 100 %; nur wenn die Box dimmen kann). Beide sind standardmäßig **aus**: Aktiviere sie am Gerät der Box. Im Panel geht es auch ohne sie, auf der Seite **Box** in der Karte **Tasten und LEDs**. Die Box hat dafür keine dokumentierte Schnittstelle; die Integration stellt dieselbe Einstellung wie System › Tasten und LEDs › LED-Anzeige und liest sie zurück. Was jemand dort ändert, erscheint mit bis zu 10 Abfragen Verzögerung. Geprüft an einer FRITZ!Box 7590 AX. Nachts aus, morgens an:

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
      entity_id: switch.fritz_box_7590_ax_led_anzeige # deine Entität
```

**Portfreigaben schalten.** Mit dem Recht „FRITZ!Box Einstellungen“ gibt es für jede Portfreigabe der Box einen Schalter `switch.fritz_network_port_<protokoll>_<port>`, standardmäßig **aus**, weil Einschalten einen Port ins Internet öffnet. Die Box hat dafür keine eigene Aktion: Die Integration trägt die Freigabe mit demselben Protokoll und Port neu ein, mit dem anderen Zustand, nachdem sie den Eintrag frisch gelesen hat. Gelesen werden die Freigaben nur, solange mindestens ein Schalter eingeschaltet ist, alle 10 Abfragen. Auch Freigaben, die ein Gerät per UPnP geöffnet hat, stehen in der Liste; das Gerät kann sie wieder eintragen. Verschwindet eine Freigabe aus der Box, wird ihr Schalter nicht verfügbar. IPv6-Freigaben (Firewall) werden nicht geschaltet.

**Tastensperre und WPS.** Mit demselben Recht hat die Box den Schalter **Tastensperre** (er sperrt die Tasten an der Box, wie System › Tasten und LEDs › Tastensperre) und den Button **WPS starten**: Zwei Minuten lang kommt ein Gerät, an dem die WPS-Taste gedrückt wird, ohne Passwort ins WLAN. Beide sind standardmäßig **aus**; der Button fragt nicht nach, also leg ihn nicht dorthin, wo ihn jemand versehentlich drückt. Im Panel geht beides ohne sie auf der Seite **Box**: WPS steht in der Karte **Aktionen**, fragt vorher, zeigt, solange es läuft, und lässt sich abbrechen; die Tastensperre steht in **Tasten und LEDs**. Geprüft an einer FRITZ!Box 7590 AX.

**WireGuard (VPN).** Hat die Box WireGuard-Verbindungen, bekommt jede einen Binärsensor „VPN <Name>“: an, solange der Tunnel steht, mit den Attributen `kind` (`device` oder `site` für eine Kopplung zweier Netze), `enabled`, `connected_since` und `remote_network`. Eine neu auf der Box angelegte Verbindung erscheint von selbst. Neben dem Binärsensor hat jede Verbindung einen **Status**-Sensor (verbunden, ein aber nicht verbunden, aus) und einen Sensor **verbunden seit**; ein Diagnose-Sensor **Kennung** (die Stelle der Verbindung in der Liste der Box) ist aus, bis du ihn einschaltest. Die Entitäten kennen eine Verbindung an ihrem **Namen**: Die Box nummeriert ihre Verbindungen nach der Stelle in der Liste, ein Löschen schiebt die übrigen nach oben, und der Name hält jede Entität bei ihrer Verbindung. Benennst du eine Verbindung auf der Box um, entsteht eine neue Entität und die alte bleibt nicht verfügbar (von Hand entfernen); heißen zwei Verbindungen gleich, kommt die Kennung zum Schlüssel dazu. Auf dem Dashboard zeigt die [VPN-Karte](#vpn-karte) dasselbe mit Schaltern. Im Seitenpanel gibt es dann den Reiter **VPN** (`#/vpn`) mit den Verbindungen, ihrem Zustand (verbunden, ein aber nicht verbunden, aus) und den Geräten, die per VPN ins Heimnetz kommen. Die Daten kommen aus der Oberfläche der Box, sie braucht dasselbe Konto wie die anderen Lesezugriffe darauf. Datenmenge und letzten Kontakt je Tunnel nennt die Box nicht; für den Verkehr nimm unter Box › Mitschnitt die WireGuard-Schnittstelle auf. Der private Schlüssel und die Pre-Shared-Keys, die dieselbe Seite der Box enthält, werden nie gelesen. Jede Verbindung hat außerdem einen Schalter „VPN <Name> aktiviert“ (und der VPN-Reiter eine Schaltfläche), sofern das Konto Einstellungen ändern darf. Ausschalten beendet den Tunnel; die Integration liest die Verbindung zurück und meldet einen Fehler, wenn die Box die Änderung nicht übernommen hat.

Das Gerät der FRITZ!Box hat außerdem drei Diagnose-Sensoren, standardmäßig aus: **Letzte Aktualisierung** (die letzte erfolgreiche Abfrage), **Fehlgeschlagene Abfragen** (wie viele Abfragen in Folge scheiterten) und **Mesh-Status** (ob die Mesh-Topologie bei der letzten Abfrage mitkam). Sie bleiben verfügbar, auch wenn die Box nicht erreichbar ist.

**Statische Routen.** Mit dem Recht „FRITZ!Box Einstellungen“ hat jede statische IPv4-Route der Box (Heimnetz › Netzwerk › Netzwerkeinstellungen › IPv4-Routen) einen Schalter „Route <Netz>“, zum Beispiel `10.8.0.0/24`. Er ist an, solange die Route eingeschaltet ist, und hat die Attribute `network`, `gateway`, `gateway_device`, `gateway_online`, `interface` und `metric`. Die Box nennt nur die von Hand eingetragenen Routen, nicht die, die sie selbst anlegt. Die Routen werden nicht bei jedem Abruf gelesen, sondern alle 10 (bei 30 Sekunden also etwa alle 5 Minuten) und sofort nach jedem Schalten, Anlegen oder Löschen im Panel oder durch den Schalter; was jemand in der Box ändert, erscheint also mit bis zu 5 Minuten Verzögerung. Eine neue Route bekommt beim nächsten Lesen ihren Schalter. Ein Schalter, dessen Route die Box in zwei Lesungen hintereinander nicht mehr nennt, wird entfernt; in der Zwischenzeit ist er nicht verfügbar. Misslingen drei Lesungen hintereinander, werden die Schalter nicht verfügbar. Das Schalten liest die Routen zurück und meldet einen Fehler, wenn die Box die Änderung nicht übernommen hat. Anlegen und Löschen geht im Panel unter Netzwerk › Routen; die [Routen-Karte](#routen-karte) zeigt die Routen auf dem Dashboard und schaltet sie.

### Ringpuffer-Entitäten

Für den [Ringpuffer](#ringpuffer) hat das Gerät der Box diese Entitäten, alle standardmäßig an. Jeder [gesteuerte Repeater](#repeater-steuern) hat denselben Satz an seinem Gerät; dort sind nur die Sensoren von Anfang an an.

| Plattform | Entität | Auf einem Repeater | Hinweis |
|---|---|---|---|
| Schalter | Ringpuffer | aus | startet und beendet ihn; ein eingeschalteter kommt nach Neuladen und Neustart wieder |
| Button | Ringpuffer sichern | aus | sichert, ohne zu beenden; meldet einen Fehler, wenn nichts läuft |
| Schalter | Ringpuffer: beim Neuladen und Stopp sichern | nur an der Box | an: für alle Puffer, auch als Häkchen im Panel |
| Auswahl | Ringpuffer-Schnittstelle | aus | Name mit Kennung, in der Sprache von Home Assistant; die Kennung steht im Attribut `interface`. Gilt ab dem nächsten Start, ebenso die drei folgenden Einstellungen |
| Zahl | Ringpuffer-Dauer | aus | 1 bis 30 Minuten |
| Zahl | Ringpuffer-Größenlimit | aus | 1 bis 500 MB |
| Text | Ringpuffer-Paketfilter | aus | höchstens 255 Zeichen; ein längerer aus dem Panel bleibt unangetastet |
| Binärsensor | Ringpuffer läuft | an | Diagnose; die Attribute nennen Start, Einstellungen, gehaltene Menge und Fehler |
| Binärsensor | Ringpuffer-Problem | an | Diagnose; Attribute `reason` und `error` |
| Sensor | Letzte Ringpuffer-Sicherung | an | Diagnose; Zeitstempel mit Datei, Anlass, Auslöser, Größe und Paketen |

Die Gründe des Problem-Sensors stehen unter [Wenn etwas nicht stimmt](#wenn-etwas-nicht-stimmt). Entity-IDs an der Box:

| Name | Entität der Box |
|---|---|
| Ringpuffer | `switch.fritz_network_ring_buffer` |
| Ringpuffer sichern | `button.fritz_network_ring_save` |
| Ringpuffer-Schnittstelle | `select.fritz_network_ring_interface` |
| Ringpuffer: beim Neuladen und Stopp sichern | `switch.fritz_network_ring_save_on_end` |
| Ringpuffer-Dauer | `number.fritz_network_ring_minutes` |
| Ringpuffer-Größenlimit | `number.fritz_network_ring_size` |
| Ringpuffer-Paketfilter | `text.fritz_network_ring_filter` |
| Ringpuffer läuft | `binary_sensor.fritz_network_ring_running` |
| Ringpuffer-Problem | `binary_sensor.fritz_network_ring_problem` |
| Letzte Ringpuffer-Sicherung | `sensor.fritz_network_ring_last_save` |

Bei Repeatern heißen die IDs `…fritz_<MAC>_ring_…`; Schalter, Knopf und Werte sind dort anfangs deaktiviert, die Sensoren aktiv.

| Sensor | Attribute |
|---|---|
| Ringpuffer läuft | Gestartet durch, Läuft seit, Schnittstelle, Minuten, Größenlimit (MB), Paketfilter, Gerät, Gehalten (s), Gehalten (MB), Fehler (Gehaltenes jede Minute neu, nicht im Verlauf) |
| Letzte Ringpuffer-Sicherung | Datei, Anlass, Auslöser, Größe, Pakete |
| Ringpuffer-Problem | Grund, Fehler |

### Aktionen

Bei mehreren Boxen nennt `config_entry_id` (im Editor das Feld „Box“) bei `capture`, `ring_save`, `set_route`, `set_guest_wifi_password` und `enable_guest_wifi` die gemeinte Box; kommt mehr als eine in Frage, meldet die Aktion einen Fehler, statt eine auszuwählen. Das Gerät der FRITZ!Box als Ziel von `capture` zeichnet den ganzen Verkehr dieser Box auf.

`set_name` und `wake_on_lan` brauchen das Recht „FRITZ!Box Einstellungen“ und nehmen ein Gerät, eine Entität oder einen Bereich als Ziel. `capture` braucht den Zugriff auf die Weboberfläche der Box (geprüft ist es mit dem Recht „FRITZ!Box Einstellungen“) und nimmt ein Gerät nur als Ziel, wenn der Mitschnitt auf dieses beschränkt sein soll.

| Aktion | Was sie tut |
|--------|-------------|
| `fritzbox_network.set_name` | Benennt das Gerät in der FRITZ!Box selbst um (`name`). Der Name in Home Assistant folgt, wenn Namen übernommen werden; Entity-IDs ändern sich nie. Abgelehnt bei Geräten, deren Namen die Box nicht ändern lässt. |
| `fritzbox_network.wake_on_lan` | Sendet das Wake-on-LAN-Signal der Box an das Gerät, ohne den (standardmäßig deaktivierten) Button. |
| `fritzbox_network.block_internet` | [Sperrt Geräte auf Zeit](#seitenpanel) vom Internet; die Freigabe kommt von allein. Ziel sind Geräte, Entitäten, Bereiche oder Labels dieser Integration, dazu genau eines von `duration` (Dauer) oder `until` (Ende, ohne Zeitzone gilt die von Home Assistant), höchstens 7 Tage. Braucht das Recht „FRITZ!Box Einstellungen“; nur für Administratoren und Automationen. Bereits gesperrte Geräte bleiben, wie sie sind; ist jedes Ziel bereits gesperrt, meldet die Aktion einen Fehler. |
| `fritzbox_network.set_temporary_access_profile` | Gibt Geräten für eine Weile ein anderes [Zugangsprofil](#seitenpanel); danach kommt von allein das vorherige zurück. Ziel wie bei `block_internet`, dazu `profile` (der Name, wie ihn die Auswahl „Zugangsprofil“ zeigt) und genau eines von `duration` oder `until` (ohne Zeitzone gilt die von Home Assistant), höchstens 7 Tage. Braucht das Recht „FRITZ!Box Einstellungen“; nur für Administratoren und Automationen. Antwortet auf Wunsch (`return_response`) mit `pending`, siehe unten. |
| `fritzbox_network.enable_guest_wifi` | Schaltet das Gast-WLAN ein und am Ende wieder aus: `duration` oder `until`, höchstens 7 Tage. Ein Gast-WLAN, das ohne Ende an ist, bleibt unangetastet (Fehlermeldung). Ein zweiter Aufruf setzt das Ende neu. |
| `fritzbox_network.set_route` | Schaltet eine statische IPv4-Route der Box ein oder aus (`network`, zum Beispiel `10.8.0.0/24`, und `enabled`). Braucht das Recht „FRITZ!Box Einstellungen“ und keinen Zielbereich; die Box wird danach gefragt, ob die Route den Zustand hat, und die Aktion meldet einen Fehler, wenn nicht. Die Routen zeigt das Panel unter Netzwerk › Routen; angelegt und gelöscht werden sie im Panel (mit Prüfung der Eingaben und Rückfrage beim Löschen). |
| `fritzbox_network.set_guest_wifi_password` | Setzt das Passwort des Gast-WLANs: `password` (8 bis 63 Zeichen) oder, ohne Passwort, ein zufälliges der Länge `length` (8 bis 63, vorbelegt 12). Antwortet mit dem Passwort (`return_response`). Braucht das Recht „FRITZ!Box Einstellungen“. Die Integration schreibt das Passwort nicht ins Log; bei eingeschaltetem Debug-Logging für `fritzconnection` steht aber die Anfrage an die Box dort, und ein von dir angegebenes Passwort steht in Traces und im Ereignisprotokoll. |
| `fritzbox_network.capture` | Startet einen Paketmitschnitt im Hintergrund: `interface` (Name der Schnittstelle in der Box, vorbelegt `1-lan`; die Liste zeigt das Panel unter Box › Mitschnitt), `duration` in Sekunden (5 bis 600) und `size` in MB, dazu wahlweise ein Paketfilter in `filter`. Mit einem Gerät als Ziel bleibt nur dessen Verkehr. Meldet einen Fehler, wenn schon ein Mitschnitt läuft. Die Datei erscheint im Panel unter Box › Mitschnitt. |
| `fritzbox_network.ring_save` | Sichert, was ein Ringpuffer hält; er zeichnet weiter auf. Ohne Ziel der der Box, mit `all` alle laufenden; als Ziel auch das Gerät eines Repeaters oder eine seiner Ringpuffer-Entitäten. `delay` (0 bis 1790 Sekunden) zeichnet erst weiter auf; ein zweiter Aufruf während des Wartens kommt nicht dazu. Meldet einen Fehler, wenn keiner läuft. |
| `fritzbox_network.remove_unavailable_vpn` | Entfernt die Entitäten von WireGuard-Verbindungen, die es auf der Box nicht mehr gibt (gelöschte oder umbenannte). Tut nichts, solange die Box keine Liste der Verbindungen nennt. |

Beispiel: das Tablet für eine Stunde sperren.

```yaml
action: fritzbox_network.block_internet
target:
  entity_id: switch.tablet_internetzugang
data:
  duration:
    hours: 1
```

Statt `duration` geht auch ein Ende, zum Beispiel `until: "2027-01-15 07:00:00"`. Freigeben geht über den Schalter „Internetzugang“; eine eigene Aktion dafür gibt es nicht. Ein neuer Aufruf ersetzt das bisherige Ende.

Beispiel: das Tablet für zwei Stunden in das Profil „Kinder“ setzen.

```yaml
action: fritzbox_network.set_temporary_access_profile
target:
  entity_id: select.tablet_zugangsprofil
data:
  profile: Kinder
  duration:
    hours: 2
```

Läuft schon eine Zeit, ersetzt ein neuer Aufruf Profil und Ende; gemerkt bleibt das Profil von vor der ersten Zeit. Nennst du genau dieses vorherige Profil, wird sofort zurückgestellt. Lässt sich die Box dann nicht beschreiben, ist das kein Fehler: Die Integration versucht es nach jeder gelungenen Abfrage erneut, und die Antwort nennt diese Geräte unter `pending` (zum Beispiel `{"pending": ["Tablet"]}`, sonst `{"pending": []}`). Sind mehrere Geräte Ziel und scheitert eines, werden die übrigen trotzdem gesetzt; die Fehlermeldung nennt die gescheiterten. Ein Gerät, das das Profil ohne laufende Zeit schon hat, zählt als gescheitert.

### Ereignisse

Wird ein Gerät in der Box umbenannt, löst Home Assistant das Ereignis `fritzbox_network_device_renamed` aus, mit `mac`, `old_name` und `new_name`.

Listet die Box ein Gerät, das sie vorher nicht gelistet hat, löst Home Assistant das Ereignis `fritzbox_network_new_device` aus, mit `mac`, `name`, `ip` und `vendor` (leer, solange die Hersteller-Option aus ist). Damit lässt sich eine Benachrichtigung über neue Geräte im Netz bauen. Was die Box beim Start listet, löst kein Ereignis aus: Geräte, die dazukamen, während Home Assistant aus war, werden nicht gemeldet (im [Seitenpanel](#seitenpanel) stehen sie trotzdem als neu), ebenso wenig Geräte, die ein Filter ausschließt.

Wechselt ein Gerät zu einem anderen Access Point (der Box oder einem Repeater), löst Home Assistant `fritzbox_network_device_roamed` aus, mit `mac`, `name`, `old_ap`, `old_ap_mac`, `new_ap`, `new_ap_mac`, `link_type`, `band` und `signal_dbm`. Der neue Access Point muss in zwei Abfragen hintereinander erscheinen, damit ein Gerät, das zwischen zweien hin- und herspringt, nicht bei jeder Abfrage auslöst; bei der Standardabfrage geht ein sehr kurzer Besuch verloren. Das erste Sehen eines Geräts ist kein Wechsel. Nutze es für Anwesenheit nach Raum: Der Access Point eines Repeaters verrät, wo im Haus ein Handy ist.

Die Internetverbindung löst `fritzbox_network_internet_disconnected` aus, wenn die Box sie verliert, `fritzbox_network_internet_reconnected`, wenn sie neu aufgebaut wird (auch wenn die Box zwischen zwei Abfragen neu verbunden hat, was die Online-Zeit verrät), und `fritzbox_network_internet_ip_changed` mit `old_ip` und `new_ip`, wenn sich die externe IPv4-Adresse ändert. Sie stehen auch im Logbuch, ohne die Adressen. Die erste Abfrage nach dem Start von Home Assistant löst nichts aus.

Auch die Ereignisse zum Umbenennen, zu neuen Geräten und zum Wechsel des Access Points erscheinen im **Logbuch** (zum Beispiel „phone moved from FRITZ!Repeater to FRITZ!Box“) und im Verlauf des Trackers des Geräts. Die Rohdaten siehst du, wenn du unter **Werkzeuge → Ereignisse** den Ereignisnamen abhörst.

## Namen und Entity-IDs

Die Entity-ID entsteht einmal, beim Anlegen, aus der MAC-Adresse ohne Doppelpunkte:

- Tracker: `device_tracker.fritz_3c2af4a1b2c3`
- übrige Entitäten: `<Plattform>.fritz_3c2af4a1b2c3_<Schlüssel>`, z. B. `sensor.fritz_3c2af4a1b2c3_ip_address`, `switch.fritz_3c2af4a1b2c3_internet_access`

Danach ändert Home Assistant sie nie von selbst. Der **Name** dagegen folgt der Box: Der Name in der FRITZ!Box (Anzeigename, sonst Hostname, sonst `fritz_<MAC>`) wird zum Gerätenamen, und die Entitäten zeigen ihn mit. Ein Name, den du in Home Assistant am Gerät selbst vergibst, hat Vorrang und wird nie überschrieben.

Ein Laptop mit LAN und WLAN hat zwei MAC-Adressen und steht in der Box zweimal. Hier sind es deshalb zwei Geräte.

## Geräte löschen und ausblenden

**Gerät löschen** am Gerät in Home Assistant geht für alle Geräte, die **gerade nicht online** sind. Das gelöschte Gerät landet in der Liste der ausgeblendeten Geräte, denn die Box führt Offline-Geräte dauerhaft und würde es sonst beim nächsten Abruf zurückbringen. Abgelehnt werden die Box, Repeater und Geräte, die gerade online sind.

**Gerät löschen** in Home Assistant betrifft nur Home Assistant; in der Box bleibt das Gerät stehen. Soll es auch dort verschwinden, entferne es im Seitenpanel und wähle **Auch in der FRITZ!Box löschen** (siehe [Seitenpanel](#seitenpanel)), oder lösche es in der Box über das Papierkorb-Symbol unter **Heimnetz → Netzwerk → Netzwerkverbindungen**.

Schließt ein Filter in den Optionen ein Gerät aus, werden dessen Gerät und Entitäten beim nächsten Abruf entfernt. Sie kommen zurück, wenn der Filter sie wieder einschließt.

## Topologie-Karte

Mit der Integration kommen fünf Dashboard-Karten, die Topologie-Karte und vier weitere: [Funk](#funk-karte), [Geräte](#geräte-karte), [VPN](#vpn-karte) und [Routen](#routen-karte). Die Topologie-Karte zeigt auf einen Blick, wer an welchem Access Point hängt: die Box und jeder Repeater als Gruppe, darunter die Geräte mit Online-Punkt, WLAN oder LAN und Signal. Geräte, die online sind, stehen oben. Suche, Filter, Details und Aktionen gibt es im [Seitenpanel](#seitenpanel): Ein Tipp auf ein Gerät öffnet dessen Seite dort, ein Tipp auf die Überschrift die Übersicht.

Füge sie im Dashboard-Editor unter **Karte hinzufügen → FRITZ!Box Cockpit topology** hinzu, oder per YAML:

```yaml
type: custom:fritzbox-network-topology-card
title: Netzwerk
```

| Option | Bedeutung |
|--------|-----------|
| `title` | Überschrift der Karte |
| `entry_id` | Nur bei mehr als einer Box nötig: die ID des Config-Eintrags |
| `collapsed` | `true`: die Access Points starten zugeklappt (Standard `false`) |
| `max_height` | Maximale Höhe der Liste in Pixel, danach scrollt sie; 0 oder leer: keine Grenze |
| `weak_threshold` | Schwaches Signal bei diesem Wert in dBm oder darunter (−100 bis −40, Standard −75) |

Alle Optionen stehen auch im visuellen Editor der Karte. Die Optionen `default_filter`, `compact`, `hide_vendor`, `hide_rate`, `hide_signal`, `hide_radio` und `tap_action` einer früheren Version gibt es nicht mehr; bestehende Karten laden weiter, die Werte werden ignoriert.

Ein Gerät hängt an einer schwachen Verbindung, wenn es online ist, per WLAN verbunden ist und sein Signal −75 dBm oder schwächer ist (einstellbar mit `weak_threshold`); die Karte markiert es mit einem Warnsymbol, das den dBm-Wert zeigt. Kabelgeräte gelten nie als schwach. Die Rate spielt dafür keine Rolle: Viele Geräte funken im Leerlauf bewusst langsam. Die Zahlen neben einem Access Point sind angezeigt / gesamt; weil die Karte weder sucht noch filtert, sind beide gleich. Geräte, die die Box keinem Access Point zuordnet, stehen am Ende. Ohne Mesh-Topologie gibt es keine Access Points, und alle Geräte stehen in dieser Gruppe. Kanal und Auslastung der Funkmodule zeigt die [Funk-Karte](#funk-karte), Aktionen wie Internet sperren die [Geräte-Karte](#geräte-karte).

Die Karte braucht ein Administratorkonto, weil sie MAC- und IP-Adressen zeigt. Sie lädt sich selbst; nach dem Update bringt ein harter Reload des Browsers die neue Version.

### Funk-Karte

<p align="center"><img src="../screenshots/radio-light.png" alt="Funk-Karte" width="45%"></p>

Die Funk-Karte zeigt pro Access Point und Band den Kanal, die Auslastung als Balken (ab 70 % in Warnfarbe), das Rauschen und die Zahl der Geräte, die gerade online auf diesem Band sind. Damit siehst du, welches Funkmodul überlastet ist oder auf einem lauten Kanal sitzt. Die Daten kommen aus der Mesh-Topologie der Box; die Funk-Sensoren musst du dafür nicht aktivieren.

```yaml
type: custom:fritzbox-network-radio-card
```

| Option | Bedeutung |
|--------|-----------|
| `title` | Überschrift der Karte |
| `entry_id` | Nur bei mehr als einer Box nötig: die ID des Config-Eintrags |
| `hide_noise` | Rauschen ausblenden (Standard `false`) |
| `hide_clients` | Anzahl der Geräte ausblenden (Standard `false`) |

Die Box meldet nicht für jedes Band Auslastung und Rauschen; fehlende Werte bleiben leer. Ohne Mesh-Topologie zeigt die Karte „Die Box meldet keine Funkdaten.“ Auf schmalen Karten (bis 400 px) fällt das Rauschen weg.

### Geräte-Karte

<p align="center"><img src="../screenshots/devices-light.png" alt="Geräte-Karte" width="45%"></p>

Die Geräte-Karte zeigt ausgewählte Geräte mit Status, Access Point, Link-Rate und Signal und den Aktionen **Internet sperren oder freigeben**, Priorisierung und Wake on LAN. Bei zwei oder mehr Geräten mit Internetschalter kommt ein Knopf dazu, der alle auf einmal sperrt (wenn alle online dürfen) oder freigibt (sonst die gesperrten). Die Aktionen sind dieselben Schalter und Buttons wie am Gerät und brauchen dasselbe Recht „FRITZ!Box Einstellungen“; eine Aktion erscheint nur, wenn ihre Entität existiert und aktiviert ist.

```yaml
type: custom:fritzbox-network-device-card
title: Kinder
entities:
  - device_tracker.fritz_3c2af4a1b2c3
  - device_tracker.fritz_3c2af4a1b2c4
```

| Option | Bedeutung |
|--------|-----------|
| `entities` | Die Device Tracker der Geräte, in der Reihenfolge der Karte. Im Editor als Auswahl. Ein Gerät, das es nicht mehr gibt, steht als „Unbekanntes Gerät“ da |
| `title` | Überschrift der Karte |
| `label` | Eine Gruppe (Label): zeigt zusätzlich jedes Gerät dieser Gruppe, auch später hinzugefügte |
| `entry_id` | Nur bei mehr als einer Box nötig |
| `hide_rate`, `hide_signal` | Rate oder Signal ausblenden (Standard `false`) |

Ein Tipp auf den Namen öffnet den Detaildialog von Home Assistant zum Gerätetracker. Auf schmalen Karten (bis 400 px) fallen Rate und Name des Access Points weg. Alle Karten brauchen wie die Topologie-Karte ein Administratorkonto und laden sich selbst.

### VPN-Karte

<p align="center"><img src="../screenshots/vpncard-light.png" alt="VPN-Karte" width="45%"></p>

Die VPN-Karte zeigt die WireGuard-Verbindungen der Box, getrennt nach Geräten und Standortverbindungen, mit Zustand (Verbunden, Bereit, Aus), Dauer und einem Schalter je Verbindung. Darunter stehen die Geräte, die von außen im Heimnetz sind. Der Schalter erscheint nur bei Verbindungen, die sich ändern lassen, und braucht das Recht „FRITZ!Box Einstellungen“. Ausschalten beendet den Tunnel. Ein Link unten führt zur Seite VPN im Seitenpanel.

```yaml
type: custom:fritzbox-network-vpn-card
title: VPN
```

| Option | Bedeutung |
|--------|-----------|
| `title` | Überschrift der Karte |
| `entry_id` | Nur bei mehr als einer Box nötig |
| `show_remote` | Den Block „Von außen im Heimnetz“ zeigen (Standard `true`) |
| `only_active` | Ausgeschaltete Verbindungen ausblenden (Standard `false`) |

### Routen-Karte

<p align="center"><img src="../screenshots/routescard-light.png" alt="Routen-Karte" width="45%"></p>

Die Routen-Karte zeigt die statischen Routen der Box als „Ziel → Gateway“ mit dem Gerät des Gateways, seinem Zustand, der Metrik und einem Schalter je Route. Zeigt eine eingeschaltete Route auf ein Gateway, das offline ist, steht oben ein Hinweis. Die Routen werden beim Anzeigen einmal von der Box gelesen. Anlegen und Löschen bleiben im Seitenpanel; ein Link führt dorthin.

```yaml
type: custom:fritzbox-network-routes-card
```

| Option | Bedeutung |
|--------|-----------|
| `title` | Überschrift der Karte |
| `entry_id` | Nur bei mehr als einer Box nötig |

## Seitenpanel

Mit der Integration kommt ein Eintrag **FRITZ!Box** in der Seitenleiste; er öffnet das Panel „FRITZ!Box Cockpit“. Es zeigt das ganze Netz und die Box und ist nur für Administratoren sichtbar. Die Geräte kommen über dieselbe Verbindung wie bei den Dashboard-Karten, ohne zusätzliche Abfrage; manche Seiten (etwa Box, WLAN, Routen, Portfreigaben und Protokoll) fragen beim Öffnen selbst bei der Box nach. Antwortet die Box nicht mehr, steht oben im Kopf „Keine Antwort seit …“ mit der Zeit der letzten Antwort; die angezeigten Werte sind dann so alt.

**Übersicht.** Das Panel startet auf der **Übersicht** (`#/` oder `#/overview`), dem ersten Tab. Oben stehen Kacheln für **Internet** (Download jetzt, verbunden seit), **Geräte** (online von allen, neue und gesperrte), **WLAN** (Geräte im WLAN und das Urteil des Funk-Checks), **Box** (läuft seit, CPU-Last und Temperatur, sobald gelesen) und, wenn FRITZ!Box Telefon gefunden wird, **Telefon** (Anrufe heute, verpasste, neue Nachrichten, nicht angemeldete Rufnummern); jede Kachel öffnet ihre Seite, viele zeigen den Verlauf als kleine Linie oder Balken. Darunter sammelt **Auffälligkeiten** in einer Liste, was die einzelnen Seiten melden: die Hinweise zur Verbindung, eine Box, die neu startet oder danach nicht antwortet, Funk und Mesh, eine neue Firmware, Routen ins Leere, offene Portfreigaben, neue und lange offline Geräte und vom Telefon verpasste Anrufe, neue Nachrichten und nicht angemeldete Rufnummern. Jede Zeile nennt den Text der Seite und hat einen Link dorthin; ist nichts auffällig, steht dort „Alles in Ordnung“. Unter **Letzte 24 Stunden** stehen Ereignisse der Internetverbindung, neue Geräte, ein Neustart der Box und An- oder Abmeldungen von Rufnummern; die Karte **Datenverbrauch** nennt die fünf Geräte mit dem größten Volumen (Tag, Woche, Monat). **Schnellaktionen** sind **Verbindung prüfen** (öffnet den Verbindungstest und startet ihn), **Geräte neu einlesen** (fragt die Box sofort ab), **Neu verbinden** und **Box neu starten** (beide fragen vorher und brauchen das Recht, Einstellungen zu ändern) und, wenn die Box ein Gastnetz hat, ein Schalter **Gast-WLAN**. Für Box, WLAN, Routen und Portfreigaben liest die Übersicht dieselben Daten wie deren Seiten, beim Öffnen höchstens alle 5 Minuten, mit **Geräte neu einlesen** sofort.

**Ringpuffer in der Übersicht.** Braucht ein Ringpuffer der Box oder eines Repeaters Aufmerksamkeit (er bekommt nichts, die Anmeldung wird abgelehnt, er endete, eine Sicherung schlug fehl oder ein Auslöser ist gesetzt, ohne dass einer läuft), steht das unter **Auffälligkeiten**, und der Tab **Box** trägt einen orangen Punkt. **Letzte 24 Stunden** nennt je Gerät die letzte Sicherung samt Auslöser sowie fehlgeschlagene Sicherungen und abgelehnte Paketfilter. Läuft alles, trägt der Tab **Box** einen blauen Ring, und die Kachel **Box** sagt, dass Ringpuffer laufen. Solange ein einzelner Mitschnitt läuft, trägt der Tab **Box** einen pulsierenden roten Punkt, und die Übersicht zeigt ihn ganz oben mit der Restzeit; danach steht er unter **Letzte 24 Stunden**.

**Suche und Befehle.** `Strg`+`K` (am Mac `⌘`+`K`) oder die Lupe im Kopf öffnet eine Suche über alles: **Geräte** (Name, IP, MAC, Hostname, Hersteller und frühere IPv4-Adressen), **Seiten** (auch die Unterseiten und die Einstellungen, auf Deutsch und Englisch) und **Aktionen** (Verbindung prüfen, Internet neu verbinden, Box neu starten, Mitschnitt, Gastzugang auf Zeit, LED-Anzeige, WPS, Tastensperre, Darstellung; zum besten Gerätetreffer „Verkehr von … mitschneiden“). Mit `↑` `↓` wählst du, `Enter` öffnet, `Tab` springt zur nächsten Gruppe, `Esc` schließt und gibt den Fokus zurück. Auf schmalen Bildschirmen füllt die Suche den ganzen Bildschirm. Die Taste `/` springt wie bisher in die Suche der Geräteliste.

**Links mit Vorauswahl.** Eine Adresse kann sagen, was die Seite gewählt zeigen soll: `#/device/<MAC>` öffnet ein Gerät (die MAC auch mit Doppelpunkten), `#/capture?mac=<MAC>` den Mitschnitt mit dem Gerät vorgewählt, `#/net?filter=new` die Geräteliste mit einem Filter (`online`, `offline`, `wlan`, `lan`, `guest`, `private`, `blocked`, `weak`, `new`, `stale`, `unassigned`, `update`) und `#/net?q=<Text>` mit einer Suche. Die Suche, die Übersicht und „Mitschneiden“ auf der Geräteseite nutzen dieselben Adressen.

**Box.** Oben stehen sechs Kacheln: Läuft seit, Letzter Neustart und FRITZ!OS, darunter CPU-Auslastung, CPU-Temperatur und RAM-Auslastung. Darunter zeigt je ein Diagramm den Verlauf dieser drei Werte; mit der Maus (am Handy durch Antippen und Ziehen, mit der Tastatur durch die Pfeiltasten) liest du einen Wert ab, und ein Schalter wählt **Tag**, **Woche** oder **Monat**. Den **Tag** hält die Box selbst vor, das Panel liest ihn beim Öffnen der Seite, ohne etwas zu speichern. **Woche** und **Monat** hat die Box nicht: Home Assistant schreibt sie mit, **wenn du die Aufzeichnung neben dem Schalter einschaltest** (standardmäßig aus). Sie fragt die Box alle 5 Minuten und behält die Werte einen Monat; vor dem Einschalten gibt es keine Werte, die Diagramme bleiben dort leer. Die Daten liegen in `/config/.storage/fritzbox_network.utilization.<Eintrag>` und verschwinden mit dem Eintrag. Daneben stehen **Neu starten** (fragt vorher nach) und die Karte **Anschluss**: ob die Leitung synchron ist und die Zähler seit dem Neustart, mit einem Link zu Internet › Verbindung, wo Leitungsqualität, Adressen und **Neu verbinden** stehen. Über der Seite schaltest du zwischen **Status**, **Verbindungstest**, **Protokoll** und **Mitschnitt** um.

**Laden und Fehler.** Solange eine Seite ihre Daten liest, steht dort eine graue Platzhalter-Karte. Kann sie sie nicht lesen, nennt eine Karte den Grund und hat den Knopf **Erneut versuchen**, der genau diese Daten noch einmal liest; dasselbe gilt, wenn das Panel selbst keine Verbindung bekommt.

**Telefon.** Ist die Integration „FRITZ!Box Telefon“ (`fritzbox_phone`) eingerichtet, hat das Panel einen Reiter **Telefon** nach Box. Er liest nur deren Entitäten und ruft deren Aktionen auf: Tageszahlen, Anrufliste mit Filtern, Anrufbeantworter mit Player, Telefonbuch (standardmäßig eingeklappt; ein Tipp auf die Überschrift öffnet es, dann nach Alle, VIP oder Mit Anrufen filtern, suchen, anrufen, sehen, wie oft ein Kontakt angerufen hat, und Kontakte anlegen, bearbeiten und löschen; „Ins Telefonbuch“ an einem Anruf kann die Nummer auch zu einem vorhandenen Kontakt hinzufügen. Bearbeiten, Löschen und das Hinzufügen zu einem Kontakt brauchen ein aktuelles `fritzbox_phone`), ein Banner für laufende Anrufe, Wählen, Sperren und eine Statistik (Anrufe pro Tag, Stoßzeiten, Gesprächszeit, Verpasst-Quote, Top-Anrufer). Soweit `fritzbox_phone` sie liefert, gibt es außerdem Karten für Rufumleitungen (Schalter, auch für eine Weile), Rufnummern, Telefone (Telefon der Wählhilfe umstellen, klingeln lassen) und die Rufsperre. Ohne den **Anrufverlauf** von `fritzbox_phone` reicht die Statistik nur so weit wie die Anrufliste dort (Standard 7 Tage und 50 Anrufe); mit eingeschaltetem Anrufverlauf reicht sie weiter zurück und bietet auch Quartal und Jahr. Die Seite nennt, bis wann die Daten zurückreichen. Der Datenschutzmodus von `fritzbox_phone` gilt auch hier: Namen und Nummern erscheinen als Punkte, bis du eine Zeile antippst. Beim Wählen klingelt zuerst das Telefon der Wählhilfe der Box; meldet `fritzbox_phone` (ab 2.4) die Telefone, wählst du im Dialog **Anrufen** auch, welches klingelt. Passt die Seriennummer des Eintrags von `fritzbox_phone` nicht zur gewählten Box, gehört er aber zu einer anderen Box desselben Mesh (etwa der mit der DECT-Basis), vermerkt die Seite „im Mesh“. Sonst fragt sie „andere Box?“; **Hinweis ausblenden** entfernt diese Frage in diesem Browser. Ohne `fritzbox_phone` bleibt der Reiter oben, ist aber etwas blasser; in der Leiste unten auf schmalen Bildschirmen steht er nur, wenn `fritzbox_phone` gefunden wird: Seine Seite sagt, ob die Integration fehlt oder nur noch eingerichtet werden muss, und verlinkt auf HACS (Repository hinzufügen) und auf das Einrichten. **Tab ausblenden** versteckt den Reiter in diesem Browser, bis die Integration läuft; unter `#/phone` ist die Seite weiter erreichbar und blendet ihn wieder ein.

**Netzwerk.** Der Tab hat die Seiten **Geräte** (`#/net`), **WLAN** (`#/wlan`), **Adressen** (`#/addresses`) und **Routen** (`#/routes`). Auf der Seite Geräte stehen oben in einer Zeile die Suche (Name, IP, MAC oder Hersteller; die Taste `/` springt von jeder Seite aus hinein), je ein Auswahlfeld zum Sortieren (Name, Adresse, Signal, Rate, Datenvolumen, Zuletzt online, Verbindung) und Gruppieren (Flach, Access Point, Band / LAN, Gruppe; vorbelegt ist Flach) und der Umschalter **Liste | Netzkarte**; auf schmalen Bildschirmen bricht die Zeile um. Das Panel merkt sich Sortierung, Gruppierung, Zeilen pro Seite und die zuletzt gewählte Ansicht in diesem Browser, beim ersten Mal zeigt es die Liste. Suche, Filter und Gruppen gelten für beide Ansichten, Sortieren und Gruppieren nur für die Liste.

Darunter stehen die Filter: **Alle**, **Online** und **Offline** als feste Knöpfe mit der Zahl der Geräte, dazu **Mehr ▾**. Das Menü enthält die übrigen Filter (WLAN, LAN, Gast, Lokal vergebene MAC, Gesperrt, Schwach, Neu, Lange offline, Ohne Access Point, Firmware-Update). **Gast** steht immer da; ist „Geräte im Gastnetz ignorieren“ an, sagt das Menü dazu, dass solche Geräte ignoriert werden. **Lokal vergebene MAC** zeigt die Geräte, bei denen das zweite Zeichen der MAC-Adresse 2, 6, A oder E ist: Der Hersteller hat sie nicht vergeben, bei Handys ist sie meist zufällig (private Adresse) und kann wechseln; der Filter erscheint, sobald es solche Geräte gibt, oder wenn die Option sie ignoriert. Darunter stehen im Menü die Gruppen, jeweils mit Zähler; Filter ohne Treffer bleiben weg (außer Gast und dem gewählten). Es geht mit den Pfeiltasten und Esc, auf dem Handy öffnet es sich als Blatt von unten. Ein gewählter Filter aus dem Menü steht als eigener Knopf mit × daneben, ein Tipp darauf zeigt wieder alle. Die Reihe bricht notfalls um und scrollt nie waagerecht. Die Zahlen an den Knöpfen ersetzen die frühere Zeile „N Geräte · M online“; nur während einer Suche steht daneben, wie viele Geräte angezeigt werden („3 von 15 angezeigt“).

Über der Suche stehen **Hinweise zum Netz**, wenn etwas auffällt: ein Funkmodul mit 70 % Auslastung oder mehr, ein Repeater, der per WLAN mit höchstens −75 dBm an der Box hängt (alle Geräte dahinter teilen sich diese Verbindung), ein Repeater, den die Box nicht mehr im Mesh führt, und eine neue Firmware. Die Karte ist auf eine Zeile eingeklappt: der erste Hinweis und „+N weitere“; ein Tipp klappt alle auf. Hinweise zu Funk und Repeatern führen mit **Details unter WLAN** zum Funk-Check. Ohne Auffälligkeit fehlt die Karte.

Die **Liste** ist flach eine Tabelle mit den Spalten Gerät, Adresse, Verbindung, Rate / Signal, Letzte 24 h, Volumen (7 T) und Zuletzt online; die Spaltenköpfe sortieren, eine Seite zeigt 25, 50 (vorbelegt), 100 oder alle Zeilen, und auf schmalen Bildschirmen fallen Spalten weg. Nach Access Point gruppiert ist jeder Access Point eine Karte mit einer Zusammenfassung („1 WLAN · 3 LAN · min. 52 Mbit/s“), Kanal, Auslastung und Rauschen seiner Funkbänder und den Geräten; in den gruppierten Ansichten benennt ein Stift ein Gerät um und ein Papierkorb entfernt ein offline Gerät. Online-Geräte stehen oben; nur nach Adresse sortiert zählt der Online-Status nicht, und Geräte ohne Adresse stehen am Ende. Box und Repeater sind Access Points und stehen sonst nicht in der Liste: Der Schalter **Box und Repeater anzeigen** nimmt sie in die flache Liste auf, mit dem Zeichen „Box“ oder „Repeater“; Suche, Filter, Zähler und Sortierung beziehen sie dann ein. Ihre Zeilen öffnen keine Geräteseite. Der Schalter ist anfangs aus, das Panel merkt ihn sich in diesem Browser.

Der Knopf **Spalten** wählt, was die flache Liste zeigt: Ein Häkchen blendet eine Spalte ein oder aus, am Griff links ziehst du sie an ihren Platz, die Pfeile ↑/↓ verschieben sie um eine Stelle (auch per Tastatur). Escape bricht das Ziehen ab. Der Gerätename steht immer vorn; MAC-Adresse und Hersteller sind anfangs aus und lassen sich nicht sortieren. Mit eigener Auswahl fallen auf schmalen Bildschirmen keine Spalten mehr weg, die Liste scrollt dann seitlich. Das Panel merkt sich die Auswahl in diesem Browser, **Standard wiederherstellen** setzt sie zurück. **Kompakt** im selben Menü zeigt eine Zeile je Gerät: Hersteller und „Zuletzt online“ unter dem Namen entfallen (beide gibt es als eigene Spalte), das Datenvolumen steht nebeneinander. Auf dem Handy rücken die Zeichen „Gesperrt“, „Gast“ und „schwach“ in eine zweite Zeile, wenn neben dem Namen kein Platz ist.

Die **Netzkarte** hat zwei Ansichten, **Ebenen** (vorbelegt) und **Orbit**; der Umschalter steht im Kopf der Karte, und das Panel merkt sich die Wahl in diesem Browser. In beiden steht die Farbe für die Verbindungsart (LAN, WLAN 5 GHz, 6 GHz, 2,4 GHz, unbekannt), Gelb heißt schwache Verbindung und Rot Internet gesperrt; die Legende unter der Karte erklärt Farben und Formen. Jedes Gerät trägt ein Symbol für seinen Typ, erraten aus Name, Hostname und Hersteller (unbekannt: ein Chip); auf der [Geräteseite](#seitenpanel) wählst du unter **Symbol** (nur Administratoren) ein anderes. Ein Tipp auf ein Gerät öffnet seine Seite. Überfahren oder Fokus zeigt eine Kurzinfo und hebt den Weg bis zum Internet hervor, bei Box und Repeatern (die sich nicht öffnen lassen) mit Kanal, Auslastung und IP; die Pfeiltasten gehen von Gerät zu Gerät, Esc schließt die Kurzinfo. **Offline-Geräte** stehen eingeklappt in einer Leiste unter der Karte, nach „Heute“, „Diese Woche“ und „Länger her“; der Filter „Offline“ und eine Suche klappen sie auf. „Als Liste lesen“ wechselt zur Liste.

**Ebenen** zeigt oben das Internet mit Zustand, Raten und Verlauf, darunter die FRITZ!Box und darunter die Repeater. Die Linie zum Repeater ist durchgezogen bei LAN, gestrichelt bei WLAN und gepunktet, wenn die Box die Anbindung nicht nennt. Die Geräte hängen als Kacheln an je einer Leitung für LAN und die WLAN-Bänder; ihr Kopf nennt Kanal, Auslastung und Anzahl und klappt die Gruppe ein. **Karten | Kompakt** wählt die Größe der Kacheln (wird gemerkt). Geräte, die Suche oder Filter ausblenden, fehlen, die Fläche sagt dann „N durch den Filter ausgeblendet“. Auf dem Handy stehen die Geräte untereinander an einem Stamm links, und eine Gruppe ab 7 Geräten zeigt 4 und „n weitere anzeigen“.

**Orbit** zeigt die Box und jeden Repeater als Kreis mit Sektoren je Verbindungsart; stärkeres Signal steht weiter innen, ein Kabelgerät ist eckig, und Bögen um die Mitte zeigen die Auslastung der Funkmodule. Gezoomt wird mit den Knöpfen, `Strg`/`⌘` + Mausrad, zwei Fingern oder den Tasten `+` `-` `0` (die Tasten, wenn der Fokus im Orbit liegt), verschoben durch Ziehen. Suche und Filter blenden hier nichts aus, sondern dimmen, damit die Anordnung stehen bleibt. Auf schmalen Bildschirmen wählst du den Access Point über Reiter; darunter stehen sein Kreis ohne Namen und die Liste seiner Geräte (bei Suche oder Filter die Treffer aller Access Points). Meldet die Box kein Mesh, ist Orbit nicht wählbar. Geräte ohne bekannten Access Point stehen in beiden Ansichten unter „Nicht zugeordnet“.

- **Neu** und **Lange offline** (30 Tage) kennt nur Home Assistant. „Lange offline“ zählt nur Geräte, deren letzte Online-Zeit bekannt ist.
- **Neue Geräte abhaken:** Ein Gerät ist neu, bis du es abhakst; eine Frist gibt es nicht. Beim Update auf diese Funktion und bei einer Neueinrichtung gelten alle Geräte, die die Box dann listet, als bekannt. Was danach dazukommt, ist neu, auch wenn Home Assistant dabei aus war. Ein Gerät, das du im Panel auch in der FRITZ!Box löschst, ist beim nächsten Verbinden wieder neu; löschst du es in der Oberfläche der Box, bleibt es bekannt. Zum Abhaken gibt es im Filter „Neu“ je Zeile **Bekannt** (auf schmalen Bildschirmen nur der Haken) und **Alle als bekannt**, außerdem **Bekannt** auf der Seite des Geräts; **Rückgängig** im Hinweis danach nimmt den Haken zurück. Das können nur Administratoren, und an der Box ändert sich dabei nichts. Handys mit privater MAC-Adresse können nach einem Adresswechsel wieder als neu erscheinen. **Letzte 24 Stunden** auf der Übersicht bleibt ein Protokoll, und das [Ereignis für neue Geräte](#ereignisse) hängt nicht am Haken.
- **Gesperrt** heißt: Die Box meldet für das Gerät keinen Internetzugang. Meldet sie nichts, zählt das Gerät nicht als gesperrt.

**WLAN.** Die Seite schaltet die Funknetze der Box je Band (vor dem Ausschalten fragt das Panel und sagt beim letzten Netz, was du verlierst) und den Gastzugang. Beim Gastzugang stehen die verbundenen Geräte, **Passwort ändern** (auch mit zufällig erzeugtem Passwort) und der **QR-Code** samt Passwort, der erst auf Wunsch geladen wird. Schalten, Passwort und QR-Code brauchen das Recht „FRITZ!Box Einstellungen“. Darunter folgen der Funk-Check (siehe unten) und die Karte **Funkkanal und Umgebung**.

**Gastzugang auf Zeit.** Ist der Gastzugang aus, schaltet ihn **Für eine Zeit einschalten …** für 30 Minuten, 1 oder 2 Stunden, bis morgen 07:00 oder bis zu einer Uhrzeit ein. Während die Zeit läuft, stehen dort Ende und Restzeit, **+30 Min.** und **Dauerhaft an**. Schaltest du ihn vorher aus (im Panel, in Home Assistant oder in der Box), entfällt die Zeit; ein Einschalten von Hand macht ihn dauerhaft. Ein Gastzugang, der ohne Ende an ist, bekommt keine Zeit. Ausgeschaltet wird von **Home Assistant**, nicht von der Box: Läuft Home Assistant zum Ende nicht, bleibt er an, bis es wieder läuft. Klappt das Ausschalten nicht, wird es nach jeder Abfrage wiederholt, und nach zehn Minuten erscheint eine Reparaturmeldung. Deaktivierst oder entfernst du die Integration, schaltet sie ihn vorher aus; erreicht sie die Box dabei nicht, erscheint eine Reparaturmeldung, und du schaltest ihn in der Box aus. Dasselbe tut die Aktion `fritzbox_network.enable_guest_wifi`.

**Funkkanal und Umgebung.** Die Karte zeigt je Band der Box eine Zeile: den Kanal, **automatisch** oder **fest**, die Breite, eine von der Box gemeldete Störung und wie viele fremde Netze sich mit deinem überlappen. Die Breite fremder Netze nennt die Box nicht: Jedes wird mit 20 MHz gezeichnet und gezählt, darum heißt es „Mindestens … Netze überlappen“ oder „Keine Überlappung erkannt“. Bei einem ausgeschalteten Band steht „WLAN aus“. Ein Tipp auf die Zeile öffnet das Band: die **Kanalbelegung** als Diagramm mit dem Zeitpunkt der letzten Suche der Box, die **Netze in der Umgebung** mit Name, Kanal und Signal (die stärksten vier, **Alle … anzeigen** zeigt den Rest), die **Auslastung** der letzten 10 Minuten (von der Box gesendet, sowie empfangen und Fremdfunk) und darunter den **Funkkanal** zum Setzen (siehe unten) oder, wo das nicht geht, den Grund und den Link zur Oberfläche der FRITZ!Box. Die Liste der Netze stammt aus der letzten Suche der Box, und die kann Tage oder Wochen her sein; das Datum steht am geöffneten Band. Gelesen wird beim Öffnen der WLAN-Seite und nach jeder Änderung oder Suche; sonst öffnest du die Seite für einen neuen Stand erneut. Sucht die Box gerade selbst, wartet die Karte kurz. Sie gilt für die Funkmodule der Box, nicht für die der Repeater. Die WLAN-Umgebung gibt die Box nur an einen Benutzer mit dem Recht „FRITZ!Box Einstellungen“ heraus; ohne es zeigt die Karte nur Kanal und Automatik. Liefert eine Box keine WLAN-Umgebung, steht das in der Karte. Die Namen der fremden Netze werden nicht gespeichert. Wie das ganze Panel ist die Karte nur für Administratoren.

**Funkkanal setzen.** Im geöffneten Band wählst du einen Kanal oder schaltest **Automatisch wählen** ein, dann entscheidet die Box. Mit **Übernehmen** fragt das Panel nach, **Verwerfen** nimmt die Wahl zurück. Geräte in diesem Band verlieren kurz die Verbindung. Auf Kanälen mit Radarprüfung (mit ○ markiert) sendet 5 GHz erst nach etwa 1 Minute, im Wetterradarbereich nach bis zu 10 Minuten; die Rückfrage sagt das. Die Karte meldet Erfolg, sobald die Box den neuen Kanal zurückmeldet. Bestätigt sie ihn nicht, verlangt sie eine zusätzliche Bestätigung oder läuft schon eine Änderung oder Suche, sagt das Panel das; gesendet wird jede Änderung nur einmal.

**Neue Suche.** Der Knopf oben in der Karte lässt die Box die WLAN-Umgebung neu suchen, nach einer Rückfrage. Dabei werden alle WLAN-Verbindungen kurz unterbrochen, die Suche dauert etwa eine Minute. Bist du selbst über dieses WLAN verbunden, lädt das Panel danach neu.

**Wann nichts angeboten wird.** Setzen und suchen brauchen das Recht „FRITZ!Box Einstellungen“ für den Box-Benutzer der Integration. Außerdem gibt es beides nicht, wenn

- die Box die Kanal-Einstellungen ganz automatisch wählt (in der Oberfläche der Box **Funkkanal-Einstellungen anpassen** wählen),
- eines der beiden Funkbänder ausgeschaltet oder gesperrt ist,
- die Box als Repeater arbeitet oder zum Mesh eines anderen Geräts gehört,
- die Box nur ein Band oder zusätzlich 6 GHz hat,
- die Box keine WLAN-Umgebung liefert.

**Adressen.** Die Seite zeigt 256 Adressen (ein /24). Oben stehen das Netz (Gateway, Maske, DHCP, Belegung) und je Zone (feste Zone unten, DHCP-Bereich, feste Zone oben) Bereich, Belegung und **Nächste freie** Adresse. Darunter folgen die Suche, die Filter (Alle, Fest, Dynamisch, Einträge, Frei, Online, Offline) und drei Ansichten: die **Karte** (nach Zehnern, 20 Adressen je Reihe, schmal 10), **Namen** (ab 700 px Breite: dieselbe Karte mit dem Gerät in jeder Kachel, ganz freie Reihen eingeklappt) und die **Liste** (nach Zonen unterteilt; der Filter „Frei“ fasst zusammenhängende freie Adressen zu einer Zeile). Die Farbe sagt fest oder dynamisch, eine gefüllte Kachel heißt online, ein Rahmen offline; eigene Einträge sind gestrichelt und tragen ein Symbol, der DHCP-Bereich ist umrandet, eine Adressgruppe unterstrichen. Die Seite öffnet mit der Karte. Ab 1000 px Breite stehen **Auffälligkeiten** (etwa eine doppelt benutzte Adresse, eine feste Adresse im DHCP-Bereich oder eine Reservierung ohne Gerät), **Adressgruppen** und die gewählte Adresse neben der Karte, wobei die gewählte Adresse den Platz der Auffälligkeiten und Adressgruppen einnimmt; schmaler öffnet die Adresse als Fenster. **+ Eintrag** legt einen eigenen Eintrag an. Welche Adressen fest sind, liest die Integration aus der Weboberfläche der Box; sagt die Box das nicht, erscheinen sie als dynamisch. Führt die Box eine Adresse noch bei einem Gerät, das inzwischen eine andere hat, bleibt sie frei, trägt aber einen Ring, nennt dieses Gerät samt letzter Nutzung und wird nicht als erste freie Adresse vorgeschlagen. Adressen, die die Box **WireGuard**-Verbindungen einzelner Geräte zugeteilt hat, sind fest belegt und tragen ein Schild: gefüllt bei bestehender Verbindung, als Rahmen, wenn sie getrennt oder abgeschaltet ist. Notizen, Anzeigenamen, eigene Einträge (Geplant, Reserviert, Nicht erfasst) und **Adressgruppen** bleiben in Home Assistant und ändern nichts in der Box. Mit dem Recht lässt sich der **DHCP-Bereich** der Box ändern (mit Vorschau und Rückfrage). **Exportieren und drucken** liefert CSV, JSON und ein Druckblatt für A4; das entsteht im Browser. Die feste Adresse eines einzelnen Geräts änderst du auf seiner [Geräteseite](#seitenpanel). Ist das Netz der Box größer als ein /24 (zum Beispiel `255.255.248.0`, /21), wählst du oben unter **Adressblock** (bis acht Blöcke als Knöpfe, darüber als Auswahlfeld), welche 256 Adressen du siehst; die Seite öffnet mit dem Block der Box und nennt je Block die Zahl der Geräte und ob der DHCP-Bereich oder die Box darin liegt. Karte, Namen, Liste, Auffälligkeiten, Einträge, Gruppen und Export gehören zum gewählten Block, die Zahlen zum DHCP-Bereich gelten für das ganze Netz, und einen neuen DHCP-Bereich gibst du mit vollständigen Adressen ein. Die Suche nennt auch Treffer in den anderen Blöcken (ein Klick wechselt dorthin), und eine doppelt benutzte Adresse in einem anderen Block steht unter **Auffälligkeiten**.

**Routen.** Die Seite zeigt die statischen Routen mit Gateway, Zustand und dem Weg des Verkehrs; mit dem Recht lassen sie sich schalten, anlegen (mit Prüfung der Eingaben) und löschen (mit Rückfrage), siehe [Box und Repeater](#box-und-repeater).

**Internet.** In der Netzkarte ist das Internet ein Knopf mit dem Zustand der Verbindung, den aktuellen Raten und ihrem Verlauf. Ein Tipp öffnet die Seite `#/internet` (Zurück oder Esc führt zur Karte). Der Tab Internet hat die Seiten **Verbindung** (`#/internet`), **Datenvolumen** (`#/volume`), **Portfreigaben** (`#/ports`) und, wo die Box WireGuard hat, **VPN** (`#/vpn`). Auf der Verbindung stehen:

- **Verbindung:** verbunden oder getrennt, Zugangsart (DSL, Kabel …), Online-Zeit, externe IPv4, IPv6-Präfix, DNS-Server und der letzte Fehler.
- **Auslastung jetzt** als Balken gegen die Leitungsrate und ein Verlauf der letzten Stunden. Die Box meldet den Durchsatz nicht selbst: Das Panel rechnet ihn aus den Byte-Zählern der Box zwischen zwei Abfragen, die erste Rate erscheint also nach der zweiten Abfrage. Der Verlauf wird im Speicher von Home Assistant gehalten und beginnt nach einem Neustart neu.
- **Leitungsqualität** (nur bei DSL): Leitungsrate und was die Leitung möglich machen würde, Störabstand, Dämpfung und die Fehler seit der Synchronisation (FEC, CRC) und ein Diagramm des Signals über die Frequenz für Download und Upload. Die Höhe ist relativ; Lücken sind Bänder, die die Leitung nicht nutzt, Einbrüche weisen auf Störungen auf einer Frequenz hin. Fällt der Störabstand oder steigen die Fehler, liegt es an der Leitung, nicht an einem Gerät.
- **Hinweise** oben auf der Seite, wenn etwas auffällt: keine Verbindung, ein Störabstand unter der Schwelle der Optionen (vorbelegt 10 dB; unter 6 dB oder unter einer kleineren Schwelle als ernst, bei 0 nie), fünf oder mehr neue Verbindungen in 24 Stunden und eine Leitung, die in den letzten Messungen voll ausgelastet war.
- **Aktionen:** **Neu verbinden** in der Karte der Verbindung (die Box legt auf und wählt sich neu ein, meist mit neuer externer IPv4; danach zeigt die Karte die Adresse vorher und jetzt) und **Neu starten** auf der Seite Box. Beide unterbrechen das Netz und fragen vorher in einem Dialog nach; sie brauchen das Recht „FRITZ!Box Einstellungen“. Als Buttons am Gerät der Box gibt es beide auch, standardmäßig aus; ein Button fragt nicht nach. Nach einem Neustart zeigt das Panel die Daten der Box nach einigen Minuten wieder.
- **Datenvolumen** (eigene Seite): heute, 7 und 30 Tage und der laufende Monat, darunter das Volumen pro Tag über die ganze Breite und die Geräte, die am meisten genutzt haben; der Schalter wählt Tag, Woche, Monat oder Jahr. Die Kacheln nennen **Download** und **Upload** mit Worten (Prozent in Klammern). Tragen zwei Geräte denselben Namen, steht dahinter **LAN** oder **WLAN**, auch in dieser Liste.
- **Portfreigaben** (eigene Seite): Alle Freigaben der Box, von Hand gesetzt (aus der Seite „Portfreigaben“ der Weboberfläche gelesen, auch für IPv6 und als Portbereich) oder von einem Gerät per UPnP geöffnet, mit Protokoll, Port und dem Gerät, zu dem sie führen (ein Tipp öffnet es). Kann die Box die Seite nicht liefern, nennt die Karte nur die per UPnP geöffneten und sagt das. Oben stehen Kacheln (offen, zu, Geräte) und Filter (Alle, Offen, Zu, IPv6, UPnP); die Freigaben sind nach Gerät gruppiert, dieselbe Freigabe für IPv4 und IPv6 ist eine Zeile. Befristete Freigaben nennen ihre Dauer, ausgeschaltete sind blass. Nur zur Ansicht: Schließen oder ändern geht in der Box. Sie werden gelesen, wenn du die Seite öffnest, nicht bei jeder Abfrage. Schau dir Einträge an, die du nicht kennst.
- **Reparaturen:** Hält ein Problem an, meldet die Integration es auch unter Einstellungen → Reparaturen (nicht behebbar, sie verschwinden von selbst): ein Störabstand unter der Schwelle der Optionen (vorbelegt 10 dB) seit über einer Stunde und fünf oder mehr neue Verbindungen in 24 Stunden.
- **Letzte Ereignisse:** Verbindung getrennt oder neu aufgebaut und neue externe IPv4. Die Integration erkennt sie selbst; die Liste zeigt die letzten 20 und bleibt über Neustarts erhalten. Sie stehen auch im Logbuch, ohne die Adressen.
- **Adressverlauf:** die früheren externen Adressen (IPv4, IPv6, IPv6-Präfix) mit dem Zeitraum, in dem sie galten; er bleibt über Neustarts erhalten. Ist in der Box Dynamic DNS oder MyFRITZ eingerichtet, nennt eine Karte deren Angaben.
- **VPN** (eigene Seite): die WireGuard-Verbindungen mit Schaltern (siehe [Box und Repeater](#box-und-repeater)) und eine **Statistik**, wann jede stand (Tag, Woche, Monat, Jahr), von der Integration aufgezeichnet.

Welche Werte die Box liefert, hängt von Modell und Anschluss ab; was sie nicht meldet, fehlt auf der Seite. Die Zugangsart steht benannt da (DSL, Ethernet, Glasfaser, Kabel, Mobilfunk), eine unbekannte so, wie die Box sie schreibt. Entwickelt und geprüft ist das an einer DSL-Box; bei Kabel, Glasfaser und Mobilfunk zeigt die Seite Verbindung, Adressen, Durchsatz und die Rate des Anschlusses, den Abschnitt Leitungsqualität gibt es nur bei DSL. Fehlt dir bei deinem Anschluss etwas, hilft bei einem Issue die Diagnosedatei (siehe [Datenschutz und Sicherheit](#datenschutz-und-sicherheit)). Die Integration liest dafür zusätzlich zwei kleine Werte pro Abfrage (Status und die Zähler der Box, die meist 64 Bit haben; bei einer Box ohne diese Angabe sind es zwei einzelne Zähler), Adressen und Leitung nur alle zehn Abfragen oder gleich nach einer neuen Verbindung. Fehlt die Verbindung ganz, bleibt der Knoten ein einfaches Wort.

**Gerät.** Ein Tipp auf ein Gerät öffnet seine Seite (Adresse `#/device/<MAC ohne Doppelpunkte>`, der Zurück-Knopf des Browsers funktioniert). Sie ersetzt Liste oder Karte, auf jeder Bildschirmbreite. Der Knopf oben links heißt wie die Ansicht, aus der du kommst („Liste“ oder „Netzkarte“) und führt dorthin zurück, mit demselben Filter, derselben Scrollposition und dem Fokus auf dem Gerät; Esc tut dasselbe. Mit ‹ › oder den Tasten `j` und `k` blätterst du durch die Geräte, die dort gerade angezeigt werden („20 / 79“). Oben steht der **Verbindungsweg** (Internet → FRITZ!Box → Repeater → Gerät, mit Linien wie in der Karte), darunter Rate, höchste Rate, Signal und Band (bei LAN den Anschluss). Bei einem neuen Gerät stehen dort auch das Zeichen „Neu“ und der Knopf **Bekannt**. In den Stammdaten lassen sich MAC- und IP-Adresse kopieren, und bei einem Gerät, das online ist, öffnet **Weboberfläche öffnen** dessen Seite in einem neuen Tab (die Adresse, die die Box für das Gerät nennt, sonst `http://<IP>`; nicht jedes Gerät hat eine Weboberfläche). Meldet die Box ein Firmware-Update für das Gerät, steht oben das Zeichen **Firmware-Update verfügbar**, und der gleichnamige Filter listet alle solchen Geräte; installiert wird es nicht von hier. Neben dem Namen stehen **Umbenennen**, **In der Netzkarte** (zeigt das Gerät markiert in der Karte) und **Mitschneiden** (öffnet Box › Mitschnitt mit dem Gerät vorgewählt); hinter **⋯** stehen die seltenen: **In Home Assistant**, **Logbuch in HA**, **Verlauf in HA** und **Entfernen**. Auf schmalen Bildschirmen rutschen sie unter den Namen. Ab 900 px Breite stehen Steuerung und Stammdaten nebeneinander; die Erklärungen zu Gruppen und Verlauf stehen in einem gemeinsamen **Hinweis** unter den Stammdaten. Die Aktionen (die der Karte **Steuerung** wirken direkt an der Box und brauchen dafür keine Entität in Home Assistant):

| Aktion | Hinweis |
|--------|---------|
| Internetzugang | Schalter, ohne Rückfrage: Sperren und Freigeben lässt sich jederzeit umkehren |
| Priorisierung | Schalter |
| Zugangsprofil | Auswahl der Profile der Box, wenn die Box Profile liefert |
| Profil auf Zeit | Ein anderes Zugangsprofil für eine Weile, danach das vorherige, siehe unten |
| Wake on LAN | Knopf **Aufwecken**; nur für Geräte, die offline sind |
| Feste IPv4-Adresse | **Festlegen …**, **Ändern …** und **Aufheben**; fragt vorher. Die Adresse muss im Heimnetz liegen und darf bei keinem anderen Gerät eingetragen sein; danach wird aus der Box zurückgelesen. Nach einem Adresswechsel behält das Gerät die alte, bis es neu anfragt, zum Beispiel nach erneutem Verbinden. Nicht für Box, Repeater und Gäste. Läuft über die Weboberfläche der Box; mitgeschnitten an einer 7590 AX mit FRITZ!OS 8.25, andere Versionen können abweichen Lehnt die Box eine Adresse ab, weil sie sie bei einem anderen Gerät führt, nennt das Panel dieses Gerät. Ältere Adressen, die die Box neben der aktuellen führt, stehen in den Stammdaten unter **Weitere Adressen**; löschen kann das Panel sie nicht, das geht in der FRITZ!Box unter **Heimnetz → Netzwerk → Netzwerkverbindungen**. |
| Umbenennen | Dialog; ruft die Aktion `set_name` auf und braucht dafür den Gerätetracker |
| In Home Assistant | öffnet das Gerät in den Einstellungen |

Die Steuerung ist aus und nennt den Grund, wenn dem Box-Benutzer das Recht „FRITZ!Box Einstellungen“ fehlt oder das Gerät keine IPv4-Adresse hat (Wake on LAN braucht keine). Entitäten, die in Home Assistant ausgeschaltet sind, schaltest du in der Karte **In Home Assistant** ein. Gibt es mehrere Boxen, wählst du oben rechts die Box.

**Internet auf Zeit sperren.** Ein Gerät oder eine Gruppe hat für eine gewählte Zeit kein Internet und ist danach von allein wieder frei. Das braucht das Recht „FRITZ!Box Einstellungen“ und ein Gerät mit IPv4-Adresse, das Home Assistant als Gerät kennt.

- **Ein Gerät:** Auf der Geräteseite **Sperren für …** wählen: 30 Minuten, 1 Stunde, 2 Stunden, Bis morgen 07:00 oder Bis zu einer Uhrzeit (die nächste solche Uhrzeit, heute oder morgen, in der Zeitzone von Home Assistant).
- **Eine Gruppe:** Ist die Gruppe der Filter im Netzwerk, gibt es neben „Alle sperren“ den Knopf **Alle sperren für …**. Das Panel nennt vorher die Geräte. Bereits gesperrte werden übersprungen und genannt.
- **Während der Sperre:** Die Geräteseite zeigt die Zeitsperre mit der restlichen Zeit und den Knöpfen **+30 Min.**, **Jetzt freigeben** und **Dauerhaft sperren**. In der Geräteliste steht „bis 18:30“ statt „Gesperrt“ (mit „morgen“ oder dem Datum, wenn das Ende nicht heute liegt).

Regeln:

- Ein Gerät, das die Box bereits als gesperrt meldet (durch den Schalter oder durch sein Zugangsprofil), bekommt keine Zeitsperre. Endet das Zeitfenster des Profils früher als gewünscht, ist das Gerät also auch früher wieder online.
- Freigeben hebt eine Sperre durch das Zugangsprofil nicht auf.
- Der Schalter auf „an“ oder **Jetzt freigeben** beendet die Zeitsperre. Der Schalter auf „aus“, **Dauerhaft sperren** oder **Alle sperren** macht daraus eine Sperre ohne Ende.
- Wurde ein Gerät seit der letzten Abfrage in der Box gesperrt, kann daraus noch eine Zeitsperre werden; zum Ende wird es dann freigegeben.
- Gibt man das Gerät in der Oberfläche der Box frei, vergisst die Integration die Zeitsperre.
- Antwortet die Box nicht auf den Sperrbefehl, meldet das Panel oder die Aktion einen Fehler. Die Integration merkt sich das Ende trotzdem, weil der Befehl angekommen sein kann: Dann wird das Gerät zum Ende freigegeben; führt die Box es stattdessen als frei, wird die Zeitsperre kurz darauf vergessen. War das Gerät schon auf Zeit gesperrt, bleibt das alte Ende.
- Sind mehrere Geräte betroffen und scheitert eines, werden die übrigen trotzdem gesperrt; die Meldung nennt die gescheiterten.
- Wechselt das Gerät seine IP-Adresse, bleibt es gesperrt und wird über die neue freigegeben.
- Neuladen und Neustarts ändern nichts am Ende. **Ist Home Assistant zum Ende aus, bleibt das Gerät gesperrt, bis es wieder läuft.**
- Ist die Box zum Ende nicht erreichbar, steht am Gerät **Freigabe steht aus**; die Integration versucht es nach jeder Abfrage erneut.
- Wird die Integration deaktiviert oder entfernt, hebt sie vorher alle Zeitsperren auf, soweit die Box antwortet. Sonst nennt ein Hinweis unter Reparaturen, welche Geräte vielleicht gesperrt bleiben.

Unter **Einstellungen → System → Reparaturen** können diese Hinweise erscheinen:

| Hinweis | Bedeutung |
|---------|-----------|
| Eine Zeitsperre konnte nicht aufgehoben werden | Das Ende liegt mehr als 10 Minuten zurück und die Freigabe ist noch nicht gelungen. Box prüfen oder dort freigeben; verschwindet, sobald die Sperre aufgehoben ist. |
| Eine Internetsperre wurde nicht selbsttätig aufgehoben | Die Box listet das Gerät nicht mehr, und seine Adresse gehört jetzt einem anderen. Sie wird nicht angefasst; falls nötig, in der Box freigeben. |
| Ein Gerät ist vielleicht noch vom Internet gesperrt | Beim Deaktivieren oder Entfernen ließ sich die Sperre nicht aufheben. Das Gerät in der Box freigeben; danach kannst du den Hinweis ignorieren. |
| Eine Zeitsperre kann gerade nicht aufgehoben werden | Die Integration konnte nicht gestartet werden (Box nicht erreichbar, Anmeldung abgelehnt), während Geräte eine Zeitsperre haben. Sie wird aufgehoben, sobald die Integration wieder läuft; deaktivierst du sie vorher, gib die Geräte in der Box frei. |

**Zugangsprofil auf Zeit.** Ein Gerät bekommt für eine Weile ein anderes Zugangsprofil und danach von allein wieder das vorherige, zum Beispiel „eine Stunde auf TEST, dann wieder Standard“.

- **Starten:** Auf der Geräteseite in der Zeile **Profil auf Zeit** auf **Für eine Weile …** tippen, das Profil wählen (angeboten werden alle außer dem jetzigen) und die Dauer: 30 Minuten, 1 Stunde, 2 Stunden, bis morgen 07:00 oder bis zu einer Uhrzeit, in der Zeitzone von Home Assistant. Unter der Auswahl steht, wann die Zeit endet und was danach gilt. Höchstens 7 Tage sind möglich (die Auswahl selbst reicht nur bis morgen; länger geht es mit **+30 Min.** oder über die [Aktion](#aktionen)).
- **Während die Zeit läuft:** Die Zeile nennt Profil, Ende, das Profil danach und die restliche Zeit. **+30 Min.** verlängert, **Jetzt zurück** stellt sofort das vorherige Profil her, **So lassen** behält das Profil auf Zeit und vergisst das Ende. In der Geräteliste steht am Gerät zum Beispiel „TEST bis 18:30“.
- **Wo es fehlt:** bei Gästen, bei Box und Repeatern, ohne Zugangsprofile der Box, ohne das Recht „FRITZ!Box Einstellungen“ (eine bereits laufende Zeit bleibt sichtbar, nur **So lassen** geht noch, weil es nichts in die Box schreibt). Ohne IPv4-Adresse ist der Knopf zum Starten aus.

Regeln:

- Als vorheriges Profil merkt sich die Integration das, das die Box beim Start für das Gerät führt. Kann sie es nicht lesen oder hat das Gerät das gewünschte Profil schon, ändert sich nichts und du bekommst eine Meldung.
- Verlängerst du oder wählst du während der Zeit ein anderes Profil auf Zeit, bleibt das ursprüngliche Profil gemerkt.
- Wählst du das Zugangsprofil selbst (Auswahlfeld im Panel oder Entität in Home Assistant), ist die Zeit beendet. Änderst du es in der FRITZ!Box, erkennt die Integration das kurz darauf und lässt dein Profil stehen.
- Zum Ende wird nur zurückgestellt, wenn das Gerät noch das Profil auf Zeit hat, und zwar über die Adresse, die es dann hat.
- Ein ausgeschaltetes Gerät wird trotzdem zurückgestellt, solange die Box es mit einer eigenen Adresse führt. Nichts wird geschrieben, wenn die Box nicht antwortet oder die Änderung ablehnt, das Gerät nicht mehr führt oder keine Adresse dafür nennt, seine Adresse gerade auch bei einem anderen Gerät steht (außer nur dieses Gerät ist online) oder die Profile nicht zu lesen sind oder unsere letzte Änderung noch nicht zeigen. Die Seite zeigt **Zurückstellen steht aus**, und nach jeder gelungenen Abfrage wird es erneut versucht.
- Ist das Gerät zum Ende im Gastnetz, wird ebenfalls nichts geschrieben; die Integration wartet, bis es wieder im Heimnetz ist.
- Zeigt das Panel ein Gerät mit offener Zeit nicht mehr an (zum Beispiel weil die Box es nicht mehr listet), steht es oben in den **Hinweisen zum Netz**, mit **So lassen**, um die Zeit zu vergessen.
- Wurde das vorherige Profil inzwischen in der Box gelöscht, fasst die Integration das Gerät nicht an, vergisst die Zeit und meldet das unter Reparaturen.
- War Home Assistant zum Ende aus, wird das Zurückstellen beim Start nachgeholt. **Bis dahin bleibt das Profil auf Zeit.** Neuladen und Neustarts ändern nichts am Ende.
- Wird die Integration deaktiviert oder entfernt, stellt sie vorher alle zurück, soweit die Box antwortet; sonst nennt ein Hinweis unter Reparaturen die Geräte.
- Eine Internetsperre ist davon unabhängig und bleibt, wie sie ist. Sperrt das Profil auf Zeit selbst das Internet, gibt es währenddessen keine neue Zeitsperre.

Unter **Einstellungen → System → Reparaturen** können dazu diese Hinweise erscheinen:

| Hinweis | Bedeutung |
|---------|-----------|
| Ein vorheriges Zugangsprofil konnte nicht gesetzt werden | Das Ende liegt mehr als 10 Minuten zurück und das Zurückstellen ist noch nicht gelungen. Box und Gerät prüfen oder das Profil in der Box wählen; verschwindet, sobald die Zeit erledigt ist. |
| Ein vorheriges Zugangsprofil gibt es nicht mehr | Das Profil von vorher wurde in der Box gelöscht. Wähle das Profil, das das Gerät haben soll; der Hinweis verschwindet, sobald es ein anderes hat. |
| Ein Gerät hat womöglich noch ein Zugangsprofil auf Zeit | Beim Deaktivieren oder Entfernen ließ sich das vorherige Profil nicht setzen. Wähle das Profil in der Box; danach kannst du den Hinweis ignorieren. |
| Ein vorheriges Zugangsprofil kann gerade nicht gesetzt werden | Die Integration konnte nicht gestartet werden (Box nicht erreichbar, Anmeldung abgelehnt), während Geräte ein Profil auf Zeit haben. Es wird zurückgestellt, sobald die Integration wieder läuft. |

**Gruppen.** Eine Gruppe ist ein **Label** von Home Assistant, gesetzt auf dem Schalter „Internetzugang“ des Geräts (nicht auf dem Gerät: Ein Label am Gerät träfe auch den Prioritäts-Schalter). Auf der Geräteseite setzt du Gruppen mit einem Tipp oder legst eine neue an; das Label ist danach auch in Home Assistant selbst sichtbar und nutzbar. Im Netzwerk erscheint jede Gruppe mit Geräten im Menü „Mehr“ als Filter mit Zähler und als Gruppierung „Gruppe“. Ist eine Gruppe der Filter, steht oben ein Knopf **Alle sperren** (wenn alle online dürfen) oder **Alle freigeben** (sonst die gesperrten): Er nennt vorher die Geräte, und der Server schaltet genau diese Schalter, nicht „alles mit dem Label“. Dieselbe Gruppe geht in der Geräte-Karte (Option `label`) und im Zeitplan-Blueprint (Eingabe „Gruppe“). Ein Gerät ohne die Entität „Internetzugang“ kann in keiner Gruppe sein.

**Verlauf.** Die Karte **Verlauf** der Geräteseite zeigt Signal (nur WLAN) und Rate für den letzten **Tag** oder die letzte **Woche** und das Datenvolumen von heute, 7 und 30 Tagen. Das zeichnet die Integration selbst auf, unabhängig von den Sensoren (alle fünf Minuten ein Punkt, für die Woche je Stunde), und behält es über Neustarts. Die Datei dafür wird höchstens alle 30 Minuten geschrieben (das schont SD-Karten) und außerdem beim Stoppen und Neuladen; nach einem Absturz oder Stromausfall fehlen bis zu 30 Minuten. Sind die Werte des Datenvolumens falsch, löscht **⋯ → Datenvolumen zurücksetzen** die gespeicherten Tage des Geräts, alle oder erst ab einem Datum. **Logbuch in HA** und **Verlauf in HA** im Menü ⋯ führen ins Logbuch und in den Verlauf von Home Assistant für das Gerät. Dort stehen Roaming und Online-Zeiten; Signal und Rate haben in Home Assistant nur dann einen Verlauf, wenn du ihre Sensoren in den Geräteeinstellungen aktivierst (sie sind standardmäßig aus).

**In Home Assistant.** Die Karte **In Home Assistant** der Geräteseite zeigt, was Home Assistant von dem Gerät kennt: die Entitäten dieser Integration auf dem Gerät (Gerätetracker, Internetzugang, Priorität, Wake on LAN, Zugangsprofil und die Sensoren), jede mit ihrer Entity-ID zum Kopieren, „aktiv“ (beim Tracker mit zuhause oder unterwegs) oder „aus“ und einem Schalter, mit dem du sie in Home Assistant ein- oder ausschaltest. Eine Entität, die die Integration angelegt, aber ausgeschaltet hat, steht als „aus“; **Alle aktivieren** schaltet diese ein, nicht die, die du selbst ausgeschaltet hast („aus (von dir)“). Das Ausschalten fragt vorher und nennt, wo die Entität benutzt wird. Darunter stehen **Bereich**, **Labels** und **Verwendet in**: die Automationen, Skripte, Szenen, Gruppen und Personen, die die Entitäten des Geräts nennen, wie Home Assistant sie kennt. Dashboards und Vorlagen fehlen dort, weil Home Assistant nicht sagt, wo sie eine Entität benutzen. Bereich und Labels änderst du in Home Assistant (*In Home Assistant*). Hat ein Gerät eine lokal vergebene MAC und einen ausgeschalteten Tracker, steht ein Hinweis dabei, dass die Adresse wechseln kann. Die Schalter wirken nur in Home Assistant; das Gerät selbst steuerst du in der Karte darüber. Nach einer Änderung lädt Home Assistant die Integration nach etwa 30 Sekunden neu. Auf breiten Bildschirmen steht jede Entität in einer Zeile (Name mit Typ, ID, Status, Schalter), auf schmalen steht die ID unter dem Namen.

**Einstellungen.** Die Seiten **Einbinden**, **Aufräumen**, **Darstellung** (und **Umsteigen**, solange FRITZ!Box Tools eingerichtet ist) öffnet das Zahnrad **Einstellungen** oben rechts im Kopf; auf schmalen Bildschirmen ist **Einstellungen** der letzte Eintrag der Leiste unten. Eine Seitenleiste mit den Gruppen **Geräte**, **Home Assistant** und **Panel** (auf schmalen Bildschirmen zuerst eine Liste der Seiten mit ihrem Stand, jede Seite mit dem Weg zurück) schaltet zwischen ihnen um (Adressen `#/filter`, `#/cleanup`, `#/migrate` und `#/look`); der Eintrag **Integration** in der Gruppe **Home Assistant** führt zu den Einstellungen der Integration. Unter **Darstellung** wählst du Farbschema (Ozean, Wald, Graphit), Hell oder dunkel (wie Home Assistant, hell, dunkel) und die Schriftgröße; das merkt sich der Browser. **Hilfe und Info** nennt die Versionen, führt zu Anleitung, Änderungen, Fehlermeldung, Quellcode und Unterstützung und lädt das Diagnose-Paket herunter (`#/about`). Der Zähler am Zahnrad zählt die Geräte, die lange offline sind.

**Box › Verbindungstest, Protokoll, Mitschnitt.** Die Werkzeuge, um herauszufinden, was im Netz passiert, sind Seiten des Tabs Box (früher der Tab Diagnose): **Verbindungstest** (`#/check`; die alte Adresse `#/diagnose` führt hierher), **Protokoll** (`#/log`) und **Mitschnitt** (`#/capture`). Jede liest ihre Daten erst, wenn du sie öffnest.

- **Verbindungstest.** „Verbindung prüfen“ probiert von Home Assistant aus nacheinander die Box (der Anschluss für TR-064), das Internet über eine Adresse (`1.1.1.1`, Port 443), das Auflösen eines Namens (DNS), eine Webseite über ihren Namen (`example.org`) und IPv6. Das Urteil nennt den ersten Schritt, der scheitert; fehlendes IPv6 ist kein Fehler. „Verlauf aufzeichnen“ wiederholt den Check alle 5 Minuten und zeigt je Schritt ein Band (schnell, langsam, fehlgeschlagen) mit der letzten und der üblichen Zeit, wahlweise für 24 Stunden (ein Balken sind 15 Minuten) oder 3 Tage. Der Verlauf ist **aus, bis du ihn einschaltest**; die Zeiten bleiben drei Tage und über Neustarts erhalten.
- **Funk-Check** (unter Netzwerk › WLAN; der Verbindungstest zeigt davon nur das Urteil mit dem Link **Details unter WLAN**). Jeder Access Point mit seinen Funkmodulen: Kanal, Auslastung als Balken (ab 70 % orange, ab 85 % rot), Rauschen, die Zahl der Geräte darauf und wie viele davon eine schwache Verbindung haben. Dazu die Anbindung eines Repeaters (Kabel oder WLAN mit Band und Signal). Das Gesamturteil zählt, was auffällt, und nennt es einzeln darunter (welches Funkmodul zu stark ausgelastet ist, wo Geräte schwach verbunden sind, welcher Repeater nur schwach an der Box hängt). Er benutzt nur Werte, die das Panel ohnehin hat. Ist ein Funkmodul der Box selbst zu stark ausgelastet, führt **Kanal ansehen** zu seinem Band in der Karte **Funkkanal und Umgebung**; die Karte findest du auch über die Suche des Panels.
- **Protokoll.** Die Meldungen der Box nach Gruppen (Netzwerk, WLAN, System, Telefon, USB), die neuesten 100. Das Protokoll gibt die Box nur an einen Benutzer mit dem Recht „FRITZ!Box Einstellungen“ heraus. Schaltflächen heben hervor, was auffällt, mit der Zahl der letzten 24 Stunden: Radar-Ereignisse (Kanalwechsel der 5-GHz-Funkmodule), DSL-Meldungen, fehlgeschlagene Anmeldungen, IPv6-Präfixwechsel und Meldungen zur Internetverbindung. Ein Tipp zeigt nur diese Meldungen. Erkannt wird nach dem Text der Meldung (deutsch und englisch); eine Meldung in einer anderen Sprache bleibt ohne Markierung.
- **Mitschnitt.** Zeichnet den Verkehr einer Schnittstelle der Box als Datei auf. Die Auswahl liest das Panel von der Box selbst und benennt sie verständlich, etwa „WLAN 5 GHz“, „LAN-Anschluss 1“ oder „Gesamtes Heimnetz“; die Kennung der Box steht in Klammern dahinter, sie gilt auch in der Aktion `capture` (Internetverbindungen, LAN-Anschlüsse, WLAN-Zugangspunkte, die WireGuard-Verbindungen und die Routing-Schnittstellen, die den gesamten Verkehr führen). Dauer 5 bis 600 Sekunden (vorbelegt 60), Größenlimit bis 200 MB (vorbelegt 50); die Aufzeichnung endet nach der Zeit, am Limit oder mit „Beenden“. Die Box und jeder Repeater nehmen immer nur eines auf: Mitschnitt, Ringpuffer oder WLAN-Band-Erkennung. Ein Mitschnitt ohne Verkehr meldet „keine Daten“, etwa bei Gastnetz oder ungenutzten Anschlüssen.
  - **WLAN-Bänder erkennen:** Die Box nennt ihre Zugangspunkte nur `vap0` und `vap1`. Bis zur Messung zeigt das Panel die übliche Zuordnung (2,4 und 5 GHz) mit dem Zusatz „angenommen“. Der Knopf schneidet je Zugangspunkt etwa zehn Sekunden mit und zählt, an welche Geräte Pakete gehen; deren Band kennt das Mesh. Ein Zugangspunkt bekommt das Band, wenn mindestens zwei Geräte gesehen wurden und mindestens 80 % davon auf demselben Band sind. Sonst bleibt er ohne Namen (und die Meldung sagt es). Geräte, die an beiden Zugangspunkten auftauchen, zählen nicht. Das Ergebnis bleibt über Neustarts erhalten. Während der Erkennung läuft kein Mitschnitt. Geprüft an einer FRITZ!Box 7590 AX; bei anderen Boxen kann die Benennung der Zugangspunkte abweichen.
  - **Auf einem Repeater:** Ist ein Repeater in den Optionen zum Steuern ausgewählt, wählst du unter **Aufnehmendes Gerät** die Box oder ihn. Angeboten werden seine WLAN-Zugangspunkte und sein Netzwerk. Das geht auch, während die Box aufnimmt. Erprobt mit dem FRITZ!Repeater 1200 AX (`1-ath0` = 2,4 GHz, `1-ath1` = 5 GHz); andere Modelle können die Schnittstellen anders nennen. Die Aktion nimmt nur auf der Box auf.
  - **Geräte suchen:** In **Nur Verkehr von** und **Gerät hinzufügen** tippst du einen Teil des Namens, der IP-Adresse oder der MAC; Pfeiltasten und Enter wählen. Online-Geräte stehen oben.
  - **Ringpuffer:** Er arbeitet wie eine Dashcam: Er nimmt dauernd auf, behält nur die letzten Minuten (1 bis 30, vorbelegt 5; Größenlimit bis 500 MB, vorbelegt 100) im Arbeitsspeicher von Home Assistant und schreibt erst beim Sichern eine Datei. In der Karte „Ringpuffer“ steht oben jedes aufnehmende Gerät mit seinem Zustand, die Box zuerst; ein laufender Puffer wird dort mit **Jetzt sichern** gesichert und mit **Beenden und sichern** beendet; **Verwerfen** beendet ihn nach einer Rückfrage, ohne zu sichern. Darunter speicherst du mit **Einstellungen speichern** die Einstellungen des gewählten Geräts (sie gelten ab dem nächsten Start) und startest ihn. Im aufklappbaren Abschnitt **Automatisch sichern**, der für alle Ringpuffer gilt, wählst du einen Auslöser (Entität, Zustand aus der Liste und die Sekunden, die danach noch aufgezeichnet werden): Er sichert alle laufenden Puffer, startet aber keinen. Ein eingeschalteter Puffer kommt nach dem Neuladen und nach einem Neustart wieder; sein Inhalt beginnt dann neu. Dieselben Einstellungen gibt es als [Entitäten am Gerät](#ringpuffer-entitäten). Ausführlich und mit Bildern: [Der Ringpuffer](#ringpuffer).
  - **Ringpuffer auf einem Repeater:** Unter **Einstellungen für** in der Karte „Ringpuffer“ wählst du die Box oder einen gesteuerten Repeater; jeder hat eigene Einstellungen. Mehrere können gleichzeitig laufen, ihre Höchstgrößen dürfen zusammen höchstens 500 MB betragen. Über lange Zeit ist der Ringpuffer auf einem Repeater noch nicht erprobt.
  - **Paketfilter:** Beim Mitschnitt und beim Ringpuffer kannst du einen Filter in der Syntax von tcpdump eintragen, zum Beispiel `host 192.168.178.21 and not port 22` (weitere Beispiele auf der [Ringpuffer-Seite](#paketfilter)). Die Box wendet ihn selbst an, es kommen nur passende Pakete an. **Gerät hinzufügen** hängt `host <IP>` an, auch für die Box und die Repeater; ein solcher Filter erfasst den IPv6-Verkehr des Geräts nicht. Erlaubt sind höchstens 512 Zeichen ohne Anführungszeichen, und nur auf Heimnetz- und WLAN-Schnittstellen (`1-…`): Auf der Internetverbindung zeichnet die Box trotz Filter alles auf, deshalb ist das Feld dort gesperrt. Passt bei einem Mitschnitt bis zum Ende nichts, steht er als „fehlgeschlagen“ in der Liste. Lehnt die Box den Ausdruck ab, endet der Mitschnitt oder Ringpuffer mit einer Meldung. Erprobt mit einer Box und einem Repeater; AVM dokumentiert den Filter nicht für andere Programme.
  - **Vorhandene Mitschnitte:** Die letzten 30 Dateien liegen unter `/config/fritzbox_captures/<ID des Eintrags>/` und lassen sich herunterladen (Format „modified tcpdump“, Wireshark öffnet es) oder löschen. Je Datei steht die Zahl der Pakete, die Dauer, warum die Aufzeichnung endete, die Schnittstelle, das Gerät und beim Ringpuffer die auslösende Entität. Ein Mitschnitt, der fehlschlug oder nichts behielt, steht als „fehlgeschlagen“ mit dem Grund in der Liste, bis du ihn ausblendest.
  - **Herunterladen** speichert die Datei als `Datum-Uhrzeit_Gerät_Schnittstelle.pcap`, mit `-ring` beim Ringpuffer; im Ordner von Home Assistant behält sie ihren Namen.
  - **Auswerten** zeigt Pakete, Datenmenge und Dauer, die Protokolle mit ihren Anteilen, die größten Verbindungen als Tabelle (dein Gerät links, die Gegenstelle rechts) und die angefragten DNS-Namen. Geräte heißen wie in der Box, bei IPv6 erkannt an der MAC-Adresse im Paket; Gegenstellen nach den DNS-Antworten und dem Verbindungsaufbau (TLS) in der Datei selbst. Nach außen wird nichts gefragt; ohne Namen bleibt, was vor dem Mitschnitt aufgelöst oder verbunden wurde, verschlüsseltes DNS und meist QUIC. Verschlüsselter Verkehr zeigt nur, wer wie viel gesprochen hat, nicht was.
  - **Nur dieses Gerät** (oder auf der Seite eines Geräts „Mitschneiden“) behält nur den Verkehr dieses Geräts, erkannt an MAC- und IP-Adresse. Auf der Internetseite haben alle Geräte die Adresse der Box: Wähle dann LAN oder WLAN.
  - **Wichtig:** Ein Mitschnitt kann Passwörter und andere private Daten enthalten. Die Dateien liegen im Konfigurationsordner und damit auch in Backups von Home Assistant. Lösche sie, wenn du sie nicht mehr brauchst. Die Aktion `fritzbox_network.capture` startet einen Mitschnitt aus einer Automation.

**Aufräumen.** Die Box merkt sich jedes Gerät, das sie je gesehen hat. Hier stehen die Offline-Geräte, deren letzte Online-Zeit bekannt ist, mit Knöpfen für die Tage (3, 7, 14, 30, 90 Tage, 1 Jahr; vorbelegt mit der nächsten Stufe zur Option „Tage offline, bis ein Gerät als weg gilt“). Wähle Geräte aus oder alle und tippe auf „N Geräte entfernen“: Ein Dialog nennt die Namen und die Folgen, erst dann werden sie mit ihren Entitäten aus Home Assistant entfernt (in der Box bleiben sie). Online-Geräte, die Box und Repeater lehnt der Server ab, auch wenn das Panel sie anbieten würde. Darunter steht die Liste **Entfernte Geräte** mit „Wieder einbinden“; das lädt die Integration neu. Das ist dieselbe Liste wie „Ausgeblendete Geräte“ in den Optionen und die Reparatur für lange offline Geräte.

**Auch in der FRITZ!Box löschen.** Entfernst du ein einzelnes Offline-Gerät mit dem Papierkorb in der gruppierten Netzwerkliste oder auf seiner Seite, kann der Dialog es zusätzlich aus der Geräteliste der Box löschen. Der Haken ist nie vorbelegt und bleibt gesperrt, wenn die Box das Gerät als verbunden führt, es nicht mehr kennt oder das Löschen nicht zulässt. Gelöscht wird zuerst in der Box und nur bei Erfolg in Home Assistant; das lässt sich nicht rückgängig machen. Das Gerät kommt nicht unter „Entfernte Geräte“: Verbindet es sich wieder, ist es ein neues. Der Weg läuft über die Weboberfläche der Box und kann mit einem FRITZ!OS-Update brechen. „Aufräumen“ löscht nichts in der Box.

**Filter.** Der Gerätefilter der Optionen (Alle Geräte, Nur ausgewählte, Alle außer ausgewählten, Gastnetz und private MAC-Adressen ignorieren) mit einer **Vorschau**: Sie zeigt, welche Geräte bleiben, dazukommen oder **samt Entitäten entfernt werden**, bevor etwas geschrieben wird. „Änderungen anwenden“ fragt mit den Namen der Geräte nach, die verschwinden. Die Vorschau erscheint als Leiste am unteren Rand, sobald sich die Auswahl von der gespeicherten Einstellung unterscheidet. Verlässt du die Seite, ohne anzuwenden, fragt das Panel: **Anwenden**, **Verwerfen** oder **Weiter bearbeiten**. Beim Neuladen oder Schließen des Tabs fragt der Browser selbst. Wechselst du über die Seitenleiste von Home Assistant, ist dein Entwurf beim Zurückkommen noch da, solange die Seite nicht neu geladen wird. Das Panel schickt dabei die Liste mit, die du gesehen hast: Hat sich die Liste inzwischen geändert (ein Gerät ging online, die Box listet ein anderes), schreibt der Server nichts und du siehst die neue Vorschau. Entfernte Geräte verlieren ihre eigenen Namen, ihre Entitäts-IDs und ihren Verlauf; Bezüge in Automationen zeigen danach ins Leere. „Für Offline-Geräte keine Geräte anlegen“ gibt es weiter nur in den Optionen.

**Umsteigen.** Solange die Core-Integration „FRITZ!Box Tools“ für dieselbe Box eingerichtet ist, zeigt die Seite, welche ihrer Entitäten hier ein Gegenstück haben (übernehmen), welche keines haben, welche doppelt passen (Konflikt) und welche zu einer anderen Box gehören (übersprungen). In jeder Zeile steht die neue ID hier und, in welchen Automationen die alte benutzt wird. **Einstellungen übernehmen …** kopiert Name, Symbol, Bereich, Labels und Aliasse, die du bei der Core-Entität gesetzt hast, auf die Entität hier, wo dort noch nichts gesetzt ist, und ebenso Bereich, Name und Labels des Geräts. **Es wird nichts gelöscht, verschoben oder ausgeschaltet:** Die Entitäten hier behalten ihre IDs (und ihren eigenen Verlauf), FRITZ!Box Tools läuft weiter. Automationen, Dashboards und Personen, die die alten IDs nennen, stellst du von Hand auf die neuen um; danach schaltest du FRITZ!Box Tools aus. Das Panel schickt dabei die Liste mit, die du gesehen hast, und der Server schreibt nichts, wenn sie sich inzwischen geändert hat. Was kopiert wurde, steht in `/config/.storage/fritzbox_network.core_migration.<Eintrag>`; **Rückgängig …** nimmt genau das wieder weg.

Das Panel ist dem Look der anderen Panels des Autors nachempfunden, folgt ohne eigene Wahl unter Darstellung dem hellen und dunklen Theme von Home Assistant und kommt ohne waagerechtes Scrollen bis 360 px Breite aus.

## Ringpuffer

### Was er ist

Der Ringpuffer ist ein Dauer-Mitschnitt, der nur die letzten Minuten behält, wie eine Dashcam: Tritt ein Fehler auf, sicherst du, was **davor** passiert ist. Er liegt im Arbeitsspeicher von Home Assistant und schreibt erst beim Sichern eine Datei.

![Prinzip des Ringpuffers](images/ringpuffer/de-prinzip.svg)

Voraussetzungen wie beim [Mitschnitt](#seitenpanel): Der Box-Benutzer muss die Weboberfläche nutzen dürfen. Ein Repeater muss in den Optionen unter „Repeater steuern“ ausgewählt sein. Hat er ein anderes Kennwort als die Box, gibst du es in der Reparatur ein, siehe [Repeater steuern](#repeater-steuern).

### Schnellstart

1. Seitenleiste **FRITZ!Box → Box → Mitschnitt**, Karte **Ringpuffer**.
2. Unter **Einstellungen** die Schnittstelle (meist `1-lan`), den Zeitraum und die Höchstgröße wählen, auf Wunsch einen Paketfilter. Mit Repeatern heißt der Abschnitt **Einstellungen je Gerät**; dort wählst du zuerst bei **Einstellungen für** das Gerät. Darüber steht jedes Gerät mit seinem Zustand, die Box zuerst.
3. **Ringpuffer starten**.
4. Wenn etwas schiefgeht: **Jetzt sichern**.
5. Zum automatischen Sichern **Automatisch sichern** aufklappen (zugeklappt steht dort der gespeicherte Auslöser als Satz; er gilt für alle Ringpuffer), die Entität wählen, bei **Sichern, wenn sie** den Zustand und bei **Danach noch aufzeichnen** die Sekunden, dann **Auslöser speichern**.

### Einstellen

![Ein Satz Einstellungen für Panel und Gerät](images/ringpuffer/de-werte.svg)

Panel und Gerät zeigen und ändern dieselben Werte. Änderungen gelten **ab dem nächsten Start**; läuft der Puffer mit alten Werten, bietet das Panel **Jetzt neu starten (sichert vorher)** an. Änderst du bei laufendem Puffer etwas im Panel, geht auch **Einstellungen speichern und neu starten**.

| Einstellung | Grenzen | Vorbelegt | Panel | Gerät |
|---|---|---|---|---|
| Schnittstelle | wie im Paketmitschnitt der Box | Box `1-lan`, Repeater `1-ath0` | ja | ja |
| Dauer | 1 bis 30 Minuten | 5 | ja | ja |
| Größenlimit | 1 bis 500 MB, alle Puffer zusammen höchstens 500 MB | 100 | ja | ja |
| Paketfilter | bis 512 Zeichen, am Gerät bis 255 | leer | ja | ja |
| Nur Verkehr von (ein Gerät, im Panel suchbar nach Name, IP oder MAC) | wird beim Sichern angewandt | alle | ja | nein |
| Auslöser (einer für alle) | Entität, Zustand, 0 bis 1790 s (kürzer als der Zeitraum) | keiner, 30 s | ja | nein, Automation |
| Beim Neuladen und Stopp sichern | gilt für alle Puffer | an | ja | Schalter an der Box |

### An und aus

![Die Zustände an und aus](images/ringpuffer/de-zustaende.svg)

- Ein eingeschalteter Puffer kommt nach dem Neuladen der Integration (auch beim Speichern der Optionen) und nach einem Neustart von Home Assistant wieder. Sein Inhalt beginnt dann neu.
- Von selbst endet er nur, wenn die Box den Paketfilter ablehnt oder ein unerwarteter Fehler auftritt.
- Je Aufnahmegerät läuft nur eines: Ringpuffer, Mitschnitt oder WLAN-Band-Erkennung. Box und Repeater sind voneinander unabhängig.

### Sichern

![Wege zur Datei](images/ringpuffer/de-sichern.svg)

| Anlass in der Liste | Ausgelöst durch | Danach |
|---|---|---|
| `Ringpuffer, durch <entity>` | Auslöser | läuft weiter |
| Ringpuffer, per Aktion | `fritzbox_network.ring_save` | läuft weiter |
| Ringpuffer, per Knopf | Knopf oder „Jetzt sichern“ | läuft weiter |
| Ringpuffer, beim Beenden gesichert | Schalter aus, „Beenden und sichern“ | aus |
| Ringpuffer, beim Neuladen der Integration gesichert | Neuladen, Optionen speichern | kommt wieder |
| Ringpuffer, beim Stopp von Home Assistant gesichert | Stopp oder Neustart von Home Assistant | kommt wieder |

**Beenden ohne Datei:** **Verwerfen** in der Ringpuffer-Karte beendet einen laufenden Puffer nach einer Rückfrage, ohne zu sichern. Das Gehaltene und eine noch wartende Sicherung sind dann weg; früher gesicherte Dateien bleiben. Das geht nur im Panel, der Schalter sichert beim Ausschalten.

Beim Neuladen und beim Stopp wird nur gesichert, solange **Beim Neuladen und Stopp sichern** an ist (Häkchen im Panel oder Schalter am Gerät der Box).

### Der Auslöser

![Ablauf des Auslösers](images/ringpuffer/de-ausloeser.svg)

- Er **startet nichts**. Läuft kein Puffer, geschieht nichts; Panel und Problem-Sensor weisen darauf hin.
- Die Entität suchst du im Panel nach Name oder ID und wählst sie aus der Liste darunter; darunter steht ihr aktueller Zustand. **×** leert das Feld.
- Er sichert **alle** laufenden Puffer.
- **Sichern, wenn sie** bietet die Zustände an, die zur Entität passen, mit Übersetzung und internem Wert, etwa „Aus (off)“. **wechselt (jede Änderung)** nimmt jeden Wechsel. Über **Anderer Wert …** gibst du den internen Wert selbst an. Bei Zahlenwerten gibt es keine Schwellen: Dafür eine Automation mit `fritzbox_network.ring_save`.
- **Danach noch aufzeichnen** ist die Zeit zwischen Ereignis und Sichern, damit die Datei auch zeigt, was danach geschah. Beispiel: Bei 5 Minuten Zeitraum und 30 Sekunden enthält sie etwa 270 s davor und 30 s danach. Möglich sind höchstens 10 s weniger als der Zeitraum, bei 30 Minuten also 1790 s. Solange eine Sicherung wartet, kommt keine zweite dazu. Ein Ringpuffer mit kürzerem Zeitraum, etwa auf einem Repeater, sichert früher (10 s unter seiner Länge), damit das Ereignis in jeder Datei steht. Einer, der während der Wartezeit beendet oder verworfen wird, wird nicht gesichert.
- **Auslöser entfernen** schaltet ihn ab.
- „Nicht verfügbar“ oder „unbekannt“ allein löst nichts aus. `on` → nicht verfügbar → `off` zählt, `on` → nicht verfügbar → `on` nicht.

### Automationen

Die Aktion `fritzbox_network.ring_save` („Ringpuffer sichern“) sichert, ohne den Puffer zu beenden:

| Angabe | Wirkung |
|---|---|
| keine | Puffer der Box |
| Ziel: Gerät oder Ringpuffer-Entität | genau dieser, auch der eines Repeaters |
| `all: true` | alle laufenden |
| `delay: 0` bis `1790` | erst weiter aufzeichnen; ein zweiter Aufruf während des Wartens kommt nicht dazu. Gewartet wird höchstens bis 10 s unter die Länge des Ringpuffers, damit der Zeitpunkt des Aufrufs in der Datei bleibt |

```yaml
action: fritzbox_network.ring_save
data:
  delay: 30
  all: true
```

Läuft keiner, meldet die Aktion einen Fehler. Ein- und ausgeschaltet wird mit `switch.turn_on` und `switch.turn_off` auf dem Schalter.

Der Blueprint **Ringpuffer bei einem Ereignis sichern** fragt Entität, Zustand und Wartezeit ab. Anders als der eingebaute Auslöser zählt er einen Wechsel **aus** „nicht verfügbar“ nie. Richte nicht beides für dasselbe Ereignis ein.

[![Blueprint importieren](https://my.home-assistant.io/badges/blueprint_import.svg)](https://my.home-assistant.io/redirect/blueprint_import/?blueprint_url=https://github.com/bertel2020/HA-fritzbox_network/blob/main/blueprints/automation/fritzbox_network/ring_buffer_save.yaml)

### In Übersicht und Menü

| Zustand | Zeichen am Tab **Box** | Übersicht |
|---|---|---|
| Ein Ringpuffer braucht Aufmerksamkeit | oranger Punkt | steht unter **Auffälligkeiten**, mit Gerät und Grund |
| Ein einzelner Mitschnitt läuft | roter, pulsierender Punkt | steht ganz oben mit der Restzeit |
| Ringpuffer laufen | blauer Ring | die Kachel **Box** sagt es |

Treffen mehrere zu, gilt die obere Zeile. **Letzte 24 Stunden** nennt je Gerät die letzte Sicherung samt Auslöser und den letzten Mitschnitt, außerdem Fehlschläge.

### Im Panel

Die Bilder zeigen Beispieldaten.

**Aus:** Einstellungen und Auslöser

<p align="center"><img src="images/ringpuffer/de-panel-aus.png" alt="Ringpuffer-Karte, ausgeschaltet" width="640"></p>

**Läuft,** mit inzwischen geänderten Einstellungen

<p align="center"><img src="images/ringpuffer/de-panel-laeuft.png" alt="Ringpuffer-Karte, läuft" width="640"></p>

**Gesicherte und fehlgeschlagene Aufnahmen** in der Liste des Mitschnitts

<p align="center"><img src="images/ringpuffer/de-panel-liste.png" alt="Liste mit Ringpuffer-Dateien" width="640"></p>

### Paketfilter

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

### Wenn etwas nicht stimmt

| Grund im Ringpuffer-Problem | Bedeutung | Was tun |
|---|---|---|
| Bekommt nichts | Box oder Repeater liefern nichts; neue Versuche nach 5 s, 15 s, dann alle 60 s | Verbindung, Schnittstelle und Benutzerrechte prüfen |
| Sichern fehlgeschlagen | etwa noch nichts im Puffer, oder das gewählte Gerät war still | Grund in der Liste im Panel lesen |
| Filter abgelehnt | der Puffer ist beendet | Filter korrigieren, neu starten |
| Unerwartet beendet | interner Fehler, der Puffer ist aus | Protokoll von Home Assistant ansehen |
| Konnte nicht starten | Gerät belegt, über 500 MB oder ungültige Werte | Werte prüfen, neu starten |
| Auslöser gesetzt, kein Ringpuffer läuft | es würde nichts gesichert; erscheint auch, wenn du den Puffer absichtlich nur zeitweise laufen lässt | einschalten oder Auslöser leeren |

Filter abgelehnt, unerwartet beendet, nicht gestartet und nicht gesichert nennt auch die Ringpuffer-Karte im Panel.

### Grenzen und Datenschutz

- Absturz oder Stromausfall: Der Inhalt des Puffers ist verloren.
- Das Größenlimit belegt Arbeitsspeicher deines Home-Assistant-Geräts.
- Die 30 neuesten Dateien bleiben, Mitschnitte und Ringpuffer zusammen; die Liste hält 10 Fehlschläge.
- Dateien liegen unter `/config/fritzbox_captures/<ID des Eintrags>/` und damit auch in Backups. Sie können Passwörter und andere private Daten enthalten.
- Zwei Sicherungen in derselben Sekunde: Die zweite schlägt fehl.

### Umstieg von 1.20.0

Die bisherigen Ringpuffer-Optionen werden beim ersten Start **einmal** übernommen; ein Autostart wird zu „eingeschaltet“. Danach stehen sie nicht mehr in den Optionen. Gehst du auf 1.20.0 zurück, sind die Ringpuffer-Einstellungen dort weg; notiere sie dir bei Bedarf vor dem Update. Lassen sie sich beim Update nicht speichern, bleiben die Optionen unverändert und die Integration startet nicht; das Protokoll nennt den Grund.

Prüfe nach dem Update die Werte und den Auslöser im Panel, und ob der Puffer läuft, falls der Autostart an war.

## Blueprints

Mit der Integration kommen drei Automations-Blueprints. Importiere sie mit den Buttons; sie erscheinen unter **Einstellungen → Automatisierungen & Szenen → Blueprints**.

| Blueprint | Was es tut | Import |
|-----------|------------|--------|
| Benachrichtigung bei neuem Gerät | Sendet bei jedem Ereignis `fritzbox_network_new_device` eine Benachrichtigung | [![Blueprint für neue Geräte importieren](https://my.home-assistant.io/badges/blueprint_import.svg)](https://my.home-assistant.io/redirect/blueprint_import/?blueprint_url=https://github.com/bertel2020/HA-fritzbox_network/blob/main/blueprints/automation/fritzbox_network/new_device_notification.yaml) |
| Zeitplan für den Internetzugang | Sperrt den Internetzugang von Geräten zu einer Uhrzeit und gibt ihn zu einer anderen wieder frei, an gewählten Tagen | [![Blueprint für den Zeitplan importieren](https://my.home-assistant.io/badges/blueprint_import.svg)](https://my.home-assistant.io/redirect/blueprint_import/?blueprint_url=https://github.com/bertel2020/HA-fritzbox_network/blob/main/blueprints/automation/fritzbox_network/internet_schedule.yaml) |
| Ringpuffer bei einem Ereignis sichern | Wechselt eine Entität auf einen Zustand, sichert die Aktion `ring_save` den Ringpuffer nach einer Wartezeit. Vorbelegt: Zustand `off`, 30 Sekunden, alle Ringpuffer. Der Ringpuffer muss laufen | [![Blueprint für den Ringpuffer importieren](https://my.home-assistant.io/badges/blueprint_import.svg)](https://my.home-assistant.io/redirect/blueprint_import/?blueprint_url=https://github.com/bertel2020/HA-fritzbox_network/blob/main/blueprints/automation/fritzbox_network/ring_buffer_save.yaml) |

Der Blueprint für den Ringpuffer und der Auslöser im Panel tun Ähnliches; richte nicht beides für dasselbe Ereignis ein (Unterschiede unter [Automationen](#automationen)).

Der Zeitplan braucht das Recht „FRITZ!Box Einstellungen“. Hat sich die Adresse eines Geräts seit der letzten Aktualisierung geändert, wird dieses Gerät nicht geschaltet und der Lauf meldet einen Fehler. Beim Start passiert nichts: Ein Neustart während der Sperrzeit lässt den Zugang, wie er ist. Statt einzelner Geräte kannst du eine **Gruppe** (ein Label auf den Schaltern „Internetzugang“) wählen; dann gilt der Zeitplan für jeden Schalter mit diesem Label, auch für später hinzugefügte.

## Zusammen mit der Core-Integration

Die Core-Integration „AVM FRITZ!Box Tools“ kann parallel laufen. Seit Home Assistant 2026.8 gehört jedes Gerät genau einer Integration; es entstehen also **zwei getrennte Geräte** pro Netzwerkgerät, mit doppelten Trackern und doppelter Last auf der Box (jede Integration lädt die Beschreibung der Box und fragt sie ständig ab; ein langsames Laden kann daran liegen). Schalte die Core-Integration aus, sobald du auf diese umgestiegen bist; wie, steht unter „So steigst du um“.

Eine automatische Umstellung der Verweise (Automationen, Dashboards, Personen) gibt es nicht: Die Entitäten hier behalten ihre IDs, und die Core-Entitäten werden nicht umbenannt oder verschoben. Das Panel (Einstellungen › Umsteigen) zeigt dir, wo die Core-Entitäten benutzt werden, und kopiert ihre Einstellungen.

### Was die Core-Integration kann und wo es hier steht

| Core „FRITZ!Box Tools“ | Hier |
|---|---|
| Gerätetracker, „Gerätetracking“ (Option) | Gerätetracker nach MAC, mit „Als anwesend werten“ (30 s); neue Geräte bekommen ihn eingeschaltet (Home Assistant 2026.11 schaltet Tracker von Routern sonst aus). Die Option „Anwesenheits-Entitäten anlegen (Gerätetracker)“ ist das Gegenstück zum Gerätetracking |
| Internetverbindung, IP, Durchsatz, Bytes, DSL-Werte | Internet-Sensoren und die Internet-Seite im Panel; Verbindungsstatus und Durchsatz an, der Rest aus |
| Verbindungszeit, Höchstrate der Leitung | „Internet verbunden seit“ und „Leitungsrate (laut Box)“ (aus) |
| Leitung (`is_linked`) | Binärsensor „Leitung“ (aus) |
| Neustart, Neu verbinden | Buttons (aus) und Panel mit Rückfrage |
| Cleanup (Geräte aufräumen) | Button „Lange offline Geräte aufräumen“ (aus) und Panel |
| Betriebszeit, CPU-Temperatur | „Letzter Neustart“ und „CPU-Temperatur“ |
| Firmware-Update | Update-Entität, mit Installieren |
| WLAN-Schalter, Gast-WLAN | Schalter je Band und Gast-WLAN der Box; die WLAN-Schalter eines Repeaters sind aus, weil im Mesh die Box das WLAN einstellt |
| Gast-WLAN-QR, Passwort setzen | Bild (aus) und Aktion `set_guest_wifi_password` |
| Internetzugang, Priorität, Wake on LAN je Gerät | ja, dazu Zugangsprofile als Auswahl |
| Portfreigabe-Schalter (nur für den Home-Assistant-Rechner) | Schalter je Portfreigabe, standardmäßig aus |
| Entdeckung | SSDP |
| Rufumleitungen, `dial` | **nicht**; Telefonie bleibt bei `fritzbox_phone` bzw. bei „FRITZ!Box Tools“ |
| Repeater als eigener Eintrag (Neustart, WLAN, Update der Repeater) | Repeater lassen sich in den Optionen zum Steuern auswählen (siehe unten); sie bleiben dabei Geräte der Box |

Darüber hinaus gibt es hier VPN, Routen, Mesh-Topologie, Verläufe und das Seitenpanel.

### So steigst du um

1. **Beide laufen lassen** und vergleichen: Im Panel unter *Einstellungen › Umsteigen* siehst du, welche Core-Entität hier ein Gegenstück hat und wo die Core-Entitäten benutzt werden.
2. **Einstellungen übernehmen** (dort): kopiert Name, Symbol, Bereich, Labels und Aliasse der Core-Entitäten (und Bereich, Name und Labels ihrer Geräte) auf die hier, wo dort noch nichts gesetzt ist. Gelöscht wird nichts.
3. **Verweise umstellen**, von Hand: Automationen, Dashboards und Personen, die Core-Entitäten nennen, auf die neuen IDs. Denk auch an **Labels**: Nutzt eine andere Integration oder ein Skript ein Label (zum Beispiel für die Auswahl von Entitäten), liegt es nur an den Core-Entitäten, bis du es hier setzt; „Einstellungen übernehmen“ erledigt das für die übernommenen. Beachte außerdem Entitäten, die hier standardmäßig aus sind (CPU-Temperatur, Neustart, Gast-WLAN-QR): Wer sie vom Core kennt, schaltet sie hier ein.
4. **Ein, zwei Tage warten**, ob Automationen mit den neuen Trackern sauber schalten. Beim Tracker gilt hier „Als anwesend werten“ 30 Sekunden, beim Core 180: Wer es länger will, stellt es in den Optionen ein.
5. **Core ausschalten, nicht löschen** (Einstellungen › Geräte & Dienste › FRITZ!Box Tools › ⋮ › Deaktivieren), auch den Eintrag eines Repeaters. So bleibt ein Rückweg. Gelöscht wird er erst, wenn alles läuft.

Der Verlauf der Core-Entitäten bleibt in Home Assistant liegen, wächst aber nicht weiter; die Entitäten hier beginnen ihren Verlauf neu.

### Repeater steuern

In den Optionen der Box wählst du unter **Repeater steuern** die Repeater aus dem Mesh aus, die du von hier aus bedienen willst. Ein Repeater ist schon ein Gerät der Box; die gewählten bekommen an diesem Gerät zusätzlich:

- den Sensor **Letzter Neustart** (an),
- den Button **Neu starten** (aus),
- die **WLAN-Schalter** je Band (**aus**, siehe unten) und, wenn der Repeater ein Gastnetz meldet, den Schalter **Gast-WLAN** (**aus**),
- das Bild **Gast-WLAN-QR-Code** (aus, weil es das Passwort zeigt, wie das der Box),
- den Sensor **CPU-Temperatur** (aus; nur bei Repeatern, die ihn zeigen, und nur gelesen, solange er an ist),
- die **Update**-Entität „Firmware“ mit dem Knopf Installieren,
- die [Ringpuffer-Entitäten](#ringpuffer-entitäten) (Sensoren an, der Rest **aus**); im Panel lässt er sich außerdem als aufnehmendes Gerät wählen.

**Eigenes Kennwort am Repeater:** Wählst du in den Optionen einen Repeater neu aus, der Benutzer und Kennwort der Box nicht annimmt, fragt ein weiterer Schritt gleich nach seinem Kennwort („Nichts eintragen“ speichert ohne). Später änderst oder entfernst du die Anmeldung dort über **Anmeldung eines Repeaters ändern**. Lehnt ein Repeater die Anmeldung zweimal hintereinander ab, erscheint außerdem unter Einstellungen › Reparaturen „Ein Repeater nimmt die Anmeldung nicht an“. In beiden gibst du das Kennwort seiner Oberfläche ein, den Benutzer nur, wenn am Repeater die Anmeldung mit Benutzer eingeschaltet ist; leer gelassen, probiert die Integration den Benutzer, den der Repeater nennt, den der Box und keinen. Sie prüft die Eingabe, merkt sie sich nur für diesen Repeater (nicht im Diagnose-Download) und lädt neu. Solange die Anmeldung abgelehnt wird, fragt sie den Repeater nur alle 6 Stunden ab, seine Entitäten sind nicht verfügbar und er zeichnet nichts auf; änderst du das Kennwort direkt am Repeater zurück, lade die Integration neu, um nicht zu warten. Wählst du den Repeater ab, wird sein Eintrag gelöscht. Erprobt ist ein FRITZ!Repeater 1200 AX mit eigenem Kennwort, nicht mit eingeschaltetem Benutzer.

Die Integration meldet sich dafür am Repeater selbst an, mit **Benutzer und Kennwort der Box**; das hat an einem FRITZ!Repeater 1200 AX funktioniert. Die Adresse nimmt sie aus der Geräteliste der Box, eine neue Adresse wird also übernommen. Ein Repeater wird alle 5 Minuten abgefragt, unabhängig von der Box; ist er nicht erreichbar, sind nur seine Entitäten nicht verfügbar. Es braucht das Recht „FRITZ!Box Einstellungen“. Die WLAN-Schalter eines Repeaters sind deshalb **standardmäßig aus**: Ein Repeater im Mesh übernimmt seine WLAN-Einstellungen von der Box, und ungeprüft ist, ob die Box ein WLAN, das du am Repeater schaltest, bei der nächsten Synchronisation wieder zurücksetzt. Die Netze schaltest du an der Box (Schalter je Band und Gast-WLAN der Box). Brauchst du die Schalter am Repeater doch, etwa bei einem Repeater ohne Mesh, schaltest du sie unter Einstellungen › Geräte & Dienste › Entitäten ein.

## Datenschutz und Sicherheit

- Die Kommunikation mit der FRITZ!Box bleibt im lokalen Netz (HTTP oder, wenn gewählt, HTTPS). Die Integration baut keine Verbindung ins Internet auf, außer für den **Verbindungstest** unter Box › Verbindungstest: Er verbindet sich auf Knopfdruck mit `1.1.1.1`, der IPv6-Adresse desselben Dienstes und `example.org`, und wenn du den Verlauf einschaltest, alle 5 Minuten. Ebenso fragt die **Aufzeichnung** der Box-Seite (nur wenn du sie einschaltest) alle 5 Minuten die Box selbst nach CPU-Auslastung, Temperatur und RAM; sie bleibt im lokalen Netz.
- Die Zugangsdaten liegen im Eintrag von Home Assistant. Lege der Integration einen eigenen Benutzer mit nur dem nötigen Recht an, ohne Zugriff aus dem Internet.
- MAC- und IP-Adressen und Gerätenamen stehen als Entitätsattribute in Home Assistant. Wer dort Zugriff hat, sieht sie.
- Die **Diagnosedaten** (⋮ am Eintrag → Diagnose herunterladen, oder im Panel unter Einstellungen › Hilfe und Info) entfernen Zugangsdaten, die Adresse der Box sowie MAC- und IP-Adressen und Namen der Geräte. Sie zeigen außerdem, wie lange die letzte und die langsamste Abfrage dauerte, und die Internetverbindung (Zustand, Raten, DSL-Werte, Art der letzten Ereignisse) ohne die externen Adressen, DNS-Server und das Leitungsspektrum, dazu Gast-WLAN, Firmware-Angebot und den Zustand der Ringpuffer (ohne Dateinamen, Filter und Fehlertexte). Für die Geräte aus den Mesh-Daten nennen sie Schnittstellen und Verbindungen: Jede MAC-Adresse ist durch einen Platzhalter ersetzt, dazu stehen der Hersteller der Adresse und ein Verweis auf den Eintrag in der Geräteliste der Datei, damit eine Meldung zeigt, warum ein Gerät keinen Access Point hat. Für Modelle, die sich anders verhalten, nennen sie auch Modell, FRITZ!OS, die Rechte des Box-Benutzers, die Art gescheiterter Abfragen und wie die Weboberfläche geantwortet hat (Seite, Namen der Felder, Fehlercode). Lehnt die Box eine ihrer Einstellungen ab, steht ihre Begründung dabei; Adressen und Zitiertes werden daraus entfernt. Deine Einstellungen der Integration stehen mit in der Datei, etwa ein gespeicherter Mitschnittfilter oder die Entität eines Auslösers, und WLAN-Namen können enthalten sein. Sieh die Datei vor dem Teilen trotzdem durch.
- **Paketmitschnitte** enthalten den Verkehr der aufgezeichneten Schnittstelle, auch Passwörter und andere private Daten, soweit er unverschlüsselt ist. Sie liegen unter `/config/fritzbox_captures` und damit in Backups. Im Panel können nur Administratoren aufzeichnen, auswerten und herunterladen, und die Aktionen `capture` und `ring_save` lehnen andere Benutzer ab. Den Schalter **Ringpuffer** und den Knopf **Ringpuffer sichern** kann dagegen bedienen, wer in Home Assistant diese Entitäten bedienen darf, und auch Automationen und der Auslöser sichern.
- Die Integration kann den Internetzugang von Geräten sperren. Wer in Home Assistant Schalter bedienen darf, kann das also auch.

## Markenhinweis

Die Integration enthält ein eigenes Symbol im von Home Assistant unterstützten lokalen Verzeichnis `custom_components/fritzbox_network/brand/`, aber keine Marken oder Logos von AVM.

> **Markenhinweis:** Dieses Projekt ist eine unabhängige, inoffizielle Integration und steht in keiner Verbindung zu AVM bzw. der FRITZ! GmbH. FRITZ!, FRITZ!Box und FRITZ!OS sind geschützte Marken ihrer jeweiligen Inhaber. „Home Assistant“ ist eine Marke der Open Home Foundation.

## Unterstützte Geräte

- **FRITZ!Box**-Router mit eingeschaltetem TR-064 (siehe Voraussetzungen). Weitere Funktionen (Mesh, WireGuard, Adressvergabe, Mitschnitt) brauchen ein aktuelles FRITZ!OS und entfallen, wo die Box sie nicht anbietet.
- **FRITZ!Repeater** und andere Mesh-Zugangspunkte, solange die Box sie in ihrem Mesh listet.
- Nicht unterstützt: ein Repeater als Ziel der Einrichtung (mit dem Mesh-Master verbinden) und Router anderer Hersteller.

## Anwendungsfälle

- Anwesenheit: ein Gerätetracker je Netzwerkgerät, per MAC-Adresse, für Automationen wie „Licht aus, wenn das letzte Handy geht".
- Kindersicherung: den Internetzugang eines Geräts per Schalter nach Zeitplan sperren.
- Wake on LAN: PC oder Server aus einem Dashboard oder einer Automation starten.
- Leitungswache: Internetausfall, geänderte externe Adresse oder verlorenen Repeater über Sensoren, Ereignisse und Reparaturen bemerken und sich per eigener Automation benachrichtigen lassen.
- Diagnose: Funk-Check, Topologie, Mitschnitt und Verbindungsprüfung im Seitenpanel.
- Fehler einfangen: den [Ringpuffer](#ringpuffer) mitlaufen lassen und sichern, wenn eine Entität den Fehler anzeigt.

## Bekannte Einschränkungen

- Die Daten kommen per Abfrage (Standard alle 30 Sekunden); eine Änderung erscheint daher verzögert. Die Box meldet manche Änderungen selbst erst nach etwa einer Minute.
- Der Internetzugang lässt sich nur für Geräte mit IPv4-Adresse sperren; die Box nimmt den Befehl über die Adresse an, die Sperre folgt dann dem Gerät.
- Eine [Zeitsperre](#seitenpanel) hebt Home Assistant auf, nicht die Box: Ist Home Assistant zum Ende aus, bleibt das Gerät gesperrt, bis es wieder läuft.
- Auch ein [Profil auf Zeit](#seitenpanel) stellt Home Assistant zurück, nicht die Box: Ist Home Assistant zum Ende aus, bleibt das Profil, bis es wieder läuft. Für Gastgeräte gibt es das nicht.
- Was über TR-064 hinausgeht (VPN, Adressvergabe, Mitschnitt), wird aus der Weboberfläche der Box gelesen. AVM kann sie mit einem FRITZ!OS-Update ändern; die Entitäten sind dann nicht verfügbar oder bleiben leer, bis die Integration angepasst ist.
- Die feste IPv4-Adresse eines Geräts wird über die Weboberfläche der Box geschrieben. Erfasst ist der Aufruf an einer FRITZ!Box 7590 AX mit FRITZ!OS 8.25; andere Modelle und Versionen können abweichen.
- Private (zufällige) MAC-Adressen gelten nach einem Wechsel als neue Geräte.
- Ein Ringpuffer liegt nur im Arbeitsspeicher: Bei einem Absturz oder Stromausfall ist sein Inhalt verloren. Einen Paketfilter wendet die Box nur im Heimnetz und WLAN an.
- Einstellungen kann nur ein Benutzer mit dem Recht „FRITZ!Box-Einstellungen" ändern.
- Ein Repeater wird nicht als eigener Eintrag eingerichtet; gesteuert werden Repeater über die Optionen der Box.
- Nur eine FRITZ!Box je Eintrag; die Core-Integration „AVM FRITZ!Box Tools" ist zu trennen (siehe oben).

## Fehlerbehebung

| Problem | Prüfen |
|---------|--------|
| Integration wird nicht gefunden | Zielordner heißt exakt `custom_components/fritzbox_network`; `manifest.json` liegt direkt darin; Home Assistant wurde neu gestartet |
| „Verbindung fehlgeschlagen“ bei der Einrichtung | Host erreichbar, TR-064 aktiviert, bei TLS oder abweichendem Port die Eingaben prüfen |
| „Benutzername oder Kennwort falsch“ | Mit denselben Daten an der Weboberfläche der Box anmelden; der Benutzer braucht das Recht „FRITZ!Box Einstellungen“ |
| „Mesh-Repeater“ bei der Einrichtung | Mit der Box verbinden, die der Mesh-Master ist |
| Es fehlen Schalter und Wake-on-LAN-Buttons | Dem Benutzer das Recht „FRITZ!Box Einstellungen“ geben (Hinweis unter Reparaturen) |
| Ein Gerät fehlt | Gerätefilter, Gastnetz, private MACs und die Option für Offline-Geräte prüfen; unter „Ausgeblendete Geräte“ nachsehen |
| Ein gelöschtes Gerät kommt zurück | Es war online, oder es wurde in den Optionen wieder eingeblendet. Ein Gerät, das du im Panel auch in der FRITZ!Box löschst, ist beim nächsten Verbinden wieder neu; löschst du es in der Oberfläche der Box, bleibt es bekannt. |
| Der Schalter für den Internetzugang zeigt den alten Zustand | Die Box meldet Änderungen manchmal erst nach etwa einer Minute; der Schalter zeigt die neue Stellung bis dahin sofort |
| Internetzugang lässt sich nicht schalten | Das Gerät braucht eine IPv4-Adresse; reine IPv6-Geräte lassen sich nicht sperren. Die Box nimmt den Befehl über die Adresse an (die Sperre folgt dann dem Gerät): Hat sie sich seit der letzten Aktualisierung geändert, lehnt der Schalter ab und funktioniert nach der nächsten Aktualisierung wieder |
| Ein Gerät steht doppelt | Es hat zwei MAC-Adressen (LAN und WLAN), oder eine private MAC hat gewechselt; das überzählige Gerät löschen oder per Filter ausblenden |
| Der Mitschnitt meldet „keine Daten“ | Die Schnittstelle hatte in der Zeit keinen Verkehr (Gastnetz, ungenutzte Anschlüsse) oder es gibt sie nicht; eine andere wählen oder länger aufzeichnen |
| Ein gefilterter Mitschnitt steht als „fehlgeschlagen“ da | Bis zum Ende passte kein Paket, oder die Box hat den Ausdruck abgelehnt; der Grund steht in der Liste |
| „Ringpuffer-Problem“ ist an, oder der Auslöser sichert nichts | Der Auslöser startet keinen Puffer. Die Gründe stehen unter [Wenn etwas nicht stimmt](#wenn-etwas-nicht-stimmt) |
| „Auch in der FRITZ!Box löschen“ ist gesperrt | Der Hinweis daneben nennt den Grund: Die Box führt das Gerät als verbunden oder nicht mehr, lässt das Löschen nicht zu, oder sie konnte nicht gefragt werden |
| Das Ereignisprotokoll bleibt leer oder wird abgelehnt | Dem Benutzer das Recht „FRITZ!Box Einstellungen“ geben |
| Die Karte „Funkkanal und Umgebung“ zeigt nur den Kanal | Dem Benutzer das Recht „FRITZ!Box Einstellungen“ geben; hat er es schon, liefert die Box keine WLAN-Umgebung |
| Zu viele Entitäten | Option „Für Offline-Geräte keine Geräte anlegen“ einschalten, Filter nutzen |

Für detaillierte Meldungen unter **Einstellungen → System → Protokolle** nach `fritzbox_network` suchen. Mit Log-Stufe `debug` für `custom_components.fritzbox_network` erscheint pro Abfrage ihre Dauer.

## Entwicklung und Tests

```bash
python3 -m venv .venv
.venv/bin/pip install -r requirements-dev.txt
.venv/bin/ruff check custom_components tests
.venv/bin/ruff format --check custom_components tests
.venv/bin/pytest
node --test tests/js/*.test.mjs
```

Die letzte Zeile testet die Logik der Karten und des Seitenpanels und braucht Node.js. Home Assistant 2026.8 und neuer braucht Python 3.14.

Die Tests laufen gegen einen Fake-Client mit anonymisierten Aufnahmen einer FRITZ!Box (`tests/fixtures/`). Eine FRITZ!Box braucht es dafür nicht.

Wie du mitmachen kannst, steht in [CONTRIBUTING.md](../CONTRIBUTING.md).
