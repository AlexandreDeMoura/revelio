// What closes a menu or a dialog the page opened over itself: a click anywhere outside it.
import { useEffect, useRef, type RefObject } from "react";

// While `active`, calls `onAway` when the pointer goes down outside every element of `inside`:
// the menu, and the button that opens it, so that the button still closes it.
export function useClickAway(inside: RefObject<Element | null>[], active: boolean, onAway: () => void) {
  const latest = useRef({ inside, onAway });
  latest.current = { inside, onAway };
  useEffect(() => {
    if (!active) return;
    const away = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!latest.current.inside.some((ref) => ref.current?.contains(target))) latest.current.onAway();
    };
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [active]);
}
