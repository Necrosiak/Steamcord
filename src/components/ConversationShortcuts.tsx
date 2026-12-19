import { addEventListener, call, removeEventListener } from "@decky/api";
import { NavEntryPositionPreferences, Focusable, ModalRoot, showModal } from "@decky/ui";
import { useEffect, useState } from "react";
import { useSteamcordState } from "../hooks/useSteamcordState";
import { MiniBtn, Notice, SteamcordModalFrame, listHalo } from "./Styled";
import { ChatFullscreenModal } from "./ChatFullscreen";
import { errText, t } from "../i18n";
import { WithStatus, statusLabel, initial } from "./DmRow";

type Conversation = { id: string; name: string; dm: boolean; guild: string; pinned: boolean; status?: string | null; badge?: string | null };
function FavoriteIcon({ filled }: { filled: boolean }) {
  return <svg width="17" height="17" viewBox="0 0 24 24" fill={filled ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" aria-hidden="true"><path d="m12 3 2.8 5.7 6.3.9-4.6 4.5 1.1 6.3-5.6-3-5.6 3 1.1-6.3L3 9.6l6.2-.9Z" /></svg>;
}
function Filter({ active, count, children, onPick }: { active: boolean; count: number; children: any; onPick: () => void }) {
  const [focused, setFocused] = useState(false);
  return <Focusable role="tab" aria-selected={active} aria-label={String(children)} noFocusRing onClick={onPick} onActivate={onPick} onFocus={() => setFocused(true)} onBlur={() => setFocused(false)} onGamepadFocus={() => setFocused(true)} onGamepadBlur={() => setFocused(false)}
    style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 8, flex: 1, minWidth: 0, padding: "10px 12px", borderRadius: 8, fontSize: 13, fontWeight: active ? 700 : 500, color: active ? "#fff" : "#a9b0bd", background: active ? "#414caa" : "transparent", ...listHalo(focused) }}>
    {children}<span style={{ fontSize: 11, opacity: .7 }}>{count}</span>
  </Focusable>;
}
function ConversationRow({ row, busy, onOpen, onPin }: { row: Conversation; busy: boolean; onOpen: () => void; onPin: () => void }) {
  const [focused, setFocused] = useState(false);
  const icon = <span aria-hidden="true" style={{ display: "flex", alignItems: "center", justifyContent: "center", width: 36, height: 36, flexShrink: 0, borderRadius: row.dm ? "50%" : 10, fontSize: row.dm ? 16 : 22, fontWeight: 700, color: "#b3baff", background: "rgba(88,101,242,.19)" }}>{row.dm ? initial(row.name) : "#"}</span>;
  return <Focusable flow-children="row" navEntryPreferPosition={NavEntryPositionPreferences.MAINTAIN_X} style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 7, paddingRight: 9, borderRadius: 10, background: "rgba(255,255,255,.045)", border: "1px solid rgba(255,255,255,.035)" }}>
    <Focusable role="button" aria-label={row.status ? `${row.name}, ${statusLabel(row.status, row.badge)}` : row.name} data-sc-conversation={row.id} noFocusRing onClick={onOpen} onActivate={onOpen} onFocus={() => setFocused(true)} onBlur={() => setFocused(false)} onGamepadFocus={() => setFocused(true)} onGamepadBlur={() => setFocused(false)}
      style={{ display: "flex", alignItems: "center", gap: 12, flex: 1, minWidth: 0, minHeight: 66, boxSizing: "border-box", padding: "10px 12px", borderRadius: 9, ...listHalo(focused) }}>
      {row.status ? <WithStatus status={row.status} badge={row.badge} size={36}>{icon}</WithStatus> : icon}
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: "block", fontWeight: 650, fontSize: 14, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{row.name}</span>
        <span style={{ display: "block", marginTop: 4, fontSize: 12, color: "#959eaf", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{row.dm ? t("private_message") : row.guild}</span>
      </span>
    </Focusable>
    <MiniBtn compact pressed={row.pinned} disabled={busy} onClick={onPin} title={t(row.pinned ? "dm_unpin" : "dm_pin")}>
      <span style={{ display: "flex", color: row.pinned ? "#b3baff" : "#818a9b" }}><FavoriteIcon filled={row.pinned} /></span>
    </MiniBtn>
  </Focusable>;
}
export function ConversationShortcuts({ open }: { open: (id: string, name: string, dm: boolean) => void }) {
  const account = useSteamcordState()?.me?.id;
  const [loaded, setLoaded] = useState<{ account: string; rows: Conversation[] } | null>(null);
  const rows = loaded && loaded.account === account ? loaded.rows : null;
  const [favorites, setFavorites] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    setLoaded(null); setError("");
    if (!account) return;
    let live = true, running = false, pending = false;
    const refresh = async () => {
      if (running) { pending = true; return; }
      running = true;
      try {
        const value = await call<[], Conversation[]>("get_conversation_shortcuts");
        if (!Array.isArray(value)) throw Error("Invalid conversations");
        if (live) { setLoaded({ account, rows: value }); setError(""); }
      } catch (e) { if (live) setError(errText(e)); }
      finally { running = false; if (live && pending) { pending = false; void refresh(); } }
    };
    addEventListener("conversation_shortcuts_changed", refresh);
    addEventListener("dm_channels_changed", refresh);
    void refresh();
    const timer = setInterval(refresh, 10000);
    return () => {
      live = false; clearInterval(timer);
      removeEventListener("conversation_shortcuts_changed", refresh);
      removeEventListener("dm_channels_changed", refresh);
    };
  }, [account]);
  const pin = async (row: Conversation) => {
    if (busy) return;
    setBusy(true);
    try { await call("pin_conversation", row.id, !row.pinned, row.dm); }
    catch (e) { setError(errText(e)); }
    finally { setBusy(false); }
  };
  const visible = (rows || []).filter(row => !favorites || row.pinned);
  return <div style={{ width: "100%", minWidth: 0 }}>
    <p style={{ margin: "0 0 16px", fontSize: 13, lineHeight: 1.5, color: "#959eaf" }}>{t("conversations_subtitle")}</p>
    <Focusable role="tablist" flow-children="row" navEntryPreferPosition={NavEntryPositionPreferences.MAINTAIN_X} style={{ display: "flex", gap: 4, padding: 4, borderRadius: 11, background: "rgba(0,0,0,.2)", marginBottom: 16 }}>
      <Filter active={!favorites} count={rows?.length || 0} onPick={() => setFavorites(false)}>{t("conversations_recent")}</Filter>
      <Filter active={favorites} count={rows?.filter(row => row.pinned).length || 0} onPick={() => setFavorites(true)}>{t("conversations_favorites")}</Filter>
    </Focusable>
    {error && <Notice tone="error">{error}</Notice>}
    {rows === null ? <Notice>{t("loading")}</Notice> : visible.length === 0 ? <Notice>{t("conversations_empty")}</Notice> : visible.map(row =>
      <ConversationRow key={row.id} row={row} busy={busy} onOpen={() => open(row.id, row.name, row.dm)} onPin={() => pin(row)} />)}
  </div>;
}

// Ouvert par l'enveloppe de l'en-tête (#146).
export function openConversationShortcuts() {
    const modal = showModal(<ModalRoot><SteamcordModalFrame maxWidth={720}>
      <div style={{ padding: "20px 22px 18px" }}>
        <h2 style={{ margin: "0 0 6px", fontSize: 22, fontWeight: 750 }}>{t("conversations_title")}</h2>
        <div style={{ maxHeight: "calc(80vh - 140px)", overflowY: "auto", padding: 3, margin: -3 }}>
          <ConversationShortcuts open={(id, name, dm) => {
            modal.Close();
            showModal(<ChatFullscreenModal channelId={id} channelName={name} isDm={dm} />);
          }} />
        </div>
      </div>
    </SteamcordModalFrame></ModalRoot>);
}
