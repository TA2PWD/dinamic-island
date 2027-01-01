import { useEffect, useState } from "react";

const two = (value: number) => String(value).padStart(2, "0");

/** "1:12", "1:02:05". */
export function counted(ms: number): string {
  const all = Math.max(0, Math.floor(ms / 1000));
  const [h, m, s] = [Math.floor(all / 3600), Math.floor(all / 60) % 60, all % 60];
  return h ? `${h}:${two(m)}:${two(s)}` : `${m}:${two(s)}`;
}

/** The time since `at`, counting up every second. */
export function useSince(at: number): string {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  return counted(now - at);
}

export const Since = ({ at }: { at: number }) => <>{useSince(at)}</>;
