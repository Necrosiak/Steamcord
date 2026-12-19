import { DialogButton, Focusable, NavEntryPositionPreferences, showModal, TextField } from "@decky/ui";
import { addEventListener, call, removeEventListener } from "@decky/api";
import { useEffect, useRef, useState } from "react";
import { t, errCode, errText } from "../i18n";
import { useFillHeight, focusHalo, listHalo, hexA, ACCENT, InlineBtn, MiniBtn, Notice, ONLINE, Pill, Rail, RowBtn, TWO_LINES } from "./Styled";
import { Note, Panel, PANEL_BG, PANEL_BORDER, Tile } from "./Kit";
import { useChatPanelHeight } from "../chatPanelLayout";
import { useQamUi } from "../qamUi";
import { useBackHandler } from "../backNav";
import { IcChat, IcLink, IcPaperclip, IcChevronUp, IcChevronDown, IcEye, IcEyeSlash, IcRefresh, IcReorder, IcForum, IcThread, IcHome, IcSend, DiscordWindowIcon } from "./Icons";
import { GuildFolder } from "../guildFolders";
import { ThreadInfo, isForumChannel } from "../threads";
import { BtnComp, RowComp, ThreadBrowser } from "./ThreadBrowser";
import { ChatFullscreenModal, SendBtn } from "./ChatFullscreen";
import { ChannelRowBtn, FolderedList, GuildIcon, TinyIconBtn, VoiceChannel } from "./ChannelBrowser";
import { DMAvatar, DMChannel, DmCallBtn, dmBadge, dmStatus, statusLabel } from "./DmRow";
import { mergeGuilds } from "../guildMerge";
import { openMediaLightbox, saveAttachment, humanSize } from "./MediaLightbox";
import { openForward } from "./ForwardModal";
import { useSteamcordState } from "../hooks/useSteamcordState";
import { useDmChannels } from "../hooks/useDmChannels";
import { DmPinButton } from "./DmPinButton";
import { DmSections } from "./DmSections";

// Intervalle de polling au niveau module (évite useRef — déconseillé dans le
// QAM DeckyLoader). Une seule instance de TextChat à la fois (le parent monte
// une instance distincte par source via `key`).
let _textPoll: any = null;

// Salon suivi côté Vesktop (`$watch_channel`) : c'est LUI qui décide des events
// MESSAGE_* poussés en temps réel, et il est unique pour tout le plugin. On
// mémorise ici qui l'a posé pour pouvoir le rendre : la modale plein écran
// revendique le sien à l'ouverture, et rétablit celui du QAM en se fermant.
// Sans ça, le QAM qui se démonte derrière la modale (ou une conversation
// fermée dans le QAM) coupait le direct de la modale restée ouverte, et ses
// messages n'arrivaient plus qu'au poll de réconciliation — d'où les messages
// "qui mettent des secondes" ou "qui ne viennent pas" alors que tout va bien
// une fois sur deux (David #21).
let _qamChannel: string | null = null;
export const qamWatchedChannel = () => _qamChannel;

// Brouillon par salon, PARTAGÉ entre le composer rapide du QAM et la modale
// plein écran (ChatFullscreen) : commencer une réponse dans le QAM puis ouvrir
// le plein écran (ou l'inverse) ne perd jamais le texte en cours — et une
// fermeture accidentelle de l'un ou l'autre non plus (B du clavier virtuel
// remontant au onCancel, cf. ChatFullscreen).
export const draftByChannel: Record<string, string> = {};
// Compteur des messages en cours d'interaction (édition/emoji/suppression),
// partagé au niveau module (une seule vue chat active à la fois). Le chat plein
// écran s'en sert pour NE PAS recoller en bas tant qu'on agit sur un message
// précis (David #21). Fonctions plutôt qu'un `export let` : les bindings
// exportés sont en lecture seule côté importateur.
let _msgInteractions = 0;
// Date du dernier changement d'état d'interaction. Entrer ou SORTIR d'une
// édition / d'un sélecteur d'emoji démonte l'élément qui avait le focus : Steam
// ré-entre alors dans la liste et pose le focus sur le dernier message, sans
// que l'utilisateur ait rien fait. Le chat plein écran s'en sert pour ne pas
// confondre ce rebond avec un vrai déplacement du curseur (David #21).
let _lastInteractionAt = 0;
export const noteMessageInteraction = (active: boolean) => {
  _msgInteractions += active ? 1 : -1;
  if (_msgInteractions < 0) _msgInteractions = 0;
  _lastInteractionAt = Date.now();
};
export const isInteractingWithMessage = () => _msgInteractions > 0;
export const lastMessageInteractionAt = () => _lastInteractionAt;

// Message actuellement SÉLECTIONNÉ (focus manette), partagé de la même façon.
// Agir sur un message n'est pas la seule raison de ne pas vouloir que la vue
// bouge : le simple fait d'en sélectionner un plus haut suffit (David #21 —
// "select a specific message, it doesnt stop the chat, making it go up"). Le
// seuil en pixels ne peut PAS détecter ce cas : sélectionner un message déjà
// visible ne scrolle rien, la liste reste collée en bas et le message suivant
// l'arrache quand même.
//
// Seules les PRISES de focus notifient (`_focusListener`), jamais les pertes :
// c'est le déplacement volontaire du curseur qui informe, alors qu'un blur
// arrive aussi quand le message focusé se démonte. Sans ça, l'auto-scroll se
// couperait tout seul en lecture passive : le focus reste sur le message qui
// était le dernier au moment de l'ouverture, la liste grandit dessous, et il
// suffirait de comparer les identifiants pour croire à tort que l'utilisateur
// est remonté dans l'historique.
let _focusedMsgId: string | null = null;
let _focusListener: ((id: string) => void) | null = null;
export const noteMessageFocus = (id: string, active: boolean) => {
  if (active) {
    _focusedMsgId = id;
    _focusListener?.(id);
  } else if (_focusedMsgId === id) {
    _focusedMsgId = null;
  }
};
export const onMessageFocus = (cb: (id: string) => void) => {
  _focusListener = cb;
  return () => { if (_focusListener === cb) _focusListener = null; };
};
// Throttle du signal "en train d'écrire" sortant, partagé lui aussi : au plus
// une requête toutes les ~8s quel que soit l'endroit où l'on tape.
let _lastTypingSent = 0;
export const notifyTypingThrottled = (channelId: string) => {
  const now = Date.now();
  if (now - _lastTypingSent < 8000) return;
  _lastTypingSent = now;
  call("send_typing", channelId).catch(() => {});
};

interface TextChannel { id: string; name: string; type: number; threads?: ThreadInfo[]; }
interface Guild { id: string; name: string; icon: string | null; folder?: GuildFolder | null; channels: TextChannel[]; voice: VoiceChannel[]; hidden?: boolean; }

// Fil sous son salon dans le QAM (#100) : rangée `sub`, décalée.
function QamThreadRow({ thread, onOpen }: { thread: ThreadInfo; onOpen: (t: ThreadInfo) => void }) {
  const { px } = useQamUi();
  return (
    <div style={{ marginTop: px(2), marginLeft: px(14) }}>
      <RowBtn sub onClick={() => onOpen(thread)}>
        <span style={{ opacity: 0.55, flexShrink: 0, display: "flex" }}><IcThread /></span>
        <span style={{ flex: 1, textAlign: "left", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", opacity: thread.archived ? 0.6 : 1 }}>{thread.name}</span>
        {thread.archived && <span style={{ opacity: 0.5, fontSize: px(10), flexShrink: 0 }}>{t("thread_archived")}</span>}
      </RowBtn>
    </div>
  );
}

// Rangée et bouton du QAM pour la liste des fils.
const QamRow: RowComp = ({ onClick, active, children }) => <RowBtn sub active={active} onClick={onClick}>{children}</RowBtn>;
const QamBtn: BtnComp = ({ onClick, on, disabled, children }) => <div style={{ flexShrink: 0 }}><InlineBtn on={on} disabled={disabled} onClick={onClick}><span style={{ padding: "0 8px", whiteSpace: "nowrap" }}>{children}</span></InlineBtn></div>;

function QamThreadList({ channelId, channelName, forum, onOpen }: { channelId: string; channelName: string; forum: boolean; onOpen: (t: ThreadInfo) => void }) {
  const { px } = useQamUi();
  return <div style={{ marginLeft: px(14) }}><ThreadBrowser channelId={channelId} channelName={channelName} forum={forum} onOpen={onOpen} Row={QamRow} Btn={QamBtn} size={px(12)} /></div>;
}
export interface MsgImage { url: string; proxy_url: string; w: number; h: number; }
export interface MsgVideo { url: string; proxy_url: string; w: number; h: number; filename?: string; }
export interface MsgFile { url: string; filename?: string; size?: number; }
export interface MsgReaction { emoji: string; count: number; me: boolean; }
export interface Message {
  id: string; author: string; author_id: string; avatar: string | null;
  bot: boolean; content: string; ts: string | null;
  images: MsgImage[]; videos?: MsgVideo[]; docs?: MsgFile[]; files: number; reactions?: MsgReaction[];
  reply_to?: { author: string; content: string } | null;
  // Jeton de mention (<@id>, <@&id>, <#id>) → libellé lisible (@pseudo, #salon).
  mentions?: Record<string, string>;
}

export const Btn = DialogButton as any;

import { openUrl } from "../openLink";
export { openUrl } from "../openLink";

// Miniature légère via le CDN média Discord (redimensionne côté serveur → peu de data).
export const thumbUrl = (img: MsgImage) => {
  const base = img.proxy_url || img.url;
  return base + (base.includes("?") ? "&" : "?") + "width=240&height=240";
};

// Message qui prolonge le précédent (même auteur, moins de cinq minutes, pas une
// réponse) : on ne répète ni la photo ni le pseudo, comme dans Discord.
export const continuesPrevious = (prev: Message | undefined, m: Message): boolean => {
  if (!prev || m.reply_to || prev.author_id !== m.author_id || prev.author !== m.author) return false;
  const gap = new Date(m.ts ?? "").getTime() - new Date(prev.ts ?? "").getTime();
  return gap >= 0 && gap < 5 * 60_000;
};

// Extrait les liens http(s) du texte (dédupliqués, sans la ponctuation finale).
const URL_RE = /(https?:\/\/[^\s<>"')]+)/g;
const extractLinks = (text: string): string[] => {
  const out: string[] = [];
  for (const m of text.matchAll(URL_RE)) {
    const u = m[1].replace(/[.,;:!?]+$/, "");
    if (!out.includes(u)) out.push(u);
  }
  return out;
};
// Libellé court et lisible d'un lien (hôte + début de chemin).
const shortLink = (url: string) => {
  try { const u = new URL(url); const p = u.pathname !== "/" ? u.pathname : ""; const s = u.host + p; return s.length > 38 ? s.slice(0, 37) + "…" : s; }
  catch { return url.length > 38 ? url.slice(0, 37) + "…" : url; }
};

// Couleur stable par auteur (comme Discord, agréable à scanner).
const NAME_COLORS = ["#5865f2", "#23a55a", "#f0b232", "#eb459e", "#f23f43", "#00a8fc", "#9b59b6"];
export const colorFor = (id: string) => {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return NAME_COLORS[h % NAME_COLORS.length];
};
export const shortTime = (ts: string | null) => {
  if (!ts) return "";
  try { const d = new Date(ts); return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }); } catch { return ""; }
};

// Discord place les emojis custom du serveur DANS le texte sous la forme
// `<:nom:id>` (statique) ou `<a:nom:id>` (animé). Sans traitement ils
// s'affichaient littéralement dans le message (retour David #21). On remplace
// chaque token par l'image CDN correspondante (webp statique / gif animé), le
// reste du texte est laissé tel quel. Marche sans charger la liste d'emojis de
// la guilde : l'id suffit à construire l'URL.
const CUSTOM_EMOJI_RE = /<(a)?:(\w+):(\d+)>|<(@!?|@&|#)(\d+)>/g;
// Mention non résolue (auteur hors cache, rôle supprimé) : libellé neutre
// plutôt que l'identifiant brut.
const MENTION_FALLBACK: Record<string, string> = { "@": "@?", "@!": "@?", "@&": "@?", "#": "#?" };

// #132 : texte d'un message tel qu'un lecteur d'écran doit le dire. Mêmes
// jetons que renderContent, rendus en texte : `:nom:` pour un emoji serveur,
// le nom résolu pour une mention.
export function spokenContent(text: string, mentions?: Record<string, string>): string {
  return (text || "").replace(CUSTOM_EMOJI_RE, (_all, _a, emoji, _id, kind, id) => {
    if (emoji) return `:${emoji}:`;
    const name = mentions?.[id];
    if (!name) return MENTION_FALLBACK[kind] ?? "";
    return kind === "#" ? `#${name}` : `@${name}`;
  });
}

// #132 : ce qu'annonce l'arrêt d'un message : « Sam, 14:02, réponse à Alex :
// texte, 2 pièces jointes ».
export function messageLabel(m: Message): string {
  const head = [t("a11y_msg", { author: m.author || "?", time: shortTime(m.ts) }).replace(/, $/, "")];
  if (m.reply_to?.author) head.push(t("a11y_msg_reply", { name: m.reply_to.author }));
  const n = (m.images?.length ?? 0) + (m.videos?.length ?? 0) + (m.docs?.length ?? 0)
    || (m.files ?? 0);
  const text = spokenContent(m.content || "", m.mentions).trim();
  const tail = [text, n === 1 ? t("a11y_msg_attach_one") : n > 1 ? t("a11y_msg_attach", { count: n }) : ""]
    .filter(Boolean).join(", ");
  return tail ? `${head.join(", ")}: ${tail}` : head.join(", ");
}

export function renderContent(text: string, mentions?: Record<string, string>, myId?: string): Array<string | JSX.Element> {
  const out: Array<string | JSX.Element> = [];
  let last = 0;
  let m: RegExpExecArray | null;
  CUSTOM_EMOJI_RE.lastIndex = 0;
  while ((m = CUSTOM_EMOJI_RE.exec(text)) !== null) {
    if (m.index > last) out.push(text.slice(last, m.index));
    if (m[4]) {
      const tok = m[0];
      const self = !!myId && (m[4] === "@" || m[4] === "@!") && m[5] === myId;
      out.push(
        <span key={`m${m.index}`} style={{
          borderRadius: 3, padding: "0 2px", fontWeight: 500,
          background: self ? "rgba(240,178,50,0.28)" : "rgba(88,101,242,0.30)",
          color: self ? "#ffe7a8" : "#c9cdfb",
        }}>
          {mentions?.[tok] || MENTION_FALLBACK[m[4]]}
        </span>,
      );
      last = m.index + tok.length;
      continue;
    }
    const [, animated, name, id] = m;
    const ext = animated ? "gif" : "webp";
    out.push(
      <img
        key={`e${m.index}-${id}`}
        src={`https://cdn.discordapp.com/emojis/${id}.${ext}?size=48`}
        alt={`:${name}:`}
        title={`:${name}:`}
        style={{ height: "1.35em", width: "auto", verticalAlign: "-0.25em", objectFit: "contain" }}
      />,
    );
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out.length ? out : [text];
}

// Émojis de réaction rapide (Unicode standard uniquement, cf. mapMsg côté JS —
// pas d'emoji custom serveur, ça demanderait de charger la liste d'émojis de
// la guilde, hors scope).
const QUICK_EMOJIS = ["👍", "❤️", "😂", "😮", "😢", "🔥"];

// Motif d'un échec d'action sur un message, ou null si l'appel a réussi.
//
// Le motif arrive dans la VALEUR de retour (`{ok:false, error}` posé par
// `_msg_action` côté main.py) et non dans une exception : Decky réécrit le
// texte des exceptions Python en un « Python Exception » générique avant de
// le rendre au frontend. Vérifié en simulant un refus d'édition — l'erreur
// rouge s'affichait sans aucun motif, ni à l'écran ni dans les logs, ce qui
// laissait le #21 exactement aussi opaque qu'avant. Une exception reste
// possible (backend injoignable, onglet Discord mort) : les appelants
// gardent donc leur `.catch`, et les deux chemins finissent en rouge.
export const failReason = (res: unknown): string | null => {
  const r = res as { ok?: boolean; error?: unknown } | null;
  if (!r || typeof r !== "object" || r.ok !== false) return null;
  return String(r.error ?? "") || "?";
};

// Un message. `Btn` (DialogButton), PAS un `Focusable` brut : un simple
// Focusable avec onFocus/onGamepadFocus perd son statut d'arrêt de nav dès
// qu'un autre vrai composant interactif (lien Btn, image Focusable+onActivate)
// est présent ailleurs dans la liste — seuls ces derniers restaient atteignables
// (retour user, régression du 1er essai). DialogButton est le SEUL composant
// utilisé pour le tracking de focus custom partout ailleurs dans ce fichier/
// VoiceChatViews (`focusHalo`) : on suit exactement le même pattern ici.
// Une pièce jointe non média : nom, taille, et un geste pour l'enregistrer.
// En aperçu QAM (`passive`) la ligne se lit mais ne se focus pas — comme les
// vignettes — sinon elle deviendrait un arrêt de navigation dans un aperçu qui
// n'est pas fait pour être parcouru.
function FileRow({ file, passive }: { file: MsgFile; passive?: boolean }) {
  const { px } = useQamUi();
  const [state, setState] = useState<"idle" | "busy" | "done" | "fail">("idle");
  const [why, setWhy] = useState("");
  const [focused, setFocused] = useState(false);
  const name = file.filename || file.url.split("/").pop() || "";
  const size = humanSize(file.size);
  const save = async () => {
    if (state === "busy" || state === "done") return;
    setState("busy");
    const r = await saveAttachment(file.url, file.filename);
    setWhy(r.ok ? "" : (r.why || ""));
    setState(r.ok ? "done" : "fail");
  };
  const suffix = state === "busy" ? " · " + t("media_saving")
    : state === "done" ? " · " + t("media_saved")
    : state === "fail" ? " · " + (why || t("media_save_failed"))
    : "";
  const body = (
    <span style={{
      fontSize: px(11), color: state === "fail" ? "#ffcc66" : "#cfd3dc",
      wordBreak: "break-all", lineHeight: 1.3,
    }}>
      <IcPaperclip /> {name}{size ? ` (${size})` : ""}{suffix}
    </span>
  );
  if (passive) return <div style={{ opacity: 0.7, marginTop: 2 }}>{body}</div>;
  return (
    <Focusable noFocusRing
      onActivate={save}
      onClick={save}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      onGamepadFocus={() => setFocused(true)}
      onGamepadBlur={() => setFocused(false)}
      style={{
        display: "block", marginTop: 2, padding: `${px(2)}px ${px(4)}px`, borderRadius: 4,
        background: focused ? "rgba(88,101,242,0.22)" : "transparent",
        ...focusHalo(ACCENT, focused, 1.0),
      }}
    >
      {body}
    </Focusable>
  );
}

// Copie dans le presse-papier depuis le gamemode. Mesuré sur cette machine :
// `navigator.clipboard.writeText` EXISTE et le contexte est bien sécurisé
// (https://steamloopback.host), mais il refuse dès que le document n'a pas le
// focus — ce qui arrive en permanence dans le QAM, où le focus appartient à la
// fenêtre de jeu. `document.execCommand('copy')` sur un textarea temporaire,
// lui, répond ok dans cette même situation. On essaie donc le moderne d'abord
// et on retombe systématiquement sur l'ancien, qui est ici le chemin fiable.
// Le clavier Steam sait déjà coller ; il ne sait ni copier ni couper (#47).
export async function copyText(text: string): Promise<boolean> {
  try {
    await (navigator as any).clipboard.writeText(text);
    return true;
  } catch {
    // Rien à signaler : c'est le cas nominal quand le document n'a pas le focus.
  }
  try {
    const ta = document.createElement("textarea");
    ta.value = text;
    // Hors écran plutôt que display:none — un textarea non rendu n'est pas
    // sélectionnable, donc la copie ne partirait pas.
    ta.style.cssText = "position:fixed;top:-1000px;left:-1000px;opacity:0";
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    ta.remove();
    return ok;
  } catch {
    return false;
  }
}

export function MessageRow({ m, channelId, isMine, grouped, passive, preferred, onLocalUpdate, onLocalDelete, onReply }: {
  m: Message; channelId?: string; isMine?: boolean;
  // Prolonge le message du dessus : voir continuesPrevious.
  grouped?: boolean;
  // `passive` : la ligne reste un arrêt de nav (on doit pouvoir remonter le fil
  // depuis le QAM) mais ne contient AUCUN arrêt interne — ni lien ni image
  // focusable. Un seul cran = un message, jamais un sous-élément, ce qui rend
  // l'aperçu prévisible au stick ; liens et images s'ouvrent en plein écran.
  passive?: boolean;
  // `preferred` : cible d'entrée du conteneur (cf. PREFERRED_CHILD). Posée sur
  // le message le PLUS RÉCENT de l'aperçu QAM. Sans elle, l'entrée par le haut
  // — en descendant depuis la liste des salons — atterrissait sur le message le
  // plus ANCIEN et arrachait la vue vers le haut, alors que l'aperçu venait de
  // se caler sur les récents (retour user 24/07). `navEntryPreferPosition=LAST`
  // ne corrigeait que l'entrée par le BAS (le cas du plein écran, où l'on
  // arrive depuis le champ de saisie) ; PREFERRED_CHILD vaut dans les DEUX sens.
  preferred?: boolean;
  onLocalUpdate?: (patch: Partial<Message>) => void;
  onLocalDelete?: () => void;
  onReply?: () => void;
}) {
  const myId = useSteamcordState()?.me?.id;
  const [focused, setFocused] = useState(false);
  const [editing, setEditing] = useState(false);
  const [editDraft, setEditDraft] = useState(m.content);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [pickingEmoji, setPickingEmoji] = useState(false);
  const [busy, setBusy] = useState(false);
  // "" | "ok" | "ko" — l'étiquette du bouton Copier pendant deux secondes.
  const [copied, setCopied] = useState("");
  // Motif du dernier échec d'action sur CE message (édition, suppression,
  // réaction). Ces appels avalaient leur erreur en silence : l'utilisateur
  // voyait "rien ne se passe" et aucun log ne disait pourquoi (David #21).
  const [actionError, setActionError] = useState<string | null>(null);
  const { px } = useQamUi();
  const av = px(22);
  const links = extractLinks(m.content || "");
  const videos = m.videos || [];
  const docs = m.docs || [];
  const hasBody = !!m.content || (m.images?.length ?? 0) > 0 || videos.length > 0
    || docs.length > 0 || (m.files ?? 0) > 0;
  const firstMedia = m.images?.[0]
    ? { kind: "image" as const, url: m.images[0].url }
    : videos[0]
      ? { kind: "video" as const, url: videos[0].url, label: videos[0].filename }
      : null;

  const spoken = messageLabel(m);

  // Tant qu'on agit sur CE message (édition / choix d'emoji / confirmation de
  // suppression), on signale une interaction en cours : le chat plein écran
  // ne recolle plus en bas, pour ne pas arracher la vue à l'arrivée d'un
  // nouveau message (David #21). Décrémenté à la sortie du mode ou au démontage.
  const interacting = editing || pickingEmoji || confirmingDelete;
  useEffect(() => {
    if (!interacting) return;
    noteMessageInteraction(true);
    return () => noteMessageInteraction(false);
  }, [interacting]);

  // Sélection (focus) de CE message — le chat plein écran s'en sert pour savoir
  // si le curseur est resté sur le dernier message ou si l'utilisateur est
  // remonté dans l'historique. Branché sur l'état `focused` déjà tenu pour le
  // halo, donc valable quelle que soit la variante de ligne rendue plus bas
  // (Btn focusable ou <div> qui reçoit le focus d'un enfant par bubbling).
  useEffect(() => {
    if (!focused) return;
    noteMessageFocus(m.id, true);
    return () => noteMessageFocus(m.id, false);
  }, [focused, m.id]);

  // Les trois actions ci-dessous appliquent leur effet AVANT la réponse (la
  // manette doit rester nerveuse), mais REVIENNENT en arrière si l'appel
  // échoue : afficher un état que le serveur a refusé est pire que l'attente,
  // puisque le prochain rafraîchissement le reprend sans explication.
  const toggleReaction = (r: MsgReaction) => {
    if (!channelId || busy) return;
    setBusy(true);
    setActionError(null);
    const method = r.me ? "remove_reaction" : "add_reaction";
    const before = m.reactions || [];
    onLocalUpdate?.({
      reactions: before.map((x) => x.emoji === r.emoji
        ? { ...x, me: !x.me, count: x.count + (x.me ? -1 : 1) }
        : x),
    });
    call(method, channelId, m.id, r.emoji)
      .then((res) => {
        const bad = failReason(res);
        if (bad) { onLocalUpdate?.({ reactions: before }); setActionError(errText(bad)); }
      })
      .catch((e) => { onLocalUpdate?.({ reactions: before }); setActionError(errText(e)); })
      .finally(() => setBusy(false));
  };

  const addQuickReaction = (emoji: string) => {
    if (!channelId || busy) return;
    setPickingEmoji(false);
    setBusy(true);
    setActionError(null);
    const before = m.reactions || [];
    const existing = before.find((x) => x.emoji === emoji);
    const reactions = existing
      ? before.map((x) => x.emoji === emoji ? { ...x, me: true, count: x.count + (x.me ? 0 : 1) } : x)
      : [...before, { emoji, count: 1, me: true }];
    onLocalUpdate?.({ reactions });
    call("add_reaction", channelId, m.id, emoji)
      .then((res) => {
        const bad = failReason(res);
        if (bad) { onLocalUpdate?.({ reactions: before }); setActionError(errText(bad)); }
      })
      .catch((e) => { onLocalUpdate?.({ reactions: before }); setActionError(errText(e)); })
      .finally(() => setBusy(false));
  };

  // L'éditeur reste OUVERT sur échec, avec le texte saisi et le motif : le
  // fermer ferait disparaître la saisie en plus de l'erreur.
  const saveEdit = () => {
    if (!channelId || busy || !editDraft.trim()) return;
    setBusy(true);
    setActionError(null);
    call("edit_message", channelId, m.id, editDraft.trim())
      .then((res) => {
        const bad = failReason(res);
        if (bad) { setActionError(errText(bad)); return; }
        onLocalUpdate?.({ content: editDraft.trim() }); setEditing(false);
      })
      .catch((e) => setActionError(errText(e)))
      .finally(() => setBusy(false));
  };

  const doDelete = () => {
    if (!channelId || busy) return;
    if (!confirmingDelete) {
      setConfirmingDelete(true);
      setTimeout(() => setConfirmingDelete(false), 4000);
      return;
    }
    setBusy(true);
    setActionError(null);
    call("delete_message", channelId, m.id)
      .then((res) => {
        const bad = failReason(res);
        if (bad) { setActionError(errText(bad)); setBusy(false); return; }
        onLocalDelete?.();
      })
      .catch((e) => { setActionError(errText(e)); setBusy(false); });
  };

  // Un message avec lien(s)/image(s) — ou la rangée réactions/édition, toujours
  // présente quand `channelId` est fourni (mode plein écran) — a déjà ses
  // propres arrêts de nav internes (Btn de lien, Focusable d'image, bouton "+"
  // réaction…) — un Btn englobant SANS action au-dessus les rendait
  // inatteignables au bouton A (bouton imbriqué dans un bouton, retour user
  // #20 : "j'appuie sur A sur le lien, rien ne se passe"). Le wrapper englobant
  // n'est un Btn (= son propre arrêt de nav) que pour les messages qui n'ont
  // RIEN d'autre de focusable : les messages plats du mode rapide QAM (sans
  // `channelId`, donc sans puces d'action) — sans quoi ils ne seraient pas des
  // arrêts de nav du tout et le stick les sauterait (bug d'origine de #17).
  const hasInteractiveChild = !passive && (!!channelId || links.length > 0
    || (m.images?.length ?? 0) > 0 || videos.length > 0 || docs.length > 0);

  // Bulle. Dans le menu rapide elle épouse son texte, les miennes à droite ; en
  // grand, pleine largeur, car chaque message porte sa rangée d'actions.
  const mine = !!isMine;
  const rowStyle = {
    display: "block", textAlign: "left" as const, color: "#fff",
    width: passive ? "fit-content" : "100%", maxWidth: passive ? "90%" : "100%", minWidth: 0,
    margin: `${px(grouped ? 3 : 8)}px 0 0 ${passive && mine ? "auto" : "0"}`,
    fontSize: px(14), lineHeight: 1.35, minHeight: 0, height: "auto",
    borderRadius: px(12), padding: `${px(6)}px ${px(10)}px`, boxSizing: "border-box" as const,
    background: mine ? hexA(ACCENT, focused ? 0.5 : 0.3) : focused ? "rgba(255,255,255,0.12)" : PANEL_BG,
    border: mine ? `1px solid ${hexA(ACCENT, 0.5)}` : PANEL_BORDER,
    ...listHalo(focused),
    // En grand, le blanc est pris par la puce ou l'en-tête qui a le focus.
    ...(focused && hasInteractiveChild ? { boxShadow: `0 0 0 2px ${ACCENT}` } : {}),
  };

  const head = (
    <>
      {m.reply_to && (
        <div style={{ display: "flex", gap: px(5), fontSize: px(11), opacity: 0.7, marginBottom: px(4),
          paddingLeft: px(7), borderLeft: `${px(2)}px solid rgba(255,255,255,0.35)` }}>
          <span style={{ fontWeight: 600, flexShrink: 0, maxWidth: "50%", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{m.reply_to.author}</span>
          <span style={{ minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{renderContent(m.reply_to.content, m.mentions, myId)}</span>
        </div>
      )}
      {/* Mes bulles du menu rapide se reconnaissent à leur côté et à leur
          couleur : l'heure suffit. */}
      {!grouped && <div style={{ display: "flex", alignItems: "center", gap: px(6), marginBottom: px(3), minWidth: 0 }}>
      {!(passive && mine) && <><img alt=""
        src={m.avatar
          ? `https://cdn.discordapp.com/avatars/${m.author_id}/${m.avatar}.webp?size=64`
          : `https://cdn.discordapp.com/embed/avatars/0.png`}
        width={av} height={av}
        style={{
          width: av, height: av, borderRadius: "50%", flexShrink: 0, objectFit: "cover", objectPosition: "center",
        }}
      />
      <span style={{ color: mine ? "#fff" : colorFor(m.author_id), fontSize: px(13), fontWeight: 700, minWidth: 0,
        overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{m.author}</span>
      {m.bot && <span style={{ fontSize: px(9), background: ACCENT, color: "#fff", borderRadius: px(4), padding: `0 ${px(4)}px`, flexShrink: 0 }}>BOT</span>}</>}
      <span style={{ opacity: 0.6, fontSize: px(10), flexShrink: 0 }}>{shortTime(m.ts)}</span>
      </div>}

      {editing ? (
        <div className="sc-text">
          <TextField {...{ "aria-label": t("message_placeholder") } as any} value={editDraft} onChange={(e: any) => setEditDraft(e?.target?.value ?? "")} />
          <Focusable className="sc-act" flow-children="row" navEntryPreferPosition={NavEntryPositionPreferences.MAINTAIN_X} style={{ display: "flex", gap: px(6), marginTop: px(6) }}>
            <Btn disabled={busy || !editDraft.trim()} onClick={saveEdit} style={{ flex: 1, minWidth: 0 }}>{t("save")}</Btn>
            <Btn disabled={busy} onClick={() => { setEditing(false); setEditDraft(m.content); }} style={{ flex: 1, minWidth: 0 }}>{t("cancel")}</Btn>
          </Focusable>
        </div>
      ) : (
        m.content
          ? <div style={{ overflowWrap: "anywhere", whiteSpace: "pre-wrap" }}>{renderContent(m.content, m.mentions, myId)}</div>
          : (!hasBody && <div style={{ opacity: 0.4, fontStyle: "italic" }}>—</div>)
      )}
    </>
  );

  const tail = (
    <>
      {/* Motif d'échec de la dernière action sur ce message. Reste affiché
          jusqu'à la tentative suivante : c'est la seule trace que l'utilisateur
          (et nous, via une capture) ait de ce qui a été refusé. */}
      {actionError && (
        <div style={{ marginTop: px(4), fontSize: px(11), color: "#ff8a8c", overflowWrap: "anywhere" }}>{actionError}</div>
      )}

      {/* Miniatures : clic → même modale plein écran que les flux live. */}
      {m.images?.length > 0 && (
        <Focusable flow-children="row" navEntryPreferPosition={NavEntryPositionPreferences.MAINTAIN_X} style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 4 }}>
          {m.images.map((img, i) => {
            const thumb = (
              <img
                src={thumbUrl(img)} alt={t("a11y_msg_attach_one")}
                style={{ width: px(160), maxWidth: "100%", height: "auto", maxHeight: px(200), display: "block", borderRadius: px(8), objectFit: "cover" }}
              />
            );
            const open = () => openMediaLightbox({ kind: "image", url: img.url });
            return passive ? (
              <div key={i} style={{ display: "inline-block", borderRadius: 6 }}>{thumb}</div>
            ) : (
              <Focusable
                key={i}
                onActivate={open}
                onClick={open}
                style={{ display: "inline-block", borderRadius: 6, padding: 0, margin: 0 }}
              >
                {thumb}
              </Focusable>
            );
          })}
        </Focusable>
      )}

      {videos.length > 0 && (
        <Focusable flow-children="row" navEntryPreferPosition={NavEntryPositionPreferences.MAINTAIN_X} style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 4 }}>
          {videos.map((v, i) => {
            const open = () => openMediaLightbox({ kind: "video", url: v.url, label: v.filename });
            const tile = (
              <div style={{
                position: "relative", width: px(180), maxWidth: "100%", height: px(102),
                background: "#000", borderRadius: px(8), overflow: "hidden",
              }}>
                <video
                  src={v.url}
                  muted
                  preload="metadata"
                  style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}
                />
                <div style={{
                  position: "absolute", inset: 0, display: "flex",
                  alignItems: "center", justifyContent: "center",
                  color: "#fff", fontSize: px(22), background: "rgba(0,0,0,0.25)",
                }}>▶</div>
              </div>
            );
            return passive ? (
              <div key={`v${i}`}>{tile}</div>
            ) : (
              <Focusable
                key={`v${i}`}
                onActivate={open}
                onClick={open}
                style={{ display: "inline-block", borderRadius: 6, padding: 0, margin: 0 }}
              >
                {tile}
              </Focusable>
            );
          })}
        </Focusable>
      )}

      {/* Liens cliquables → navigateur gamemode Steam. En aperçu QAM, le lien
          reste VISIBLE (on doit voir qu'il y en a un) mais n'est plus un arrêt
          de nav : on l'ouvre depuis le chat plein écran. */}
      {links.map((u, i) => {
        const label = (
          <>
            <span><IcLink /></span><span style={{ flex: 1, textAlign: "left", color: "#7cc8ff", minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{shortLink(u)}</span>
          </>
        );
        const linkStyle = { width: "100%", minWidth: 0, minHeight: 0, boxSizing: "border-box", padding: `${px(5)}px ${px(8)}px`, fontSize: px(11),
          display: "flex", gap: px(6), alignItems: "center", borderRadius: px(8), background: "rgba(0,0,0,0.25)" } as const;
        return passive
          ? <div key={`l${i}`} style={{ ...linkStyle, marginTop: px(5) }}>{label}</div>
          : <div key={`l${i}`} className="sc-act" style={{ marginTop: px(5) }}><Btn noFocusRing onClick={() => openUrl(u)} style={linkStyle}>{label}</Btn></div>;
      })}

      {/* Pièces jointes ni image ni vidéo : une ligne PAR fichier, activable
          pour l'enregistrer. Avant, c'était un compteur muet — on voyait qu'il y
          avait deux fichiers sans pouvoir ni les nommer ni les récupérer (#43).
          Repli sur l'ancien compteur si le client injecté est plus ancien que le
          frontend et n'envoie pas encore `docs`. */}
      {docs.length > 0 ? (
        <div style={{ marginTop: 3 }}>
          {docs.map((f, i) => (
            <FileRow key={`f${i}`} file={f} passive={passive} />
          ))}
        </div>
      ) : m.files > 0 ? (
        <div style={{ opacity: 0.7, fontSize: px(11), marginTop: px(3) }}><IcPaperclip /> {m.files}</div>
      ) : null}

      {/* Réactions existantes (clic = ajouter/retirer la sienne) + bouton "+"
          pour en ajouter une nouvelle parmi un petit set d'émojis courants. */}
      {channelId && (
        <Focusable flow-children="row" navEntryPreferPosition={NavEntryPositionPreferences.MAINTAIN_X}
          style={{ display: "flex", flexWrap: "wrap", gap: 4, marginTop: 4, alignItems: "center" }}>
          {(m.reactions || []).map((r) => (
            <ReactionPill key={r.emoji} r={r} disabled={busy} onClick={() => toggleReaction(r)} />
          ))}
          <ChipBtn label={t("a11y_react_to", { name: m.author || "?" })} disabled={busy} onClick={() => setPickingEmoji((v) => !v)}>+</ChipBtn>
          {onReply && !editing && (
            <ChipBtn label={t("a11y_reply_to", { name: m.author || "?" })} disabled={busy} onClick={onReply}>{t("reply")}</ChipBtn>
          )}
          {/* Copier : le clavier Steam colle mais ne copie pas, donc récupérer
              un lien ou un code posté dans un salon était impossible (#47).
              Rien à copier sur un message sans texte : pas de bouton. */}
          {!!m.content && !editing && (
            <ChipBtn disabled={busy} onClick={async () => {
              const ok = await copyText(m.content);
              setCopied(ok ? "ok" : "ko");
              setTimeout(() => setCopied(""), 2000);
            }}>
              {copied === "ok" ? t("copied") : copied === "ko" ? t("copy_failed") : t("copy")}
            </ChipBtn>
          )}
          {/* Transférer : le texte ET les liens des pièces jointes partent
              ensemble — transférer une image sans l'image n'aurait aucun sens. */}
          <ChipBtn disabled={busy} onClick={() => openForward({
            author: m.author,
            content: m.content || "",
            urls: [
              ...(m.images || []).map((i) => i.url),
              ...videos.map((v) => v.url),
              ...docs.map((d) => d.url),
            ],
          })}>{t("forward")}</ChipBtn>
          {isMine && !editing && (
            <>
              <ChipBtn disabled={busy} onClick={() => setEditing(true)}>{t("edit")}</ChipBtn>
              <ChipBtn disabled={busy} onClick={doDelete} color={confirmingDelete ? "#ed4245" : undefined}>
                {confirmingDelete ? t("confirm_delete") : t("delete")}
              </ChipBtn>
            </>
          )}
        </Focusable>
      )}
      {pickingEmoji && (
        <Focusable flow-children="row" navEntryPreferPosition={NavEntryPositionPreferences.MAINTAIN_X} style={{ display: "flex", gap: 4, marginTop: 3 }}>
          {QUICK_EMOJIS.map((e) => (
            <ChipBtn key={e} disabled={busy} onClick={() => addQuickReaction(e)}>{e}</ChipBtn>
          ))}
        </Focusable>
      )}
    </>
  );

  if (hasInteractiveChild) {
    // <div> simple, PAS un arrêt de nav lui-même : le halo suit quand même le
    // focus d'un enfant (lien/image/réaction) car React fait remonter
    // onFocus/onBlur par bubbling (focusin/focusout) depuis n'importe quel
    // descendant focusé.
    // #132 (suite) : la ligne est un conteneur « row » avec deux enfants,
    // l'en-tête et le groupe de puces. Droite/gauche passent de l'un à
    // l'autre ; haut/bas ne sont pas gérés par la ligne et remontent à la
    // liste, donc vont au message voisin, en entrant par son en-tête (FIRST).
    // Avant, les puces suivaient l'en-tête dans l'ordre haut/bas.
    // resetNavOnEntry (prop du Focusable de Steam, absente des types DFL) :
    // sans elle, revenir sur un message rend le focus à la dernière puce
    // utilisée au lieu de l'en-tête (mesuré au d-pad sur la BC-250).
    return (
      <Focusable data-msg-id={m.id} flow-children="row"
        navEntryPreferPosition={NavEntryPositionPreferences.FIRST}
        {...({ resetNavOnEntry: true } as any)}
        onFocus={() => setFocused(true)} onBlur={() => setFocused(false)} style={rowStyle}>
        {/* #132 : le message lui-même est un arrêt, AVANT ses puces : sans lui
            la manette sautait directement sur Répondre / réactions et le
            lecteur d'écran ne lisait jamais le texte. Aucune action au A ; il
            ne contient aucun élément interactif (renderContent ne rend que du
            texte), donc pas de bouton dans un bouton (#20). */}
        {editing ? head : (
          <Btn noFocusRing aria-label={spoken} preferredFocus={preferred} style={MSG_HEAD_STYLE}>
            {head}
          </Btn>
        )}
        <Focusable flow-children="column"
          navEntryPreferPosition={NavEntryPositionPreferences.FIRST}
          {...({ resetNavOnEntry: true } as any)}>
          {tail}
        </Focusable>
      </Focusable>
    );
  }

  return (
    <Btn noFocusRing
      aria-label={spoken}
      data-msg-id={m.id}
      preferredFocus={preferred}
      onClick={firstMedia ? () => openMediaLightbox(firstMedia) : undefined}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      onGamepadFocus={() => setFocused(true)}
      onGamepadBlur={() => setFocused(false)}
      style={rowStyle}
    >
      {head}
      {tail}
    </Btn>
  );
}

// `flex: "0 0 auto"` + `width: "auto"` explicites : un Btn (DialogButton) nu
// dans un conteneur flex garde sinon sa largeur interne par défaut (100%) tant
// que le flex-basis n'est pas forcé à une valeur non-"auto" — chaque puce/
// bouton se retrouvait plein-largeur, empilé au lieu d'être côte à côte
// (retour user #20, même famille que le bug soundboard/Envoyer déjà vu ce
// soir). `width:"auto"` en style inline gagne toujours sur un défaut interne
// en CSS classique, quelle que soit sa spécificité.
// ⚠️ Un essai précédent utilisait `flex-basis: "0%"` (pas "auto") pour aussi
// neutraliser une largeur minimale interne du DialogButton — mais un
// flex-basis EXPLICITE à 0% fixe la taille de base à zéro, et avec
// flex-grow:0 le bouton ne peut alors JAMAIS dépasser 0 : le texte
// (Répondre/Modifier/Supprimer) débordait sans jamais élargir sa boîte,
// empilant le texte de plusieurs puces au même endroit (capture user,
// texte illisible). `flex-basis: "auto"` redonne une taille de base basée
// sur le contenu (ce qui était voulu depuis le début) tout en gardant
// grow/shrink à 0 pour empêcher l'étirement plein-largeur.
const CHIP_SIZING = { flex: "0 0 auto", width: "auto", minWidth: 0 } as const;

// En-tête d'un message rendu comme arrêt de nav (#132) : aucun habillage de
// DialogButton, la ligne garde exactement son rendu texte ; le halo reste
// celui de la ligne entière (focus remonté par bubbling).
const MSG_HEAD_STYLE = {
  display: "block", width: "100%", textAlign: "left", margin: 0, padding: 0, minHeight: 0,
  background: "transparent", boxShadow: "none", border: "none", color: "inherit",
  fontSize: "inherit", lineHeight: "inherit", fontWeight: "inherit",
} as const;

function ReactionPill({ r, disabled, onClick }: { r: MsgReaction; disabled?: boolean; onClick: () => void }) {
  const [focused, setFocused] = useState(false);
  return (
    <Btn aria-label={`${r.emoji} · ${r.count}`} aria-pressed={!!r.me} noFocusRing
      disabled={disabled}
      onClick={onClick}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      onGamepadFocus={() => setFocused(true)}
      onGamepadBlur={() => setFocused(false)}
      style={{
        ...CHIP_SIZING,
        padding: "2px 9px", fontSize: 11, lineHeight: "16px", minHeight: 0, borderRadius: 10, display: "flex", gap: 4, alignItems: "center",
        background: r.me ? "rgba(88,101,242,0.35)" : "rgba(255,255,255,0.08)",
        border: r.me ? "1px solid " + ACCENT : "1px solid transparent",
        ...focusHalo(ACCENT, focused),
      }}
    >
      <span>{r.emoji}</span><span style={{ opacity: 0.8 }}>{r.count}</span>
    </Btn>
  );
}

// Petit bouton d'action générique (+, Répondre, Modifier, Supprimer…) — même
// recette que ReactionPill : fond + halo de focus explicites (jamais le
// rendu natif DialogButton, blanc-sur-blanc au repos sinon — retour user) et
// taille au contenu, pas 100% du conteneur flex.
export function ChipBtn({ disabled, onClick, color, label, children }: { disabled?: boolean; onClick: () => void; color?: string; label?: string; children: any }) {
  const [focused, setFocused] = useState(false);
  const c = color || ACCENT;
  return (
    <Btn aria-label={label} noFocusRing
      disabled={disabled}
      onClick={onClick}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      onGamepadFocus={() => setFocused(true)}
      onGamepadBlur={() => setFocused(false)}
      style={{
        ...CHIP_SIZING,
        // Padding vertical généreux + lineHeight explicite : les glyphes emoji
        // (police couleur) ignorent souvent le fontSize en-dessous d'une
        // taille de rendu minimale et débordaient du bouton avec un padding
        // trop serré (retour user, capture à l'appui).
        padding: "2px 7px", fontSize: 11, lineHeight: "16px", minHeight: 0, borderRadius: 10, color: "#fff",
        background: focused ? c : "rgba(255,255,255,0.08)",
        opacity: disabled ? 0.5 : 1,
        ...focusHalo(c, focused),
      }}
    >
      {children}
    </Btn>
  );
}

// Messagerie texte. `source` = "servers" (serveurs → salons texte) ou "dms"
// (conversations privées en texte). Les deux partagent la même vue de messages.
// #146 : la liste des serveurs donne aussi leurs salons vocaux (`voice`), et
// `onChat` dit au panneau qu'une conversation est ouverte : il s'efface alors.
const PREVIEW_LIST_ID = "steamcord-msg-preview";
// La liste du QAM est désormais navigable (mode rapide) : on ne recolle en bas
// que si l'utilisateur y était déjà, pour ne pas lui arracher la vue pendant
// qu'il remonte lire un lien/une photo. Le scroller étant en column-reverse
// (voir le rendu plus bas), scrollTop vaut 0 en bas et devient NÉGATIF en
// remontant — exactement comme la liste plein écran.
// ⚠️ Le NŒUD est passé en paramètre : `document.getElementById` renvoyait
// toujours `null` ici. Mesuré au CDP le 26/07 — le DOM du panneau vit dans la
// fenêtre QuickAccess, celui de la modale dans la fenêtre Big Picture, alors que
// le code du plugin tourne dans SharedJSContext. C'est le pendant, pour les
// RECHERCHES d'éléments, du piège déjà documenté sur les MESURES dans
// useFillHeight (Styled.tsx). Conséquence ici : `!el` était toujours vrai, donc
// `stick` toujours vrai — le QAM se recollait en bas quoi qu'il arrive.
const isPreviewNearBottom = (el: HTMLElement | null) => !el || -el.scrollTop < 80;
// Recolle au dernier message. En column-reverse l'ancrage est natif : ce
// rappel ne sert qu'à rattraper les quelques pixels de dérive que Chromium
// laisse parfois après une insertion (même constat qu'en plein écran).
const scrollPreviewBottom = (el: HTMLElement | null) => setTimeout(() => {
  if (el) el.scrollTop = 0;
}, 50);

export function TextChat({ source, voice = true, onChat, onExpand }: {
  source: "servers" | "dms"; voice?: boolean; onChat?: (open: boolean) => void;
  onExpand?: (chat: { channelId: string; name: string; isDm: boolean }, onClosed: () => void) => void;
}) {
  const myId = useSteamcordState()?.me?.id;
  const fillList = useFillHeight();
  const { px } = useQamUi();
  // Borner le panneau entier : seule la liste rétrécit/défile, pas la saisie.
  const chatPanel = useChatPanelHeight();
  // On garde le nœud du scroller d'aperçu : voir isPreviewNearBottom.
  const previewElRef = useRef<HTMLDivElement | null>(null);
  // Descendre depuis la liste des salons doit arriver DIRECTEMENT sur la zone de
  // saisie (retour user 26/07). Mesuré au CDP : `PREFERRED_CHILD` fonctionne bien
  // — on atterrit sur le message le PLUS RÉCENT — mais ça fait quand même un
  // arrêt de trop avant le composer. On ne supprime cet arrêt QUE dans le sens
  // descendant : en remontant depuis la saisie, on veut au contraire entrer sur
  // le dernier message puis remonter le fil un par un.
  // Le sens se lit sur `relatedTarget` (vérifié utilisable ici) : s'il vient de
  // la saisie, on ne touche à rien ; s'il vient d'ailleurs (donc du dessus), on
  // renvoie le focus sur la saisie.
  const previewRef = (el: HTMLDivElement | null) => {
    previewElRef.current = el;
    if (!el || (el as any).__scNavFwd) return;
    (el as any).__scNavFwd = true;
    el.addEventListener("focusin", (e: any) => {
      const from = e?.relatedTarget as HTMLElement | null;
      if (!from || el.contains(from)) return; // déplacement interne, ou entrée initiale
      // `parentElement.querySelector` et pas `document.…` : le panneau vit dans
      // la fenêtre QuickAccess, pas dans le document du plugin.
      const input = el.parentElement?.querySelector("input") as HTMLElement | null;
      if (!input || from === input) return;   // on vient d'en bas → on reste sur le dernier message
      // ⚠️ Au TICK SUIVANT, pas dans le focusin : voler le focus pendant que
      // Steam enregistre encore l'enfant courant du conteneur laisse sa mémoire
      // de focus incomplète — remonter d'un cran depuis la saisie retombait
      // alors sur l'AVANT-dernier message au lieu du dernier (mesuré au CDP le
      // 26/07). Même recette que le raccourci du plein écran.
      setTimeout(() => { try { input.focus(); } catch {} }, 0);
    });
  };
  const [guilds, setGuilds] = useState<Guild[] | null>(null);
  const { channels: dms, error: dmError } = useDmChannels<DMChannel>(source === "dms");
  const [expanded, setExpanded] = useState<string | null>(null);
  const [channel, setChannel] = useState<{ id: string; name: string; dm: boolean } | null>(null);
  const [messages, setMessages] = useState<Message[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Composer rapide du QAM (spec : QAM = lecture + réponse rapide ; tout le
  // reste — réactions, édition, captures… — reste exclusif au plein écran).
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [typingUser, setTypingUser] = useState<string | null>(null);
  // Réordonner/masquer les serveurs — même mécanisme (et mêmes prefs backend)
  // que la vue agrandie. Les MP ne sont pas concernés.
  const [showHidden, setShowHidden] = useState(false);
  const [editMode, setEditMode] = useState(false);
  // Salon dont la liste complète des fils (ou le forum) est dépliée (#100).
  const [threadsOf, setThreadsOf] = useState<string | null>(null);

  // Charge la liste (serveurs ou MP) au montage, selon la source.
  // `guilds` contient TOUJOURS l'ensemble complet (masqués inclus, flag
  // `hidden`) — le filtrage pour l'affichage se fait au rendu (même piège
  // évité : sinon le compteur de masqués retombe à 0
  // aussitôt un serveur masqué et ils deviennent irrécupérables).
  // #28 : Discord qui démarre encore fait échouer la lecture ; on réessaie tout
  // seul, de moins en moins vite, au lieu de rester sur une erreur.
  const retry = useRef<{ n: number; timer: any; dead: boolean }>({ n: 0, timer: null, dead: false });
  const loadGuilds = async () => {
    if (retry.current.timer) { clearTimeout(retry.current.timer); retry.current.timer = null; }
    // Les salons vocaux sont un plus : s'ils manquent, le texte reste utilisable.
    const vocal = voice ? call<[boolean], any>("get_guilds_vc", true).catch(() => []) : Promise.resolve([]);
    try {
      const text = await call<[boolean], any>("get_text_channels", true);
      const vc = await vocal;
      if (retry.current.dead) return;
      retry.current.n = 0;
      setError(null);
      setGuilds(mergeGuilds(Array.isArray(text) ? text : [], Array.isArray(vc) ? vc : []) as Guild[]);
    } catch (e) {
      if (retry.current.dead) return;
      setError(errText(e));
      if (/stores_not_ready|discord_reconnecting/.test(errCode(e)) && retry.current.n < 10)
        retry.current.timer = setTimeout(loadGuilds, 1000 * ++retry.current.n);
    }
  };
  useEffect(() => {
    if (source !== "servers") return;
    retry.current.dead = false;
    void loadGuilds();
    return () => { retry.current.dead = true; clearTimeout(retry.current.timer); };
  }, [source, voice]);

  const [joining, setJoining] = useState<string | null>(null);
  const joinVoice = async (channelId: string, guildId: string) => {
    setJoining(channelId);
    await call("join_vc", channelId, guildId).catch((e) => setError(errText(e)));
    setTimeout(() => setJoining(null), 2000);
  };

  // Préférences partagées avec la vue agrandie : le swap
  // opère sur les positions RÉELLES dans `guilds` via la liste visible, pour
  // ne jamais déplacer un masqué par accident.
  const moveGuild = (guildId: string, delta: number) => {
    setGuilds(prev => {
      if (!prev) return prev;
      const visible = prev.filter(g => !g.hidden);
      const visIdx = visible.findIndex(g => g.id === guildId);
      const targetVisIdx = visIdx + delta;
      if (visIdx < 0 || targetVisIdx < 0 || targetVisIdx >= visible.length) return prev;
      const otherId = visible[targetVisIdx].id;
      const a = prev.findIndex(g => g.id === guildId);
      const b = prev.findIndex(g => g.id === otherId);
      const next = [...prev];
      [next[a], next[b]] = [next[b], next[a]];
      call("set_guild_order", next.map(g => g.id)).catch(() => {});
      return next;
    });
  };

  const toggleGuildHidden = (guild: Guild) => {
    const nextHidden = !guild.hidden;
    call("set_guild_hidden", guild.id, nextHidden).catch(() => {});
    setGuilds(prev => prev?.map(g => (g.id === guild.id ? { ...g, hidden: nextHidden } : g)) ?? prev);
  };

  // Preview passive du QAM : juste les derniers messages, pas d'historique ni
  // de fusion à gérer ici — la modale plein écran (ChatFullscreenModal) a son
  // propre état pour la vraie navigation/envoi (#20). Toujours recollée en bas
  // (pas de nav manette dans cette zone, donc pas de "flow" à préserver comme
  // dans la modale — juste un scroll auto vers le plus récent).
  const loadMessages = (chId: string) => {
    call<[string], any>("get_messages", chId)
      .then((res) => {
        const fresh = Array.isArray(res) ? res : [];
        // Un poll qui revient vide est un aléa passager (API/réseau), pas la
        // preuve que la conv s'est vidée — sinon l'aperçu clignotait "vide"
        // toutes les 5s dès qu'un poll ratait (retour user : "ça a tout
        // retiré"). Seul le tout premier chargement (messages encore null,
        // avant que quoi que ce soit ait été affiché) peut légitimement
        // afficher "aucun message".
        const stick = isPreviewNearBottom(previewElRef.current);
        setMessages((prev) => (fresh.length > 0 || prev === null) ? fresh : prev);
        if (stick) scrollPreviewBottom(previewElRef.current);
      })
      .catch(() => {}); // un poll raté garde le dernier aperçu affiché
  };

  const openChannel = (id: string, name: string, dm: boolean) => {
    void call("visit_conversation", id).catch(() => {});
    setChannel({ id, name, dm });
    setMessages(null);
    setDraft(draftByChannel[id] || "");
    setSendError(null);
    setTypingUser(null);
    loadMessages(id);
    // Salon suivi côté Vesktop : ses events MESSAGE_* sont poussés en temps
    // réel (event Decky "chat_message", consommé ici ET par la modale plein
    // écran). Le poll ne reste qu'en filet de sécurité de réconciliation
    // (reconnexions, events manqués) — les messages arrivent à la seconde.
    _qamChannel = id;
    call("watch_channel", id).catch(() => {});
    if (_textPoll) clearInterval(_textPoll);
    _textPoll = setInterval(() => loadMessages(id), 20000);
  };

  const closeChannel = () => {
    if (_textPoll) { clearInterval(_textPoll); _textPoll = null; }
    _qamChannel = null;
    call("watch_channel", "").catch(() => {});
    setChannel(null);
    setMessages(null);
    setDraft("");
    setSendError(null);
    setTypingUser(null);
  };

  const chatOpen = !!channel;
  useEffect(() => { onChat?.(chatOpen); }, [chatOpen]);
  useEffect(() => () => onChat?.(false), []);

  useBackHandler(() => { setExpanded(null); return true; }, !channel && expanded !== null);
  useBackHandler(() => { closeChannel(); return true; }, !!channel);

  // Envoi rapide depuis le QAM — même contrat que le plein écran (brouillon
  // partagé purgé après envoi réussi), sans reply/captures (plein écran only).
  const sendQuick = (chId: string) => {
    const text = draft.trim();
    if (!text || sending) return;
    setSending(true);
    setSendError(null);
    call("send_message", chId, text)
      .then((res) => {
        // Un envoi refusé revient en `{ok:false}` : sans ce test on viderait
        // le brouillon et on rechargerait la liste comme si le message était
        // parti — le texte disparaîtrait sans jamais avoir été envoyé.
        const bad = failReason(res);
        if (bad) { setSendError(errText(bad)); return; }
        setDraft("");
        delete draftByChannel[chId];
        loadMessages(chId);
      })
      .catch((e) => setSendError(errText(e)))
      .finally(() => setSending(false));
  };

  // Démontage du QAM : on ne relâche le salon suivi QUE s'il est toujours le
  // nôtre. Ouvrir la modale plein écran démonte le panneau derrière elle, et
  // relâcher aveuglément coupait le direct de la modale (David #21).
  useEffect(() => () => {
    if (_textPoll) { clearInterval(_textPoll); _textPoll = null; }
    const mine = _qamChannel;
    _qamChannel = null;
    if (mine) call("watch_channel", "").catch(() => {});
  }, []);

  // Push temps réel pour l'aperçu passif : nouveaux messages / éditions /
  // suppressions du salon ouvert (les réactions ne sont pas affichées ici).
  useEffect(() => {
    if (!channel) return;
    const onChat = (data: any) => {
      if (!data || String(data.channel_id) !== String(channel.id)) return;
      if (data.op === "create" && data.message) {
        // L'auteur de ce message n'est plus "en train d'écrire".
        setTypingUser((cur) => (cur === data.message.author ? null : cur));
        const stick = isPreviewNearBottom(previewElRef.current);
        setMessages((prev) => {
          const base = prev ?? [];
          if (base.some((m) => m.id === data.message.id)) return prev;
          return [...base, data.message];
        });
        if (stick) scrollPreviewBottom(previewElRef.current);
      } else if (data.op === "update" && data.message) {
        setMessages((prev) => prev?.map((m) => m.id === data.message.id ? { ...m, ...data.message } : m) ?? prev);
      } else if (data.op === "delete" && data.message_id) {
        setMessages((prev) => prev?.filter((m) => m.id !== data.message_id) ?? prev);
      }
    };
    addEventListener("chat_message", onChat);
    return () => removeEventListener("chat_message", onChat);
  }, [channel?.id]);

  // "X écrit…" dans le QAM aussi (même canal Decky "typing" que le plein
  // écran, auto-effacé faute de nouvel event — Discord n'a pas de "fin de
  // frappe").
  useEffect(() => {
    if (!channel) return;
    let clearTimer: any = null;
    const onTyping = (data: { channel_id: string; username: string }) => {
      if (data.channel_id !== channel.id) return;
      setTypingUser(data.username);
      if (clearTimer) clearTimeout(clearTimer);
      clearTimer = setTimeout(() => setTypingUser(null), 8000);
    };
    addEventListener("typing", onTyping);
    return () => {
      removeEventListener("typing", onTyping);
      if (clearTimer) clearTimeout(clearTimer);
    };
  }, [channel?.id]);

  // ── Vue rapide d'un salon / d'une conversation (spec quick-reply) : les
  // derniers messages en NAVIGABLE (liens/photos consultables au stick, comme
  // en plein écran mais sans les puces réactions/modifier/supprimer — pas de
  // `channelId` passé à MessageRow, qui masque alors tout ça) + un composer
  // minimal pour répondre en quelques secondes. Tout le reste (historique
  // complet, réactions, édition, reply ciblé, captures) reste EXCLUSIF à la
  // modale plein écran, toujours accessible à côté du bouton Envoyer.
  if (channel) {
    const chId = channel.id;
    const preview = (messages ?? []).slice(-15);
    const dm = channel.dm ? dms?.find((d) => d.id === chId) : undefined;
    return (
      <div data-sc-chat-panel ref={chatPanel.ref} style={{ height: chatPanel.height, minHeight: 0, display: "flex", flexDirection: "column", overflow: "hidden", margin: "0 -3px", padding: "0 3px" }}>
        {/* 3 px de chaque côté et en bas : place de l'anneau de focus, que le
            panneau rognerait. En marges des enfants, seules comptées par
            chatPanelHeight. */}
        <div style={{ flexShrink: 0, marginTop: 3, marginBottom: px(6) }}>
          <RowBtn radius={12} minHeight={44} onClick={closeChannel}>
            <span aria-hidden="true" style={{ display: "flex", flexShrink: 0, opacity: 0.8, transform: "rotate(90deg)" }}><IcChevronDown size={px(13)} /></span>
            {dm ? <DMAvatar ch={dm} /> : <Tile>{channel.dm ? <IcChat /> : "#"}</Tile>}
            <span style={{ flex: 1, textAlign: "left", fontSize: px(14), fontWeight: 700, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{channel.name}</span>
          </RowBtn>
        </div>

        {/* Même ancrage bas que la liste plein écran (#20), pour les mêmes
            raisons : le scroller est en column-reverse, donc le navigateur
            colle la vue au DERNIER message tout seul, y compris quand une
            image finit de se décoder après coup. Le `scrollTop = scrollHeight`
            différé qu'il y avait ici ratait exactement dans ce cas et laissait
            l'aperçu sur les messages les plus ANCIENS : dans un panneau QAM
            qui n'affiche que deux ou trois lignes, ça revenait à ne jamais
            voir le message qui vient d'arriver sans naviguer à la main
            (David #21 — "i need to select manually the latest message and i
            can only see 1 or 2 messages").
            Mêmes pièges qu'en plein écran : un SEUL enfant dans le scroller
            (sinon un conteneur flex à hauteur contrainte écrase ses enfants),
            overflow-anchor désactivé, et flow de nav en column NORMAL avec
            entrée sur le dernier message. */}
        <div
          id={PREVIEW_LIST_ID}
          data-sc-chat-messages
          ref={previewRef}
          style={{
            flex: "1 1 0", minHeight: 0, overflowY: "auto", margin: "0 -3px", padding: 3,
            overscrollBehavior: "contain",
            display: "flex", flexDirection: "column-reverse", overflowAnchor: "none",
            WebkitOverflowScrolling: "touch" as any,
          }}
        >
          {/* Entrée de nav sur le message le PLUS RÉCENT, dans les deux sens.
              `LAST` ne suffisait pas : il ne vise le dernier enfant que quand
              l'entrée se fait par le BAS (le cas du plein écran, où l'on vient
              du champ de saisie). En descendant depuis la liste des salons, on
              entre par le HAUT, Steam prenait le premier enfant — le message le
              plus ancien — et la vue, calée sur les récents, remontait d'un coup
              (retour user 24/07). PREFERRED_CHILD + `preferredFocus` sur le
              dernier message vaut quel que soit le sens : on arrive toujours
              sur le plus récent, et chaque cran vers le haut remonte le fil. */}
          <Focusable
            flow-children="column"
            navEntryPreferPosition={NavEntryPositionPreferences.PREFERRED_CHILD}
            style={{ flexShrink: 0 }}
          >
            {messages === null && <Note>{t("loading_messages")}</Note>}
            {messages !== null && messages.length === 0 && <Note>{t("no_messages")}</Note>}
            {preview.map((m, i) => (
              <MessageRow key={m.id} m={m} passive isMine={!!myId && m.author_id === myId}
                grouped={continuesPrevious(preview[i - 1], m)} preferred={i === preview.length - 1} />
            ))}
          </Focusable>
        </div>

        {typingUser && (
          <div style={{ flexShrink: 0, fontSize: px(11), opacity: 0.7, fontStyle: "italic", marginTop: px(4) }}>
            {t("typing_indicator", { name: typingUser })}
          </div>
        )}

        <div data-sc-chat-composer className="sc-text" style={{ flexShrink: 0, marginTop: px(6), paddingBottom: 3 }}>
        {/* Envoyer contre le champ, comme sur mobile ; dessous, le chat complet et,
            à droite, la même conversation dans la vue agrandie (#146). */}
        <Focusable flow-children="row" navEntryPreferPosition={NavEntryPositionPreferences.MAINTAIN_X} style={{ display: "flex", alignItems: "center", gap: px(6) }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <TextField
              {...{ "aria-label": t("message_placeholder") } as any}
              value={draft}
              placeholder={t("message_placeholder")}
              onChange={(e: any) => {
                const v = e?.target?.value ?? "";
                setDraft(v);
                draftByChannel[chId] = v;
                if (v.trim()) notifyTypingThrottled(chId);
              }}
              // Entrée = envoyer, comme en plein écran : la validation du clavier
              // virtuel part le message directement.
              onKeyDown={(e: any) => {
                if (e?.key === "Enter" && !e?.shiftKey) {
                  e.preventDefault?.();
                  sendQuick(chId);
                }
              }}
            />
          </div>
          <SendBtn square label={t("send")} disabled={sending || !draft.trim()} onClick={() => sendQuick(chId)}>
            {sending ? "…" : <IcSend />}
          </SendBtn>
        </Focusable>
        <Focusable flow-children="row" navEntryPreferPosition={NavEntryPositionPreferences.MAINTAIN_X} style={{ display: "flex", gap: px(6), marginTop: px(6) }}>
          <SendBtn
            secondary
            onClick={() => showModal(
              <ChatFullscreenModal
                channelId={chId} channelName={channel.name} isDm={channel.dm}
                onClosed={() => setDraft(draftByChannel[chId] || "")}
              />
            )}
          >
            <IcChat /> {t("open_chat")}
          </SendBtn>
          {onExpand && (
            <SendBtn secondary square label={`${t("open_chat")} · ${t("config_open_xv")}`}
              onClick={() => onExpand({ channelId: chId, name: channel.name, isDm: channel.dm }, () => setDraft(draftByChannel[chId] || ""))}>
              <DiscordWindowIcon size={px(22)} />
            </SendBtn>
          )}
        </Focusable>
        {sendError && <Note color="#ff8a8c">{sendError}</Note>}
        {error && <Note color="#ff8a8c">{error}</Note>}
        </div>
      </div>
    );
  }

  // ── Vue BROWSER : conversations privées (texte) ───────────────────────────
  if (source === "dms") {
    return (
      <div>
        {(error || dmError) && <Notice tone="error">{error || dmError}</Notice>}
        {dms === null && <Notice>{t("loading")}</Notice>}
        {dms && dms.length === 0 && <Notice>{t("no_dms")}</Notice>}
        {dms && dms.length > 0 && (
          <div data-sc-dm-list ref={fillList.ref} style={{ maxHeight: fillList.height, overflowY: "scroll",
            // 3 px intérieurs pour l'anneau de focus des rangées (sinon rogné par le
            // défilement), rendus par la marge négative : la liste reste alignée.
            margin: "4px -3px 0", padding: 3, boxSizing: "border-box", WebkitOverflowScrolling: "touch" } as any}>
            <DmSections channels={dms} render={(ch, organize) => (
              <Focusable key={ch.id} flow-children="row" navEntryPreferPosition={NavEntryPositionPreferences.MAINTAIN_X} style={{ display: "flex", alignItems: "center", gap: px(4), margin: `0 -${px(4)}px`, paddingRight: px(2), borderRadius: px(8),
                background: ch.active_call ? hexA(ONLINE, 0.16) : "transparent" }}>
                <RowBtn flex embedded radius={8} minHeight={42} label={dmStatus(ch) === undefined ? undefined : `${ch.name}, ${statusLabel(dmStatus(ch), dmBadge(ch))}`}
                  onClick={() => openChannel(ch.id, ch.name, true)}>
                  <DMAvatar ch={ch} />
                  <span style={{ flex: 1, minWidth: 0, textAlign: "left" }}>
                    <span style={{ display: "block", fontSize: px(13), fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{ch.name}</span>
                    {ch.active_call ? <Pill color={ONLINE}>{t("in_call")}</Pill> : ch.type === 3 && ch.recipients.length > 0 && (
                      <span style={{ display: "block", fontSize: px(11), opacity: 0.75 }}>{t("members", { count: ch.recipients.length + 1 })}</span>
                    )}
                  </span>
                </RowBtn>
                <DmPinButton channel={ch} organize={organize} />
                {voice && !organize && <DmCallBtn ch={ch} />}
              </Focusable>
            )} />
          </div>
        )}
      </div>
    );
  }

  // ── Vue BROWSER : serveurs → salons texte ─────────────────────────────────
  // Réordonner/masquer : puces
  // ↑/↓/œil cachées par défaut, révélées par le bouton réorganiser ; l'œil de
  // récupération visible dès qu'on parcourt les masqués.
  const inVoice = (g: Guild) => g.voice.reduce((n, c) => n + (c.members?.length ?? 0), 0);
  const hiddenCount = (guilds ?? []).filter(g => g.hidden).length;
  const visibleGuilds = (guilds ?? []).filter(g => showHidden || !g.hidden);
  return (
    <div>
      {error && <Notice tone="error">{error}</Notice>}
      {guilds === null && <Notice>{t("loading_servers")}</Notice>}
      {guilds && guilds.length === 0 && <Notice>{t("no_channels")}</Notice>}
      {guilds && guilds.length > 0 && (
        <>
          {/* Même carte que les messages privés ; le titre défile avec la liste (#146). */}
          <div ref={fillList.ref} style={{ maxHeight: fillList.height, overflowY: "scroll", margin: "4px -3px 0", padding: 3, boxSizing: "border-box", WebkitOverflowScrolling: "touch" } as any}>
            <Panel title={t("tab_servers")} icon={<IcHome />} right={
              <Focusable flow-children="row" navEntryPreferPosition={NavEntryPositionPreferences.MAINTAIN_X} style={{ display: "flex", alignItems: "center", gap: 4 }}>
                {(showHidden || hiddenCount > 0) && (
                  <MiniBtn
                    onClick={() => setShowHidden(s => !s)}
                    title={showHidden ? t("servers_show_visible") : t("servers_hidden_count", { count: hiddenCount })}
                  >
                    {showHidden ? <IcEyeSlash /> : <IcEye />}
                    {!showHidden && <span>{hiddenCount}</span>}
                  </MiniBtn>
                )}
                <TinyIconBtn
                  onClick={() => setEditMode(m => !m)}
                  title={editMode ? t("servers_edit_done") : t("servers_edit_mode")}
                >
                  <span style={{ color: editMode ? "#5865f2" : undefined }}><IcReorder /></span>
                </TinyIconBtn>
                <TinyIconBtn title={t("a11y_refresh")} onClick={loadGuilds}><IcRefresh /></TinyIconBtn>
              </Focusable>
            }>
              <div>
                <FolderedList guilds={visibleGuilds} flat={editMode || showHidden}
                  badge={(gs) => gs.reduce((n, g) => n + inVoice(g), 0)} renderGuild={(guild, i) => {
                  // Exactement la rangée de l'onglet vocal (RowBtn + GuildIcon) :
                  // c'était la MÊME liste, dessinée de deux façons différentes
                  // selon l'onglet — le reproche exact de #45.
                  const open = expanded === guild.id;
                  const rowBtn = (flex: boolean) => (
                    <RowBtn active={open} expanded={open} flex={flex}
                            onClick={() => setExpanded(open ? null : guild.id)}>
                      <GuildIcon id={guild.id} icon={guild.icon} name={guild.name} open={open} />
                      <span style={{ flex: 1, textAlign: "left", fontSize: px(13), fontWeight: open ? 600 : 500,
                                     ...TWO_LINES }}>{guild.name}</span>
                      {inVoice(guild) > 0 && <Pill color={ONLINE} title={`${inVoice(guild)} ${t("in_call")}`}>{inVoice(guild)}</Pill>}
                      <span style={{ opacity: 0.85, flexShrink: 0, display: "flex" }}>
                        {open ? <IcChevronUp /> : <IcChevronDown />}
                      </span>
                    </RowBtn>
                  );
                  return (
                    <div key={guild.id} style={{ marginBottom: px(5), opacity: guild.hidden ? 0.5 : 1 }}>
                      {(editMode || showHidden) ? (
                        <Focusable flow-children="row" navEntryPreferPosition={NavEntryPositionPreferences.MAINTAIN_X} style={{ display: "flex", alignItems: "center", gap: 3 }}>
                          {rowBtn(true)}
                          {editMode && !showHidden && (
                            <>
                              <TinyIconBtn onClick={() => moveGuild(guild.id, -1)} disabled={i === 0} title={t("server_move_up")}><IcChevronUp /></TinyIconBtn>
                              <TinyIconBtn onClick={() => moveGuild(guild.id, 1)} disabled={i === visibleGuilds.length - 1} title={t("server_move_down")}><IcChevronDown /></TinyIconBtn>
                            </>
                          )}
                          <TinyIconBtn onClick={() => toggleGuildHidden(guild)} title={guild.hidden ? t("server_unhide") : t("server_hide")}>
                            {guild.hidden ? <IcEye /> : <IcEyeSlash />}
                          </TinyIconBtn>
                        </Focusable>
                      ) : rowBtn(false)}
                      {open && (
                        <Rail>
                          {guild.voice.map((ch) => <ChannelRowBtn key={ch.id} channel={ch} joining={joining === ch.id} onClick={() => joinVoice(ch.id, guild.id)} />)}
                          {guild.channels.map((ch) => {
                            // Forum : se déplie sur ses publications. Salon texte :
                            // fils actifs connus dessous, liste complète via l'icône.
                            const forum = isForumChannel(ch.type);
                            const full = threadsOf === ch.id;
                            const toggleThreads = () => setThreadsOf((c) => c === ch.id ? null : ch.id);
                            const openThread = (th: ThreadInfo) => openChannel(th.id, th.name, false);
                            const known = ch.threads || [];
                            const label = <span style={{ flex: 1, textAlign: "left", ...TWO_LINES }}>{ch.name}</span>;
                            return (
                              <div key={ch.id} style={{ marginTop: px(2) }}>
                                {forum ? (
                                  <RowBtn sub active={full} expanded={full} onClick={toggleThreads}>
                                    <span style={{ opacity: 0.6, flexShrink: 0, display: "flex" }}><IcForum /></span>
                                    {label}
                                    <span style={{ opacity: 0.85, flexShrink: 0, display: "flex" }}>{full ? <IcChevronUp /> : <IcChevronDown />}</span>
                                  </RowBtn>
                                ) : (
                                  <Focusable flow-children="row" navEntryPreferPosition={NavEntryPositionPreferences.MAINTAIN_X} style={{ display: "flex", alignItems: "center", gap: 3 }}>
                                    <RowBtn sub flex onClick={() => openChannel(ch.id, ch.name, false)}>
                                      <span style={{ opacity: 0.85, flexShrink: 0, fontWeight: 700 }}>#</span>
                                      {label}
                                    </RowBtn>
                                    <TinyIconBtn onClick={toggleThreads} title={t("threads")}>
                                      <span style={{ color: full ? "#5865f2" : undefined, display: "flex" }}><IcThread /></span>
                                    </TinyIconBtn>
                                  </Focusable>
                                )}
                                {full ? <QamThreadList channelId={ch.id} channelName={ch.name} forum={forum} onOpen={openThread} />
                                  : known.map((th) => <QamThreadRow key={th.id} thread={th} onOpen={openThread} />)}
                              </div>
                            );
                          })}
                        </Rail>
                      )}
                    </div>
                  );
                }} />
              </div>
            </Panel>
          </div>
        </>
      )}
    </div>
  );
}
