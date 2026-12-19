// #146 (numeraltrace) : une conversation privée tient sur une ligne — avatar avec
// sa pastille de statut, nom (ouvre le texte), épingle, appel.
import { call } from "@decky/api";
import { DialogButton } from "@decky/ui";
import { useState, type ReactNode } from "react";
import { t } from "../i18n";
import { useQamUi } from "../qamUi";
import { IcPhone, IcStatus } from "./Icons";
import { ACCENT, focusHalo, hexA, ONLINE } from "./Styled";

const Btn = DialogButton as any;

export interface DMRecipient { id: string; username: string; avatar: string | null; status?: string; badge?: string | null; }
export interface DMChannel {
  id: string; type: number; name: string; icon: string | null;
  recipients: DMRecipient[]; active_call: boolean; pinned?: boolean;
}

// Par caractère entier : name[0] coupe en deux les lettres stylisées et les émojis (« � »).
export const initial = (name?: string | null) => (Array.from(name || "")[0] || "").toUpperCase();

const STATUS_COLORS: Record<string, string> = { online: ONLINE, idle: "#f0b232", dnd: "#f23f43", invisible: "#9aa1ab", streaming: "#a970ff", mobile: ONLINE };
// « offline » et « invisible » se montrent pareil, comme dans Discord.
// `badge` vient de Discord : « streaming » (en direct) ou « mobile » (en ligne au téléphone seul).
// Discord renvoie aussi « unknown » (mesuré le 18/12) : surtout pas « en ligne ».
export const statusId = (s?: string | null, badge?: string | null) => {
  const id = s === "idle" || s === "dnd" || s === "online" ? s : "invisible";
  if (badge === "streaming" && id !== "invisible") return "streaming";
  return badge === "mobile" && id === "online" ? "mobile" : id;
};
export const statusLabel = (s?: string | null, badge?: string | null) => { const id = statusId(s, badge); return t(id === "invisible" ? "status_offline" : "a11y_status_" + id); };

// Pastille en bas à droite de l'avatar, sur un anneau sombre qui la détache de l'image.
export function WithStatus({ status, badge, size, children }: { status?: string | null; badge?: string | null; size: number; children: ReactNode }) {
  const id = statusId(status, badge), dot = Math.round(size * 0.31), ring = Math.max(2, Math.round(size * 0.06));
  const phone = id === "mobile";   // plus haut que large : un peu plus grand, sur un fond arrondi
  const h = phone ? Math.round(dot * 1.3) : dot, w = phone ? Math.round(h * 0.67) : dot;
  return (
    <span style={{ position: "relative", display: "block", width: size, height: size, flexShrink: 0 }}>
      {children}
      <span aria-hidden="true" data-sc-status={id} style={{ position: "absolute", right: -ring, bottom: -ring, width: w, height: h, padding: ring,
        boxSizing: "content-box", borderRadius: phone ? Math.round(ring * 1.6) : "50%", background: "#171d25", display: "flex", justifyContent: "center" }}>
        <IcStatus id={id} color={STATUS_COLORS[id]} size={h} style={{ flexShrink: 0 }} />
      </span>
    </span>
  );
}

// Le statut n'a de sens que pour une personne : un groupe n'en a pas.
export const dmStatus = (ch: { type: number; recipients: { status?: string }[] }) => ch.type !== 3 && ch.recipients.length === 1 ? ch.recipients[0].status ?? "offline" : undefined;

export function DMAvatar({ ch, size = 30 }: { ch: DMChannel; size?: number }) {
  const { px } = useQamUi();
  const s = px(size);
  const style = { width: s, height: s, borderRadius: "50%", flexShrink: 0, objectFit: "cover" as const, display: "block" };
  const r = ch.recipients[0];
  const src = ch.type === 3 && ch.icon ? `https://cdn.discordapp.com/channel-icons/${ch.id}/${ch.icon}.webp?size=64`
    : !r ? null : r.avatar ? `https://cdn.discordapp.com/avatars/${r.id}/${r.avatar}.webp?size=64` : "https://cdn.discordapp.com/embed/avatars/0.png";
  const img = src ? <img alt="" src={src} width={s} height={s} style={style} /> : (
    <div style={{ ...style, background: ACCENT, display: "flex", alignItems: "center", justifyContent: "center", fontSize: px(12), fontWeight: 700, color: "#fff" }}>
      {initial(ch.name)}
    </div>
  );
  const status = dmStatus(ch);
  return status === undefined ? img : <WithStatus status={status} badge={dmBadge(ch)} size={s}>{img}</WithStatus>;
}

export const dmBadge = (ch: { recipients: { badge?: string | null }[] }) => ch.recipients[0]?.badge;

// Appeler / rejoindre : un bouton téléphone au bout de la ligne.
export function DmCallBtn({ ch }: { ch: DMChannel }) {
  const { px } = useQamUi();
  const [busy, setBusy] = useState(false);
  const [focused, setFocused] = useState(false);
  const label = ch.active_call ? t("a11y_dm_join", { name: ch.name }) : t("a11y_dm_call", { name: ch.name });
  const onCall = async () => {
    setBusy(true);
    try { await call("dm_call", ch.id, ch.active_call); }
    finally { setTimeout(() => setBusy(false), 2000); }
  };
  const on = () => setFocused(true), off = () => setFocused(false);
  const s = px(34);
  return (
    <Btn noFocusRing disabled={busy} onClick={onCall} title={label} aria-label={label}
      onFocus={on} onBlur={off} onGamepadFocus={on} onGamepadBlur={off}
      style={{ width: s, minWidth: s, flex: `0 0 ${s}px`, height: "auto", alignSelf: "stretch", minHeight: s, margin: 0, padding: 0, boxSizing: "border-box",
        display: "flex", alignItems: "center", justifyContent: "center", overflow: "visible", lineHeight: 1,
        borderRadius: px(8), fontSize: px(15), color: "#fff", opacity: busy ? 0.5 : 1,
        background: hexA(ONLINE, ch.active_call || focused ? 1 : 0.5), ...focusHalo(ONLINE, focused, 1.06) }}>
      <IcPhone />
    </Btn>
  );
}
