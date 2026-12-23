import { t, useLanguage } from "../../i18n/index.ts";

/** A tab to copy when making a new one. The text is still there after the island closes. */
export function ExamplePanel() {
  useLanguage();
  return (
    <div className="example">
      <p>{t("example.intro")}</p>
      <textarea aria-label={t("example.field")} placeholder={t("example.placeholder")} spellCheck={false} />
    </div>
  );
}
