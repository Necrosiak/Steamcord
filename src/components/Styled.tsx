// Shared visual kit — same design language as the SkullKey / BC250-Toolkit
// plugins: focusable controls with a white halo + colored glow + a slight
// scale on gamepad focus, one accent color per section. Keeping every
// Steamcord control on this kit makes the three plugins read as one family.
import { DialogButton } from "@decky/ui";
import { useCallback, useState, type ReactNode } from "react";
import { useQamUi } from "../qamUi";
import { IcChevronDown, SteamcordLogo } from "./Icons";

const Btn = DialogButton as any;

import { chromeHideMarkerRef } from "../modalLayout";
export { FULL_BLEED, VIDEO_FULL_BLEED, chromeHideMarkerRef, videoFullscreenMarkerRef, setVeilAlpha } from "../modalLayout";

// Cadre commun des fenêtres Steamcord ouvertes depuis les notifications.
// Le marqueur est un frère du panneau : l'effacement du chrome Steam ne
// traverse donc jamais notre propre fond sombre (même règle que la vue agrandie).
export function SteamcordModalFrame({ children, maxWidth = 720 }:
  { children: ReactNode; maxWidth?: number }) {
  return <>
    <div ref={chromeHideMarkerRef} style={{ display: "none" }} />
    <div className="sc-ui" style={{
      width: "100%", maxWidth, margin: "0 auto", boxSizing: "border-box",
      borderRadius: 12, overflow: "hidden", color: "#f4f5f7",
      background: "#11151d", border: "1px solid rgba(255,255,255,.10)",
      boxShadow: "0 22px 60px rgba(0,0,0,.55)",
    }}>
      <div style={{
        display: "flex", alignItems: "center", gap: 9, padding: "12px 16px",
        background: "#20252f", borderBottom: "1px solid rgba(255,255,255,.08)",
        fontSize: 16, fontWeight: 800,
      }}><SteamcordLogo size={27} /> Steamcord</div>
      {children}
    </div>
  </>;
}

// Hauteur d'une liste scrollable qui remplit le QAM JUSQU'EN BAS SANS déborder,
// quelle que soit la machine : mesurée depuis la position réelle du conteneur
// (getBoundingClientRect) — un maxHeight en dur (280px historique) laissait un
// grand vide sous les listes. ⚠️ PIÈGE MESURÉ AU CDP (19/07) : le code des
// plugins Decky tourne dans le SharedJSContext dont la fenêtre fait 1×1 px —
// le `window` global est INUTILISABLE pour mesurer le QAM. Le DOM du panneau,
// lui, vit dans la fenêtre QuickAccess (766 pt de haut sur cette machine,
// unités logiques dpr≈1.28 — indépendant de la résolution physique) → on
// mesure TOUT via la fenêtre du document de l'élément (ownerDocument.
// defaultView). `bottom` : la légende manette (A/B) est HORS de la fenêtre
// QuickAccess (vérifié : scrollHeight == innerHeight == 766) → une petite
// marge de respiration suffit.
export function useFillHeight(min = 180, bottom = 12) {
  const [height, setHeight] = useState<number>(min);
  const ref = useCallback((el: HTMLDivElement | null) => {
    if (!el) return;
    const win = el.ownerDocument?.defaultView || window;
    let timer: any = null;
    const compute = () => {
      // Auto-nettoyage : les vues du QAM montent/démontent souvent, et un ref
      // callback ne repasse pas forcément par null — listener + interval se
      // retirent tout seuls dès que l'élément a quitté le DOM.
      if (!el.isConnected) {
        win.removeEventListener("resize", compute);
        if (timer) { clearInterval(timer); timer = null; }
        return;
      }
      const top = el.getBoundingClientRect().top;
      const avail = Math.floor(win.innerHeight - top - bottom);
      // Garde anti-débordement/anti-bogue : pendant une frame de layout ou
      // l'animation d'ouverture, top peut être 0/négatif (hauteur énorme) et
      // la fenêtre peut être minuscule (hauteur négative) → on n'écrit que des
      // mesures plausibles et on retentera au prochain tick.
      if (top <= 0 || avail <= 0) return;
      setHeight(avail > min ? avail : min);
    };
    // Au montage le QAM anime encore son ouverture → plusieurs passes, puis
    // re-mesure périodique : si le contenu AU-DESSUS de la liste change de
    // hauteur (bannière d'erreur, boutons contextuels), la liste se recale.
    setTimeout(compute, 0);
    setTimeout(compute, 300);
    timer = setInterval(compute, 1500);
    win.addEventListener("resize", compute);
  }, []);
  return { ref, height };
}

// Discord blurple — Steamcord's primary accent.
export const ACCENT = "#5865f2";
// Semantic section colors reused across the panel.
export const DANGER = "#ed4245";   // stop / disconnect / logout
export const ONLINE = "#23a55a";   // active / online

// The Steam DialogButton's native focus paints a light background + dark text
// → our forced-white text becomes unreadable. Every control drives its own
// focus instead: white ring + colored glow + a slight pop. `focusHalo` is the
// single source of truth for that look, spread into a control's style.
export function focusHalo(color: string, focused: boolean, scale = 1.02) {
  const c = color || ACCENT;
  return {
    boxShadow: focused ? `0 0 0 2px #fff, 0 0 8px 1px ${c}` : "none",
    transform: focused ? `scale(${scale})` : "scale(1)",
    transition: "box-shadow .08s ease, transform .08s ease",
    // position:relative makes zIndex effective so a focused control (and its
    // glow) lifts above tightly-packed flex siblings instead of being overpainted.
    position: "relative" as const,
    zIndex: focused ? 1 : 0,
  };
}

// Variante pour les listes de la vue agrandie (#43) : ces tuiles vivent dans une
// zone qui défile et qui rogne tout ce qui dépasse. Le grossissement (1 % d'une
// ligne de 1200 px = 6 px de chaque côté) et la lueur colorée y étaient coupés
// net, ce qui dessinait un second cadre autour du halo. Anneau blanc seul.
export function listHalo(focused: boolean) {
  return {
    boxShadow: focused ? "0 0 0 2px #fff" : "none",
    transition: "box-shadow .08s ease",
    position: "relative" as const,
    zIndex: focused ? 1 : 0,
  };
}

// Clickable card: colored background when active, white halo + colored glow on
// gamepad focus. Mirrors SkullKey's CardBtn.
export function CardBtn({ active, focused, color, disabled, center, big, onClick, onFocus, onBlur, onGamepadFocus, onGamepadBlur, children }: any) {
  const { px } = useQamUi();
  const c = color || ACCENT;
  return (
    <Btn noFocusRing
      disabled={disabled}
      onClick={onClick}
      onFocus={onFocus}
      onBlur={onBlur}
      onGamepadFocus={onGamepadFocus}
      onGamepadBlur={onGamepadBlur}
      style={{
        display: "flex", alignItems: "center", justifyContent: center ? "center" : "flex-start",
        gap: px(8), width: "100%", minWidth: 0,
        padding: big ? `${px(12)}px ${px(14)}px` : `${px(8)}px ${px(10)}px`,
        margin: 0, minHeight: px(big ? 44 : 36), boxSizing: "border-box",
        overflow: "visible", lineHeight: 1.2,
        borderRadius: px(8), color: "#fff", fontSize: px(big ? 14 : 13), fontWeight: active ? 700 : 400,
        background: active ? c : "rgba(255,255,255,0.05)",
        border: active ? "1px solid " + c : "1px solid transparent",
        opacity: disabled ? 0.5 : 1,
        ...focusHalo(c, focused),
      }}
    >
      {children}
    </Btn>
  );
}

// Self-focused CardBtn for isolated actions (owns its focus state).
export function ActionCard({ color, active, disabled, center, big, onClick, children }: any) {
  const [focused, setFocused] = useState(false);
  return (
    <CardBtn
      color={color}
      active={active}
      disabled={disabled}
      focused={focused}
      center={center !== false}
      big={big}
      onClick={onClick}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      onGamepadFocus={() => setFocused(true)}
      onGamepadBlur={() => setFocused(false)}
    >
      {children}
    </CardBtn>
  );
}

// Square icon button (voice toolbar) with the same halo treatment. `active`
// paints the accent as a solid background (e.g. muted/live state).
// Les boutons vocaux se partagent la largeur de leur carte.
export function toolbarBtnStyle(px: (n: number) => number) {
  return {
    height: px(42), minHeight: px(42), flex: "1 1 0", width: "auto", minWidth: 0, maxWidth: px(160),
    margin: 0, padding: 0, boxSizing: "border-box" as const,
    overflow: "visible" as const, lineHeight: 1, fontSize: px(20),
  };
}

export function IconBtn({ color, active, disabled, title, onClick, children }: any) {
  const [focused, setFocused] = useState(false);
  const { px } = useQamUi();
  const c = color || ACCENT;
  return (
    <Btn noFocusRing
      disabled={disabled}
      onClick={onClick}
      title={title}
      aria-label={title}
      aria-pressed={active === undefined ? undefined : !!active}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      onGamepadFocus={() => setFocused(true)}
      onGamepadBlur={() => setFocused(false)}
      style={{
        height: px(48), width: px(52), minWidth: px(52), minHeight: px(48), padding: 0, margin: 0,
        boxSizing: "border-box", overflow: "visible", lineHeight: 1, fontSize: px(20),
        display: "flex", alignItems: "center", justifyContent: "center",
        borderRadius: px(6), color: "#fff",
        background: active ? c : "rgba(255,255,255,0.06)",
        opacity: disabled ? 0.5 : 1,
        ...focusHalo(c, focused, 1.06),
      }}
    >
      <span aria-hidden="true" style={{ display: "contents" }}>{children}</span>
    </Btn>
  );
}

// ── Vocabulaire commun des listes et des blocs ──────────────────────────────
// #45 (Havok027) : « applique l'interface vocale comme l'interface textuelle,
// à TOUS les menus ». La 1.31 avait redessiné la liste des serveurs du vocal
// (cartes arrondies + halo partagé + pastilles + rail d'accent) mais ce
// traitement vivait dans ChannelBrowser, en un seul exemplaire, et le reste du
// plugin (MP, liste de serveurs du textuel, participants, sélecteurs, modales)
// gardait le focus natif de Steam et des tailles en dur. On énonce donc le
// langage ICI, une fois, et chaque écran s'y branche — sinon la prochaine vue
// dépareillera exactement de la même façon.

// Pastille teintée : un compte, un état (« LIVE », « en appel », 3 actifs).
// Fond = la couleur à 16 %, texte = la couleur pleine. Se lit d'un coup d'œil
// sans entrer en concurrence avec le libellé voisin, qui est en blanc.
export function Pill({ color, children, title }: any) {
  const { px } = useQamUi();
  const c = color || ONLINE;
  return (
    <span
      title={title}
      aria-label={title}
      style={{
        display: "inline-flex", alignItems: "center", gap: px(3), flexShrink: 0,
        // Mélangée à du blanc, sur fond sombre : la couleur pleine ne se lisait
        // plus sur une rangée choisie à la manette (contraste mesuré à 1,7).
        fontSize: px(10), fontWeight: 700, lineHeight: 1.4, color: `color-mix(in srgb, ${c} 45%, #fff)`,
        background: `color-mix(in srgb, ${c} 25%, #10151c)`, borderRadius: px(8),
        padding: `${px(1)}px ${px(6)}px`,
      }}
    >
      {children}
    </span>
  );
}

// Nom d'une rangée : deux lignes avant de couper, pour les noms longs et les
// polices agrandies.
export const TWO_LINES = { display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden",
  whiteSpace: "normal", overflowWrap: "anywhere", lineHeight: 1.25 } as const;

// `#rrggbb` + alpha → `rgba(...)`. Les couleurs sémantiques sont des hex
// (ACCENT/DANGER/ONLINE) et les fonds teintés en ont besoin en rgba.
export function hexA(hex: string, a: number): string {
  const h = (hex || "").replace("#", "");
  if (h.length !== 6) return hex;
  const n = parseInt(h, 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
}

// Surface d'un bloc (une personne dans le vocal, une conversation, un
// événement). Même arrondi et même fond que les rangées de serveur, plus un
// liseré : sans lui, deux blocs collés se lisent comme un seul pavé gris.
// Curseurs : deux mesures, prises au CDP le 13/09 dans le document du QAM.
//
//   .steamcord-slider          258 px → 234 px utiles
//     div anonyme              234 px  ✓
//       div anonyme            234 px  ✓
//         div anonyme, flex    270 px   min-width: 270px   ← LE coupable
//           …SliderControl…    270 px
//             .SliderTrack     270 px, overflow: hidden, pastille en pseudo-élément
//
// Ce n'est ni une largeur du contrôle ni une marge : un div ANONYME du composant
// Steam impose un plancher de 270 px à tout le sous-arbre. Il déborde donc de
// 36 px de la place qu'on lui donne, et son propre `overflow: hidden` coupe la
// pastille arrivée au bout. Trois tentatives ont échoué avant d'aller mesurer :
// marge 12 px, marge 20 px, `overflow: visible` sur la liste — toutes AU-DESSUS
// du problème, qui est entièrement sous notre conteneur.
//
// On relâche donc le plancher (`min-width: 0` suffit : les parents sont déjà en
// `flex: 1 1 auto`, ils se remettent à la bonne taille tout seuls) et on laisse
// la pastille dépasser son rail. Scopé à une classe à nous : les curseurs natifs
// de Steam partagent ce composant, on n'y touche pas.
//
// ⚠️ Le style va dans le document de l'ÉLÉMENT, pas dans `document`. Le plugin
// s'exécute dans SharedJSContext mais s'affiche dans la fenêtre du QAM : une
// première version injectait dans le mauvais document — la classe était bien
// posée, la règle n'existait nulle part, et rien ne changeait.
const SLIDER_FIX_CSS =
  ".steamcord-slider *{min-width:0!important}" +
  ".steamcord-slider .SliderTrack{overflow:visible!important}" +
  // Curseur Sons Jeu / Discord : côté gauche (rempli, dessiné par ::before avec
  // --left-track-color) = jeu en bleu Steam ; fond de la piste = Discord en violet.
  ".steamcord-mix .SliderTrack{background:#5865F2!important;--left-track-color:#1a9fff!important}" +
  // Graduations : la piste est rentrée de 10 px dans le champ, pas leur rangée
  // (mesuré au CDP le 30/09 : crans à x=80/312 pour un champ 82→314) → elles
  // débordaient du halo et ne tombaient plus aux bouts de la piste.
  ".steamcord-mix .SliderControl+div{padding:0 10px!important;box-sizing:border-box!important}";

export function useSliderClipFix() {
  return useCallback((el: HTMLElement | null) => {
    const doc = el && el.ownerDocument;
    if (!doc || doc.getElementById("steamcord-slider-fix")) return;
    try {
      const style = doc.createElement("style");
      style.id = "steamcord-slider-fix";
      style.textContent = SLIDER_FIX_CSS;
      doc.head.appendChild(style);
    } catch (_) { /* purement cosmétique : on laisse Steam rogner */ }
  }, []);
}

export function Card({ tint, active, children, style }: any) {
  const { px } = useQamUi();
  const c = tint || ACCENT;
  return (
    <div
      style={{
        borderRadius: px(10), boxSizing: "border-box", width: "100%", maxWidth: "100%",
        overflow: "visible",
        background: active ? hexA(c, 0.14) : "rgba(255,255,255,0.05)",
        border: `1px solid ${active ? hexA(c, 0.4) : "rgba(255,255,255,0.06)"}`,
        transition: "background .12s ease, border-color .12s ease",
        ...(style || {}),
      }}
    >
      {children}
    </div>
  );
}

// Rail d'accent vertical : rattache un contenu à CE qui le précède (salons
// d'un serveur déplié, aperçu sous un pseudo). Sans lui, dès qu'on a fait
// défiler un peu, une liste imbriquée se confond avec la liste parente.
export function Rail({ children, color }: any) {
  const { px } = useQamUi();
  return (
    <div style={{
      marginLeft: px(13), marginTop: px(3), paddingLeft: px(9),
      borderLeft: `${px(2)}px solid ${hexA(color || ACCENT, 0.35)}`,
    }}>
      {children}
    </div>
  );
}

// Rangée cliquable pleine largeur : LE motif de toutes les listes du plugin
// (serveur, salon, conversation, événement, capture, clip). `active` peint
// l'accent en fond, le focus manette reprend le halo commun. C'est la
// généralisation de GuildRowBtn, qui était le seul à l'avoir.
export function RowBtn({
  active, color, disabled, sub, flex, gap, minHeight, radius, embedded, expanded, label, onClick, title, children,
}: any) {
  const [focused, setFocused] = useState(false);
  const { px } = useQamUi();
  const c = color || ACCENT;
  return (
    <Btn noFocusRing
      disabled={disabled}
      onClick={onClick}
      title={title}
      aria-label={label ?? title}
      aria-expanded={expanded}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      onGamepadFocus={() => setFocused(true)}
      onGamepadBlur={() => setFocused(false)}
      style={{
        display: "flex", alignItems: "center", gap: px(gap ?? (sub ? 7 : 9)),
        // `flex` : la rangée partage sa ligne avec des puces (mode réorganisation).
        width: flex ? 0 : "100%", flex: flex ? "1 1 0%" : undefined,
        minWidth: 0, margin: 0, boxSizing: "border-box",
        padding: sub ? `${px(5)}px ${px(9)}px` : `${px(6)}px ${px(9)}px`,
        minHeight: px(minHeight ?? (sub ? 32 : 42)),
        borderRadius: px(radius ?? (sub ? 8 : 10)),
        overflow: "visible", lineHeight: 1.2, color: "#fff",
        fontSize: px(sub ? 12 : 13),
        opacity: disabled ? 0.5 : 1,
        background: active
          ? c
            : focused ? (sub ? hexA(c, 0.7) : hexA(c, 0.85)) : embedded ? "transparent" : "rgba(255,255,255,0.05)",
        // Anneau blanc seul, sans agrandissement ni lueur : ces rangées vivent
        // dans des listes qui défilent, où tout ce qui dépasse est coupé net et
        // dessinait un 2e cadre — même correctif que les listes de la vue
        // agrandie (#43, moi952).
        ...listHalo(focused),
      }}
    >
      {children}
    </Btn>
  );
}

// Bouton d'action compact DANS un bloc (couper le son de quelqu'un, regarder
// son partage, plein écran d'une tuile). Plus discret qu'une ActionCard, même
// halo. `on` = état enclenché, peint en couleur pleine.
export function InlineBtn({ on, color, tone, big, disabled, onClick, title, children }: any) {
  const [focused, setFocused] = useState(false);
  const { px } = useQamUi();
  const c = color || ACCENT;
  const rest = tone === "accent" ? hexA(ACCENT, 0.45) : "rgba(255,255,255,0.08)";
  return (
    <Btn noFocusRing
      disabled={disabled}
      onClick={onClick}
      title={title}
      aria-label={title}
      aria-pressed={on === undefined ? undefined : !!on}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      onGamepadFocus={() => setFocused(true)}
      onGamepadBlur={() => setFocused(false)}
      style={{
        width: "100%", margin: 0, padding: `${px(big ? 7 : 5)}px 0`, minHeight: px(big ? 38 : 32),
        boxSizing: "border-box", borderRadius: px(8),
        display: "flex", alignItems: "center", justifyContent: "center", gap: px(big ? 8 : 6),
        fontSize: px(big ? 13 : 12), fontWeight: 600, lineHeight: 1.2, color: "#fff",
        overflow: "visible", opacity: disabled ? 0.5 : 1,
        background: on ? c : focused ? hexA(ACCENT, 0.85) : rest,
        ...focusHalo(on ? c : ACCENT, focused),
      }}
    >
      {children}
    </Btn>
  );
}

// Puce d'action minuscule alignée à droite d'un titre (rafraîchir, replier).
// Reprend le halo au lieu du focus natif, qui posait un fond clair et du texte
// sombre sur ces boutons-là aussi.
export function MiniBtn({ onClick, disabled, title, compact, dmAction, onGamepadDirection, pressed, children }: any) {
  const [focused, setFocused] = useState(false);
  const { px } = useQamUi();
  return (
    <Btn noFocusRing
      disabled={disabled}
      onClick={onClick}
      title={title}
      aria-label={title}
      aria-pressed={pressed}
      data-sc-dm-action={dmAction}
      onGamepadDirection={onGamepadDirection}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      onGamepadFocus={() => setFocused(true)}
      onGamepadBlur={() => setFocused(false)}
      style={{
          margin: 0, padding: compact ? px(4) : `${px(3)}px ${px(9)}px`, minHeight: px(compact ? 34 : 32), minWidth: compact ? px(34) : 0,
          // Toute la hauteur de la ligne : plus petit que son voisin, Steam le saute en montant ou descendant.
          ...(compact ? { alignSelf: "stretch", height: "auto" } : {}),
          width: compact ? px(34) : undefined, flex: compact ? `0 0 ${px(34)}px` : undefined,
        boxSizing: "border-box", borderRadius: px(8), fontSize: px(11), lineHeight: 1.2,
        color: "#fff", overflow: "visible", opacity: disabled ? 0.5 : 1,
          display: "flex", alignItems: "center", justifyContent: compact ? "center" : undefined, flexShrink: compact ? 0 : undefined, gap: px(5),
          background: focused ? hexA(ACCENT, 0.85) : compact ? "transparent" : "rgba(255,255,255,0.06)",
        ...focusHalo(ACCENT, focused, 1.06),
      }}
    >
      {children}
    </Btn>
  );
}

// Titre de section : même graisse et même discrétion partout (aperçu local,
// « salons », « à venir »). Sans ça chaque écran inventait sa propre étiquette.
export function SectionLabel({ children, style }: any) {
  const { px } = useQamUi();
  return (
    <div style={{
      fontSize: px(10), fontWeight: 700, letterSpacing: 0.4, textTransform: "uppercase",
      opacity: 0.75, marginBottom: px(3), display: "flex", alignItems: "center", gap: px(5),
      ...(style || {}),
    }}>
      {children}
    </div>
  );
}

// Message d'état d'une liste (chargement, vide, erreur) — trois écrans les
// écrivaient avec trois tailles et trois opacités différentes.
export function Notice({ tone, children }: any) {
  const { px } = useQamUi();
  const color = tone === "error" ? "#ff6b6b" : tone === "warn" ? "#ffb74d" : "#fff";
  return (
    <div style={{
      padding: `${px(8)}px ${px(6)}px`, fontSize: px(12), lineHeight: 1.35,
      color, opacity: tone ? 0.95 : 0.6,
    }}>
      {children}
    </div>
  );
}

// En-tête de section repliable (soundboard, overlays, événements). Trois
// écrans dessinaient le leur, avec trois tailles et trois chevrons différents
// (dont deux caractères « ▴/▾ ») — c'est exactement ce que #45 reproche.
export function CollapseHeader({ open, icon, right, onClick, children }: any) {
  const [focused, setFocused] = useState(false);
  const { px } = useQamUi();
  // Vue agrandie (ligne de ~1100 px) : le grossissement de 2 % y fait 11 px de
  // chaque côté et la lueur sort de la colonne, qui les rogne (30/09 : Soundboard,
  // Sons Jeu / Discord, Overlays en jeu). Au-delà de 600 px → anneau seul, comme
  // les listes de cette vue (listHalo). Le QAM (~270 px) garde le halo complet.
  const [wide, setWide] = useState(false);
  const measure = useCallback((el: HTMLElement | null) => {
    if (el) setWide(el.getBoundingClientRect().width > 600);
  }, []);
  return (
    <div ref={measure} style={{ width: "100%" }}>
    <Btn noFocusRing aria-expanded={!!open}
      onClick={onClick}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      onGamepadFocus={() => setFocused(true)}
      onGamepadBlur={() => setFocused(false)}
      style={{
        width: "100%", padding: `${px(6)}px ${px(9)}px`, fontSize: px(12),
        minHeight: px(34), margin: 0, boxSizing: "border-box", borderRadius: px(10),
        display: "flex", gap: px(7), alignItems: "center", overflow: "visible",
        color: "#fff", fontWeight: open ? 700 : 500, lineHeight: 1.2,
        background: open ? hexA(ACCENT, 0.28) : "rgba(255,255,255,0.05)",
        border: `1px solid ${open ? hexA(ACCENT, 0.4) : "rgba(255,255,255,0.06)"}`,
        ...(wide ? listHalo(focused) : focusHalo(ACCENT, focused)),
      }}
    >
      {icon}
      <span style={{ flex: 1, minWidth: 0, textAlign: "left", whiteSpace: "normal" }}>
        {children}
      </span>
      {right}
      <span style={{
        display: "flex", flexShrink: 0, opacity: 0.6,
        transform: open ? "rotate(180deg)" : "none", transition: "transform .12s ease",
      }}>
        <IcChevronDown size={px(12)} />
      </span>
    </Btn>
    </div>
  );
}

// Corps d'une section dépliée : légèrement en retrait du fond, arrondi comme
// son en-tête, pour qu'on voie où la section commence et où elle finit.
export function CollapseBody({ children }: any) {
  const { px } = useQamUi();
  return (
    <div style={{
      marginTop: px(4), padding: `${px(6)}px ${px(6)}px ${px(2)}px`,
      borderRadius: px(10), background: "rgba(255,255,255,0.03)",
      display: "flex", flexDirection: "column", gap: px(6),
    }}>
      {children}
    </div>
  );
}
