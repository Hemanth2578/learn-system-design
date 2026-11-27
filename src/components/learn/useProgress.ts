"use client";

import { useCallback, useSyncExternalStore } from "react";
import { PROGRESS_KEY, parseProgress, serializeProgress, toggleCompleted } from "@/lib/progress";

const EMPTY: ReadonlySet<string> = new Set();
const listeners = new Set<() => void>();

// useSyncExternalStore needs a stable snapshot: reuse the parsed set while the raw text is unchanged.
let cache: { raw: string | null; value: ReadonlySet<string> } | null = null;
// Used only when localStorage is unavailable (private mode, blocked storage), so the UI still responds.
let memory: ReadonlySet<string> | null = null;

function read(): ReadonlySet<string> {
  if (memory !== null) return memory;
  let raw: string | null = null;
  try {
    raw = window.localStorage.getItem(PROGRESS_KEY);
  } catch {
    // Storage blocked: behave as if there is no saved progress.
  }
  if (cache === null || cache.raw !== raw) cache = { raw, value: parseProgress(raw) };
  return cache.value;
}

function subscribe(onChange: () => void): () => void {
  listeners.add(onChange);
  window.addEventListener("storage", onChange); // other tabs
  return () => {
    listeners.delete(onChange);
    window.removeEventListener("storage", onChange);
  };
}

function write(next: ReadonlySet<string>): void {
  try {
    window.localStorage.setItem(PROGRESS_KEY, serializeProgress(next));
    memory = null;
  } catch {
    memory = next;
  }
  listeners.forEach((notify) => notify()); // same tab: the storage event does not fire here
}

export function useProgress() {
  const completed = useSyncExternalStore(subscribe, read, () => EMPTY);
  const toggle = useCallback((id: string) => write(toggleCompleted(read(), id)), []);
  return { completed, toggle };
}
