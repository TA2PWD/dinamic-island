import { useEffect, useState } from "react";

/** Nothing that lasts longer than the tab is seen: `value` goes back to `null` after a while, and with the tab. */
export function usePassing<T>(ms: number) {
  const [value, setValue] = useState<T | null>(null);
  useEffect(() => {
    if (value === null) return;
    // Another one may have taken its place.
    const end = () => setValue((now) => (now === value ? null : now));
    const timer = setTimeout(end, ms);
    return () => {
      clearTimeout(timer);
      end();
    };
  }, [value, ms]);
  return [value, setValue] as const;
}
