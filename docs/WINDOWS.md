# Steamcord on Windows

Steamcord also runs on Windows, in Steam Big Picture. It works with both
Windows versions of Decky: the official Decky Loader build that
[Playhub](https://github.com/LoZazaMastro/Playhub) installs, and musika08's
[Decky Loader for Windows](https://github.com/musika08/decky-loader-windows). The same plugin works on Linux and Windows.

## Installing

1. Install Decky on Windows, with either
   [Playhub](https://github.com/LoZazaMastro/Playhub) or musika08's
   [Decky Loader for Windows](https://github.com/musika08/decky-loader-windows) (only one of them at a time:
   both use the same port).
2. Install Steamcord from Playhub's catalog, or from Decky's developer settings
   with *Install plugin from URL*:
   `https://github.com/Necrosiak/Steamcord/releases/latest/download/Steamcord.zip`
3. Open Steamcord from the Quick Access Menu. On first start it downloads its
   own copy of Vesktop (about 150 MB), then shows the QR code to sign in.

Start Decky from your Windows desktop session (both installers do this). Started
from a remote shell, Windows denies Discord access to the microphone.

## Your own Discord stays untouched

Steamcord uses a private, portable Vesktop downloaded from the official
Vencord release and checked against a pinned SHA-256. Nothing is installed
into Windows, no administrator prompt is needed, and it is not added to
Windows startup. A Discord or Vesktop you already use is never stopped,
reused or imported.

Each Steam account gets its own Discord login, as on Linux.

## What works

- Voice chat: microphone, hearing others, mute and deafen
- Private messages, notifications and game activity (Rich Presence)
- Go Live with your screen and its sound, without echoing the call
- Watching other people's streams, with a preview of your own stream in the
  Quick Access Menu and the expanded view

## Conversations and status (1.49.0)

- **QAM:** Steamcord → **Text** → **Conversations**. Either DMs or Servers can be selected.
- **Expanded view:** **Conversations** in the sidebar.
- **Recent** records chats opened and messages successfully sent through Steamcord. **Favorites** reuses existing DM pins and also supports server channels. Use the star beside a conversation to toggle it.
- Both views share the same lists. History is local to each Discord account, contains channel IDs rather than message contents, and is not synchronized between machines. See the [conversation guide](../README.md#recent-and-favorite-conversations).
- Status changes now refresh Discord's timestamp and clear any previous expiry. A failed client confirmation keeps the displayed status unchanged and reports the failure. Notification avatars fall back to the default when an optional image fails to load.

Linux and Windows CI passed for 1.49.0, including the status/conversation backend tests. The new list and client paths were exercised on Linux; these specific changes have not yet had a real Windows/controller walkthrough. The voice and screen-share results above come from earlier Windows sessions.

## Updates

The same release ZIP serves Linux and Windows. After an update, Steamcord must reload to use the new backend and interface. If the panel still shows the old version, restart Steam and Decky from the Windows desktop session, then check the version in Steamcord's settings. There is no need to remove your Discord profile.

## Incoming stream audio (1.49.2)

Another participant's call card now includes **Mute stream audio / Unmute stream audio** below the stream-volume slider in both the QAM and expanded view. It reads Discord's separate stream-mute setting and confirms changes without altering voice mute or stream volume. Opening the card never automatically unmutes a stream.

The native Discord API read path and the UI behavior were checked on Linux; Windows runtime tests run in CI, but a real incoming-stream test on Windows is still needed. The separate POV/menu change in 1.49.2 concerns Linux's external overlay only.

## Linux-only features

These depend on Linux system components and are hidden on Windows: audio
device pickers and the game/voice balance (Windows' own sound settings
apply), sharing game audio as a separate source, the virtual camera, the
in-game voice and POV overlays, keeping the screen awake, and the
controller push-to-talk/mute shortcut.

## Reporting a problem

Logs are in `%USERPROFILE%\homebrew\logs\Steamcord`. Please include your
Windows version, which Decky you use (Playhub or Decky Loader for Windows) and its version, and the step that fails.
Never post tokens, passwords or QR codes, and check logs for personal
information before attaching them.

The Windows port was made possible by
[@SilvertongueRED](https://github.com/SilvertongueRED)'s
[fork](https://github.com/SilvertongueRED/Steamcord-for-Windows), which showed
the way.
