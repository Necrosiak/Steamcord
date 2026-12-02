import { useEffect, useRef } from "react";
import { useSteamcordState } from "./hooks/useSteamcordState";

// A relayed track can remain live after Discord stops publishing. Conversely,
// a reconnecting backend has no authoritative roster yet: don't close on that.
export function shouldCloseVideoModal(state: any, channelId?: string,
  userId?: string, kind?: string): boolean {
  if (!state) return false;
  if (state.discord_enabled === false) return true;
  if (!state.loaded) return false;
  if (!state.vc) return true;
  if (channelId && String(state.vc.channel_id) !== channelId) return true;
  if (!userId || !Array.isArray(state.vc.users)) return false;
  const user = state.vc.users.find((u: any) => String(u.id) === userId);
  if (!user) return true;
  if (kind === "screen") return user.is_live === false;
  if (kind === "camera") return user.is_video === false;
  return user.is_live === false && user.is_video === false;
}

export function useVideoModalLifetime({ track, userId, kind, closeModal, empty = false }:
  { track?: MediaStreamTrack; userId?: string; kind?: string; closeModal?: () => void; empty?: boolean }) {
  const state = useSteamcordState();
  const channel = useRef<string | undefined>(undefined);
  const closed = useRef(false);
  if (!channel.current && state?.loaded && state.vc?.channel_id)
    channel.current = String(state.vc.channel_id);
  const close = () => {
    if (!closed.current && closeModal) { closed.current = true; closeModal(); }
  };
  useEffect(() => {
    if (empty || shouldCloseVideoModal(state, channel.current, userId, kind)) close();
  }, [state, userId, kind, empty, closeModal]);
  useEffect(() => {
    if (!track) return;
    const ended = () => { if (track.readyState === "ended") close(); };
    track.addEventListener("ended", ended);
    // MediaStreamTrack.stop() does not emit ended; keep a bounded fallback.
    const timer = setInterval(ended, 500);
    ended();
    return () => { track.removeEventListener("ended", ended); clearInterval(timer); };
  }, [track, closeModal]);
}
