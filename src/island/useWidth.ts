import { useEffect, useRef, useState, type RefObject } from "react";
import { flushSync } from "react-dom";

/** An element's width as its text and font change, rounded up to whole pixels. */
export function useWidth<T extends HTMLElement>(initial: number): [RefObject<T | null>, number] {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(initial);
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    // The browser calls this between laying out a frame and painting it. Drawn at once, the island grows to
    // the right width from its first frame, instead of setting out for the width of the text before.
    const observer = new ResizeObserver(([entry]) => {
      flushSync(() => setWidth(Math.ceil(entry.borderBoxSize[0].inlineSize)));
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return [ref, width];
}
