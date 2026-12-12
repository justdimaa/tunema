import type {
  MediaItem,
  PinnedRef,
  ProviderInstance,
  SidebarPreferences,
  SidebarSortMode,
} from "../api/types";

export const DEFAULT_SIDEBAR_PREFERENCES: SidebarPreferences = {
  pinned: [],
  hidden: [],
  sort: "recent",
  showBuiltInMixes: true,
  favoritesOnly: false,
};

/**
 * Derive a sync-resilient canonical key for a library item so provider resyncs
 * (which can reassign numeric library:// IDs) never orphan pins or resurrect hidden items.
 */
export function canonicalMediaKey(item: Pick<MediaItem, "uri" | "provider" | "item_id" | "provider_mappings">): string {
  const pm = item.provider_mappings?.find((m) => m.provider_domain && m.item_id);
  if (pm) {
    return `${pm.provider_domain}:${pm.item_id}`;
  }
  if (item.provider && item.provider !== "library" && item.item_id) {
    return `${item.provider}:${item.item_id}`;
  }
  return item.uri || `${item.provider}:${item.item_id}`;
}

export function isBuiltInAutoMix(pl: MediaItem): boolean {
  if (pl.is_editable) return false;
  if (pl.provider_mappings?.some((m) => m.provider_domain === "builtin")) {
    return true;
  }
  return pl.provider === "builtin";
}

export function playlistOrderByParam(sort: SidebarSortMode): string {
  switch (sort) {
    case "added":
      return "timestamp_added_desc";
    case "name":
      return "sort_name";
    case "recent":
    default:
      return "last_played_desc";
  }
}

function matchingProviderInstances(
  pl: MediaItem,
  providers: ProviderInstance[]
): ProviderInstance[] {
  if (!providers.length) return [];
  const mappings = pl.provider_mappings || [];
  if (mappings.length === 0) {
    return providers.filter(
      (p) => p.instance_id === pl.provider || p.domain === pl.provider
    );
  }
  const matched: ProviderInstance[] = [];
  for (const pm of mappings) {
    const found =
      providers.find((p) => p.instance_id === pm.provider_instance) ||
      providers.find((p) => p.domain === pm.provider_domain);
    if (found && !matched.includes(found)) {
      matched.push(found);
    }
  }
  return matched;
}

/**
 * True only when BOTH the playlist reports `is_editable` AND a backing provider
 * advertises `playlist_tracks_edit` (prevents broken edits on read-only YT Music/Jellyfin).
 */
export function canEditPlaylistTracks(
  pl: MediaItem | null | undefined,
  providers: ProviderInstance[]
): boolean {
  if (!pl || pl.media_type !== "playlist" || !pl.is_editable) return false;
  return matchingProviderInstances(pl, providers).some((p) =>
    p.supported_features?.includes("playlist_tracks_edit")
  );
}

/**
 * True only when the playlist is user-editable and backed by a provider that
 * supports upstream/permanent deletion (`library_playlists_edit`), never for
 * read-only synced playlists or MA built-in auto-mixes.
 */
export function canDeletePlaylist(
  pl: MediaItem | null | undefined,
  providers: ProviderInstance[]
): boolean {
  if (!pl || pl.media_type !== "playlist" || isBuiltInAutoMix(pl) || !pl.is_editable) {
    return false;
  }
  return matchingProviderInstances(pl, providers).some((p) =>
    p.supported_features?.includes("library_playlists_edit")
  );
}

/**
 * True when renaming via `music/playlists/update` persists cleanly without being
 * overwritten by a read-only external streaming provider sync.
 */
export function canRenamePlaylist(
  pl: MediaItem | null | undefined,
  providers: ProviderInstance[]
): boolean {
  if (!pl || pl.media_type !== "playlist" || isBuiltInAutoMix(pl) || !pl.is_editable) {
    return false;
  }
  const matched = matchingProviderInstances(pl, providers);
  return matched.some(
    (p) => p.domain === "builtin" && p.supported_features?.includes("library_playlists_edit")
  );
}

export function getPlaylistCreateProviders(providers: ProviderInstance[]): ProviderInstance[] {
  return providers.filter(
    (p) =>
      p.type === "music" &&
      p.available &&
      Boolean(p.supported_features?.includes("playlist_create"))
  );
}

export function isItemFavorite(
  item: Pick<MediaItem, "uri" | "provider" | "item_id" | "provider_mappings" | "favorite"> | null | undefined,
  overrides: Record<string, boolean>
): boolean {
  if (!item) return false;
  if (item.uri && item.uri in overrides) return overrides[item.uri];
  const key = canonicalMediaKey(item);
  if (key in overrides) return overrides[key];
  return Boolean(item.favorite);
}

export function matchesDetailPlaylist(
  pl: MediaItem,
  detail: { mediaType: string; itemId: string; provider: string } | null
): boolean {
  if (!detail || detail.mediaType !== "playlist") return false;
  if (detail.itemId === pl.item_id && (!detail.provider || detail.provider === pl.provider)) {
    return true;
  }
  if (detail.itemId === pl.item_id && pl.provider === "library" && detail.provider === "library") {
    return true;
  }
  return Boolean(
    pl.provider_mappings?.some(
      (m) =>
        m.item_id === detail.itemId &&
        (m.provider_instance === detail.provider || m.provider_domain === detail.provider)
    )
  );
}

export function playlistSubtitle(pl: MediaItem): string {
  if (isBuiltInAutoMix(pl)) return "Smart mix";
  if (pl.owner) return pl.owner;
  return "Playlist";
}

export interface SidebarPlaylistProjection {
  visible: MediaItem[];
  pinned: MediaItem[];
  hiddenItems: MediaItem[];
  hiddenCount: number;
  builtInCount: number;
  pinnedKeys: Set<string>;
  hiddenKeys: Set<string>;
}

/**
 * Deterministic projection for the sidebar & Library playlists view:
 * 1. Filters out hidden playlists (tracked separately for easy restore)
 * 2. Optionally filters out built-in auto-mixes (`builtin && !is_editable`)
 * 3. Optionally filters to favorites
 * 4. Orders: Pinned (in user pin order) -> Your playlists -> Built-in smart mixes
 */
export function projectSidebarPlaylists(
  playlists: MediaItem[],
  prefs: SidebarPreferences,
  favoriteOverrides: Record<string, boolean> = {}
): SidebarPlaylistProjection {
  const hiddenKeys = new Set(prefs.hidden);
  const pinOrder = new Map<string, number>();
  prefs.pinned.forEach((ref, idx) => {
    if (ref.mediaType === "playlist") pinOrder.set(ref.key, idx);
  });

  const hiddenItems: MediaItem[] = [];
  let builtInCount = 0;

  const pinnedBucket: Array<{ pl: MediaItem; order: number }> = [];
  const userBucket: MediaItem[] = [];
  const mixBucket: MediaItem[] = [];

  for (const pl of playlists) {
    const key = canonicalMediaKey(pl);
    const isMix = isBuiltInAutoMix(pl);
    if (isMix) builtInCount += 1;

    if (hiddenKeys.has(key)) {
      hiddenItems.push(pl);
      continue;
    }

    const fav = isItemFavorite(pl, favoriteOverrides);
    if (prefs.favoritesOnly && !fav) continue;
    if (!prefs.showBuiltInMixes && isMix) continue;

    const pinIdx = pinOrder.get(key);
    if (pinIdx !== undefined) {
      pinnedBucket.push({ pl, order: pinIdx });
    } else if (isMix) {
      mixBucket.push(pl);
    } else {
      userBucket.push(pl);
    }
  }

  pinnedBucket.sort((a, b) => a.order - b.order);
  const pinned = pinnedBucket.map((entry) => entry.pl);
  const visible = [...pinned, ...userBucket, ...mixBucket];

  return {
    visible,
    pinned,
    hiddenItems,
    hiddenCount: hiddenItems.length,
    builtInCount,
    pinnedKeys: new Set(pinned.map((p) => canonicalMediaKey(p))),
    hiddenKeys,
  };
}

export function sanitizeSidebarPrefsClient(
  raw: Partial<SidebarPreferences> | null | undefined
): SidebarPreferences {
  if (!raw || typeof raw !== "object") return { ...DEFAULT_SIDEBAR_PREFERENCES };

  const pinned: PinnedRef[] = [];
  const seenPins = new Set<string>();
  if (Array.isArray(raw.pinned)) {
    for (const entry of raw.pinned) {
      if (entry && typeof entry === "object" && typeof entry.key === "string" && entry.key.trim()) {
        const key = entry.key.trim();
        if (seenPins.has(key)) continue;
        seenPins.add(key);
        pinned.push({
          key,
          mediaType:
            entry.mediaType === "album" ||
            entry.mediaType === "artist" ||
            entry.mediaType === "radio"
              ? entry.mediaType
              : "playlist",
          uri: typeof entry.uri === "string" ? entry.uri : "",
        });
      }
    }
  }

  const hidden: string[] = [];
  const seenHidden = new Set<string>();
  if (Array.isArray(raw.hidden)) {
    for (const item of raw.hidden) {
      if (typeof item === "string" && item.trim() && !seenHidden.has(item.trim())) {
        seenHidden.add(item.trim());
        hidden.push(item.trim());
      }
    }
  }

  const sort: SidebarSortMode =
    raw.sort === "added" || raw.sort === "name" || raw.sort === "recent"
      ? raw.sort
      : DEFAULT_SIDEBAR_PREFERENCES.sort;

  return {
    pinned,
    hidden,
    sort,
    showBuiltInMixes:
      typeof raw.showBuiltInMixes === "boolean"
        ? raw.showBuiltInMixes
        : DEFAULT_SIDEBAR_PREFERENCES.showBuiltInMixes,
    favoritesOnly:
      typeof raw.favoritesOnly === "boolean"
        ? raw.favoritesOnly
        : DEFAULT_SIDEBAR_PREFERENCES.favoritesOnly,
  };
}
