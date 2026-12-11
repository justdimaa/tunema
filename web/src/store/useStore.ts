import { create } from "zustand";
import { maClient, type ConnectionState } from "../api/maClient";
import { localSendspin, type LocalSendspinStatus } from "../api/sendspin";
import { VolumeController } from "../api/volumeController";
import { dedupeSimilarTracks } from "../utils/format";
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
} from "../api/types";

export type NavTab = "home" | "explore" | "library" | "search" | "providers" | "detail";

export interface DetailTarget {
  mediaType: "artist" | "album" | "playlist" | "radio";
  itemId: string;
  provider: string;
  fallbackItem?: MediaItem;
}

export interface ToastItem {
  id: number;
  message: string;
  tone?: "info" | "success" | "error";
}

const ACTIVE_PLAYER_KEY = "tunema:active_player_id_v1";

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

function pickInitialPlayer(players: Player[], localClientId: string | null): string | null {
  const saved = (() => {
    try {
      return localStorage.getItem(ACTIVE_PLAYER_KEY);
    } catch {
      return null;
    }
  })();

  const usable = players.filter((p) => p.enabled && p.available);
  if (saved && usable.some((p) => p.player_id === saved)) return saved;

  const playing = usable.find((p) => p.playback_state === "playing" && !p.hide_in_ui);
  if (playing) return playing.player_id;

  const visibleRoom = usable.find((p) => !p.hide_in_ui && p.provider !== "sendspin");
  if (visibleRoom) return visibleRoom.player_id;

  if (localClientId && usable.some((p) => p.player_id === localClientId)) return localClientId;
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

  // Live MA state
  players: Record<string, Player>;
  queues: Record<string, PlayerQueue>;
  queueItems: Record<string, QueueItem[]>;
  activePlayerId: string | null;
  providers: ProviderInstance[];
  providerConfigs: ProviderConfig[];
  manifests: Record<string, ProviderManifest>;
  recommendations: RecommendationFolder[];
  recommendationsLoading: boolean;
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
  selectPlayer: (playerId: string) => void;
  toast: (message: string, tone?: "info" | "success" | "error") => void;
  dismissToast: (id: number) => void;

  // Data loading
  refreshCoreState: () => Promise<void>;
  refreshRecommendations: (force?: boolean) => Promise<void>;
  refreshQueueItems: (queueId: string) => Promise<void>;
  refreshProviders: () => Promise<void>;
  loadLyrics: (track: MediaItem | null | undefined) => Promise<void>;

  // Playback commands
  playMedia: (
    media: MediaItem | string | Array<MediaItem | string>,
    option?: QueueOption,
    radioMode?: boolean,
    fallbackNext?: MediaItem[]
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
  enableLocalPlayerAndSelect: () => Promise<void>;
  disableLocalPlayer: () => void;
}

let initialized = false;
let toastSeq = 1;
let playGeneration = 0;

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

  players: {},
  queues: {},
  queueItems: {},
  activePlayerId: null,
  providers: [],
  providerConfigs: [],
  manifests: {},
  recommendations: [],
  recommendationsLoading: false,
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
        void get().refreshCoreState();
        void get().refreshRecommendations();
      }
    });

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
            const activePlayerId =
              st.activePlayerId && players[st.activePlayerId]
                ? st.activePlayerId
                : pickInitialPlayer(Object.values(players), st.sendspin.clientId);
            return { players, activePlayerId };
          });
        }
      } else if (event === "player_removed" && object_id) {
        set((st) => {
          const players = { ...st.players };
          delete players[object_id];
          return {
            players,
            activePlayerId:
              st.activePlayerId === object_id
                ? pickInitialPlayer(Object.values(players), st.sendspin.clientId)
                : st.activePlayerId,
          };
        });
      } else if (event === "queue_updated" || event === "queue_added") {
        const q = data as PlayerQueue | undefined;
        if (q?.queue_id) {
          set((st) => ({ queues: { ...st.queues, [q.queue_id]: q } }));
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

  selectPlayer: (playerId) => {
    try {
      localStorage.setItem(ACTIVE_PLAYER_KEY, playerId);
    } catch {
      // Ignore storage errors
    }
    set({ activePlayerId: playerId });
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

      const activePlayerId = pickInitialPlayer(
        playersList || [],
        get().sendspin.clientId
      );

      set({ players, queues, providers: providers || [], manifests, activePlayerId });
      if (activePlayerId) {
        void get().refreshQueueItems(activePlayerId);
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

  playMedia: async (media, option = "replace", radioMode = false, fallbackNext) => {
    const targetId = get().activePlayerId;
    if (!targetId) {
      get().setSpeakerPickerOpen(true);
      get().toast("Choose a speaker or enable This Device first", "info");
      return;
    }

    // If the selected player is our local browser player and not yet unlocked, unlock now!
    const sendspin = get().sendspin;
    if (sendspin.clientId && targetId === sendspin.clientId && !sendspin.connected) {
      await localSendspin.enableFromUserGesture();
    }

    const isDirectPlay = option === "play" || option === "replace";
    const effectiveOption: QueueOption = isDirectPlay ? "replace" : option;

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

    const gen = isDirectPlay ? ++playGeneration : playGeneration;

    // Start fetching similar tracks in parallel so playback starts with zero added latency
    const similarPromise = singleTrack
      ? maClient
          .send<MediaItem[]>("music/tracks/similar_tracks", {
            item_id: singleTrack.item_id,
            provider_instance_id_or_domain: singleTrack.provider,
          })
          .catch(() => [] as MediaItem[])
      : null;

    const payload = Array.isArray(media)
      ? media.map(toPlayablePayload)
      : toPlayablePayload(media);

    try {
      await maClient.send("player_queues/play_media", {
        queue_id: targetId,
        media: payload,
        option: effectiveOption,
        radio_mode: radioMode,
      });
      if (option === "next") get().toast("Playing next", "success");
      else if (option === "add") get().toast("Added to queue", "success");
      else if (radioMode) get().toast("Started radio mix", "success");
      void get().refreshQueueItems(targetId);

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
      get().toast(
        `Playback failed: ${err instanceof Error ? err.message : String(err)}`,
        "error"
      );
    }
  },

  togglePlayPause: async (playerId) => {
    const id = playerId ?? get().activePlayerId;
    if (!id) return;
    try {
      await maClient.send("players/cmd/play_pause", { player_id: id });
    } catch (err) {
      get().toast(err instanceof Error ? err.message : "Could not toggle playback", "error");
    }
  },

  nextTrack: async (playerId) => {
    const id = playerId ?? get().activePlayerId;
    if (!id) return;
    try {
      await maClient.send("players/cmd/next", { player_id: id });
    } catch (err) {
      get().toast(err instanceof Error ? err.message : "Could not skip track", "error");
    }
  },

  previousTrack: async (playerId) => {
    const id = playerId ?? get().activePlayerId;
    if (!id) return;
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
    try {
      if (item.favorite) {
        await maClient.send("music/favorites/remove_item", {
          media_type: item.media_type,
          library_item_id: item.item_id,
        });
        get().toast("Removed from favorites", "info");
      } else {
        await maClient.send("music/favorites/add_item", { item: item.uri });
        get().toast("Added to favorites", "success");
      }
    } catch (err) {
      get().toast(err instanceof Error ? err.message : "Could not update favorite", "error");
    }
  },

  transferQueue: async (sourceQueueId, targetQueueId) => {
    if (sourceQueueId === targetQueueId) return;
    try {
      await maClient.send("player_queues/transfer", {
        source_queue_id: sourceQueueId,
        target_queue_id: targetQueueId,
        auto_play: true,
      });
      get().selectPlayer(targetQueueId);
      const targetName =
        get().players[targetQueueId]?.display_name ||
        get().players[targetQueueId]?.name ||
        "speaker";
      get().toast(`Transferred playback to ${targetName}`, "success");
    } catch (err) {
      get().toast(
        `Transfer failed: ${err instanceof Error ? err.message : String(err)}`,
        "error"
      );
    }
  },

  playQueueIndex: async (queueId, indexOrItemId) => {
    try {
      await maClient.send("player_queues/play_index", {
        queue_id: queueId,
        index: indexOrItemId,
      });
    } catch (err) {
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
      set((st) => ({ queueItems: { ...st.queueItems, [queueId]: [] } }));
      get().toast("Queue cleared", "info");
    } catch (err) {
      get().toast(err instanceof Error ? err.message : "Could not clear queue", "error");
    }
  },

  enableLocalPlayerAndSelect: async () => {
    const clientId = await localSendspin.enableFromUserGesture();
    if (!clientId) {
      get().toast(
        localSendspin.getStatus().error || "Could not start browser audio player",
        "error"
      );
      return;
    }

    // Wait for Music Assistant to register the browser player (via WS event or players/get)
    const deadline = Date.now() + 6000;
    while (Date.now() < deadline) {
      const existing = get().players[clientId];
      if (existing && existing.available) {
        get().selectPlayer(clientId);
        get().toast("Playing on this browser", "success");
        return;
      }
      try {
        const fetched = await maClient.send<Player>("players/get", { player_id: clientId });
        if (fetched?.player_id && fetched.available) {
          set((st) => ({ players: { ...st.players, [fetched.player_id]: fetched } }));
          get().selectPlayer(clientId);
          get().toast("Playing on this browser", "success");
          return;
        }
      } catch {
        // Player not registered yet — keep waiting
      }
      await new Promise((r) => setTimeout(r, 300));
    }

    await get().refreshCoreState();
    if (get().players[clientId]) {
      get().selectPlayer(clientId);
      get().toast("Playing on this browser", "success");
    } else {
      get().toast("Browser audio connected, waiting for Music Assistant player", "info");
    }
  },

  disableLocalPlayer: () => {
    const localId = get().sendspin.clientId;
    localSendspin.disable();
    if (localId && get().activePlayerId === localId) {
      const fallback = pickInitialPlayer(
        Object.values(get().players).filter((p) => p.player_id !== localId),
        null
      );
      if (fallback) {
        get().selectPlayer(fallback);
      } else {
        set({ activePlayerId: null });
      }
    }
  },
}));
