import { useState, type CSSProperties } from "react";
import { t, useLanguage } from "../i18n/index.ts";
import { isStill } from "../ui/motion.ts";
import { Icon } from "../ui/Icon.tsx";
import { insideOf, sideOf, sizeOf, type Shape, type Side, type Widths } from "./shape.ts";

interface Props {
  shape: Shape;
  widths: Widths;
  side: Side | null;
  onPointer: (inside: boolean) => void;
  onPress: () => void;
}

/** The small island beside the island: the microphone is in use. It splits off the island like a drop, and goes back into it. */
export function SideIsland({ shape, widths, side, onPointer, onPress }: Props) {
  useLanguage();
  // Already there when the page is drawn, it stands in its place at once.
  const [phase, setPhase] = useState<"gone" | "coming" | "here" | "going">(side ? "here" : "gone");
  const [last, setLast] = useState<Side>(side ?? "one");
  if (side && side !== last) setLast(side);
  if (side && (phase === "gone" || phase === "going")) setPhase(isStill() ? "here" : "coming");
  if (!side && (phase === "here" || phase === "coming")) setPhase(isStill() ? "gone" : "going");
  if (phase === "gone") return null;

  const { x, width, height } = sideOf(shape, widths, last);
  const { radius } = sizeOf(shape, widths);
  const place = { "--x": `${x}px`, "--inside": `${insideOf(shape, widths, last)}px`, "--w": `${width}px`, "--h": `${height}px`, "--r": `${radius}px` };
  return (
    <button
      type="button"
      className="side-island"
      data-shape={shape}
      data-phase={phase}
      inert={phase === "going"}
      aria-label={t("sound.event.microphoneOn")}
      style={place as CSSProperties}
      onPointerEnter={() => onPointer(true)}
      onPointerLeave={() => onPointer(false)}
      onClick={onPress}
      onAnimationEnd={(event) => {
        // Those of what is on it end earlier.
        if (event.target === event.currentTarget && !event.pseudoElement) setPhase(phase === "going" ? "gone" : "here");
      }}
    >
      <span className="neck" />
      <span className="body" data-tone="error">
        <Icon name="microphone" />
      </span>
    </button>
  );
}
