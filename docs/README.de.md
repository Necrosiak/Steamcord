# Steamcord

**Discord im Steam-Spielmodus** — ein [Decky Loader](https://github.com/SteamDeckHomebrew/decky-loader)-Plugin für Steam Deck / Steam Machine / Bazzite / SteamOS und Windows (Big Picture).

Sprachchat, Direktnachrichten und Bildschirmübertragung direkt aus dem Schnellzugriffsmenü — ohne den Spielmodus zu verlassen und ohne zweites Gerät.

🌍 **Sprachen:** [English](../README.md) · [Français](README.fr.md) · **Deutsch** · [Español](README.es.md) · [Italiano](README.it.md) · [Português](README.pt.md) · [Nederlands](README.nl.md) · [Polski](README.pl.md) · [Русский](README.ru.md)

> **Steamcord ist ein unabhängiges Projekt.** Es wurde ursprünglich von
> [Deckcord](https://github.com/marios8543/Deckcord) inspiriert (siehe Danksagungen), aber der Code
> wurde weitgehend neu geschrieben und folgt nun seiner eigenen Richtung — es ist nicht mit
> diesem Projekt verbunden oder von ihm befürwortet.
>
> Die Oberfläche ist in 9 Sprachen verfügbar und folgt der Steam-Sprache. Neue Beschriftungen können vorübergehend auf Englisch erscheinen.

## Neuigkeiten

- **[1.49.0](https://github.com/Necrosiak/Steamcord/releases/tag/v1.49.0) — Conversations**: letzte und favorisierte Direktnachrichten, Gruppen und Serverkanäle im QAM und in der erweiterten Ansicht.
- **Discord-Status**: Änderungen erneuern den Zeitstempel und entfernen eine frühere Ablaufzeit. Die Anzeige folgt der Bestätigung des Clients; Fehler werden gemeldet.
- **Benachrichtigungsbilder**: fehlende oder defekte Bilder behalten den Standardavatar, auch bei Clyde.
- Ein ZIP für Linux und Windows. Siehe [Windows](WINDOWS.md), [Linux](OS-NOTES.md) und [Änderungsprotokoll](../CHANGELOG.md).

Die Windows-Unterstützung baut auf der Arbeit von [@SilvertongueRED](https://github.com/SilvertongueRED) auf.

---

## Wie es funktioniert

Steamcord startet **[Vesktop](https://github.com/Vencord/Vesktop)** — einen echten, nativen Discord-Client — unsichtbar im Hintergrund und steuert ihn über das Chrome DevTools Protocol. Das Plugin injiziert einen kleinen Client und stellt alles im **Schnellzugriffsmenü** von Steam bereit.

Der Wechsel zu nativem Code löst die schwierigen Probleme des alten Ansatzes mit verstecktem Browser: **dein Mikrofon und der Sprachton funktionieren nativ**, genau wie in der Discord-Desktop-App — keine Erfassungs-Tricks, keine Autoplay-Umgehungen. Vesktop wird automatisch gestartet (und installiert, falls nicht vorhanden), bleibt über Neustarts hinweg angemeldet und braucht im Spielmodus nie ein Desktop-Fenster.

---

## Funktionen

Sprachchat, Nachrichten und Gespräche sind unter Linux und Windows verfügbar. Linux-Audiorouting, Ingame-Overlays und Controller-Sprachkürzel haben plattformspezifische Voraussetzungen: siehe [Windows](WINDOWS.md#linux-only-features) und [Linux](OS-NOTES.md).

- **Ein Discord pro Steam-Konto (Multi-Session)** — Jeder Steam-Nutzer der Maschine bekommt **sein eigenes Discord-Profil**: Steam-Konto wechseln und Steamcord wechselt Discord automatisch in Sekunden (beim ersten Mal erscheint der QR-Login; danach wird jede Sitzung gemerkt). Niemand landet im Discord eines anderen.
- **QR-Code-Anmeldung** — Scanne einen QR-Code mit der Discord-Handy-App, um dich sofort anzumelden. Auf deinem Handy: *Discord → Einstellungen → QR-Code scannen*, dann auf den im Panel angezeigten Code richten. Kein Passwort-Tippen auf dem Deck.
- **CAPTCHA lösen, ohne Desktop-Modus** — Discord setzt manchmal ein CAPTCHA auf seine Anmeldeseite; solange es nicht gelöst ist, wird kein Anmelde-Ticket ausgestellt und der QR-Code wird endlos neu erzeugt. Steamcord erkennt das und spiegelt die Anmeldeseite im Spielmodus, damit du die Aufgabe mit dem Controller lösen kannst: Steuerkreuz bewegt den Zeiger, A klickt.
- **Einheitliche Navigation** — Oben die Tabs **Sprache / Text / ⚙️ Einstellungen**, darunter ein gemeinsamer **Server / DMs**-Umschalter — dieselbe Quellenauswahl gilt für Sprache und Text.
- **Sprachchat** — Tritt Sprachkanälen bei und höre alle, jedes Mitglied live angezeigt (Sprechring, Stumm-/Taub-Abzeichen), mit Lautstärkeregler pro Person (0–200 %) **und lokalem Stummschalten pro Person** (jemanden nur für dich stummschalten, ohne dass er es merkt). Mikrofon und Ton sind nativ (Vesktop).
- **Ton Spiel / Discord** — Ein Regler im Anruf gleicht Spiel und Discord in deinem Headset aus, wie der Party-Chat-Mix der PlayStation. Nur was du hörst ändert sich: Anruf und Go Live bleiben unberührt.
- **Direktnachrichten (DMs & Gruppen-DMs)** — Durchsuche deine Unterhaltungen und starte/tritt Sprachanrufen mit Freunden direkt aus dem Schnellzugriffsmenü bei. Aktive Anrufe werden hervorgehoben.
- **Server-Sprachbrowser** — Sieh, in welchen Sprachkanälen Leute sind (mit Avataren), bevor du beitrittst.
- **Textchat — Server *und* DMs** — Lies und antworte auf einen Serverkanal **oder eine private Unterhaltung** direkt im QAM (Eingabefeld in voller Breite, die Steam-Tastatur öffnet sich automatisch). **Bildanhänge erscheinen als Vorschaubilder** (nur geladen, solange der Kanal offen ist) und **Links öffnen sich im Steam-Spielmodus-Browser**. Scrollt automatisch zur neuesten Nachricht.
- **Discord-Status auf deinem Namen** — Dein **anklickbarer Benutzername** oben zeigt deinen aktuellen Status; tippe darauf, um ihn zu ändern. Eine optionale Auto-Synchronisierung lässt Discord deinem **Steam-Status folgen** (im Hintergrund); wählst du einen Status von Hand, wird wieder auf manuell umgeschaltet.
- **Audiogeräte-Auswahl** — Wähle in den Einstellungen das **Ausgabegerät (Discord-Ton)** und das **Eingabegerät (Mikrofon)** — *Auto (Systemstandard)* oder ein bestimmtes Gerät, z. B. Discord-Ton nur aufs **Headset**, während das Spiel auf HDMI bleibt. Eine Schaltfläche **Audiogeräte neu laden** lässt System und Discord die Geräte neu einlesen — für ein Mikrofon, das im Spielmodus nicht erkannt wird.
- **Stumm / Taub / Trennen** — Sprachsteuerung mit einem Tippen aus dem QAM.
- **Bildschirmübertragung** — Teile deinen ganzen Bildschirm in einem Sprachkanal (Go Live), nativ im Desktop-, Big-Picture- und Spielmodus. Im Spielmodus stellt Steamcord ein kleines ScreenCast-Portal (`portal_shim.py`) bereit, das Chromium den von Steam Game Recording verwendeten PipeWire-Knoten von gamescope übergibt. Der Spielton läuft über eine isolierte Brücke; Discord-Anrufaudio gelangt nie zurück in den Stream. Weder Kernelmodul noch Rootfs-Schreibzugriff sind nötig. Der GStreamer-WebRTC-Relay und der virtuelle Kamera-Knopf **„Bildschirm teilen (Spielmodus)"** (v4l2loopback) bleiben als Fallbacks erhalten; die Kamera-Schaltfläche ist ausgeblendet, solange *Teilen per virtueller Kamera anzeigen* in den Einstellungen nicht aktiv ist.
- **Zuschauen hält den Bildschirm wach** — solange du das Go Live von jemandem schaust (im Panel, in der erweiterten Ansicht oder im Vollbildraster), wird der SteamOS-Bildschirmschoner ausgeschaltet und danach genau so wiederhergestellt. In den Einstellungen abschaltbar; Bildschirmdimmung und automatischer Ruhezustand werden nie angerührt.
- **Spielsound teilen** — Überträgt den Ton deines Spiels **zusammen mit deiner Stimme** in den Sprachkanal. Zwei Mix-Regler (🎙️ Stimme / 🎮 Spiel) bestimmen, was die anderen hören, während du das Spiel weiter normal hörst — und es funktioniert sogar **ohne physisches Mikrofon** (das Plugin erstellt einen virtuellen Eingang *Steamcord-Mikrofon*).
- **Benachrichtigungen im Spiel** — Eingehende DM-Anrufe und Pings erscheinen als **native Steam-Benachrichtigungen (Popup + Ton)** und respektieren deinen Discord-Status (stumm bei unsichtbar / bitte nicht stören). Eine Nachricht klingt doppelt (Discord und Steam); in den Benachrichtigungseinstellungen wählst du, welchen Ton du behältst — standardmäßig Discord.
- **Benachrichtigungen öffnen** — Ein Klick auf eine DM oder Server-Erwähnung öffnet den passenden Chat bei der Nachricht. Ein eingehender Anruf öffnet das Steamcord-Fenster zum Annehmen oder Ablehnen; beide Fenster nutzen den dunklen Steamcord-Stil.
- **🕹️ Controller-Sprachkürzel** — Erfasse **jede beliebige Tastenkombination deines Controllers** und belege sie mit **Stummschalten (Umschalter)** oder **Push-to-Talk**. Es funktioniert auch im Spiel bei geschlossenem QAM, mit einem **Steam Controller (2026)**, dem **eingebauten Controller des Steam Deck** oder einem normalen Gamepad (Xbox, DualSense, Switch 2, 8BitDo…). Einzurichten im Einstellungen-Tab.
- **Screenshots senden** — Sende einen Steam-Screenshot direkt in die geöffnete Unterhaltung.
- **[Vencord](https://vencord.dev/)** ist in Vesktop integriert und gibt Zugang zu seinem Plugin-Ökosystem.
- **Anhänge speichern** — Jede in einer Unterhaltung gepostete Datei lässt sich in Ihrem Download-Ordner speichern: Bilder, Videos und alles andere (PDFs, Archive, Protokolle), das bisher nur als bloße Anzahl erschien. Bilder und Videos öffnen sich im Panel als Vollbild statt im Steam-Browser.
- **Nachrichten weiterleiten** — Eine Nachricht mit ihren Bildern und Dateien an einen anderen Kanal oder eine Direktnachricht senden, ohne das Spiel zu verlassen. Der Name des Verfassers wird mitgeschickt.
- **Geplante Events** — Sehen, was auf Ihren Servern ansteht, ein Event für Banner, Beschreibung und Teilnehmer öffnen und einem laufenden Event direkt in seinem Sprachkanal beitreten.
- **🖥️ Erweiterte Ansicht (Proof of Concept)** — Ein Discord im Vollbild, geöffnet über das Symbol neben deinem Namen: DMs mit der Aktivität jeder Person, **Freunde** (Aktivität, jedem schreiben, anrufen, per Benutzername hinzufügen, Anfragen), **Server** mit **Mitgliedern nach Rolle**, Events, Text- und Sprachkanälen samt **Kanal-Chat**, alle Events an einem Ort, der aktuelle Anruf und die Einstellungen. Chats öffnen sich in der Ansicht; **L1 / R1** gehen zurück und vor, **B** geht eine Ebene hoch — aus einem Chat oder den Mitgliedern eines Servers heraus und dann zurück zum Schnellzugriff-Panel, das die Seitenleiste auch als Schaltfläche anbietet. In den Einstellungen des Panels wählst du, was das Steamcord-Symbol öffnet. **Y** auf einer Person öffnet Profil, Nachricht, Anruf sowie Freundes- und Blockieraktionen. Die Ansicht zu verlassen beendet nie einen Anruf. Wie stark der Hintergrund dahinter abgedunkelt wird, lässt sich in den Einstellungen regeln — bis er vollständig verdeckt ist. *Noch ein Proof of Concept — Fehler sind zu erwarten, Meldungen willkommen.*
- **Streamer-Modus** — Während du live bist (Discord Go Live oder ein [BoneCast](https://github.com/Necrosiak/BoneCast)-Stream bzw. eine Aufnahme), werden Benachrichtigungen zurückgehalten, damit sie nicht im Video landen, und danach angezeigt. *Immer an* deckt OBS und andere Streaming-Software ab.
- **Anzeigename** — Das Panel zeigt deinen Discord-Anzeigenamen statt deines Logins, und du kannst ihn in den Einstellungen ändern.
- 🐧 **Kompatibilität** — wir arbeiten aktiv daran, jedes OS zu unterstützen, das Steam im Gaming Mode / Big Picture ausführen kann (Linux und Windows, je nach Funktion): portable Erkennung, mitgelieferte Python-Abhängigkeiten, keine distributionsspezifischen Annahmen. Hinweise pro Distribution: [OS-NOTES.md](OS-NOTES.md).

---

## Letzte und favorisierte Gespräche

1. **QAM:** Steamcord → **Text** → **Conversations**, bei Direktnachrichten oder Servern.
2. **Erweiterte Ansicht:** **Conversations** in der Seitenleiste.
3. **Recent** zeigt zuletzt verwendete Gespräche, **Favorites** die Favoriten. Eine Zeile öffnet den Chat; der Stern setzt oder entfernt einen Favoriten.

Die Liste erfasst in Steamcord geöffnete Chats und erfolgreich gesendete Nachrichten. Vorhandene DM-Pins werden übernommen; Favoriten stehen zuerst. Die separate DM-Liste bleibt nach der letzten gesendeten/empfangenen Nachricht sortiert. Der begrenzte Verlauf speichert lokal Kanal-IDs pro Discord-Konto, keine Nachrichteninhalte, und wird nicht zwischen Geräten synchronisiert. Nicht mehr zugängliche Kanäle werden ausgeblendet. Beide Ansichten verwenden dieselben Listen.

---

## 📸 Screenshots

<p align="center">
  <img src="img/steamcord-qam-servers.jpg" width="49%" alt="Steamcord-Panel im Schnellzugriffsmenü, Serverliste"/>
  <img src="img/steamcord-qam-call.jpg" width="49%" alt="Steamcord-Panel während eines Sprachanrufs"/>
</p>
<p align="center">
  <img src="img/steamcord-expanded-friends.jpg" width="49%" alt="Erweiterte Ansicht, Freunde online mit Aktivität"/>
  <img src="img/steamcord-expanded-servers.jpg" width="49%" alt="Erweiterte Ansicht, Serverliste"/>
</p>
<p align="center">
  <img src="img/steamcord-expanded-chat.jpg" width="49%" alt="Erweiterte Ansicht, Chat in der Ansicht"/>
  <img src="img/steamcord-expanded-call.jpg" width="49%" alt="Erweiterte Ansicht, aktueller Anruf"/>
</p>

## 📺 Vorgestellt bei

[![Gaming On Steam — Steamcord](https://i.ytimg.com/vi/lTR5N7Zerls/hqdefault.jpg)](https://www.youtube.com/watch?v=lTR5N7Zerls)

Video und schriftlicher Guide von **[Gaming On Steam](https://www.youtube.com/@gaming_onsteam)** — [Video ansehen](https://www.youtube.com/watch?v=lTR5N7Zerls) · [Guide lesen](https://gamingonsteam.com/2026/10/21/steam-deck-guide-steamcord-discord-gaming-mode). Danke!

## Installation

> **Noch nicht im Decky Store.** Manuelle Installation über den Entwicklermodus.

1. Aktiviere den **Entwicklermodus** in Decky → Allgemeine Einstellungen
2. Gehe zu **Entwickler** in den Decky-Einstellungen
3. Installiere von der URL:
   `https://github.com/Necrosiak/Steamcord/releases/latest/download/Steamcord.zip`
   > ⚠️ Ab Decky Loader 3.3 erscheint hier eine Warnung *Third-Party Plugin Installation*, weil das Plugin nicht aus dem Decky Store stammt. Das ist normal: 5 Sekunden warten und bestätigen. Sie erscheint nur einmal, Updates installieren sich danach von selbst.

Vesktop wird beim ersten Start automatisch vom Plugin installiert und gestartet. Melde dich einmal an (QR-Code oder Vesktop im Desktop-Modus) und du bleibst angemeldet.

### Bildschirmübertragung
Die Bildschirmfreigabe funktioniert sofort — das Plugin installiert seine Python-Abhängigkeit (aiohttp) beim ersten Start automatisch. GStreamer kommt vom System.

---

## Aus dem Quellcode bauen

```bash
git clone https://github.com/Necrosiak/Steamcord
cd Steamcord
pnpm install --frozen-lockfile
pnpm run build
decky plugin build .
```

Benötigt Node.js 22, pnpm 9 und die Decky Plugin CLI (Release-Workflow: 0.0.8). Installiere `out/Steamcord.zip` mit Deckys Entwickler-Installer. Die Paketierung legt den Inhalt von `defaults/` im Plugin-Hauptverzeichnis ab und nimmt `py_modules/` mit auf; ein verschachtelter Ordner `defaults/` ist keine gleichwertige Installation.

---

## 🐛 Issues & Ideen — nur her damit!

Ein Bug, seltsames Verhalten auf deiner Distribution, ein fehlendes Feature?
**Bitte eröffne ein [Issue](https://github.com/Necrosiak/Steamcord/issues)** —
jede Meldung bestimmt direkt mit, was als Nächstes gebaut wird. Gib wenn
möglich an:

- deine Distribution & Version (Bazzite 42, CachyOS, Ubuntu 24.04…) und wie Steam läuft (Gaming Mode / Big Picture / Desktop)
- die Plugin-Version (Einstellungen → Update) und ob Vesktop flatpak oder nativ ist
- was du getan hast, was du erwartet hast, was stattdessen passiert ist
- Logs: `~/homebrew/logs/Steamcord/` und `journalctl -b | grep -i steamcord`

Feature-Wünsche und „läuft!“-Meldungen von ungewöhnlichen Setups sind genauso wertvoll.

## Danksagungen

- Ursprüngliches Projekt: [marios8543/Deckcord](https://github.com/marios8543/Deckcord) — Architektur, BrowserView, GStreamer-Bildschirmübertragung
- [@aagaming](https://github.com/AAGaming00) — Mikrofon-Unterstützung über den SteamClient-Tab (WebRTC-Relay)
- [@Epictek](https://github.com/Epictek) — Grundlage der QR-Code-Anmeldung
- [@jessebofill](https://github.com/jessebofill) — Code für das Steam-Menü-Patching
- [Vesktop / Vencord](https://github.com/Vencord/Vesktop) — der native Discord-Client, den Steamcord steuert
- [@SilvertongueRED](https://github.com/SilvertongueRED) — der **Windows-Port** aus dem Fork [Steamcord-for-Windows](https://github.com/SilvertongueRED/Steamcord-for-Windows) ([#85](https://github.com/Necrosiak/Steamcord/pull/85)), der die Anknüpfungspunkte für die Windows-Unterstützung gezeigt hat (in v1.43.0)
- [@theupriser](https://github.com/theupriser) — **Eintrag im Steam-Hauptmenü**, der die erweiterte Ansicht öffnet ([#80](https://github.com/Necrosiak/Steamcord/pull/80), seit v1.42.4)
- [@mweitl](https://github.com/mweitl) — **Discord-Status für Battle.net-Spiele unter Proton**, mit fertigem Patch ([#81](https://github.com/Necrosiak/Steamcord/issues/81), seit v1.42.4), und **Server-Nicknames im Sprach-Overlay** ([#124](https://github.com/Necrosiak/Steamcord/pull/124), seit v1.48.5)
- [@deathtenk](https://github.com/deathtenk) — **Deckys gemeinsame Benachrichtigungen bleiben unangetastet**, die anderer Plugins funktionieren wieder ([#78](https://github.com/Necrosiak/Steamcord/pull/78), seit v1.42.3)
- [@bookcasey](https://github.com/bookcasey) — das **Auflegen-Symbol**: ein Telefon statt eines Steckers, aus dem [Steamcord-Fork](https://github.com/bookcasey/Steamcord) (seit v1.38.0)
- [@borborisovai](https://github.com/borborisovai) — **Proxy-Unterstützung für Discord** aus dem Fork [Steamcord-proxysupport](https://github.com/borborisovai/Steamcord-proxysupport) (seit v1.45.0)
- [@simonesessa](https://github.com/simonesessa) — **Bildschirmfreigabe über Vesktops eigene Schaltfläche** im Desktop-Modus, mit Regressionstest ([#94](https://github.com/Necrosiak/Steamcord/pull/94), seit v1.45.0)

## KI-Hinweis

Bei der Entwicklung dieses Projekts wurde KI (Claude von Anthropic und Codex von OpenAI) eingesetzt — für Reverse Engineering, Entwicklung und Dokumentation. **Nicht** für Grafik oder kreatives Schreiben. Alles Veröffentlichte wird von einem Menschen geprüft, und ich stehe für das Ergebnis gerade. Wer damit nicht einverstanden ist, weiß nun Bescheid.

## Entwicklung unterstützen

Wenn dir dieses Projekt hilft, kannst du seine weitere Entwicklung auf [Ko-fi](https://ko-fi.com/nekyron) unterstützen.

[![Unterstütze mich auf Ko-fi](https://ko-fi.com/img/githubbutton_sm.svg)](https://ko-fi.com/nekyron)
