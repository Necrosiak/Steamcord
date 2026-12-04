# Screen-reader accessibility

## Scope of 1.49.1

Version 1.49.1 adds accessible names to icon-only voice controls and shared
action buttons in both the Quick Access Menu and expanded view. Microphone and
deafen controls expose their toggle state with `aria-pressed`; Leave call is a
plain action. Go Live, conversation favorites and other shared toggles also
expose their active state. Status choices have names and selection states, and
the settings tab, refresh, screenshot, fullscreen, reaction and cancel-reply
actions have explicit names.

New action labels are translated into all nine supported languages. Decorative
icons in labelled controls are hidden from the accessibility tree. Steam's
existing controller focus behavior is retained.

This is an initial accessibility pass, not a claim that the entire Discord
interface, media content, Steam login flow or third-party client is fully
accessible. Automatic announcements for incoming messages or call changes have
not been added in this pass.

## Validation

The actual Mute, Deafen and Leave call components were rendered with Steam's
real DialogButton and inspected through Chromium's accessibility tree on a
Linux BC250. The controls were exposed as named, focusable buttons; Mute and
Deafen exposed both `pressed=false` and `pressed=true` in separate tests using
synthetic state. No real microphone or call was changed during those tests.

This does not validate speech output in **Linda on Linux** or **Steam Overlay
Access on Windows**. A walkthrough with either reader and a physical controller
is still needed. These changes are included starting with 1.49.1; the 1.49.0 ZIP does not contain them.

## Suggested walkthrough for testers

1. Open Steamcord in the QAM, then its expanded view. Confirm the reader names
   the Settings and expanded-view buttons.
2. In a test call, focus Mute microphone, Deafen and Leave call. Confirm each
   has a distinct name. Toggle the first two and confirm the state is announced.
3. Check Go Live, refresh, server reorder/hide actions and DM pin controls.
4. Open Conversations, switch filters and toggle a favorite. Confirm the
   selected filter and the favorite state are available.
5. In a test chat, find Add reaction and Cancel reply without relying on icons.

For a report, include the OS, screen reader and version, Steam/Decky/Steamcord
versions, which view was open, and the exact spoken output versus what was
expected. Do not post private messages, login tokens or QR codes.
