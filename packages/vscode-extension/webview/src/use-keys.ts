// The single keys of a page: off while the Builder types in a field, holds a modifier, or has a
// pop-up open.
import { useEffect, useRef } from "react";

// `onKey` gets the key, a letter in lower case, and the element that has the focus. It answers
// whether it took the key.
export function useKeys(onKey: (key: string, target: Element | null) => boolean): void {
  const latest = useRef(onKey);
  latest.current = onKey;
  useEffect(() => {
    const listen = (event: KeyboardEvent) => {
      // A key held down would rule, then answer the next question too.
      if (event.repeat || event.isComposing || event.metaKey || event.ctrlKey || event.altKey || event.defaultPrevented) return;
      const target = event.target instanceof Element ? event.target : null;
      if (target?.closest("input, textarea, select, [contenteditable]")) return;
      if (document.querySelector("dialog[open], [role=dialog]")) return;
      if (latest.current(event.key.length === 1 ? event.key.toLowerCase() : event.key, target)) event.preventDefault();
    };
    document.addEventListener("keydown", listen);
    return () => document.removeEventListener("keydown", listen);
  }, []);
}
