import { call } from "@decky/api";
import { useState } from "react";
import { BsPinAngle, BsPinAngleFill, BsArrowUp, BsArrowDown } from "react-icons/bs";
import { MiniBtn } from "./Styled";
import { t } from "../i18n";

// `organize` : montrer aussi monter / descendre (favoris seulement).
export function DmPinButton({ channel, organize = true }: { channel: { id: string; pinned?: boolean; name?: string }; organize?: boolean }) {
  // #132 : avec un lecteur d'écran, « Épingler » seul ne dit pas de qui il
  // s'agit en parcourant la liste. Le nom de la conversation est ajouté.
  const name = channel.name?.trim();
  const named = (key: string, plain: string) => name ? t(key, { name }) : t(plain);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const toggle = async () => {
    if (busy) return;
    setBusy(true); setFailed(false);
    try { await call("set_dm_pinned", channel.id, !channel.pinned); }
    catch { setFailed(true); }
    finally { setBusy(false); }
  };
  const move = async (direction: number) => {
    if (busy) return;
    setBusy(true); setFailed(false);
    try { await call('move_dm_pin', channel.id, direction); }
    catch { setFailed(true); }
    finally { setBusy(false); }
  };
  return <>
    {channel.pinned && organize && <>
      <MiniBtn compact dmAction="up" onClick={() => move(-1)} title={named('a11y_dm_up', 'server_move_up')}><BsArrowUp aria-hidden="true" focusable="false" size={13} /></MiniBtn>
      <MiniBtn compact dmAction="down" onClick={() => move(1)} title={named('a11y_dm_down', 'server_move_down')}><BsArrowDown aria-hidden="true" focusable="false" size={13} /></MiniBtn>
    </>}
    <MiniBtn compact pressed={!!channel.pinned} dmAction="pin" onClick={toggle} title={failed ? t("dm_pin_failed") : channel.pinned ? named("a11y_dm_unpin", "dm_unpin") : named("a11y_dm_pin", "dm_pin")}>
    <span style={{ color: failed ? "#ed4245" : channel.pinned ? "#d6d9ff" : undefined }}>
      {channel.pinned ? <BsPinAngleFill aria-hidden="true" focusable="false" size={14} /> : <BsPinAngle aria-hidden="true" focusable="false" size={14} />}
    </span>
  </MiniBtn></>;
}
