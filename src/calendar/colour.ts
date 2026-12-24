import type { CSSProperties } from "react";

/** A calendar's colour for the style sheet, as `--colour`. This computer has none of its own and takes the theme's. */
export const colourOf = (colour: string | null): CSSProperties => ({ ["--colour" as string]: colour ?? "var(--color-status-info)" });
