import { GITHUB } from "../../assets/theme/island.ts";
import { useSince } from "../../github/Since.tsx";
import { Digits } from "../../ui/Digits.tsx";
import { useQuiet } from "../../ui/quiet.ts";

/** The time since `at`, whose digits roll every second. */
export const Counted = ({ at }: { at: number }) => <Digits text={useSince(at)} timing={GITHUB.digits} fromEnd isQuiet={useQuiet()} />;
