import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { BsPinAngle } from "react-icons/bs";
import { t } from "../i18n";
import { useQamUi } from "../qamUi";
import { IcChat, IcReorder } from "./Icons";
import { PanelTitle, PANEL_BORDER, PANEL_BG } from "./Kit";
import { MiniBtn } from "./Styled";

// Messages privés en deux cartes, favoris puis récents, communes au vocal et au
// textuel. Monter / descendre ne s'affichent qu'en réorganisant : à 28 px sur
// chaque ligne, ils prenaient la place du nom.
//
// Les deux cartes sont DESSINÉES par tranches (titre, puis une tranche par ligne)
// dans un seul parent. Avec un vrai conteneur par carte, épingler changeait la
// ligne de parent : React la recréait et la manette perdait sa place.
export function DmSections<T extends { id: string; pinned?: boolean }>({ channels, render }: {
  channels: T[]; render: (channel: T, organize: boolean) => ReactNode;
}) {
  const { px } = useQamUi();
  const [wanted, setOrganize] = useState(false);
  const pinned = channels.filter((c) => c.pinned), recent = channels.filter((c) => !c.pinned);
  const organize = wanted && pinned.length > 1;
  const r = px(12);
  // Une ligne qui DESCEND (désépingler, « descendre ») est sortie puis remise
  // dans la page : le navigateur lui retire le focus sans que React le signale.
  // Elle est toujours là : on lui rend le focus, sinon la manette repart du haut.
  const held = useRef<HTMLElement | null>(null);
  const order = [...pinned, null, ...recent].map((c) => c?.id ?? "|").join();
  useLayoutEffect(() => {
    const el = held.current;
    if (el?.isConnected && el.ownerDocument.activeElement !== el) el.focus();
  }, [order]);
  const sides = { borderLeft: PANEL_BORDER, borderRight: PANEL_BORDER };

  const title = (key: string, text: string, icon: ReactNode, right?: ReactNode) => (
    <div key={key} style={{ ...sides, borderTop: PANEL_BORDER, background: PANEL_BG, color: "#fff", boxSizing: "border-box",
      padding: `${px(11)}px ${px(11)}px ${px(5)}px`, borderRadius: `${r}px ${r}px 0 0` }}>
      <PanelTitle icon={icon} right={right}>{text}</PanelTitle>
    </div>
  );
  const rows = (list: T[], moving: boolean) => list.map((c, i) => {
    const last = i === list.length - 1;
    return (
      <div key={c.id} onFocus={(e) => { held.current = e.target as HTMLElement; }} onBlur={() => { held.current = null; }}
        style={{ ...sides, borderBottom: last ? PANEL_BORDER : "none", background: PANEL_BG,
        color: "#fff", boxSizing: "border-box", padding: `0 ${px(11)}px ${px(last ? 11 : 5)}px`,
        borderRadius: last ? `0 0 ${r}px ${r}px` : 0, marginBottom: last ? px(10) : 0 }}>
        {render(c, moving)}
      </div>
    );
  });

  return <>{[
    ...(pinned.length ? [
      title("fav", t("conversations_favorites"), <BsPinAngle focusable="false" />, pinned.length > 1 && (
        <MiniBtn compact pressed={organize} title={t(organize ? "servers_edit_done" : "dm_reorder")} onClick={() => setOrganize(!organize)}>
          <span style={{ display: "flex", color: organize ? "#a5acff" : undefined }}><IcReorder /></span>
        </MiniBtn>
      )),
      ...rows(pinned, organize),
    ] : []),
    ...(recent.length ? [title("recent", t("conversations_recent"), <IcChat />), ...rows(recent, false)] : []),
  ]}</>;
}
