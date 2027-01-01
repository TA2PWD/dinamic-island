import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { GITHUB } from "../../assets/theme/island.ts";
import { TOKEN_PAGE, type Problem } from "../../github/state.ts";
import { act, signInWith, useGithub } from "../../github/store.ts";
import { t, useLanguage } from "../../i18n/index.ts";
import { Button } from "../../ui/Button.tsx";
import { Icon, type IconName } from "../../ui/Icon.tsx";
import { Mark } from "../../ui/Mark.tsx";
import { isStill } from "../../ui/motion.ts";
import { comeIn } from "../../ui/moves.ts";
import { useQuiet } from "../../ui/quiet.ts";
import { Back } from "./Back.tsx";

function Choice({ icon, title, detail, children }: { icon: IconName; title: string; detail: string; children: ReactNode }) {
  return (
    <li className="wide">
      <Icon name={icon} />
      <span className="words">
        <strong>{title}</strong>
        <span>{detail}</span>
      </span>
      {children}
    </li>
  );
}

/** The ways to sign in, while no account is connected. */
export function SignIn({ onToken }: { onToken: () => void }) {
  useLanguage();
  const { gh, problem, trouble } = useGithub();
  const note = problem ? t(`github.problem.${problem}`) : trouble === "ended" ? t("github.connect.ended") : "";
  return (
    <>
      <header>
        <h2>{t("github.connect.title")}</h2>
        <small data-tone="error">{note}</small>
      </header>
      <ul className="choices">
        {gh && (
          <Choice icon="terminal" title={t("github.connect.gh")} detail={t("github.connect.ghDetail", { login: gh })}>
            <Button primary onClick={() => act({ do: "use-gh" })}>
              {t("github.connect.ghGo")}
            </Button>
          </Choice>
        )}
        <Choice icon="window" title={t("github.connect.browser")} detail={t("github.connect.browserDetail")}>
          <Button primary={!gh} onClick={() => act({ do: "get-code" })}>
            {t("github.connect.browserGo")}
          </Button>
        </Choice>
        <Choice icon="lock" title={t("github.connect.token")} detail={t("github.connect.tokenDetail")}>
          <Button data-asks-text onClick={onToken}>
            {t("github.connect.tokenGo")}
          </Button>
        </Choice>
      </ul>
    </>
  );
}

/** The permission a classic token needs, by GitHub's own name. */
const CLASSIC = "repo";
/** Where the code is typed. */
const PLACE = "github.com/login/device";
const ASKED = ["repos", "issues", "actions", "code"] as const;

/** The code, whose letters come one after the other. */
function Code({ code }: { code: string }) {
  const letters = useRef<HTMLOutputElement>(null);
  const isQuiet = useQuiet();
  useLayoutEffect(() => {
    if (letters.current && !isStill() && !isQuiet()) comeIn(letters.current.children, { ...GITHUB.letters, curve: "--motion-github-curve" });
  }, [code]);
  return (
    <output ref={letters} aria-label={code}>
      {[...code].map((letter, i) => (
        <span key={i}>{letter}</span>
      ))}
    </output>
  );
}

/** The code to type on GitHub's page, until the user has done so. */
export function Connecting({ code }: { code: string }) {
  useLanguage();
  return (
    <>
      <Back title={t("github.connect.title")} onBack={() => act({ do: "cancel" })} />
      <div className="halves">
        <section className="card code">
          <small>{t("github.connect.enter")}</small>
          <Code code={code} />
          <strong data-tone="info">{PLACE}</strong>
          <Button primary icon="open" onClick={() => act({ do: "open-page" })}>
            {t("github.connect.copy")}
          </Button>
        </section>
        <section className="card asked">
          <h3>{t("github.connect.asked")}</h3>
          <dl>
            {ASKED.map((name) => (
              <div key={name}>
                <dt>{t(`github.connect.${name}`)}</dt>
                <dd>{t(`github.connect.${name}Detail`)}</dd>
              </div>
            ))}
          </dl>
          <p data-tone="warning">
            <Mark name="running" turns />
            {t("github.connect.waiting")}
          </p>
        </section>
      </div>
    </>
  );
}

/** A token of the user's own. It is not shown again. */
export function PasteToken({ onBack }: { onBack: () => void }) {
  useLanguage();
  const [token, setToken] = useState("");
  const [trying, setTrying] = useState(false);
  const [problem, setProblem] = useState<Problem | null>(null);
  const connect = async () => {
    setTrying(true);
    const problem = await signInWith(token);
    setTrying(false);
    setProblem(problem);
    if (problem) return;
    setToken("");
    onBack();
  };
  return (
    <form
      className="paste"
      onSubmit={(event) => {
        event.preventDefault();
        if (token && !trying) void connect();
      }}
    >
      <Back title={t("github.connect.token")} note={problem ? t(`github.problem.${problem}`) : ""} isError onBack={onBack}>
        <Button primary type="submit" disabled={!token || trying}>
          {t("github.connect.ghGo")}
        </Button>
      </Back>
      <input
        type="password"
        value={token}
        aria-label={t("github.connect.field")}
        placeholder={t("github.connect.field")}
        spellCheck={false}
        autoComplete="off"
        autoFocus
        onChange={(event) => setToken(event.target.value)}
      />
      <section className="card needed">
        <h3>{t("github.connect.needed")}</h3>
        <dl>
          <div>
            <dt>{t("github.connect.classic")}</dt>
            <dd>
              <code>{CLASSIC}</code>
            </dd>
          </div>
          <div>
            <dt>{t("github.connect.fine")}</dt>
            <dd>{t("github.connect.fineDetail")}</dd>
          </div>
        </dl>
        <footer>
          <small>{t("github.connect.kept")}</small>
          <Button icon="open" onClick={() => act({ do: "open", address: TOKEN_PAGE })}>
            {t("github.connect.make")}
          </Button>
        </footer>
      </section>
    </form>
  );
}
