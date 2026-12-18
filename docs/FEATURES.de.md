# Steamcord: Funktionen

[← Zurück zur README](README.de.md) · Die [englische Fassung](FEATURES.md) ist am aktuellsten.

## Wie es funktioniert

Steamcord startet **[Vesktop](https://github.com/Vencord/Vesktop)** — einen echten, nativen Discord-Client — unsichtbar im Hintergrund und steuert ihn über das Chrome DevTools Protocol. Das Plugin injiziert einen kleinen Client und stellt alles im **Schnellzugriffsmenü** von Steam bereit.

Der Wechsel zu nativem Code löst die schwierigen Probleme des alten Ansatzes mit verstecktem Browser: **dein Mikrofon und der Sprachton funktionieren nativ**, genau wie in der Discord-Desktop-App — keine Erfassungs-Tricks, keine Autoplay-Umgehungen. Vesktop wird automatisch gestartet (und installiert, falls nicht vorhanden), bleibt über Neustarts hinweg angemeldet und braucht im Spielmodus nie ein Desktop-Fenster.

## Funktionen

Sprachchat, Nachrichten und Gespräche sind unter Linux und Windows verfügbar. Linux-Audiorouting, Ingame-Overlays und Controller-Sprachkürzel haben plattformspezifische Voraussetzungen: siehe [Windows](WINDOWS.md#linux-only-features) und [Linux](OS-NOTES.md).

- **Ein Discord pro Steam-Konto (Multi-Session)** — Jeder Steam-Nutzer der Maschine bekommt **sein eigenes Discord-Profil**: Steam-Konto wechseln und Steamcord wechselt Discord automatisch in Sekunden (beim ersten Mal erscheint der QR-Login; danach wird jede Sitzung gemerkt). Niemand landet im Discord eines anderen.
- **QR-Code-Anmeldung** — Scanne einen QR-Code mit der Discord-Handy-App, um dich sofort anzumelden. Auf deinem Handy: *Discord → Einstellungen → QR-Code scannen*, dann auf den im Panel angezeigten Code richten. Kein Passwort-Tippen auf dem Deck.
- **CAPTCHA lösen, ohne Desktop-Modus** — Discord setzt manchmal ein CAPTCHA auf seine Anmeldeseite; solange es nicht gelöst ist, wird kein Anmelde-Ticket ausgestellt und der QR-Code wird endlos neu erzeugt. Steamcord erkennt das und spiegelt die Anmeldeseite im Spielmodus, damit du die Aufgabe mit dem Controller lösen kannst: Steuerkreuz bewegt den Zeiger, A klickt.
- **Einfache Navigation** — Eine einzige Tab-Reihe: **DMs / Server / ⚙️ Einstellungen**, dazu ein Anruf-Tab während eines Anrufs. Jeder Server zeigt Text- und Sprachkanäle zusammen, jede DM-Zeile hat ihre Anruftaste, und ein offener Chat nutzt das ganze Menü.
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

## Letzte und favorisierte Gespräche

1. **QAM:** auf den Briefumschlag neben deinem Namen drücken.
2. **Erweiterte Ansicht:** **Conversations** in der Seitenleiste.
3. **Recent** zeigt zuletzt verwendete Gespräche, **Favorites** die Favoriten. Eine Zeile öffnet den Chat; der Stern setzt oder entfernt einen Favoriten.

Die Liste erfasst in Steamcord geöffnete Chats und erfolgreich gesendete Nachrichten. Vorhandene DM-Pins werden übernommen; Favoriten stehen zuerst. Die separate DM-Liste bleibt nach der letzten gesendeten/empfangenen Nachricht sortiert. Der begrenzte Verlauf speichert lokal Kanal-IDs pro Discord-Konto, keine Nachrichteninhalte, und wird nicht zwischen Geräten synchronisiert. Nicht mehr zugängliche Kanäle werden ausgeblendet. Beide Ansichten verwenden dieselben Listen.

## 📸 Screenshots

<p align="center">
  <img src="img/steamcord-qam-call.jpg" width="49%" alt="Steamcord-Panel während eines Sprachanrufs"/>
  <img src="img/steamcord-expanded-dms.jpg" width="49%" alt="Erweiterte Ansicht, Direktnachrichten mit Statussymbolen"/>
</p>
<p align="center">
  <img src="img/steamcord-expanded-friends.jpg" width="49%" alt="Erweiterte Ansicht, Freunde online mit Aktivität"/>
  <img src="img/steamcord-expanded-servers.jpg" width="49%" alt="Erweiterte Ansicht, Serverliste"/>
</p>
<p align="center">
  <img src="img/steamcord-expanded-chat.jpg" width="49%" alt="Erweiterte Ansicht, Chat in der Ansicht"/>
  <img src="img/steamcord-expanded-call.jpg" width="49%" alt="Erweiterte Ansicht, aktueller Anruf"/>
</p>
