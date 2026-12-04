import { call } from "@decky/api";
import { readSideMenuVisible } from "./steamCompat";

// Runs independently of Steamcord's mounted views: any Steam/QAM tab can cover
// the external POV. It never changes video-view leases or saved overlay prefs.
let timer: ReturnType<typeof setInterval> | undefined;
let active = false;
let running = false;
let desired = false;
let confirmed: boolean | undefined;
let lastSent = 0;
let generation = 0;
const HEARTBEAT_MS = 10000;
function flush() {
  if (running) return;
  if (confirmed === desired && Date.now() - lastSent < HEARTBEAT_MS) return;
  const value = desired, token = generation;
  running = true;
  void call("set_overlay_menu_visible", value).then(() => {
    if (token === generation) { confirmed = value; lastSent = Date.now(); }
  }).catch(() => { /* Retry without changing the last known presentation. */ }).finally(() => {
    running = false;
    if (value !== desired || token !== generation) flush();
  });
}
export function startPovMenuVisibility() {
  if (active) return;
  active = true; generation++; confirmed = undefined;
  const tick = () => {
    desired = readSideMenuVisible() === true;
    flush();
  };
  tick();
  timer = setInterval(tick, 250);
}
export function stopPovMenuVisibility() {
  active = false; generation++; desired = false; confirmed = undefined;
  if (timer !== undefined) clearInterval(timer);
  timer = undefined;
  flush();
}
