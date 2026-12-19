// #141 : choisir plusieurs photos ou vidéos avant d'envoyer. Par défaut rien ne
// change (A envoie tout de suite) ; « Choisir plusieurs » passe les tuiles en
// mode sélection, dans l'ordre où elles sont cochées.
import { NavEntryPositionPreferences, Focusable } from "@decky/ui";
import { useState } from "react";
import { t } from "../i18n";
import { ACCENT } from "./Styled";
import { PagerBtn } from "./PagerBtn";

// Discord n'accepte pas plus de 10 fichiers par message.
export const MAX_PICKS = 10;

export function togglePick<T>(picks: T[], id: T): T[] {
  if (picks.includes(id)) return picks.filter((p) => p !== id);
  return picks.length >= MAX_PICKS ? picks : [...picks, id];
}

export function usePicks<T>() {
  const [several, setSeveral] = useState(false);
  const [picks, setPicks] = useState<T[]>([]);
  return {
    several, picks, setPicks,
    toggleMode: () => { setSeveral(!several); setPicks([]); },
    toggle: (id: T) => setPicks((p) => togglePick(p, id)),
  };
}

export function PickBar({ several, count, busy, onMode, onSend }: {
  several: boolean; count: number; busy: boolean; onMode: () => void; onSend: () => void;
}) {
  return (
    <Focusable flow-children="row" navEntryPreferPosition={NavEntryPositionPreferences.MAINTAIN_X} style={{ display: "flex", justifyContent: "center", gap: 8, marginBottom: 8 }}>
      <PagerBtn label={t(several ? "pick_cancel" : "pick_several")} disabled={busy} onClick={onMode} small />
      {several && <PagerBtn label={t("pick_send", { n: count })} disabled={busy || !count} onClick={onSend} small />}
    </Focusable>
  );
}

// Numéro d'ordre posé sur la tuile ; le cadre reste celui du focus.
export function PickBadge({ rank }: { rank: number }) {
  return (
    <div aria-hidden="true" style={{
      position: "absolute", top: 5, right: 5, width: 22, height: 22, borderRadius: "50%", boxSizing: "border-box",
      display: "flex", alignItems: "center", justifyContent: "center", fontSize: 12, fontWeight: 700, color: "#fff",
      lineHeight: 1, border: "2px solid #fff", background: rank ? ACCENT : "rgba(0,0,0,0.45)",
    }}>{rank || ""}</div>
  );
}
