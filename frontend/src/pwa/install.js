/**
 * Installing the app on the phone's home screen.
 *
 * Android Chrome fires `beforeinstallprompt` once, early: we keep it so our own
 * panel can open the real install window later. iPhones have no such event, so
 * the panel explains the two taps instead. Nothing is shown once installed.
 */
import { create } from "zustand";

const SNOOZE_KEY = "ff.installSnoozedUntil";
const SNOOZE_DAYS = 3;

export function isInstalled() {
  try {
    return (
      window.matchMedia?.("(display-mode: standalone)").matches ||
      window.navigator.standalone === true // iPhone home-screen app
    );
  } catch {
    return false;
  }
}

export function isIos() {
  const ua = window.navigator.userAgent || "";
  // iPadOS reports itself as a Mac: recognise it by its touch screen.
  return /iphone|ipad|ipod/i.test(ua) || (/macintosh/i.test(ua) && navigator.maxTouchPoints > 1);
}

function isSnoozed() {
  try {
    return Number(localStorage.getItem(SNOOZE_KEY) || 0) > Date.now();
  } catch {
    return false;
  }
}

export const useInstallStore = create((set, get) => ({
  deferred: null, // the saved Android install event
  installed: false,
  snoozed: false,

  /** Whether to show the panel, and which kind: "android", "ios" or null. */
  mode() {
    const { installed, snoozed, deferred } = get();
    if (installed || snoozed) return null;
    if (deferred) return "android";
    if (isIos()) return "ios";
    return null;
  },

  async install() {
    const event = get().deferred;
    if (!event) return false;
    event.prompt();
    const choice = await event.userChoice.catch(() => null);
    set({ deferred: null });
    return choice?.outcome === "accepted";
  },

  snooze() {
    try {
      localStorage.setItem(SNOOZE_KEY, String(Date.now() + SNOOZE_DAYS * 86400000));
    } catch {
      // Not remembered: the panel comes back next visit.
    }
    set({ snoozed: true });
  },
}));

/** Call once at start-up, before React renders. */
export function initInstallPrompt() {
  useInstallStore.setState({ installed: isInstalled(), snoozed: isSnoozed() });
  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault(); // we show our own panel instead of Chrome's small bar
    useInstallStore.setState({ deferred: event });
  });
  window.addEventListener("appinstalled", () => {
    useInstallStore.setState({ installed: true, deferred: null });
  });
}
