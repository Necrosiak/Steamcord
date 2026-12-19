import { ConversationShortcuts } from "./ConversationShortcuts";
import { sourceOrder, useUiPreference } from "../uiPreferences";
// Vue Discord étendue native Steam : aucune BrowserView CEF pré-Vesktop.
import { Focusable, ModalRoot, NavEntryPositionPreferences, showModal } from "@decky/ui";
import { call } from "@decky/api";
import { useEffect, useRef, useState } from "react";
import { ChatView } from "./ChatFullscreen";
import { ExpandedNavContext } from "./ExpandedNav";
import { useSteamcordState } from "../hooks/useSteamcordState";
import { EVENT_ACTIVE, EventDetail, SCEvent, whenLabel } from "./EventsPanel";
import { ACCENT, DANGER, FULL_BLEED, ONLINE, chromeHideMarkerRef, focusHalo, listHalo } from "./Styled";
import { IcBell, IcCalendar, IcChat, IcGear, IcPanel, IcPhone, IcUser, SteamcordLogo } from "./Icons";
import { t } from "../i18n";
import { FaUserFriends } from "react-icons/fa";
import { FriendsHub, activityLine } from "./FriendsHub";
import { GuildMembers } from "./GuildMembers";
import { openPersonMenu } from "./PersonMenu";
import { useOpenChat } from "./ExpandedNav";
import { useDmChannels } from "../hooks/useDmChannels";
import { DmPinButton } from "./DmPinButton";
import { DmSections } from "./DmSections";
import { KitStyle, Panel, TABBAR } from "./Kit";
import { WithStatus, dmBadge, dmStatus, statusLabel, initial } from "./DmRow";

const ModalRootAny = ModalRoot as any;
type Recipient = { id: string; avatar: string | null; status?: string; badge?: string | null; activity?: any; custom?: any };
type Dm = { id: string; name: string; icon: string | null; type: number; recipients: Recipient[]; active_call?: boolean; pinned?: boolean };
type Mode = "conversations" | "dms" | "friends" | "servers" | "events" | "call" | "settings";
// Une page du bloc de droite. Un chat retient la section d'où il a été ouvert,
// pour garder la barre latérale allumée dessus.
type PageKind = { kind: "section"; mode: Mode }
  | { kind: "chat"; mode: Mode; channelId: string; name: string; isDm: boolean }
  | { kind: "members"; mode: Mode; guildId: string; name: string };
// `from` = la page D'OÙ celle-ci a été ouverte, ou null si c'est une page
// racine (une section choisie dans la barre latérale). C'est ce qui distingue
// « remonter d'un niveau » (B) de « revenir en arrière dans l'historique »
// (L1) — voir `up()`.
type Page = PageKind & { id: number; from: number | null };
const NAV_MAX = 30;
const samePage = (a: Page, b: PageKind) => {
  const { id, from, ...bare } = a;
  return JSON.stringify(bare) === JSON.stringify(b);
};

// La navigation manette appelle scrollIntoView sur l'élément focalisé, et le
// navigateur fait défiler TOUS les ancêtres, overflow:hidden compris : la carte
// entière montait et la barre latérale sortait de l'écran (retour user 15/09).
// Seule la colonne de droite a le droit de défiler (plus la barre latérale quand
// elle ne tient pas en hauteur, voir SIDEBAR_FIT) ; les autres sont ramenées.
const LIST = { display: "flex", flexDirection: "column", gap: 5, width: "100%", minWidth: 0 } as const;
const pinTop = (e: any) => { if (e.currentTarget.scrollTop) e.currentTarget.scrollTop = 0; };
// #52 (bastiHST90, 24/09) : sur un Steam Deck la fenêtre Big Picture ne fait
// que 853×533 px CSS, la vue (80vh) ~427 px, et les sept entrées de la barre
// latérale en demandaient ~460 — « Retour au panneau » sortait par le bas, coupé.
// Sous 640 px de haut on resserre ; et si ça ne suffit toujours pas, la barre
// défile (sans barre visible) au lieu de rogner.
const SIDEBAR_FIT = `.sc-xv-side::-webkit-scrollbar { display: none; }
@media (max-height: 640px) {
  .sc-xv-side { width: 220px !important; padding-top: 8px !important; padding-bottom: 8px !important; }
  .sc-xv-brand { padding: 2px 8px 8px !important; }
  .sc-xv-item { padding-top: 7px !important; padding-bottom: 7px !important; margin-bottom: 3px !important; }
  .sc-xv-foot { padding-top: 6px !important; }
}`;

// #98 (nawavon) : par-dessus les menus Steam, la fenêtre modale de Steam
// commence SOUS la barre du haut (mesuré BC-250 : position absolute, top 40 px)
// alors que la vue gardait 80vh : sur un Deck (533 px CSS), elle dépassait
// d'environ 30 px sur la barre du bas. On borne la hauteur à la place réelle
// entre le haut de la vue et le bas de la fenêtre modale.
function useFitHeight(marker: { current: HTMLDivElement | null }) {
  const [height, setHeight] = useState<number | null>(null);
  useEffect(() => {
    // Plugin code runs in SharedJSContext but renders into the Big Picture
    // window: sizes must come from the window that shows the view.
    let view: Window | null = null;
    const fit = () => {
      const m = marker.current;
      const win = m?.ownerDocument?.defaultView;
      if (!m || !win) return;
      if (view !== win) {
        view?.removeEventListener("resize", fit);
        view = win;
        win.addEventListener("resize", fit);
      }
      // Measure the modal box itself, not our own top: Steam centres a
      // shorter view vertically, so our top moves with the height we set.
      let box = m.parentElement, pad = 0;
      while (box) {
        const cs = win.getComputedStyle(box);
        // Only the space above us: the bottom padding is free to use (in
        // game the view always overlapped it), only the box's edge is not.
        pad += (parseFloat(cs.paddingTop) || 0) + (parseFloat(cs.borderTopWidth) || 0);
        if (cs.position === "absolute" || cs.position === "fixed") break;
        box = box.parentElement;
      }
      if (!box) return;
      // clientHeight ignores the opening animation's transform.
      const free = box.clientHeight - pad - 8;
      const next = Math.round(Math.max(240, Math.min(win.innerHeight * 0.8, free)));
      setHeight((h) => (h === next ? h : next));
    };
    fit();
    // The modal slides in: measure again once it has settled.
    const timers = [100, 350, 800, 1500].map((ms) => setTimeout(fit, ms));
    return () => { timers.forEach(clearTimeout); view?.removeEventListener("resize", fit); };
  }, []);
  return height;
}

function Avatar({ dm }: { dm: Dm }) {
  const name = dm.name || "?";
  const url = dm.type === 3 && dm.icon ? `https://cdn.discordapp.com/channel-icons/${dm.id}/${dm.icon}.webp?size=64`
    : dm.recipients?.[0]?.avatar ? `https://cdn.discordapp.com/avatars/${dm.recipients[0].id}/${dm.recipients[0].avatar}.webp?size=64` : null;
  const base = { width: 38, height: 38, borderRadius: "50%", objectFit: "cover" as const, flexShrink: 0 };
  const img = url ? <img alt="" src={url} width={38} height={38} style={{ ...base, display: "block" }} /> : <div style={{ ...base, background: "linear-gradient(135deg,#5865f2,#8b5cf6)", display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 700 }}>{initial(name)}</div>;
  const status = dmStatus({ type: dm.type, recipients: dm.recipients || [] });
  return status === undefined ? img : <WithStatus status={status} badge={dmBadge({ recipients: dm.recipients || [] })} size={38}>{img}</WithStatus>;
}

function SidebarItem({ active, icon, label, badge, onPick }: { active: boolean; icon: any; label: string; badge?: any; onPick: () => void }) {
  const [focused, setFocused] = useState(false);
  return <Focusable role="button" aria-current={active ? "page" : undefined} noFocusRing onClick={onPick} onActivate={onPick} onFocus={() => setFocused(true)} onBlur={() => setFocused(false)} onGamepadFocus={() => setFocused(true)} onGamepadBlur={() => setFocused(false)} className="sc-xv-item" style={{ display: "flex", alignItems: "center", gap: 10, padding: "10px 12px", borderRadius: 8, marginBottom: 3, fontSize: 14, color: "#fff", background: active ? ACCENT : focused ? "rgba(255,255,255,.13)" : "transparent", fontWeight: active ? 700 : 500, ...focusHalo("#fff", focused, 1.02) }}>{icon}<span style={{ flex: 1 }}>{label}</span>{badge}</Focusable>;
}

function Tile({ children, onClick, flex, active, embedded, onSecondary, label }: { children: any; label?: string; onClick: () => void; flex?: boolean; active?: boolean; embedded?: boolean; onSecondary?: () => void }) {
  const [focused, setFocused] = useState(false);
  return <Focusable role="button" aria-label={label} noFocusRing onClick={onClick} onActivate={onClick} onSecondaryButton={onSecondary} onSecondaryActionDescription={onSecondary ? t("xv_more") : undefined} onFocus={() => setFocused(true)} onBlur={() => setFocused(false)} onGamepadFocus={() => setFocused(true)} onGamepadBlur={() => setFocused(false)} style={{ ...(flex ? { flex: 1, minWidth: 0 } : { flexShrink: 0 }), display: "flex", alignItems: "center", gap: 11, fontSize: flex ? 15 : 14, padding: "10px 12px", borderRadius: 9, background: active ? "rgba(35,165,90,.38)" : focused ? "rgba(88,101,242,.28)" : embedded ? "transparent" : "rgba(255,255,255,.045)", ...listHalo(focused) }}>{children}</Focusable>;
}

// Une conversation privée = son chat ET son appel, sur la même ligne (comme
// Serveurs réunit salons texte et vocaux) : A ouvre le chat, droite puis A
// appelle ou rejoint l'appel en cours.
function DmRow({ dm, onOpen, organize }: { dm: Dm; onOpen: () => void; organize: boolean }) {
  const [busy, setBusy] = useState(false);
  const openChat = useOpenChat();
  // Y : menu de la personne pour un MP à deux (un groupe n'a pas de « personne »).
  const other = dm.type !== 3 ? dm.recipients?.[0] : undefined;
  const menu = other ? () => openPersonMenu({ id: other.id, name: dm.name || "MP", relationship: (other as any).relationship, dmChannelId: dm.id }, openChat) : undefined;
  const onCall = () => {
    if (busy) return;
    setBusy(true);
    call("dm_call", dm.id, !!dm.active_call).catch(() => {}).finally(() => setTimeout(() => setBusy(false), 2000));
  };
  // MP à deux : l'activité en cours de la personne passe avant « Message privé ».
  const sub = dm.active_call ? t("xv_call") : dm.type === 3 && dm.recipients?.length ? t("members", { count: dm.recipients.length + 1 }) : (activityLine(dm.recipients?.[0]) || t("private_message"));
  const status = dmStatus({ type: dm.type, recipients: dm.recipients || [] });
  return <Focusable flow-children="row" navEntryPreferPosition={NavEntryPositionPreferences.MAINTAIN_X} style={{ display: "flex", gap: 6 }}>
    {/* Simple <div> : une rangée dans une rangée faisait perdre la colonne à Steam. */}
    <div style={{ flex: 1, minWidth: 0, display: "flex", alignItems: "center", paddingRight: 6, borderRadius: 9, background: "rgba(255,255,255,.045)" }}>
    <Tile flex embedded onClick={onOpen} onSecondary={menu} label={status === undefined ? undefined : `${dm.name || "MP"}, ${statusLabel(status, dmBadge({ recipients: dm.recipients || [] }))}, ${sub}`}>
      <Avatar dm={dm} />
      <span style={{ minWidth: 0, flex: 1 }}>
        <span style={{ display: "block", fontWeight: 650, overflow: "hidden", whiteSpace: "nowrap", textOverflow: "ellipsis" }}>{dm.name || "MP"}</span>
        <span style={{ display: "block", marginTop: 2, fontSize: 11, opacity: dm.active_call ? .9 : .58, color: dm.active_call ? ONLINE : undefined, overflow: "hidden", whiteSpace: "nowrap", textOverflow: "ellipsis" }}>{sub}</span>
      </span>
      <IcChat />
    </Tile>
    <DmPinButton channel={dm} organize={organize} />
    </div>
    <Tile onClick={onCall} active={dm.active_call}>
      <span style={{ width: 104, display: "flex", alignItems: "center", justifyContent: "center", gap: 7, fontWeight: 650 }}>{busy ? "…" : <><IcPhone /> {dm.active_call ? t("join") : t("call")}</>}</span>
    </Tile>
  </Focusable>;
}

// Tous les événements de tous les serveurs, en un seul endroit : sous chaque
// serveur ils n'apparaissent qu'une fois ce serveur ouvert, donc introuvables
// quand on ne sait pas lequel en a (retour user 15/09).
function EventRow({ ev }: { ev: SCEvent }) {
  const [busy, setBusy] = useState(false);
  const live = ev.status === EVENT_ACTIVE;
  const meta = [ev.guild, live ? "" : whenLabel(ev.start), ev.location, ev.count ? `${ev.count} ${t("event_interested_count")}` : ""].filter(Boolean).join(" · ");
  const join = () => {
    if (busy || !ev.channel_id) return;
    setBusy(true);
    call("join_vc", ev.channel_id, ev.guild_id).catch(() => {}).finally(() => setTimeout(() => setBusy(false), 1500));
  };
  return <Focusable flow-children="row" navEntryPreferPosition={NavEntryPositionPreferences.MAINTAIN_X} style={{ display: "flex", gap: 6 }}>
    <Tile flex onClick={() => showModal(<EventDetail ev={ev} />)}>
      {ev.image ? <img alt="" src={`https://cdn.discordapp.com/guild-events/${ev.id}/${ev.image}.png?size=128`} style={{ width: 68, height: 38, objectFit: "cover", borderRadius: 6, flexShrink: 0 }} /> : <span style={{ width: 38, height: 38, borderRadius: 8, display: "flex", alignItems: "center", justifyContent: "center", background: "rgba(88,101,242,.3)", flexShrink: 0 }}><IcBell /></span>}
      <span style={{ minWidth: 0, flex: 1 }}>
        <span style={{ display: "block", fontWeight: 650, overflow: "hidden", whiteSpace: "nowrap", textOverflow: "ellipsis" }}>
          {live && <span style={{ color: DANGER, fontSize: 12, fontWeight: 700 }}>● {t("event_live")} </span>}{ev.name}
        </span>
        {meta && <span style={{ display: "block", marginTop: 2, fontSize: 11, opacity: 0.7, overflow: "hidden", whiteSpace: "nowrap", textOverflow: "ellipsis" }}>{meta}</span>}
      </span>
    </Tile>
    {live && ev.channel_id && <Tile onClick={join}><span style={{ width: 104, textAlign: "center", fontWeight: 650 }}>{busy ? "…" : t("event_join")}</span></Tile>}
  </Focusable>;
}

export function DiscordExpandedModal({ closeModal, chat, serverContent, callContent, settingsContent, onClosed }: { closeModal?: () => void; chat?: { channelId: string; name: string; isDm: boolean }; serverContent?: any; callContent?: any; settingsContent?: any; onClosed?: () => void }) {
  const fitMarker = useRef<HTMLDivElement | null>(null);
  const fitHeight = useFitHeight(fitMarker);
  // Démontage = vue refermée, quel que soit le chemin (B, bouton, Steam).
  const closedRef = useRef(onClosed);
  closedRef.current = onClosed;
  useEffect(() => () => { closedRef.current?.(); }, []);
  // Historique (demande user 15/09) : sections et chats s'empilent dans le bloc
  // de droite ; L1 recule, R1 avance, B recule puis ferme. Changer de page ne
  // coupe rien — appel, Go Live, direct : c'est seulement l'affichage.
  const [serversFirst] = useUiPreference("servers_first");
  const sources = sourceOrder(serversFirst);
  const [nav, setNav] = useState<{ pages: Page[]; index: number }>(() => {
    if (!chat) return { pages: [{ kind: "section", mode: sources[0], id: 0, from: null }], index: 0 };
    // Ouverte sur une conversation (menu rapide, #146) : B remonte à sa liste.
    const from: Mode = chat.isDm ? "dms" : "servers";
    return { pages: [{ kind: "section", mode: from, id: 0, from: null }, { kind: "chat", mode: from, ...chat, id: -1, from: 0 }], index: 1 };
  });
  const navRef = useRef(nav);
  navRef.current = nav;
  const seq = useRef(0);
  const page = nav.pages[nav.index];
  const mode = page.mode;
  // `nested` : la nouvelle page est un CONTENU ouvert depuis la page courante
  // (un chat, les membres d'un serveur, l'appel qu'on vient de rejoindre). Une
  // section choisie dans la barre latérale, elle, est une racine : B la ferme.
  const navigate = (next: PageKind, nested = false) => setNav((cur) => {
    if (samePage(cur.pages[cur.index], next)) return cur;
    const page: Page = { ...next, id: ++seq.current, from: nested ? cur.pages[cur.index].id : null };
    const pages = [...cur.pages.slice(0, cur.index + 1), page].slice(-NAV_MAX);
    return { pages, index: pages.length - 1 };
  });
  const go = (m: Mode) => navigate({ kind: "section", mode: m });
  const openChat = (channelId: string, name: string, isDm: boolean) => navigate({ kind: "chat", mode, channelId, name, isDm }, true);
  const openMembers = (guildId: string, name: string) => navigate({ kind: "members", mode, guildId, name }, true);
  // B = REMONTER D'UN NIVEAU, pas reculer dans l'historique (retour user
  // 20/09) : en dépilant l'historique il fallait autant d'appuis qu'on avait
  // visité de pages pour rendre la main au QAM. Maintenant, depuis un contenu
  // (conversation, membres d'un serveur, appel rejoint) on revient à la page
  // d'où il a été ouvert ; depuis une section, la vue se ferme — un appui, le
  // QAM. L'historique complet reste sur L1 / R1.
  const up = () => {
    const cur = navRef.current;
    const here = cur.pages[cur.index];
    if (here.from === null) return false;      // page racine → fermer la vue
    let target = cur.pages.findIndex((p) => p.id === here.from);
    // Parent sorti de l'historique (NAV_MAX) : la racine la plus proche fait
    // l'affaire ; s'il n'y en a plus, fermer vaut mieux que sauter n'importe où.
    if (target < 0) for (let i = cur.index - 1; i >= 0; i--) if (cur.pages[i].from === null) { target = i; break; }
    if (target < 0) return false;
    setNav((c) => ({ ...c, index: Math.min(target, c.pages.length - 1) }));
    return true;
  };
  const back = () => {
    if (navRef.current.index === 0) return false;
    setNav((cur) => ({ ...cur, index: Math.max(0, cur.index - 1) }));
    return true;
  };
  const forward = () => setNav((cur) => ({ ...cur, index: Math.min(cur.pages.length - 1, cur.index + 1) }));
  // Rejoindre un appel (salon vocal, MP, événement) → la vue passe sur « Appel en
  // cours » (demande user 15/09). Seulement quand l'appel CHANGE : rester sur
  // une autre page pendant l'appel reste possible, et L1/B ramène d'où l'on vient.
  const vcId: string | null = useSteamcordState()?.vc?.channel_id ?? null;
  const lastVcId = useRef<string | null>(null);
  useEffect(() => {
    if (vcId && vcId !== lastVcId.current) navigate({ kind: "section", mode: "call" }, true);
    lastVcId.current = vcId;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vcId]);
  // Un même appui peut arriver par deux chemins (prop du Focusable ET écouteur
  // DOM ci-dessous) : on n'agit qu'une fois.
  const lastNavAt = useRef(0);
  const navOnce = (fn: () => boolean | void) => {
    const now = Date.now();
    if (now - lastNavAt.current < 120) return true;
    lastNavAt.current = now;
    return fn();
  };
  // B, L1, R1 écoutés sur un VRAI nœud DOM, en capture. Quand le focus est dans
  // le chat intégré, B ne passait pas par onCancel : il remontait jusqu'à la
  // fenêtre, qui se fermait et rendait la main au QAM (retour user 15/09). Même
  // parade que backNav.tsx : les props d'un Focusable ne sont pas toujours
  // câblées, l'événement vgp_* de Steam, lui, arrive toujours.
  const attachNav = (el: HTMLDivElement | null) => {
    if (!el || (el as any).__scExpandedNav) return;
    (el as any).__scExpandedNav = true;
    el.addEventListener("vgp_oncancel", (e: Event) => {
      // Page racine : rien à remonter, on laisse la vue se fermer (→ QAM).
      if (navRef.current.pages[navRef.current.index].from === null) return;
      e.preventDefault();
      e.stopPropagation();
      (e as any).stopImmediatePropagation?.();
      navOnce(up);
    }, true);
    el.addEventListener("vgp_onbuttondown", (e: any) => {
      const b = e?.detail?.button;
      if (b === 5) navOnce(back);
      else if (b === 6) navOnce(forward);
    }, true);
  };
  const { channels: dms, error: dmError } = useDmChannels<Dm>();
  const [events, setEvents] = useState<SCEvent[] | null>(null);
  useEffect(() => {
    let live = true;
    const loadEvents = () => call<[], SCEvent[]>("get_events").then((r) => { if (live) setEvents(Array.isArray(r) ? r : []); }).catch(() => { if (live) setEvents([]); });
    loadEvents();
    // Un appel qui démarre ou s'arrête pendant que la liste est ouverte doit
    // changer « Appeler » ↔ « Rejoindre » sans rouvrir la vue.
    const eventsTimer = setInterval(loadEvents, 60000);
    return () => { live = false; clearInterval(eventsTimer); };
  }, []);
  // La liste reste ouverte sous le chat : B ferme d'abord le chat puis rend la
  // même position de navigation, au lieu de renvoyer brutalement au QAM.
  const open = (id: string, name: string) => openChat(id, name, true);
  const liveEvents = (events || []).filter((ev) => ev.status === EVENT_ACTIVE).length;
  const titles: Record<Mode, [string, string]> = {
    conversations: [t("conversations_title"), ""],
    dms: [t("xv_dms"), t("xv_dm_sub")],
    friends: [t("friends"), t("friends_sub")],
    servers: [t("tab_servers"), t("xv_servers_sub")],
    events: [t("events"), t("xv_events_sub")],
    call: [t("xv_call"), t("xv_call_sub")],
    settings: [t("xv_settings"), t("xv_settings_sub")],
  };
  // Marge de 4 px : une tuile focalisée grossit un peu et son halo était rogné à gauche.
  const scroller = { flex: 1, minHeight: 0, overflowY: "auto" as const, padding: "4px 8px 4px 4px" };
  const eventsBadge = events && events.length > 0
    ? <span style={{ fontSize: 12, fontWeight: 700, color: liveEvents ? DANGER : undefined, opacity: liveEvents ? 1 : .6 }}>{liveEvents ? `● ${liveEvents}` : events.length}</span>
    : undefined;
  const head: [string, string] = page.kind === "chat"
    ? [page.isDm ? page.name : `#${page.name}`, page.isDm ? t("private_message") : t("xv_text_channel")]
    : page.kind === "members" ? [page.name, t("xv_members")]
    : titles[mode];
  const canBack = nav.index > 0, canForward = nav.index < nav.pages.length - 1;
  return <ExpandedNavContext.Provider value={{ openChat, openMembers }}><ModalRootAny closeModal={closeModal} onCancel={() => { if (!navOnce(up)) closeModal?.(); }} bAllowFullSize>
    <div ref={attachNav} style={{ display: "contents" }}>
    {/* #43 : le marqueur HORS du panneau — dedans, l'effacement du cadre Steam
        remontait jusqu'à notre propre fond et rendait la vue transparente. */}
    <div ref={chromeHideMarkerRef} style={{ display: "none" }} />
    <div ref={fitMarker} style={{ height: 0 }} />
    <Focusable flow-children="row" navEntryPreferPosition={NavEntryPositionPreferences.MAINTAIN_X} onScroll={pinTop}
      // L1 = 5, R1 = 6 (GamepadButton de @decky/ui) ; même mécanisme que B dans backNav.
      onButtonDown={(e: any) => { const b = e?.detail?.button; if (b === 5) navOnce(back); else if (b === 6) navOnce(forward); }} style={{ ...FULL_BLEED, height: fitHeight ?? "80vh", display: "flex", overflow: "hidden", borderRadius: 12, background: "#0e151d", boxShadow: "0 22px 60px rgba(0,0,0,.55)" }}>
      <Focusable flow-children="column" className="sc-xv-side" style={{ width: 256, boxSizing: "border-box", flexShrink: 0, padding: 14, overflowX: "hidden", overflowY: "auto", scrollbarWidth: "none", display: "flex", flexDirection: "column", borderRight: "1px solid rgba(255,255,255,.09)" } as any}>
        <style>{SIDEBAR_FIT}</style><KitStyle />
        <div className="sc-xv-brand" style={{ display: "flex", alignItems: "center", gap: 8, padding: "7px 8px 17px", fontSize: 18, fontWeight: 800, flexShrink: 0 }}><SteamcordLogo size={32} /> Steamcord</div>
        {/* Même bloc sombre que la barre d'onglets du menu rapide (#146). */}
        <div style={{ ...TABBAR, flexShrink: 0, borderRadius: 11, padding: "5px 5px 2px" }}>
        {[sources[0], "friends" as const, sources[1]].map(section =>
          <SidebarItem key={section} active={mode === section}
            icon={section === "dms" ? <IcUser /> : section === "friends" ? <FaUserFriends /> : <IcChat />}
            label={t(section === "dms" ? "xv_dms" : section === "friends" ? "friends" : "tab_servers")}
            onPick={() => go(section)} />)}
        <SidebarItem active={mode === "conversations"} icon={<IcChat />} label={t("conversations_title")} onPick={() => go("conversations")} />
        <SidebarItem active={mode === "events"} icon={<IcBell />} label={t("events")} badge={eventsBadge} onPick={() => go("events")} />
        <SidebarItem active={mode === "call"} icon={<IcPhone />} label={t("xv_call")} onPick={() => go("call")} />
        <SidebarItem active={mode === "settings"} icon={<IcGear />} label={t("xv_settings")} onPick={() => go("settings")} />
        </div>
        {/* Retour au panneau (retour user 20/09) : symétrique de l'icône qui
            ouvre cette vue depuis le QAM. Le pense-bête « B · Retour » ne
            suffisait pas — surtout quand la vue s'ouvre toute seule au
            démarrage, où rien ne dit comment revenir au panneau. */}
        <div className="sc-xv-foot" style={{ marginTop: "auto", paddingTop: 12 }}>
          <SidebarItem active={false} icon={<IcPanel />} label={t("xv_to_panel")} badge={page.from === null ? <span style={{ fontSize: 11, opacity: 0.7 }}>B</span> : undefined} onPick={() => closeModal?.()} />
        </div>
      </Focusable>
      <Focusable flow-children="column" navEntryPreferPosition={NavEntryPositionPreferences.FIRST} onScroll={pinTop} style={{ flex: 1, minWidth: 0, minHeight: 0, overflow: "hidden", display: "flex", flexDirection: "column", padding: "24px 28px 18px" }}>
        <div style={{ flexShrink: 0, display: "flex", alignItems: "baseline", gap: 12, borderBottom: "1px solid rgba(255,255,255,.09)", paddingBottom: 15, marginBottom: 14 }}><div style={{ fontSize: 23, fontWeight: 800, minWidth: 0, overflow: "hidden", whiteSpace: "nowrap", textOverflow: "ellipsis" }}>{head[0]}</div><div style={{ opacity: 0.7, fontSize: 13, flexShrink: 0 }}>{head[1]}</div>{(canBack || canForward) && <div style={{ marginLeft: "auto", opacity: 0.7, fontSize: 11, flexShrink: 0 }}>{canBack ? "L1 ◀" : ""}{canBack && canForward ? "  ·  " : ""}{canForward ? "▶ R1" : ""}</div>}</div>
        {page.kind === "chat" ? <div style={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column" }}><ChatView key={page.channelId} channelId={page.channelId} channelName={page.name} isDm={page.isDm} embedded /></div>
          : page.kind === "members" ? <div style={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column" }}><GuildMembers key={page.guildId} guildId={page.guildId} /></div>
          : mode === "conversations" ? <div style={scroller}><ConversationShortcuts open={openChat} /></div>
          : mode === "friends" ? <div style={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column" }}><FriendsHub /></div>
          : mode === "servers" ? <div style={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column" }}>{serverContent || <div style={{ opacity: .6 }}>{t("loading_servers")}</div>}</div>
          : mode === "events" ? (events === null ? <div style={{ opacity: .65 }}>{t("loading")}</div>
            : events.length === 0 ? <div style={{ opacity: .62, lineHeight: 1.6 }}>{t("xv_no_events")}</div>
            : <Focusable flow-children="column" style={scroller}><Panel title={`${t("events")} · ${events.length}`} icon={<IcCalendar />}>
            <div style={LIST}>
              {/* En direct d'abord, puis par date de début. */}
              {[...events].sort((a, b) => (b.status === EVENT_ACTIVE ? 1 : 0) - (a.status === EVENT_ACTIVE ? 1 : 0) || String(a.start || "").localeCompare(String(b.start || ""))).map((ev) => <EventRow key={ev.id} ev={ev} />)}
            </div></Panel></Focusable>)
          : mode === "call" ? <div style={scroller}>{callContent}</div>
          : mode === "settings" ? <div style={scroller}>{settingsContent || <div style={{ opacity: .6 }}>{t("xv_loading_settings")}</div>}</div>
          : dms === null ? <div style={{ opacity: .65 }}>{dmError || t("loading")}</div>
          : <Focusable data-sc-dm-list flow-children="column" style={scroller}>
            {dmError && <div role="alert">{dmError}</div>}
            <DmSections channels={dms} render={(dm, organize) => <DmRow dm={dm} organize={organize} onOpen={() => open(dm.id, dm.name || "MP")} />} />
            {dms.length === 0 && <div style={{ opacity: .6 }}>{t("no_dms")}</div>}
          </Focusable>}
      </Focusable>
    </Focusable>
  </div></ModalRootAny></ExpandedNavContext.Provider>;
}
