import type { ComponentProps } from "react";
import { FACE } from "../assets/theme/island.ts";
import { Button } from "./Button.tsx";
import { Icon, type IconName } from "./Icon.tsx";
import { useQuiet } from "./quiet.ts";
import { useComes } from "./useComes.ts";

/** How far something is that was asked for with a button. */
export type Doing = "idle" | "working" | "done";

interface FaceProps {
  name: IconName;
  doing?: Doing;
  /** While it is done the arrow of the icon goes up or down, or an arc turns in place of the icon. */
  way?: "up" | "down" | "turn";
}

/** The icon in a button that can become another one; once it is done, a tick. */
export function Face({ name, doing = "idle", way }: FaceProps) {
  const face = useComes<HTMLSpanElement>(FACE, useQuiet());
  const isWorking = doing === "working";
  const turns = isWorking && way === "turn";
  const now = doing === "done" ? "check" : name;
  return (
    <span className="icon-face" data-flow={isWorking && !turns ? way : undefined}>
      <span key={turns ? "turns" : now} ref={face}>
        {turns ? <i className="arc" /> : <Icon name={now} />}
      </span>
    </span>
  );
}

/** The main button of a screen, which shows that what it asked for is on its way, and that it is done. */
export function DoingButton({ icon, doing, way, ...props }: Omit<ComponentProps<typeof Button>, "icon"> & { icon: IconName; doing: Doing; way: "up" | "down" | "turn" }) {
  return <Button primary data-doing={doing === "idle" ? undefined : doing} icon={<Face name={icon} doing={doing} way={way} />} {...props} />;
}
