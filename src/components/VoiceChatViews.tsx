import { StreamMuteButton } from "./StreamMuteButton";
import { useVideoModalLifetime } from "../videoModalLifetime";
import { HostFeature } from "../host";
import { VideoVisibility } from "../videoVisibility";
import { addEventListener, call, removeEventListener } from "@decky/api";
import { memo, ReactNode, useCallback, useEffect, useMemo, useState } from "react";
import { useSteamcordState } from "../hooks/useSteamcordState";
import { t } from "../i18n";
import { FaDiscord, FaSteam } from "react-icons/fa";
import {
  IcCameraVideo, IcController, IcFilm, IcMic, IcMicMute, IcMicMuteFill,
  IcMonitor, IcSoundboard, IcSpeaker, IcSpeakerMuteFill,
} from "./Icons";
import { NavEntryPositionPreferences, SliderField, DialogButton, Focusable, ModalRoot, showModal } from "@decky/ui";
import { Dropdown, Note, SliderField as KitSlider, ToggleField } from "./Kit";
import { watchVideo, stopVideo, isWatching, getStream, getTrackKind, subscribe } from "../videoRelay";
import { isScreenCamOn, subscribeScreenCam, startSelfPreview } from "../screenCam";
import {
  focusHalo, ACCENT, DANGER, ONLINE, ActionCard, VIDEO_FULL_BLEED, videoFullscreenMarkerRef,
  Card, CollapseBody, CollapseHeader, InlineBtn, Notice, Pill, SectionLabel, hexA,
  useSliderClipFix,
} from "./Styled";
import { useQamUi } from "../qamUi";
import { VideoGridModal } from "./VideoGridFullscreen";

// Réagit à l'arrivée du flux vidéo relayé (Vesktop→QAM) pour cet utilisateur.
function useRemoteVideo(userId: string) {
  const [, force] = useState(0);
  useEffect(() => subscribe(() => force((n) => n + 1)), []);
  return { stream: getStream(userId), watching: isWatching(userId) };
}

// Tuile vidéo : on branche le MediaStream reçu sur l'élément <video>. Muet : le son
// de l'appel est déjà audible via la sortie de Vesktop (on ne relaie que la vidéo).
function VideoTile({ stream }: { stream: MediaStream }) {
  const ref = useCallback((el: HTMLVideoElement | null) => {
    if (el && el.srcObject !== stream) {
      el.srcObject = stream;
      (el as any).play?.().catch(() => {});
    }
  }, [stream]);
  return (
    <video
      ref={ref}
      autoPlay
      muted
      playsInline
      style={{ width: "100%", borderRadius: 6, marginTop: 6, background: "#000", display: "block" }}
    />
  );
}

// Libellé humain d'une piste selon son kind (transmis par le client dans la meta
// de l'offre : écran vs caméra — issue #8, on n'affiche plus de tuiles anonymes).
const trackLabel = (kind: string) =>
  kind === "screen" ? <><IcMonitor /> {t("video_kind_screen")}</>
    : kind === "camera" ? <><IcCameraVideo /> {t("video_kind_camera")}</> : <IcFilm />;

// Une tuile par PISTE vidéo : un participant peut diffuser ÉCRAN + CAMÉRA en même
// temps (2 pistes dans le même MediaStream) → on les affiche séparément (un <video>
// ne joue qu'une piste), chacune avec son libellé et SON bouton plein écran
// (retour David #8 : « choose between the screen and camera to fullscreen, not
// both »). Stream stable par piste pour ne pas re-brancher à chaque rendu.
function SingleTrackTile({ userId, track, onFullscreen }:
  { userId: string; track: MediaStreamTrack; onFullscreen: () => void }) {
  const ms = useMemo(() => new MediaStream([track]), [track]);
  const { px } = useQamUi();
  return (
    <div>
      <VideoTile stream={ms} />
      <div style={{ marginTop: px(3) }}>
        <InlineBtn onClick={onFullscreen}>
          <>⛶ {trackLabel(getTrackKind(userId, track.id))}</>
        </InlineBtn>
      </div>
    </div>
  );
}
function MultiVideoTiles({ userId, stream, onFullscreen }:
  { userId: string; stream: MediaStream; onFullscreen: (trackId: string) => void }) {
  const tracks = stream.getVideoTracks();
  return (
    <>
      {tracks.map((trk) => (
        <SingleTrackTile key={trk.id} userId={userId} track={trk} onFullscreen={() => onFullscreen(trk.id)} />
      ))}
    </>
  );
}

const ModalRootAny = ModalRoot as any;

// Plein écran : UNE SEULE piste (choisie par sa tuile), dans une VRAIE modale
// Steam (showModal/ModalRoot — même mécanisme que les menus SkullKey). Un
// overlay position:fixed ne sort JAMAIS du panneau QAM : gamescope ne composite
// que la bande de droite (vérifié par capture CEF vs écran réel — la page se
// croyait plein écran, le user voyait une tranche). La modale, elle, est rendue
// par Steam par-dessus tout l'écran, et le bouton B la ferme nativement
// (onCancel) — exactement la maquette « window popup » de David (#8).
export function FullscreenVideoModal({ track, label, userId, closeModal }:
  { track: MediaStreamTrack; label: ReactNode; userId?: string; closeModal?: () => void }) {
  const ms = useMemo(() => new MediaStream([track]), [track]);
  const kind = useMemo(() => userId ? getTrackKind(userId, track.id) : "video", [userId, track]);
  useVideoModalLifetime({ track, userId, kind, closeModal });
  const ref = useCallback((el: HTMLVideoElement | null) => {
    if (el && el.srcObject !== ms) { el.srcObject = ms; (el as any).play?.().catch(() => {}); }
  }, [ms]);
  // Vrai plein écran : déborde du cadre ~573px du dialog + chrome bleu/gris
  // effacé (cf. Styled.tsx — retour user : « pas en plein écran, pas beau le
  // fond », mêmes deux défauts que la grille multi-POV).
  return (
    <ModalRootAny
      closeModal={closeModal}
      onCancel={() => closeModal?.()}
      onCancelActionDescription={t("video_exit_fullscreen")}
      bAllowFullSize
    >
      <VideoVisibility inFront users={userId ? [userId] : []} />
      <div style={{ background: "#000", ...VIDEO_FULL_BLEED }}>
        <div ref={videoFullscreenMarkerRef} style={{ display: "none" }} />
        <div style={{
          fontSize: 14, fontWeight: 600, padding: "6px 12px", borderRadius: 8,
          background: "rgba(0,0,0,0.55)", display: "flex", alignItems: "center", gap: 6,
          position: "absolute", top: 8, left: 8, zIndex: 1, pointerEvents: "none",
        }}>{label}</div>
        <video
          ref={ref}
          autoPlay muted playsInline
          style={{ width: "100%", height: "100%", objectFit: "contain", background: "#000", display: "block" }}
        />
      </div>
    </ModalRootAny>
  );
}

const SliderFieldAny = SliderField as any;
const Btn = DialogButton as any;

// Aperçu LOCAL de mon propre partage d'écran (mode jeu). On lit la caméra
// virtuelle "Steamcord Screen" (/dev/video42). Le feeder GStreamer met quelques
// secondes à créer/alimenter le device → on réessaie jusqu'à obtenir un flux.
function SelfPreviewTile() {
  const [stream, setStream] = useState<MediaStream | null>(null);
  // Aperçu de secours : le CEF de Steam refuse getUserMedia sur la caméra
  // virtuelle en gamescope (vu 02/07 : pipeline OK mais préviz « give up »).
  // Le feeder écrit un instantané JPEG toutes les 2s → on le polle au backend.
  const [snap, setSnap] = useState("");
  const [feederUp, setFeederUp] = useState<boolean | null>(null);
  // Après ~16s (8 essais à 2s) sans device NI instantané, c'est qu'on n'est
  // PAS en vraie session gamescope (le feeder ne crée jamais /dev/video42) →
  // on le DIT clairement au lieu d'un « démarrage… » silencieux à l'infini.
  const [giveUp, setGiveUp] = useState(false);
  useEffect(() => {
    let alive = true;
    let timer: any;
    let tries = 0;
    const tryOpen = async () => {
      const s = await startSelfPreview();
      if (!alive) return;
      if (s) { setStream(s); return; }
      tries += 1;
      if (tries >= 8) setGiveUp(true);
      timer = setTimeout(tryOpen, 2000); // device pas encore prêt
    };
    tryOpen();
    const poll = setInterval(async () => {
      try {
        const r = await call<[], { running: boolean; jpg: string }>("get_camera_preview");
        if (!alive) return;
        setFeederUp(r.running);
        if (r.jpg) setSnap(r.jpg);
      } catch (_) { /* backend pas prêt : on retentera */ }
    }, 2000);
    return () => { alive = false; if (timer) clearTimeout(timer); clearInterval(poll); };
  }, []);

  if (stream) return <VideoTile stream={stream} />;
  if (snap) {
    return (
      <img alt=""
        src={"data:image/jpeg;base64," + snap}
        style={{ width: "100%", borderRadius: 6, marginTop: 6, display: "block" }}
      />
    );
  }
  if (giveUp && feederUp === false) return <Notice tone="warn">{t("self_preview_nogamemode")}</Notice>;
  return <Notice>{t("self_preview_wait")}</Notice>;
}

// L'aperçu du Go Live avait été RETIRÉ le 01/09/2026, le temps de comprendre
// ce qui figeait le partage. Les deux façons de le produire n'ont PAS le même
// coût, et c'est tout l'objet de ce drapeau :
//   ⛔ un 2e `pipewiresrc` sur le node gamescope empêche le recyclage des
//      tampons et FIGE le partage chez les spectateurs (mesuré : 880
//      « out of buffers » / 15 s avec, 0 sans) — c'était la cause de #42.
//      Ce chemin est mort, ne pas y revenir ;
//   ✅ une capture `gamescopectl` ne touche PAS au pool de tampons. Coût
//      mesuré le 06/09 sur BC-250 : 434 ms et 0,23 cœur·s pour gamescope,
//      puis 728 ms et ~0,34 cœur·s d'ffmpeg — soit ~0,57 cœur·s pour UNE
//      vignette. C'est abordable en ponctuel, et ruineux en boucle : d'où la
//      capture ponctuelle, jamais pendant un jeu ni hors du QAM.
const GOLIVE_PREVIEW_ENABLED = true;

// gamescopectl + ffmpeg coûtent environ 0,57 cœur·s par vignette. Une image
// toutes les cinq secondes est acceptable quand on la REGARDE, et gaspillée
// sinon — c'est tout le critère.
//
// `document.visibilityState` suffit, et c'est mesuré : dans le contexte du QAM
// (cible CDP « QuickAccess_uid2 ») il vaut "hidden" dès que le panneau est
// fermé, y compris pendant une partie. Une condition supplémentaire sur
// `Router.MainRunningApp` a été essayée puis RETIRÉE : elle bloquait le
// rafraîchissement dès qu'un jeu tournait, même panneau ouvert et vignette à
// l'écran — c'est-à-dire exactement le moment où l'on consulte l'aperçu de son
// propre Go Live.
function canCaptureGoLivePreview() {
  if (typeof document === "undefined") return true;
  return document.visibilityState === "visible";
}

// Aperçu LOCAL de mon Go Live NATIF (portail). La capture vit dans le Chromium
// de Vesktop → aucun flux accessible d'ici.
//
// ⚠️ C'est un INSTANTANÉ, pas un direct, et c'est délibéré : brancher un 2e
// consommateur PipeWire sur le node gamescope empêchait le recyclage des
// tampons et FIGEAIT le partage chez les spectateurs (mesuré le 01/09 :
// 880 « out of buffers » / 15 s avec, 0 sans). Le backend prend donc une seule
// capture `gamescopectl` au montage de la tuile, puis toutes les cinq secondes
// uniquement tant que le QAM est visible et qu'aucun jeu ne tourne.
function GoLivePreviewTile() {
  const [snap, setSnap] = useState("");
  // Diagnostic honnête (issue #12 : « Starting Preview… » éternel sur SteamOS) :
  // si le backend dit qu'il ne PEUT PAS capturer (gamescopectl/ffmpeg absents),
  // on affiche le hint structuré {code, cmd} comme le bouton caméra.
  const [hint, setHint] = useState<{ code?: string; cmd?: string } | null>(null);
  const [giveUp, setGiveUp] = useState(false);
  const [busy, setBusy] = useState(false);
  const [tick, setTick] = useState(0);
  const [captureAllowed, setCaptureAllowed] = useState(canCaptureGoLivePreview);
  useEffect(() => {
    const sync = () => setCaptureAllowed((current) => {
      const next = canCaptureGoLivePreview();
      return current === next ? current : next;
    });
    sync();
    const timer = setInterval(sync, 5000);
    document.addEventListener("visibilitychange", sync);
    return () => { clearInterval(timer); document.removeEventListener("visibilitychange", sync); };
  }, []);
  useEffect(() => {
    if (!captureAllowed) return;
    let alive = true;
    let polls = 0;
    call<[], { ok: boolean; code?: string; cmd?: string }>("start_golive_preview")
      .then((r) => { if (alive && r && r.ok === false) setHint(r); })
      .catch(() => {});
    // On ne polle QUE jusqu'à obtenir l'image : une fois figée, plus rien à
    // demander (l'ancien poll 1/s tournait pour toute la durée du partage).
    const poll = setInterval(async () => {
      try {
        const r = await call<[], { jpg: string; pending: boolean }>("get_golive_preview");
        if (!alive) return;
        if (r.jpg) { setSnap(r.jpg); setBusy(false); clearInterval(poll); return; }
        if (!r.pending && ++polls >= 12) { setGiveUp(true); setBusy(false); clearInterval(poll); }
      } catch (_) { /* backend pas prêt : on retentera */ }
    }, 1000);
    return () => { alive = false; clearInterval(poll); call("stop_golive_preview").catch(() => {}); };
  }, [tick, captureAllowed]);
  const refresh = useCallback((quiet = false) => {
    if (!captureAllowed) return;
    if (!quiet) {
      setBusy(true);
      setSnap("");
    }
    setGiveUp(false);
    call("refresh_golive_preview")
      .catch(() => {})
      .finally(() => setTick((n) => n + 1));  // relance le poll ci-dessus
  }, [captureAllowed]);
  useEffect(() => {
    if (!captureAllowed) return;
    const timer = setInterval(() => refresh(true), 5000);
    return () => clearInterval(timer);
  }, [captureAllowed, refresh]);
  if (snap) {
    return (
      <div style={{ marginTop: 6 }}>
        <img alt="" src={"data:image/jpeg;base64," + snap}
             style={{ width: "100%", borderRadius: 6, display: "block" }} />
        <div style={{ marginTop: 4 }}>
          <InlineBtn disabled={busy} onClick={refresh}>
            {busy ? t("self_preview_refreshing") : t("self_preview_refresh")}
          </InlineBtn>
        </div>
      </div>
    );
  }
  if (hint) {
    const msg = hint.code ? t("hint_" + hint.code) : "";
    return (
      <Notice tone="warn">
        {msg && msg !== "hint_" + hint.code ? msg : t("self_preview_failed")}
        {hint.cmd && (
          <code style={{ display: "block", marginTop: 4, userSelect: "text", wordBreak: "break-all" }}>
            {hint.cmd}
          </code>
        )}
      </Notice>
    );
  }
  if (giveUp) return <Notice tone="warn">{t("self_preview_failed")}</Notice>;
  return <Notice>{t("self_preview_wait")}</Notice>;
}

// Réagit aux changements d'état du partage d'écran (on/off).
function useScreenCam() {
  const [, force] = useState(0);
  useEffect(() => subscribeScreenCam(() => force((n) => n + 1)), []);
  return isScreenCamOn();
}

export function VoiceChatChannel() {
  const state = useSteamcordState();
  if (!state?.vc) return <div />;
  // Un appel en MP n'a ni salon ni serveur : les deux champs sont nuls. Comme
  // chacun retombait sur le MÊME libellé, l'en-tête affichait « Message privé
  // Message privé ». Le titre reste ce libellé, et la ligne secondaire dit
  // plutôt AVEC QUI on est — la seule information utile à cet endroit.
  const inGuild = !!state.vc.guild_name;
  const others = (state.vc.users || [])
    .filter((u: any) => u && u.id !== state.me?.id)
    .map((u: any) => u.shown_name || u.username)
    .filter(Boolean);
  const subtitle = inGuild
    ? state.vc.guild_name
    : others.length === 1 ? others[0]
    : others.length > 1 ? others.slice(0, 3).join(", ") + (others.length > 3 ? "…" : "")
    : "";
  return (
    <div style={{ minWidth: 0 }}>
      <div style={{ fontSize: "1.05em", fontWeight: 700, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{state.vc.channel_name || t("private_message")}</div>
      {subtitle && (
        <div style={{ fontSize: "0.85em", fontWeight: 400, opacity: 0.65, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{subtitle}</div>
      )}
    </div>
  );
}

interface SoundboardSound { id: string; name: string; emoji: string | null; }
interface SoundboardGuildSounds { guildId: string; guildName: string; sounds: SoundboardSound[]; }
interface SoundboardData { default: SoundboardSound[]; guild: SoundboardGuildSounds | null; everywhere: SoundboardGuildSounds[]; }

// `useSteamcordState()` republie un OBJET NEUF à CHAQUE event "state" — et le
// backend en émet un à chaque flicker de is_speaking, en rafale pendant
// qu'une personne parle. Un composant qui l'appelle directement re-render
// donc des dizaines de fois par seconde en plein appel. Prouvé au CDP
// (MutationObserver sur le QAM live) : ce chahut fait retirer-réinsérer le
// nœud DOM de la tuile son actuellement focus manette → la GamepadUI perd la
// référence et le focus visuel disparaît tant qu'on ne rebouge pas le stick.
// Ce hook ne fait re-render l'appelant QUE quand on entre/sort réellement
// d'un appel (le booléen change), jamais sur un simple flicker vocal.
function useInCall(): boolean {
  const [inCall, setInCall] = useState(false);
  useEffect(() => {
    let alive = true;
    const apply = (s: any) => {
      const next = !!s?.vc;
      if (alive) setInCall((prev) => (prev === next ? prev : next));
    };
    call("get_state").then(apply);
    addEventListener("state", apply);
    return () => { alive = false; removeEventListener("state", apply); };
  }, []);
  return inCall;
}

// Puce individuelle : icône au-dessus du nom (comme les tuiles du soundboard
// Discord natif), focus/couleur autogérés (mêmes codes que CardBtn/IconBtn de
// Styled.tsx) pour rester dans le même langage visuel que le reste du plugin.
function SoundTile({ sound, playing, onClick }: { sound: SoundboardSound; playing: boolean; onClick: () => void }) {
  const [focused, setFocused] = useState(false);
  const { px } = useQamUi();
  return (
    <Btn noFocusRing
      // PAS de `disabled` : un DialogButton désactivé sort de la navigation
      // manette, donc le focus doit sauter ailleurs dès qu'on joue un son —
      // visible et désagréable. On bloque juste le double-déclenchement dans
      // le handler, le bouton reste focusable/à sa place tout du long.
      onClick={() => { if (!playing) onClick(); }}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      onGamepadFocus={() => setFocused(true)}
      onGamepadBlur={() => setFocused(false)}
      style={{
        flex: "1 1 0", minWidth: 0, margin: 0, padding: `${px(6)}px ${px(4)}px`, minHeight: px(46),
        boxSizing: "border-box", borderRadius: px(8), overflow: "visible",
        display: "flex", flexDirection: "column", alignItems: "center", gap: px(2),
        color: "#fff", fontSize: px(10), lineHeight: 1.2,
        background: playing ? ACCENT : "rgba(255,255,255,0.06)",
        opacity: playing ? 0.75 : 1,
        ...focusHalo(ACCENT, focused),
      }}
    >
      <span aria-hidden="true" style={{ fontSize: px(16) }}>{sound.emoji || "🔊"}</span>
      <span style={{ maxWidth: "100%", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
        {sound.name}
      </span>
    </Btn>
  );
}

// Sons par défaut + serveur courant + (Nitro) tous les autres serveurs rejoints.
// Uniquement parcourir/jouer — pas de gestion des sons (upload/édition), hors
// périmètre de Steamcord (utilisation, pas administration de serveur).
// memo() : index.tsx (le parent) re-render à CHAQUE event "state" (rafale
// pendant qu'on parle, cf useInCall ci-dessus). Sans memo, React ré-exécute
// quand même le corps de SoundboardPanel à chaque fois que son parent
// re-render, même si son propre useInCall() ne change pas — et recréer à
// chaque passage les closures onClick/onFocus des tuiles suffit à faire
// perdre le focus manette (le Focusable de Steam ré-enregistre son nœud DOM
// dès que ces props changent d'identité). SoundboardPanel n'a pas de props →
// memo bloque tout re-render déclenché par le parent, seul l'état interne
// (open/data/playingId/useInCall) peut encore le faire re-render.
export const SoundboardPanel = memo(function SoundboardPanel() {
  const inCall = useInCall();
  const [open, setOpen] = useState(false);
  const [data, setData] = useState<SoundboardData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [playingId, setPlayingId] = useState<string | null>(null);

  const toggle = () => {
    const next = !open;
    setOpen(next);
    if (next && !data && !loading) {
      setLoading(true);
      setError(null);
      call<[], SoundboardData>("get_soundboard_sounds")
        .then((res) => setData(res))
        .catch(() => setError(t("soundboard_error")))
        .finally(() => setLoading(false));
    }
  };

  const play = (soundId: string, sourceGuildId: string | null) => {
    setPlayingId(soundId);
    call<[string, string | null], any>("play_soundboard_sound", soundId, sourceGuildId)
      .catch(() => {})
      .finally(() => setTimeout(() => setPlayingId((p) => (p === soundId ? null : p)), 400));
  };

  if (!inCall) return null;

  // Rangées de 3 puces dans un Focusable "horizontal" chacune (même recette que
  // les onglets Vocal/Textuel de index.tsx) : un DialogButton nu dans un <div>
  // flex ignore la largeur qu'on lui donne et reprend 100 % → empilement plein
  // largeur au lieu d'une grille. Le Focusable est ce qui fait respecter le
  // flex aux boutons enfants, ET donne au D-pad une navigation gauche/droite
  // correcte à l'intérieur de la rangée.
  const Grid = ({ sounds, guildId }: { sounds: SoundboardSound[]; guildId: string | null }) => {
    const rows: SoundboardSound[][] = [];
    for (let i = 0; i < sounds.length; i += 3) rows.push(sounds.slice(i, i + 3));
    return (
      <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
        {rows.map((row, i) => (
          <Focusable key={i} flow-children="row" navEntryPreferPosition={NavEntryPositionPreferences.MAINTAIN_X} style={{ display: "flex", gap: 4 }}>
            {row.map((s) => (
              <SoundTile key={s.id} sound={s} playing={playingId === s.id} onClick={() => play(s.id, guildId)} />
            ))}
            {/* Puces fantômes pour que la dernière rangée incomplète garde la
                même largeur de tuile que les rangées pleines. */}
            {row.length < 3 && Array.from({ length: 3 - row.length }).map((_, j) => (
              <div key={"pad" + j} style={{ flex: "1 1 0" }} />
            ))}
          </Focusable>
        ))}
      </div>
    );
  };

  const isEmpty = !!data && data.default.length === 0 && !data.guild?.sounds.length && data.everywhere.length === 0;

  return (
    // Même retrait que « Overlays en jeu » : sans lui, le halo de sélection
    // débordait de la colonne dans la vue agrandie (30/09).
    <div style={{ padding: "0 0 6px", boxSizing: "border-box", width: "100%" }}>
      <CollapseHeader open={open} icon={<IcSoundboard />} onClick={toggle}>
        {t("soundboard_title")}
      </CollapseHeader>
      {open && (
        <CollapseBody>
          {loading && <Notice>{t("loading")}</Notice>}
          {error && <Notice tone="error">{error}</Notice>}
          {isEmpty && <Notice>{t("soundboard_empty")}</Notice>}
          {data && data.default.length > 0 && <Grid sounds={data.default} guildId={null} />}
          {data?.guild && data.guild.sounds.length > 0 && (
            <div>
              <SectionLabel>{data.guild.guildName}</SectionLabel>
              <Grid sounds={data.guild.sounds} guildId={null} />
            </div>
          )}
          {data?.everywhere.map((g) => (
            <div key={g.guildId}>
              <SectionLabel>{g.guildName}</SectionLabel>
              <Grid sounds={g.sounds} guildId={g.guildId} />
            </div>
          ))}
        </CollapseBody>
      )}
    </div>
  );
});

function UserRow({ user, isSelf }: { user: any; isSelf?: boolean }) {
  const [volume, setVolume] = useState<number>(100);
  // Mute LOCAL : on ne l'entend plus, de NOTRE côté seulement (lui ne le sait pas).
  const [localMuted, setLocalMuted] = useState<boolean>(false);
  // Vidéo relayée (Go Live/cam) de ce participant, affichée dans son bloc.
  const { stream: remoteVideo, watching } = useRemoteVideo(user.id);
  // La personne a tout coupé (plus ni Go Live ni caméra) pendant qu'on regardait
  // → arrêter le relais et jeter les tuiles, sinon elles restaient figées dans
  // le QAM (observé au test user). Re-cliquer Voir relancera tout proprement.
  useEffect(() => {
    if (watching && !user?.is_live && !user?.is_video) stopVideo(user.id);
  }, [watching, user?.is_live, user?.is_video, user.id]);

  const speaking = user?.is_speaking;
  const muted = user?.is_muted;
  const deafened = user?.is_deafened;
  // Mon propre partage d'écran (mode jeu) actif → aperçu local sous mon pseudo.
  const screenCamOn = useScreenCam();

  // État du mute local : on POLL la vérité moteur (Discord) en continu plutôt que
  // de lire une seule fois au montage. Sinon l'UI restait bloquée sur « Muet »
  // (lu pendant qu'elle l'était) alors que le moteur était démuté → auto-correction.
  useEffect(() => {
    if (isSelf) return;
    let alive = true;
    const read = () =>
      call<[string], boolean>("get_local_mute", user.id)
        .then((r) => { if (alive) setLocalMuted(!!r); })
        .catch(() => {});
    read();
    const iv = setInterval(read, 1500);
    return () => { alive = false; clearInterval(iv); };
  }, [user.id, isSelf]);

  // Volume du STREAM (audio du Go Live) — indépendant du volume de la voix (micro).
  const [streamVol, setStreamVol] = useState<number>(100);

  // Volumes : relire la vérité moteur au montage — sinon les sliders retombaient
  // à 100 % à chaque réouverture du QAM alors que le moteur gardait p. ex. 150 %
  // (issue #5). Le volume ne change que via ces sliders → une lecture suffit.
  useEffect(() => {
    let alive = true;
    call<[string, string], number>("get_user_volume", user.id, "default")
      .then((v) => { if (alive && typeof v === "number") setVolume(Math.round(v)); })
      .catch(() => {});
    call<[string, string], number>("get_user_volume", user.id, "stream")
      .then((v) => { if (alive && typeof v === "number") setStreamVol(Math.round(v)); })
      .catch(() => {});
    return () => { alive = false; };
  }, [user.id]);

  const onVolumeChange = async (val: number) => {
    setVolume(val);
    await call("set_user_volume", user.id, val, "default");
  };

  const onStreamVolumeChange = async (val: number) => {
    setStreamVol(val);
    await call("set_user_volume", user.id, val, "stream");
  };

  // Volume BROADCAST de MON Go Live = ce que les SPECTATEURS entendent, réglé
  // côté PipeWire (source venmic vencord-screen-share). Indispensable car le
  // moteur Discord IGNORE le volume « stream » sur son propre id (on n'entend
  // pas son propre live) : l'ancien slider self ne faisait rien et retombait
  // au défaut moteur (18 d'amplitude) à chaque réouverture du QAM.
  const [bcastVol, setBcastVol] = useState<number>(100);
  useEffect(() => {
    if (!(isSelf && user?.is_live)) return;
    let alive = true;
    call<[], number | null>("get_stream_volume")
      .then((v) => { if (alive && typeof v === "number") setBcastVol(Math.min(100, Math.round(v))); })
      .catch(() => {});
    return () => { alive = false; };
  }, [isSelf, user?.is_live]);

  const onBcastVolumeChange = async (val: number) => {
    setBcastVol(val);
    await call("set_stream_volume", val);
  };

  const toggleLocalMute = async () => {
    // SET idempotent (≠ toggle aveugle) : on fixe l'état VOULU. Optimiste pour la
    // réactivité ; le poll ci-dessus réconcilie ensuite avec le moteur (jamais de
    // revert aveugle en cas d'erreur réseau → plus de « ça reste muet »).
    const target = !localMuted;
    setLocalMuted(target);
    try { await call<[string, boolean], boolean>("set_local_mute", user.id, target); } catch {}
  };

  const { px } = useQamUi();
  const av = px(32);
  // Le bloc d'un participant est une Card comme les autres surfaces du plugin
  // (#45) : même arrondi, même liseré. Il se teinte de vert PENDANT la prise de
  // parole — le halo de l'avatar disait déjà qui parle, la carte le dit sans
  // qu'on ait à viser l'avatar sur un écran de télé.
  return (
    <li style={{ listStyle: "none", marginBottom: px(6), width: "100%", maxWidth: "100%" }}>
    <Card tint={ONLINE} active={!!speaking} style={{ padding: `${px(8)}px 0` }}>
      <div style={{ display: "flex", alignItems: "center", gap: px(8), padding: `0 ${px(8)}px` }}>
        <div style={{ position: "relative", flexShrink: 0, width: av, height: av }}>
          <img alt=""
            src={user?.avatar
              ? `https://cdn.discordapp.com/avatars/${user.id}/${user.avatar}.webp?size=64`
              : `https://cdn.discordapp.com/embed/avatars/0.png`}
            width={av} height={av}
            style={{
              borderRadius: "50%",
              display: "block",
              objectFit: "cover",
              // Native-Discord-style glowing halo while speaking
              boxShadow: speaking
                ? "0 0 0 2px #23a55a, 0 0 10px 3px rgba(35,165,90,0.75)"
                : "0 0 0 2px transparent",
              transition: "box-shadow 0.08s ease-out",
            }}
          />
          {(muted || deafened) && (
            <div style={{
              position: "absolute", bottom: -1, right: -1,
              background: "#ed4245", borderRadius: "50%",
              width: px(14), height: px(14),
              display: "flex", alignItems: "center", justifyContent: "center",
              fontSize: px(9), lineHeight: 1
            }}>
              {deafened ? <IcSpeakerMuteFill color="#fff" size={px(9)} /> : <IcMicMuteFill color="#fff" size={px(9)} />}
            </div>
          )}
        </div>
        <span style={{ flex: 1, fontSize: px(13), fontWeight: 600, color: "#fff", opacity: muted ? 0.6 : 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
          {user?.shown_name || user?.username}
        </span>
        {user?.is_live && <Pill color={DANGER}>LIVE</Pill>}
        {/* Toujours monté (jamais ajouté/retiré du DOM) : la pastille "en train
            de parler" ne fait que changer d'opacité. Un ajout/retrait de nœud
            ici, dans une rangée qui bouge à CHAQUE prise de parole, faisait
            perdre le focus manette du panneau entier (même bug de fond que le
            "scroll suit le focus" de la GamepadUI, déjà vu sur TextChat #17) —
            garder une géométrie fixe évite le reflow qui le déclenche. */}
        <div style={{
          width: px(8), height: px(8), borderRadius: "50%", background: ONLINE, flexShrink: 0,
          boxShadow: `0 0 ${px(6)}px 1px ${hexA(ONLINE, 0.8)}`,
          opacity: speaking ? 1 : 0,
          transition: "opacity 0.08s ease-out",
        }} />
      </div>
      <HostFeature name="stream_preview">
      {/* Aperçu de MON partage d'écran (mode jeu), juste sous mon pseudo, pour
          voir ce que les autres voient. */}
      {isSelf && screenCamOn && (
        <div style={{ padding: `${px(4)}px ${px(8)}px 0` }}>
          <SectionLabel><IcController /> {t("self_preview_label")}</SectionLabel>
          <SelfPreviewTile />
        </div>
      )}
      {/* Aperçu de MON Go Live natif (portail) — même idée, snapshots backend.
          Pas quand le partage mode jeu tourne : SelfPreviewTile s'en charge. */}
      {isSelf && !screenCamOn && user?.is_live && (
        <div style={{ padding: `${px(4)}px ${px(8)}px 0` }}>
          <SectionLabel><IcMonitor /> {t("self_preview_label")}</SectionLabel>
          {GOLIVE_PREVIEW_ENABLED ? <GoLivePreviewTile /> : <Notice>{t("self_preview_removed")}</Notice>}
        </div>
      )}

      </HostFeature>

      {/* Volume VOIX (à quel point TU l'entends) — barre PLEINE LARGEUR. */}
      <div style={{ padding: `${px(6)}px ${px(10)}px 0`, boxSizing: "border-box", width: "100%" }}>
        <KitSlider icon={<IcSpeaker />}
          label={localMuted ? t("video_muted") : `${t("game_audio_voice")} ${volume} %`}
          value={volume}
          min={0} max={200} step={5}
          onChange={onVolumeChange}
          bottomSeparator="none"
        />
      </div>

      {/* Mute LOCAL : bouton pleine largeur (sélectionnable manette) collé sous la
          barre voix. C'est côté plugin-user seulement (l'autre ne le sait pas). */}
      {!isSelf && (
        <div style={{ padding: `${px(4)}px ${px(8)}px 0`, boxSizing: "border-box", width: "100%" }}>
          <InlineBtn on={localMuted} color={DANGER} onClick={toggleLocalMute}>
            {localMuted ? <><IcMicMute /> {t("unmute_voice")}</> : <><IcMic /> {t("mute_voice")}</>}
          </InlineBtn>
        </div>
      )}

      {/* Volume STREAM (audio du Go Live d'un AUTRE) — barre SÉPARÉE pleine
          largeur (le son micro et le son du stream sont distincts). Jamais sur
          sa propre ligne : Discord ignore ce volume pour son propre id. */}
      {user?.is_live && !isSelf && (
        <div style={{ padding: `${px(6)}px ${px(10)}px 0`, boxSizing: "border-box", width: "100%" }}>
          <KitSlider icon={<IcMonitor />}
            label={`${t("video_stream")} ${streamVol} %`}
            value={streamVol}
            min={0} max={200} step={5}
            onChange={onStreamVolumeChange}
            bottomSeparator="none"
          />
          <StreamMuteButton userId={user.id} />
        </div>
      )}

      {/* MA ligne en live : volume BROADCAST (ce que les spectateurs entendent).
          Max 100 % : le signal venmic est déjà à pleine échelle, au-delà ça sature. */}
      {user?.is_live && isSelf && (
        <div style={{ padding: `${px(6)}px ${px(10)}px 0`, boxSizing: "border-box", width: "100%" }}>
          <KitSlider icon={<IcMonitor />}
            label={`${t("broadcast_volume")} ${bcastVol} %`}
            value={bcastVol}
            min={0} max={100} step={5}
            onChange={onBcastVolumeChange}
            bottomSeparator="none"
          />
        </div>
      )}

      {/* Live (Go Live) OU caméra : bouton Voir + vidéo relayée dans le bloc. */}
      {(user?.is_live || user?.is_video) && !isSelf && (
        <div style={{ padding: `${px(4)}px ${px(8)}px 0` }}>
          <InlineBtn on={watching} color={DANGER} tone="accent"
                     onClick={() => (watching ? stopVideo(user.id) : watchVideo(user.id))}>
            {watching ? t("video_stop") : <>{user?.is_live ? <IcMonitor /> : <IcCameraVideo />} {t("video_watch")}</>}
          </InlineBtn>
          {watching && <VideoVisibility inFront users={[user.id]} />}
          {watching && remoteVideo && (
            <MultiVideoTiles
              userId={user.id}
              stream={remoteVideo}
              onFullscreen={(tid) => {
                const trk = remoteVideo.getVideoTracks().find((x) => x.id === tid);
                if (trk) showModal(
                  <FullscreenVideoModal track={trk} userId={user.id} label={trackLabel(getTrackKind(user.id, trk.id))} />,
                );
              }}
            />
          )}
          {watching && !remoteVideo && <Notice>{t("video_connecting")}</Notice>}
        </div>
      )}
    </Card>
    </li>
  );
}

// Menu « Overlays en jeu » de la vue vocal (demande user) : active
// indépendamment ① l'overlay VOCAL (roster type overlay Discord natif —
// avatars + pseudos + halo de parole) et ② l'overlay POV (jusqu'à 4 flux
// vidéo des participants), par-dessus le jeu en gamemode (fenêtre
// GAMESCOPE_EXTERNAL_OVERLAY côté backend). Réglages répercutés en live (la
// page overlay poll le state).
function OverlayMenu() {
  return <HostFeature name="overlay"><OverlayMenuContent /></HostFeature>;
}

function OverlayMenuContent() {
  const [open, setOpen] = useState(false);
  const [voiceOn, setVoiceOn] = useState(false);
  const [povOn, setPovOn] = useState(false);
  const [voice, setVoice] = useState<any>({ pos: "bottom-left", opacity: 85, scale: 100, names: "nick" });
  const [pov, setPov] = useState<any>({ layout: "right", opacity: 90, scale: 100, source: "auto", show_names: true });
  // Le POV a besoin d'un moteur web (décodage MediaSource) ; sur SteamOS le
  // helper se replie sur un rendu GTK/Cairo qui n'affiche que le vocal (#22).
  const [povSupported, setPovSupported] = useState(true);

  const loadStatus = (withSettings: boolean) =>
    call<[], any>("get_overlay_status")
      .then((r) => {
        if (!r) return;
        setVoiceOn(!!r.voice_on);
        setPovOn(!!r.pov_on);
        setPovSupported(r.pov_supported !== false);
        if (!withSettings) return;
        if (r.voice) setVoice((v: any) => ({ ...v, ...r.voice }));
        if (r.pov) setPov((v: any) => ({ ...v, ...r.pov }));
      })
      .catch(() => {});

  useEffect(() => { loadStatus(true); }, []);
  // #92: the backend starts the remembered voice overlay on its own when a call
  // begins, possibly while this panel is already mounted. Re-read the On/Off
  // state while the section is open so the switches match the screen.
  useEffect(() => {
    if (!open) return;
    loadStatus(false);
    const timer = setInterval(() => loadStatus(false), 3000);
    return () => clearInterval(timer);
  }, [open]);

  const toggleVoice = async (next: boolean) => {
    setVoiceOn(next);
    try {
      const r = await call<[], { ok: boolean }>(next ? "start_voice_overlay" : "stop_voice_overlay");
      // Si le helper overlay n'a pas survécu au démarrage, le backend renvoie
      // ok:false → on repasse le toggle OFF tout de suite (#22).
      if (next && r && r.ok === false) setVoiceOn(false);
    } catch { setVoiceOn(!next); }
  };
  const togglePov = async (next: boolean) => {
    setPovOn(next);
    try {
      const r = await call<[], { ok: boolean }>(next ? "start_pov_overlay" : "stop_pov_overlay");
      if (next && r && r.ok === false) setPovOn(false);
    } catch { setPovOn(!next); }
  };
  const pushVoice = (patch: any) => { setVoice((v: any) => ({ ...v, ...patch })); call("set_voice_overlay_settings", patch).catch(() => {}); };
  const pushPov = (patch: any) => { setPov((v: any) => ({ ...v, ...patch })); call("set_pov_overlay_settings", patch).catch(() => {}); };

  return (
    <div style={{ padding: "0 0 6px", boxSizing: "border-box", width: "100%" }}>
      <CollapseHeader open={open} icon={<IcController />} onClick={() => setOpen((v) => !v)}>
        {t("overlay_menu")}
      </CollapseHeader>
      {open && (
        <CollapseBody>
          {/* ① Overlay vocal */}
          <ToggleField
            label={t("overlay_voice")}
            checked={voiceOn}
            onChange={(v: boolean) => toggleVoice(v)}
            bottomSeparator="none"
          />
          <Note>{t("overlay_voice_remembered")}</Note>
          <ToggleField label={t("overlay_video_notifications")}
            checked={voice.video_notifications !== false}
            onChange={(value: boolean) => pushVoice({ video_notifications: value })}
            bottomSeparator="none" />
          {voiceOn && (
            <>
              <Dropdown
                strDefaultLabel={t("overlay_position")}
                selectedOption={voice.pos}
                rgOptions={[
                  { data: "top-left", label: t("overlay_pos_tl") },
                  { data: "top-center", label: t("overlay_pos_tc") },
                  { data: "top-right", label: t("overlay_pos_tr") },
                  { data: "center-left", label: t("overlay_pos_cl") },
                  { data: "center-right", label: t("overlay_pos_cr") },
                  { data: "bottom-left", label: t("overlay_pos_bl") },
                  { data: "bottom-center", label: t("overlay_pos_bc") },
                  { data: "bottom-right", label: t("overlay_pos_br") },
                ]}
                onChange={(e: any) => pushVoice({ pos: e.data })}
              />
              <Dropdown
                strDefaultLabel={t("overlay_names")}
                selectedOption={voice.names || "nick"}
                rgOptions={[
                  { data: "nick", label: t("overlay_names_nick") },
                  { data: "global", label: t("overlay_names_global") },
                  { data: "username", label: t("overlay_names_username") },
                ]}
                onChange={(e: any) => pushVoice({ names: e.data })}
              />
              <KitSlider
                label={`${t("overlay_opacity")} ${voice.opacity} %`}
                value={voice.opacity} min={20} max={100} step={5}
                onChange={(v: number) => pushVoice({ opacity: v })}
                bottomSeparator="none"
              />
              <KitSlider
                label={`${t("overlay_scale")} ${voice.scale} %`}
                value={voice.scale} min={60} max={400} step={10}
                onChange={(v: number) => pushVoice({ scale: v })}
                bottomSeparator="none"
              />
            </>
          )}
          {/* ② Overlay POV vidéo — masqué là où il ne peut pas fonctionner,
              avec la raison, plutôt qu'un interrupteur qui retombe tout seul. */}
          {!povSupported ? (
            <Notice>{t("overlay_pov")} — {t("overlay_pov_unsupported")}</Notice>
          ) : (
            <ToggleField
              label={t("overlay_pov")}
              checked={povOn}
              onChange={(v: boolean) => togglePov(v)}
              bottomSeparator="none"
            />
          )}
          {povSupported && povOn && (
            <>
              <Dropdown
                strDefaultLabel={t("overlay_pov_source")}
                selectedOption={pov.source || "auto"}
                rgOptions={[
                  { data: "auto", label: t("overlay_pov_auto") },
                  { data: "screen", label: t("video_stream") },
                  { data: "camera", label: t("overlay_pov_camera") },
                ]}
                onChange={(e: any) => pushPov({ source: e.data })}
              />
              <Dropdown
                strDefaultLabel={t("overlay_pov_layout")}
                selectedOption={pov.layout}
                rgOptions={[
                  { data: "right", label: t("overlay_pov_right") },
                  { data: "left", label: t("overlay_pov_left") },
                  { data: "top", label: t("overlay_pov_top") },
                  { data: "bottom", label: t("overlay_pov_bottom") },
                  { data: "corners", label: t("overlay_pov_corners") },
                  { data: "top-left", label: t("overlay_pos_tl") },
                  { data: "top-right", label: t("overlay_pos_tr") },
                  { data: "bottom-left", label: t("overlay_pos_bl") },
                  { data: "bottom-right", label: t("overlay_pos_br") },
                ]}
                onChange={(e: any) => pushPov({ layout: e.data })}
              />
              <KitSlider
                label={`${t("overlay_opacity")} ${pov.opacity} %`}
                value={pov.opacity} min={20} max={100} step={5}
                onChange={(v: number) => pushPov({ opacity: v })}
                bottomSeparator="none"
              />
              <KitSlider
                label={`${t("overlay_scale")} ${pov.scale} %`}
                value={pov.scale} min={60} max={400} step={10}
                onChange={(v: number) => pushPov({ scale: v })}
                bottomSeparator="none"
              />
              <ToggleField
                label={t("overlay_pov_names")}
                checked={pov.show_names !== false}
                onChange={(v: boolean) => pushPov({ show_names: v })}
                bottomSeparator="none"
              />
            </>
          )}
        </CollapseBody>
      )}
    </div>
  );
}

// Équilibre Jeu ↔ Discord dans le casque (curseur « chat » de la PlayStation).
// Menu repliable comme la Soundboard (le user : la page d'appel devenait trop
// chargée) ; replié, l'en-tête montre déjà les deux niveaux. Gauche = Discord
// plus bas, droite = jeu plus bas, milieu = les deux à 100 %. Le backend ne
// touche que ce que l'on entend, jamais ce qui part vers l'appel ou le Go Live.
export function ChatMixPanel() {
  return <HostFeature name="chat_mix"><ChatMixPanelContent /></HostFeature>;
}

function ChatMixPanelContent() {
  const sliderFix = useSliderClipFix();
  const [open, setOpen] = useState(false);
  // null tant que la valeur enregistrée n'est pas lue : sinon le 50 de départ
  // partirait au backend et écraserait le réglage de l'utilisateur.
  const [mix, setMix] = useState<number | null>(null);
  const [touched, setTouched] = useState(false);
  const [enabled, setEnabled] = useState(true);
  const [active, setActive] = useState(true);
  useEffect(() => {
    call<[], any>("get_chat_mix").then((r: any) => { setMix(typeof r?.mix === "number" ? r.mix : 50); setEnabled(r?.enabled !== false); setActive(r?.active !== false); })
      .catch(() => setMix(50));
  }, []);
  useEffect(() => {
    if (!touched || mix === null || !enabled || !active) return;
    const id = setTimeout(() => { call<[number], any>("set_chat_mix", mix).catch(() => {}); }, 150);
    return () => clearTimeout(id);
  }, [mix, touched, enabled, active]);
  if (mix === null) return null;
  const game = Math.min(100, (100 - mix) * 2);
  const discord = Math.min(100, mix * 2);
  // Icônes SVG (manette, Discord) plutôt que des emojis, comme le reste du panneau.
  const levels = (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 4, whiteSpace: "nowrap" }}>
      <span style={{ color: "#1a9fff", display: "inline-flex" }}><FaSteam /></span> {game}%
      <span style={{ opacity: 0.5 }}>·</span>
      <span style={{ color: "#5865F2", display: "inline-flex" }}><FaDiscord /></span> {discord}%
    </span>
  );
  return (
    <div style={{ padding: "0 0 6px", boxSizing: "border-box", width: "100%" }}>
      <CollapseHeader open={open} icon={<IcSpeaker />} onClick={() => setOpen((v) => !v)}
        right={<span style={{ opacity: 0.7, fontSize: "0.9em" }}>{levels}</span>}>
        {t("chat_mix_title")}
      </CollapseHeader>
      {open && (
        <CollapseBody>
          <ToggleField label={t("chat_mix_enabled")} checked={enabled}
            onChange={async (value: boolean) => {
              try {
                const r = await call<[boolean], any>("set_chat_mix_enabled", value);
                if (r?.ok === false) return;
                setEnabled(r?.enabled !== false); setActive(r?.active !== false);
              } catch (_) {}
            }} bottomSeparator="none" />
          {!active && <Notice>{t("chat_mix_desktop")}</Notice>}
          {enabled && active && <div ref={sliderFix} className="steamcord-slider steamcord-mix" style={{ padding: "0 12px", boxSizing: "border-box", width: "100%", overflow: "visible" }}>
            <SliderFieldAny
              label={<div style={{ width: "100%", display: "flex", justifyContent: "center" }}>{levels}</div>}
              value={mix}
              min={0} max={100} step={5}
              notchCount={3} notchTicksVisible
              onChange={(v: number) => { setTouched(true); setMix(v); }}
              bottomSeparator="none"
            />
          </div>}
        </CollapseBody>
      )}
    </div>
  );
}

export function VoiceChatMembers() {
  const state = useSteamcordState();
  if (!state?.vc?.users) return <div />;
  const meId = state?.me?.id;
  // Grille multi-POV : dès qu'au moins un participant diffuse (écran/cam), un
  // bouton ouvre la vue plein écran avec TOUTES les POV du vocal (spec user —
  // le plein écran par tuile individuelle reste accessible dans chaque bloc).
  const anyVideo = state.vc.users.some((u: any) => u.id !== meId && (u.is_live || u.is_video));
  return (
    <>
      <VideoVisibility inFront users={[]} />
      <OverlayMenu />
      {anyVideo && (
        <div style={{ padding: "0 0 6px", boxSizing: "border-box", width: "100%" }}>
          <ActionCard onClick={() => showModal(<VideoGridModal />)} center>
            <IcFilm /> {t("video_grid_open")}
          </ActionCard>
        </div>
      )}
      {/* La pastille des curseurs dépasse le rail d'un demi-diamètre à fond de
          course. `overflow: visible` la laissait alors SORTIR de la carte, ce
          qui est aussi laid que la coupe d'avant : on garde donc le rognage
          ici, et c'est la marge intérieure des curseurs (20 px, ci-dessous)
          qui lui fait la place dont elle a besoin. */}
      <ul style={{ margin: 0, padding: 0, boxSizing: "border-box", width: "100%", listStyle: "none", overflow: "hidden" }}>
        {state.vc.users.map((user: any) => (
          <UserRow key={user.id} user={user} isSelf={user.id === meId} />
        ))}
      </ul>
    </>
  );
}
