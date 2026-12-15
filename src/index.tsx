import { startPovMenuVisibility, stopPovMenuVisibility } from "./povMenuVisibility";
import { ConversationShortcutsLauncher } from "./components/ConversationShortcuts";
import { readUiPreference, sourceOrder, useUiPreference } from "./uiPreferences";
import { readSteamPersona, getMainMenuWindow, resizeDiscordView, steamIntegrationStatus } from "./steamCompat";
import { steamMenuStatus } from "./steamMenu";
import { HostFeature, initHost, useHost, supports } from "./host";
import {
  definePlugin,
  PanelSection,
  PanelSectionRow,
  staticClasses,
  Router,
  Navigation,
  sleep,
  Focusable,
  DialogButton,
  Toggle,
  ToggleField,
  SliderField,
  Dropdown,
  TextField,
  SteamSpinner,
  showModal,
  useQuickAccessVisible,
} from "@decky/ui";
import { Component, Suspense, useState, useEffect, useRef } from "react";
import { FaDiscord } from "react-icons/fa";
import {
  IcBell, IcCameraVideo, IcCheckCircle, IcChat, IcController, IcFolder, IcGear, IcGithub,
  IcHeadphones, IcHome, IcInfo, IcJoystick, IcLogout, IcMic, IcPhone,
  IcRefresh, IcSmartphone, IcSpeaker, IcStatus, IcUser, IcWarn,
} from "./components/Icons";

class ContentErrorBoundary extends Component<{ children: any }, { hasError: boolean; msg: string }> {
  state = { hasError: false, msg: "" };
  static getDerivedStateFromError(e: any) {
    return { hasError: true, msg: e?.message ?? String(e) };
  }
  componentDidCatch(e: any, info: any) {
    console.error("[Steamcord] QAM render error:", e, info);
  }
  render() {
    if (this.state.hasError)
      return <div style={{ padding: 8, color: "#ff6b6b", fontSize: 13 }}><IcWarn /> Steamcord render error — check webhelper_js.txt<br />{this.state.msg}</div>;
    return this.props.children;
  }
}

import { menuEntryEnabled, patchMenu, setMenuEntryEnabled } from "./patches/menuPatch";
import { notify, disposeNotifications, installClickHook, uninstallClickHook, getNativeToasts, setNativeToasts, getStreamerMode, setStreamerMode, setLiveSource, StreamerMode, NotifSound, getNotifSound, setNotifSoundCache } from "./notify";
import { ACCENT, DANGER, ONLINE, Notice, focusHalo, setVeilAlpha } from "./components/Styled";

// Même contournement que dans VoiceChatViews : les types publiés par @decky/ui
// pour SliderField ne décrivent pas `bottomSeparator`.
const SliderFieldAny = SliderField as any;

import { QamUiRoot, useQamUi } from "./qamUi";
import { BackNavRoot, useBackHandler } from "./backNav";
import { startVideoVisibility, stopVideoVisibility } from "./videoVisibility";
import { initVideoRelay } from "./videoRelay";
import { initKeepAwake, releaseKeepAwake, setKeepAwakeEnabled, setKeepAwakeReason } from "./keepAwake";
import { DiscordExpandedModal } from "./components/DiscordExpanded";
import { ChatFullscreenModal } from "./components/ChatFullscreen";
import { openIncomingCall } from "./components/IncomingCall";
import { openStreamNotification } from "./components/StreamNotification";
import { EventsPanel } from "./components/EventsPanel";
import { openCaptchaSolver } from "./components/CaptchaSolver";
import { AccountsSection } from "./components/Accounts";
import {
  useSteamcordState,
  isLoaded,
  isLoggedIn,
} from "./hooks/useSteamcordState";

import { MuteButton } from "./components/buttons/MuteButton";
import { DeafenButton } from "./components/buttons/DeafenButton";
import { DisconnectButton } from "./components/buttons/DisconnectButton";
import {
  initVoiceShortcut, setShortcutCfg, captureBinding, cancelCapture,
  reloadShortcutCfg, refreshShortcutCfg,
  bindingLabel, bindingOf, ShortcutCfg, VoiceBinding, BindingKind, DEFAULT_CFG,
} from "./voiceShortcut";
import {
  VoiceChatChannel,
  VoiceChatMembers,
  SoundboardPanel,
  ChatMixPanel,
} from "./components/VoiceChatViews";
import { GoLiveButton } from "./components/buttons/GoLiveButton";
import { ScreenCameraButton } from "./components/buttons/ScreenCameraButton";
import { isScreenCamOn, subscribeScreenCam } from "./screenCam";
import { GameAudioShare } from "./components/buttons/GameAudioShare";
import { ChannelBrowser } from "./components/ChannelBrowser";
import { DMBrowser } from "./components/DMBrowser";
import { ServerHub } from "./components/ServerHub";
import { useOpenChat } from "./components/ExpandedNav";
import { TextChat } from "./components/TextChat";
import { DiscordRuntimeControl, WaitingGameMode } from "./components/DiscordRuntimeControl";
import { ProxySection } from "./components/ProxySettings";
import { t, errText } from "./i18n";
import {
  call,
  addEventListener,
  removeEventListener,
  routerHook,
} from "@decky/api";

declare global {
  interface Window {
    DISCORD_TAB: any;
    STEAMCORD: {
      dispatchNotification: any;
      MIC_PEER_CONNECTION: any;
    };
  }
}

// Safe wrappers for @decky/ui components that may be undefined after a Steam update
const SP = PanelSection || ((p: any) => <div>{p.children}</div>);
const SR = PanelSectionRow || ((p: any) => <div>{p.children}</div>);

const CaptchaBtn = DialogButton as any;

const NotLoggedIn = ({ qr_login, qr_scanned, captcha_needed }: { qr_login?: string; qr_scanned?: boolean; captcha_needed?: boolean }) => {
  const host = useHost();
  // Deux méthodes de login SEULEMENT : QR (ci-dessous) ou Vesktop en mode
  // Bureau. AUCUN identifiant ne transite par le plugin — pas de page de login
  // interne (l'ancien bouton « plein écran » pilotait une BrowserView Steam de
  // l'archi pré-Vesktop qui n'existe plus → il ne faisait rien, issue #6).
  // Le CAPTCHA, lui, n'a pas besoin d'identifiants : il se résout dans le
  // miroir de la page (#37), sans repasser en mode Bureau.
  return (
    <div style={{ display: "flex", flexDirection: "column", padding: "8px 15px" }}>
      <h2 style={{ marginBottom: 4 }}>{t("not_connected")}</h2>
      {qr_scanned ? (
        // QR scanné → Discord attend la validation sur le téléphone.
        <div style={{ textAlign: "center", padding: "12px 0" }}>
          <div style={{ fontSize: 26, marginBottom: 8, display: "flex", gap: 8, justifyContent: "center" }}><IcSmartphone /><IcCheckCircle color="#23a55a" /></div>
          <p style={{ fontSize: 13, fontWeight: 600, margin: "0 0 4px" }}>{t("qr_scanned_title")}</p>
          <p style={{ fontSize: 11, opacity: 0.65, margin: 0, lineHeight: 1.4 }}>{t("qr_scanned_body")}</p>
        </div>
      ) : qr_login ? (
        <div style={{ textAlign: "center" }}>
          <p style={{ fontSize: 12, opacity: 0.8, margin: "4px 0 8px" }}>
            {t("qr_scan")}
          </p>
          <img src={qr_login} style={{ width: 160, height: 160, borderRadius: 8, background: "#fff", padding: 4 }} />
          <p style={{ fontSize: 11, opacity: 0.55, margin: "8px 0 0", lineHeight: 1.4 }}>
            {t("qr_explain")}
          </p>
        </div>
      ) : (
        <p style={{ fontSize: 12, opacity: 0.6 }}>{t("qr_loading")}</p>
      )}
      {captcha_needed && (
        // Discord a planté un CAPTCHA SUR sa page de login : tant qu'il n'est
        // pas résolu il n'émet aucun ticket, et le QR se régénère en boucle
        // sans le moindre indice (#37). On le dit, et on propose de le résoudre
        // ici même — le miroir de la page se pilote à la manette.
        <div style={{ marginTop: 10, padding: "8px 10px", borderRadius: 8, background: "rgba(255,204,68,0.10)", border: "1px solid rgba(255,204,68,0.35)" }}>
          <p style={{ fontSize: 12, color: "#ffcc44", margin: 0, lineHeight: 1.4 }}>
            <IcWarn /> {t("captcha_needed")}
          </p>
          <CaptchaBtn onClick={() => openCaptchaSolver()} style={{ marginTop: 8, width: "100%" }}>
            {t("captcha_open")}
          </CaptchaBtn>
        </div>
      )}
      <div style={{ marginTop: 12, padding: "8px 10px", background: "rgba(255,255,255,0.05)", borderRadius: 8 }}>
        <p style={{ fontSize: 11, opacity: 0.75, margin: 0, lineHeight: 1.45 }}>
          {t(host.onWindows ? "login_vesktop_hint_windows" : "login_vesktop_hint")}
        </p>
      </div>
    </div>
  );
};

const BtnTab = DialogButton as any;

// Onglet de navigation (Vocal/Conversations, Serveurs/MP). Texte blanc forcé :
// sinon le focus natif du DialogButton met un fond clair + texte sombre =
// illisible. On pilote nous-mêmes le fond actif/focus (bleu Discord + anneau).
//
// #43 (moi952) : « il m'a fallu du temps pour comprendre que vocal et textuel
// étaient des onglets » — trois boutons alignés, dont un à peine plus bleu, ne
// disent pas qu'ils sont exclusifs. On leur donne l'habillage d'onglets : coins
// arrondis en haut seulement, actif SOULIGNÉ d'un trait d'accent qui rejoint la
// règle sous la rangée (voir TabRow), inactifs éteints. Le soulignement est un
// boxShadow interne, donc il faut le composer à la main avec le halo de focus
// (focusHalo écrit boxShadow) au lieu de laisser le spread l'écraser.
const TabBtn = ({ active, focused, onClick, onFocus, onBlur, fontSize, label, children }: any) => {
  const { px } = useQamUi();
  const halo = focusHalo(ACCENT, focused);
  const shadow = [
    active ? `inset 0 -${px(3)}px 0 ${ACCENT}` : "",
    focused ? `0 0 0 2px #fff, 0 0 8px 1px ${ACCENT}` : "",
  ].filter(Boolean).join(", ") || "none";
  return (
  <BtnTab role="tab" aria-selected={!!active} aria-label={label} noFocusRing
    onClick={onClick}
    onFocus={onFocus}
    onBlur={onBlur}
    onGamepadFocus={onFocus}
    onGamepadBlur={onBlur}
    style={{
      flex: "1 1 0", minWidth: 0, margin: 0, padding: `${px(8)}px 0`,
      fontSize: fontSize ?? px(13), minHeight: px(40), boxSizing: "border-box",
      overflow: "visible", lineHeight: 1.2,
      borderRadius: `${px(6)}px ${px(6)}px 0 0`,
      color: active || focused ? "#fff" : "rgba(255,255,255,0.62)",
      background: focused
        ? "rgba(88,101,242,0.85)"
        : active ? "rgba(88,101,242,0.28)" : "rgba(255,255,255,0.04)",
      fontWeight: active ? 700 : 400,
      ...halo,
      boxShadow: shadow,
    }}
  >
    {children}
  </BtnTab>
  );
};

// Rangée d'onglets : Focusable flow-children="row" (la rangée est UN arrêt de
// nav vertical, gauche/droite circule entre les onglets — un <div> flex de
// boutons bruts ne navigue que dans un sens à la manette), plus la règle qui
// ferme la barre et donne au soulignement de l'onglet actif quelque chose à
// interrompre.
const TabRow = ({ children }: any) => (
  <Focusable role="tablist"
    flow-children="row"
    style={{
      display: "flex", gap: 4, marginBottom: 6, width: "100%", boxSizing: "border-box",
      borderBottom: "1px solid rgba(255,255,255,0.14)",
    }}
  >
    {children}
  </Focusable>
);

// Bouton pleine largeur (Parcourir Discord / Retour à l'appel).
const WideBtn = ({ onClick, focused, onFocus, onBlur, children }: any) => {
  const { px } = useQamUi();
  return (
  <BtnTab noFocusRing
    onClick={onClick}
    onFocus={onFocus}
    onBlur={onBlur}
    onGamepadFocus={onFocus}
    onGamepadBlur={onBlur}
    style={{
      width: "100%", margin: 0, padding: `${px(8)}px 0`, fontSize: px(13), minHeight: px(40),
      boxSizing: "border-box", overflow: "visible", lineHeight: 1.2, color: "#fff",
      background: focused ? "rgba(88,101,242,0.85)" : "rgba(255,255,255,0.06)",
      ...focusHalo(ACCENT, focused),
    }}
  >
    {children}
  </BtnTab>
  );
};

const STATUSES: { id: string; color: string }[] = [
  { id: "online", color: "#23a55a" },
  { id: "idle", color: "#f0b232" },
  { id: "dnd", color: "#f23f43" },
  { id: "invisible", color: "#80848e" },
];

// Map Steam persona state → Discord status (Steam: 0 offline,1 online,2 busy,3 away,4 snooze,7 invisible)
const steamToDiscord = (s: number): string =>
  ({ 1: "online", 2: "dnd", 3: "idle", 4: "idle", 7: "invisible", 0: "invisible" } as any)[s] || "online";

// ── Vue d'ouverture du panneau ─────────────────────────────────────────────
// Le panneau s'ouvrait toujours sur Vocal + Serveurs. Pour qui s'en sert
// surtout pour lire ses MP écrits, c'était deux crans de manette à repasser à
// chaque ouverture (#43). Le choix est purement local à la machine → un
// localStorage suffit, pas de réglage backend.

const OPEN_TOP_KEY = "steamcord_open_top";
const OPEN_SRC_KEY = "steamcord_open_src";

export type OpenTop = "voice" | "text";
export type OpenSrc = "servers" | "dms";

const getOpenTop = (): OpenTop => {
  try { return localStorage.getItem(OPEN_TOP_KEY) === "text" ? "text" : "voice"; }
  catch { return "voice"; }
};
// Chaque choix part aussi au backend (~/.config/steamcord-view.json) : copie de
// secours si Steam vide son stockage web (#43, vue revenue à Vocal + Serveurs
// après un redémarrage chez moi952).
const setOpenTop = (v: OpenTop) => {
  try { localStorage.setItem(OPEN_TOP_KEY, v); } catch { }
  call("set_open_view", v, null).catch(() => {});
};
// Sans choix enregistré, le QAM s'ouvre sur le premier onglet de l'ordre
// (MP par défaut, Serveurs avec « Serveurs d'abord ») — #120.
const getOpenSrc = (): OpenSrc => {
  try {
    const v = localStorage.getItem(OPEN_SRC_KEY);
    if (v === "dms" || v === "servers") return v;
  } catch { }
  return sourceOrder(readUiPreference("servers_first"))[0];
};
const setOpenSrc = (v: OpenSrc) => {
  try { localStorage.setItem(OPEN_SRC_KEY, v); } catch { }
  call("set_open_view", null, v).catch(() => {});
};
// Ce que l'icône Steamcord ouvre (demande user 20/09) : le panneau comme
// aujourd'hui, ou directement la vue agrandie. Ce n'est qu'un DÉFAUT : l'icône
// à côté du pseudo ouvre toujours la vue, et B la referme sur le panneau.
const OPEN_BIG_KEY = "steamcord_open_big";
export type OpenBig = "qam" | "big";
const getOpenBig = (): OpenBig => {
  try { return localStorage.getItem(OPEN_BIG_KEY) === "big" ? "big" : "qam"; }
  catch { return "qam"; }
};
const setOpenBig = (v: OpenBig) => {
  try { localStorage.setItem(OPEN_BIG_KEY, v); } catch { }
  call("set_open_view", null, null, v).catch(() => {});
};
// Opacité du voile derrière les vues plein écran (#52). Même schéma que les
// réglages ci-dessus : localStorage pour la lecture immédiate, copie backend au
// cas où Steam vide son stockage web. En POURCENT (60 à 100) : c'est ce que le
// curseur manipule, et un entier se relit sans surprise de virgule flottante.
const VEIL_KEY = "steamcord_veil";
const VEIL_DEFAULT = 94;
const clampVeil = (n: number) => Math.min(100, Math.max(60, Math.round(n)));
const getVeil = (): number => {
  try {
    const v = parseInt(localStorage.getItem(VEIL_KEY) || "", 10);
    return Number.isFinite(v) ? clampVeil(v) : VEIL_DEFAULT;
  } catch { return VEIL_DEFAULT; }
};
const setVeil = (v: number) => {
  const n = clampVeil(v);
  try { localStorage.setItem(VEIL_KEY, String(n)); } catch { }
  setVeilAlpha(n / 100);
  call("set_open_view", null, null, null, n).catch(() => {});
};
// Au chargement du module : le voile doit déjà être au bon réglage la PREMIÈRE
// fois qu'une vue s'ouvre, sans attendre que le panneau soit monté.
setVeilAlpha(getVeil() / 100);

// #55 — en mode Bureau, le plugin reste utilisable pour les messages sans
// encombrer la session avec l'interface vocal. Défaut volontairement prudent :
// vocal en Gamescope uniquement. Une détection inconnue laisse le vocal
// accessible, pour ne jamais masquer une fonction sur un OS non reconnu.
const VOICE_GAMESCOPE_ONLY_KEY = "steamcord_voice_gamescope_only";
let voiceGamescopeOnly = (() => {
  try { return localStorage.getItem(VOICE_GAMESCOPE_ONLY_KEY) !== "0"; } catch { return true; }
})();
const voiceEnvListeners = new Set<(v: boolean) => void>();
const setVoiceGamescopeOnly = (v: boolean) => {
  voiceGamescopeOnly = !!v;
  try { localStorage.setItem(VOICE_GAMESCOPE_ONLY_KEY, v ? "1" : "0"); } catch { }
  for (const listener of voiceEnvListeners) listener(voiceGamescopeOnly);
  call("set_voice_gamescope_only", voiceGamescopeOnly).catch(() => {});
};
const useVoiceGamescopeOnly = () => {
  const [enabled, setEnabled] = useState(voiceGamescopeOnly);
  useEffect(() => {
    const listener = (v: boolean) => setEnabled(v);
    voiceEnvListeners.add(listener);
    call<[], { gamescope_only?: boolean }>("get_voice_gamescope_only")
      .then((r) => {
        if (typeof r?.gamescope_only !== "boolean") return;
        const localMissing = readStored(VOICE_GAMESCOPE_ONLY_KEY) === null;
        if (localMissing) {
          voiceGamescopeOnly = r.gamescope_only;
          try { localStorage.setItem(VOICE_GAMESCOPE_ONLY_KEY, r.gamescope_only ? "1" : "0"); } catch { }
          for (const fn of voiceEnvListeners) fn(voiceGamescopeOnly);
        } else if (r.gamescope_only !== voiceGamescopeOnly) {
          call("set_voice_gamescope_only", voiceGamescopeOnly).catch(() => {});
        }
      })
      .catch(() => {});
    return () => { voiceEnvListeners.delete(listener); };
  }, []);
  return enabled;
};

// Ouverture automatique : l'état ne peut PAS vivre dans le composant du
// panneau. Ouvrir la vue agrandie masque le QAM, donc le panneau se cache (et
// peut se démonter) — au retour il repartait à zéro et rouvrait la vue :
// impossible de revenir au panneau, ni avec B ni avec le bouton (bug vu par le
// user le 20/09). On distingue donc « le QAM disparaît parce que NOTRE vue
// s'ouvre » de « le QAM se ferme pour de bon », ce que seul `bigOpen` sait.
let bigOpen = false;      // notre vue agrandie est affichée
let bigSuppress = false;  // elle vient d'être refermée → ne pas la rouvrir
// Caméra virtuelle (27/09) : le bouton date d'avant le Go Live natif, quand
// gamescope n'avait pas de portail. Go Live fait mieux (vrai stream, son du jeu)
// et la caméra exige v4l2loopback, absent de SteamOS — elle ne dépanne donc pas
// là où le Go Live pose problème — tout en ajoutant un 2e consommateur sur le
// node gamescope. Masquée par défaut, activable dans les réglages ; toujours
// visible tant qu'un partage caméra tourne, pour pouvoir l'arrêter.
const SCREEN_CAM_KEY = "steamcord_show_screen_cam";
let showScreenCam = (() => {
  try { return localStorage.getItem(SCREEN_CAM_KEY) === "1"; } catch { return false; }
})();
const screenCamPrefListeners = new Set<(v: boolean) => void>();
const setShowScreenCam = (v: boolean) => {
  showScreenCam = !!v;
  try { localStorage.setItem(SCREEN_CAM_KEY, v ? "1" : "0"); } catch { }
  for (const listener of screenCamPrefListeners) listener(showScreenCam);
};
const useShowScreenCam = () => {
  const [enabled, setEnabled] = useState(showScreenCam);
  const [camOn, setCamOn] = useState(isScreenCamOn());
  useEffect(() => {
    screenCamPrefListeners.add(setEnabled);
    const off = subscribeScreenCam(() => setCamOn(isScreenCamOn()));
    return () => { screenCamPrefListeners.delete(setEnabled); off?.(); };
  }, []);
  return { enabled, visible: enabled || camOn };
};

const readStored = (key: string): string | null => {
  try { return localStorage.getItem(key); } catch { return null; }
};

// À l'ouverture : clé locale absente mais copie backend présente → le stockage
// a été vidé, on reprend la copie (et on la remet en local). Clé locale présente
// mais pas de copie (install venant de 1.32/1.33) → on remplit la copie.
const syncOpenView = (apply: (top?: OpenTop, src?: OpenSrc) => void) => {
  call<[], { top?: OpenTop | null; src?: OpenSrc | null; big?: OpenBig | null; veil?: number | null }>("get_open_view")
    .then((b) => {
      if (!b) return;
      if (readStored(VEIL_KEY) === null) {
        if (typeof b.veil === "number") {
          try { localStorage.setItem(VEIL_KEY, String(b.veil)); } catch { }
          setVeilAlpha(clampVeil(b.veil) / 100);
        }
      } else if (typeof b.veil !== "number") {
        call("set_open_view", null, null, null, getVeil()).catch(() => {});
      }
      let top: OpenTop | undefined;
      let src: OpenSrc | undefined;
      if (readStored(OPEN_BIG_KEY) === null) {
        if (b.big) { try { localStorage.setItem(OPEN_BIG_KEY, b.big); } catch { } }
      } else if (!b.big) {
        call("set_open_view", null, null, getOpenBig()).catch(() => {});
      }
      if (readStored(OPEN_TOP_KEY) === null) {
        if (b.top) { try { localStorage.setItem(OPEN_TOP_KEY, b.top); } catch { } top = b.top; }
      } else if (!b.top) {
        call("set_open_view", getOpenTop(), null).catch(() => {});
      }
      if (readStored(OPEN_SRC_KEY) === null) {
        if (b.src) { try { localStorage.setItem(OPEN_SRC_KEY, b.src); } catch { } src = b.src; }
      } else if (!b.src) {
        call("set_open_view", null, getOpenSrc()).catch(() => {});
      }
      if (top || src) apply(top, src);
    })
    .catch(() => {});
};

// ── Sync de statut Steam→Discord ───────────────────────────────────────────
// Tourne en TÂCHE DE FOND au niveau plugin (démarrée dans definePlugin), donc
// indépendante de l'ouverture du QAM. Le flag "auto" est persisté ; un pub-sub
// minimal reflète dans l'UI le statut posé par le poll.

const STATUS_AUTO_KEY = "steamcord_status_auto";
const getAutoSync = (): boolean => {
  try { return localStorage.getItem(STATUS_AUTO_KEY) !== "0"; } catch { return true; } // défaut ON
};
const setAutoSync = (v: boolean) => {
  try { localStorage.setItem(STATUS_AUTO_KEY, v ? "1" : "0"); } catch { }
};

// Lit le persona Steam local effectif (EPersonaState). Voir readSteam d'origine :
// le vrai store est m_FriendsUIFriendStore (les anciens chemins renvoyaient undefined).


let currentDiscordStatus = "online";
const statusListeners = new Set<(s: string) => void>();
// `quiet` : changement fait par la synchro automatique, pas par l'utilisateur.
// Un échec y est réessayé plus tard au lieu d'afficher une erreur (#145).
const applyDiscordStatus = async (id: string, quiet = false): Promise<boolean> => {
  try {
    const result = await call<[string], { status?: string }>("set_discord_status", id);
    if (result?.status !== id) throw new Error("Discord status update was not confirmed");
    currentDiscordStatus = result.status;
    statusListeners.forEach((fn) => { try { fn(result.status!); } catch { } });
    return true;
  } catch (e) {
    if (quiet) {
      console.warn("[Steamcord] auto status not applied, will retry", e);
    } else {
      console.error("[Steamcord] set_discord_status", e);
      notify({ title: "Steamcord", body: t("status_update_failed") });
    }
    return false;
  }
};

let _statusLastSteam: number | null = null;
let _statusTimer: any = null;
let _statusBusy = false;
let _statusFails = 0;
let _statusRetryAt = 0;
// Un état Steam n'est retenu comme traité qu'une fois confirmé par Discord :
// avant, un échec (Discord en reconnexion) le marquait quand même, et Discord
// gardait l'ancien statut jusqu'au changement Steam suivant (#145).
// Réessais à 10 s, 20 s, 40 s… puis toutes les 5 min. `force` : réactivation du
// réglage, on réapplique tout de suite même si le statut paraît déjà bon.
const syncSteamStatus = async (force = false) => {
  if (force) { _statusLastSteam = null; _statusFails = 0; _statusRetryAt = 0; }
  if (_statusBusy || !getAutoSync()) return; // manuel → le poll n'écrase rien
  const s = readSteamPersona();
  if (s === null || s === _statusLastSteam || Date.now() < _statusRetryAt) return;
  const disc = steamToDiscord(s);
  if (!force && disc === currentDiscordStatus) {
    _statusLastSteam = s; _statusFails = 0;
    return;
  }
  console.log("[Steamcord] auto: Steam persona " + s + " → Discord " + disc);
  _statusBusy = true;
  try {
    if (await applyDiscordStatus(disc, true)) {
      _statusLastSteam = s; _statusFails = 0; _statusRetryAt = 0;
    } else {
      _statusRetryAt = Date.now() + Math.min(300000, 10000 * 2 ** _statusFails);
      _statusFails = Math.min(_statusFails + 1, 10);
    }
  } finally { _statusBusy = false; }
};
const startStatusSync = () => {
  if (_statusTimer) return;
  // Seed le statut Discord courant pour l'UI + comparaison.
  call<[], any>("get_discord_status")
    .then((r) => { if (r?.status) { currentDiscordStatus = r.status; statusListeners.forEach((fn) => fn(r.status)); } })
    .catch(() => { });
  syncSteamStatus();
  _statusTimer = setInterval(() => { syncSteamStatus(); }, 5000);
};
const stopStatusSync = () => { if (_statusTimer) { clearInterval(_statusTimer); _statusTimer = null; } };

// Pseudo cliquable : avatar + nom + icône du statut courant à droite. Clic →
// déplie le sélecteur de statut (en ligne). Une sélection manuelle coupe l'auto-sync.
// #43 : icône de la vue agrandie — une fenêtre de navigateur contenant le logo
// Discord, en SVG. Une icône seule plutôt qu'un bouton pleine largeur : le QAM
// est déjà dense, l'accès à la vue ne doit pas coûter une ligne.
const DiscordWindowIcon = ({ size }: { size: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <rect x="1.5" y="3" width="21" height="18" rx="2.5" stroke="currentColor" strokeWidth="1.6" />
    <path d="M1.5 7.5h21" stroke="currentColor" strokeWidth="1.6" />
    <circle cx="4.3" cy="5.25" r="0.8" fill="currentColor" />
    <circle cx="6.8" cy="5.25" r="0.8" fill="currentColor" />
    <circle cx="9.3" cy="5.25" r="0.8" fill="currentColor" />
    <FaDiscord x="6.5" y="8.8" size={11} />
  </svg>
);

const ExpandDiscordBtn = ({ onClick }: { onClick: () => void }) => {
  const { px } = useQamUi();
  const [focused, setFocused] = useState(false);
  const s = px(48);
  return (
    <BtnTab noFocusRing
      onClick={onClick}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      title={t("open_discord_full")} aria-label={t("open_discord_full")}
      style={{
        width: s, minWidth: s, minHeight: s, padding: 0, margin: 0, flexShrink: 0,
        display: "flex", alignItems: "center", justifyContent: "center",
        boxSizing: "border-box", overflow: "visible", color: "#fff",
        background: focused ? "rgba(88,101,242,0.6)" : "rgba(255,255,255,0.06)",
        ...focusHalo(ACCENT, focused),
      }}
    >
      <DiscordWindowIcon size={px(26)} />
    </BtnTab>
  );
};

const UserStatusButton = ({ me, onExpand }: { me: any; onExpand?: () => void }) => {
  const [current, setCurrent] = useState<string>(currentDiscordStatus);
  const [open, setOpen] = useState(false);
  const [focused, setFocused] = useState<string | null>(null);

  useEffect(() => {
    const fn = (s: string) => setCurrent(s);
    statusListeners.add(fn);
    setCurrent(currentDiscordStatus);
    return () => { statusListeners.delete(fn); };
  }, []);

  const pick = async (id: string) => {
    if (getAutoSync()) setAutoSync(false); // prise de contrôle manuelle
    setOpen(false);
    await applyDiscordStatus(id);
  };

  const cur = STATUSES.find((x) => x.id === current) || STATUSES[0];
  const { px } = useQamUi();
  const av = px(36);

  return (
    <div>
      {/* Pseudo à gauche, icône de la vue agrandie tout à droite (D-pad →). */}
      <Focusable flow-children="row" style={{ display: "flex", alignItems: "stretch", gap: px(6) }}>
      <BtnTab aria-expanded={open} aria-label={`${me?.global_name || me?.username || "Discord"} · ${t("a11y_status_" + cur.id)} · ${t("a11y_change_status")}`} noFocusRing
        onClick={() => setOpen((o) => !o)}
        onFocus={() => setFocused("name")}
        onBlur={() => setFocused((f) => (f === "name" ? null : f))}
        style={{
          display: "flex", alignItems: "center", gap: px(8), flex: 1, minWidth: 0,
          padding: `${px(6)}px ${px(8)}px`, margin: 0, minHeight: px(48),
          boxSizing: "border-box", overflow: "visible", lineHeight: 1,
          // Blanc forcé : le focus natif du DialogButton passe le texte en
          // sombre alors qu'on garde un fond foncé → pseudo illisible.
          color: "#fff",
          background: focused === "name" ? "rgba(88,101,242,0.6)" : "rgba(255,255,255,0.06)",
          ...focusHalo(ACCENT, focused === "name"),
        }}
      >
        <div style={{
          width: av, height: av, borderRadius: "50%", overflow: "hidden",
          flexShrink: 0, background: "#5865f2",
        }}>
          <img
            src={me?.id && me?.avatar
              ? `https://cdn.discordapp.com/avatars/${me.id}/${me.avatar}.webp?size=256`
              : "https://cdn.discordapp.com/embed/avatars/0.png"}
            alt=""
            style={{ width: "100%", height: "100%", objectFit: "cover", objectPosition: "center", display: "block" }}
          />
        </div>
        <span style={{ flex: 1, minWidth: 0, textAlign: "left", fontSize: px(14), fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{me?.global_name || me?.username}</span>
        {/* Statut courant (icône) à droite du pseudo. */}
        <span aria-hidden="true" style={{ fontSize: px(16) }}><IcStatus id={cur.id} color={cur.color} size={px(16)} /></span>
        <span aria-hidden="true" style={{ opacity: 0.4, fontSize: px(12) }}>{open ? "▲" : "▼"}</span>
      </BtnTab>
      {onExpand && <ExpandDiscordBtn onClick={onExpand} />}
      </Focusable>
      {open && (
        <Focusable
          style={{ display: "flex", gap: 6, justifyContent: "center", marginTop: 6 }}
          flow-children="row"
        >
          {STATUSES.map((s) => {
            const selected = current === s.id;
            const isF = focused === s.id;
            return (
              <BtnTab aria-label={t("a11y_status_" + s.id)} aria-pressed={selected} noFocusRing
                key={s.id}
                onClick={() => pick(s.id)}
                onFocus={() => setFocused(s.id)}
                onBlur={() => setFocused((f) => (f === s.id ? null : f))}
                style={{
                  flex: "1 1 0", minWidth: 0, margin: 0, padding: `${px(8)}px 0`, fontSize: px(18), minHeight: px(40),
                  boxSizing: "border-box", overflow: "visible",
                  background: selected ? s.color : "rgba(255,255,255,0.06)",
                  opacity: selected ? 1 : 0.5,
                  border: selected ? "2px solid #fff" : "2px solid transparent",
                  boxShadow: isF ? "0 0 0 3px #fff, 0 0 10px 2px " + s.color : "none",
                  transform: isF ? "scale(1.12)" : "scale(1)",
                  transition: "transform .08s ease, box-shadow .08s ease, opacity .08s ease",
                  zIndex: isF ? 1 : 0,
                }}
              >
                <IcStatus id={s.id} color={selected ? "#fff" : s.color} />
              </BtnTab>
            );
          })}
        </Focusable>
      )}
    </div>
  );
};

// ── « En jeu » sous le pseudo ────────────────────────────────────────────────
// Petite ligne discrète (artwork + nom du jeu en cours) sous le UserStatusButton,
// affichée UNIQUEMENT si l'option Rich Presence est activée (demande user :
// même gate que ce que Discord montre). Le QAM se remonte à chaque ouverture →
// l'état se relit de Router.MainRunningApp ; les changements pendant que le
// panneau est ouvert arrivent via gameListeners (notifié par setPlaying).
const gameListeners = new Set<() => void>();
let rpcEnabledCache: boolean | null = null;
const setRpcEnabledCache = (v: boolean) => {
  rpcEnabledCache = v;
  gameListeners.forEach((f) => { try { f(); } catch {} });
};

const readRunningGame = (): { name: string; appid: number | null } | null => {
  const app: any = Router.MainRunningApp;
  return app ? { name: app.display_name, appid: app.appid ?? null } : null;
};

// #25 — mode de notification pendant qu'un jeu tourne. Gardé en mémoire et pas
// relu à chaque fois : dispatchNotification est appelé depuis le backend et doit
// trancher SANS aller-retour asynchrone, sinon le toast partirait avant la
// réponse. Chargé une fois au démarrage du plugin, mis à jour par le réglage.
// #44 — et le MÊME choix hors jeu : bastiHST90 avait mis « Aucune » et
// continuait à recevoir des notifications, parce que le seul réglage existant
// ne valait que pendant une partie. Deux contextes, même jeu d'options.
type NotifyInGame = "all" | "priority" | "off";
type NotifyCtx = "in_game" | "idle";
let notifyInGameMode: NotifyInGame = "all";
let notifyIdleMode: NotifyInGame = "all";
const notifyModeListeners = new Set<() => void>();
const notifyModeOf = (ctx: NotifyCtx) => (ctx === "in_game" ? notifyInGameMode : notifyIdleMode);
const setNotifyModeCache = (ctx: NotifyCtx, v: NotifyInGame) => {
  if (ctx === "in_game") notifyInGameMode = v; else notifyIdleMode = v;
  notifyModeListeners.forEach((f) => { try { f(); } catch {} });
};
// Un jeu est au premier plan. On réutilise readRunningGame (Router.MainRunningApp)
// plutôt que d'inventer une 2e détection qui divergerait de « Now playing ».
const isGameRunning = (): boolean => {
  try { return readRunningGame() !== null; } catch { return false; }
};

// Artwork : assets LOCAUX Steam d'abord (marche aussi hors-ligne et pour les
// raccourcis non-Steam avec grid perso), repli CDN header pour les jeux du
// store, rien sinon (les appid de raccourcis non-Steam sont hors du CDN).
const gameArtUrl = (appid: number | null): string | null => {
  if (!appid) return null;
  try {
    const store: any = (window as any).appStore;
    const ov = store?.GetAppOverviewByAppID?.(appid);
    if (ov) {
      const u = store?.GetLandscapeImageURLForApp?.(ov)
        || store?.GetIconURLForApp?.(ov);
      if (u) return u;
    }
  } catch {}
  return appid < 0x80000000
    ? `https://cdn.cloudflare.steamstatic.com/steam/apps/${appid}/header.jpg`
    : null;
};

const NowPlayingRow = () => {
  const [game, setGame] = useState(readRunningGame());
  const [enabled, setEnabled] = useState<boolean>(rpcEnabledCache ?? false);

  useEffect(() => {
    const fn = () => { setGame(readRunningGame()); setEnabled(rpcEnabledCache ?? false); };
    gameListeners.add(fn);
    call<[], boolean>("get_rpc_enabled")
      .then((v) => { rpcEnabledCache = !!v; setEnabled(!!v); })
      .catch(() => {});
    return () => { gameListeners.delete(fn); };
  }, []);

  if (!enabled || !game) return null;
  const art = gameArtUrl(game.appid);
  return (
    <SR>
      <div style={{ display: "flex", alignItems: "center", gap: 6, padding: "0 8px", marginTop: 4, opacity: 0.85 }}>
        {art ? (
          <img src={art} height={18}
            style={{ display: "block", borderRadius: 2, flexShrink: 0 }}
            onError={(e) => { (e.target as HTMLImageElement).style.display = "none"; }} />
        ) : (
          <span style={{ fontSize: 11 }}><IcController /></span>
        )}
        <span style={{ fontSize: 11, color: "#ccc", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
          {t("now_playing")} <b style={{ color: "#eee" }}>{game.name}</b>
        </span>
      </div>
    </SR>
  );
};

// Réglage Config : toggle de suivi auto du statut Steam → Discord.
const StatusAutoToggle = () => {
  const [auto, setAutoState] = useState<boolean>(getAutoSync());
  const toggleAuto = (v: boolean) => {
    setAutoSync(v);
    setAutoState(v);
    if (v) {
      // Réactivation → resync immédiat sur l'état Steam courant.
      syncSteamStatus(true);
    }
  };
  return (
    <SR>
      <ToggleField
        label={t("follow_steam_status")}
        checked={auto}
        onChange={toggleAuto}
        bottomSeparator="none"
      />
    </SR>
  );
};

// Réglage Config : afficher (ou non) le jeu en cours en activité Discord
// (Rich Presence, issue #11). Persisté backend (~/.config/steamcord-rpc.json) ;
// OFF efface l'activité immédiatement, ON ré-affiche le jeu en cours.
const RpcToggle = () => {
  const [on, setOn] = useState<boolean | null>(null);
  useEffect(() => {
    call<[], boolean>("get_rpc_enabled").then((v) => setOn(!!v)).catch(() => setOn(true));
  }, []);
  if (on === null) return null;
  return (
    <SR>
      <ToggleField
        label={t("rpc_show_game")}
        description={t("rpc_show_game_desc")}
        checked={on}
        onChange={(v: boolean) => { setOn(v); setRpcEnabledCache(v); call("set_rpc_enabled", v).catch(() => {}); }}
        bottomSeparator="none"
      />
    </SR>
  );
};

// #41 : la base de jeux détectables de Discord associe un exécutable à UN seul
// titre. Toute la série Need for Speed classique partage speed.exe, et Discord
// ne connaît qu'un « Most Wanted » — aucune heuristique ne peut trancher. On
// rend donc la main : couper la détection, ou imposer le titre exact.
const RpcDetectToggle = () => {
  const [on, setOn] = useState<boolean | null>(null);
  useEffect(() => {
    call<[], boolean>("get_rpc_detect").then((v) => setOn(!!v)).catch(() => setOn(true));
  }, []);
  if (on === null) return null;
  return (
    <SR>
      <ToggleField
        label={t("rpc_detect")}
        description={t("rpc_detect_desc")}
        checked={on}
        onChange={(v: boolean) => { setOn(v); call("set_rpc_detect", v).catch(() => {}); }}
        bottomSeparator="none"
      />
    </SR>
  );
};

const RpcOverrideField = () => {
  const [val, setVal] = useState<string | null>(null);
  useEffect(() => {
    call<[], string>("get_rpc_override").then((v) => setVal(v || "")).catch(() => setVal(""));
  }, []);
  if (val === null) return null;
  return (
    <SR>
      <TextField
        label={t("rpc_override")}
        description={t("rpc_override_desc")}
        value={val}
        bShowClearAction
        // Envoi à la VALIDATION et non à chaque frappe : un set_rpc par
        // caractère rejouerait l'activité Discord à chaque lettre.
        onChange={(e: any) => setVal(e?.target?.value ?? "")}
        onBlur={() => { call("set_rpc_override", val).catch(() => {}); }}
      />
    </SR>
  );
};

// Toasts Decky natifs (opt-in) : certains builds Steam plantent au rendu natif
// des toasts Decky (voir notify.ts) → reroutage sûr par défaut, ce toggle rend
// le look natif à ceux dont le build le supporte.
const NotifStyleToggle = () => {
  const [nat, setNat] = useState(getNativeToasts());
  return (
    <SR>
      <ToggleField
        label={t("native_toasts")}
        description={t("native_toasts_desc")}
        checked={nat}
        onChange={(v: boolean) => { setNat(v); setNativeToasts(v); }}
        bottomSeparator="none"
      />
    </SR>
  );
};

// #25 — « leave active or disabled to receive notifications while playing »
// (Havok027). Trois modes plutôt qu'un simple oui/non : couper TOUT prive aussi
// des MP et des appels entrants, ce que personne ne veut vraiment.
// Mode streamer (voir notify.ts) : retient les notifications pendant un live
// pour qu'elles ne s'impriment pas dans la vidéo. Réglage partagé avec
// BoneCast, SkullKey et BC250 Toolkit (même clé localStorage).
const StreamerModeSetting = () => {
  const [mode, setMode] = useState<StreamerMode>(getStreamerMode());
  const opts = [
    { data: "auto", label: t("streamer_auto") },
    { data: "always", label: t("streamer_always") },
    { data: "off", label: t("streamer_off") },
  ];
  return (
    <>
      <SR>
        <div style={{ fontSize: 12, opacity: 0.85, margin: "6px 0 2px" }}>{t("streamer_mode")}</div>
      </SR>
      <SR>
        <Dropdown
          rgOptions={opts as any}
          selectedOption={mode}
          onChange={(o: any) => { const v = o.data as StreamerMode; setMode(v); setStreamerMode(v); }}
        />
      </SR>
      <SR>
        <div style={{ fontSize: 11, opacity: 0.6, margin: "2px 0 4px" }}>{t("streamer_desc")}</div>
      </SR>
    </>
  );
};

const NotifModeSetting = ({ ctx }: { ctx: NotifyCtx }) => {
  const [mode, setMode] = useState<NotifyInGame>(notifyModeOf(ctx));
  useEffect(() => {
    const sync = () => setMode(notifyModeOf(ctx));
    notifyModeListeners.add(sync);
    return () => { notifyModeListeners.delete(sync); };
  }, [ctx]);
  // Les libellés d'options sont communs aux deux contextes : seuls le titre et
  // la description disent DE QUEL contexte il s'agit.
  const opts = [
    { data: "all", label: t("notif_ingame_all") },
    { data: "priority", label: t("notif_ingame_priority") },
    { data: "off", label: t("notif_ingame_off") },
  ];
  return (
    <>
      <SR>
        <div style={{ fontSize: 12, opacity: 0.85, margin: "6px 0 2px" }}>
          {t(ctx === "in_game" ? "notif_ingame" : "notif_idle")}
        </div>
      </SR>
      <SR>
        <Dropdown
          rgOptions={opts as any}
          selectedOption={mode}
          onChange={(o: any) => {
            const v = o.data as NotifyInGame;
            setNotifyModeCache(ctx, v);
            // Un seul réglage part à la fois : le backend laisse l'autre intact.
            const args = ctx === "in_game" ? [v, null] : [null, v];
            call("set_notify_prefs", ...args).catch(() => {});
          }}
        />
      </SR>
      <SR>
        <div style={{ fontSize: 11, opacity: 0.6, margin: "2px 0 4px" }}>
          {t(ctx === "in_game" ? "notif_ingame_desc" : "notif_idle_desc")}
        </div>
      </SR>
    </>
  );
};

// Son des notifications de message (retour user 20/09) : un message Discord
// sonnait DEUX fois — Vesktop joue le son `message1` de Discord, et le toast
// Steam que nous émettons sonne à son tour. Les deux côtés se coupent
// séparément (voir notify.ts pour Steam, `$set_notif_sound` pour Discord), donc
// un seul menu à quatre valeurs. Persisté par le backend et pas en
// localStorage : c'est lui qui doit pouvoir repousser le réglage au client
// injecté à chaque redémarrage de Vesktop.
const NotifSoundSetting = () => {
  const [mode, setMode] = useState<NotifSound>(getNotifSound());
  const opts = [
    { data: "discord", label: t("notif_sound_discord") },
    { data: "steam", label: t("notif_sound_steam") },
    { data: "both", label: t("notif_sound_both") },
    { data: "none", label: t("notif_sound_none") },
  ];
  return (
    <>
      <SR>
        <div style={{ fontSize: 12, opacity: 0.85, margin: "6px 0 2px" }}>{t("notif_sound")}</div>
      </SR>
      <SR>
        <Dropdown
          rgOptions={opts as any}
          selectedOption={mode}
          onChange={(o: any) => {
            const v = o.data as NotifSound;
            setMode(v);
            setNotifSoundCache(v);
            // in_game et idle restent intacts : le backend ne pose que ce qu'on envoie.
            call("set_notify_prefs", null, null, v).catch(() => {});
          }}
        />
      </SR>
      <SR>
        <div style={{ fontSize: 11, opacity: 0.6, margin: "2px 0 4px" }}>{t("notif_sound_desc")}</div>
      </SR>
    </>
  );
};

// #33 — « it would be cool to insert the sharing options to configure the stream
// resolution » (Havok027). Le réglage n'a pas besoin d'être inventé : Vesktop
// garde une screenshareQuality que Vencord applique comme contrainte sur la
// piste vidéo, et Steamcord la forçait déjà à 1080p60 en dur sans jamais
// l'exposer. Ici on la rend visible et modifiable. C'est l'encodeur de Discord
// qui obéit — aucun transcodage de notre côté, donc aucun cycle CPU ajouté sur
// une machine qui encode déjà en logiciel.
const StreamQualitySetting = () => {
  const [res, setRes] = useState<string>("720");
  const [fps, setFps] = useState<string>("30");
  useEffect(() => {
    call<[], { resolution?: string; frameRate?: string }>("get_stream_prefs")
      .then((r) => {
        if (r?.resolution) setRes(r.resolution);
        if (r?.frameRate) setFps(r.frameRate);
      })
      .catch(() => {});
  }, []);
  const resOpts = [
    { data: "source", label: t("stream_source") },
    { data: "720", label: "720p" },
    { data: "1080", label: "1080p" },
    { data: "1440", label: "1440p" },
  ];
  const fpsOpts = [
    { data: "source", label: t("stream_source") },
    { data: "15", label: "15 FPS" },
    { data: "30", label: "30 FPS" },
    { data: "60", label: "60 FPS" },
  ];
  return (
    <>
      <SR>
        <div style={{ fontSize: 12, opacity: 0.85, margin: "6px 0 2px" }}>{t("stream_quality")}</div>
      </SR>
      <SR>
        <Dropdown
          rgOptions={resOpts as any}
          selectedOption={res}
          onChange={(o: any) => {
            const v = o.data as string;
            setRes(v);
            call("set_stream_prefs", v, fps).catch(() => {});
          }}
        />
      </SR>
      <SR>
        <Dropdown
          rgOptions={fpsOpts as any}
          selectedOption={fps}
          onChange={(o: any) => {
            const v = o.data as string;
            setFps(v);
            call("set_stream_prefs", res, v).catch(() => {});
          }}
        />
      </SR>
      <SR>
        <div style={{ fontSize: 11, opacity: 0.6, margin: "2px 0 4px" }}>{t("stream_quality_desc")}</div>
      </SR>
    </>
  );
};

const DiagnosticsSetting = ({ action, label, description }: { action: string; label: string; description: string }) => {
  const [report, setReport] = useState("");
  const [busy, setBusy] = useState(false);
  return <>
    <SR><DialogButton disabled={busy} onClick={async () => {
      setBusy(true);
      try {
        const backend: any = await call(action);
        setReport(JSON.stringify({ ...backend, steam_integrations: steamIntegrationStatus(), steam_menu: steamMenuStatus() }, null, 2));
      }
      catch (e) { setReport(errText(e)); }
      finally { setBusy(false); }
    }}>{label}</DialogButton></SR>
    <SR><div style={{fontSize: 11, opacity: 0.65}}>{description}</div></SR>
    {report && <SR><pre style={{fontSize: 11, whiteSpace: "pre-wrap", overflowWrap: "anywhere", userSelect: "text"}}>{report}</pre></SR>}
  </>;
};

const UpdaterSection = () => {
  // Défaut OFF, aligné sur le backend : une install passe par la modale de
  // confirmation de Decky, on ne la fait pas surgir sans que l'user l'ait voulu.
  const [auto, setAuto] = useState(false);
  const [status, setStatus] = useState<
    "idle" | "checking" | "available" | "uptodate" | "updated" | "installing" | "confirm" | "checkfailed" | "failed" | "needsrestart"
  >("idle");
  const [updErr, setUpdErr] = useState("");
  const [latest, setLatest] = useState("");
  const [current, setCurrent] = useState("");
  const [url, setUrl] = useState("");
  const [focused, setFocused] = useState<string | null>(null);
  const confirmTimer = useRef<any>(null);
  const latestRef = useRef("");
  latestRef.current = latest;

  // Une annulation de la modale Decky n'émet AUCUN événement côté loader. En
  // revanche le frontend de Decky, lui, appelle `utilities/cancel_plugin_install`
  // : on enveloppe `DeckyBackend.call` le temps de la confirmation pour le voir
  // passer et rendre le bouton tout de suite, au lieu d'attendre l'expiration du
  // garde-fou (retour user : le libellé doit partir dès que la fenêtre part).
  // `call` vit sur le prototype → notre wrapper est une propriété propre qu'un
  // simple `delete` retire ; on n'enveloppe que pendant l'attente.
  const cancelHooked = useRef(false);
  const unhookCancel = () => {
    const backend: any = (window as any).DeckyBackend;
    if (!cancelHooked.current || !backend) return;
    cancelHooked.current = false;
    try { delete backend.call; } catch {}
  };
  const hookCancel = () => {
    const backend: any = (window as any).DeckyBackend;
    if (!backend?.call || cancelHooked.current) return;
    const orig = backend.call.bind(backend);
    backend.call = (name: string, ...args: any[]) => {
      if (name === "utilities/cancel_plugin_install") {
        unhookCancel();
        if (confirmTimer.current) { clearTimeout(confirmTimer.current); confirmTimer.current = null; }
        setStatus((s) => (s === "confirm" ? "available" : s));
      }
      return orig(name, ...args);
    };
    cancelHooked.current = true;
  };

  useEffect(() => () => {
    if (confirmTimer.current) clearTimeout(confirmTimer.current);
    unhookCancel();
  }, []);

  useEffect(() => {
    call<[], boolean>("get_autoupdate").then((v) => setAuto(!!v)).catch(() => {});
  }, []);

  // Suivi d'une install déléguée au loader. Sans ça le bouton restait figé sur
  // « confirmez dans la fenêtre Decky » même après validation, puisqu'on ne
  // récupère aucun retour de l'appel (retour user).
  useEffect(() => {
    const backend: any = (window as any).DeckyBackend;
    if (!backend?.addEventListener) return;
    const onStart = (name: string) => {
      if (name !== "Steamcord") return;
      if (confirmTimer.current) { clearTimeout(confirmTimer.current); confirmTimer.current = null; }
      unhookCancel();
      setStatus("installing");
    };
    const onFinish = (name: string) => {
      if (name !== "Steamcord") return;
      unhookCancel();
      // Decky recharge le plugin dans la foulée ; on remet quand même l'état au
      // propre au cas où le panneau resterait monté.
      setCurrent((c) => latestRef.current || c);
      setStatus("updated");
    };
    backend.addEventListener("loader/plugin_download_start", onStart);
    backend.addEventListener("loader/plugin_download_finish", onFinish);
    return () => {
      backend.removeEventListener("loader/plugin_download_start", onStart);
      backend.removeEventListener("loader/plugin_download_finish", onFinish);
    };
  }, []);

  const doCheck = async () => {
    setStatus("checking");
    try {
      const info: any = await call<[], any>("check_update");
      setCurrent(info?.current || "");
      if (info?.error) {
        // Une vérification qui ÉCHOUE (réseau coupé, quota API GitHub épuisé,
        // GitHub en rade) renvoie update_available:false + error. Sans ce test on
        // annonçait « vous êtes à jour » alors qu'on n'en savait rien (retour
        // user : quota épuisé, plugin en 1.18.0, et le QAM affichait « à jour »).
        setUpdErr(String(info.error));
        setStatus("checkfailed");
        return;
      }
      if (info?.update_available) {
        setLatest(info.latest);
        setUrl(info.url);
        setStatus("available");
      } else {
        setStatus("uptodate");
      }
    } catch {
      setStatus("idle");
    }
  };

  const doInstall = async () => {
    setStatus("installing");
    setUpdErr("");
    // ORDRE INVERSÉ le 13/09 : on essaie NOTRE décompression d'abord.
    //
    // Decky re-chown le dossier top-level du plugin (et plugin.json) à root à
    // chaque chargement et n'attribue à l'utilisateur que le contenu : on peut
    // réécrire les fichiers existants, jamais créer une nouvelle entrée à la
    // racine (#16, game_overlay/ en 1.18.x). D'où la délégation, jusqu'ici en
    // premier, à l'installeur de Decky, qui tourne en root.
    //
    // Sauf que c'est la route du STORE Decky : après avoir décompressé, elle
    // déclare l'install à plugins.deckbrew.xyz, qui ne connaît pas nos plugins
    // → 404 → la suite ne s'exécute pas. Mesuré le 13/09, journal du loader à
    // l'appui : fichiers écrits, plugin JAMAIS rechargé, et la modale « Mise à
    // jour en cours » reste figée en travers de l'interface Steam.
    //
    // Notre updater sait désormais dire AVANT d'écrire s'il peut tout écrire.
    // Il traite donc le cas courant, et Decky n'est plus qu'un dernier recours,
    // pour les releases qui ajoutent vraiment un fichier à la racine.
    let applyErr = "";
    try {
      const r: any = await call<[string], any>("apply_update", url);
      if (r === true || r?.ok) {
        // Les fichiers sont écrits — mais RIEN n'est chargé pour autant, et
        // c'est tout le sujet de #52 : « je clique, il ne se passe rien », puis
        // la bonne version apparaît après un redémarrage du Deck.
        //
        // Le backend ne peut pas recharger. Mesuré le 22/09, deux causes
        // empilées : le loader est un bundle PyInstaller et lègue son
        // LD_LIBRARY_PATH à nos backends, si bien que `systemctl` ne démarre
        // même pas (libcrypto du bundle) ; et une fois cet environnement
        // nettoyé, polkit refuse l'unité SYSTÈME à un plugin non root.
        // Personne ne lisait ce code de retour, d'où le silence complet.
        //
        // Le loader, LUI, tourne en root : sa route interne loader/reload_plugin
        // arrête notre backend, le réimporte depuis les fichiers neufs, puis
        // fait recharger dist/index.js au frontend. Rien à voir avec
        // utilities/install_plugin, la route du Store, qui se perd sur un 404
        // deckbrew et laisse une modale figée (13/09).
        const backend: any = (window as any).DeckyBackend;
        if (backend?.call) {
          try {
            await backend.call("loader/reload_plugin", "Steamcord");
            // Le panneau à l'écran n'est PAS remonté par le rechargement : Steam
            // garde l'arbre React déjà monté, et il restait donc figé sur
            // « Installation… » — vu à l'écran le 22/09, alors même que le
            // plugin venait d'être réimporté des deux côtés. C'est très
            // exactement le « je clique et il ne se passe rien » de #52, donc on
            // finit le parcours nous-mêmes. Le nouveau code sert dès la
            // prochaine ouverture du menu.
            // #52 (bastiHST90, 24/09) : finir sur « À jour (x) » ne se
            // distinguait pas d'un clic resté sans effet — il a cru que rien
            // ne s'était passé. Un état à part dit que ça a marché, et quoi faire.
            setCurrent(latest);
            setStatus("updated");
            return;
          } catch {
            // Decky trop ancien pour cette route : on le dit, au lieu de laisser
            // le bouton figé sur « Installation… » pour toujours.
          }
        }
        setStatus("needsrestart");
        return;
      }
      applyErr = r?.error || "";
    } catch {
      applyErr = "";
    }

    // Dernier recours. Il écrira les fichiers, mais sa modale peut rester
    // ouverte : le minuteur rend le bouton utilisable quoi qu'il arrive.
    const backend: any = (window as any).DeckyBackend;
    if (backend?.call) {
      try {
        // (artifact, name, version, hash, install_type) — 2 = InstallType.UPDATE
        await backend.call("utilities/install_plugin", url, "Steamcord", latest, "", 2);
        setStatus("confirm");
        hookCancel();
        if (confirmTimer.current) clearTimeout(confirmTimer.current);
        confirmTimer.current = setTimeout(() => {
          confirmTimer.current = null;
          unhookCancel();
          setStatus((s) => (s === "confirm" ? "available" : s));
        }, 30000);
        return;
      } catch {
        // Loader trop ancien / route absente.
      }
    }
    setUpdErr(applyErr);
    setStatus("failed");
  };

  const onToggle = (v: boolean) => {
    setAuto(v);
    call<[boolean], boolean>("set_autoupdate", v).catch(() => {});
  };

  const label =
    status === "checking" ? t("update_checking")
    : status === "installing" ? t("update_installing")
    : status === "confirm" ? t("update_confirm_prompt")
    : status === "available" ? t("update_install", { v: latest })
    : status === "uptodate" ? t("update_up_to_date", { v: current })
    : status === "updated" ? t("update_done", { v: current })
    : status === "checkfailed" ? t("update_check_failed")
    : status === "failed" ? t("update_failed")
    : status === "needsrestart" ? t("update_needs_restart")
    : t("update_check");

  return (
    <>
      <SR>
        <ToggleField
          label={t("update_auto")}
          checked={auto}
          onChange={onToggle}
          bottomSeparator="none"
        />
      </SR>
      <SR>
        <WideBtn
          onClick={status === "available" ? doInstall : doCheck}
          focused={focused === "upd"}
          onFocus={() => setFocused("upd")}
          onBlur={() => setFocused((f) => (f === "upd" ? null : f))}
        >
          {status === "failed" ? <IcWarn /> : <IcRefresh />} {label}
        </WideBtn>
      </SR>
      {status === "updated" ? (
        <SR>
          <div style={{ fontSize: "11px", color: ONLINE, padding: "2px 4px", lineHeight: 1.35 }}>
            {t("update_done_note", { v: current })}
          </div>
        </SR>
      ) : null}
      {(status === "failed" || status === "checkfailed") && updErr ? (
        <SR>
          <div style={{ fontSize: "11px", opacity: 0.8, padding: "2px 4px", wordBreak: "break-word" }}>
            {updErr}
          </div>
        </SR>
      ) : null}
    </>
  );
};

// Environnement d'affichage : "desktop" (KWin = Bureau/Big Picture) vs
// "gamescope" (console). Depuis v1.15.0 Go Live marche partout (portail KWin
// ou portal_shim) → ne sert plus qu'à décider si le fallback « mode jeu »
// (v4l2) est proposé en plus ("unknown" → oui, par sécurité).
function useShareEnv(): "desktop" | "gamescope" | "windows" | "unknown" {
  const [env, setEnv] = useState<"desktop" | "gamescope" | "windows" | "unknown">("unknown");
  useEffect(() => {
    let alive = true;
    const poll = () =>
      call<[], { env: string }>("get_share_env")
        .then((r) => { if (alive) setEnv((r?.env as any) || "unknown"); })
        .catch(() => { if (alive) setEnv("unknown"); });
    poll();
    const id = setInterval(poll, 15000);
    return () => { alive = false; clearInterval(id); };
  }, []);
  return env;
}

// stand-alone : tant que le backend n'est pas "loaded", vérifie qu'un moyen de
// faire tourner Vesktop existe (flatpak ou paquet natif). null = rien → on
// remplace le spinner par la marche à suivre (cas CachyOS sans flatpak).
// Re-poll 10 s → le message disparaît tout seul dès que le user a installé.
function useVesktopBackend(active: boolean): string | null | "unknown" {
  const [backend, setBackend] = useState<string | null | "unknown">("unknown");
  useEffect(() => {
    if (!active) return;
    let alive = true;
    const poll = () =>
      call<[], { backend: string | null }>("get_vesktop_backend")
        .then((r) => { if (alive) setBackend(r?.backend ?? "unknown"); })
        .catch(() => { if (alive) setBackend("unknown"); });
    poll();
    const id = setInterval(poll, 10000);
    return () => { alive = false; clearInterval(id); };
  }, [active]);
  return backend;
}

// #61 : « Initializing » qui s'éternise = presque toujours Discord pas connecté
// (session perdue) ou Vencord abîmé dans Vesktop — rien que Steamcord puisse
// voir de l'extérieur. Passé ce délai on dit quoi faire au lieu d'un spinner
// muet. Horodatage au niveau module : refermer/rouvrir le QAM ne remet pas le
// compteur à zéro ; il ne repart que quand Discord a fini de charger.
const SLOW_INIT_MS = 60000;
let initSince: number | null = null;
function useSlowInit(active: boolean): boolean {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (!active) { initSince = null; setSlow(false); return; }
    if (initSince === null) initSince = Date.now();
    const left = initSince + SLOW_INIT_MS - Date.now();
    if (left <= 0) { setSlow(true); return; }
    setSlow(false);
    const id = setTimeout(() => setSlow(true), left);
    return () => clearTimeout(id);
  }, [active]);
  return slow;
}

const Content = () => (
  <QamUiRoot><BackNavRoot><ContentBody /></BackNavRoot></QamUiRoot>
);

const VoiceDesktopDisabled = () => (
  <div style={{ opacity: 0.7, lineHeight: 1.55, padding: "8px 4px" }}>
    {t("voice_desktop_disabled")}
  </div>
);

// "Call" content of the expanded view. Computes voice availability itself:
// the view can be opened outside the panel (Steam menu), where the panel's
// hooks do not run.
const ExpandedCallSlot = () => {
  const shareEnv = useShareEnv();
  const gamescopeOnly = useVoiceGamescopeOnly();
  const voiceAvailable = !gamescopeOnly || shareEnv !== "desktop";
  return voiceAvailable ? <ExpandedCallPanel /> : <VoiceDesktopDisabled />;
};

// Window of Steam's main menu (Steam button / Alt+Tab), found through its
// gamepad navigation tree: same technique as useQuickAccessVisible for the QAM.


// Opens the expanded view from anywhere (QAM panel, Steam main menu).
// Not exported: the rollup entry (exports: "default") only allows the default export.
const openExpandedView = () => {
  if (bigOpen) return;
  bigOpen = true;
  bigSuppress = false;
  // The Steam button opens the main menu ON TOP of the view: close the view so
  // the menu is shown alone; a second press then returns to the game.
  let unwatch = () => {};
  const menuWin = getMainMenuWindow();
  const modal = showModal(
    <DiscordExpandedModal
      serverContent={<ServerHub />}
      settingsContent={<ConfigPanel />}
      callContent={<ExpandedCallSlot />}
      // Closed (B, button, or Steam closing it): hand control back to the
      // panel and do not reopen it on our own.
      onClosed={() => { unwatch(); bigOpen = false; bigSuppress = true; }}
    />
  );
  if (menuWin) {
    const onVisible = () => { if (!menuWin.document.hidden) modal.Close(); };
    menuWin.addEventListener("visibilitychange", onVisible);
    unwatch = () => menuWin.removeEventListener("visibilitychange", onVisible);
  }
};

// Target of the /discord route: go back to the previous page, then open the view.
const DiscordRouteOpener = () => {
  useEffect(() => {
    try { Navigation.NavigateBack(); } catch {}
    const id = setTimeout(openExpandedView, 100);
    return () => clearTimeout(id);
  }, []);
  return null;
};

// Vue agrandie : l'appel en cours est lu dans l'état VIVANT, pas figé à
// l'ouverture de la modale — il apparaît dès qu'un salon est rejoint depuis
// Serveurs ou Messages privés. Fermer la vue ne touche pas à l'appel.
const ExpandedCallPanel = () => {
  const state = useSteamcordState();
  const shareEnv = useShareEnv();
  const screenCam = useShowScreenCam();
  const openChat = useOpenChat();
  const [chatFocus, setChatFocus] = useState(false);
  if (!state?.vc?.channel_id) {
    return <div style={{ opacity: 0.62, lineHeight: 1.6 }}>
      {t("xv_no_call")}<br />{t("xv_no_call_hint")}
    </div>;
  }
  const vc = state.vc;
  return <>
    {/* Le chat écrit du salon vocal (même id que le salon) ou du MP de l'appel,
        ouvert dans le bloc de droite — L1/B ramène à l'appel (demande user 15/09). */}
    <div style={{ marginBottom: 10 }}>
      <WideBtn
        onClick={() => openChat(String(vc.channel_id), vc.channel_name || "Discord", !vc.guild_name)}
        focused={chatFocus}
        onFocus={() => setChatFocus(true)}
        onBlur={() => setChatFocus(false)}
      >
        <IcChat /> {t("xv_voice_chat")}{vc.channel_name ? ` · ${vc.channel_name}` : ""}
      </WideBtn>
    </div>
    {/* Vue agrandie : contrôles et nom du salon centrés (demande user 30/09),
        comme dans le QAM. */}
    <Focusable flow-children="row" style={{ display: "flex", justifyContent: "center", gap: 8, marginBottom: 12 }}>
      <MuteButton /><DeafenButton /><DisconnectButton />
    </Focusable>
    <div style={{ textAlign: "center" }}><VoiceChatChannel /></div>
    <SoundboardPanel />
    <ChatMixPanel />
    <VoiceChatMembers />
    <div style={{ marginTop: 8 }}><GoLiveButton /></div>
    {shareEnv !== "desktop" && screenCam.visible && <div style={{ marginTop: 8 }}><ScreenCameraButton /></div>}
    <div style={{ marginTop: 8 }}><GameAudioShare /></div>
  </>;
};

const ContentBody = () => {
  const host = useHost();
  const state = useSteamcordState();
  // Vue d'ouverture : réglable, « Vocal » + « Serveurs » par défaut (#43).
  const [topTab, setTopTab] = useState<"voice" | "text" | "config">(getOpenTop);
  const [serversFirst] = useUiPreference("servers_first");
  const [srcTab, setSrcTab] = useState<"servers" | "dms">(getOpenSrc);
  // Copie backend : n'écrase la vue que si l'utilisateur n'a pas déjà changé
  // d'onglet entre le montage et la réponse.
  const initialView = useRef({ top: topTab, src: srcTab });
  useEffect(() => {
    let alive = true;
    syncOpenView((top, src) => {
      if (!alive) return;
      if (top) setTopTab((cur) => (cur === initialView.current.top ? top : cur));
      if (src) setSrcTab((cur) => (cur === initialView.current.src ? src : cur));
    });
    return () => { alive = false; };
  }, []);
  const [tabFocus, setTabFocus] = useState<string | null>(null);
  // En appel : la vue par défaut est l'appel en cours. « Parcourir Discord »
  // bascule browsing=true pour révéler la navigation SANS quitter l'appel.
  const [browsing, setBrowsing] = useState(false);
  const shareEnv = useShareEnv();
  const screenCam = useShowScreenCam();
  const gamescopeOnly = useVoiceGamescopeOnly();
  const vesktopBackend = useVesktopBackend(!state?.loaded);
  const slowInit = useSlowInit(!state?.loaded);

  const inCall = !!state?.vc?.channel_id;
  const voiceAvailable = !gamescopeOnly || shareEnv !== "desktop";
  // Une préférence « Vocal » mémorisée depuis Gamescope ne doit pas laisser
  // un écran vide en Bureau. On bascule vers le texte sans raccrocher Discord.
  useEffect(() => {
    if (!voiceAvailable && topTab === "voice") {
      setTopTab("text");
      setBrowsing(false);
    }
  }, [voiceAvailable, topTab]);
  // #43 : vue agrandie native Steam (jamais l'ancienne BrowserView pré-Vesktop).
  const openExpanded = openExpandedView;
  // Réglage « ouvrir sur » : la vue agrandie s'ouvre d'elle-même à l'ouverture
  // du QAM, et PLUS tant qu'on ne l'a pas refermé — sinon B et le bouton
  // « Retour au panneau » n'ont aucun effet visible, la vue se rouvre aussitôt.
  const qamVisible = useQuickAccessVisible();
  useEffect(() => {
    if (!qamVisible) {
      // QAM disparu alors que notre vue n'est PAS ouverte = fermeture réelle :
      // la prochaine ouverture a de nouveau droit à la vue agrandie.
      if (!bigOpen) bigSuppress = false;
      return;
    }
    // Pas pendant le spinner de connexion ni sur l'écran de login : la vue
    // agrandie n'a rien à montrer tant que Discord n'a pas répondu.
    if (!state?.loaded || !state?.logged_in) return;
    if (bigOpen || bigSuppress || getOpenBig() !== "big") return;
    openExpanded();
  }, [qamVisible, state?.loaded, state?.logged_in]);
  // Le panneau peut se démonter quand la vue s'ouvre par-dessus : ne remettre
  // le compteur à zéro que s'il s'en va SANS que ce soit à cause d'elle.
  useEffect(() => () => { if (!bigOpen) bigSuppress = false; }, []);
  // Chaque début/fin d'appel ramène à la vue naturelle (appel si en appel).
  useEffect(() => { setBrowsing(false); }, [inCall]);
  useBackHandler(() => { setBrowsing(false); return true; }, !!(inCall && browsing && topTab === "voice"));

  if (state?.discord_enabled === false) {
    return <SP><DiscordRuntimeControl /></SP>;
  }
  if (state?.waiting_game_mode) {
    return <SP><WaitingGameMode /></SP>;
  }
  if (!state?.loaded) {
    // stand-alone : sans flatpak NI vesktop natif (backend === null), le spinner
    // tournerait pour toujours → afficher la marche à suivre à la place.
    if (vesktopBackend === null) {
      return (
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: "12px", minHeight: "60vh", padding: "0 12px", textAlign: "center" }}>
          <h2 style={{ margin: "0" }}><IcWarn /></h2>
          <div style={{ fontSize: "13px", lineHeight: "1.5" }}>{t(host.onWindows ? "vesktop_missing_windows" : "vesktop_missing")}</div>
        </div>
      );
    }
    // La connexion à Discord peut prendre ~1 min → spinner Steam animé pour
    // montrer que ça travaille (un titre statique ressemble à un plantage).
    // ⚠️ Le SteamSpinner « medium » rend ~110pt quel que soit son conteneur
    // (dans 48px il recouvrait le titre, capture 19/07) ; la boîte de 110px
    // en overflow hidden le rognait sur un Deck (#98). Steam propose une
    // taille « small » : rendue à sa taille naturelle, sans rognage.
    return (
      <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: "16px", minHeight: "60vh" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "center" }}>
          <SteamSpinner background="transparent" {...({ size: "small" } as any)} />
        </div>
        <h2 style={{ margin: "0", fontSize: "15px", opacity: 0.85 }}>{t("initializing")}</h2>
        {slowInit && (
          <div style={{ fontSize: "12px", lineHeight: "1.5", opacity: 0.75, padding: "0 12px", textAlign: "center" }}>
            {t("initializing_slow")}
          </div>
        )}
      </div>
    );
  } else if (!state?.logged_in) {
    return <NotLoggedIn qr_login={state?.qr_login} qr_scanned={state?.qr_scanned} captcha_needed={state?.captcha_needed} />;
  } else {
    return (
      <SP>
        <DeckyTitleAbove />
        {/* Pseudo TOUJOURS en haut → changement de statut accessible en permanence. */}
        <div style={{ marginBottom: "12px" }}>
          <SR>
            <UserStatusButton me={state?.me} onExpand={openExpanded} />
          </SR>
          <NowPlayingRow />
        </div>
        <hr></hr>
        {/* Contrôles vocaux SOUS le pseudo : mute micro / casque / déconnexion.
            Focusable + flow-children="row" → D-pad gauche/droite circule
            entre les boutons (sinon nav unidirectionnelle). */}
        {voiceAvailable && <div style={{ marginBottom: "12px" }}>
          <SR>
            <Focusable flow-children="row" style={{ display: "flex", justifyContent: "center", gap: 6 }}>
              <MuteButton />
              <DeafenButton />
              <DisconnectButton />
            </Focusable>
          </SR>
        </div>}
        {/* Navigation Discord. Deux menus empilés, TOUJOURS visibles (même en
            appel) :
              1. Mode  : Vocal / Textuel  (en haut)
              2. Source: Serveurs / MP    (partagé entre les deux modes)
            Le contenu = mode × source. En appel actif, l'onglet Vocal affiche
            d'abord l'appel en cours ; « Parcourir » révèle le menu Serveurs/MP
            sans raccrocher. */}
        <div style={{ marginBottom: "12px" }}>
          <SR>
            {/* 1. Menu de haut niveau (persistant) : Vocal / Textuel / Config. */}
            <TabRow>
              {voiceAvailable && <TabBtn
                active={topTab === "voice"} focused={tabFocus === "top-voice"}
                onClick={() => setTopTab("voice")}
                onFocus={() => setTabFocus("top-voice")}
                onBlur={() => setTabFocus((f) => (f === "top-voice" ? null : f))}
              >
                {inCall ? <IcPhone /> : <IcHeadphones />} {t("tab_voice")}
              </TabBtn>}
              <TabBtn
                active={topTab === "text"} focused={tabFocus === "top-text"}
                onClick={() => setTopTab("text")}
                onFocus={() => setTabFocus("top-text")}
                onBlur={() => setTabFocus((f) => (f === "top-text" ? null : f))}
              >
                <IcChat /> {t("tab_text")}
              </TabBtn>
              <TabBtn label={t("xv_settings")}
                active={topTab === "config"} focused={tabFocus === "top-config"}
                onClick={() => setTopTab("config")}
                onFocus={() => setTabFocus("top-config")}
                onBlur={() => setTabFocus((f) => (f === "top-config" ? null : f))}
              >
                <IcGear />
        </TabBtn>
            </TabRow>

            {topTab === "config" ? (
              // ── Onglet Config : réglages regroupés (mises à jour, etc.) ──
              <ConfigPanel />
            ) : topTab === "voice" && inCall && !browsing ? (
              // ── Onglet Vocal, en appel : vue de l'appel en cours ──
              <>
                <VoiceChatChannel />
                <SoundboardPanel />
                <ChatMixPanel />
                <VoiceChatMembers />
                {/* Go Live marche PARTOUT depuis v1.15.0 : portail KWin en
                    Bureau/Big Picture, portal_shim (node gamescope) en console
                    → toujours affiché. « Mode jeu » (v4l2) reste le fallback
                    console pour les OS où le shim échouerait. */}
                <div style={{ marginTop: 8 }}>
                  <GoLiveButton />
                </div>
                {shareEnv !== "desktop" && screenCam.visible && (
                  <div style={{ marginTop: 8 }}>
                    <ScreenCameraButton />
                  </div>
                )}
                <div style={{ marginTop: 8 }}>
                  <GameAudioShare />
                </div>
                {/* Rejoindre un AUTRE vocal sans quitter l'appel courant. */}
                <div style={{ marginTop: 8 }}>
                  <WideBtn
                    onClick={() => setBrowsing(true)}
                    focused={tabFocus === "browse"}
                    onFocus={() => setTabFocus("browse")}
                    onBlur={() => setTabFocus((f) => (f === "browse" ? null : f))}
                  >
                    <IcFolder /> {t("browse_discord")}
                  </WideBtn>
                </div>
              </>
            ) : (
              // ── Vue navigation (Vocal hors-appel/parcourir OU Textuel) ──
              <>
                {/* En appel : revenir à la vue de l'appel sans raccrocher. */}
                {topTab === "text" && <ConversationShortcutsLauncher />}
                {topTab === "voice" && inCall && (
                  <div style={{ marginBottom: 6 }}>
                    <WideBtn
                      onClick={() => setBrowsing(false)}
                      focused={tabFocus === "back"}
                      onFocus={() => setTabFocus("back")}
                      onBlur={() => setTabFocus((f) => (f === "back" ? null : f))}
                    >
                      ← {t("back_to_call")}
                    </WideBtn>
                  </div>
                )}
                {/* Événements programmés : au-dessus de la source, parce que
                    « ça commence maintenant » prime sur « où je discute ». Le
                    panneau s'efface complètement s'il n'y a rien. */}
                <EventsPanel />
                {/* 2. Menu source (partagé) : Serveurs / MP */}
                <TabRow>
                  {sourceOrder(serversFirst).map(source => <TabBtn key={source}
                    active={srcTab === source} focused={tabFocus === source}
                    onClick={() => setSrcTab(source)} onFocus={() => setTabFocus(source)}
                    onBlur={() => setTabFocus(f => f === source ? null : f)}>
                    {source === "servers" ? <IcHome /> : <IcUser />} {t("tab_" + source)}
                  </TabBtn>)}
                </TabRow>
                {/* Contenu = mode × source. La clé force un remontage propre au
                    changement de source (réinitialise la conversation ouverte).
                    Textuel n'affiche plus qu'un aperçu passif + un bouton pour
                    ouvrir la vraie vue plein écran (nav historique + réponse +
                    partage de capture, cf. ChatFullscreen.tsx) — retour user
                    #20 : le panneau QAM est trop étroit pour ça. */}
                {topTab === "text" && <ConversationShortcutsLauncher />}
                {topTab === "voice"
                  ? (srcTab === "servers" ? <ChannelBrowser /> : <DMBrowser />)
                  : <TextChat key={srcTab} source={srcTab} />}
              </>
            )}
          </SR>
        </div>
      </SP>
    );
  }
};

// Panneau « Config » : réglages regroupés, accessibles via l'onglet ⚙️.
// Aujourd'hui : mises à jour (auto + manuel). Prévu pour accueillir d'autres
// réglages (ex. suivi du statut Steam).
// Sélection des périphériques audio (sortie/entrée) pour Discord. Discord ne voit
// que "Default" en headless → on liste les périphériques SYSTÈME (PipeWire) et le
// backend route le flux Vesktop par-application (ex. son Discord → casque seul).
const AudioDevicesConfig = () => {
  const [dev, setDev] = useState<any>(null);
  const [outSel, setOutSel] = useState<string>("auto");
  const [inSel, setInSel] = useState<string>("auto");

  const load = () => {
    call<[], any>("get_audio_devices").then((d) => {
      if (d && !d.error) { setDev(d); setOutSel(d.selected_output || "auto"); setInSel(d.selected_input || "auto"); }
    }).catch(() => {});
  };
  useEffect(() => { load(); }, []);
  const [reloading, setReloading] = useState(false);
  // Issue #48 : relit les périphériques côté système ET côté Discord.
  const reload = async () => {
    if (reloading) return;
    setReloading(true);
    try {
      const r = await call<[], any>("reload_audio_devices");
      load();
      const c = r && r.client;
      notify({ title: "Steamcord", body: c && !c.error ? `${t("audio_reload_done")} : ${c.input}` : t("audio_reload_partial") });
    } catch (_) {
      notify({ title: "Steamcord", body: t("audio_reload_partial") });
    } finally {
      setReloading(false);
    }
  };

  if (!dev) return null;
  const opt = (arr: any[]) => [{ data: "auto", label: t("audio_auto") }, ...(arr || []).map((o: any) => ({ data: o.name, label: o.label }))];

  return (
    <>
      <SR><div style={{ fontSize: 12, opacity: 0.85, margin: "2px 0" }}><IcSpeaker /> {t("audio_output")}</div></SR>
      <SR>
        <Dropdown rgOptions={opt(dev.outputs) as any} selectedOption={outSel}
          onChange={(e: any) => { setOutSel(e.data); call("set_audio_output", e.data).catch(() => {}); }} />
      </SR>
      <SR><div style={{ fontSize: 12, opacity: 0.85, margin: "6px 0 2px" }}><IcMic /> {t("audio_input")}</div></SR>
      <SR>
        <Dropdown rgOptions={opt(dev.inputs) as any} selectedOption={inSel}
          onChange={(e: any) => { setInSel(e.data); call("set_audio_input", e.data).catch(() => {}); }} />
      </SR>
      <SR>
        <DialogButton onClick={reload} disabled={reloading} style={{ fontSize: 13, marginTop: 6 }}>
          <IcRefresh /> {t("audio_reload")}
        </DialogButton>
      </SR>
    </>
  );
};

// Réglages micro Discord (Voix & Vidéo) pilotés via le client CDP : réduction de
// bruit tri-état (Krisp > Standard > Aucune) + annulation d'écho + gain auto.
const MicProcessingConfig = () => {
  const [cfg, setCfg] = useState<any>(null);

  useEffect(() => {
    call<[], any>("get_audio_processing").then((d) => {
      if (d && !d.error) setCfg(d);
    }).catch(() => {});
  }, []);

  if (!cfg) return null;
  const noiseOpts = [
    { data: "krisp", label: t("mic_noise_krisp") },
    { data: "standard", label: t("mic_noise_standard") },
    { data: "none", label: t("mic_noise_none") },
  ];

  return (
    <>
      <SR><div style={{ fontSize: 12, opacity: 0.85, margin: "2px 0" }}><IcMic /> {t("mic_noise_reduction")}</div></SR>
      <SR><div style={{ fontSize: 11, opacity: 0.65, marginBottom: 6 }}>{t("mic_speaker_hint")}</div></SR>
      <SR>
        <Dropdown rgOptions={noiseOpts as any} selectedOption={cfg.noise}
          onChange={(e: any) => {
            setCfg({ ...cfg, noise: e.data });
            // Resync sur la valeur RÉELLEMENT appliquée (le setter la renvoie) :
            // un no-op silencieux affichait un réglage jamais pris (issue #14).
            call<[string], any>("set_noise_reduction", e.data)
              .then((r) => { if (r && r.noise && r.noise !== e.data) setCfg((c: any) => ({ ...c, noise: r.noise })); })
              .catch(() => {});
          }} />
      </SR>
      <SR>
        <ToggleField
          label={t("mic_echo_cancellation")}
          checked={!!cfg.echoCancellation}
          onChange={(v: boolean) => {
            setCfg({ ...cfg, echoCancellation: v });
            call<[boolean], any>("set_echo_cancellation", v)
              .then((r) => { if (r && typeof r.echoCancellation === "boolean" && r.echoCancellation !== v) setCfg((c: any) => ({ ...c, echoCancellation: r.echoCancellation })); })
              .catch(() => {});
          }}
          bottomSeparator="none"
        />
      </SR>
      <SR>
        <ToggleField
          label={t("mic_auto_gain")}
          checked={!!cfg.automaticGainControl}
          onChange={(v: boolean) => {
            setCfg({ ...cfg, automaticGainControl: v });
            call<[boolean], any>("set_automatic_gain_control", v)
              .then((r) => { if (r && typeof r.automaticGainControl === "boolean" && r.automaticGainControl !== v) setCfg((c: any) => ({ ...c, automaticGainControl: r.automaticGainControl })); })
              .catch(() => {});
          }}
          bottomSeparator="none"
        />
      </SR>
    </>
  );
};

// À propos rapide (bas de l'onglet Config).
const AboutSection = () => {
  const [version, setVersion] = useState<string>("");
  useEffect(() => { call<[], string>("get_version").then((v) => setVersion(v || "")).catch(() => {}); }, []);
  const open = (url: string) => { try { (window as any).SteamClient?.URL?.ExecuteSteamURL?.("steam://openurl/" + url); } catch {} };
  // #43 : sans état de focus, le bouton ne s'allumait pas sous la manette.
  const [ghFocused, setGhFocused] = useState(false);
  return (
    <>
      <SR>
        <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 6 }}><IcInfo /> {t("about")}</div>
      </SR>
      <SR>
        <div style={{ fontSize: 11, color: "#aaa", lineHeight: 1.6 }}>
          <div><b style={{ color: "#fff" }}>Steamcord</b>{version ? ` v${version}` : ""}</div>
          <div>{t("about_by")} <span style={{ color: "#67a3ff" }}>Necrosiak</span></div>
        </div>
      </SR>
      <SR>
        <div style={{ height: 8 }} />
        <WideBtn focused={ghFocused} onFocus={() => setGhFocused(true)} onBlur={() => setGhFocused(false)} onClick={() => open("https://github.com/Necrosiak/Steamcord")}><IcGithub /> GitHub</WideBtn>
      </SR>
    </>
  );
};

const LogoutSection = () => {
  const [confirm, setConfirm] = useState(false);
  const [focused, setFocused] = useState<string | null>(null);
  const Btn = DialogButton as any;
  // Texte TOUJOURS blanc + halo blanc au focus (le fond ne change pas → jamais de
  // texte illisible sur le surlignage clair de Steam).
  const btn = (key: string, bg: string, extra: any = {}) => ({
    noFocusRing: true,
    onFocus: () => setFocused(key),
    onBlur: () => setFocused((f: string | null) => (f === key ? null : f)),
    style: {
      margin: 0, padding: "5px 0", minHeight: 0, fontSize: 11, fontWeight: 600,
      borderRadius: 6, color: "#fff", background: bg,
      ...focusHalo(DANGER, focused === key),
      ...extra,
    },
  });
  return (
    <>
      <hr />
      <SR>
        <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 6 }}><IcLogout /> {t("config_account")}</div>
      </SR>
      <SR>
        {!confirm ? (
          <Btn onClick={() => setConfirm(true)} {...btn("out", "rgba(237,66,69,0.6)", { width: "100%" })}>
            <IcLogout /> {t("logout_discord")}
          </Btn>
        ) : (
          <div style={{ width: "100%" }}>
            <div style={{ fontSize: 11, opacity: 0.75, marginBottom: 6, textAlign: "center", color: "#fff" }}>{t("logout_confirm")}</div>
            <div style={{ display: "flex", gap: 8 }}>
              <Btn onClick={() => { call("logout_discord").catch(() => {}); setConfirm(false); }} {...btn("yes", "#ed4245", { flex: 1 })}>
                {t("logout_yes")}
              </Btn>
              <Btn onClick={() => setConfirm(false)} {...btn("cancel", "rgba(255,255,255,0.18)", { flex: 1 })}>
                {t("logout_cancel")}
              </Btn>
            </div>
          </div>
        )}
      </SR>
    </>
  );
};


// Raccourci vocal : activer, mode (mute-toggle / PTT), et une liaison par type
// d'entrée (manette / clavier / souris), les types se cumulant en OU. La logique
// globale vit dans voiceShortcut.ts (manette) et dans le backend
// defaults/input_watch.py (clavier/souris) — ici on ne fait qu'éditer la config.
//
// Capture UNIFIÉE : un seul bouton « Définir », l'utilisateur appuie sur ce qu'il
// veut et le type est déduit de ce qui a répondu. Pas de menu « clavier/souris/
// manette » à choisir AVANT d'appuyer : sur une console de poing, demander à
// l'utilisateur de savoir si le bouton latéral de sa souris se déclare en BTN_SIDE
// ou en touche est une mauvaise question.
const CAPTURE_MS = 10000;

const VoiceShortcutConfig = () => {
  const [cfg, setCfg] = useState<ShortcutCfg>({ ...DEFAULT_CFG });
  const [capturing, setCapturing] = useState(false);
  const [left, setLeft] = useState(0);
  // null = pas encore interrogé ; [] = aucun clavier/souris LISIBLE (on le dit).
  const [devs, setDevs] = useState<any[] | null>(null);
  // Périphériques PRESENTS mais non ouvrables (pas d'ACL uaccess pour nous).
  // Les taire laissait l'utilisateur appuyer sur un clavier muet sans explication.
  const [unreadable, setUnreadable] = useState<any[]>([]);
  const capRef = useRef<{ cancel: () => void } | null>(null);

  useEffect(() => {
    // On repart du cache module (affichage immédiat) PUIS on relit la source de
    // vérité côté backend. Sans cette relecture, un panneau monté avant que
    // get_voice_shortcut de l'init ait répondu affichait la config par défaut —
    // et le premier enregistrement ÉCRASAIT les liaisons existantes.
    setCfg(reloadShortcutCfg());
    refreshShortcutCfg().then(setCfg).catch(() => {});
    call<[], any>("list_input_devices")
      .then((r) => { setDevs(r?.devices ?? []); setUnreadable(r?.unreadable ?? []); })
      .catch(() => setDevs([]));
    // Démontage du panneau : on annule côté backend aussi, sinon la fenêtre de
    // capture (et ses fd) survivrait à la fermeture du QAM.
    return () => { capRef.current?.cancel(); cancelCapture(); };
  }, []);

  const save = (next: ShortcutCfg) => { setCfg(next); setShortcutCfg(next); };

  const setBinding = (b: VoiceBinding) => {
    const bindings = [...cfg.bindings.filter((x) => x.kind !== b.kind), b];
    save({ ...cfg, bindings });
    return bindings;
  };

  const clearBinding = (kind: BindingKind) =>
    save({ ...cfg, bindings: cfg.bindings.filter((b) => b.kind !== kind) });

  const onCapture = async () => {
    setCapturing(true);
    setLeft(Math.ceil(CAPTURE_MS / 1000));
    const tick = setInterval(() => setLeft((s) => (s > 0 ? s - 1 : 0)), 1000);
    const h = captureBinding(CAPTURE_MS);
    capRef.current = h;
    const r = await h.promise;
    clearInterval(tick);
    capRef.current = null;
    setCapturing(false);
    if (!r) return;                       // annulé ou expiré : on ne touche à rien
    setBinding(r);
    call<[], any>("list_input_devices")
      .then((r) => { setDevs(r?.devices ?? []); setUnreadable(r?.unreadable ?? []); })
      .catch(() => {});
    notify({ title: "Steamcord", body: `${t("shortcut_saved")}: ${bindingLabel(r)}` });
  };

  const modeOpts = [
    { data: "toggle", label: t("shortcut_mode_toggle") },
    { data: "ptt", label: t("shortcut_mode_ptt") },
  ];

  const ROWS: { kind: BindingKind; label: string }[] = [
    { kind: "controller", label: t("shortcut_src_controller") },
    { kind: "keyboard", label: t("shortcut_src_keyboard") },
    { kind: "mouse", label: t("shortcut_src_mouse") },
  ];

  const noisy = cfg.bindings.some((b) => b.kind !== "controller" && (b as any).noisy);

  return (
    <>
      <SR>
        <ToggleField label={t("shortcut_enable")} checked={cfg.enabled}
          onChange={(v: boolean) => save({ ...cfg, enabled: v })} bottomSeparator="none" />
      </SR>
      {cfg.enabled && (
        <>
          <SR>
            <Dropdown rgOptions={modeOpts as any} selectedOption={cfg.mode}
              onChange={(e: any) => save({ ...cfg, mode: e.data })} />
          </SR>

          {/* Tableau à 3 colonnes FIXES : source | liaison | effacer.
              En flex, la colonne du milieu s'étirait et le bouton n'existait que
              sur les lignes liées — les trois lignes ne s'alignaient donc pas et
              le bouton sautait d'une ligne à l'autre. La 3e cellule est toujours
              rendue (vide si rien n'est lié) pour que la grille reste stable. */}
          {ROWS.map(({ kind, label }) => {
            const b = bindingOf(cfg, kind);
            return (
              <SR key={kind}>
                <div style={{
                  display: "grid", gridTemplateColumns: "68px 1fr 66px",
                  alignItems: "center", columnGap: 8, fontSize: 12, margin: "4px 0",
                }}>
                  <span style={{ opacity: 0.7 }}>{label}</span>
                  <b style={{
                    opacity: b ? 1 : 0.55, overflow: "hidden",
                    textOverflow: "ellipsis", whiteSpace: "nowrap",
                  }}>
                    {b ? bindingLabel(b) : t("shortcut_none")}
                  </b>
                  <span style={{ justifySelf: "end" }}>
                    {b && (
                      <DialogButton onClick={() => clearBinding(kind)}
                        style={{ fontSize: 11, minWidth: 0, padding: "2px 8px" }}>
                        {t("shortcut_clear")}
                      </DialogButton>
                    )}
                  </span>
                </div>
              </SR>
            );
          })}

          {capturing ? (
            <>
              <SR>
                <div style={{ fontSize: 12, opacity: 0.9, margin: "4px 0" }}>
                  <IcJoystick /> {t("shortcut_capture_any")} <b>{left}s</b>
                </div>
              </SR>
              <SR>
                {/* Annuler doit rester atteignable À LA MANETTE : l'utilisateur
                    regarde l'écran du Deck, le clavier peut être hors de portée. */}
                <DialogButton onClick={() => capRef.current?.cancel()} style={{ fontSize: 13 }}>
                  {t("shortcut_cancel")}
                </DialogButton>
              </SR>
            </>
          ) : (
            <SR>
              <DialogButton onClick={onCapture} style={{ fontSize: 13 }}>
                {t("shortcut_capture")}
              </DialogButton>
            </SR>
          )}

          {noisy && (
            <SR>
              <div style={{ fontSize: 11, opacity: 0.8, color: "#ffcc66", margin: "2px 0" }}>
                <IcWarn /> {t("shortcut_noisy_button")}
              </div>
            </SR>
          )}
          {devs !== null && devs.length === 0 && (
            <SR>
              <div style={{ fontSize: 11, opacity: 0.75, margin: "2px 0" }}>
                {t("shortcut_no_devices")}
              </div>
            </SR>
          )}
          {unreadable.length > 0 && (
            <SR>
              <div style={{ fontSize: 11, opacity: 0.8, color: "#ffcc66", margin: "2px 0" }}>
                <IcWarn /> {t("shortcut_unreadable_devices").replace("{n}", String(unreadable.length))}
              </div>
            </SR>
          )}
        </>
      )}
    </>
  );
};

// Deux listes : quel onglet du haut, et quelle source, à l'ouverture du QAM.
// Le changement ne rebascule PAS la vue courante — on règle ce qu'on verra la
// prochaine fois, pas ce qu'on regarde maintenant.
const OpenViewConfig = () => {
  const [top, setTop] = useState<OpenTop>(getOpenTop());
  const [src, setSrc] = useState<OpenSrc>(getOpenSrc());
  const [big, setBig] = useState<OpenBig>(getOpenBig());
  const [veil, setVeilState] = useState<number>(getVeil());
  const bigOpts = [
    { data: "qam" as OpenBig, label: t("config_open_qam") },
    { data: "big" as OpenBig, label: t("config_open_xv") },
  ];
  const topOpts = [
    { data: "voice" as OpenTop, label: t("tab_voice") },
    { data: "text" as OpenTop, label: t("tab_text") },
  ];
  const srcOpts = [
    { data: "servers" as OpenSrc, label: t("tab_servers") },
    { data: "dms" as OpenSrc, label: t("tab_dms") },
  ];
  return (
    <>
      <SR><div style={{ fontSize: 12, opacity: 0.85, margin: "6px 0 2px" }}>{t("open_lbl_tab")}</div></SR>
      <SR>
        <Dropdown
          rgOptions={topOpts as any}
          selectedOption={top}
          onChange={(o: any) => { setOpenTop(o.data); setTop(o.data); }}
        />
      </SR>
      <SR><div style={{ fontSize: 12, opacity: 0.85, margin: "6px 0 2px" }}>{t("open_lbl_list")}</div></SR>
      <SR>
        <Dropdown
          rgOptions={srcOpts as any}
          selectedOption={src}
          onChange={(o: any) => { setOpenSrc(o.data); setSrc(o.data); }}
        />
      </SR>
      <SR>
        <div style={{ fontSize: 11, opacity: 0.6, margin: "2px 0 4px" }}>
          {t("config_open_on_desc")}
        </div>
      </SR>
      <SR><div style={{ fontSize: 12, opacity: 0.85, margin: "6px 0 2px" }}>{t("open_lbl_icon")}</div></SR>
      <SR>
        <Dropdown
          rgOptions={bigOpts as any}
          selectedOption={big}
          onChange={(o: any) => { setOpenBig(o.data); setBig(o.data); }}
        />
      </SR>
      <SR>
        <div style={{ fontSize: 11, opacity: 0.6, margin: "2px 0 4px" }}>
          {t("config_open_xv_desc")}
        </div>
      </SR>
      <SR>
        <SliderFieldAny
          label={t("config_veil", { v: veil })}
          value={veil}
          min={60} max={100} step={2}
          onChange={(v: number) => { setVeil(v); setVeilState(clampVeil(v)); }}
          bottomSeparator="none"
        />
      </SR>
      <SR>
        <div style={{ fontSize: 11, opacity: 0.6, margin: "2px 0 4px" }}>
          {t("config_veil_desc")}
        </div>
      </SR>
    </>
  );
};

// Nom affiché sur Discord (global_name) — distinct de l'identifiant de
// connexion (username), que le panneau montrait jusqu'ici. Vide = revenir à
// l'identifiant, comme dans Discord.
const DisplayNameConfig = () => {
  const state = useSteamcordState();
  const current: string = state?.me?.global_name || "";
  const [draft, setDraft] = useState(current);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [focused, setFocused] = useState(false);
  useEffect(() => { setDraft(current); }, [current]);
  const save = async () => {
    if (busy) return;
    setBusy(true); setMsg(null);
    try {
      const r: any = await call("set_global_name", draft.trim());
      setMsg(r?.ok ? t("display_name_saved") : `${t("display_name_failed")}${r?.error ? ` (${r.error})` : ""}`);
    } catch {
      setMsg(t("display_name_failed"));
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <SR>
        <TextField
          label={t("config_display_name")}
          description={t("display_name_desc", { login: state?.me?.username || "" })}
          value={draft}
          onChange={(e: any) => setDraft(String(e?.target?.value ?? "").slice(0, 32))}
        />
      </SR>
      <SR>
        <WideBtn
          onClick={save}
          focused={focused}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
        >
          {busy ? "…" : t("display_name_save")}
        </WideBtn>
      </SR>
      {msg && <SR><div style={{ fontSize: 12, opacity: 0.8 }}>{msg}</div></SR>}
    </>
  );
};

// #51 : pendant qu'on regarde un stream, plus personne ne touche à la manette
// — l'économiseur d'écran de SteamOS finit par tomber au milieu du visionnage.
// Détail du mécanisme (et de ses limites) dans keepAwake.ts.
const KeepAwakeSetting = () => {
  const [on, setOn] = useState<boolean | null>(null);
  useEffect(() => {
    call<[], any>("get_keepawake_prefs")
      .then((p) => setOn(p?.enabled !== false))
      .catch(() => setOn(true));
  }, []);
  if (on === null) return null;
  return (
    <SR>
      <ToggleField
        label={t("keep_awake")}
        description={t("keep_awake_desc")}
        checked={on}
        onChange={(v: boolean) => { setOn(v); setKeepAwakeEnabled(v); }}
        bottomSeparator="none"
      />
    </SR>
  );
};

// Titre Decky recouvert par notre contenu en défilant (capture user 27/09) :
// la barre-titre du panneau est `position: sticky`, ce qui en fait un contexte
// d'empilement à part — son z-index interne (5) ne compte plus face au reste,
// elle peint au niveau 0 dans l'ordre du DOM. Nos contrôles (halo de focus :
// position relative + zIndex 0/1 + transform) viennent APRÈS elle et passent
// donc par-dessus. On relève la barre de NOTRE panneau, sans toucher aux autres.
const DeckyTitleAbove = () => {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let n: HTMLElement | null = ref.current;
    while (n && n.parentElement) {
      const sticky = Array.from(n.parentElement.children).find((c) =>
        c !== n && getComputedStyle(c as HTMLElement).position === "sticky") as HTMLElement | undefined;
      if (sticky) { sticky.style.zIndex = "10"; return; }
      n = n.parentElement;
    }
  }, []);
  return <div ref={ref} style={{ display: "none" }} />;
};

const ScreenCamSetting = () => {
  const { enabled } = useShowScreenCam();
  return (
    <SR>
      <ToggleField
        label={t("screen_cam_setting")}
        description={t("screen_cam_setting_desc")}
        checked={enabled}
        onChange={(v: boolean) => setShowScreenCam(v)}
        bottomSeparator="none"
      />
    </SR>
  );
};

const VoiceDesktopModeSetting = () => {
  const gamescopeOnly = useVoiceGamescopeOnly();
  // #66 : arrêter Vesktop en mode Bureau (null tant que la valeur n'est pas lue).
  const [desktopOff, setDesktopOff] = useState<boolean | null>(null);
  useEffect(() => {
    call<[], { off?: boolean }>("get_vesktop_desktop_off")
      .then((r) => setDesktopOff(!!r?.off)).catch(() => setDesktopOff(false));
  }, []);
  return (
    <>
      <SR>
        <ToggleField
          label={t("voice_gamescope_only")}
          description={t("voice_gamescope_only_desc")}
          checked={gamescopeOnly}
          onChange={(v: boolean) => setVoiceGamescopeOnly(v)}
          bottomSeparator="none"
        />
      </SR>
      {desktopOff !== null && (
        <SR>
          <ToggleField
            label={t("vesktop_desktop_off")}
            description={t("vesktop_desktop_off_desc")}
            checked={desktopOff}
            onChange={(v: boolean) => {
              setDesktopOff(v);
              call<[boolean], any>("set_vesktop_desktop_off", v).catch(() => setDesktopOff(!v));
            }}
            bottomSeparator="none"
          />
        </SR>
      )}
    </>
  );
};

// #43 (moi952) : les rangées de réglages n'ont aucune marge propre — deux
// contrôles se touchaient (menus déroulants à 1 px, interrupteurs collés au
// champ de texte). On espace deux rangées interactives qui se suivent ; une note
// sous son contrôle reste collée. Même écart après la note d'un contrôle
// (contrôle, note en 11 px, contrôle suivant) ; un libellé posé au-dessus de son
// menu (12 px) ne bouge pas. Posé ici et plus dans la vue agrandie seule : le
// QAM montre les mêmes réglages et avait le même défaut (retour moi952 24/09).
const CTL = ":has(button, input, .Focusable)";
const NOTE = `:not(${CTL}):has(> div[style*="font-size: 11px"])`;
const SETTINGS_GAPS = `.sc-settings > *${CTL} + *${CTL},
.sc-settings > *${CTL} + *${NOTE} + *${CTL} { margin-top: 8px; }`;

// #86 : l'entrée « Steamcord » du menu principal Steam est facultative ;
// le panneau d'accès rapide reste disponible quand elle est retirée.
const LinkAndTabSettings = () => {
  const [external, setExternal] = useUiPreference("external_links");
  const [serversFirst, setServersFirst] = useUiPreference("servers_first");
  return <>
    <SR><ToggleField label={t("external_links")} description={t("external_links_desc")}
      checked={external} onChange={setExternal} bottomSeparator="none" /></SR>
    <SR><ToggleField label={t("servers_first")} description={t("servers_first_desc")}
      checked={serversFirst} onChange={setServersFirst} bottomSeparator="none" /></SR>
  </>;
};

const MenuEntryToggle = () => {
  const [on, setOn] = useState(menuEntryEnabled);
  const [integration, setIntegration] = useState(steamMenuStatus);
  useEffect(() => {
    const timer = setInterval(() => setIntegration(steamMenuStatus()), 1000);
    return () => clearInterval(timer);
  }, []);
  return <>
    <SR>
      <ToggleField
        label={t("menu_entry")}
        description={t("menu_entry_desc")}
        checked={on}
        onChange={(v: boolean) => { setOn(v); setMenuEntryEnabled(v); }}
        bottomSeparator="none"
      />
    </SR>
    {on && integration === "unavailable" && <SR><Notice tone="warn">{t("menu_unavailable")}</Notice></SR>}
  </>;
};

// Réglages rangés par catégorie (demande utilisateur du 22/11 : une seule
// longue page était une « usine à gaz »). Même panneau dans le QAM et dans la
// vue agrandie ; la dernière catégorie ouverte est retenue.
type CfgCat = "account" | "status" | "sound" | "notifs" | "video" | "general";
const CFG_CAT_KEY = "steamcord_cfg_cat";
const CFG_CATS: CfgCat[] = ["account", "status", "sound", "notifs", "video", "general"];
const readCfgCat = (): CfgCat => {
  try { const v = localStorage.getItem(CFG_CAT_KEY) as CfgCat; if (CFG_CATS.includes(v)) return v; } catch {}
  return "account";
};
const CfgHead = ({ icon, children }: any) => (
  <SR><div style={{ fontSize: 13, fontWeight: 600, marginBottom: 6 }}>{icon} {children}</div></SR>
);
const CfgCatContent = ({ cat }: { cat: CfgCat }) => {
  switch (cat) {
    case "account": return <>
      <SR><DiscordRuntimeControl /></SR>
      <hr />
      <CfgHead icon={<IcUser />}>{t("config_display_name")}</CfgHead>
      <DisplayNameConfig />
      <hr />
      <CfgHead icon={<IcUser />}>{t("accounts_title")}</CfgHead>
      <AccountsSection />
      <LogoutSection />
    </>;
    case "status": return <>
      <CfgHead icon={<IcController />}>{t("config_status")}</CfgHead>
      <StatusAutoToggle />
      <RpcToggle />
      <RpcDetectToggle />
      <RpcOverrideField />
      <SR><div style={{fontSize: 11, opacity: 0.65}}>{t("rpc_gfn_native_desc")}</div></SR>
      <DiagnosticsSetting action="get_game_diagnostics" label={t("game_diagnostics")} description={t("game_diagnostics_desc")} />
    </>;
    case "sound": return <>
      <HostFeature name="audio_routing">
        <CfgHead icon={<IcHeadphones />}>{t("config_audio")}</CfgHead>
        <VoiceDesktopModeSetting />
        <AudioDevicesConfig />
        <hr />
      </HostFeature>
      <CfgHead icon={<IcMic />}>{t("config_mic")}</CfgHead>
      <MicProcessingConfig />
      <HostFeature name="controller_shortcut">
        <hr />
        <CfgHead icon={<IcJoystick />}>{t("config_shortcut")}</CfgHead>
        <VoiceShortcutConfig />
      </HostFeature>
    </>;
    case "notifs": return <>
      <CfgHead icon={<IcBell />}>{t("config_notifs")}</CfgHead>
      <NotifStyleToggle />
      <NotifModeSetting ctx="in_game" />
      <NotifModeSetting ctx="idle" />
      <NotifSoundSetting />
      <StreamerModeSetting />
    </>;
    case "video": return <>
      <CfgHead icon={<IcCameraVideo />}>{t("cfg_cat_video_title")}</CfgHead>
      <StreamQualitySetting />
      <HostFeature name="audio_routing"><ScreenCamSetting /></HostFeature>
      <HostFeature name="keep_awake"><KeepAwakeSetting /></HostFeature>
      <DiagnosticsSetting action="get_video_diagnostics" label={t("video_diagnostics")} description={t("video_diagnostics_desc")} />
    </>;
    default: return <>
      <CfgHead icon={<IcChat />}>{t("config_open_on")}</CfgHead>
      <OpenViewConfig />
      <MenuEntryToggle />
      <LinkAndTabSettings />
      <hr />
      <CfgHead icon={<IcGear />}>{t("proxy_section")}</CfgHead>
      <ProxySection />
      <hr />
      <CfgHead icon={<IcRefresh />}>{t("config_updates")}</CfgHead>
      <UpdaterSection />
      <hr />
      <AboutSection />
    </>;
  }
};

const ConfigPanel = () => {
  const [cat, setCatState] = useState<CfgCat>(readCfgCat);
  const [focus, setFocus] = useState<string | null>(null);
  const setCat = (c: CfgCat) => { setCatState(c); try { localStorage.setItem(CFG_CAT_KEY, c); } catch {} };
  const icons: Record<CfgCat, any> = {
    account: <IcUser />, status: <IcController />, sound: <IcHeadphones />,
    notifs: <IcBell />, video: <IcCameraVideo />, general: <IcGear />,
  };
  const btn = (c: CfgCat) => (
    <TabBtn key={c} active={cat === c} focused={focus === c} fontSize={12}
      onClick={() => setCat(c)} onFocus={() => setFocus(c)}
      onBlur={() => setFocus((f) => (f === c ? null : f))}>
      {icons[c]} {t("cfg_cat_" + c)}
    </TabBtn>
  );
  return (
    <div className="sc-settings">
      <style>{SETTINGS_GAPS}</style>
      <TabRow>{CFG_CATS.slice(0, 3).map(btn)}</TabRow>
      <TabRow>{CFG_CATS.slice(3).map(btn)}</TabRow>
      <CfgCatContent key={cat} cat={cat} />
    </div>
  );
};

export default definePlugin(() => {
  // Decky owns React instrumentation, including its notification renderer.
  // Do not unwrap its components or lock shared React/JSX factory properties.

  // Diagnostic: which @decky/ui components are defined after Steam update?
  console.log('[Steamcord] PanelSection=' + !!PanelSection + ' PanelSectionRow=' + !!PanelSectionRow +
    ' Focusable=' + !!Focusable + ' DialogButton=' + !!DialogButton +
    ' Toggle=' + !!Toggle + ' SliderField=' + !!SliderField + ' Dropdown=' + !!Dropdown);

  // #25 — on charge le mode de notification en jeu AVANT que la première notif
  // puisse tomber. En cas d'échec on reste sur "all", c'est-à-dire le
  // comportement historique : un réglage illisible ne doit jamais faire taire
  // les notifications à l'insu de l'utilisateur.
  call<[], { in_game?: string; idle?: string; sound?: string }>("get_notify_prefs")
    .then((p) => {
      const ok = (m: any): m is NotifyInGame => m === "all" || m === "priority" || m === "off";
      if (ok(p?.in_game)) setNotifyModeCache("in_game", p.in_game);
      if (ok(p?.idle)) setNotifyModeCache("idle", p.idle);
      const okSound = (m: any): m is NotifSound =>
        m === "discord" || m === "steam" || m === "both" || m === "none";
      if (okSound(p?.sound)) setNotifSoundCache(p.sound);
    })
    .catch(() => {});

  window.STEAMCORD = {
    dispatchNotification: (payload: { title: string; body: string; kind?: string; user_id?: string; icon?: string; channel_id?: string; channel_name?: string; message_id?: string }) => {
      console.log("Dispatching Steamcord notification: ", payload);
      // #25 — filtrage des notifications pendant qu'un jeu tourne. Il se fait
      // ICI et pas dans le backend : seul le contexte Steam sait qu'un jeu est
      // au premier plan.
      const inGame = isGameRunning();
      const mode = inGame ? notifyInGameMode : notifyIdleMode;
      if (mode !== "all") {
        // "priority" laisse passer ce qui est vraiment personnel ou important :
        // MP, appel entrant, et les avis du plugin lui-même. Ce qu'on coupe,
        // c'est le bruit de fond — messages de serveur, démarrages de partage
        // d'écran et de caméra.
        const priority = payload.kind === "dm" || payload.kind === "call" || payload.kind === "plugin";
        if (mode === "off" || !priority) {
          console.log("[Steamcord] notification filtrée ("
            + (inGame ? "jeu en cours" : "hors jeu") + ", mode " + mode + ")");
          return;
        }
      }
      if (payload.kind === "call") {
        // Appel entrant (toujours un MP) : le backend met le nom de l'appelant
        // dans body et son avatar Discord dans icon → persona = appelant.
        // Clic → page Répondre/Refuser ; Répondre ouvre ensuite le panneau
        // Steamcord du QAM sur l'appel (Navigation.OpenQuickAccessMenu).
        const caller = payload.body || "Discord";
        const channelId = payload.channel_id;
        notify({
          title: "",
          body: `📞 ${t("incoming_call")}`,
          sender: caller,
          avatar: payload.icon,
          dm: true,
          onClick: channelId ? () => openIncomingCall(channelId, caller, payload.icon) : undefined,
          personaKey: "call:" + caller,
        });
      } else if (payload.kind === "stream_start" || payload.kind === "camera_start") {
        // Quelqu'un du vocal a lancé un partage d'écran / sa caméra (issue #8,
        // demande user) : body = son pseudo (backend), corps localisé ici.
        notify({
          title: "",
          body: payload.kind === "stream_start"
            ? `🖥️ ${t("notif_stream_started")}`
            : `📷 ${t("notif_camera_started")}`,
          sender: payload.body || "Discord",
          avatar: payload.icon,
          dm: true,
          onClick: payload.user_id && payload.channel_id
            ? () => openStreamNotification({ user_id: payload.user_id!, channel_id: payload.channel_id!, kind: payload.kind!, body: payload.body }) : undefined,
        });
      } else if (payload.kind === "plugin") {
        // Notif émise par le plugin lui-même (mise à jour disponible, erreurs) :
        // sender = "Steamcord", donc persona factice à ce nom + logo Discord.
        // `dm: true` → DisplayClientNotification type 2 : l'entrée du panneau de
        // notifs Steam s'intitule alors « Message » au lieu de « Message de
        // groupe ». Ce header est un token figé PAR TYPE côté Steam
        // (`#Notification_GroupMessage_Title`) : aucun des renderers du bundle ne
        // le prend depuis nos données, on ne peut donc pas y écrire « Mise à
        // jour » sans patcher un composant minifié de Steam (retour user).
        notify({
          title: payload.title,
          body: payload.body,
          sender: payload.title,
          avatar: payload.icon,
          dm: true,
        });
      } else {
        // Message : title = pseudo de l'expéditeur (+ contexte « (#chan, Serveur) »
        // pour un chan), icon = son avatar Discord, kind = dm|group du backend.
        notify({
          title: payload.title,
          body: payload.body,
          sender: payload.title,
          avatar: payload.icon,
          dm: payload.kind === "dm",
          // Discord joue DÉJÀ son son `message1` pour ce message-là : c'est la
          // seule famille de notifications que le réglage du son peut taire.
          message: true,
          // Clic → la conversation en plein écran, comme le bouton « agrandir »
          // du chat QAM, sélection posée sur le message notifié.
          onClick: payload.channel_id ? () => showModal(
            <ChatFullscreenModal
              channelId={payload.channel_id!}
              channelName={payload.channel_name || payload.title}
              isDm={payload.kind === "dm"}
              focusMessageId={payload.message_id}
            />
          ) : undefined,
        });
      }
    },
    MIC_PEER_CONNECTION: undefined,
  };

  // Mic relay: the hidden Discord tab can't capture the mic, so it sends us an
  // offer; we capture the REAL mic here in SharedJSContext and answer. Without
  // this, others can't hear the user.
  let peerConnection: RTCPeerConnection;
  const webrtcEventListener = async (data: any) => {
    if (!data) return;
    if (data.offer) {
      console.log("[Steamcord] mic: offer received, capturing mic");
      if (peerConnection) peerConnection.close();
      peerConnection = new RTCPeerConnection();
      window.STEAMCORD.MIC_PEER_CONNECTION = peerConnection;
      const localStream = await navigator.mediaDevices.getUserMedia({
        video: false,
        audio: {
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false
        },
      });
      localStream.getTracks().forEach((track) => {
        peerConnection.addTrack(track, localStream);
      });
      await peerConnection.setRemoteDescription(
        new RTCSessionDescription(data.offer)
      );
      const answer = await peerConnection.createAnswer();
      await peerConnection.setLocalDescription(answer);
      // Non-trickle ICE: wait for gathering so candidates are in the answer SDP.
      await new Promise<void>((res) => {
        if (peerConnection.iceGatheringState === "complete") return res();
        const cb = () => {
          if (peerConnection.iceGatheringState === "complete") {
            peerConnection.removeEventListener("icegatheringstatechange", cb);
            res();
          }
        };
        peerConnection.addEventListener("icegatheringstatechange", cb);
        setTimeout(res, 2000);
      });
      console.log("[Steamcord] mic: sending answer");
      await call("mic_webrtc_answer", peerConnection.localDescription);
    } else if (data.ice) {
      try {
        while (peerConnection.remoteDescription == null) await sleep(10);
        await peerConnection.addIceCandidate(data.ice);
      } catch (e) {
        console.error("[Steamcord] mic: error adding ice candidate", e);
      }
    }
  };
  addEventListener("webrtc", webrtcEventListener);

  // #88 #102 : une mise à jour automatique est écrite sur le disque, mais le
  // backend ne peut pas se recharger (le loader est à root) : l'ancien code
  // tournait jusqu'au prochain démarrage, sous le nouveau numéro de version et
  // avec ce panneau-ci déjà neuf. Le loader, lui, peut recharger le plugin ; on
  // le lui demande une seule fois par version, pour ne jamais boucler.
  const reloadOnce = (key: string, why: unknown) => {
    const w = window as any;
    if (w.__scReloadTried === key) return;
    w.__scReloadTried = key;
    console.log("[Steamcord] backend older than the installed files — asking the loader to reload", why);
    w.DeckyBackend?.call?.("loader/reload_plugin", "Steamcord")?.catch?.(() => {});
  };
  const reloadIfPending = () => {
    call<[], { pending?: boolean; installed?: string }>("get_reload_pending").then((r) => {
      if (r?.pending) reloadOnce(String(r.installed), r);
    }).catch((e) => {
      // Un backend d'avant 1.45.8 n'a pas cette méthode : c'est justement
      // l'ancien code qui tourne sous ce panneau neuf.
      if (/get_reload_pending/.test(String((e as any)?.pythonTraceback ?? "") + String(e))) reloadOnce("legacy", e);
    });
  };
  reloadIfPending();
  addEventListener("reload_pending", reloadIfPending);

  // Réception vidéo (voir le Go Live/cam des autres dans leur bloc).
  initVideoRelay();
  startVideoVisibility();
  startPovMenuVisibility();
  // Préférence + filet de restauration si une session précédente est morte
  // en plein visionnage (délai d'économiseur laissé à 0).
  let hostActive = true;
  initHost().then(() => {
    if (!hostActive) return;
    if (supports("keep_awake")) initKeepAwake();
    if (supports("controller_shortcut")) initVoiceShortcut();
  });

  installClickHook();

  // Mode streamer : notre Go Live est une source de live (voir notify.ts).
  const onStateForStreamer = (st: any) => {
    setLiveSource("steamcord-golive", !!st?.me?.is_live);
    setKeepAwakeReason("share", !!st?.me?.is_live);
  };
  addEventListener("state", onStateForStreamer);
  call("get_state").then(onStateForStreamer).catch(() => {});

  // Always follow the default audio INPUT automatically: when a mic is plugged
  // in/out (headset, RØDECaster…), swap the relayed track for the new default
  // without renegotiating. (Output already follows: Discord is set to "default",
  // so PipeWire routes playback to the current default sink.)
  navigator.mediaDevices.addEventListener("devicechange", async () => {
    try {
      if (!peerConnection) return;
      const sender = peerConnection.getSenders().find((s) => s.track && s.track.kind === "audio");
      if (!sender) return;
      const newStream = await navigator.mediaDevices.getUserMedia({
        video: false,
        audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
      });
      const newTrack = newStream.getAudioTracks()[0];
      if (newTrack) {
        await sender.replaceTrack(newTrack);
        console.log("[Steamcord] mic: followed new default input device");
      }
    } catch (e) {
      console.error("[Steamcord] mic: devicechange follow failed", e);
    }
  });

  let settingsChangeUnregister: any;
  const appLifetimeUnregister =
    SteamClient.GameSessions.RegisterForAppLifetimeNotifications(async () => {
      await sleep(500);
      setPlaying();
    }).unregister;
  const unpatchMenu = patchMenu();
  // The Steam menu's "Discord" entry navigates to /discord (Steam ignores
  // onActivate on these entries): the route opens the expanded view and goes back.
  routerHook.addRoute("/discord", DiscordRouteOpener);

  const setPlaying = () => {
    const app = Router.MainRunningApp;
    // .catch : pendant une re-init Vesktop (bascule Bureau↔gamemode) le backend
    // rejette (discord_reconnecting) → sans catch, rejet non géré dans le QAM.
    call("set_rpc", app !== undefined ? app?.display_name : null).catch(() => {});
    // Rafraîchit la ligne « En jeu » d'un QAM éventuellement ouvert.
    gameListeners.forEach((f) => { try { f(); } catch {} });
  };

  let lastDisplayIsExternal = false;
  (async () => {
    await isLoaded();

    settingsChangeUnregister = SteamClient.Settings.RegisterForSettingsChanges(
      async (settings: any) => {
        if (settings.bDisplayIsExternal != lastDisplayIsExternal) {
          lastDisplayIsExternal = settings.bDisplayIsExternal;
          try {
            const bounds: any = await call("get_screen_bounds");
            resizeDiscordView(bounds.width, bounds.height);
          } catch {}
        }
      }
    );
    await isLoggedIn();
    setPlaying();
  })();

  // Sync de statut Steam→Discord en tâche de fond (indépendante du QAM).
  startStatusSync();

  return {
    title: <div className={staticClasses.Title}>Steamcord</div>,
    content: <Suspense fallback={<div style={{ padding: 8 }}>{t("loading")}</div>}><ContentErrorBoundary><Content /></ContentErrorBoundary></Suspense>,
    icon: <FaDiscord />,
    onDismount() {
      disposeNotifications();
      hostActive = false;
      stopVideoVisibility();
      stopPovMenuVisibility();
      unpatchMenu();
      routerHook.removeRoute("/discord");
      uninstallClickHook();
      stopStatusSync();
      releaseKeepAwake();
      removeEventListener("webrtc", webrtcEventListener);
      removeEventListener("reload_pending", reloadIfPending);
      try {
        appLifetimeUnregister();
        settingsChangeUnregister();
      } catch (error) { }
    },
    alwaysRender: true,
  };
});
