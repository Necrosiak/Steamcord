// Habillage en cartes du menu rapide, frère de celui de BoneCast (Kit.tsx là-bas) :
// mêmes arrondis, mêmes interrupteurs, mêmes curseurs, en bleu Discord. Les noms
// et les props sont ceux de @decky/ui : un écran n'a qu'à importer d'ici. Liste
// déroulante, curseur et champ texte restent ceux de Steam (manette, clavier
// tactile) ; seul leur aspect change. Les tailles passent par useQamUi.
import { createContext, useContext, useState, type ReactNode } from "react";
import {
  DialogButton, Dropdown as SteamDropdown, Focusable, NavEntryPositionPreferences, SliderField as SteamSlider, TextField as SteamText,
  gamepadDialogClasses, gamepadSliderClasses,
} from "@decky/ui";
import { useQamUi } from "../qamUi";
import { ACCENT, focusHalo, hexA } from "./Styled";
import { IcChevronDown } from "./Icons";

const Btn = DialogButton as any;
const DropdownAny = SteamDropdown as any;
const SliderAny = SteamSlider as any;
const TextAny = SteamText as any;
const MUTED = "var(--sc-muted, rgba(255,255,255,0.65))";
// Nom du réglage, pour le lecteur d'écran : une liste déroulante n'annonçait que sa valeur.
const FieldName = createContext<string | undefined>(undefined);
const FIELD_BG = "rgba(0,0,0,0.28)";
const LINE = "rgba(255,255,255,0.12)";

// Les classes de Steam changent à chaque mise à jour : on les lit, et une classe
// absente ne fait que laisser l'aspect d'origine.
function css(px: (n: number) => number): string {
  // Steam donne parfois deux noms (« A- B- ») : un seul suffit, les deux ensemble
  // faisaient un sélecteur faux, ignoré sans erreur.
  const cls = (map: any, key: string) => (map?.[key] ? "." + String(map[key]).trim().split(/\s+/)[0] : ".sc-absent");
  const field = cls(gamepadDialogClasses, "Field"), track = cls(gamepadSliderClasses, "SliderTrack");
  const handle = cls(gamepadSliderClasses, "SliderHandle");
  const row = cls(gamepadDialogClasses, "FieldChildrenWithIcon"), inner = cls(gamepadDialogClasses, "FieldChildrenInner");
  const labelRow = cls(gamepadDialogClasses, "FieldLabelRow"), label = cls(gamepadDialogClasses, "FieldLabel");
  const f3 = `.sc-slider ${field}${field}${field}`;
  // Anneau de focus du plugin. !important : Steam anime le fond clair et le texte
  // sombre de ses boutons, illisibles sur nos cartes.
  const ring = `background: ${hexA(ACCENT, 0.55)} !important; color: #fff !important; animation: none !important;
  box-shadow: 0 0 0 2px #fff, 0 0 8px 1px ${ACCENT} !important;`;
  // Classe triplée : celles de Steam l'emportent sinon (arrondis de 2 px).
  const drop = ".sc-drop button.DialogButton.DialogButton.DialogButton", act = ".sc-act button.DialogButton.DialogButton.DialogButton";
  return `
${drop}, ${act} { border-radius: ${px(8)}px; min-height: ${px(38)}px; height: auto;
  box-sizing: border-box; color: #fff; font-size: ${px(13)}px; line-height: 1.25; margin: 0; }
${drop} { padding: ${px(8)}px ${px(11)}px; background: ${FIELD_BG}; box-shadow: inset 0 0 0 1px ${LINE}; }
${act} { padding: ${px(8)}px ${px(10)}px; background: rgba(255,255,255,0.08); }
${drop}.gpfocus, ${act}.gpfocus, ${drop}:hover, ${act}:hover { ${ring} }
/* Un choix long passe sur deux lignes au lieu d'être coupé. */
.sc-drop .DialogDropDown_CurrentDisplay { font-size: ${px(13)}px; line-height: 1.25; white-space: normal; overflow: visible;
  text-align: left; min-width: 0; overflow-wrap: anywhere; }
.sc-text .DialogInputLabelGroup, .sc-text .DialogInput_Wrapper { margin: 0; }
.sc-text input.DialogTextInputBase.DialogTextInputBase { background: ${FIELD_BG}; border: 1px solid ${LINE}; border-radius: ${px(8)}px;
  font-size: ${px(13)}px; padding: ${px(9)}px ${px(11)}px; margin: 0; box-shadow: none; width: 100%; box-sizing: border-box; color: #fff; }
.sc-text input.DialogTextInputBase.gpfocus, .sc-text input.DialogTextInputBase:focus { border-color: #fff !important;
  box-shadow: 0 0 0 1px #fff, 0 0 8px 1px ${ACCENT} !important; color: #fff !important; background: ${FIELD_BG} !important; }
/* Steam impose 270 px au contrôle, plus que l'intérieur d'une carte, par une règle
   en #QuickAccess-Menu : sans !important, la nôtre ne gagne jamais. */
.sc-slider { --slider-min-width: 0px; --gamepad-field-control-min-width: 0px; }
${f3} { padding: ${px(6)}px 4px; margin: 0; background: transparent; border-radius: ${px(8)}px; }
${f3}::after { display: none; }
${f3} ${row} { min-width: 0 !important; max-width: 100%; width: 100%; flex: 1 1 auto; }
${f3} ${labelRow} { width: 100%; margin: 0; }
${f3} ${label} { display: none; }
${f3} ${inner} { min-width: 0 !important; max-width: 100%; flex: 1 1 auto; }
.sc-slider ${track}${track}, .sc-slider .SliderTrack.SliderTrack { --left-track-color: ${ACCENT}; }
.sc-slider ${handle}${handle}, .sc-slider .DialogSlider_Grabber { background: #fff; }
.sc-slider .DialogSlider_Container { padding: 4px 0; margin: 0; background: transparent; }
.sc-slider .DialogSlider_Value { background: ${ACCENT}; }
/* Réglages d'accessibilité de Steam, transmis par ces deux requêtes. */
@media (prefers-contrast: more) {
  .sc-ui { --sc-muted: #fff; }
  .sc-ui .sc-panel { background: #000 !important; border-color: #fff !important; }
  .sc-ui [role=switch] rect { stroke: #fff; stroke-width: 1.5; }
}
@media (prefers-reduced-motion: reduce) { .sc-ui, .sc-ui * { transition: none !important; } }`;
}
// À poser une fois par fenêtre (menu rapide, vue agrandie), dans son propre document.
export function KitStyle() {
  const { px } = useQamUi();
  return <style>{css(px)}</style>;
}

// Remplace PanelSectionRow dans une carte, sans ses marges variables.
export const Row = ({ children }: { children?: ReactNode }) => (
  <div style={{ width: "100%", minWidth: 0 }}>{children}</div>
);

export function Tile({ color, children }: { color?: string; children: ReactNode }) {
  const { px } = useQamUi();
  return (
    <div aria-hidden="true" style={{ width: px(26), height: px(26), flexShrink: 0, borderRadius: px(8), display: "flex",
      alignItems: "center", justifyContent: "center", fontSize: px(14), color: color || "#aab2ff", background: hexA(color || ACCENT, 0.24) }}>
      {children}
    </div>
  );
}

// Fond et liseré d'une carte, partagés avec la liste des messages privés.
export const PANEL_BG = "rgba(255,255,255,0.045)";
export const PANEL_BORDER = "1px solid rgba(255,255,255,0.09)";
// Barre d'onglets du menu rapide, reprise par la navigation de la vue agrandie.
export const TABBAR = { background: "rgba(0,0,0,0.3)", border: PANEL_BORDER } as const;

export function PanelTitle({ icon, right, tint, children }: { icon?: ReactNode; right?: ReactNode; tint?: string; children: ReactNode }) {
  const { px } = useQamUi();
  return (
    <div style={{ display: "flex", alignItems: "center", gap: px(9), fontSize: px(14), fontWeight: 700, lineHeight: 1.25 }}>
      {icon && <Tile color={tint}>{icon}</Tile>}
      <span style={{ flex: 1, minWidth: 0, overflowWrap: "anywhere" }}>{children}</span>
      {right}
    </div>
  );
}

// Carte : un sujet, un titre, ses contrôles. `right` = action ou état du titre.
export function Panel({ title, icon, right, tint, gap, children }: {
  title?: ReactNode; icon?: ReactNode; right?: ReactNode; tint?: string; gap?: number; children?: ReactNode;
}) {
  const { px } = useQamUi();
  return (
    <div className="sc-panel" style={{ width: "100%", boxSizing: "border-box", padding: px(11), marginBottom: px(10), color: "#fff",
      borderRadius: px(12), background: tint ? hexA(tint, 0.1) : PANEL_BG,
      border: tint ? `1px solid ${hexA(tint, 0.45)}` : PANEL_BORDER,
      display: "flex", flexDirection: "column", gap: px(gap ?? 10) }}>
      {title && <PanelTitle icon={icon} right={right} tint={tint}>{title}</PanelTitle>}
      {children}
    </div>
  );
}

// Choix entre plusieurs listes : même barre que les onglets du menu rapide.
function Segment({ active, label, count, onPick }: { active: boolean; label: string; count?: number; onPick: () => void }) {
  const { px } = useQamUi();
  const [focused, setFocused] = useState(false);
  const on = () => setFocused(true), off = () => setFocused(false);
  return (
    <Focusable role="tab" aria-selected={active} aria-label={count === undefined ? label : `${label}, ${count}`} noFocusRing
      onClick={onPick} onActivate={onPick} onFocus={on} onBlur={off} onGamepadFocus={on} onGamepadBlur={off}
      style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: px(7), flex: "1 1 0", minWidth: 0,
        padding: `${px(8)}px ${px(10)}px`, borderRadius: px(8), fontSize: px(13), lineHeight: 1.25, textAlign: "center",
        fontWeight: active ? 700 : 500, color: active || focused ? "#fff" : MUTED, background: active ? ACCENT : "transparent",
        ...focusHalo(ACCENT, focused, 1) }}>
      {label}{count !== undefined && <span style={{ fontSize: px(11), opacity: 0.8 }}>{count}</span>}
    </Focusable>
  );
}
export function Segments<T extends string>({ value, items, onPick }: {
  value: T; items: { id: T; label: string; count?: number }[]; onPick: (id: T) => void;
}) {
  const { px } = useQamUi();
  return (
    <Focusable role="tablist" flow-children="row" navEntryPreferPosition={NavEntryPositionPreferences.MAINTAIN_X}
      style={{ flexShrink: 0, display: "flex", gap: px(3), padding: px(3), marginBottom: px(10), boxSizing: "border-box",
        borderRadius: px(10), ...TABBAR }}>
      {items.map((i) => <Segment key={i.id} active={i.id === value} label={i.label} count={i.count} onPick={() => onPick(i.id)} />)}
    </Focusable>
  );
}

// Carte repliée : réglages que peu de gens ouvrent (proxy, raccourci).
export function Fold({ title, icon, children }: { title: ReactNode; icon?: ReactNode; children?: ReactNode }) {
  const { px } = useQamUi();
  const [open, setOpen] = useState(false);
  return (
    <Panel>
      <Press aria-expanded={open} onClick={() => setOpen(!open)}>
        <div style={{ display: "flex", alignItems: "center", gap: px(9), fontSize: px(14), fontWeight: 700, lineHeight: 1.25 }}>
          {icon && <Tile>{icon}</Tile>}
          <span style={{ flex: 1, minWidth: 0, overflowWrap: "anywhere" }}>{title}</span>
          <span aria-hidden="true" style={{ display: "flex", opacity: 0.7, marginRight: px(4), transform: open ? "rotate(180deg)" : "none" }}><IcChevronDown size={px(13)} /></span>
        </div>
      </Press>
      {open && children}
    </Panel>
  );
}

export function Note({ color, children }: { color?: string; children: ReactNode }) {
  const { px } = useQamUi();
  return <div style={{ fontSize: px(11), lineHeight: 1.4, color: color || MUTED, overflowWrap: "anywhere" }}>{children}</div>;
}

// Libellé, contrôle, explication : toujours dans cet ordre et collés ensemble.
export function Labeled({ label, note, children }: { label?: ReactNode; note?: ReactNode; children?: ReactNode }) {
  const { px } = useQamUi();
  return (
    <div style={{ width: "100%", minWidth: 0, display: "flex", flexDirection: "column", gap: px(5) }}>
      {label && <div style={{ fontSize: px(12), color: MUTED, fontWeight: 400, lineHeight: 1.3 }}>{label}</div>}
      <FieldName.Provider value={typeof label === "string" ? label : undefined}>{children}</FieldName.Provider>
      {note && <Note>{note}</Note>}
    </div>
  );
}

// Bouton nu avec l'anneau de focus du plugin ; base des contrôles ci-dessous.
function Press({ style, children, color = ACCENT, ...rest }: any) {
  const { px } = useQamUi();
  const [focused, setFocused] = useState(false);
  const on = () => setFocused(true), off = () => setFocused(false);
  return (
    <Btn noFocusRing {...rest} onFocus={on} onBlur={off} onGamepadFocus={on} onGamepadBlur={off}
      style={{ display: "block", width: "100%", minWidth: 0, minHeight: 0, height: "auto", margin: 0, padding: 0,
        boxSizing: "border-box", color: "#fff", background: "transparent", borderRadius: px(8), textAlign: "left",
        lineHeight: 1.3, whiteSpace: "normal", overflow: "visible", ...style, ...focusHalo(color, focused, 1) }}>
      {children}
    </Btn>
  );
}

// Action pleine largeur d'une carte.
export function ActBtn({ disabled, onClick, children }: any) {
  const { px } = useQamUi();
  return (
    <Press disabled={disabled} onClick={onClick} style={{ padding: `${px(9)}px ${px(10)}px`, minHeight: px(38),
      fontSize: px(13), fontWeight: 600, textAlign: "center", opacity: disabled ? 0.5 : 1, background: "rgba(255,255,255,0.08)" }}>
      {children}
    </Press>
  );
}

function Switch({ on }: { on: boolean }) {
  const { px } = useQamUi();
  return (
    <svg viewBox="0 0 38 22" width={px(38)} height={px(22)} aria-hidden="true" style={{ flexShrink: 0 }}>
      <rect width="38" height="22" rx="11" fill={on ? ACCENT : "rgba(255,255,255,0.18)"} />
      <circle cx={on ? 27 : 11} cy="11" r="8" fill={on ? "#fff" : "#c3cad1"} />
    </svg>
  );
}

export function ToggleField({ label, description, checked, disabled, onChange }: {
  label: ReactNode; description?: ReactNode; checked: boolean; disabled?: boolean;
  onChange: (value: boolean) => void; bottomSeparator?: string;
}) {
  const { px } = useQamUi();
  return (
    <Press role="switch" aria-checked={!!checked} disabled={disabled} onClick={() => onChange(!checked)}
      style={{ padding: `${px(5)}px ${px(2)}px`, opacity: disabled ? 0.5 : 1 }}>
      <div style={{ display: "flex", alignItems: "center", gap: px(10) }}>
        <div style={{ flex: 1, minWidth: 0, fontSize: px(13), fontWeight: 600, overflowWrap: "anywhere" }}>{label}</div>
        <Switch on={!!checked} />
      </div>
      {description && <div style={{ fontSize: px(11), color: MUTED, marginTop: px(4), fontWeight: 400, lineHeight: 1.4 }}>{description}</div>}
    </Press>
  );
}

export function Dropdown(props: any) {
  const name = useContext(FieldName);
  return <div className="sc-drop" style={{ width: "100%", minWidth: 0 }}><DropdownAny aria-label={name ?? props.strDefaultLabel} {...props} /></div>;
}

export const TextField = ({ label, description, ...rest }: any) => (
  <Labeled label={label} note={description}>
    <div className="sc-text"><TextAny aria-label={typeof label === "string" ? label : undefined} {...rest} /></div>
  </Labeled>
);

// « Assombrissement du fond : 78 % » → nom à gauche, valeur à droite. Sans chiffre
// à la fin, le texte reste entier.
export function splitValue(label: string): [string, string] {
  const m = /^(.*\S)[\s:：]+(-?\d[\d.,]*\s?[^\s\d]{0,5})$/.exec(label);
  return m ? [m[1].replace(/\s*[:：]$/, ""), m[2]] : [label, ""];
}
export function SliderField({ label, icon, ...rest }: any) {
  const { px } = useQamUi();
  const [name, value] = typeof label === "string" ? splitValue(label) : [label, ""];
  return (
    <div className="sc-slider" style={{ width: "100%", minWidth: 0 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: px(8) }}>
        <span style={{ minWidth: 0, display: "flex", alignItems: "center", gap: px(6), fontSize: px(12), color: value ? MUTED : "#fff" }}>{icon}{name}</span>
        {value && <span style={{ flexShrink: 0, fontSize: px(13), fontWeight: 700 }}>{value}</span>}
      </div>
      <SliderAny {...rest} aria-label={typeof label === "string" ? label : undefined} bottomSeparator="none" />
    </div>
  );
}
