import type { SidebarPreferences } from "./types";
import { DEFAULT_SIDEBAR_PREFERENCES, sanitizeSidebarPrefsClient } from "../utils/playlists";

const PREFS_STORAGE_KEY = "tunema:sidebar_prefs_v1";

function preferencesUrl(): string {
  return new URL("../preferences", window.location.href).toString();
}

export function loadCachedSidebarPreferences(): SidebarPreferences {
  try {
    const raw = localStorage.getItem(PREFS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_SIDEBAR_PREFERENCES };
    return sanitizeSidebarPrefsClient(JSON.parse(raw) as Partial<SidebarPreferences>);
  } catch {
    return { ...DEFAULT_SIDEBAR_PREFERENCES };
  }
}

export function saveCachedSidebarPreferences(prefs: SidebarPreferences): void {
  try {
    localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage quota/privacy errors
  }
}

export async function fetchServerSidebarPreferences(): Promise<Partial<SidebarPreferences> | null> {
  try {
    const res = await fetch(preferencesUrl(), {
      method: "GET",
      credentials: "same-origin",
      headers: { Accept: "application/json" },
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { sidebar?: Partial<SidebarPreferences> };
    if (data && typeof data === "object" && data.sidebar && typeof data.sidebar === "object") {
      return data.sidebar;
    }
    return null;
  } catch {
    // Standalone / Vite dev mode has no HA preferences endpoint
    return null;
  }
}

export async function patchServerSidebarPreferences(
  patch: Partial<SidebarPreferences>
): Promise<void> {
  try {
    await fetch(preferencesUrl(), {
      method: "PATCH",
      credentials: "same-origin",
      headers: {
        "Content-Type": "application/json",
        "X-TuneMA-Request": "1",
      },
      body: JSON.stringify({ sidebar: patch }),
    });
  } catch {
    // Best-effort sync; localStorage cache already persisted the update
  }
}
