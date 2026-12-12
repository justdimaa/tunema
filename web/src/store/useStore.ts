import { create } from "zustand";
import { maClient, type ConnectionState } from "../api/maClient";
import {
  fetchServerSidebarPreferences,
  loadCachedSidebarPreferences,
  patchServerSidebarPreferences,
  saveCachedSidebarPreferences,
} from "../api/preferences";
import { localSendspin, type LocalSendspinStatus } from "../api/sendspin";
import { VolumeController } from "../api/volumeController";
import { dedupeSimilarTracks } from "../utils/format";
import {
  shouldClearPendingPlay,
  type PendingPlayState,
  type PlayingContext,
} from "../utils/playback";
import {
  canonicalMediaKey,
  isItemFavorite,
  matchesDetailPlaylist,
  playlistOrderByParam,
  sanitizeSidebarPrefsClient,
} from "../utils/playlists";
import { normalizeProviderDomain, normalizeSvgDataUriForDark } from "../utils/providers";
import type {
  MediaItem,
  Player,
  PlayerQueue,
  ProviderConfig,
  ProviderInstance,
  ProviderManifest,
  QueueItem,
  QueueOption,
  RecommendationFolder,
  RepeatMode,
  ServerInfo,
  SidebarPreferences,
  SidebarSortMode,
} from "../api/types";

export type NavTab = "home" | "explore" | "library" | "search" | "providers" | "detail";

export interface DetailTarget {
  mediaType: "artist" | "album" | "playlist" | "radio";
  itemId: string;
  provider: string;
  fallbackItem?: MediaItem;
}

export type PlaylistModalState =
  | { kind: "create"; pendingTrack?: MediaItem }
  | { kind: "rename"; playlist: MediaItem }
  | { kind: "delete"; playlist: MediaItem }
  | { kind: "addTrack"; track: MediaItem }
  | { kind: "manageBuiltIn" }
  | null;

export interface ToastItem {
  id: number;
  message: string;
  tone?: "info" | "success" | "error";
}

const ACTIVE_PLAYER_KEY = "tunema:active_player_id_v1";
const PLAYING_CONTEXT_KEY = "tunema:playing_context_v1";

function loadPlayingContext(): PlayingContext | null {
  try {
    const raw = sessionStorage.getItem(PLAYING_CONTEXT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PlayingContext>;
    if (parsed && typeof parsed.playerId === "string" && typeof parsed.playlistKey === "string") {
      return {
        playerId: parsed.playerId,
        playlistKey: parsed.playlistKey,
        playlistUri: typeof parsed.playlistUri === "string" ? parsed.playlistUri : "",
      };
    }
  } catch {
    // Ignore storage errors
  }
  return null;
}

function savePlayingContext(ctx: PlayingContext | null): void {
  try {
    if (ctx) sessionStorage.setItem(PLAYING_CONTEXT_KEY, JSON.stringify(ctx));
    else sessionStorage.removeItem(PLAYING_CONTEXT_KEY);
  } catch {
    // Ignore storage errors
  }
}

export const volumeController = new VolumeController({
  setRemoteVolume: async (playerId, volume) => {
    await maClient.send("players/cmd/volume_set", {
      player_id: playerId,
      volume_level: volume,
    });
  },
  setLocalSendspinVolume: (playerId, volume) => {
    if (localSendspin.getStatus().clientId === playerId) {
      localSendspin.setVolume(volume);
    }
  },
});

export function pickInitialPlayer(
  players: Player[],
  localClientId: string | null,
  savedOverride?: string | null
): string | null {
  const saved =
    savedOverride !== undefined
      ? savedOverride
      : (() => {
          try {
            return localStorage.getItem(ACTIVE_PLAYER_KEY);
          } catch {
            return null;
          }
        })();

  // Always preserve the user's saved browser speaker even before Sendspin reconnects
  if (saved && localClientId && saved === localClientId) {
    return localClientId;
  }

  const usable = players.filter((p) => p.enabled && p.available);
  if (saved && usable.some((p) => p.player_id === saved)) return saved;

  const playing = usable.find((p) => p.playback_state === "playing" && !p.hide_in_ui);
  if (playing) return playing.player_id;

  const visibleRoom = usable.find((p) => !p.hide_in_ui && p.provider !== "sendspin");
  if (visibleRoom) return visibleRoom.player_id;

  if (localClientId) return localClientId;
  return usable[0]?.player_id ?? players[0]?.player_id ?? null;
}

interface TuneMAState {
  connection: ConnectionState;
  connectionError: string | null;
  serverInfo: ServerInfo | null;
  haNarrow: boolean;

  // Navigation
  activeTab: NavTab;
  searchQuery: string;
  detailTarget: DetailTarget | null;
  history: Array<{ tab: NavTab; detail: DetailTarget | null }>;

  // Modals / drawers
  nowPlayingOpen: boolean;
  nowPlayingTab: "upnext" | "lyrics" | "related";
  speakerPickerOpen: boolean;
  playlistModal: PlaylistModalState;

  // Live MA state
  players: Record<string, Player>;
  queues: Record<string, PlayerQueue>;
  queueItems: Record<string, QueueItem[]>;
  activePlayerId: string | null;
  providers: ProviderInstance[];
  providerConfigs: ProviderConfig[];
  manifests: Record<string, ProviderManifest>;
  providerIcons: Record<string, string>;
  recommendations: RecommendationFolder[];
  recommendationsLoading: boolean;
  playlists: MediaItem[];
  playlistsLoading: boolean;
  playlistsLoaded: boolean;
  playlistsRevision: number;
  sidebarPrefs: SidebarPreferences;
  favoriteOverrides: Record<string, boolean>;
  pendingPlay: PendingPlayState | null;
  playingContext: PlayingContext | null;
  sendspin: LocalSendspinStatus;

  // Lyrics cache keyed by track URI
  lyricsCache: Record<string, { plain: string | null; lrc: string | null; loading?: boolean }>;

  // Toasts
  toasts: ToastItem[];

  // Actions
  init: () => void;
  setHaNarrow: (narrow: boolean) => void;
  navigate: (tab: NavTab, detail?: DetailTarget | null) => void;
  goBack: () => void;
  setSearchQuery: (q: string) => void;
  setNowPlayingOpen: (open: boolean, tab?: "upnext" | "lyrics" | "related") => void;
  setNowPlayingTab: (tab: "upnext" | "lyrics" | "related") => void;
  setSpeakerPickerOpen: (open: boolean) => void;
  setPlaylistModal: (modal: PlaylistModalState) => void;
  selectPlayer: (playerId: string) => void;
  toast: (message: string, tone?: "info" | "success" | "error") => void;
  dismissToast: (id: number) => void;

  // Data loading
  refreshCoreState: () => Promise<void>;
  refreshRecommendations: (force?: boolean) => Promise<void>;
  refreshQueueItems: (queueId: string) => Promise<void>;
  refreshProviders: () => Promise<void>;
  refreshPlaylists: (sortOverride?: SidebarSortMode) => Promise<void>;
  loadProviderIcons: (domains: string[]) => Promise<void>;
  hydratePreferences: () => Promise<void>;
  loadLyrics: (track: MediaItem | null | undefined) => Promise<void>;

  // Sidebar & playlist curation / authoring
  updateSidebarPrefs: (patch: Partial<SidebarPreferences>) => void;
  togglePinPlaylist: (pl: MediaItem) => void;
  movePinnedPlaylist: (key: string, direction: -1 | 1) => void;
  hidePlaylist: (pl: MediaItem) => void;
  unhidePlaylist: (key: string) => void;
  unhideAllPlaylists: () => void;
  createPlaylist: (
    name: string,
    providerInstanceOrDomain?: string,
    pendingTrack?: MediaItem
  ) => Promise<MediaItem | null>;
  renamePlaylist: (pl: MediaItem, newName: string) => Promise<boolean>;
  deletePlaylist: (pl: MediaItem) => Promise<boolean>;
  addTrackToPlaylist: (pl: MediaItem, track: MediaItem) => Promise<boolean>;
  removeTrackFromPlaylist: (pl: MediaItem, position: number) => Promise<boolean>;

  // Playback commands
  playMedia: (
    media: MediaItem | string | Array<MediaItem | string>,
    option?: QueueOption,
    radioMode?: boolean,
    fallbackNext?: MediaItem[],
    context?: { playlist?: MediaItem | null }
  ) => Promise<void>;
  togglePlayPause: (playerId?: string) => Promise<void>;
  nextTrack: (playerId?: string) => Promise<void>;
  previousTrack: (playerId?: string) => Promise<void>;
  seekTo: (positionSec: number) => Promise<void>;
  toggleShuffle: () => Promise<void>;
  cycleRepeat: () => Promise<void>;
  toggleAutoplay: () => Promise<void>;
  toggleMute: (playerId: string) => Promise<void>;
  toggleFavorite: (item: MediaItem) => Promise<void>;
  transferQueue: (sourceQueueId: string, targetQueueId: string) => Promise<void>;
  playQueueIndex: (queueId: string, indexOrItemId: number | string) => Promise<void>;
  removeQueueItem: (queueId: string, itemId: string) => Promise<void>;
  clearQueue: (queueId: string) => Promise<void>;
  ensureLocalPlayerReady: (fromUserGesture?: boolean) => Promise<boolean>;
}

let initialized = false;
let toastSeq = 1;
let playGeneration = 0;
let localReadyWait: Promise<boolean> | null = null;
let playlistRefreshTimer: ReturnType<typeof setTimeout> | null = null;
let prefsPatchTimer: ReturnType<typeof setTimeout> | null = null;
let pendingPrefsPatch: Partial<SidebarPreferences> = {};
let prefsTouchedLocally = false;
let prefsHydrated = false;
let pendingPlaySafetyTimer: ReturnType<typeof setTimeout> | null = null;
const providerIconAttempted = new Set<string>();

/**
 * Pass full Track objects (with provider_mappings) directly so Music Assistant
 * skips slow per-track `get_item_by_uri` HTTP lookups when queuing multiple tracks.
 */
function toPlayablePayload(m: MediaItem | string): MediaItem | string {
  if (typeof m === "string") return m;
  if (
    m.media_type === "track" &&
    Array.isArray(m.provider_mappings) &&
    m.provider_mappings.length > 0
  ) {
    return m;
  }
  return m.uri;
}

export const useStore = create<TuneMAState>((set, get) => ({
  connection: "disconnected",
  connectionError: null,
  serverInfo: null,
  haNarrow: false,

  activeTab: "home",
  searchQuery: "",
  detailTarget: null,
  history: [],

  nowPlayingOpen: false,
  nowPlayingTab: "upnext",
  speakerPickerOpen: false,
  playlistModal: null,

  players: {},
  queues: {},
  queueItems: {},
  activePlayerId: null,
  providers: [],
  providerConfigs: [],
  manifests: {},
  providerIcons: {},
  recommendations: [],
  recommendationsLoading: false,
  playlists: [],
  playlistsLoading: false,
  playlistsLoaded: false,
  playlistsRevision: 0,
  sidebarPrefs: loadCachedSidebarPreferences(),
  favoriteOverrides: {},
  pendingPlay: null,
  playingContext: loadPlayingContext(),
  sendspin: localSendspin.getStatus(),

  lyricsCache: {},
  toasts: [],

  init: () => {
    if (initialized) return;
    initialized = true;

    localSendspin.subscribe((sendspin) => set({ sendspin }));

    maClient.onStateChange((state) => {
      set({
        connection: state,
        connectionError: maClient.lastError,
        serverInfo: maClient.serverInfo,
      });
      if (state === "ready") {
        void get().hydratePreferences();
        void get().refreshCoreState();
        void get().refreshRecommendations();
        void get().refreshPlaylists();
      }
    });

    const schedulePlaylistRefresh = () => {
      if (playlistRefreshTimer) clearTimeout(playlistRefreshTimer);
      playlistRefreshTimer = setTimeout(() => {
        playlistRefreshTimer = null;
        void get().refreshPlaylists();
      }, 450);
    };

    maClient.onEvent((ev) => {
      const { event, object_id, data } = ev;
      if (event === "player_updated" || event === "player_added") {
        const p = data as Player | undefined;
        if (p?.player_id) {
          if (p.player_id === get().sendspin.clientId) {
            const grouped = Boolean(p.synced_to || (p.group_members && p.group_members.length > 0));
            localSendspin.setCorrectionMode(grouped ? "sync" : "quality-local");
          }
          set((st) => {
            const players = { ...st.players, [p.player_id]: p };
            const keepCurrent =
              Boolean(st.activePlayerId) &&
              (Boolean(players[st.activePlayerId!]) ||
                st.activePlayerId === st.sendspin.clientId);
            const activePlayerId = keepCurrent
              ? st.activePlayerId
              : pickInitialPlayer(Object.values(players), st.sendspin.clientId);
            const queue = st.queues[p.player_id];
            const clearPending =
              st.pendingPlay?.playerId === p.player_id &&
              shouldClearPendingPlay(st.pendingPlay, p, queue);
            if (clearPending && pendingPlaySafetyTimer) {
              clearTimeout(pendingPlaySafetyTimer);
              pendingPlaySafetyTimer = null;
            }
            const shouldDropContext =
              st.playingContext?.playerId === p.player_id &&
              p.playback_state === "idle" &&
              !p.current_media &&
              st.pendingPlay?.playerId !== p.player_id;
            if (shouldDropContext) savePlayingContext(null);
            return {
              players,
              activePlayerId,
              ...(clearPending ? { pendingPlay: null } : {}),
              ...(shouldDropContext ? { playingContext: null } : {}),
            };
          });
        }
      } else if (event === "player_removed" && object_id) {
        set((st) => {
          const players = { ...st.players };
          delete players[object_id];
          const isSelectedLocal =
            st.activePlayerId === object_id && object_id === st.sendspin.clientId;
          return {
            players,
            activePlayerId:
              st.activePlayerId === object_id && !isSelectedLocal
                ? pickInitialPlayer(Object.values(players), st.sendspin.clientId)
                : st.activePlayerId,
          };
        });
      } else if (event === "queue_updated" || event === "queue_added") {
        const q = data as PlayerQueue | undefined;
        if (q?.queue_id) {
          set((st) => {
            const queues = { ...st.queues, [q.queue_id]: q };
            const player = st.players[q.queue_id];
            const clearPending =
              st.pendingPlay?.playerId === q.queue_id &&
              shouldClearPendingPlay(st.pendingPlay, player, q);
            if (clearPending && pendingPlaySafetyTimer) {
              clearTimeout(pendingPlaySafetyTimer);
              pendingPlaySafetyTimer = null;
            }
            const shouldDropContext =
              st.playingContext?.playerId === q.queue_id &&
              q.state === "idle" &&
              q.items === 0 &&
              st.pendingPlay?.playerId !== q.queue_id;
            if (shouldDropContext) savePlayingContext(null);
            return {
              queues,
              ...(clearPending ? { pendingPlay: null } : {}),
              ...(shouldDropContext ? { playingContext: null } : {}),
            };
          });
        }
      } else if (event === "queue_time_updated" && object_id && typeof data === "number") {
        set((st) => {
          const existing = st.queues[object_id];
          if (!existing) return st;
          return {
            queues: {
              ...st.queues,
              [object_id]: {
                ...existing,
                elapsed_time: data,
                elapsed_time_last_updated: Date.now() / 1000,
              },
            },
          };
        });
      } else if (event === "queue_items_updated" && object_id) {
        if (get().activePlayerId === object_id || get().nowPlayingOpen) {
          void get().refreshQueueItems(object_id);
        }
      } else if (event === "providers_updated") {
        void get().refreshProviders();
        schedulePlaylistRefresh();
      } else if (
        event === "media_item_added" ||
        event === "media_item_updated" ||
        event === "media_item_deleted"
      ) {
        const item = data as MediaItem | undefined;
        const isPlaylistEvent =
          item?.media_type === "playlist" ||
          (typeof object_id === "string" && object_id.includes("://playlist/"));
        if (isPlaylistEvent) {
          schedulePlaylistRefresh();
        }
        if (
          event === "media_item_updated" &&
          item &&
          typeof item.favorite === "boolean" &&
          item.uri
        ) {
          const favVal = item.favorite;
          const canon = canonicalMediaKey(item);
          set((st) => ({
            favoriteOverrides: {
              ...st.favoriteOverrides,
              [item.uri]: favVal,
              [canon]: favVal,
            },
          }));
        }
      }
    });

    void maClient.connect();
  },

  setHaNarrow: (haNarrow) => set({ haNarrow }),

  navigate: (tab, detail = null) =>
    set((st) => ({
      history: [...st.history.slice(-20), { tab: st.activeTab, detail: st.detailTarget }],
      activeTab: tab,
      detailTarget: detail,
    })),

  goBack: () =>
    set((st) => {
      const prev = st.history[st.history.length - 1];
      if (!prev) return { activeTab: "home", detailTarget: null };
      return {
        activeTab: prev.tab,
        detailTarget: prev.detail,
        history: st.history.slice(0, -1),
      };
    }),

  setSearchQuery: (searchQuery) => set({ searchQuery }),

  setNowPlayingOpen: (nowPlayingOpen, tab) => {
    set((st) => ({
      nowPlayingOpen,
      nowPlayingTab: tab ?? st.nowPlayingTab,
    }));
    const activeId = get().activePlayerId;
    if (nowPlayingOpen && activeId) {
      void get().refreshQueueItems(activeId);
    }
  },

  setNowPlayingTab: (nowPlayingTab) => set({ nowPlayingTab }),

  setSpeakerPickerOpen: (speakerPickerOpen) => set({ speakerPickerOpen }),

  setPlaylistModal: (playlistModal) => set({ playlistModal }),

  selectPlayer: (playerId) => {
    try {
      localStorage.setItem(ACTIVE_PLAYER_KEY, playerId);
    } catch {
      // Ignore storage errors
    }
    set({ activePlayerId: playerId });
    const localId = get().sendspin.clientId;
    if (localId && playerId === localId) {
      // Start synchronously inside the user's click gesture so Web Audio unlocks cleanly
      void get()
        .ensureLocalPlayerReady(true)
        .then((ready) => {
          if (!ready && localSendspin.getStatus().error) {
            get().toast(localSendspin.getStatus().error!, "error");
          }
        });
      if (get().players[playerId]?.available) {
        void get().refreshQueueItems(playerId);
      }
      return;
    }
    void get().refreshQueueItems(playerId);
  },

  toast: (message, tone = "info") => {
    const id = toastSeq++;
    set((st) => ({ toasts: [...st.toasts.slice(-3), { id, message, tone }] }));
    setTimeout(() => get().dismissToast(id), 3600);
  },

  dismissToast: (id) =>
    set((st) => ({ toasts: st.toasts.filter((t) => t.id !== id) })),

  refreshCoreState: async () => {
    try {
      const [playersList, queuesList, providers, manifestsList] = await Promise.all([
        maClient.send<Player[]>("players/all"),
        maClient.send<PlayerQueue[]>("player_queues/all"),
        maClient.send<ProviderInstance[]>("providers"),
        maClient.send<ProviderManifest[]>("providers/manifests"),
      ]);

      const players: Record<string, Player> = {};
      for (const p of playersList || []) players[p.player_id] = p;

      const queues: Record<string, PlayerQueue> = {};
      for (const q of queuesList || []) queues[q.queue_id] = q;

      const manifests: Record<string, ProviderManifest> = {};
      for (const m of manifestsList || []) manifests[m.domain] = m;

      const localId = get().sendspin.clientId;
      const activePlayerId = pickInitialPlayer(playersList || [], localId);

      set({ players, queues, providers: providers || [], manifests, activePlayerId });
      const configuredDomains = Array.from(
        new Set(
          (providers || [])
            .map((p) => normalizeProviderDomain(p.domain))
            .filter((d): d is string => Boolean(d))
        )
      );
      void get().loadProviderIcons(configuredDomains);
      if (activePlayerId) {
        if (localId && activePlayerId === localId && !get().sendspin.connected) {
          // Silently reconnect the already-selected browser player on page load
          void get().ensureLocalPlayerReady(false);
        } else {
          void get().refreshQueueItems(activePlayerId);
        }
      }
      void get().refreshProviders();
    } catch (err) {
      get().toast(`Failed to load server state: ${err instanceof Error ? err.message : String(err)}`, "error");
    }
  },

  refreshProviders: async () => {
    try {
      const [providers, providerConfigs] = await Promise.all([
        maClient.send<ProviderInstance[]>("providers"),
        maClient.send<ProviderConfig[]>("config/providers"),
      ]);
      set({
        providers: providers || [],
        providerConfigs: providerConfigs || [],
      });
    } catch {
      // Non-admin users may not have access to config/providers
    }
  },

  refreshPlaylists: async (sortOverride) => {
    const sortMode = sortOverride ?? get().sidebarPrefs.sort;
    set({ playlistsLoading: true });
    try {
      const items = await maClient.send<MediaItem[]>("music/playlists/library_items", {
        limit: 200,
        offset: 0,
        order_by: playlistOrderByParam(sortMode),
      });
      const list = Array.isArray(items) ? items : [];
      set((st) => ({
        playlists: list,
        playlistsLoading: false,
        playlistsLoaded: true,
        playlistsRevision: st.playlistsRevision + 1,
      }));
      const domains = new Set<string>();
      for (const pl of list) {
        const dom = pl.provider_mappings?.[0]?.provider_domain || pl.provider;
        if (dom && dom !== "library") domains.add(dom.split("--")[0]);
      }
      if (domains.size > 0) {
        void get().loadProviderIcons(Array.from(domains));
      }
    } catch {
      set({ playlistsLoading: false });
    }
  },

  loadProviderIcons: async (domains) => {
    const manifests = get().manifests;
    const uniqueNormalized = Array.from(
      new Set(
        domains
          .map((d) => normalizeProviderDomain(d))
          .filter((d): d is string => Boolean(d))
      )
    );
    const toFetch = uniqueNormalized.filter((d) => {
      if (providerIconAttempted.has(d)) return false;
      const m = manifests[d];
      if (m && Array.isArray(m.icon_images) && m.icon_images.length === 0) {
        providerIconAttempted.add(d);
        return false;
      }
      return true;
    });
    if (toFetch.length === 0) return;
    for (const d of toFetch) providerIconAttempted.add(d);

    const BATCH_SIZE = 12;
    for (let i = 0; i < toFetch.length; i += BATCH_SIZE) {
      const batch = toFetch.slice(i, i + BATCH_SIZE);
      const results = await Promise.all(
        batch.map(async (domain) => {
          const variant = manifests[domain]?.icon_images?.includes("dark") ? "dark" : "default";
          try {
            const uri = await maClient.send<string>("providers/icon", {
              provider: domain,
              variant,
            });
            if (typeof uri === "string" && uri.startsWith("data:")) {
              return [domain, normalizeSvgDataUriForDark(uri)] as const;
            }
          } catch {
            // Older MA versions without providers/icon fall back cleanly to built-in vector icons
          }
          return null;
        })
      );
      const fetched: Record<string, string> = {};
      for (const entry of results) {
        if (entry) fetched[entry[0]] = entry[1];
      }
      if (Object.keys(fetched).length > 0) {
        set((st) => ({ providerIcons: { ...st.providerIcons, ...fetched } }));
      }
    }
  },

  hydratePreferences: async () => {
    if (prefsHydrated) return;
    prefsHydrated = true;
    const serverSidebar = await fetchServerSidebarPreferences();
    if (!serverSidebar || Object.keys(serverSidebar).length === 0) return;
    if (prefsTouchedLocally) return;

    const prevSort = get().sidebarPrefs.sort;
    const merged = sanitizeSidebarPrefsClient({
      ...get().sidebarPrefs,
      ...serverSidebar,
    });
    saveCachedSidebarPreferences(merged);
    set({ sidebarPrefs: merged });
    if (merged.sort !== prevSort && get().connection === "ready") {
      void get().refreshPlaylists(merged.sort);
    }
  },

  updateSidebarPrefs: (patch) => {
    prefsTouchedLocally = true;
    const prevSort = get().sidebarPrefs.sort;
    const next = sanitizeSidebarPrefsClient({
      ...get().sidebarPrefs,
      ...patch,
    });
    saveCachedSidebarPreferences(next);
    set({ sidebarPrefs: next });

    pendingPrefsPatch = { ...pendingPrefsPatch, ...patch };
    if (prefsPatchTimer) clearTimeout(prefsPatchTimer);
    prefsPatchTimer = setTimeout(() => {
      const toSend = pendingPrefsPatch;
      pendingPrefsPatch = {};
      prefsPatchTimer = null;
      void patchServerSidebarPreferences(toSend);
    }, 250);

    if (patch.sort && patch.sort !== prevSort) {
      void get().refreshPlaylists(next.sort);
    }
  },

  togglePinPlaylist: (pl) => {
    const key = canonicalMediaKey(pl);
    const { pinned, hidden } = get().sidebarPrefs;
    const exists = pinned.some((p) => p.key === key);
    if (exists) {
      get().updateSidebarPrefs({
        pinned: pinned.filter((p) => p.key !== key),
      });
      get().toast(`Unpinned ${pl.name}`, "info");
    } else {
      get().updateSidebarPrefs({
        pinned: [...pinned, { key, mediaType: "playlist", uri: pl.uri }],
        hidden: hidden.filter((h) => h !== key),
      });
      get().toast(`Pinned ${pl.name}`, "success");
    }
  },

  movePinnedPlaylist: (key, direction) => {
    const { pinned } = get().sidebarPrefs;
    const idx = pinned.findIndex((p) => p.key === key);
    if (idx < 0) return;
    const target = idx + direction;
    if (target < 0 || target >= pinned.length) return;
    const next = [...pinned];
    const [moved] = next.splice(idx, 1);
    next.splice(target, 0, moved);
    get().updateSidebarPrefs({ pinned: next });
  },

  hidePlaylist: (pl) => {
    const key = canonicalMediaKey(pl);
    const { pinned, hidden } = get().sidebarPrefs;
    get().updateSidebarPrefs({
      pinned: pinned.filter((p) => p.key !== key),
      hidden: hidden.includes(key) ? hidden : [...hidden, key],
    });
    get().toast(`Hidden "${pl.name}" from sidebar`, "info");
  },

  unhidePlaylist: (key) => {
    const { hidden } = get().sidebarPrefs;
    get().updateSidebarPrefs({
      hidden: hidden.filter((h) => h !== key),
    });
  },

  unhideAllPlaylists: () => {
    get().updateSidebarPrefs({ hidden: [] });
    get().toast("Restored all hidden playlists", "success");
  },

  createPlaylist: async (name, providerInstanceOrDomain, pendingTrack) => {
    const trimmed = name.trim();
    if (!trimmed) return null;
    try {
      const args: Record<string, unknown> = { name: trimmed };
      if (providerInstanceOrDomain) {
        args.provider_instance_or_domain = providerInstanceOrDomain;
      }
      const created = await maClient.send<MediaItem>("music/playlists/create_playlist", args);
      if (created && pendingTrack?.uri) {
        try {
          await maClient.send("music/playlists/add_playlist_tracks", {
            db_playlist_id: created.item_id,
            uris: [pendingTrack.uri],
          });
          get().toast(`Created "${trimmed}" and added song`, "success");
        } catch {
          get().toast(`Created "${trimmed}" (could not add track)`, "info");
        }
      } else {
        get().toast(`Created playlist "${trimmed}"`, "success");
      }
      await get().refreshPlaylists();
      return created ?? null;
    } catch (err) {
      get().toast(err instanceof Error ? err.message : "Could not create playlist", "error");
      return null;
    }
  },

  renamePlaylist: async (pl, newName) => {
    const trimmed = newName.trim();
    if (!trimmed || trimmed === pl.name) return false;
    try {
      const full =
        (await maClient
          .send<MediaItem>("music/playlists/get", {
            item_id: pl.item_id,
            provider_instance_id_or_domain: pl.provider,
          })
          .catch(() => pl)) || pl;
      const updated = await maClient.send<MediaItem>("music/playlists/update", {
        item_id: pl.item_id,
        update: { ...full, name: trimmed },
      });
      set((st) => ({
        playlists: st.playlists.map((item) =>
          item.item_id === pl.item_id && item.provider === pl.provider
            ? { ...item, name: updated?.name || trimmed }
            : item
        ),
        detailTarget:
          st.detailTarget && matchesDetailPlaylist(pl, st.detailTarget)
            ? {
                ...st.detailTarget,
                fallbackItem: st.detailTarget.fallbackItem
                  ? { ...st.detailTarget.fallbackItem, name: updated?.name || trimmed }
                  : { ...pl, name: updated?.name || trimmed },
              }
            : st.detailTarget,
      }));
      get().toast(`Renamed to "${trimmed}"`, "success");
      void get().refreshPlaylists();
      return true;
    } catch (err) {
      get().toast(err instanceof Error ? err.message : "Could not rename playlist", "error");
      return false;
    }
  },

  deletePlaylist: async (pl) => {
    try {
      try {
        await maClient.send("music/playlists/remove", { item_id: pl.item_id });
      } catch {
        await maClient.send("music/library/remove_item", {
          media_type: "playlist",
          library_item_id: pl.item_id,
        });
      }
      const key = canonicalMediaKey(pl);
      const { pinned, hidden } = get().sidebarPrefs;
      if (pinned.some((p) => p.key === key) || hidden.includes(key)) {
        get().updateSidebarPrefs({
          pinned: pinned.filter((p) => p.key !== key),
          hidden: hidden.filter((h) => h !== key),
        });
      }
      const viewingDeleted =
        get().activeTab === "detail" && matchesDetailPlaylist(pl, get().detailTarget);
      set((st) => ({
        playlists: st.playlists.filter(
          (item) => !(item.item_id === pl.item_id && item.provider === pl.provider)
        ),
      }));
      if (viewingDeleted) {
        get().goBack();
      }
      get().toast(`Deleted "${pl.name}"`, "info");
      void get().refreshPlaylists();
      return true;
    } catch (err) {
      get().toast(err instanceof Error ? err.message : "Could not delete playlist", "error");
      return false;
    }
  },

  addTrackToPlaylist: async (pl, track) => {
    if (!track.uri) return false;
    try {
      await maClient.send("music/playlists/add_playlist_tracks", {
        db_playlist_id: pl.item_id,
        uris: [track.uri],
      });
      get().toast(`Added to "${pl.name}"`, "success");
      return true;
    } catch (err) {
      get().toast(err instanceof Error ? err.message : "Could not add song to playlist", "error");
      return false;
    }
  },

  removeTrackFromPlaylist: async (pl, position) => {
    try {
      await maClient.send("music/playlists/remove_playlist_tracks", {
        db_playlist_id: pl.item_id,
        positions_to_remove: [position],
      });
      get().toast("Removed from playlist", "info");
      return true;
    } catch (err) {
      get().toast(err instanceof Error ? err.message : "Could not remove song", "error");
      return false;
    }
  },

  refreshRecommendations: async (force = false) => {
    if (!force && get().recommendations.length > 0) return;
    set({ recommendationsLoading: true });
    try {
      const folders = await maClient.send<RecommendationFolder[]>("music/recommendations");
      const base = (folders || []).slice(0, 14);
      set({ recommendations: base });

      // Populate items for folders that return lazily (MA 2.10+ lazy recommendations/items)
      const hydrated = await Promise.all(
        base.map(async (folder) => {
          if (folder.items && folder.items.length > 0) return folder;
          try {
            const items = await maClient.send<MediaItem[]>("music/recommendations/items", {
              provider: folder.provider,
              item_id: folder.item_id,
            });
            return { ...folder, items: Array.isArray(items) ? items : [] };
          } catch {
            return folder;
          }
        })
      );
      set({
        recommendations: hydrated.filter((f) => f.items && f.items.length > 0),
        recommendationsLoading: false,
      });
    } catch {
      set({ recommendationsLoading: false });
    }
  },

  refreshQueueItems: async (queueId) => {
    try {
      const items = await maClient.send<QueueItem[]>("player_queues/items", {
        queue_id: queueId,
        limit: 150,
        offset: 0,
      });
      set((st) => ({
        queueItems: { ...st.queueItems, [queueId]: Array.isArray(items) ? items : [] },
      }));
    } catch {
      // Ignore if queue doesn't exist yet
    }
  },

  loadLyrics: async (track) => {
    if (!track?.uri) return;
    const cached = get().lyricsCache[track.uri];
    if (cached && !cached.loading) return;

    set((st) => ({
      lyricsCache: {
        ...st.lyricsCache,
        [track.uri]: { plain: null, lrc: null, loading: true },
      },
    }));

    try {
      const res = await maClient.send<[string | null, string | null] | null>(
        "metadata/get_track_lyrics",
        { track }
      );
      const plain = Array.isArray(res) ? res[0] ?? null : null;
      const lrc = Array.isArray(res) ? res[1] ?? null : null;
      set((st) => ({
        lyricsCache: {
          ...st.lyricsCache,
          [track.uri]: { plain, lrc, loading: false },
        },
      }));
    } catch {
      set((st) => ({
        lyricsCache: {
          ...st.lyricsCache,
          [track.uri]: { plain: null, lrc: null, loading: false },
        },
      }));
    }
  },

  playMedia: async (media, option = "replace", radioMode = false, fallbackNext, context) => {
    let targetId = get().activePlayerId;
    const localId = get().sendspin.clientId;
    if (!targetId && localId) {
      targetId = localId;
      try {
        localStorage.setItem(ACTIVE_PLAYER_KEY, localId);
      } catch {
        // Ignore storage errors
      }
      set({ activePlayerId: localId });
    }
    if (!targetId) {
      get().setSpeakerPickerOpen(true);
      get().toast("Choose a speaker first", "info");
      return;
    }

    const isDirectPlay = option === "play" || option === "replace";
    const effectiveOption: QueueOption = isDirectPlay ? "replace" : option;
    const gen = isDirectPlay ? ++playGeneration : playGeneration;

    const firstItem = Array.isArray(media) ? media[0] : media;
    const firstTrack: MediaItem | null =
      firstItem && typeof firstItem !== "string" && firstItem.media_type === "track"
        ? firstItem
        : null;
    const contextPlaylist: MediaItem | null =
      context?.playlist ??
      (!Array.isArray(media) && typeof media !== "string" && media.media_type === "playlist"
        ? media
        : null);

    // Immediately show loading feedback BEFORE slow speaker wakeup / Sendspin / MA stream buffering
    if (isDirectPlay) {
      const prevPlayer = get().players[targetId];
      const prevQueue = get().queues[targetId];
      const previousUri =
        prevQueue?.current_item?.media_item?.uri || prevPlayer?.current_media?.uri || null;
      const nextContext: PlayingContext | null = contextPlaylist
        ? {
            playerId: targetId,
            playlistKey: canonicalMediaKey(contextPlaylist),
            playlistUri: contextPlaylist.uri,
          }
        : null;
      savePlayingContext(nextContext);
      set({
        playingContext: nextContext,
        pendingPlay: {
          gen,
          playerId: targetId,
          trackUri: firstTrack?.uri ?? null,
          trackKey: firstTrack ? canonicalMediaKey(firstTrack) : null,
          playlistKey: contextPlaylist ? canonicalMediaKey(contextPlaylist) : null,
          previousUri,
          startedAt: Date.now(),
        },
      });
      if (pendingPlaySafetyTimer) clearTimeout(pendingPlaySafetyTimer);
      pendingPlaySafetyTimer = setTimeout(() => {
        pendingPlaySafetyTimer = null;
        set((st) => (st.pendingPlay?.gen === gen ? { pendingPlay: null } : st));
      }, 15000);
    }

    // Auto-connect & unlock browser audio synchronously inside the click gesture
    if (localId && targetId === localId) {
      const ready = await get().ensureLocalPlayerReady(true);
      if (!ready) {
        if (isDirectPlay) {
          set((st) => (st.pendingPlay?.gen === gen ? { pendingPlay: null } : st));
        }
        get().toast(
          localSendspin.getStatus().error || "Could not start browser audio playback",
          "error"
        );
        return;
      }
    }

    // Detect a standalone single track so we can automatically build an Up Next radio queue
    // (matching YouTube Music behavior so playback continues seamlessly after the song ends).
    const singleTrack: MediaItem | null =
      !radioMode && isDirectPlay
        ? !Array.isArray(media) && typeof media !== "string" && media.media_type === "track"
          ? media
          : Array.isArray(media) &&
              media.length === 1 &&
              typeof media[0] !== "string" &&
              media[0].media_type === "track"
            ? media[0]
            : null
        : null;

    // Start fetching similar tracks in parallel so playback starts with zero added latency
    const similarPromise = singleTrack
      ? maClient
          .send<MediaItem[]>("music/tracks/similar_tracks", {
            item_id: singleTrack.item_id,
            provider_instance_id_or_domain: singleTrack.provider,
          })
          .catch(() => [] as MediaItem[])
      : null;

    // Fast-start multi-track slices (e.g. clicking a song in a 900-track playlist):
    // send the clicked track FIRST so streaming starts immediately, then enqueue the remainder.
    const splitMultiTrack = isDirectPlay && !radioMode && Array.isArray(media) && media.length > 1;
    const immediatePayload = splitMultiTrack
      ? toPlayablePayload(media[0])
      : Array.isArray(media)
        ? media.map(toPlayablePayload)
        : toPlayablePayload(media);
    const trailingTracks = splitMultiTrack ? media.slice(1, 150) : [];

    try {
      await maClient.send("player_queues/play_media", {
        queue_id: targetId,
        media: immediatePayload,
        option: effectiveOption,
        radio_mode: radioMode,
      });
      if (option === "next") get().toast("Playing next", "success");
      else if (option === "add") get().toast("Added to queue", "success");
      else if (radioMode) get().toast("Started radio mix", "success");
      void get().refreshQueueItems(targetId);

      // Re-check whether player/queue already transitioned while the RPC was in flight
      if (isDirectPlay) {
        const stNow = get();
        if (
          stNow.pendingPlay?.gen === gen &&
          shouldClearPendingPlay(stNow.pendingPlay, stNow.players[targetId], stNow.queues[targetId])
        ) {
          if (pendingPlaySafetyTimer) {
            clearTimeout(pendingPlaySafetyTimer);
            pendingPlaySafetyTimer = null;
          }
          set({ pendingPlay: null });
        }
      }

      // Enqueue remaining playlist/album tracks asynchronously without blocking start latency
      if (trailingTracks.length > 0 && gen === playGeneration) {
        void maClient
          .send("player_queues/play_media", {
            queue_id: targetId,
            media: trailingTracks.map(toPlayablePayload),
            option: "add",
            radio_mode: false,
          })
          .then(() => {
            if (gen === playGeneration) void get().refreshQueueItems(targetId);
          })
          .catch(() => {
            // Best-effort tail queue; clicked song is already playing
          });
      }

      // Populate Up Next with similar tracks (or contextual fallback tracks) once replace settles
      if (singleTrack && similarPromise) {
        void similarPromise.then(async (similar) => {
          if (gen !== playGeneration) return;
          if (get().activePlayerId !== targetId) return;
          const primary = dedupeSimilarTracks(
            singleTrack,
            Array.isArray(similar) ? similar : [],
            24
          );
          const nextTracks =
            primary.length > 0
              ? primary
              : fallbackNext && fallbackNext.length > 0
                ? dedupeSimilarTracks(singleTrack, fallbackNext, 24)
                : [];
          if (nextTracks.length === 0) return;
          try {
            await maClient.send("player_queues/play_media", {
              queue_id: targetId,
              media: nextTracks.map(toPlayablePayload),
              option: "add",
              radio_mode: false,
            });
            if (gen === playGeneration) {
              void get().refreshQueueItems(targetId);
            }
          } catch {
            // Best-effort continuation; current track is already playing
          }
        });
      }
    } catch (err) {
      if (isDirectPlay) {
        set((st) => (st.pendingPlay?.gen === gen ? { pendingPlay: null } : st));
      }
      get().toast(
        `Playback failed: ${err instanceof Error ? err.message : String(err)}`,
        "error"
      );
    }
  },

  togglePlayPause: async (playerId) => {
    const id = playerId ?? get().activePlayerId;
    if (!id) return;
    if (get().sendspin.clientId && id === get().sendspin.clientId) {
      const ready = await get().ensureLocalPlayerReady(true);
      if (!ready) {
        get().toast(
          localSendspin.getStatus().error || "Could not start browser audio playback",
          "error"
        );
        return;
      }
    }
    try {
      await maClient.send("players/cmd/play_pause", { player_id: id });
    } catch (err) {
      get().toast(err instanceof Error ? err.message : "Could not toggle playback", "error");
    }
  },

  nextTrack: async (playerId) => {
    const id = playerId ?? get().activePlayerId;
    if (!id) return;
    if (get().sendspin.clientId && id === get().sendspin.clientId) {
      const ready = await get().ensureLocalPlayerReady(true);
      if (!ready) return;
    }
    try {
      await maClient.send("players/cmd/next", { player_id: id });
    } catch (err) {
      get().toast(err instanceof Error ? err.message : "Could not skip track", "error");
    }
  },

  previousTrack: async (playerId) => {
    const id = playerId ?? get().activePlayerId;
    if (!id) return;
    if (get().sendspin.clientId && id === get().sendspin.clientId) {
      const ready = await get().ensureLocalPlayerReady(true);
      if (!ready) return;
    }
    try {
      await maClient.send("players/cmd/previous", { player_id: id });
    } catch (err) {
      get().toast(err instanceof Error ? err.message : "Could not go back", "error");
    }
  },

  seekTo: async (positionSec) => {
    const id = get().activePlayerId;
    if (!id) return;
    try {
      await maClient.send("player_queues/seek", {
        queue_id: id,
        position: Math.max(0, Math.round(positionSec)),
      });
    } catch (err) {
      get().toast(err instanceof Error ? err.message : "Seek not supported on this speaker", "error");
    }
  },

  toggleShuffle: async () => {
    const id = get().activePlayerId;
    if (!id) return;
    const q = get().queues[id];
    const next = !(q?.shuffle_enabled ?? false);
    try {
      await maClient.send("player_queues/shuffle", {
        queue_id: id,
        shuffle_enabled: next,
      });
    } catch (err) {
      get().toast(err instanceof Error ? err.message : "Shuffle not supported on this speaker", "error");
    }
  },

  cycleRepeat: async () => {
    const id = get().activePlayerId;
    if (!id) return;
    const current = get().queues[id]?.repeat_mode ?? "off";
    const order: RepeatMode[] = ["off", "all", "one"];
    const next = order[(order.indexOf(current) + 1) % order.length];
    try {
      await maClient.send("player_queues/repeat", {
        queue_id: id,
        repeat_mode: next,
      });
    } catch (err) {
      get().toast(err instanceof Error ? err.message : "Repeat not supported on this speaker", "error");
    }
  },

  toggleAutoplay: async () => {
    const id = get().activePlayerId;
    if (!id) return;
    const q = get().queues[id];
    const current = q?.autoplay_enabled ?? q?.dont_stop_the_music_enabled ?? false;
    const next = !current;
    try {
      await maClient.send("player_queues/dont_stop_the_music", {
        queue_id: id,
        dont_stop_the_music_enabled: next,
      });
    } catch (err) {
      get().toast(err instanceof Error ? err.message : "Could not toggle Autoplay", "error");
    }
  },

  toggleMute: async (playerId) => {
    const player = get().players[playerId];
    if (!player) return;
    const nextMuted = !(player.volume_muted ?? false);
    if (player.provider === "sendspin" && get().sendspin.clientId === playerId) {
      localSendspin.setMuted(nextMuted);
    }
    try {
      await maClient.send("players/cmd/volume_mute", {
        player_id: playerId,
        muted: nextMuted,
      });
    } catch {
      // Fallback for players without native mute (e.g., Alexa): set volume to 0
      await maClient.send("players/cmd/volume_set", {
        player_id: playerId,
        volume_level: nextMuted ? 0 : volumeController.getView(player).displayVolume || 35,
      });
    }
  },

  toggleFavorite: async (item) => {
    const canon = canonicalMediaKey(item);
    const currentlyFav = isItemFavorite(item, get().favoriteOverrides);
    const nextFav = !currentlyFav;

    // Optimistic update across sidebar, DetailPage, TrackRow, and NowPlayingSheet
    set((st) => ({
      favoriteOverrides: {
        ...st.favoriteOverrides,
        ...(item.uri ? { [item.uri]: nextFav } : {}),
        [canon]: nextFav,
      },
      playlists:
        item.media_type === "playlist"
          ? st.playlists.map((pl) =>
              canonicalMediaKey(pl) === canon ? { ...pl, favorite: nextFav } : pl
            )
          : st.playlists,
    }));

    try {
      if (currentlyFav) {
        let libraryItemId = item.item_id;
        if (item.provider !== "library") {
          const matchFromPlaylists =
            item.media_type === "playlist"
              ? get().playlists.find((pl) => canonicalMediaKey(pl) === canon)
              : undefined;
          if (matchFromPlaylists) {
            libraryItemId = matchFromPlaylists.item_id;
          } else if (item.uri) {
            const resolved = await maClient
              .send<MediaItem>("music/item_by_uri", { uri: item.uri })
              .catch(() => null);
            if (resolved?.provider === "library" && resolved.item_id) {
              libraryItemId = resolved.item_id;
            }
          }
        }
        await maClient.send("music/favorites/remove_item", {
          media_type: item.media_type,
          library_item_id: libraryItemId,
        });
        get().toast("Removed from favorites", "info");
      } else {
        await maClient.send("music/favorites/add_item", { item: item.uri });
        get().toast("Added to favorites", "success");
      }
    } catch (err) {
      // Revert optimistic override on failure
      set((st) => ({
        favoriteOverrides: {
          ...st.favoriteOverrides,
          ...(item.uri ? { [item.uri]: currentlyFav } : {}),
          [canon]: currentlyFav,
        },
        playlists:
          item.media_type === "playlist"
            ? st.playlists.map((pl) =>
                canonicalMediaKey(pl) === canon ? { ...pl, favorite: currentlyFav } : pl
              )
            : st.playlists,
      }));
      get().toast(err instanceof Error ? err.message : "Could not update favorite", "error");
    }
  },

  transferQueue: async (sourceQueueId, targetQueueId) => {
    if (sourceQueueId === targetQueueId) return;
    const isTargetLocal = Boolean(
      get().sendspin.clientId && targetQueueId === get().sendspin.clientId
    );
    if (isTargetLocal) {
      const ready = await get().ensureLocalPlayerReady(true);
      if (!ready) {
        get().toast(
          localSendspin.getStatus().error || "Could not connect browser audio",
          "error"
        );
        return;
      }
    }
    try {
      await maClient.send("player_queues/transfer", {
        source_queue_id: sourceQueueId,
        target_queue_id: targetQueueId,
        auto_play: true,
      });
      set((st) => {
        if (st.playingContext?.playerId === sourceQueueId) {
          const moved = { ...st.playingContext, playerId: targetQueueId };
          savePlayingContext(moved);
          return { playingContext: moved };
        }
        return st;
      });
      get().selectPlayer(targetQueueId);
      const targetName = isTargetLocal
        ? "This browser"
        : get().players[targetQueueId]?.display_name ||
          get().players[targetQueueId]?.name ||
          "speaker";
      get().toast(`Moved playback to ${targetName}`, "success");
    } catch (err) {
      get().toast(
        `Transfer failed: ${err instanceof Error ? err.message : String(err)}`,
        "error"
      );
    }
  },

  playQueueIndex: async (queueId, indexOrItemId) => {
    const gen = ++playGeneration;
    const queueList = get().queueItems[queueId] || [];
    const targetQi = queueList.find(
      (qi, idx) => qi.queue_item_id === indexOrItemId || idx === indexOrItemId
    );
    const targetTrack = targetQi?.media_item ?? null;
    const prevPlayer = get().players[queueId];
    const prevQueue = get().queues[queueId];
    const previousUri =
      prevQueue?.current_item?.media_item?.uri || prevPlayer?.current_media?.uri || null;
    set((st) => ({
      pendingPlay: {
        gen,
        playerId: queueId,
        trackUri: targetTrack?.uri ?? null,
        trackKey: targetTrack ? canonicalMediaKey(targetTrack) : null,
        playlistKey:
          st.playingContext?.playerId === queueId ? st.playingContext.playlistKey : null,
        previousUri,
        startedAt: Date.now(),
      },
    }));
    if (pendingPlaySafetyTimer) clearTimeout(pendingPlaySafetyTimer);
    pendingPlaySafetyTimer = setTimeout(() => {
      pendingPlaySafetyTimer = null;
      set((st) => (st.pendingPlay?.gen === gen ? { pendingPlay: null } : st));
    }, 15000);

    if (get().sendspin.clientId && queueId === get().sendspin.clientId) {
      const ready = await get().ensureLocalPlayerReady(true);
      if (!ready) {
        set((st) => (st.pendingPlay?.gen === gen ? { pendingPlay: null } : st));
        return;
      }
    }
    try {
      await maClient.send("player_queues/play_index", {
        queue_id: queueId,
        index: indexOrItemId,
      });
    } catch (err) {
      set((st) => (st.pendingPlay?.gen === gen ? { pendingPlay: null } : st));
      get().toast(err instanceof Error ? err.message : "Could not play queue item", "error");
    }
  },

  removeQueueItem: async (queueId, itemId) => {
    try {
      await maClient.send("player_queues/delete_item", {
        queue_id: queueId,
        item_id_or_index: itemId,
      });
      void get().refreshQueueItems(queueId);
    } catch (err) {
      get().toast(err instanceof Error ? err.message : "Could not remove item", "error");
    }
  },

  clearQueue: async (queueId) => {
    try {
      await maClient.send("player_queues/clear", { queue_id: queueId });
      set((st) => {
        const dropCtx = st.playingContext?.playerId === queueId;
        if (dropCtx) savePlayingContext(null);
        return {
          queueItems: { ...st.queueItems, [queueId]: [] },
          ...(dropCtx ? { playingContext: null } : {}),
          ...(st.pendingPlay?.playerId === queueId ? { pendingPlay: null } : {}),
        };
      });
      get().toast("Queue cleared", "info");
    } catch (err) {
      get().toast(err instanceof Error ? err.message : "Could not clear queue", "error");
    }
  },

  ensureLocalPlayerReady: (fromUserGesture = true) => {
    // Must invoke enableFromUserGesture synchronously before any await when triggered by click/tap
    const connectPromise = fromUserGesture
      ? localSendspin.enableFromUserGesture()
      : localSendspin.connectInBackground();

    const status = localSendspin.getStatus();
    if (status.connected && status.clientId && get().players[status.clientId]?.available) {
      return Promise.resolve(true);
    }

    if (localReadyWait) {
      return localReadyWait;
    }

    localReadyWait = (async () => {
      try {
        const clientId = await connectPromise;
        if (!clientId) return false;

        // Wait for Music Assistant to mark the browser player available (WS event or players/get)
        const deadline = Date.now() + 6000;
        while (Date.now() < deadline) {
          const existing = get().players[clientId];
          if (existing && existing.available) {
            if (get().activePlayerId === clientId) {
              void get().refreshQueueItems(clientId);
            }
            return true;
          }
          try {
            const fetched = await maClient.send<Player>("players/get", { player_id: clientId });
            if (fetched?.player_id && fetched.available) {
              set((st) => ({ players: { ...st.players, [fetched.player_id]: fetched } }));
              if (get().activePlayerId === clientId) {
                void get().refreshQueueItems(clientId);
              }
              return true;
            }
          } catch {
            // Player not registered yet — keep waiting
          }
          await new Promise((r) => setTimeout(r, 150));
        }

        try {
          const playersList = await maClient.send<Player[]>("players/all");
          if (Array.isArray(playersList)) {
            const players: Record<string, Player> = {};
            for (const p of playersList) players[p.player_id] = p;
            set({ players });
          }
        } catch {
          // Ignore fallback list error
        }

        const ready = Boolean(get().players[clientId]?.available);
        if (ready && get().activePlayerId === clientId) {
          void get().refreshQueueItems(clientId);
        }
        return ready;
      } finally {
        localReadyWait = null;
      }
    })();

    return localReadyWait;
  },
}));
