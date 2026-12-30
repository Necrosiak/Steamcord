# Credits

**Steamcord is an independent project.** It was originally inspired by [Deckcord](https://github.com/marios8543/Deckcord), but the codebase has been largely rewritten and follows its own direction. It is not affiliated with or endorsed by that project.

- Original project: [marios8543/Deckcord](https://github.com/marios8543/Deckcord) — architecture, BrowserView setup, GStreamer screen share
- [@aagaming](https://github.com/AAGaming00) — mic support via the SteamClient tab (WebRTC relay)
- [@Epictek](https://github.com/Epictek) — QR Code login foundation
- [@jessebofill](https://github.com/jessebofill) — Steam menu patching code
- [Vesktop / Vencord](https://github.com/Vencord/Vesktop) — the native Discord client Steamcord drives

## Code contributors

- [@azizzidi](https://github.com/azizzidi) — **native Go Live in Gaming Mode** via the gamescope ScreenCast portal shim ([#10](https://github.com/Necrosiak/Steamcord/pull/10), landed in v1.15.0)
- [@azizzidi](https://github.com/azizzidi) — **clickable notifications** for messages and calls, plus readable Discord mentions ([#71](https://github.com/Necrosiak/Steamcord/pull/71), landed in v1.41.1)
- [@Memberoffoxhound](https://github.com/Memberoffoxhound) — five fixes carried over from his [GameModeCord](https://github.com/Memberoffoxhound/GameModeCord) fork (landed in v1.31.0): **the panel scaling to its own size** instead of Deck-absolute pixels, **B walking back one menu at a time**, **chat images and videos opening in the fullscreen viewer**, and two that were silently breaking screen sharing for everyone — **v4l2loopback looked up in sysfs** rather than hardcoded to `/dev/video42`, and **both share buttons no longer vanishing from DM calls**
- [@jezonek](https://github.com/jezonek) — **push-to-talk on a keyboard key or a mouse button** ([#34](https://github.com/Necrosiak/Steamcord/pull/34)), including the backend evdev reader and its privacy constraints
- [@SilvertongueRED](https://github.com/SilvertongueRED) — the **Windows port** from the [Steamcord-for-Windows](https://github.com/SilvertongueRED/Steamcord-for-Windows) fork ([#85](https://github.com/Necrosiak/Steamcord/pull/85)), which showed the integration points for Windows support (landed in v1.43.0)
- [@theupriser](https://github.com/theupriser) — **Steam main menu entry** opening the expanded view ([#80](https://github.com/Necrosiak/Steamcord/pull/80), landed in v1.42.4)
- [@mweitl](https://github.com/mweitl) — **Discord status for Battle.net games under Proton**, with a ready-made patch ([#81](https://github.com/Necrosiak/Steamcord/issues/81), landed in v1.42.4), and **server nicknames in the voice overlay** ([#124](https://github.com/Necrosiak/Steamcord/pull/124), landed in v1.48.5)
- [@deathtenk](https://github.com/deathtenk) — **Decky's shared notifications left untouched**, so other plugins' notifications work again ([#78](https://github.com/Necrosiak/Steamcord/pull/78), landed in v1.42.3)
- [@bookcasey](https://github.com/bookcasey) — the **hang-up icon**: a phone instead of a plug, from the [Steamcord fork](https://github.com/bookcasey/Steamcord) (landed in v1.38.0)
- [@borborisovai](https://github.com/borborisovai) — **proxy support for Discord**, from the [Steamcord-proxysupport](https://github.com/borborisovai/Steamcord-proxysupport) fork (landed in v1.45.0)
- [@simonesessa](https://github.com/simonesessa) — **screen sharing from Vesktop's own button** in Desktop Mode, with a regression test ([#94](https://github.com/Necrosiak/Steamcord/pull/94), landed in v1.45.0)

## Goes well with

- [decky-quick-tab](https://github.com/moi952/decky-quick-tab) by
  [@moi952](https://github.com/moi952) — pins a plugin as its own tab in the
  Quick Access Menu, so Steamcord opens in one press instead of going through
  the Decky list. Not affiliated with this project, just genuinely useful with it.

# Coverage

- **[Gaming On Steam](https://www.youtube.com/@gaming_onsteam)** — [video review](https://www.youtube.com/watch?v=lTR5N7Zerls) and [written guide](https://gamingonsteam.com/2026/10/21/steam-deck-guide-steamcord-discord-gaming-mode) (October 2026). Thank you for spreading the word!

# Community bug hunters

People who reported, diagnosed or helped fix bugs in Steamcord — thank you!

A report that says *what* broke is useful. Most of the entries below went
further: the log line that pointed at the real cause, the detail that ruled out
the obvious explanation, the follow-up test after a fix that was not quite
right. Several of these releases exist because somebody insisted something was
still broken.

If you reported something and are not listed here, that is an oversight — please
say so on an [issue](https://github.com/Necrosiak/Steamcord/issues).

---

### [@DavidNotProgamer2](https://github.com/DavidNotProgamer2)

- The untranslated screen-share hint and the chat-style look of Decky notifications ([#2](https://github.com/Necrosiak/Steamcord/issues/2), addressed in v1.14.0)
- Diagnosis of the screen wake-lock, with volume-mixer evidence ([#3](https://github.com/Necrosiak/Steamcord/issues/3))
- The green incoming video, the vanishing Watch button and the volume-slider reset ([#5](https://github.com/Necrosiak/Steamcord/issues/5), addressed in v1.14.2)
- The shutdown-hang bisect ([#7](https://github.com/Necrosiak/Steamcord/issues/7), fixed in v1.14.5)
- Incoming streams missing in group and server voice channels, and the mirrored second stream ([#8](https://github.com/Necrosiak/Steamcord/issues/8), addressed in v1.14.4 and v1.14.5)
- Detailed repro of the rapid Go Live toggle breakage and the stuck stream preview on stock SteamOS ([#12](https://github.com/Necrosiak/Steamcord/issues/12), fixed in v1.16.0)
- The phantom volume changes and the mic/keybind/audio settings bugs ([#13](https://github.com/Necrosiak/Steamcord/issues/13), [#14](https://github.com/Necrosiak/Steamcord/issues/14), fixed in v1.16.1)
- The post-`chown` `ls -la` on the updater permission bug, showing exactly which files and directories stayed root-owned — which pinned down the real cause ([#16](https://github.com/Necrosiak/Steamcord/issues/16), fixed in v1.16.9)
- The fullscreen chat concept with hand-drawn mockups — passive live preview in the QAM, a real navigable fullscreen view with auto-follow — and the live testing that shaped it ([#20](https://github.com/Necrosiak/Steamcord/issues/20), shipped in v1.17.0)
- Phantom reaction counts, unrendered custom server emojis and per-channel fullscreen notification behaviour ([#21](https://github.com/Necrosiak/Steamcord/issues/21))
- Persistence on the fullscreen scroll and the randomly slow messages — insisting both were still broken after v1.18.1, which uncovered that the live feed was being switched off underneath the fullscreen view ([#21](https://github.com/Necrosiak/Steamcord/issues/21), fixed in v1.18.4)
- The suggestion that ended the jump-to-latest saga: replace the button with a controller shortcut that puts the selection back on the composer — then spotting that going back up landed one message short ([#21](https://github.com/Necrosiak/Steamcord/issues/21), shipped in v1.19.0)
- The v1.18.0 feedback that shaped v1.18.1 — the in-game overlay toggle not persisting and the missing controller focus ring ([#22](https://github.com/Necrosiak/Steamcord/issues/22))
- The `[overlay]` logs that pinned down the dead in-game overlays — first a missing WebKit2 4.1 binding, then, when that was not enough, SteamOS shipping no WebKitGTK binding at all, which is what led to the web-engine-free overlay renderer — plus the speaking ring hidden behind portrait streams ([#22](https://github.com/Necrosiak/Steamcord/issues/22), fixed in v1.18.3)
- The very first message notification never popping ([#23](https://github.com/Necrosiak/Steamcord/issues/23), fixed in v1.19.0)
- Only one screen share showing at a time ([#24](https://github.com/Necrosiak/Steamcord/issues/24), fixed in v1.19.0)

### [@Matchaccia](https://github.com/Matchaccia)

- Screen sharing refusing to restart until a full shutdown — with the key detail that a reboot was not always enough while a full power cycle always was, which pointed at leaked PipeWire connections rather than a Discord-side problem ([#26](https://github.com/Necrosiak/Steamcord/issues/26), fixed in v1.20.0)
- The screenshot picker hiding the most recent screenshots ([#27](https://github.com/Necrosiak/Steamcord/issues/27), fixed in v1.20.0)
- The server list failing with a raw Python exception ([#28](https://github.com/Necrosiak/Steamcord/issues/28), fixed in v1.20.0)
- The stream overlay staying empty, with the log that showed the stream was in portrait and taller than the overlay accepted ([#102](https://github.com/Necrosiak/Steamcord/issues/102), fixed in v1.46.0)
- More overlay positions, and cameras in the video overlay ([#103](https://github.com/Necrosiak/Steamcord/issues/103), added in v1.45.9 and v1.46.0)

### [@humzakh](https://github.com/humzakh)

- The in-plugin updater failing on root-owned installs, including the chmod/chown attempts and the follow-up reports across several fix attempts, which eventually pinned down the real cause ([#16](https://github.com/Necrosiak/Steamcord/issues/16), properly fixed in v1.18.2)
- Broken message-list navigation and missing conversation history ([#17](https://github.com/Necrosiak/Steamcord/issues/17), fixed in v1.16.2)
- Vesktop's debugging port clashing with other plugins' browsers and breaking Unifideck's Microsoft sign-in ([#95](https://github.com/Necrosiak/Steamcord/issues/95), fixed in v1.45.2)

### [@Strix-Vyxlor](https://github.com/Strix-Vyxlor)

- The first NixOS report, with the log excerpts and the decisive detail that the stream worked while the preview did not — which identified the truncated service `PATH` rather than a missing package — plus the request for an explicit dependency list ([#29](https://github.com/Necrosiak/Steamcord/issues/29), fixed in v1.21.0)

### [@Havok027](https://github.com/Havok027)

- The idea of sending several photos or videos at once ([#141](https://github.com/Necrosiak/Steamcord/issues/141), v1.52.0)
- The request for recent and favorite conversations in navigation, including server chats, delivered in both the QAM and expanded view ([#131](https://github.com/Necrosiak/Steamcord/issues/131), v1.49.0).

- The screen randomly dimming as if the game had gone to the background, on a Legion Go S, and the follow-up suggestion of letting people choose which notifications come through while playing — which is what shaped the setting ([#25](https://github.com/Necrosiak/Steamcord/issues/25), setting added in v1.20.0)
- The request that became clip sending: he was exporting gameplay clips to his phone just to post them to Discord ([#40](https://github.com/Necrosiak/Steamcord/issues/40), added in v1.27.0)
- The critique of the clip picker once it shipped: a list of file names gives no way to tell one clip from another, so it should be a grid of thumbnails filtered by game, the way a Steam library looks ([#40](https://github.com/Necrosiak/Steamcord/issues/40))
- And the observation that the panel did not look like one panel: he liked the redrawn navigation enough to ask why the voice view and the other menus had not been given the same treatment ([#45](https://github.com/Necrosiak/Steamcord/issues/45)). He was right — one list had been redrawn and everything else still had Steam's native button focus. The whole panel is drawn from one kit as of v1.31.2
- The clip whose sound started a few seconds after the picture, with a recording from before the update and one from after ([#46](https://github.com/Necrosiak/Steamcord/issues/46)). Measuring those two files did not reproduce what the report described — but looking for it did find a real defect no reporter could have known about: a Steam clip is two DASH tracks that do not necessarily start at the same instant, and the mux was normalising each one to zero independently, silently throwing that gap away. Small enough to be invisible on the clips tested here; the exact shape of his symptom on a recording where Steam attaches the audio late

### [@william097y](https://github.com/william097y)

- Games appearing in Discord without their Rich Presence artwork, with the observation that the affected titles all carried a `™` — which pointed at Steam and Discord spelling the same game differently — and the follow-up test on a title with no `™`, widening the cause to typographic punctuation in general ([#32](https://github.com/Necrosiak/Steamcord/issues/32), fixed in v1.21.1)
- His report deserved better than it got: the fix written for it in v1.21.1 landed in a `case` that could never be reached, so it did nothing until v1.26.0. The diagnosis was right all along — the code just never ran ([#41](https://github.com/Necrosiak/Steamcord/issues/41))

### [@theconker64](https://github.com/theconker64)

- Report and diagnosis of the `segno` boot crash on stock SteamOS ([#1](https://github.com/Necrosiak/Steamcord/issues/1), fixed in v1.8.2)

### [@V3lvetStorm](https://github.com/V3lvetStorm)

- Confirmation and testing ([#1](https://github.com/Necrosiak/Steamcord/issues/1))

### [@TheRealScrumby](https://github.com/TheRealScrumby)

- The dead fullscreen-login button ([#6](https://github.com/Necrosiak/Steamcord/issues/6), fixed in v1.14.3)

### [@StarlightAzu](https://github.com/StarlightAzu)

- The v4l2loopback hint whose command silently did nothing ([#9](https://github.com/Necrosiak/Steamcord/issues/9), fixed in v1.14.6)

### [@hrhnick](https://github.com/hrhnick)

- Suggestion to switch the UI to monochrome SVG icons so the plugin blends into SteamOS ([#15](https://github.com/Necrosiak/Steamcord/issues/15), done in v1.16.1)

### [@jafuuu](https://github.com/jafuuu)

- Spotted that the game Rich Presence was missing entirely ([#11](https://github.com/Necrosiak/Steamcord/issues/11), added in v1.16.0)

### [@bastiHST90](https://github.com/bastiHST90)

- The battery drain, with the measurement that made it actionable: idle power identical with and without the plugin once v1.23.0 landed, against a Vesktop sitting at 20–30% CPU before it ([#36](https://github.com/Necrosiak/Steamcord/issues/36), fixed in v1.23.0)
- Turning notifications off and still getting them ([#44](https://github.com/Necrosiak/Steamcord/issues/44)). The setting was doing what it said — it only ever applied while a game was running — and he worked that out himself in an edit to his own report rather than leaving it as a bug. The honest reading is that one setting was never enough, and there is now a second one for the rest of the time. His log carried two more things he had not come to report: the `[screendiag]` line repeating every 15 seconds, which he asked about in passing, and an `Unclosed client session` error one second after a failed notification, which turned out to be a socket leaked on every dispatch retry

- The update button that appeared to do nothing, and the edit that turned the report into a diagnosis: after a reboot he *was* on the latest build ([#52](https://github.com/Necrosiak/Steamcord/issues/52), fixed in v1.37.0). That single detail said the files were being written and never loaded, which is exactly what was happening — and had been for every plugin here, silently, for months. The same report asked for a way to dim the background behind the expanded view
- Coming back after the release to say the new dimming slider darkened his game every time the Quick Access menu or a notification appeared, and that he would rather lose the slider than live with it ([#52](https://github.com/Necrosiak/Steamcord/issues/52), fixed in v1.37.1). The slider stays; what it left behind does not
- The first look at the expanded view on an actual Steam Deck ([#52](https://github.com/Necrosiak/Steamcord/issues/52)), with a screenshot: the last entry of the sidebar cut off at the bottom, one setting still in English in the German interface, and an update that worked but said nothing about it. The screenshot was what mattered — at the Deck's 853×533 the view is about 427 px tall and the sidebar needed 466, which no bigger screen shows. The untranslated line turned out to be one of 80, missing in seven languages

### [@zomars](https://github.com/zomars)

- The silently looping QR login — traced all the way to the page-level hCaptcha, with the page text and the exact `get_state` payload showing `captcha_needed` stuck at `false`, and the observation that the README promised a fullscreen CAPTCHA fallback the plugin no longer had ([#37](https://github.com/Necrosiak/Steamcord/issues/37), fixed in v1.24.0)

### [@EasyAs123ABC](https://github.com/EasyAs123ABC)

- The opt-in external-browser use case for message links, and the follow-up that showed it did nothing in Game Mode, where Steam takes web links ([#116](https://github.com/Necrosiak/Steamcord/issues/116), v1.48.4 and v1.48.5)

- The screenshot that exposed the portal shim refusing every interface it does not implement, to every application in the session — the error named Steamcord outright, and he was right to suspect it was not Sober's fault ([#39](https://github.com/Necrosiak/Steamcord/issues/39), fixed in v1.24.0)

### [@immortalt](https://github.com/immortalt)

- The write-up that took screen sharing apart on an ASUS ROG Xbox Ally, after the first report had nothing to act on ([#38](https://github.com/Necrosiak/Steamcord/issues/38)). He had already uninstalled Steamcord and lost his logs, and reconstructed the diagnosis from memory anyway: the missing `gst-plugins-bad`, the PyInstaller `LD_LIBRARY_PATH`/`LD_PRELOAD` leaking into the GStreamer child, and — the one that mattered — the timed-out portal session still holding the gamescope node, proven by killing `portal_shim.py` and watching the fallback start instantly. He also ruled out the part that was *not* our bug: identical frame hashes on the XWayland root window across a page turn, differing hashes on the game's own window, with the official Discord client showing the same stale picture.

### [@imrprogamer](https://github.com/imrprogamer)

- The side-by-side comparison of Rich Presence in Gaming Mode against Desktop Mode, with screenshots of each case ([#41](https://github.com/Necrosiak/Steamcord/issues/41)). Reporting that a game launched from Heroic showed up as "Heroic", that a non-Steam shortcut got its name but no artwork, and that the same setup behaved differently in Desktop Mode, is what exposed a duplicated `switch` branch that had silently disabled the artwork matching since v1.16.0 — and prompted detecting games by their executable, the way the official client does.
- Then he tested the fix the same day and caught two things wrong with it: an unrelated background program could take over the status, and games started inside a launcher were still missed. He also found that the play timer never restarted, which no one had noticed in ten releases ([#41](https://github.com/Necrosiak/Steamcord/issues/41), fixed in v1.26.1 and v1.27.0)

### [@ZyreonX](https://github.com/ZyreonX)

- The Go Live failure on an ASUS ROG Xbox Ally under Bazzite 44, with the full backend log attached ([#42](https://github.com/Necrosiak/Steamcord/issues/42)). The traceback in it pinned an `AttributeError` that had been reachable from the Desktop Mode fallback the whole time, and the log line numbers confirmed which release it came from. His answer to the follow-up ruled out the worse hypothesis — that Gaming Mode was dropping him on its own — and his second log showed the capture starting while Discord never published the stream, which is what prompted logging that half of Go Live at all.
- Then he kept attaching logs through five releases that each failed to fix his problem, and said plainly that none of them had. He was right: every one of those logs carried the same `could not link queue … missing a plug-in` line, which turned out to be Steamcord pointing `GST_PLUGIN_PATH` at `defaults/gst-plugins` — a directory Decky flattens away at install time, so the bundled ICE plugin was never loaded on any real installation. Without his refusal to let it drop, that path bug would still be in the code ([#42](https://github.com/Necrosiak/Steamcord/issues/42), fixed in v1.28.3)
- And he sent one more log after v1.28.3, saying it still did not work. That log is what found the rest: the `missing a plug-in` line was finally gone — the ICE fix had worked — which left the real blocker visible on its own. The share picker was never being confirmed, because the element it was located by no longer exists and because those buttons ignore a synthetic click entirely. Two people had the same failure for two different reasons stacked on top of each other, and only his insistence on reporting a fix that had not fixed anything separated them ([#42](https://github.com/Necrosiak/Steamcord/issues/42), fixed in v1.29.1)
- And the log he sent after v1.29.1 is what found the root cause of all of it. It showed a Go Live that reached `state=ACTIVE` while `gst_preview.py` died on `assertion 'gst_caps_is_fixed (pwsrc->caps)' failed` — the thumbnail attaching a second PipeWire consumer to the gamescope node, never releasing a buffer, and starving gamescope of frames. Every viewer got a frozen picture while Discord reported everything as fine. Four releases had been aimed at the symptoms around it; his habit of attaching the whole log rather than the part that looked relevant is the only reason the assertion was ever in front of anyone ([#42](https://github.com/Necrosiak/Steamcord/issues/42), fixed in v1.30.0)
- And the logs he sent after v1.31.1 found something nobody was looking for. Three of the five showed him running 1.30.0 while being asked to test 1.31: the automatic update was giving up about fourteen seconds after boot, because Decky's frontend had not loaded yet, and never trying again for the rest of the session. So several of the releases aimed at his problem were never the thing he tested. That is fixed in v1.31.2, and it affected everyone whose loader came up a little late — not only him. The same logs also killed the explanation he had just been given for the missing Go Live audio, by showing the source being selected and confirmed ([#42](https://github.com/Necrosiak/Steamcord/issues/42))
- And the log attached to a three-word answer — "Nope still no sound" — is what finally explained the missing Go Live audio, after five releases had guessed at it. It listed the share dialog's audio options in full, and the venmic dump beside them named the process that had been picked: `opengamepad-ui.x86_64`. That machine is not on Steam's Gamepad UI at all, it runs Open Gamepad UI, and Steamcord's filter — which knew to skip Vesktop, Chromium and the screen reader — had no idea session shells existed. So the filter took the desktop shell for the game and shared a process that makes no sound, while excluding the one entry in that list which actually carried the game. Nothing about it was visible from this side; only the log had it. It also exposed the fault underneath, which was ours and hit everyone: Steamcord's own `enumerateDevices` patch was filtering out the exact device Vesktop looks up to attach the share's audio. The answer was not a better picker but no picker at all — Steamcord now supplies the share's audio itself, so what goes out is the game rather than whichever entry the dialog happened to list ([#42](https://github.com/Necrosiak/Steamcord/issues/42))

### [@moi952](https://github.com/moi952)

- The report that the navigation did not look like navigation ([#43](https://github.com/Necrosiak/Steamcord/issues/43)): it took him a while to realise that Voice/Text and Servers/DMs were tabs. They were three buttons in a row with the selected one slightly bluer, and nothing said the choices were exclusive — they are drawn as tabs now.
- And the question nobody had asked: whether not being able to download an attachment was a limitation. It was not — it had simply never been written, and saving one to the Downloads folder now exists because he asked.
- And the annoyance nobody had put into words: the panel always opened on Voice and Servers, so anyone who mainly reads text DMs redid the same two controller moves every single time they opened it ([#43](https://github.com/Necrosiak/Steamcord/issues/43)). The opening view is a setting now.
- And the bigger idea behind it ([#43](https://github.com/Necrosiak/Steamcord/issues/43)): a real full-screen Discord rather than a narrow side panel, pointing at how Deck-Shelves lays one out. It became the expanded view in v1.34.0 — DMs, friends, servers with their members and events, the current call, all navigable with the controller.
- And the first look at that view once it existed ([#43](https://github.com/Necrosiak/Steamcord/issues/43), fixed in v1.37.3): that its background was see-through, that focus drew two borders, that some settings sat against each other and that the GitHub button showed no focus. The first one was a real bug — the view was clearing its own background — and the second had two causes, not one.
- And the second look, the same morning ([#43](https://github.com/Necrosiak/Steamcord/issues/43)): that the spacing and border fixes had reached the expanded view but not the Quick Access panel, and that a selected message in the expanded chat had its left border cut off.

### [@cymbatpd23](https://github.com/cymbatpd23)

- Copying text out of a message ([#47](https://github.com/Necrosiak/Steamcord/issues/47)). A gap the plugin's own author had not noticed: Steam's on-screen keyboard offers paste but has neither copy nor cut, so a link, an invite code or an address posted in a channel was simply unreachable — you could read it and nothing more. It was also framed exactly right — as a thing that was missing rather than a thing that was broken — which is why it was obvious what to build.
- A microphone that Discord would not pick up in Gaming Mode while it worked on the desktop, after reinstalling the plugin and trying every input ([#48](https://github.com/Necrosiak/Steamcord/issues/48)). "Works on the desktop" was the detail that mattered: Vesktop runs there without Steamcord's injection, and the injection carried a device filter inherited from the old hidden-browser mode that hid filter-chain inputs from Discord. The filter is gone, and there is now a button to make both the system and Discord re-read the devices (v1.33.0)

### [@P1XEL0711](https://github.com/P1XEL0711)

- Vesktop crashing within a minute, every time, in desktop mode on CachyOS ([#49](https://github.com/Necrosiak/Steamcord/issues/49)). The report carried both the Vesktop output and the plugin's journal, and between them they proved the plugin was the culprit twice over: the crash signature was Electron losing its own GPU process — because our `pkill` pattern matched Electron's children — and the log line right underneath showed us aiming at `wayland-0` while his session declared `wayland-1`. He also read that line himself and pointed at the socket. Nothing in Game Mode could ever have surfaced either fault.

---

### [@PaulDGillis](https://github.com/PaulDGillis)

- The screen saver landing on top of a stream you are watching, and the detail that made it worth doing rather than guessing at: the exact SteamOS build it happens on ([#51](https://github.com/Necrosiak/Steamcord/issues/51), addressed in v1.36.0)

### [@fuzi0nz](https://github.com/fuzi0nz)

- An error screen in the desktop Steam window that only appeared with Steamcord enabled ([#53](https://github.com/Necrosiak/Steamcord/issues/53), fixed in v1.37.2). It could not be reproduced at first, and it was their follow-up that made it possible: the error only showed in the desktop window, a few minutes after opening Steam, and their screenshots carried the stack trace. That trace matched a notification drawn by Decky's native toaster, which the desktop client cannot render.

### [@BrotherO4](https://github.com/BrotherO4)

- Asking for a way to keep voice chat out of Desktop mode ([#55](https://github.com/Necrosiak/Steamcord/issues/55), added in v1.39.0 as *Voice only in Gaming Mode*).
- Pointing out that Vesktop still ran in Desktop mode next to his regular Discord app, which led to *Don't run Vesktop in Desktop Mode* ([#66](https://github.com/Necrosiak/Steamcord/issues/66), added in v1.40.2).

### [@silverxlotus](https://github.com/silverxlotus)

- Go Live working once and then failing silently until Steamcord restarted Vesktop ([#57](https://github.com/Necrosiak/Steamcord/issues/57), fixed in v1.39.0). The report came with exact steps and a complete log, and the log held the answer: every Go Live opened three screen captures, the second attempt landed while two of them were still open, and it was the timing of their two failures — 16 and 17 seconds after the previous share — that pointed at the captures Vesktop's picker opens and keeps for 30 seconds.
- Game audio heard in the microphone instead of the stream when sharing game audio during a Go Live ([#58](https://github.com/Necrosiak/Steamcord/issues/58), fixed in v1.39.1). The log showed Go Live and game-audio sharing turned on one after the other, which pointed at the two routings fighting over the same game streams.

### [@NuCl34R](https://github.com/NuCl34R)

- Controller push-to-talk doing nothing while a game has focus ([#60](https://github.com/Necrosiak/Steamcord/issues/60), fixed in v1.39.2). Instead of stopping at "it doesn't work in-game", the report counted the plugin's backend calls against Steam's focus log while holding the button, which showed zero events whenever a game was in front — and its lead, that Steam's controller-message API only feeds its own UI, was exactly right. It also flagged the Steam Input keyboard-remap dead end, now documented in the README.

### [@marco-calautti](https://github.com/marco-calautti)

- Steamcord stuck on "Initializing" in Gaming Mode on an arch-deckify setup ([#61](https://github.com/Necrosiak/Steamcord/issues/61), fixed in v1.39.3). The log showed Vesktop never opening; the three commands he ran from inside Gaming Mode settled it: Steam was on `:1`, while Steamcord was pointing Vesktop at `:0`, a different X server that rejected it with an invalid cookie.

# Code contributions

### [@simonesessa](https://github.com/simonesessa)

- Screen sharing from Vesktop's own button in Desktop Mode, which went through
  the Go Live timeout and relay and left the button dead for the session: the
  cause traced in the log, the fix, a regression test that fails on the old
  code, and checks on a Steam Deck in both modes
  ([#94](https://github.com/Necrosiak/Steamcord/pull/94))

### [@borborisovai](https://github.com/borborisovai)

- Proxy support for Discord, from the
  [Steamcord-proxysupport](https://github.com/borborisovai/Steamcord-proxysupport)
  fork: HTTP, HTTPS, SOCKS4 and SOCKS5 with a login, through a small local
  bridge, so Steamcord can be used where Discord is blocked

### [@SilvertongueRED](https://github.com/SilvertongueRED)

- The [Windows fork](https://github.com/SilvertongueRED/Steamcord-for-Windows),
  which helped identify the Windows integration points for this port.
- The shortened start-up retry message, after a failed Discord start filled
  the Windows log with hundreds of MB

### [@theupriser](https://github.com/theupriser)

- The "Discord" entry back in Steam's main menu, opening the expanded view,
  tested on a Steam Machine running CachyOS
  ([#80](https://github.com/Necrosiak/Steamcord/pull/80), v1.42.4)

### [@mweitl](https://github.com/mweitl)

- Discord status for games started from Battle.net under Proton: the three
  causes pinned down, a ready-made patch, and the results checked against
  Discord's game list ([#81](https://github.com/Necrosiak/Steamcord/issues/81), v1.42.4)
- Server nicknames in the voice overlay, with a Names option, tests and all
  nine translations ([#124](https://github.com/Necrosiak/Steamcord/pull/124), v1.48.5)

### [@deathtenk](https://github.com/deathtenk)

- Steamcord no longer replaces Decky's shared notification system: other
  plugins' notifications show and dismiss again, and Decky's renderer is left
  untouched — found while testing Decktation on Decky 3.3.0, with regression
  tests ([#78](https://github.com/Necrosiak/Steamcord/pull/78), v1.42.3)

### [@azizzidi](https://github.com/azizzidi)

- Native Go Live in Gaming Mode via the gamescope ScreenCast portal shim
  ([#10](https://github.com/Necrosiak/Steamcord/pull/10), v1.15.0).
- Clicking a Steamcord notification opens the matching DM or server message, or
  the incoming-call controls; Discord mentions display names instead of raw
  IDs ([#71](https://github.com/Necrosiak/Steamcord/pull/71), v1.41.1). Steam
  did not call the notification callback, which had blocked this feature;
  @azizzidi found the real route through Steam's chat store. A huge thank-you
  for solving that and testing it on a Steam Machine.

### [@jezonek](https://github.com/jezonek)

- Push-to-talk on a keyboard key or a mouse button ([#34](https://github.com/Necrosiak/Steamcord/pull/34)) — the backend evdev reader, its privacy constraints and the config migration. Along the way he found and fixed two pre-existing bugs nobody had reported: holding a controller button and a key at once cut the mic when either was released, and saving the voice shortcut silently dropped unrelated settings.

### [@Memberoffoxhound](https://github.com/Memberoffoxhound)

- Five fixes carried over from his [GameModeCord](https://github.com/Memberoffoxhound/GameModeCord) fork, all of them things nobody had reported because they look like the plugin working as intended. The QAM was sized in Deck-absolute pixels, so on a 1440p or 4K Game Mode session everything rendered tiny and `DialogButton`'s `minHeight: 0` clipped the icons — he measured the panel instead, through the element's `ownerDocument`, having found the same 1×1 px window trap that `useFillHeight` documents. B closed the whole panel from wherever you stood rather than walking back one menu, and he bound the handler on the real DOM node in capture phase after hitting the `FooterLegend` problem the fullscreen chat already had. Chat images opened in the Steam browser, dropping you out of the game to look at one picture, and video attachments were counted as plain files and never shown at all.
- The one that was a real bug for everyone on Bazzite: the Game Mode screen share was hardcoded to `/dev/video42` and the "Steamcord Screen" label, while Bazzite loads v4l2loopback as "OBS Virtual Camera" on `/dev/video0`. Every check failed and the button did nothing, silently, with nothing in the log — he replaced all three with a sysfs lookup, and made the feeder exiting immediately report itself instead of being announced as a success.
- And the smallest one with the widest reach: both share buttons were gated on `vc.channel_name`, which a DM call does not have, so screen sharing was simply absent from every private call.

### [@bookcasey](https://github.com/bookcasey)

- The hang-up button’s icon, from the [Steamcord fork](https://github.com/bookcasey/Steamcord): a phone with a line through it instead of a plug, which read as "unplug something" rather than "leave the call".

### [@Phoenax77](https://github.com/Phoenax77)

- The second "Initializing" case on [#61](https://github.com/Necrosiak/Steamcord/issues/61), on stock SteamOS, where v1.39.3 was not the answer: Vesktop started fine but Discord never finished loading inside it. Checking Vesktop in Desktop Mode showed the sign-in never survived a restart, and **Repair Vencord** from Vesktop's tray menu fixed it — a damaged Vencord install, invisible from Steamcord's side. That is why the panel now says what to try when *Initializing* lasts more than a minute

### [u/iReaddit-KRTORR](https://www.reddit.com/user/iReaddit-KRTORR/) (Reddit)

- The idea behind **Game / Discord sound**: a slider to balance the game against Discord in your headset, like the PlayStation party chat, so you don't have to go into a game's settings mid-match to hear your friends (shipped in v1.40.0)

### [@ezamelczyk](https://github.com/ezamelczyk)

- The Game / Discord sound mix staying active outside calls and holding every other app at a low volume — a precise report that traced it to the routing loop, plus the fix itself ([#64](https://github.com/Necrosiak/Steamcord/issues/64), [#65](https://github.com/Necrosiak/Steamcord/pull/65), fixed in v1.40.1)

### [@josejuanlr98](https://github.com/josejuanlr98)

- Every Decky plugin's notifications sounding like a Steam chat message while Steamcord was installed ([#68](https://github.com/Necrosiak/Steamcord/issues/68), fixed in v1.40.3)

### [@justEhCupcake](https://github.com/justEhCupcake)

- Screen share freezing with Steam's game recording on, with the logs that showed Steam's recorder reading the screen at the moment the share froze ([#69](https://github.com/Necrosiak/Steamcord/issues/69), warning added in v1.40.3)

### [@danlucka](https://github.com/danlucka)

- Asked for the in-game controller shortcut on the Steam Deck's built-in
  controller, which led to supporting standard gamepads and the Switch 2 Pro
  Controller too ([#60](https://github.com/Necrosiak/Steamcord/issues/60),
  added in v1.41.5)

### [@JerrickLewis7190](https://github.com/JerrickLewis7190)

- The request for an On/Off switch for Discord, with measurements of what the
  watchdog's relaunches cost ([#77](https://github.com/Necrosiak/Steamcord/issues/77),
  added in v1.42.0)
- Servers never loading because Vencord's store finder throws against the
  current Discord bundle, with a working workaround, and the in-game Steam menu
  where the D-pad never reached Home, both diagnosed in detail and confirmed
  fixed by hand and with a scripted pad ([#123](https://github.com/Necrosiak/Steamcord/issues/123), [#122](https://github.com/Necrosiak/Steamcord/issues/122),
  fixed in v1.48.3)

### [@TheAwesomeGcdm](https://github.com/TheAwesomeGcdm)

- The chat box and buttons scrolling away while typing, with the screenshot
  that showed it ([#74](https://github.com/Necrosiak/Steamcord/issues/74))

### [@zorp-mWo](https://github.com/zorp-mWo)

- A rough first sign-in, and the push to look deeper even once it worked
  ([#76](https://github.com/Necrosiak/Steamcord/issues/76))

### [@mafiosnik777](https://github.com/mafiosnik777)

- The in-game overlay not showing on Anatase, checked on two devices, with the
  log that also revealed the screen-sharing library breaking on Python 3.15
  ([#75](https://github.com/Necrosiak/Steamcord/issues/75), Python 3.15 fixed in
  v1.42.1)
- The display check that showed the overlay running on the game's display
  instead of Steam's ([#75](https://github.com/Necrosiak/Steamcord/issues/75),
  fixed in v1.42.2)
- Switching between Discord accounts from the plugin
  ([#111](https://github.com/Necrosiak/Steamcord/issues/111), added in v1.48.0), and the pointer to Quick Tab for a
  Steamcord tab in the Quick Access Menu ([#109](https://github.com/Necrosiak/Steamcord/issues/109))

### [@prozac192](https://github.com/prozac192)

- The microphone kept busy by a Vesktop that never closed, and the request to
  keep Discord off across restarts
  ([#82](https://github.com/Necrosiak/Steamcord/issues/82), fixed in v1.42.5)

### [@nawavon](https://github.com/nawavon)

- The voice overlay suggestions: remembering the On/Off choice, centered left
  and right positions, and your own mute, deafen and streaming indicators
  ([#92](https://github.com/Necrosiak/Steamcord/issues/92), added in v1.44.0), then the testing that caught a stray red
  line and a switch showing the wrong state (fixed in v1.45.3)
- The expanded view running over the Steam Deck's bottom bar
  ([#98](https://github.com/Necrosiak/Steamcord/issues/98), fixed in v1.45.3), and the opacity comparisons on the Deck OLED
  ([#93](https://github.com/Necrosiak/Steamcord/issues/93))

### [@arsaban](https://github.com/arsaban)

- Chat Mix leaving Edge and other system sounds permanently quieter
  ([#96](https://github.com/Necrosiak/Steamcord/issues/96), fixed in v1.45.3)

### [@dengithubber](https://github.com/dengithubber)

- Steamcord stuck on "Initializing" in Desktop Mode on EndeavourOS once Discord
  was set not to run there ([#99](https://github.com/Necrosiak/Steamcord/issues/99), fixed in v1.45.5)

### [@Torun-S](https://github.com/Torun-S)

- Threads and forums out of reach ([#100](https://github.com/Necrosiak/Steamcord/issues/100), fixed in v1.45.4), and
  server folders, tested thoroughly, with the idea of keeping folder members
  visible in the flat list ([#101](https://github.com/Necrosiak/Steamcord/issues/101), v1.45.6)

### [@GlitchedCode](https://github.com/GlitchedCode)

- "Don't run Vesktop in Desktop Mode" only recognising KDE
  ([#104](https://github.com/Necrosiak/Steamcord/issues/104), fixed in v1.46.0)

### [@numeraltrace](https://github.com/numeraltrace)

- The logs saved in one click ([#156](https://github.com/Necrosiak/Steamcord/issues/156), v1.57.0)
- Discord-style status icons everywhere, with streaming and mobile ([#146](https://github.com/Necrosiak/Steamcord/issues/146), v1.54.0)
- Online status dots in every DM list ([#146](https://github.com/Necrosiak/Steamcord/issues/146), v1.53.0)
- The doubled "v" in the update version number ([#149](https://github.com/Necrosiak/Steamcord/issues/149), v1.52.1)
- Display names instead of account names in DMs and calls ([#148](https://github.com/Necrosiak/Steamcord/issues/148), v1.52.0)
- The simpler navigation: one row of tabs, text and voice channels together, calls from the DM line and status dots ([#146](https://github.com/Necrosiak/Steamcord/issues/146), v1.51.0)
- The menu layout proposed for BoneCast, whose cards and tabs inspired the new Steamcord menu
  ([BoneCast #32](https://github.com/Necrosiak/BoneCast/issues/32), v1.50.0)

- Streams still playing in Game Mode without being watched
  ([#143](https://github.com/Necrosiak/Steamcord/issues/143), addressed in v1.49.11)

- Steamcord staying on "Initializing" after a restart, with the log that showed
  the lost minute ([#136](https://github.com/Necrosiak/Steamcord/issues/136), v1.49.3 and v1.49.10)

- The external POV overlay covering Steam/QAM menus outside games ([#133](https://github.com/Necrosiak/Steamcord/issues/133), addressed in v1.49.2).

- Discord status changes that did not propagate, and broken avatars on Clyde notification toasts ([#129](https://github.com/Necrosiak/Steamcord/issues/129), [#130](https://github.com/Necrosiak/Steamcord/issues/130), addressed in v1.49.0; real-world follow-up remains welcome).

- Fullscreen lifetime, POV restore glitches and microphone recovery after Desktop Mode ([#128](https://github.com/Necrosiak/Steamcord/issues/128), [#126](https://github.com/Necrosiak/Steamcord/issues/126), [#127](https://github.com/Necrosiak/Steamcord/issues/127), v1.48.8)

- Follow-up reports on fullscreen offsets, transient Chat Mix volume changes, and DMs/Servers ordering, which led to DMs first by default ([#105](https://github.com/Necrosiak/Steamcord/issues/105), [#107](https://github.com/Necrosiak/Steamcord/issues/107), [#120](https://github.com/Necrosiak/Steamcord/issues/120), v1.48.4 and v1.48.5)

- Chat Mix muting the Steam interface sounds after sleep, confirmed fixed after
  two days of use ([#106](https://github.com/Necrosiak/Steamcord/issues/106), fixed in v1.46.0)
- The game volume swinging during calls and screen shares, with the follow-up
  that pinned down the short spikes ([#107](https://github.com/Necrosiak/Steamcord/issues/107), v1.46.0 and v1.48.1)
- Two security reviews of the local services, screen capture and updates
  ([#108](https://github.com/Necrosiak/Steamcord/issues/108), [#114](https://github.com/Necrosiak/Steamcord/issues/114), v1.46.0 and v1.48.1)
- Overlays not scaling on a 4K TV ([#110](https://github.com/Necrosiak/Steamcord/issues/110), fixed in v1.46.0), fullscreen
  streams not using the whole screen ([#105](https://github.com/Necrosiak/Steamcord/issues/105), fixed in v1.46.0), and the
  Quick Access Menu feedback ([#109](https://github.com/Necrosiak/Steamcord/issues/109))
- The black bar under names on POV tiles, the POV button turning itself off, and
  staying awake while sharing or watching ([#112](https://github.com/Necrosiak/Steamcord/issues/112), [#113](https://github.com/Necrosiak/Steamcord/issues/113),
  [#115](https://github.com/Necrosiak/Steamcord/issues/115), v1.48.1)
- The microphone picking up the interface sound after a trip to Desktop Mode
  during a call ([#127](https://github.com/Necrosiak/Steamcord/issues/127), v1.48.7)
- Stream and camera notifications not opening anything when clicked
  ([#137](https://github.com/Necrosiak/Steamcord/issues/137), v1.49.4)
- Fullscreen video taking a few seconds to close after a stream ends
  ([#128](https://github.com/Necrosiak/Steamcord/issues/128), v1.49.5)
- The cards in the expanded view, and the same frame for every plugin ([#146](https://github.com/Necrosiak/Steamcord/issues/146), v1.56.0)
- Six design ideas for the quick menu: header, status icons, server cards, chat buttons, settings order and card titles ([#146](https://github.com/Necrosiak/Steamcord/issues/146), v1.55.0)

### [@smijaa](https://github.com/smijaa)

- The game volume dropping sharply as soon as a stream started
  ([#107](https://github.com/Necrosiak/Steamcord/issues/107), fixed in v1.46.0)

### [@shxv0](https://github.com/shxv0)

- Game performance while sharing the screen ([#125](https://github.com/Necrosiak/Steamcord/issues/125), v1.48.8, v1.49.6)

### [@fihn14](https://github.com/fihn14)

- Incoming stream audio requiring a trip to Desktop Mode to unmute, exposing the missing stream-specific mute control ([#134](https://github.com/Necrosiak/Steamcord/issues/134), addressed in v1.49.2; real-stream confirmation pending).

### [@MikerMoo](https://github.com/MikerMoo)

- The status error appearing on its own
  ([#145](https://github.com/Necrosiak/Steamcord/issues/145), v1.49.12)

### [@AbbyTheAbsol](https://github.com/AbbyTheAbsol)

- A screen share without picture during Steam's recording, and the missing warning
  ([#144](https://github.com/Necrosiak/Steamcord/issues/144), addressed in v1.49.12 and v1.52.0)

### [@izzyjade06](https://github.com/izzyjade06)

- Testing screen sharing with Equibop in front of a real viewer, with the log that showed
  the refused portal request ([#31](https://github.com/Necrosiak/Steamcord/issues/31), v1.49.12, v1.51.0)
- Screen reader testing on a ROG Ally with Linda, and the detailed reports on unnamed buttons, unreadable messages, unnamed DM controls and screen reader speech in Go Live, and the idea of separate directions for messages and their controls ([#132](https://github.com/Necrosiak/Steamcord/issues/132), v1.49.1, v1.49.7, v1.49.8)

### [@ANGELROX-X](https://github.com/ANGELROX-X)

- The Discord play timer counting the time spent in sleep mode, with a clear proposal for pausing it ([#140](https://github.com/Necrosiak/Steamcord/issues/140), v1.49.9)

### [@zany130](https://github.com/zany130)

- The idea of using the Discord client already installed, such as Equibop ([#31](https://github.com/Necrosiak/Steamcord/issues/31), v1.51.0)

### [@th3tricster](https://github.com/th3tricster)

- The controller shortcut that never answered, with the log that led to the X and Y mix-up ([BoneCast #30](https://github.com/Necrosiak/BoneCast/issues/30), v1.51.1)

### [@CaribouWatcher](https://github.com/CaribouWatcher)

- The captcha window that ignored the D-pad ([#147](https://github.com/Necrosiak/Steamcord/issues/147), v1.52.0)

### [@jet082](https://github.com/jet082)

- Go Live sending the Decky Mobile Mic voice back into the headset, with the analysis that pointed to the exact cause ([#152](https://github.com/Necrosiak/Steamcord/issues/152), v1.56.1)

### [@oipy-poipy](https://github.com/oipy-poipy)

- The new Flatpak name of Equibop, which Steamcord did not look for ([#31](https://github.com/Necrosiak/Steamcord/issues/31), v1.56.2)

### [@JerrickLewis7190](https://github.com/JerrickLewis7190)

- Steamcord staying disconnected after some wakes from sleep, with the analysis that pointed to the exact cause ([#154](https://github.com/Necrosiak/Steamcord/issues/154), v1.56.3)

### [@BrokenBoiiArt](https://github.com/BrokenBoiiArt)

- The endless "Vesktop failed to start" window, with the photo that showed the cause ([#155](https://github.com/Necrosiak/Steamcord/issues/155), v1.56.4)
