import { call } from "@decky/api";
import { useEffect, useRef, useState } from "react";
import { errText, t } from "../i18n";
import { DANGER, InlineBtn, Notice } from "./Styled";
import { IcSpeaker, IcSpeakerMuteFill } from "./Icons";

type State = { userId: string; muted: boolean };
function confirmed(result: any): boolean {
  if (typeof result?.muted !== "boolean") throw Error("Discord stream audio unavailable");
  return result.muted;
}
// Used by the common participant card in QAM and expanded call view. The
// relayed video stays muted; Discord remains the only audio playback path.
export function StreamMuteButton({ userId }: { userId: string }) {
  const [state, setState] = useState<State | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const action = useRef(false);
  const revision = useRef(0);
  const mounted = useRef(false);
  const currentUser = useRef(userId);
  currentUser.current = userId;
  useEffect(() => {
    mounted.current = true;
    revision.current++;
    setError("");
    let alive = true, reading = false;
    const read = async () => {
      if (reading || action.current) return;
      reading = true;
      const before = revision.current;
      try {
        const muted = confirmed(await call("get_stream_mute", userId));
        if (alive && before === revision.current) { setState({ userId, muted }); setError(""); }
      } catch (e) { if (alive && before === revision.current) setError(errText(e)); }
      finally { reading = false; }
    };
    void read();
    const timer = setInterval(read, 1500);
    return () => { alive = false; mounted.current = false; revision.current++; clearInterval(timer); };
  }, [userId]);
  const muted = state?.userId === userId ? state.muted : null;
  const toggle = async () => {
    if (action.current || muted === null) return;
    action.current = true;
    const operation = ++revision.current;
    const target = userId, wanted = !muted;
    setBusy(true); setError("");
    try {
      const next = confirmed(await call("set_stream_mute", target, wanted));
      if (next !== wanted) throw Error("Discord stream audio change was not confirmed");
      if (mounted.current && currentUser.current === target && operation === revision.current) setState({ userId: target, muted: next });
    } catch (e) {
      if (mounted.current && currentUser.current === target && operation === revision.current) setError(errText(e));
    } finally {
      action.current = false; revision.current++;
      if (mounted.current) setBusy(false);
    }
  };
  return <div style={{ padding: "4px 0 6px" }}>
    <InlineBtn on={muted === true} color={DANGER} disabled={busy || muted === null}
      title={t(muted ? "stream_audio_unmute" : "stream_audio_mute")} onClick={toggle}>
      {muted ? <IcSpeakerMuteFill /> : <IcSpeaker />}
      {t(muted ? "stream_audio_unmute" : "stream_audio_mute")}
    </InlineBtn>
    {error && <Notice tone="error">{error}</Notice>}
  </div>;
}
