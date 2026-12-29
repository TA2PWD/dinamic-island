/** Looks for the matches beside the page: some patterns take for ever, and would stop the whole island. */

import { matchesIn, type Pattern } from "./pattern.ts";

addEventListener("message", ({ data: [pattern, sample] }: MessageEvent<[Pattern, string]>) => postMessage(matchesIn(pattern, sample)));
