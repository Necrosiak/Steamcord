import { useState } from "react";
import { Btn } from "./TextChat";
import { focusHalo, ACCENT } from "./Styled";

export function PagerBtn({ label, title, disabled, onClick, small }: {
  label: string; title?: string; disabled: boolean; onClick: () => void; small?: boolean;
}) {
  const [focused, setFocused] = useState(false);
  return (
    <Btn noFocusRing
      disabled={disabled}
      title={title}
      onClick={onClick}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      onGamepadFocus={() => setFocused(true)}
      onGamepadBlur={() => setFocused(false)}
      style={{
        minWidth: 44, padding: "2px 10px", minHeight: 0, borderRadius: 8, margin: 0,
        fontSize: small ? 13 : 18, width: "auto", flex: "0 0 auto", lineHeight: "24px", opacity: disabled ? 0.35 : 1,
        color: "#fff", overflow: "visible",
        background: focused ? "rgba(88,101,242,0.85)" : "rgba(255,255,255,0.06)",
        ...focusHalo(ACCENT, focused),
      }}
    >{label}</Btn>
  );
}
