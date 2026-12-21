import { useId, useState, type CSSProperties } from "react";
import { TABS } from "../tabs/index.ts";
import { SIZES } from "./shape.ts";
import { useIsland } from "./useIsland.ts";
import { useNow } from "./useNow.ts";

const clock = new Intl.DateTimeFormat("tr-TR", { hour: "2-digit", minute: "2-digit" });
const day = new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "short" });

export function Island() {
  const { shape, onPointer } = useIsland();
  const [selected, setSelected] = useState(TABS[0].id);
  const now = useNow();
  const id = useId();
  const { width, height, radius } = SIZES[shape];
  const tab = TABS.find((t) => t.id === selected) ?? TABS[0];
  const open = shape === "open";

  return (
    <main
      className="island"
      data-shape={shape}
      style={{ "--w": `${width}px`, "--h": `${height}px`, "--r": `${radius}px` } as CSSProperties}
      onPointerEnter={() => onPointer(true)}
      onPointerLeave={() => onPointer(false)}
    >
      <div className="body">
        <div className="closed" aria-hidden={open}>
          <time dateTime={now.toISOString()}>{clock.format(now)}</time>
          <span>{day.format(now)}</span>
        </div>
        <div className="open" inert={!open}>
          <div className="tabs" role="tablist" aria-label="Sekmeler">
            {TABS.map((t) => (
              <button
                key={t.id}
                type="button"
                role="tab"
                id={`${id}-${t.id}`}
                aria-selected={t.id === tab.id}
                onClick={() => setSelected(t.id)}
              >
                {t.title}
              </button>
            ))}
          </div>
          <section className="panel" role="tabpanel" aria-labelledby={`${id}-${tab.id}`} key={tab.id}>
            {/* A closed island runs no tab. */}
            {open && <tab.Panel />}
          </section>
        </div>
      </div>
    </main>
  );
}
