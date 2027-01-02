import { Activity, memo, useCallback, useEffect, useEffectEvent, useId, useState } from "react";
import { useComing } from "../dropped.ts";
import { ByShortcutContext, type ByShortcut } from "../shortcuts/store.ts";
import { canSend } from "../tailscale/state.ts";
import { usePartOfTailscale } from "../tailscale/store.ts";
import { takesDrops } from "../tailscale/wanted.ts";
import { MissedPanel } from "../events/MissedPanel.tsx";
import type { Entry } from "../events/queue.ts";
import { TabBoundary } from "../tabs/TabBoundary.tsx";
import { OpenTab } from "../tabs/open.ts";
import { TABS, neighbour, type Tab } from "../tabs/index.ts";
import { mark } from "../trace.ts";
import { TabBar } from "./TabBar.tsx";

/** A tab to show; each new object asks once. */
export interface Wanted {
  tab: string;
}

interface Props {
  open: boolean;
  /** Typing goes to the island. */
  keyboard: boolean;
  now: Date;
  wanted: Wanted | null;
  /** The press of a tab's own shortcut, while it is open by it. */
  byShortcut: ByShortcut | null;
  missed: Entry[];
  onClearMissed: () => void;
  onEscape: () => void;
  /** Told of the tab on show; `null` while there is none. Must stay the same. */
  onView: (tab: string | null) => void;
}

/** Drawn again only for itself, not whenever the island around it is. */
const Panel = memo(function Panel({ tab }: { tab: Tab }) {
  return (
    <div className="panel">
      <TabBoundary>
        <tab.Panel />
      </TabBoundary>
    </div>
  );
});

/**
 * The tab bar and the selected tab. Stays mounted while the island is closed, but is not drawn again for
 * what does not concern it, such as the pointer or a capsule: its props must stay the same then.
 */
export const OpenIsland = memo(function OpenIsland({ open, keyboard, now, wanted, byShortcut, missed, onClearMissed, onEscape, onView }: Props) {
  const id = useId();
  const idOf = useCallback((tabId: string) => `${id}-${tabId}`, [id]);

  const [selected, setSelected] = useState(TABS[0].id);
  // The missed list comes first whenever the island opens, until a tab is picked.
  const [picked, setPicked] = useState(false);
  useEffect(() => {
    if (!open) setPicked(false);
  }, [open]);
  const [followed, setFollowed] = useState(wanted);
  if (wanted !== followed) {
    setFollowed(wanted);
    if (wanted) {
      setSelected(wanted.tab);
      setPicked(true);
    }
  }
  const showMissed = missed.length > 0 && !picked;
  const viewed = open && !showMissed ? selected : null;
  useEffect(() => onView(viewed), [viewed, onView]);

  // A tab once seen stays mounted, so that a half-written text outlives the island closing.
  const [seen, setSeen] = useState<string[]>([]);
  if (open && !showMissed && !seen.includes(selected)) setSeen([...seen, selected]);

  const select = useCallback((tabId: string) => {
    setSelected(tabId);
    setPicked(true);
  }, []);

  // What is carried here goes to the places to drop on, which are on the shelf's tab, unless the notes or Taildrop were open last.
  const sends = usePartOfTailscale(canSend);
  useComing(() => select(selected === "notes" || (selected === "tailscale" && sends && takesDrops()) ? selected : "shelf"));

  // Opened with the shortcut, the arrow keys work right away. A pressed text field keeps the focus. A tab with a
  // shortcut of its own may have something better to focus.
  const focusTab = useEffectEvent(() => {
    const own = byShortcut ? document.getElementById(`${id}-panel`)?.querySelectorAll<HTMLElement>("[data-takes-focus]") : [];
    const first = [...(own ?? [])].find((element) => element.checkVisibility());
    if (first) first.focus();
    else if (!document.activeElement?.closest(".open")) document.getElementById(idOf(selected))?.focus();
    mark("tab-focused");
  });
  useEffect(() => {
    if (keyboard && open) focusTab();
  }, [keyboard, open, byShortcut]);

  const onKey = useEffectEvent((event: KeyboardEvent) => {
    if (event.key === "Escape" && !event.isComposing) {
      mark("escape");
      onEscape();
    }
    if (event.key === "Tab" && event.ctrlKey) {
      event.preventDefault();
      const next = neighbour(selected, event.shiftKey ? -1 : 1).id;
      select(next);
      document.getElementById(idOf(next))?.focus();
    }
  });
  useEffect(() => {
    const listener = (event: KeyboardEvent) => onKey(event);
    window.addEventListener("keydown", listener);
    return () => window.removeEventListener("keydown", listener);
  }, []);

  return (
    <div className="open" inert={!open}>
      <TabBar selected={selected} onSelect={select} idOf={idOf} panelId={`${id}-panel`} />
      <section role="tabpanel" id={`${id}-panel`} aria-labelledby={idOf(selected)}>
        {open && showMissed && (
          <div className="panel">
            <MissedPanel entries={missed} now={now} onClear={onClearMissed} onOpen={select} />
          </div>
        )}
        <OpenTab value={select}>
          <ByShortcutContext value={byShortcut}>
            {TABS.filter((tab) => seen.includes(tab.id)).map((tab) => (
              <Activity key={tab.id} mode={open && !showMissed && tab.id === selected ? "visible" : "hidden"}>
                <Panel tab={tab} />
              </Activity>
            ))}
          </ByShortcutContext>
        </OpenTab>
      </section>
    </div>
  );
});
