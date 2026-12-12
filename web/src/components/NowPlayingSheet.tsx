import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ChevronDown,
  Heart,
  Laptop,
  ListMusic,
  ListPlus,
  Loader2,
  Mic2,
  Music,
  Pause,
  Play,
  Radio,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
  Speaker,
  Trash2,
  X,
} from "lucide-react";
import { maClient, resolveImageUrl } from "../api/maClient";
import type { MediaItem } from "../api/types";
import { useStore } from "../store/useStore";
import {
  computeElapsed,
  formatPlayerLabel,
  formatTime,
  paletteGradient,
  parseLrc,
  playerCapabilities,
} from "../utils/format";
import { isTrackCurrentlyLoading, matchesActiveTrack } from "../utils/playback";
import { isItemFavorite } from "../utils/playlists";
import {
  ProviderIcons,
  getActivePlaybackProviderDomains,
  getMediaProviderDomains,
} from "./ProviderIcon";
import { EqBars } from "./SpeakerPicker";
import { TrackRow } from "./TrackRow";
import { VolumeSlider } from "./VolumeSlider";

export const NowPlayingSheet: React.FC = () => {
  const open = useStore((s) => s.nowPlayingOpen);
  const setOpen = useStore((s) => s.setNowPlayingOpen);
  const tab = useStore((s) => s.nowPlayingTab);
  const setTab = useStore((s) => s.setNowPlayingTab);
  const players = useStore((s) => s.players);
  const queues = useStore((s) => s.queues);
  const queueItemsMap = useStore((s) => s.queueItems);
  const activePlayerId = useStore((s) => s.activePlayerId);
  const setSpeakerPickerOpen = useStore((s) => s.setSpeakerPickerOpen);
  const togglePlayPause = useStore((s) => s.togglePlayPause);
  const nextTrack = useStore((s) => s.nextTrack);
  const previousTrack = useStore((s) => s.previousTrack);
  const seekTo = useStore((s) => s.seekTo);
  const toggleShuffle = useStore((s) => s.toggleShuffle);
  const cycleRepeat = useStore((s) => s.cycleRepeat);
  const toggleAutoplay = useStore((s) => s.toggleAutoplay);
  const toggleFavorite = useStore((s) => s.toggleFavorite);
  const playQueueIndex = useStore((s) => s.playQueueIndex);
  const removeQueueItem = useStore((s) => s.removeQueueItem);
  const clearQueue = useStore((s) => s.clearQueue);
  const playMedia = useStore((s) => s.playMedia);
  const lyricsCache = useStore((s) => s.lyricsCache);
  const loadLyrics = useStore((s) => s.loadLyrics);
  const sendspin = useStore((s) => s.sendspin);
  const pendingPlay = useStore((s) => s.pendingPlay);
  const favoriteOverrides = useStore((s) => s.favoriteOverrides);
  const setPlaylistModal = useStore((s) => s.setPlaylistModal);
  const playlists = useStore((s) => s.playlists);

  const [nowSec, setNowSec] = useState(() => Date.now() / 1000);
  const [related, setRelated] = useState<MediaItem[]>([]);
  const [relatedLoading, setRelatedLoading] = useState(false);
  const activeLyricRef = useRef<HTMLDivElement>(null);

  const player = activePlayerId ? players[activePlayerId] : null;
  const queue = activePlayerId ? queues[activePlayerId] : null;
  const items = activePlayerId ? queueItemsMap[activePlayerId] || [] : [];
  const isPlaying = (queue?.state || player?.playback_state) === "playing";
  const isLocal = Boolean(sendspin.clientId && activePlayerId === sendspin.clientId);
  const speakerLabel = formatPlayerLabel(player, isLocal);
  const currentTrack = queue?.current_item?.media_item;
  const currentUri = currentTrack?.uri || player?.current_media?.uri || null;

  useEffect(() => {
    if (!open || !isPlaying) return;
    const id = setInterval(() => setNowSec(Date.now() / 1000), 300);
    return () => clearInterval(id);
  }, [open, isPlaying]);

  useEffect(() => {
    if (open && tab === "lyrics" && currentTrack) {
      void loadLyrics(currentTrack);
    }
  }, [open, tab, currentTrack, loadLyrics]);

  useEffect(() => {
    if (!open || tab !== "related" || !currentTrack) return;
    let cancelled = false;
    setRelatedLoading(true);
    maClient
      .send<MediaItem[]>("music/tracks/similar_tracks", {
        item_id: currentTrack.item_id,
        provider_instance_id_or_domain: currentTrack.provider,
      })
      .then((res) => {
        if (!cancelled) setRelated(Array.isArray(res) ? res : []);
      })
      .catch(() => {
        if (!cancelled) setRelated([]);
      })
      .finally(() => {
        if (!cancelled) setRelatedLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, tab, currentTrack]);

  const elapsed = computeElapsed(player, queue, nowSec);
  const duration = queue?.current_item?.duration || player?.current_media?.duration || 0;
  const progressPct = duration > 0 ? Math.min(100, (elapsed / duration) * 100) : 0;
  const caps = playerCapabilities(player, queue);

  const lyricsEntry = currentUri ? lyricsCache[currentUri] : undefined;
  const lrcLines = useMemo(() => parseLrc(lyricsEntry?.lrc), [lyricsEntry?.lrc]);
  const activeLyricIdx = useMemo(() => {
    if (lrcLines.length === 0) return -1;
    let idx = -1;
    for (let i = 0; i < lrcLines.length; i++) {
      if (lrcLines[i].time <= elapsed + 0.3) idx = i;
      else break;
    }
    return idx;
  }, [lrcLines, elapsed]);

  useEffect(() => {
    activeLyricRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [activeLyricIdx]);

  if (!open) return null;

  const art =
    resolveImageUrl(player?.current_media?.image_url, 640) ||
    resolveImageUrl(queue?.current_item?.image, 640) ||
    resolveImageUrl(currentTrack, 640);
  const title = player?.current_media?.title || queue?.current_item?.name || "Nothing playing";
  const artist =
    player?.current_media?.artist ||
    currentTrack?.artists?.map((a) => a.name).join(", ") ||
    "";
  const hasActiveMedia = Boolean(player?.current_media?.title || queue?.current_item);
  const currentProviderDomains = hasActiveMedia
    ? getActivePlaybackProviderDomains(player, queue, playlists)
    : [];

  const handleSeek = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!caps.canSeek || duration <= 0) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    void seekTo(ratio * duration);
  };

  return (
    <div
      className="fixed inset-0 z-40 flex flex-col bg-[#030303] lg:bottom-[74px]"
      style={{ backgroundImage: paletteGradient(player?.current_media?.palette) }}
    >
      {/* Top bar */}
      <div className="flex shrink-0 items-center justify-between pb-3 pl-[calc(1rem+var(--safe-left))] pr-[calc(1rem+var(--safe-right))] pt-[calc(0.75rem+var(--safe-top))] lg:pl-8 lg:pr-8 lg:pt-4">
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="liquid-glass-orb flex h-10 w-10 items-center justify-center rounded-full text-white/85 transition hover:text-white active:scale-95"
          aria-label="Close Now Playing"
        >
          <ChevronDown className="h-5 w-5" />
        </button>

        <button
          type="button"
          onClick={() => setSpeakerPickerOpen(true)}
          className="liquid-glass-chip inline-flex items-center gap-2 rounded-full px-4 py-1.5 text-sm font-medium text-white transition lg:hidden"
        >
          {isPlaying ? (
            <EqBars className="h-3" />
          ) : isLocal ? (
            <Laptop className="h-4 w-4" />
          ) : (
            <Speaker className="h-4 w-4" />
          )}
          <span className="max-w-[190px] truncate">{speakerLabel}</span>
        </button>

        <div className="w-10" />
      </div>

      {/* Main split body */}
      <div className="mx-auto flex min-h-0 w-full max-w-6xl flex-1 flex-col gap-6 overflow-y-auto pb-[calc(1.5rem+var(--safe-bottom))] pl-[calc(1.25rem+var(--safe-left))] pr-[calc(1.25rem+var(--safe-right))] lg:grid lg:grid-cols-[1.05fr_0.95fr] lg:items-center lg:gap-12 lg:overflow-hidden lg:pb-6 lg:pl-10 lg:pr-10">
        {/* Left: Artwork + Mobile Controls */}
        <div className="flex flex-col items-center">
          <div className="aspect-square w-full max-w-[340px] overflow-hidden rounded-2xl bg-[#181818] shadow-[0_24px_80px_rgba(0,0,0,0.65)] lg:max-w-[430px]">
            {art ? (
              <img src={art} alt={title} className="h-full w-full object-cover" />
            ) : (
              <div className="flex h-full w-full items-center justify-center text-neutral-600">
                <Music className="h-20 w-20" />
              </div>
            )}
          </div>

          <div className="mt-5 flex w-full max-w-[430px] items-center justify-between gap-3">
            <div className="min-w-0">
              <h1 className="truncate text-xl font-bold text-white lg:text-2xl">{title}</h1>
              <div className="mt-1 flex items-center gap-1.5 truncate text-sm text-neutral-300">
                <ProviderIcons domains={currentProviderDomains} className="h-4 w-4" />
                <span className="truncate">{artist}</span>
              </div>
            </div>
            {currentTrack && (
              <div className="flex shrink-0 items-center gap-1">
                <button
                  type="button"
                  onClick={() => setPlaylistModal({ kind: "addTrack", track: currentTrack })}
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-neutral-300 transition hover:bg-white/10 hover:text-white"
                  aria-label="Add to playlist"
                  title="Add to playlist"
                >
                  <ListPlus className="h-5 w-5" />
                </button>
                <button
                  type="button"
                  onClick={() => void toggleFavorite(currentTrack)}
                  className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full transition hover:bg-white/10 ${
                    isItemFavorite(currentTrack, favoriteOverrides)
                      ? "text-[#ff0033]"
                      : "text-neutral-300"
                  }`}
                  aria-label="Favorite"
                >
                  <Heart
                    className={`h-5 w-5 ${
                      isItemFavorite(currentTrack, favoriteOverrides) ? "fill-current" : ""
                    }`}
                  />
                </button>
              </div>
            )}
          </div>

          {/* Mobile & full scrubbable progress + transport + volume */}
          <div className="mt-4 w-full max-w-[430px] lg:hidden">
            <div
              onClick={handleSeek}
              className={`py-2 ${caps.canSeek ? "cursor-pointer" : ""}`}
            >
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/20">
                <div
                  className="h-full rounded-full bg-white"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
              <div className="mt-1.5 flex justify-between text-xs tabular-nums text-neutral-400">
                <span>{formatTime(elapsed)}</span>
                <span>{formatTime(duration)}</span>
              </div>
            </div>

            <div className="mt-2 flex items-center justify-between px-2">
              {caps.canShuffle ? (
                <button
                  type="button"
                  onClick={() => void toggleShuffle()}
                  className={`flex h-10 w-10 items-center justify-center rounded-full ${
                    queue?.shuffle_enabled ? "text-white" : "text-neutral-500"
                  }`}
                  aria-label="Shuffle"
                >
                  <Shuffle className="h-5 w-5" />
                </button>
              ) : (
                <div className="w-10" />
              )}

              <button
                type="button"
                onClick={() => void previousTrack()}
                className="flex h-12 w-12 items-center justify-center rounded-full text-white active:bg-white/10"
                aria-label="Previous"
              >
                <SkipBack className="h-7 w-7 fill-current" />
              </button>

              <button
                type="button"
                onClick={() => void togglePlayPause()}
                className="flex h-16 w-16 items-center justify-center rounded-full bg-white text-black shadow-xl active:scale-95"
                aria-label={isPlaying ? "Pause" : "Play"}
              >
                {isPlaying ? (
                  <Pause className="h-7 w-7 fill-current" />
                ) : (
                  <Play className="h-7 w-7 translate-x-[1px] fill-current" />
                )}
              </button>

              <button
                type="button"
                onClick={() => void nextTrack()}
                className="flex h-12 w-12 items-center justify-center rounded-full text-white active:bg-white/10"
                aria-label="Next"
              >
                <SkipForward className="h-7 w-7 fill-current" />
              </button>

              {caps.canRepeat ? (
                <button
                  type="button"
                  onClick={() => void cycleRepeat()}
                  className={`flex h-10 w-10 items-center justify-center rounded-full ${
                    queue?.repeat_mode && queue.repeat_mode !== "off"
                      ? "text-white"
                      : "text-neutral-500"
                  }`}
                  aria-label="Repeat"
                >
                  {queue?.repeat_mode === "one" ? (
                    <Repeat1 className="h-5 w-5" />
                  ) : (
                    <Repeat className="h-5 w-5" />
                  )}
                </button>
              ) : (
                <div className="w-10" />
              )}
            </div>

            {player && caps.canVolume && (
              <div className="liquid-glass-card mt-4 rounded-[20px] px-3 py-2">
                <VolumeSlider player={player} variant="pill" />
              </div>
            )}
          </div>
        </div>

        {/* Right: Tabbed Up Next / Lyrics / Related */}
        <div className="liquid-glass-panel flex min-h-[340px] flex-col overflow-hidden rounded-[26px] lg:h-full lg:max-h-[76dvh]">
          <div className="p-2.5">
            <div className="grid grid-cols-3 gap-1 rounded-full bg-white/[0.06] p-1">
              {(
                [
                  { id: "upnext", label: "Up Next", icon: ListMusic },
                  { id: "lyrics", label: "Lyrics", icon: Mic2 },
                  { id: "related", label: "Related", icon: Radio },
                ] as const
              ).map(({ id, label, icon: Icon }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setTab(id)}
                  className={`flex items-center justify-center gap-2 rounded-full py-2 text-sm font-medium transition ${
                    tab === id
                      ? "liquid-glass-nav-active text-white"
                      : "text-white/60 hover:text-white/90"
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  {label}
                </button>
              ))}
            </div>
          </div>
          <div className="mx-4 h-px shrink-0 bg-gradient-to-r from-transparent via-white/[0.12] to-transparent" />

          <div className="flex-1 overflow-y-auto p-3">
            {tab === "upnext" && (
              <div>
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2 px-2">
                  <span className="text-sm text-neutral-400">
                    {items.length} {items.length === 1 ? "track" : "tracks"} in queue
                  </span>
                  <div className="flex items-center gap-3">
                    {activePlayerId && (
                      <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-neutral-300 select-none">
                        <span>Autoplay</span>
                        <button
                          type="button"
                          role="switch"
                          aria-checked={Boolean(
                            queue?.autoplay_enabled ?? queue?.dont_stop_the_music_enabled
                          )}
                          onClick={() => void toggleAutoplay()}
                          className={`relative h-5 w-9 rounded-full transition ${
                            (queue?.autoplay_enabled ?? queue?.dont_stop_the_music_enabled)
                              ? "bg-white"
                              : "bg-white/20"
                          }`}
                        >
                          <span
                            className={`absolute left-0.5 top-0.5 h-4 w-4 rounded-full transition-transform ${
                              (queue?.autoplay_enabled ?? queue?.dont_stop_the_music_enabled)
                                ? "translate-x-4 bg-black"
                                : "translate-x-0 bg-white"
                            }`}
                          />
                        </button>
                      </label>
                    )}
                    {activePlayerId && items.length > 0 && (
                      <button
                        type="button"
                        onClick={() => void clearQueue(activePlayerId)}
                        className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-sm text-neutral-400 hover:bg-white/10 hover:text-white"
                      >
                        <Trash2 className="h-3.5 w-3.5" /> Clear
                      </button>
                    )}
                  </div>
                </div>

                {items.length === 0 ? (
                  <div className="py-12 text-center text-sm text-neutral-400">
                    Queue is empty. Pick any song to start listening.
                  </div>
                ) : (
                  <div className="space-y-0.5">
                    {items.map((qi, idx) => {
                      const qiLoading = isTrackCurrentlyLoading(
                        qi.media_item,
                        pendingPlay,
                        activePlayerId
                      );
                      const active =
                        queue?.current_item?.queue_item_id === qi.queue_item_id ||
                        queue?.current_index === idx;
                      const thumb =
                        resolveImageUrl(qi.image, 128) ||
                        resolveImageUrl(qi.media_item, 128);
                      return (
                        <div
                          key={qi.queue_item_id}
                          onClick={() =>
                            activePlayerId && void playQueueIndex(activePlayerId, qi.queue_item_id)
                          }
                          className={`group flex cursor-pointer items-center gap-3 rounded-xl px-2.5 py-2 transition hover:bg-white/[0.08] ${
                            active || qiLoading ? "bg-white/[0.1]" : ""
                          }`}
                        >
                          <div className="relative h-10 w-10 shrink-0 overflow-hidden rounded-lg bg-[#202020]">
                            {thumb ? (
                              <img src={thumb} alt="" className="h-full w-full object-cover" />
                            ) : (
                              <div className="flex h-full w-full items-center justify-center text-neutral-500">
                                <Music className="h-4 w-4" />
                              </div>
                            )}
                            {(qiLoading || (active && isPlaying)) && (
                              <div className="absolute inset-0 flex items-center justify-center bg-black/50">
                                {qiLoading ? (
                                  <Loader2 className="h-4 w-4 animate-spin text-white" />
                                ) : (
                                  <EqBars />
                                )}
                              </div>
                            )}
                          </div>
                          <div className="min-w-0 flex-1">
                            <div
                              className={`truncate text-[15px] font-medium ${
                                active || qiLoading ? "text-[#ff4e6a]" : "text-white"
                              }`}
                            >
                              {qi.media_item?.name || qi.name}
                            </div>
                            <div className="mt-0.5 flex items-center gap-1.5 truncate text-sm text-neutral-400">
                              <ProviderIcons
                                domains={getMediaProviderDomains(qi.media_item)}
                                className="h-3.5 w-3.5"
                              />
                              <span className="truncate">
                                {qi.media_item?.artists?.map((a) => a.name).join(", ") || ""}
                              </span>
                            </div>
                          </div>
                          {(() => {
                            const rowDur = qi.duration || (active ? duration : 0);
                            return rowDur > 0 ? (
                              <span className="text-sm tabular-nums text-neutral-400">
                                {formatTime(rowDur)}
                              </span>
                            ) : null;
                          })()}
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              if (activePlayerId) {
                                void removeQueueItem(activePlayerId, qi.queue_item_id);
                              }
                            }}
                            className="flex h-7 w-7 items-center justify-center rounded-full text-neutral-500 opacity-0 transition hover:bg-white/10 hover:text-white group-hover:opacity-100"
                            aria-label="Remove from queue"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {tab === "lyrics" && (
              <div className="px-3 py-4">
                {lyricsEntry?.loading ? (
                  <div className="py-12 text-center text-sm text-neutral-400">
                    Fetching synced lyrics…
                  </div>
                ) : lrcLines.length > 0 ? (
                  <div className="space-y-4 py-4">
                    {lrcLines.map((line, i) => {
                      const active = i === activeLyricIdx;
                      return (
                        <div
                          key={`${line.time}-${i}`}
                          ref={active ? activeLyricRef : undefined}
                          onClick={() => caps.canSeek && void seekTo(line.time)}
                          className={`text-lg font-semibold leading-snug transition-all duration-300 ${
                            caps.canSeek ? "cursor-pointer" : ""
                          } ${
                            active
                              ? "scale-[1.01] text-white"
                              : i < activeLyricIdx
                                ? "text-neutral-500"
                                : "text-neutral-400/75 hover:text-neutral-200"
                          }`}
                        >
                          {line.text}
                        </div>
                      );
                    })}
                  </div>
                ) : lyricsEntry?.plain ? (
                  <div className="whitespace-pre-line text-base leading-relaxed text-neutral-200">
                    {lyricsEntry.plain}
                  </div>
                ) : (
                  <div className="py-12 text-center text-sm text-neutral-400">
                    No lyrics available for this track.
                  </div>
                )}
              </div>
            )}

            {tab === "related" && (
              <div>
                {relatedLoading ? (
                  <div className="py-12 text-center text-sm text-neutral-400">
                    Finding similar tracks…
                  </div>
                ) : related.length > 0 ? (
                  <div className="space-y-0.5">
                    {related.map((item) => {
                      const trackLoading = isTrackCurrentlyLoading(
                        item,
                        pendingPlay,
                        activePlayerId
                      );
                      const trackPlaying =
                        !trackLoading && isPlaying && matchesActiveTrack(item, player, queue);
                      return (
                        <TrackRow
                          key={item.uri}
                          item={item}
                          compact
                          isLoading={trackLoading}
                          isPlaying={trackPlaying}
                          onPlay={() => void playMedia(item, "replace", false, related)}
                        />
                      );
                    })}
                  </div>
                ) : (
                  <div className="space-y-3 py-12 text-center">
                    <p className="text-sm text-neutral-400">
                      No similar tracks returned for this song yet.
                    </p>
                    {currentTrack && (
                      <button
                        type="button"
                        onClick={() => void playMedia(currentTrack, "replace", true)}
                        className="rounded-full bg-white px-5 py-2 text-sm font-medium text-black hover:bg-neutral-200"
                      >
                        Start Radio Mix from this track
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
