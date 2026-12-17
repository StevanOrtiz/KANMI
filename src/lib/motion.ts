/** One motion personality for the whole app: critically damped, no bounce. */
import { flushSync } from "react-dom";

/** Panels, windows and layout changes. */
export const soft = { type: "spring", stiffness: 300, damping: 34, mass: 0.9 } as const;
/** Direct response to a press. */
export const press = { type: "spring", stiffness: 520, damping: 40, mass: 0.6 } as const;

let pointer = { x: 0, y: 0 };

/** Offset from the screen center to the last click, so windows grow from it. */
export function fromPointer() {
  if (!pointer.x && !pointer.y) return { x: 0, y: 24 };
  return {
    x: (pointer.x - window.innerWidth / 2) * 0.6,
    y: (pointer.y - window.innerHeight / 2) * 0.6,
  };
}

/** Tracks the pointer for window origins and the light on glass panes. */
export function installGlassLight() {
  const down = (e: PointerEvent) => {
    pointer = { x: e.clientX, y: e.clientY };
  };
  // One update per frame: reading layout on every raw pointer event is wasteful.
  let frame = 0;
  let last: PointerEvent | null = null;
  const paint = () => {
    frame = 0;
    const e = last;
    const pane = (e?.target as Element | undefined)?.closest?.<HTMLElement>(".surface");
    if (!e || !pane) return;
    const box = pane.getBoundingClientRect();
    pane.style.setProperty("--mx", `${e.clientX - box.left}px`);
    pane.style.setProperty("--my", `${e.clientY - box.top}px`);
  };
  const move = (e: PointerEvent) => {
    last = e;
    if (!frame) frame = requestAnimationFrame(paint);
  };
  window.addEventListener("pointerdown", down, true);
  window.addEventListener("pointermove", move, { passive: true });
  return () => {
    window.removeEventListener("pointerdown", down, true);
    window.removeEventListener("pointermove", move);
    cancelAnimationFrame(frame);
  };
}

const visible = (selector: string) =>
  document.querySelector<HTMLElement>(`main:not([hidden]) ${selector}`);

/**
 * Runs `update`; when it opens or closes a project, the card and the project
 * page are presented as the same object changing shape (View Transitions).
 */
export function morph(from: string | null, to: string | null, update: () => void) {
  if (
    from === to ||
    !document.startViewTransition ||
    document.documentElement.dataset.motion === "off"
  ) {
    update();
    return;
  }
  const name = (el: HTMLElement | null, value: string) => {
    if (el) el.style.viewTransitionName = value;
    return el;
  };
  const source = name(visible(from ? "[data-hero]" : `[data-project="${to}"]`), "hero");
  let target: HTMLElement | null = null;
  const transition = document.startViewTransition(() => {
    name(source, "");
    flushSync(update);
    target = name(visible(to ? "[data-hero]" : `[data-project="${from}"]`), "hero");
    // The morph replaces the entrance cascade for this change.
    for (const animation of document.getAnimations()) {
      if ((animation as CSSAnimation).animationName === "rise") animation.finish();
    }
  });
  const clear = () => void name(target, "");
  void transition.finished.then(clear, clear);
}
