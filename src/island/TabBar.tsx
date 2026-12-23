import { memo, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { t, useLanguage } from "../i18n/index.ts";
import { TABS, neighbour, type Tab } from "../tabs/index.ts";
import { TabIcon } from "../ui/Icon.tsx";

interface Props {
  selected: string;
  onSelect: (id: string) => void;
  /** The id of a tab's button, and of the panel they control. */
  idOf: (tab: string) => string;
  panelId: string;
}

/** The home page stays on the left; the other tabs scroll with the wheel. */
export const TabBar = memo(function TabBar({ selected, onSelect, idOf, panelId }: Props) {
  useLanguage();
  const bar = useRef<HTMLDivElement>(null);
  const [tip, setTip] = useState<{ tab: Tab; x: number } | null>(null);
  const [home, ...others] = TABS;

  const onKeyDown = (event: KeyboardEvent) => {
    const to: Partial<Record<string, Tab>> = {
      ArrowLeft: neighbour(selected, -1),
      ArrowRight: neighbour(selected, 1),
      Home: home,
      End: TABS[TABS.length - 1],
    };
    const tab = to[event.key];
    if (!tab) return;
    event.preventDefault();
    onSelect(tab.id);
    document.getElementById(idOf(tab.id))?.focus();
  };

  const showTip = (tab: Tab, { currentTarget }: PointerEvent) => {
    const button = currentTarget.getBoundingClientRect();
    setTip({ tab, x: button.left + button.width / 2 - (bar.current?.getBoundingClientRect().left ?? 0) });
  };

  const button = (tab: Tab) => (
    <button
      key={tab.id}
      type="button"
      role="tab"
      id={idOf(tab.id)}
      aria-label={t(tab.title)}
      aria-selected={tab.id === selected}
      aria-controls={panelId}
      tabIndex={tab.id === selected ? 0 : -1}
      onClick={() => onSelect(tab.id)}
      onPointerEnter={(event) => showTip(tab, event)}
      onPointerLeave={() => setTip(null)}
    >
      <TabIcon name={tab.icon} selected={tab.id === selected} />
    </button>
  );

  return (
    <div className="tabs" role="tablist" aria-label={t("tabs.label")} ref={bar} onKeyDown={onKeyDown}>
      {button(home)}
      <div
        className="scroll"
        role="presentation"
        onWheel={(event) => {
          event.currentTarget.scrollLeft += event.deltaY;
          setTip(null);
        }}
      >
        {others.map(button)}
      </div>
      {tip && (
        <span className="tip" aria-hidden data-first={tip.tab === home || undefined} style={{ left: tip.x }}>
          {t(tip.tab.title)}
        </span>
      )}
    </div>
  );
});
