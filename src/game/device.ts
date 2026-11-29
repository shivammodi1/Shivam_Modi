/** Phones and tablets with no mouse can't play a pointer-lock shooter, so they get the classic site. */
export function isTouchOnly() {
  if (typeof window === "undefined" || !window.matchMedia) return false;
  return window.matchMedia("(pointer: coarse)").matches && !window.matchMedia("(any-pointer: fine)").matches;
}

let reduced: boolean | null = null;

/** Live `prefers-reduced-motion`; camera shake, bob and UI motion switch off when it is set. */
export function prefersReducedMotion() {
  if (reduced !== null) return reduced;
  if (typeof window === "undefined" || !window.matchMedia) return false;
  const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
  reduced = mq.matches;
  mq.addEventListener?.("change", (e) => {
    reduced = e.matches;
  });
  return reduced;
}

/** Whether this browser can create a WebGL context (it can be off by policy, or unsupported). */
export function webglAvailable(doc: Document | undefined = typeof document === "undefined" ? undefined : document) {
  if (!doc) return false;
  try {
    const c = doc.createElement("canvas");
    return !!(c.getContext("webgl2") || c.getContext("webgl"));
  } catch {
    return false;
  }
}
