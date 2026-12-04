import { ConfirmModal, DialogButton, showModal } from "@decky/ui";
import { useState } from "react";
import { useSteamcordState } from "../../hooks/useSteamcordState";
import { FaDesktop, FaStop } from "react-icons/fa";
import { call } from "@decky/api";
import { t } from "../../i18n";
import { focusHalo, ACCENT, DANGER } from "../Styled";
import { useQamUi } from "../../qamUi";

const Btn = DialogButton as any;

// Le partage du son du jeu est un bouton À PART (il sert aussi sans Go Live) :
// l'arrêt du stream ne le coupe pas d'office, il DEMANDE. B / Annuler = garder,
// le choix qui ne change rien ; OK = arrêter le partage du son.
async function askKeepGameAudio() {
  try {
    const r = await call<[], { active: boolean }>("get_game_audio");
    if (!r?.active) return;
  } catch { return; }
  showModal(<ConfirmModal
    strTitle={t("golive_ga_title")}
    strDescription={t("golive_ga_text")}
    strOKButtonText={t("game_audio_stop")}
    strCancelButtonText={t("golive_ga_keep")}
    onOK={() => {
      call("stop_game_audio")
        .then(() => window.dispatchEvent(new Event("steamcord-game-audio-changed")))
        .catch(() => {});
    }}
  />);
}

export function GoLiveButton() {
  const state = useSteamcordState();
  // Focus géré nous-mêmes : le focus natif du DialogButton met un fond clair +
  // texte sombre → texte illisible/disparu. On force le texte blanc + un simple
  // halo (anneau blanc), fond inchangé.
  const [focused, setFocused] = useState(false);
  // Cooldown anti double-toggle (issue #12) : fermer puis rouvrir en <1s fait
  // se chevaucher teardown et nouvelle acquisition (session portail, venmic) —
  // bouton mort et session coincée chez un utilisateur Deck.
  //
  // Le délai est ASYMÉTRIQUE depuis le 01/09. Après un DÉMARRAGE, 2,5 s
  // suffisent : rien n'est en cours de démontage, et il faut pouvoir couper
  // vite. Après un ARRÊT c'est l'inverse — Chromium rend ses fds PipeWire,
  // le shim ses sessions ScreenCast et venmic s'arrête, le tout en plusieurs
  // secondes. Un enchaînement arrêt → relance à ~5 s a été mesuré en échec :
  // pw-dump coincé par le churn précédent, `Start` en 14 s au lieu de 30 ms,
  // budget du client dépassé, Go Live perdu. Mieux vaut un bouton grisé un peu
  // plus longtemps qu'un partage qui échoue silencieusement.
  const START_COOLDOWN_MS = 2500;
  const STOP_COOLDOWN_MS = 6000;
  const [coolingDown, setCoolingDown] = useState(false);

  // Seulement en vocal — channel_id et NON channel_name : un appel en MP
  // n’a pas de nom de salon, et Go Live disparaîssait de tous les appels
  // privés.
  if (!state?.vc?.channel_id) return null;

  const live = !!state?.me?.is_live;
  const { px } = useQamUi();

  return (
    <Btn aria-label={t(live ? "go_live_stop" : "go_live_start")} aria-pressed={live} noFocusRing
      disabled={coolingDown}
      onClick={() => {
        if (coolingDown) return;
        setCoolingDown(true);
        setTimeout(() => setCoolingDown(false),
                   live ? STOP_COOLDOWN_MS : START_COOLDOWN_MS);
        if (live) call("stop_go_live").then(askKeepGameAudio).catch(() => {});
        else call("go_live");
      }}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      onGamepadFocus={() => setFocused(true)}
      onGamepadBlur={() => setFocused(false)}
      style={{
        width: "100%", margin: 0, padding: `${px(8)}px 0`, minHeight: px(40),
        boxSizing: "border-box", overflow: "visible",
        display: "flex", alignItems: "center", justifyContent: "center", gap: px(8),
        fontSize: px(13), fontWeight: 600,
        color: "#fff", borderRadius: px(6),
        background: live ? DANGER : (focused ? "rgba(88,101,242,0.85)" : "rgba(88,101,242,0.35)"),
        opacity: coolingDown ? 0.5 : 1,
        ...focusHalo(live ? DANGER : ACCENT, focused),
      }}
    >
      {live ? <FaStop aria-hidden="true" /> : <FaDesktop aria-hidden="true" />}
      {live ? t("go_live_stop") : t("go_live_start")}
    </Btn>
  );
}
