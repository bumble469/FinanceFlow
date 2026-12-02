"use client";
import { useCallback, useSyncExternalStore } from "react";
import { changelog } from "@/lib/changeLog";

const KEY = "financeflow:changelog-last-seen";
const latestId = changelog[0]?.id;

const listeners = new Set<() => void>();

function subscribe(cb: () => void) {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

function getSnapshot() {
  try {
    return !!latestId && localStorage.getItem(KEY) !== latestId;
  } catch {
    return false;
  }
}

function getServerSnapshot() {
  return false;
}

export function useWhatsNew() {
  const hasUnseen = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);

  const markSeen = useCallback(() => {
    try { if (latestId) localStorage.setItem(KEY, latestId); } catch {}
    listeners.forEach((l) => l());
  }, []);

  return { hasUnseen, markSeen };
}