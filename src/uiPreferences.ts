import { useEffect, useState } from "react";
export type UiPreference = "external_links" | "servers_first";
const listeners = new Set<() => void>();
export function readUiPreference(key: UiPreference): boolean {
  try { return localStorage.getItem("steamcord_" + key) === "true"; } catch { return false; }
}
export function setUiPreference(key: UiPreference, value: boolean) {
  try { localStorage.setItem("steamcord_" + key, String(value)); } catch { return; }
  for (const listener of listeners) listener();
}
export function useUiPreference(key: UiPreference): [boolean, (v: boolean) => void] {
  const [value, setValue] = useState(() => readUiPreference(key));
  useEffect(() => { const update = () => setValue(readUiPreference(key)); listeners.add(update); update(); return () => { listeners.delete(update); }; }, [key]);
  return [value, v => setUiPreference(key, v)];
}
// #120 : MP d'abord partout (QAM et vue agrandie), comme sur console ; le
// réglage « Serveurs d'abord » rend l'ordre inverse aux deux vues.
export function sourceOrder(serversFirst: boolean): ("servers" | "dms")[] {
  return serversFirst ? ["servers", "dms"] : ["dms", "servers"];
}
