# Steamcord: Features

[← Back to the README](../README.md)

## How it works

Steamcord runs **[Vesktop](https://github.com/Vencord/Vesktop)** — a real, native Discord client — invisibly in the background, and drives it over the Chrome DevTools Protocol. The plugin injects a small client into it and exposes everything in the Steam **Quick Access Menu**.

Going native fixes the hard problems of the old hidden-browser approach: **your microphone and the voice audio work natively**, exactly as in the desktop Discord app — no capture hacks, no autoplay workarounds. Vesktop is launched (and installed if missing) automatically, stays logged in across reboots, and never needs a desktop window in Gaming Mode.

## Features

Voice, chat and conversations are shared across Linux and Windows. Linux audio routing, in-game overlays and controller voice shortcuts have platform-specific requirements; see [Windows feature limits](WINDOWS.md#linux-only-features) and [Linux OS notes](OS-NOTES.md).

- **One Discord per Steam account (multi-session)** — Every Steam user on the machine gets their **own Discord profile**: switch the Steam account and Steamcord switches Discord automatically within seconds (the first time shows the QR login; after that each session is remembered). Nobody lands in someone else's Discord.
- **QR code login** — Scan a QR code with the Discord mobile app to log in instantly. On your phone: *Discord → Settings → Scan QR Code*, then aim at the code shown in the panel. No password typing on the Deck.
- **CAPTCHA solver, no Desktop Mode** — Discord sometimes puts a CAPTCHA on its login page; until it is solved no login ticket is issued and the QR code just keeps refreshing. Steamcord detects that and mirrors the login page in Gaming Mode so you can clear the challenge with the controller: D-pad moves the pointer, A clicks.
- **Simple navigation** — One row of tabs: **DMs / Servers / ⚙️ Settings**, plus a **Call** tab during a call. Each server shows its text and voice channels together, each DM line has its call button, and an open chat uses the whole menu.
- **Voice chat** — Join voice channels and hear everyone, with each member shown live (speaking ring, mute/deafen badges), a per-user volume slider (0–200%) **and a per-user local mute** (silence someone just for you, without them knowing). Mic and audio are native (Vesktop).
- **Game / Discord sound** — A slider in the call balances the game against Discord in your headset, like the PlayStation party chat mix. Only what you hear changes: the call and your Go Live are untouched. It stays inactive in Desktop Mode and can be disabled in the call panel.
- **Voice overlay preferences** — Keep the overlay choice for the next call, use centered side positions and show your own mute/deafen and streaming indicators.
- **Experimental GeForce NOW game titles** — Detect the game from a readable native-client window; see [supported paths and test limits](GEFORCE-NOW.md).
- **Private messages (DMs & Group DMs)** — Browse your conversations and start/join voice calls with friends directly from the Quick Access Menu. Active calls are highlighted.
- **Server voice browser** — See which voice channels have people in them (with member avatars) before joining.
- **Recent & favorite conversations** — Open **Conversations** from the envelope next to your name in the QAM or the expanded-view sidebar. Find DMs, group chats and server text channels together, then use the star to keep a favorite. Existing DM pins are reused; history is bounded and separate for each Discord account.
- **Text chat — servers *and* DMs** — Read and reply to a server channel **or a private conversation** from the QAM (full-width input, Steam keyboard opens automatically). **Image attachments show as thumbnails** (loaded only while the channel is open) and **links open in the Steam Gaming Mode browser**. Auto-scrolls to the latest message.
- **Discord status on your name** — Your **clickable username** at the top shows your current status; tap it to change it. Optional auto-sync makes Discord **follow your Steam status** in the background; picking one by hand switches back to manual.
- **Audio device selection** — From Settings, choose the **output (Discord sound)** and **input (microphone)** device — *Auto (system default)* or a specific device, e.g. send Discord audio to your **headset only** while games stay on HDMI. A **Reload audio devices** button makes both the system and Discord re-read the devices — for a microphone that is not picked up in Gaming Mode.
- **Mute / Deafen / Disconnect** — One-tap voice controls from the QAM, with Discord's own native sound cues (mute/unmute, deafen/undeafen, disconnect, participants joining/leaving).
- **Soundboard** — Browse and play the default sounds, the current server's sounds, and (with Nitro) every other server's sounds, right from the voice call view. You hear your own sounds too, just like the real client.
- **Screen share** — Share your whole screen to a voice channel (Go Live), natively in Desktop, Big Picture and Gaming Mode. In Gaming Mode Steamcord supplies a small ScreenCast portal (`portal_shim.py`) that gives Chromium the gamescope PipeWire node used by Steam Game Recording. Game audio is carried through a dedicated isolated bridge, so Discord call audio is never sent back into the stream. No kernel module or rootfs write is needed. The GStreamer WebRTC relay and the **"Share screen (game mode)"** virtual-camera button (v4l2loopback) remain fallbacks; the camera button is hidden unless *Show virtual camera sharing* is turned on in Settings. The QAM thumbnail is a `gamescopectl` snapshot, refreshed only while the QAM is visible outside a running game, to avoid starving the screen-share buffer pool.
- **Watching a stream keeps the screen awake** — while you are watching someone's Go Live (in the panel, the expanded view or the fullscreen grid), the SteamOS screen saver is switched off, then put back exactly as it was. It can be turned off in Settings, and screen dimming and auto-sleep are never touched.
- **Share game audio** — Stream your game's sound into the voice channel **along with your voice**. Two mix sliders (🎙️ voice / 🎮 game) control what the others hear, while you keep hearing the game normally — and it works even **without a physical microphone** (the plugin creates a virtual *Steamcord Mic* input).
- **In-game notifications** — Incoming DM calls and pings appear as **native Steam notifications (popup + sound)**, respecting your Discord status (silenced when invisible / do-not-disturb). A message rings on both sides at once (Discord's own sound and Steam's), so the notification settings let you pick which one you keep — Discord by default.
- **Open a notification** — Selecting a DM or server mention opens the matching conversation at that message. An incoming call opens Steamcord's Answer / Decline window; the conversation and call windows share Steamcord's dark style.
- **🕹️ Controller voice shortcut** — Capture **any button combo on your controller** and bind it to **mute toggle** or **push-to-talk**. It also works in-game with the QAM closed, with a **Steam Controller (2026)**, the **Steam Deck's built-in controller** or a standard gamepad (Xbox, DualSense, Switch 2, 8BitDo…) ([details](#controller-voice-shortcut-in-game)). Set it up in the Settings tab.
- **Share screenshots** — Send a Steam screenshot straight into the conversation you have open.
- **[Vencord](https://vencord.dev/)** is built into Vesktop, giving access to its plugin ecosystem.
- **Save attachments** — Any file posted in a conversation can be saved to your Downloads folder: images, videos, and everything else (PDFs, archives, logs) that used to show up as a bare count. Images and videos open fullscreen in the panel rather than in the Steam browser.
- **Forward messages** — Send a message, with its images and files, to another channel or DM without leaving the game. The author's name travels with it.
- **Scheduled events** — See what is coming up on your servers, open an event for its banner, description and attendees, and join one that is already running straight into its voice channel.
- **🖥️ Expanded view (proof of concept)** — A full-screen Discord, opened from the icon next to your name: DMs showing what each person is doing, **friends** (activity, message anyone, call, add by username, requests), **servers** unfolding into **members by role**, events, text channels and voice channels with their **channel chat**, every event in one place, the current call and settings. Chats open inside the view; **L1 / R1** go back and forward, **B** goes up one level — out of a chat or a server's members, then back to the Quick Access panel, which the sidebar also offers as a button. The panel's settings choose which of the two the Steamcord icon opens. **Y** on a person opens Profile, Message, Call and friend / block actions. Leaving the view never ends a call. How much the background behind it is dimmed is adjustable in Settings, up to hiding it completely. *Still a proof of concept — bugs are expected, reports welcome.*
- **Streamer mode** — While you are live (Discord Go Live, or a [BoneCast](https://github.com/Necrosiak/BoneCast) stream or recording), notifications are held so they don't end up in the video, then shown afterwards. *Always on* covers OBS and other streaming software.
- **Optional navigation settings** — General settings can open web links in the system default browser and swap DMs/Servers. Both options are off by default and shared by the QAM and expanded view.
- **Display name** — The panel shows your Discord display name instead of your login, and you can change it from Settings.
- 🐧 **Compatibility** — we actively work to support every OS that can run Steam in Gaming Mode / Big Picture (Linux and Windows, with platform-specific features): portable detection, vendored Python deps, no distro-specific assumptions. Per-distro package notes: [docs/OS-NOTES.md](OS-NOTES.md).

## Recent and favorite conversations

1. **QAM:** press the envelope next to your name.
2. **Expanded view:** choose **Conversations** in the sidebar.
3. Switch between **Recent** and **Favorites**. Select a row to open its chat; use its star to add or remove a favorite.

Recent conversations are recorded when you open a chat or successfully send a message through Steamcord. This is separate from the DM browser, which sorts DMs by the latest sent/received message. Favorites appear first in the recent list, and existing DM pins are reused. Server rows show the server name below the channel name.

History is bounded and stored locally per Discord account. It contains channel IDs, not message contents, and is not synchronized between devices. Channels you can no longer access are omitted. An empty Favorites list needs a starred conversation; an empty Recent list fills as you use chats.

The QAM and expanded view share these lists and actions. The optional DMs/Servers order setting remains unchanged.

## Screen share
Screen sharing works out of the box — the plugin auto-installs its Python dependency (aiohttp) for the system Python on first run. GStreamer is provided by the system.

## Controller voice shortcut in-game
While a game has focus, Steam stops delivering controller buttons to its own UI, so a plugin cannot see them through Steam's API. Steamcord therefore reads the controller directly, in read-only mode and alongside Steam, so the shortcut keeps working in-game: the **Steam Controller (2026)** (tested through its USB dongle; wired and Bluetooth use the same report format) and the **Steam Deck's built-in controller** support A/B/X/Y, D-pad, L4/R4 and L5/R5; standard gamepads (Xbox, DualSense, 8BitDo… — anything Linux sees as a gamepad) support A/B/X/Y and the D-pad. Controllers that Steam takes over completely (such as the Switch 2 Pro Controller over USB) are read through Steam's own virtual gamepad, which Steam only feeds while a game has focus. Shortcuts using other buttons only work while the Steam UI or the QAM has focus.

Remapping a controller button to a keyboard key in the game's Steam Input layout, then binding that key in Steamcord, does **not** work in Game Mode: Steam Input's keyboard output goes through gamescope and never shows up as a `/dev/input` device. Bind a real keyboard key or mouse button instead, or use voice activity.

## Keyboard / mouse push-to-talk outside SteamOS
Binding the voice shortcut to a **controller** button works everywhere. Binding it to a **keyboard key or mouse button** requires the plugin to read `/dev/input/event*`, which needs a `uaccess` ACL — and systemd grants that to **joysticks only** (`70-uaccess.rules`: `ENV{ID_INPUT_JOYSTICK}`). SteamOS ships an extra rule covering input devices; most other distributions do not.

Measured on Bazzite: a USB wireless mouse returned `EACCES` on all five of its nodes, and a keyboard was readable only because an unrelated RGB-lighting rule happened to tag it. The shortcut panel tells you when a device is present but unreadable, instead of silently offering nothing.

To opt in, as root:

```
# /etc/udev/rules.d/70-input-uaccess.rules
SUBSYSTEM=="input", ENV{ID_INPUT_KEYBOARD}=="1", TAG+="uaccess"
SUBSYSTEM=="input", ENV{ID_INPUT_MOUSE}=="1", TAG+="uaccess"
```

```
sudo udevadm control --reload-rules && sudo udevadm trigger --subsystem-match=input
```

⚠️ Know what this costs: `uaccess` lets **any** process running as your user read every keystroke on the machine, in any window — not just this plugin. It is the same trade SteamOS makes on the Deck, which is reasonable on a single-user games console and much less so on a machine you also work on. Delete the file to revert.

## 📸 Screenshots

<p align="center">
  <img src="img/steamcord-qam-servers.jpg" width="49%" alt="Steamcord panel in the Quick Access Menu, server list"/>
  <img src="img/steamcord-qam-call.jpg" width="49%" alt="Steamcord panel during a voice call"/>
</p>
<p align="center">
  <img src="img/steamcord-expanded-friends.jpg" width="49%" alt="Expanded view, friends online with their activity"/>
  <img src="img/steamcord-expanded-servers.jpg" width="49%" alt="Expanded view, server list"/>
</p>
<p align="center">
  <img src="img/steamcord-expanded-chat.jpg" width="49%" alt="Expanded view, chat opened inside the view"/>
  <img src="img/steamcord-expanded-call.jpg" width="49%" alt="Expanded view, current call"/>
</p>
