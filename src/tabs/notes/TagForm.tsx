import { useState } from "react";
import { t, useLanguage } from "../../i18n/index.ts";
import { COLOURS, freeColour, type Tag } from "../../notes/state.ts";
import { act, saveTag } from "../../notes/store.ts";
import { Button, IconButton } from "../../ui/Button.tsx";
import { Icon } from "../../ui/Icon.tsx";
import { ScreenHead } from "./parts.tsx";

interface Props {
  /** `null` for a new one. */
  tag: Tag | null;
  tags: Tag[];
  onBack: () => void;
}

export function TagForm({ tag, tags, onBack }: Props) {
  useLanguage();
  const [name, setName] = useState(tag?.name ?? "");
  const [colour, setColour] = useState(tag?.colour ?? freeColour(tags));
  const [taken, setTaken] = useState(false);
  const right = /[\p{L}\p{N}]/u.test(name);
  return (
    <form
      className="screen"
      onSubmit={(event) => {
        event.preventDefault();
        if (right) void saveTag({ id: tag?.id ?? null, name, colour }).then((id) => (id === null ? setTaken(true) : onBack()));
      }}
    >
      <ScreenHead title={t(tag ? "notes.editTag" : "notes.newTag")} onBack={onBack}>
        {tag && (
          <IconButton
            icon="bin"
            label={t("notes.deleteTag")}
            onClick={() => {
              act({ do: "delete-tag", id: tag.id });
              onBack();
            }}
          />
        )}
        <Button primary type="submit" disabled={!right}>
          {t("notes.save")}
        </Button>
      </ScreenHead>
      <div className="field">
        <input
          autoFocus
          className="title"
          type="text"
          spellCheck={false}
          maxLength={30}
          aria-label={t("notes.tagName")}
          placeholder={t("notes.tagName")}
          value={name}
          onChange={(event) => {
            setTaken(false);
            setName(event.target.value);
          }}
        />
        <div className="colours" role="radiogroup" aria-label={t("notes.colours.label")}>
          {COLOURS.map((one) => (
            <button
              key={one}
              type="button"
              role="radio"
              data-colour={one}
              aria-checked={one === colour}
              aria-label={t(`notes.colours.${one}`)}
              title={t(`notes.colours.${one}`)}
              onClick={() => setColour(one)}
            >
              {one === colour && <Icon name="check" />}
            </button>
          ))}
        </div>
        <small data-tone={taken ? "error" : undefined}>{t(taken ? "notes.tagTaken" : "notes.tagHint")}</small>
      </div>
    </form>
  );
}
