import { t } from "../../i18n";
import { DialogButton } from "@decky/ui";
import { useState } from "react";
import { useSteamcordState } from "../../hooks/useSteamcordState";
import { FaHeadphonesAlt, FaSlash } from "react-icons/fa";
import { call } from "@decky/api";
import { focusHalo, DANGER, toolbarBtnStyle } from "../Styled";
import { useQamUi } from "../../qamUi";

export function DeafenButton() {
  const state = useSteamcordState();
  const { px } = useQamUi();
  const [focused, setFocused] = useState(false);
  const deafened = !!state?.me?.is_deafened;
  const icon = deafened
    ? <span style={{ position: "relative", display: "flex" }}><FaHeadphonesAlt aria-hidden="true" focusable="false" size={px(20)} /><FaSlash aria-hidden="true" focusable="false" size={px(20)} style={{ position: "absolute", left: 0, top: 0 }} /></span>
    : <FaHeadphonesAlt aria-hidden="true" focusable="false" size={px(20)} />;
  const style = {
    ...toolbarBtnStyle(px),
    display: "flex", alignItems: "center", justifyContent: "center",
    borderRadius: px(8), color: "#fff",
    background: deafened ? DANGER : "rgba(255,255,255,0.06)",
    ...focusHalo(DANGER, focused, 1.06),
  };
  const fh = { onFocus: () => setFocused(true), onBlur: () => setFocused(false),
               onGamepadFocus: () => setFocused(true), onGamepadBlur: () => setFocused(false) };

  if (!DialogButton) {
    return (
      <button aria-label={t("a11y_deafen")} aria-pressed={deafened} onClick={() => call("toggle_deafen")} {...fh}
        style={{ ...style, border: "none", cursor: "pointer" }}>
        {icon}
      </button>
    );
  }
  return (
    <DialogButton aria-label={t("a11y_deafen")} aria-pressed={deafened} noFocusRing onClick={() => call("toggle_deafen")} style={style} {...fh}>
      {icon}
    </DialogButton>
  );
}
