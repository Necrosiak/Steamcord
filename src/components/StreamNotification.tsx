import { useEffect, useRef, useState } from "react";
import { Focusable, ModalRoot, showModal } from "@decky/ui";
import { call } from "@decky/api";
import { t, errText } from "../i18n";
import { ActionCard, SteamcordModalFrame } from "./Styled";
import { openSteamcordPanel } from "./IncomingCall";
import { watchVideo } from "../videoRelay";

type Target = { user_id: string; channel_id: string; kind: string; body?: string };
const Root = ModalRoot as any;
function StreamNotification({ target, closeModal }: { target: Target; closeModal?: () => void }) {
  const [info, setInfo] = useState<{available: boolean; current_channel: string | null} | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const alive = useRef(true), pending = useRef(false);
  useEffect(() => {
    alive.current = true;
    call<[string,string,string], any>("video_notification_target", target.channel_id, target.user_id, target.kind)
      .then(value => { if (alive.current) setInfo(value); })
      .catch(e => { if (alive.current) setError(errText(e)); });
    return () => { alive.current = false; };
  }, [target]);
  const watch = async () => {
    if (!info?.available || pending.current) return;
    pending.current = true; setBusy(true);
    try {
      const result: any = await call("join_video_notification", target.channel_id, target.user_id, target.kind, info.current_channel);
      if (!alive.current) return;
      if (result.status !== "ok") {
        setError(t(result.status === "changed" ? "stream_notification_changed" : "stream_notification_ended"));
        setInfo(null); return;
      }
      // Joining is asynchronous. Only start a relay once this exact call and
      // publishing participant have reached our shared state.
      for (let i = 0; i < 20 && alive.current; i++) {
        const state: any = await call("get_state");
        if (!alive.current) return;
        if (state.vc?.channel_id === target.channel_id) {
          const user = state.vc.users?.find((u: any) => u.id === target.user_id);
          if (user && (target.kind === "camera_start" ? user.is_video : user.is_live)) {
            watchVideo(target.user_id);
            closeModal?.(); openSteamcordPanel(); return;
          }
        } else if (state.vc?.channel_id && state.vc.channel_id !== info.current_channel) break;
        await new Promise(resolve => setTimeout(resolve, 500));
      }
      if (alive.current) setError(t("stream_notification_ended"));
    } catch (e) { if (alive.current) setError(errText(e)); }
    finally { pending.current = false; if (alive.current) setBusy(false); }
  };
  return <Root closeModal={closeModal} onCancel={closeModal}>
    <SteamcordModalFrame maxWidth={480}>
      <div style={{ padding: 24 }}>
        <h3>{target.body || "Discord"}</h3>
        {error && <p role="alert">{error}</p>}
        {info && !info.available && <p>{t("stream_notification_ended")}</p>}
        <Focusable flow-children="column" style={{ display: "flex", gap: 12 }}>
          <ActionCard disabled={!info?.available || busy} onClick={watch}>
            {info?.current_channel === target.channel_id ? t("video_watch")
              : t(info?.current_channel ? "stream_notification_switch" : "stream_notification_join")}
          </ActionCard>
          <ActionCard onClick={closeModal}>{t("call_close")}</ActionCard>
        </Focusable>
      </div>
    </SteamcordModalFrame>
  </Root>;
}
export function openStreamNotification(target: Target) {
  showModal(<StreamNotification target={target} />);
}
