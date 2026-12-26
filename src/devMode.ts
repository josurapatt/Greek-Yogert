import { useSyncExternalStore } from "react";

/** Client-side PIN gate for `/dev`. Change this single constant to rotate it. */
export const DEV_PIN = "1234";

const DEV_UNLOCKED_KEY = "gym-dev-unlocked";
const DEV_SHOW_LEGACY_KEY = "gym-dev-show-legacy";

const legacyListeners = new Set<() => void>();

function readSessionFlag(key: string): boolean {
  if (typeof sessionStorage === "undefined") return false;
  try {
    return sessionStorage.getItem(key) === "1";
  } catch {
    return false;
  }
}

function writeSessionFlag(key: string, value: boolean): void {
  if (typeof sessionStorage === "undefined") return;
  try {
    if (value) sessionStorage.setItem(key, "1");
    else sessionStorage.removeItem(key);
  } catch {
    // Ignore storage quota/access errors in restricted browser contexts.
  }
}

export function isDevUnlocked(): boolean {
  return readSessionFlag(DEV_UNLOCKED_KEY);
}

export function setDevUnlocked(unlocked: boolean): void {
  writeSessionFlag(DEV_UNLOCKED_KEY, unlocked);
}

export function getShowLegacyFields(): boolean {
  return readSessionFlag(DEV_SHOW_LEGACY_KEY);
}

export function setShowLegacyFields(show: boolean): void {
  writeSessionFlag(DEV_SHOW_LEGACY_KEY, show);
  legacyListeners.forEach((listener) => listener());
}

export function subscribeShowLegacyFields(listener: () => void): () => void {
  legacyListeners.add(listener);
  return () => {
    legacyListeners.delete(listener);
  };
}

export function useShowLegacyFields(): boolean {
  return useSyncExternalStore(
    subscribeShowLegacyFields,
    getShowLegacyFields,
    () => false,
  );
}
