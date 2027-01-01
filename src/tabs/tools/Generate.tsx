import { useState } from "react";
import { TOOLS } from "../../assets/theme/island.ts";
import { t, useLanguage } from "../../i18n/index.ts";
import { act, useChoices, type Choices } from "../../tools/store.ts";
import { Button, IconButton } from "../../ui/Button.tsx";
import { Ground } from "../../ui/Ground.tsx";
import { curve, isStill } from "../../ui/motion.ts";
import { ResultRow, useCopied } from "./Card.tsx";
import { LENGTHS, password, secret, uuid4, uuid7 } from "./generate.ts";

const make = ({ length, hex }: Choices) => ({ uuid4: uuid4(), uuid7: uuid7(), password: password(length), key: secret(hex) });

/** New ids, a password and a key, ready when it opens. */
export function Generate({ onBack }: { onBack: () => void }) {
  useLanguage();
  const choices = useChoices();
  const copying = useCopied();
  const [made, setMade] = useState(() => make(choices));

  function choose(change: Partial<Choices>) {
    const next = { ...choices, ...change };
    act({ do: "choose", choices: next });
    // Only the one it is about.
    setMade("length" in change ? { ...made, password: password(next.length) } : { ...made, key: secret(next.hex) });
  }

  return (
    <>
      <header>
        <IconButton icon="back" label={t("tools.back")} onClick={onBack} />
        <h2>{t("tools.generate.title")}</h2>
        <Button
          icon="refresh"
          onClick={({ currentTarget }) => {
            setMade(make(choices));
            if (!isStill()) currentTarget.querySelector(".icon")?.animate({ rotate: ["0deg", "360deg"] }, { duration: TOOLS.settleMs, easing: curve("--motion-spring") });
          }}
        >
          {t("tools.generate.again")}
        </Button>
      </header>
      <div className="card generate">
        <div className="results">
          <ResultRow name={t("tools.generate.uuid4")} value={made.uuid4} made {...copying} />
          <ResultRow name={t("tools.generate.uuid7")} value={made.uuid7} made {...copying} />
          <ResultRow name={t("tools.generate.password")} value={made.password} made secret {...copying} />
          <ResultRow name={t("tools.generate.key")} value={made.key} made secret {...copying} />
        </div>
        <div className="choices">
          <small>{t("tools.generate.length")}</small>
          <div role="group" aria-label={t("tools.generate.length")}>
            <Ground timing={TOOLS.ground} />
            {LENGTHS.map((length) => (
              <Button key={length} aria-pressed={length === choices.length} onClick={() => choose({ length })}>
                {length}
              </Button>
            ))}
          </div>
          <small>{t("tools.generate.format")}</small>
          <div role="group" aria-label={t("tools.generate.format")}>
            <Ground timing={TOOLS.ground} />
            {([true, false] as const).map((hex) => (
              <Button key={String(hex)} aria-pressed={hex === choices.hex} onClick={() => choose({ hex })}>
                {t(hex ? "tools.generate.hex" : "tools.generate.base64")}
              </Button>
            ))}
          </div>
        </div>
      </div>
    </>
  );
}
