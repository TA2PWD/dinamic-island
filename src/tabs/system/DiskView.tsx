import { useState } from "react";
import { t, useLanguage } from "../../i18n/index.ts";
import { oldOf, totalOf } from "../../system/state.ts";
import { act, useSystem } from "../../system/store.ts";
import { grownText, room } from "../../system/text.ts";
import { Button } from "../../ui/Button.tsx";
import { Icon } from "../../ui/Icon.tsx";

/** How full the disk is, and what can be deleted. */
export function DiskView({ onFree }: { onFree: () => void }) {
  useLanguage();
  const { disk, space } = useSystem();
  /** It was looked for while the user watched: the cards come, and the bar fills. */
  const [waited] = useState(!disk || !space);
  if (!disk || !space) {
    return (
      <div className="card scanning" data-tone="neutral" role="status">
        <span className="tile">
          <Icon name="disk" />
        </span>
        <strong>{t("system.disk.scanning")}</strong>
        <small>{t("system.disk.scanningDetail")}</small>
      </div>
    );
  }
  const used = disk.total - disk.free;
  const old = oldOf(space);
  return (
    <div className="halves" data-came={waited || undefined}>
      <section className="card">
        <h3>{t("system.disk.title", { drive: disk.drive })}</h3>
        <p className="free">
          <strong>{room(disk.free)}</strong>
          <small>{t("system.disk.free")}</small>
        </p>
        <span className="bar" data-tone="info">
          <i style={{ width: `${(used / disk.total) * 100}%` }} />
        </span>
        <small>{t("system.disk.used", { used: room(used), total: room(disk.total) })}</small>
        <p className="grown">{grownText(disk, new Date())}</p>
      </section>
      <section className="card">
        <h3>
          {t("system.disk.freeable")}
          <strong>{room(totalOf(space))}</strong>
        </h3>
        <dl className="kinds">
          <dt title={old.map(({ name }) => name).join(", ")}>{t("system.disk.modules", { count: old.length })}</dt>
          <dd>{room(old.reduce((all, { bytes }) => all + bytes, 0))}</dd>
          <dt>{t("system.disk.temp")}</dt>
          <dd>{room(space.temp)}</dd>
          <dt>
            <button type="button" onClick={() => act({ do: "open-bin" })}>
              {t("system.disk.bin")}
            </button>
          </dt>
          <dd>{room(space.bin)}</dd>
        </dl>
        <Button primary icon="bin" onClick={onFree}>
          {t("system.free.title")}
        </Button>
      </section>
    </div>
  );
}
