import { call } from "@decky/api";
import { DialogButton, Focusable, NavEntryPositionPreferences } from "@decky/ui";
import { useState } from "react";
import { t } from "../i18n";
import { useFillHeight, focusHalo, hexA, Notice, Pill, ACCENT, ONLINE } from "./Styled";
import { useQamUi } from "../qamUi";
import { IcPhone } from "./Icons";
import { useDmChannels } from "../hooks/useDmChannels";
import { DmPinButton } from "./DmPinButton";
import { DmSections } from "./DmSections";

const Btn = DialogButton as any;

interface DMRecipient { id: string; username: string; avatar: string | null; }
interface DMChannel {
  id: string;
  type: number;
  name: string;
  icon: string | null;
  recipients: DMRecipient[];
  active_call: boolean;
  pinned?: boolean;
}

// Avatar d'une conversation. Même géométrie que l'icône de serveur (taille
// mise à l'échelle du panneau, jamais 24 px en dur) : sur un écran 1440p la
// liste des MP était deux fois plus petite que celle des serveurs, juste à
// côté.
function DMAvatar({ ch }: { ch: DMChannel }) {
  const { px } = useQamUi();
  const av = px(32);
  const common = { width: av, height: av, borderRadius: "50%", flexShrink: 0, objectFit: "cover" as const };
  if (ch.type === 3 && ch.icon) {
    return <img src={`https://cdn.discordapp.com/channel-icons/${ch.id}/${ch.icon}.webp?size=64`}
                width={av} height={av} style={common} />;
  }
  if (ch.recipients.length >= 1) {
    const r = ch.recipients[0];
    return (
      <img
        src={r.avatar
          ? `https://cdn.discordapp.com/avatars/${r.id}/${r.avatar}.webp?size=64`
          : `https://cdn.discordapp.com/embed/avatars/0.png`}
        width={av} height={av} style={common}
      />
    );
  }
  return (
    <div style={{
      ...common, background: ACCENT,
      display: "flex", alignItems: "center", justifyContent: "center",
      fontSize: px(12), fontWeight: 700, color: "#fff",
    }}>
      {ch.name[0]?.toUpperCase()}
    </div>
  );
}

// Appeler / rejoindre : un bouton téléphone au bout de la ligne, au lieu d'un
// bouton pleine largeur sous chaque nom (deux fois plus de monde à l'écran).
function CallBtn({ ch }: { ch: DMChannel }) {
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
      style={{ width: s, minWidth: s, flex: `0 0 ${s}px`, height: s, minHeight: s, margin: 0, padding: 0, boxSizing: "border-box",
        display: "flex", alignItems: "center", justifyContent: "center", overflow: "visible", lineHeight: 1,
        borderRadius: px(8), fontSize: px(15), color: "#fff", opacity: busy ? 0.5 : 1,
        background: hexA(ONLINE, ch.active_call || focused ? 1 : 0.5), ...focusHalo(ONLINE, focused, 1.06) }}>
      <IcPhone />
    </Btn>
  );
}

function DMRow({ ch, organize }: { ch: DMChannel; organize: boolean }) {
  const { px } = useQamUi();
  return (
    <Focusable flow-children="row" navEntryPreferPosition={NavEntryPositionPreferences.MAINTAIN_X}
      style={{ display: "flex", alignItems: "center", gap: px(6), minWidth: 0, boxSizing: "content-box", minHeight: px(36), padding: `${px(2)}px ${px(4)}px`,
        margin: `0 -${px(4)}px`, borderRadius: px(8), background: ch.active_call ? hexA(ONLINE, 0.16) : "transparent" }}>
      <DMAvatar ch={ch} />
      <div style={{ flex: 1, minWidth: 0, marginLeft: px(3) }}>
        <div style={{ fontSize: px(13), fontWeight: 600, lineHeight: 1.25, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
          {ch.name}
        </div>
        {ch.active_call ? <Pill color={ONLINE}>{t("in_call")}</Pill> : ch.type === 3 && ch.recipients.length > 0 && (
          <div style={{ fontSize: px(11), opacity: 0.6 }}>{t("members", { count: ch.recipients.length + 1 })}</div>
        )}
      </div>
      <DmPinButton channel={ch} organize={organize} />
      {!organize && <CallBtn ch={ch} />}
    </Focusable>
  );
}

export function DMBrowser() {
  const fill = useFillHeight();
  const { channels, error } = useDmChannels<DMChannel>();

  return (
    <div>
      {error && <Notice tone="error">{error}</Notice>}
      {channels === null ? (
        <Notice>{t("loading")}</Notice>
      ) : channels.length === 0 ? (
        <Notice>{t("no_dms")}</Notice>
      ) : (
        <Focusable data-sc-dm-list flow-children="column" ref={fill.ref} style={{ maxHeight: fill.height, overflowY: "auto" }}>
          <DmSections channels={channels} render={(ch, organize) => <DMRow key={ch.id} ch={ch} organize={organize} />} />
        </Focusable>
      )}
    </div>
  );
}
