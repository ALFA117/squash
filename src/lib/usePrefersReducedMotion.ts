"use client";

import { useSyncExternalStore } from "react";

/**
 * `prefers-reduced-motion`, safe to use while hydrating.
 *
 * motion's `useReducedMotion` reads the media query on the very first client
 * render, so with reduced motion on, components that render a different tree
 * for it (no progress bar, a plain <article> instead of a tilting one) do not
 * match the server HTML and React throws a hydration error (#418). Here the
 * server snapshot — "no preference" — is also what hydration uses; the real
 * value follows in the next render, and changes to the setting are followed.
 */
const QUERY = "(prefers-reduced-motion: reduce)";

function subscribe(onChange: () => void) {
  const media = window.matchMedia(QUERY);
  media.addEventListener("change", onChange);
  return () => media.removeEventListener("change", onChange);
}

const getSnapshot = () => window.matchMedia(QUERY).matches;
const getServerSnapshot = () => false;

export function usePrefersReducedMotion(): boolean {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}
