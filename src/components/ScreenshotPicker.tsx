import { NavEntryPositionPreferences, Focusable, ModalRoot, showModal } from "@decky/ui";
import { call } from "@decky/api";
import { useEffect, useState } from "react";
import { t } from "../i18n";
import { Btn } from "./TextChat";
import { IcCamera } from "./Icons";
import { focusHalo, ACCENT, IconBtn } from "./Styled";
import { MAX_PICKS, PickBadge, PickBar, usePicks } from "./PickSeveral";

declare const SteamClient: any;

const ModalRootAny = ModalRoot as any;

interface Shot { strUrl: string; nAppID: number; hHandle: number; nCreated: number; }

function urlContentToDataUri(url: string) {
  return fetch(url)
    .then((response) => response.blob())
    .then(
      (blob) =>
        new Promise((resolve) => {
          const reader = new FileReader();
          reader.onload = function () { resolve(this.result); };
          reader.readAsDataURL(blob);
        })
    );
}

function ShotTile({ shot, busy, rank, onClick }: { shot: Shot; busy: boolean; rank?: number; onClick: () => void }) {
  const [focused, setFocused] = useState(false);
  return (
    <Btn aria-label={t("a11y_screenshot", { game: shot.nAppID })} noFocusRing
      disabled={busy}
      aria-pressed={rank === undefined ? undefined : rank > 0}
      onClick={onClick}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      onGamepadFocus={() => setFocused(true)}
      onGamepadBlur={() => setFocused(false)}
      style={{
        flex: "1 1 0", padding: 0, minHeight: 0, minWidth: 0, borderRadius: 6,
        overflow: "hidden", ...focusHalo(ACCENT, focused),
      }}
    >
      {rank !== undefined && <PickBadge rank={rank} />}
      <img alt=""
        src={"https://steamloopback.host/" + shot.strUrl}
        style={{ width: "100%", height: 90, objectFit: "cover", display: "block", opacity: busy ? 0.4 : 1 }}
      />
    </Btn>
  );
}

// Grille des captures récentes (tous jeux confondus, triées de la plus
// récente à la plus vieille) — clic → upload immédiat vers le salon/
// conversation cible puis fermeture. Même recette de grille que le soundboard
// (VoiceChatViews.tsx) : des rangées de N tuiles chacune dans un Focusable
// "horizontal", pas de valeur "grid" pour flow-children (jamais vue ailleurs
// dans ce codebase, pas sûr que ce soit supporté).
function ScreenshotPickerModal({ channelId, closeModal }: { channelId: string; closeModal?: () => void }) {
  const [shots, setShots] = useState<Shot[] | null>(null);
  const [busyHandle, setBusyHandle] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState("");
  const { several, picks, setPicks, toggleMode, toggle } = usePicks<number>();

  // #27 — on demandait `GetAllAppsLocalScreenshotsRange(0, 24)`. Mesuré sur le
  // client Steam : les bornes sont INCLUSIVES et la liste n'est PAS triée par
  // date. Elle est GROUPÉE PAR JEU (jeux du plus anciennement capturé au plus
  // récent), et décroissante À L'INTÉRIEUR de chaque jeu :
  //   [2362060 · 28/06] [10885342 · 03/07, 03/07] [1768466 · 08/07, 08/07, 08/07]
  // Un intervalle `0..24` rendait donc les 25 premières entrées de ce classement
  // par jeu — chez quelqu'un qui a plus de captures que ça, les jeux récents
  // tombaient entièrement hors de la fenêtre et sa dernière capture n'apparaissait
  // jamais. Prendre la QUEUE ne marche pas non plus (la plus récente peut être au
  // milieu). Seule solution correcte : tout récupérer, puis trier nous-mêmes.
  // Le coût est faible — l'API ne rend que des métadonnées (url, appid, handle,
  // date) ; seules les 24 vignettes affichées déclenchent un chargement d'image.
  const MAX = 24;
  useEffect(() => {
    const S = SteamClient.Screenshots;
    (async () => {
      let res: Shot[] = [];
      try {
        res = await S.GetAllAppsLocalScreenshots();
      } catch {
        // Client trop ancien pour la variante « tout » : on retombe sur un
        // intervalle large, quitte à rater les plus récentes, plutôt que rien.
        const c = await S.GetAllAppsLocalScreenshotsCount().catch(() => 0);
        res = c > 0 ? await S.GetAllAppsLocalScreenshotsRange(0, c - 1) : [];
      }
      setShots(
        (Array.isArray(res) ? res : []).slice()
          .sort((a, b) => b.nCreated - a.nCreated)
          .slice(0, MAX)
      );
    })().catch(() => setShots([]));
  }, []);

  const pick = async (shot: Shot) => {
    if (busyHandle !== null) return;
    setBusyHandle(shot.hHandle);
    try {
      const data = await urlContentToDataUri("https://steamloopback.host/" + shot.strUrl);
      await call("post_screenshot", channelId, data);
      closeModal?.();
    } catch (e) {
      setError(String(e));
      setBusyHandle(null);
    }
  };

  // Une photo à la fois vers Discord (la websocket sert aussi la voix), puis UN
  // message qui les réunit. Si certaines échouent, les autres partent quand même
  // et seules celles-là restent cochées.
  const sendPicks = async () => {
    setBusyHandle(-1);
    setError(null);
    const files: any[] = [];
    let failed: number[] = [];
    for (const [i, handle] of picks.entries()) {
      setStatus(t("pick_sending", { i: i + 1, n: picks.length }));
      const shot = shots?.find((s) => s.hHandle === handle);
      let file: any = null;
      try {
        if (shot) file = await call("upload_screenshot", channelId,
          await urlContentToDataUri("https://steamloopback.host/" + shot.strUrl));
      } catch { file = null; }
      if (file) files.push(file); else failed.push(handle);
    }
    let ok = false;
    try { ok = files.length > 0 && !!(await call<[string, any[]], boolean>("post_files", channelId, files)); } catch { ok = false; }
    if (ok && !failed.length) { closeModal?.(); return; }
    if (!ok) failed = picks;
    setPicks(failed);
    setStatus("");
    setError(t("pick_failed", { n: failed.length }));
    setBusyHandle(null);
  };

  const ROW = 4;
  const rows: Shot[][] = [];
  if (shots) for (let i = 0; i < shots.length; i += ROW) rows.push(shots.slice(i, i + ROW));

  return (
    <ModalRootAny
      closeModal={closeModal}
      onCancel={() => closeModal?.()}
      onCancelActionDescription={t("video_exit_fullscreen")}
      bAllowFullSize
    >
      <div style={{ maxWidth: 720, margin: "0 auto", width: "100%" }}>
        <div style={{
          fontSize: 16, fontWeight: 600, textAlign: "center", marginBottom: 10,
          padding: "8px 12px", borderRadius: 8, background: "rgba(255,255,255,0.06)",
        }}>{t("select_screenshot")}</div>

        {shots === null && <div style={{ opacity: 0.6, fontSize: 13, textAlign: "center", padding: 12 }}>{t("loading")}</div>}
        {shots !== null && shots.length === 0 && <div style={{ opacity: 0.5, fontSize: 13, textAlign: "center", padding: 12 }}>{t("no_screenshots")}</div>}
        {error && <div style={{ color: "#ff6b6b", fontSize: 12, textAlign: "center", marginBottom: 6 }}>{error}</div>}
        {status && <div style={{ fontSize: 12, opacity: 0.85, textAlign: "center", marginBottom: 6 }}>{status}</div>}
        {shots && shots.length > 1 && (
          <PickBar several={several} count={picks.length} busy={busyHandle !== null} onMode={toggleMode} onSend={sendPicks} />
        )}

        <div style={{ display: "flex", flexDirection: "column", gap: 6, maxHeight: "62vh", overflowY: "auto" }}>
          {rows.map((row, i) => (
            <Focusable key={i} flow-children="row" navEntryPreferPosition={NavEntryPositionPreferences.MAINTAIN_X} style={{ display: "flex", gap: 6 }}>
              {row.map((s) => (
                <ShotTile key={s.hHandle} shot={s}
                  busy={busyHandle !== null || (several && picks.length >= MAX_PICKS && !picks.includes(s.hHandle))}
                  rank={several ? picks.indexOf(s.hHandle) + 1 : undefined}
                  onClick={() => several ? toggle(s.hHandle) : pick(s)} />
              ))}
              {row.length < ROW && Array.from({ length: ROW - row.length }).map((_, j) => (
                <div key={"pad" + j} style={{ flex: "1 1 0" }} />
              ))}
            </Focusable>
          ))}
        </div>
      </div>
    </ModalRootAny>
  );
}

// Bouton compact (icône seule) à poser à côté d'Envoyer — retour user #20 :
// pas le gros bloc d'avant (titre + grande vignette + ligne cible), juste un
// déclencheur qui ouvre le sélecteur.
export function ScreenshotPickerButton({ channelId }: { channelId: string }) {
  return (
    <IconBtn
      onClick={() => showModal(<ScreenshotPickerModal channelId={channelId} />)}
      title={t("share_screenshot")}
    >
      <IcCamera />
    </IconBtn>
  );
}
