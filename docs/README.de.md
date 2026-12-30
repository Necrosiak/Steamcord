# Steamcord

**Discord im Steam-Spielmodus: Sprache, Nachrichten und Bildschirmübertragung, ohne das Spiel zu verlassen.**

[![Release](https://img.shields.io/github/v/release/Necrosiak/Steamcord?style=flat-square)](https://github.com/Necrosiak/Steamcord/releases/latest)
[![Downloads](https://img.shields.io/github/downloads/Necrosiak/Steamcord/total?style=flat-square)](https://github.com/Necrosiak/Steamcord/releases)

🌍 [English](../README.md) · [Français](README.fr.md) · **Deutsch** · [Español](README.es.md) · [Italiano](README.it.md) · [Português](README.pt.md) · [Nederlands](README.nl.md) · [Polski](README.pl.md) · [Русский](README.ru.md)

Ein [Decky-Loader](https://github.com/SteamDeckHomebrew/decky-loader)-Plugin für Steam Deck, Steam Machine, Bazzite, SteamOS und andere Linux-Systeme sowie für Windows in Big Picture. Im Hintergrund steuert es [Vesktop](https://github.com/Vencord/Vesktop), einen echten Discord-Client.

<p align="center">
  <img src="img/steamcord-qam-call.jpg" width="49%" alt="Steamcord"/>
  <img src="img/steamcord-expanded-friends.jpg" width="49%" alt="Steamcord"/>
</p>

## Funktionen

- 🎙️ **Sprachchat**: sehen, wer spricht, Lautstärke pro Person, Soundboard
- 💬 **DMs, Gruppen und Serverkanäle**: lesen, antworten, Screenshots und Videos senden, Favoriten
- 🖥️ **Bildschirmübertragung** mit Spielton, und Streams anderer ansehen
- 🕹️ **Push-to-Talk oder Stummschalten per Controller**, auch im Spiel
- 🔔 **Steam-Benachrichtigungen** für Anrufe und Nachrichten, beim Streamen zurückgehalten
- 📱 **Anmeldung per QR-Code**, mit einem Discord-Profil pro Steam-Konto
- 🖼️ **Vollbildansicht** mit Freunden, Servern, Events und dem laufenden Anruf

## Installation

1. Installieren: [Decky Loader](https://github.com/SteamDeckHomebrew/decky-loader).
2. In den Decky-Einstellungen den **Entwicklermodus** einschalten, dann **Entwickler** → *Plugin über URL installieren* öffnen und einfügen:
   ```
   https://github.com/Necrosiak/Steamcord/releases/latest/download/Steamcord.zip
   ```
3. Decky warnt, dass das Plugin nicht aus seinem Store stammt: 5 Sekunden warten und bestätigen. Danach aktualisiert sich das Plugin selbst.

## Dokumentation

- [Alle Funktionen im Detail](FEATURES.de.md)
- [Windows: Installation und Grenzen](WINDOWS.md)
- [Hinweise je Linux-Distribution](OS-NOTES.md)
- [Barrierefreiheit](ACCESSIBILITY.md)
- [Manuelle Installation und Bauen aus dem Quellcode](BUILD.md)
- [Versionsverlauf](../CHANGELOG.md)
- [Danksagungen](../CREDITS.md)
- 📺 [Gaming On Steam](https://www.youtube.com/watch?v=lTR5N7Zerls)

## Fehler und Ideen

Öffnen Sie ein [Issue](https://github.com/Necrosiak/Steamcord/issues), auch für Kleinigkeiten. Am meisten helfen die Plugin-Version, Ihr System und die Protokolle (**Protokolle in Downloads speichern** in den Einstellungen, oder `~/homebrew/logs/Steamcord/`).

---

[Ko-fi](https://ko-fi.com/nekyron) ☕ · [Lizenz](../LICENSE)

<sub>KI (Claude von Anthropic und Codex von OpenAI) wird für Reverse Engineering, Entwicklung und Dokumentation genutzt, nicht für Kunst oder kreative Texte. Alles Veröffentlichte wird von einem Menschen geprüft, und ich trage die Verantwortung dafür.</sub>
