import { useEffect, useRef, useState, type RefObject } from "react";

/** An element's width as its text and font change, rounded up to whole pixels. */
export function useWidth<T extends HTMLElement>(initial: number): [RefObject<T | null>, number] {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(initial);
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => setWidth(Math.ceil(entry.borderBoxSize[0].inlineSize)));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return [ref, width];
}
