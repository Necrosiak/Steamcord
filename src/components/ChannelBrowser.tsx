import { DialogButton, Focusable } from "@decky/ui";
import { call } from "@decky/api";
import { useEffect, useRef, useState } from "react";
import { t, errCode, errText } from "../i18n";
import { useFillHeight, focusHalo, ACCENT, Pill, Rail, RowBtn, Notice, MiniBtn, ONLINE } from "./Styled";
import { useQamUi } from "../qamUi";
import { useBackHandler } from "../backNav";
import { IcRefresh, IcSpeaker, IcChevronUp, IcChevronDown, IcEye, IcEyeSlash, IcReorder, IcFolder } from "./Icons";
import { GuildFolder, FolderEntry, folderColor, folderLabel, folderMarks, groupByFolder, useOpenFolders } from "../guildFolders";

interface ChannelMember { id: string; avatar: string | null; }
interface VoiceChannel { id: string; name: string; members: ChannelMember[]; }
interface Guild { id: string; name: string; icon: string | null; folder?: GuildFolder | null; channels: VoiceChannel[]; hidden?: boolean; }

const Btn = DialogButton as any;

export function MemberAvatars({ members }: { members: ChannelMember[] }) {
  const { px } = useQamUi();
  if (!members || members.length === 0) return null;
  const shown = members.slice(0, 4);
  const extra = members.length - shown.length;
  const av = px(20);
  return (
    <div style={{ display: "flex", alignItems: "center", gap: px(3), flexShrink: 0 }}>
      {shown.map(m => (
        <img
          key={m.id}
          src={m.avatar
            ? `https://cdn.discordapp.com/avatars/${m.id}/${m.avatar}.webp?size=32`
            : `https://cdn.discordapp.com/embed/avatars/0.png`}
          width={av} height={av}
          style={{ borderRadius: "50%", border: "1px solid rgba(255,255,255,0.15)", objectFit: "cover", flexShrink: 0 }}
        />
      ))}
      {extra > 0 && <span style={{ fontSize: px(11), opacity: 0.5 }}>+{extra}</span>}
      <span style={{ fontSize: px(12), opacity: 0.5, marginLeft: px(2) }}>{members.length}</span>
    </div>
  );
}

// Puce icône minuscule (↑/↓/œil) — même style compact pour les 3, séparée du
// bouton principal de la rangée pour ne pas intercepter son clic. Exportée :
// l'onglet textuel réutilise le même mécanisme réordonner/masquer (mêmes prefs
// backend, cf. main.py _apply_guild_prefs).
export function TinyIconBtn({ onClick, disabled, title, children }: { onClick: () => void; disabled?: boolean; title?: string; children: any }) {
  const { px } = useQamUi();
  const [focused, setFocused] = useState(false);
  const s = px(28);
  return (
    <Btn noFocusRing
      onClick={(e: any) => { e?.stopPropagation?.(); if (!disabled) onClick(); }}
      disabled={disabled}
      title={title}
      aria-label={title}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      onGamepadFocus={() => setFocused(true)}
      onGamepadBlur={() => setFocused(false)}
      style={{
        width: s, minWidth: s, height: s, padding: 0, margin: 0, minHeight: s,
        display: "flex", alignItems: "center", justifyContent: "center",
        overflow: "visible", lineHeight: 1, borderRadius: px(8), color: "#fff",
        opacity: disabled ? 0.25 : 1, fontSize: px(13), flexShrink: 0,
        background: focused ? "rgba(88,101,242,0.85)" : "rgba(255,255,255,0.06)",
        ...focusHalo(ACCENT, focused, 1.06),
      }}
    >
      {children}
    </Btn>
  );
}

// Icône de serveur. Reprend le geste de Discord : carré arrondi au repos,
// CERCLE quand le serveur est ouvert — un repère visuel gratuit, on voit lequel
// est déplié sans lire le chevron. Exportée : l'onglet textuel affiche la même
// liste de serveurs et doit la dessiner pareil (#45).
export function GuildIcon({ id, icon, name, open, size }: {
  id: string; icon: string | null; name: string; open?: boolean; size?: number;
}) {
  const { px } = useQamUi();
  const ic = size ?? px(26);
  const radius = open ? "50%" : `${px(9)}px`;
  const common = {
    width: ic, height: ic, borderRadius: radius, flexShrink: 0,
    transition: "border-radius .12s ease",
  } as const;
  if (icon) {
    return <img src={`https://cdn.discordapp.com/icons/${id}/${icon}.webp?size=64`}
                width={ic} height={ic} style={{ ...common, objectFit: "cover" }} />;
  }
  return (
    <div style={{
      ...common, background: ACCENT,
      display: "flex", alignItems: "center", justifyContent: "center",
      fontSize: px(12), fontWeight: 700, color: "#fff",
    }}>{name[0]}</div>
  );
}

// Rangée principale d'un serveur (icône + nom + pastille d'actifs + chevron).
// Réutilisée identique en mode normal (seule, un focus stop) et en mode
// réorganisation (flex:1 à côté des puces ↑/↓/œil). Tout le dessin vient
// maintenant de RowBtn/Pill : la rangée avait été la première à recevoir ce
// traitement, elle en est devenue la définition partagée (#45).
function GuildRowBtn({ guild, totalActive, expanded, onClick, flex }: {
  guild: Guild; totalActive: number; expanded: boolean; onClick: () => void; flex?: boolean;
}) {
  const { px } = useQamUi();
  return (
    <RowBtn active={expanded} flex={flex} onClick={onClick}>
      <GuildIcon id={guild.id} icon={guild.icon} name={guild.name} open={expanded} />
      <span style={{ flex: 1, textAlign: "left", fontSize: px(13), fontWeight: expanded ? 600 : 500,
                     overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{guild.name}</span>
      {totalActive > 0 && <Pill color={ONLINE}>{totalActive}</Pill>}
      <span style={{ opacity: 0.45, flexShrink: 0, display: "flex" }}>
        {expanded ? <IcChevronUp /> : <IcChevronDown />}
      </span>
    </RowBtn>
  );
}

// Icône de dossier comme dans Discord : fermé, une mini-grille des icônes de
// ses serveurs ; ouvert, le dossier à sa couleur. Fond sombre dans les deux
// cas, sinon la couleur par défaut disparaît sur une rangée surlignée.
export function FolderIcon({ folder, guilds, open, size }: {
  folder: GuildFolder; guilds: { id: string; name: string; icon?: string | null }[]; open: boolean; size: number;
}) {
  const tile = { width: size, height: size, flexShrink: 0, borderRadius: Math.round(size * 0.32), background: "rgba(0,0,0,0.32)", boxSizing: "border-box" as const };
  if (open || guilds.length === 0)
    return <span style={{ ...tile, display: "flex", alignItems: "center", justifyContent: "center", fontSize: Math.round(size * 0.58), color: folderColor(folder) }}><IcFolder /></span>;
  const cell = Math.floor((size - 3 * Math.max(2, size * 0.08)) / 2);
  const gap = Math.max(2, Math.round(size * 0.08));
  return (
    <span style={{ ...tile, padding: gap, display: "grid", gridTemplateColumns: `${cell}px ${cell}px`, gridAutoRows: `${cell}px`, gap }}>
      {guilds.slice(0, 4).map((g) => g.icon
        ? <img key={g.id} src={`https://cdn.discordapp.com/icons/${g.id}/${g.icon}.webp?size=32`} width={cell} height={cell} style={{ borderRadius: "50%", objectFit: "cover" }} />
        : <span key={g.id} style={{ width: cell, height: cell, borderRadius: "50%", background: ACCENT, color: "#fff", fontSize: Math.round(cell * 0.6), fontWeight: 700, display: "flex", alignItems: "center", justifyContent: "center" }}>{g.name[0]}</span>)}
    </span>
  );
}

// Dossier Discord (#101) dans les listes du QAM : même rangée qu'un serveur,
// icône de dossier à sa couleur. Partagé avec l'onglet texte.
export function FolderRowBtn({ folder, guilds, open, badge, onClick }: {
  folder: GuildFolder; guilds: { id: string; name: string; icon?: string | null }[]; open: boolean; badge?: number; onClick: () => void;
}) {
  const { px } = useQamUi();
  return (
    <RowBtn active={open} onClick={onClick}>
      <FolderIcon folder={folder} guilds={guilds} open={open} size={px(26)} />
      <span style={{ flex: 1, textAlign: "left", fontSize: px(13), fontWeight: open ? 600 : 500,
                     overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{folderLabel(folder, guilds)}</span>
      {!!badge && <Pill color={ONLINE}>{badge}</Pill>}
      <span style={{ opacity: 0.45, flexShrink: 0, fontSize: px(11) }}>{guilds.length}</span>
      <span style={{ opacity: 0.45, flexShrink: 0, display: "flex" }}>{open ? <IcChevronUp /> : <IcChevronDown />}</span>
    </RowBtn>
  );
}

// Liste à plat en réorganisation ou en parcours des masqués ; regroupée par
// dossier sinon. Le rendu d'un serveur reste celui de l'appelant.
export function FolderedList<G extends { id: string; name: string; icon?: string | null; folder?: GuildFolder | null }>({ guilds, flat, renderGuild, badge }: {
  guilds: G[]; flat: boolean; renderGuild: (g: G, index: number) => any; badge?: (gs: G[]) => number;
}) {
  const [open, toggle] = useOpenFolders();
  const entries: FolderEntry<G>[] = flat ? guilds.map((guild, index) => ({ kind: "guild" as const, guild, index })) : groupByFolder(guilds);
  const marks = flat ? folderMarks(guilds) : [];
  return <>{entries.map((e) => {
    if (e.kind === "guild") {
      const f = marks[e.index];
      return f ? <div key={"in-" + e.guild.id} style={{ marginLeft: 6, paddingLeft: 6, borderLeft: `2px solid ${folderColor(f)}` }}>{renderGuild(e.guild, e.index)}</div>
        : renderGuild(e.guild, e.index);
    }
    const gs = e.items.map((it) => it.guild);
    const isOpen = open.has(e.folder.id);
    return (
      <div key={"folder-" + e.folder.id} style={{ marginBottom: 5 }}>
        <FolderRowBtn folder={e.folder} guilds={gs} open={isOpen} badge={badge?.(gs)} onClick={() => toggle(e.folder.id)} />
        {isOpen && <div style={{ marginTop: 4, marginLeft: 6, paddingLeft: 6, borderLeft: `2px solid ${folderColor(e.folder)}` }}>
          {e.items.map((it) => renderGuild(it.guild, it.index))}
        </div>}
      </div>
    );
  })}</>;
}

// Salon vocal sous un serveur déplié — même rangée, en plus petit (`sub`),
// posée derrière le rail d'accent du serveur.
function ChannelRowBtn({ channel, joining, onClick }: {
  channel: VoiceChannel; joining: boolean; onClick: () => void;
}) {
  const { px } = useQamUi();
  return (
    <div style={{ marginTop: px(2) }}>
      <RowBtn sub active={joining} onClick={onClick}>
        <span style={{ opacity: 0.55, fontSize: px(11), flexShrink: 0, display: "flex" }}><IcSpeaker /></span>
        <span style={{ flex: 1, textAlign: "left", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
          {joining ? t("connecting") : channel.name}
        </span>
        <MemberAvatars members={channel.members} />
      </RowBtn>
    </div>
  );
}

export function ChannelBrowser() {
  const fill = useFillHeight();
  const [guilds, setGuilds] = useState<Guild[]>([]);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [joining, setJoining] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showHidden, setShowHidden] = useState(false);
  // Les puces ↑/↓/œil restent CACHÉES par défaut (demande user) : un bouton
  // dédié les révèle, plutôt que d'encombrer chaque rangée en permanence.
  const [editMode, setEditMode] = useState(false);
  useBackHandler(() => { setExpanded(null); return true; }, expanded !== null);

  // `guilds` contient TOUJOURS l'ensemble complet (masqués inclus, avec leur
  // flag `hidden`) — c'est `visibleGuilds` ci-dessous qui filtre pour
  // l'affichage. Piège évité : si on retirait les masqués du state au moment
  // même où on les masque, `hiddenCount` retombait à 0 juste après un masquage
  // (plus aucune trace qu'il en existait un) → le bouton "afficher les
  // masqués" ne réapparaissait jamais → impossible de les récupérer.
  // #28 : ouvrir l'onglet pendant que Discord démarre encore échouait DÉFINITIVEMENT
  // — les stores Vencord n'étaient pas résolus, et il fallait quitter puis rouvrir
  // pour retenter. On réessaie tout seul tant que l'échec est transitoire (Discord
  // qui démarre ou se reconnecte), sans jamais boucler à l'infini.
  const retries = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const alive = useRef(true);
  const MAX_RETRIES = 10;

  const refresh = () => {
    call<[boolean], any>("get_guilds_vc", true).then(res => {
      if (!alive.current) return;
      if (Array.isArray(res)) { retries.current = 0; setError(null); setGuilds(res); }
      else setError(t("error") + JSON.stringify(res));
    }).catch(e => {
      if (!alive.current) return;
      const s = errCode(e);
      const transient = s.includes("stores_not_ready") || s.includes("discord_reconnecting");
      setError(errText(e));
      if (transient && retries.current < MAX_RETRIES) {
        retries.current += 1;
        // 1 s, 2 s, 3 s… : court au début (le cas courant se résout en quelques
        // secondes), sans marteler le backend si Discord ne revient jamais.
        timer.current = setTimeout(refresh, 1000 * retries.current);
      }
    });
  };

  useEffect(() => {
    alive.current = true;
    refresh();
    return () => {
      alive.current = false;
      if (timer.current) clearTimeout(timer.current);
    };
  }, []);

  const join = async (channelId: string, guildId: string) => {
    setJoining(channelId);
    await call("join_vc", channelId, guildId).catch(e => setError(errText(e)));
    setTimeout(() => setJoining(null), 2000);
  };

  // Préférence 100% locale à Steamcord (persistée côté backend) — le tri natif
  // Discord ne survit pas à un redémarrage du client, vérifié en vrai. Chaque
  // déplacement "cristallise" l'ordre AFFICHÉ courant : un nouveau serveur
  // (jamais dans cette liste) atterrira après ceux déjà ordonnés, jamais perdu.
  // Opère sur les positions RÉELLES dans `guilds` (pas dans la liste visible
  // filtrée) pour ne jamais déplacer un masqué par accident.
  const move = (guildId: string, delta: number) => {
    setGuilds(prev => {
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

  const toggleHidden = (guild: Guild) => {
    const nextHidden = !guild.hidden;
    call("set_guild_hidden", guild.id, nextHidden).catch(() => {});
    setGuilds(prev => prev.map(g => (g.id === guild.id ? { ...g, hidden: nextHidden } : g)));
  };

  if (error)
    return <Notice tone="error">{error}</Notice>;

  if (guilds.length === 0)
    return <Notice>{t("loading_servers")}</Notice>;

  const hiddenCount = guilds.filter(g => g.hidden).length;
  const visibleGuilds = showHidden ? guilds : guilds.filter(g => !g.hidden);

  return (
    <div>
      <Focusable flow-children="row" style={{ display: "flex", justifyContent: "center", alignItems: "center", gap: 4, marginBottom: 4 }}>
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
        <TinyIconBtn title={t("a11y_refresh")} onClick={refresh}><IcRefresh /></TinyIconBtn>
      </Focusable>
      <div ref={fill.ref} style={{ maxHeight: fill.height, overflowY: "auto", margin: "0 -3px", padding: 3, boxSizing: "border-box" }}>
        <FolderedList guilds={visibleGuilds} flat={editMode || showHidden}
          badge={(gs) => gs.reduce((n, g) => n + g.channels.reduce((m, c) => m + (c.members?.length ?? 0), 0), 0)}
          renderGuild={(guild, i) => {
          const totalActive = guild.channels.reduce((n, c) => n + (c.members?.length ?? 0), 0);
          return (
            <div key={guild.id} style={{ marginBottom: 5, opacity: guild.hidden ? 0.5 : 1 }}>
              {/* Œil visible dès qu'on parcourt les masqués (récupérer un
                  serveur doit être direct, pas coincé derrière le mode
                  réorganisation) ; ↑/↓ restent réservés au mode réorganisation. */}
              {(editMode || showHidden) ? (
                <Focusable flow-children="row" style={{ display: "flex", alignItems: "center", gap: 3 }}>
                  <GuildRowBtn guild={guild} totalActive={totalActive} expanded={expanded === guild.id}
                    onClick={() => setExpanded(expanded === guild.id ? null : guild.id)} flex />
                  {editMode && !showHidden && (
                    <>
                      <TinyIconBtn onClick={() => move(guild.id, -1)} disabled={i === 0} title={t("server_move_up")}><IcChevronUp /></TinyIconBtn>
                      <TinyIconBtn onClick={() => move(guild.id, 1)} disabled={i === visibleGuilds.length - 1} title={t("server_move_down")}><IcChevronDown /></TinyIconBtn>
                    </>
                  )}
                  <TinyIconBtn onClick={() => toggleHidden(guild)} title={guild.hidden ? t("server_unhide") : t("server_hide")}>
                    {guild.hidden ? <IcEye /> : <IcEyeSlash />}
                  </TinyIconBtn>
                </Focusable>
              ) : (
                <GuildRowBtn guild={guild} totalActive={totalActive} expanded={expanded === guild.id}
                  onClick={() => setExpanded(expanded === guild.id ? null : guild.id)} />
              )}

              {expanded === guild.id && (
                <Rail>
                  {guild.channels.map(ch => (
                    <ChannelRowBtn key={ch.id} channel={ch} joining={joining === ch.id}
                      onClick={() => join(ch.id, guild.id)} />
                  ))}
                </Rail>
              )}
            </div>
          );
        }} />
      </div>
    </div>
  );
}
