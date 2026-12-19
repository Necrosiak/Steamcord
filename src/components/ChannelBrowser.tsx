import { DialogButton } from "@decky/ui";
import { useState } from "react";
import { t } from "../i18n";
import { focusHalo, ACCENT, Pill, RowBtn, TWO_LINES, ONLINE } from "./Styled";
import { useQamUi } from "../qamUi";
import { IcSpeaker, IcChevronUp, IcChevronDown, IcFolder } from "./Icons";
import { GuildFolder, FolderEntry, folderColor, folderLabel, folderMarks, groupByFolder, useOpenFolders } from "../guildFolders";

interface ChannelMember { id: string; avatar: string | null; }
export interface VoiceChannel { id: string; name: string; members: ChannelMember[]; }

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
        <img alt=""
          key={m.id}
          src={m.avatar
            ? `https://cdn.discordapp.com/avatars/${m.id}/${m.avatar}.webp?size=32`
            : `https://cdn.discordapp.com/embed/avatars/0.png`}
          width={av} height={av}
          style={{ borderRadius: "50%", border: "1px solid rgba(255,255,255,0.15)", objectFit: "cover", flexShrink: 0 }}
        />
      ))}
      {extra > 0 && <span style={{ fontSize: px(11), opacity: 0.85 }}>+{extra}</span>}
      <span style={{ fontSize: px(12), opacity: 0.85, marginLeft: px(2) }}>{members.length}</span>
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
  const s = px(34);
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
        width: s, minWidth: s, height: "auto", alignSelf: "stretch", padding: 0, margin: 0, minHeight: s, boxSizing: "border-box",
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
    return <img alt="" src={`https://cdn.discordapp.com/icons/${id}/${icon}.webp?size=64`}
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
        ? <img alt="" key={g.id} src={`https://cdn.discordapp.com/icons/${g.id}/${g.icon}.webp?size=32`} width={cell} height={cell} style={{ borderRadius: "50%", objectFit: "cover" }} />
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
    <RowBtn active={open} expanded={open} onClick={onClick}>
      <FolderIcon folder={folder} guilds={guilds} open={open} size={px(26)} />
      <span style={{ flex: 1, textAlign: "left", fontSize: px(13), fontWeight: open ? 600 : 500,
                     ...TWO_LINES }}>{folderLabel(folder, guilds)}</span>
      {!!badge && <Pill color={ONLINE} title={`${badge} ${t("in_call")}`}>{badge}</Pill>}
      <span style={{ opacity: 0.85, flexShrink: 0, fontSize: px(11) }}>{guilds.length}</span>
      <span style={{ opacity: 0.85, flexShrink: 0, display: "flex" }}>{open ? <IcChevronUp /> : <IcChevronDown />}</span>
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
export function ChannelRowBtn({ channel, joining, onClick }: {
  channel: VoiceChannel; joining: boolean; onClick: () => void;
}) {
  const { px } = useQamUi();
  return (
    <div style={{ marginTop: px(2) }}>
      <RowBtn sub active={joining} onClick={onClick}>
        <span style={{ opacity: 0.85, fontSize: px(11), flexShrink: 0, display: "flex" }}><IcSpeaker /></span>
        <span style={{ flex: 1, textAlign: "left", ...TWO_LINES }}>
          {joining ? t("connecting") : channel.name}
        </span>
        <MemberAvatars members={channel.members} />
      </RowBtn>
    </div>
  );
}
