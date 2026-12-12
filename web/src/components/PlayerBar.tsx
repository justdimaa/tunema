import React, { useEffect, useState } from "react";
import {
  ChevronDown,
  ChevronUp,
  Heart,
  Laptop,
  Loader2,
  Music,
  Pause,
  Play,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
  Speaker,
} from "lucide-react";
import { resolveImageUrl } from "../api/maClient";
import { useStore } from "../store/useStore";
import { computeElapsed, formatPlayerLabel, formatTime, playerCapabilities } from "../utils/format";
import { isItemFavorite } from "../utils/playlists";
import { ProviderIcons, getActivePlaybackProviderDomains } from "./ProviderIcon";
import { EqBars } from "./SpeakerPicker";
import { VolumeSlider } from "./VolumeSlider";

interface PlayerBarProps {
  variant?: "all" | "desktop" | "mobile";
}

export const PlayerBar: React.FC<PlayerBarProps> = ({ variant = "all" }) => {
  const players = useStore((s) => s.players);
  const queues = useStore((s) => s.queues);
  const activePlayerId = useStore((s) => s.activePlayerId);
  const nowPlayingOpen = useStore((s) => s.nowPlayingOpen);
  const setNowPlayingOpen = useStore((s) => s.setNowPlayingOpen);
  const speakerPickerOpen = useStore((s) => s.speakerPickerOpen);
  const setSpeakerPickerOpen = useStore((s) => s.setSpeakerPickerOpen);
  const togglePlayPause = useStore((s) => s.togglePlayPause);
  const nextTrack = useStore((s) => s.nextTrack);
  const previousTrack = useStore((s) => s.previousTrack);
  const seekTo = useStore((s) => s.seekTo);
  const toggleShuffle = useStore((s) => s.toggleShuffle);
  const cycleRepeat = useStore((s) => s.cycleRepeat);
  const toggleFavorite = useStore((s) => s.toggleFavorite);
  const favoriteOverrides = useStore((s) => s.favoriteOverrides);
  const pendingPlay = useStore((s) => s.pendingPlay);
  const sendspin = useStore((s) => s.sendspin);
  const playlists = useStore((s) => s.playlists);

  const [nowSec, setNowSec] = useState(() => Date.now() / 1000);
  const [seekPreview, setSeekPreview] = useState<number | null>(null);

  const player = activePlayerId ? players[activePlayerId] : null;
  const queue = activePlayerId ? queues[activePlayerId] : null;
  const isPlaying = (queue?.state || player?.playback_state) === "playing";
  const isStartingPlayback = Boolean(
    activePlayerId && pendingPlay?.playerId === activePlayerId
  );

  useEffect(() => {
    if (!isPlaying) return;
    const id = setInterval(() => setNowSec(Date.now() / 1000), 500);
    return () => clearInterval(id);
  }, [isPlaying]);

  const isLocal = Boolean(sendspin.clientId && activePlayerId === sendspin.clientId);
  const hasPlayableTarget = Boolean(player || isLocal);
  const speakerLabel = formatPlayerLabel(player, isLocal);

  const currentItem = queue?.current_item?.media_item;
  const hasActiveMedia = Boolean(player?.current_media?.title || queue?.current_item);
  const currentProviderDomains = hasActiveMedia
    ? getActivePlaybackProviderDomains(player, queue, playlists)
    : [];
  const title =
    player?.current_media?.title || queue?.current_item?.name || "Nothing playing";
  const artist =
    player?.current_media?.artist ||
    currentItem?.artists?.map((a) => a.name).join(", ") ||
    (hasPlayableTarget ? "Select a track to play" : "Select a track or speaker");
  const art =
    resolveImageUrl(player?.current_media?.image_url, 128) ||
    resolveImageUrl(queue?.current_item?.image, 128) ||
    resolveImageUrl(currentItem, 128);

  const duration =
    queue?.current_item?.duration || player?.current_media?.duration || 0;
  const elapsed = seekPreview ?? computeElapsed(player, queue, nowSec);
  const progressPct = duration > 0 ? Math.min(100, (elapsed / duration) * 100) : 0;
  const caps = playerCapabilities(player, queue);

  const handleSeekClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!caps.canSeek || duration <= 0) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const target = ratio * duration;
    setSeekPreview(target);
    void seekTo(target).finally(() => setSeekPreview(null));
  };

  return (
    <>
      {/* Desktop YT Music bottom player bar */}
      {variant !== "mobile" && (
      <footer className="liquid-glass-desktop-player relative z-30 hidden h-[74px] shrink-0 lg:flex lg:flex-col">
        {/* Full-width hairline YT Music progress bar along top edge */}
        <div
          onClick={handleSeekClick}
          className={`group relative -mt-[2px] h-[5px] w-full ${
            caps.canSeek && duration > 0 ? "cursor-pointer" : "cursor-default"
          }`}
        >
          <div className="absolute inset-x-0 top-[2px] h-[2px] bg-white/15 transition-all group-hover:h-[4px]">
            <div
              className="h-full bg-gradient-to-r from-[#ff1744] via-[#e5197c] to-[#9b3bff] transition-[width] duration-300"
              style={{ width: `${progressPct}%` }}
            />
          </div>
          {caps.canSeek && duration > 0 && (
            <div
              className="pointer-events-none absolute top-[3px] h-3 w-3 -translate-x-1/2 -translate-y-1/2 scale-0 rounded-full bg-[#e5197c] shadow transition-transform group-hover:scale-100"
              style={{ left: `${progressPct}%` }}
            />
          )}
        </div>

        <div className="flex flex-1 items-center justify-between gap-4 px-4">
          {/* Left: Transport + Time */}
          <div className="flex w-[260px] shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={() => void previousTrack()}
              disabled={!hasPlayableTarget}
              className="flex h-9 w-9 items-center justify-center rounded-full text-neutral-200 transition hover:bg-white/10 disabled:opacity-35"
              aria-label="Previous"
            >
              <SkipBack className="h-5 w-5 fill-current" />
            </button>
            <button
              type="button"
              onClick={() => void togglePlayPause()}
              disabled={!hasPlayableTarget}
              className="flex h-11 w-11 items-center justify-center rounded-full text-white transition hover:bg-white/10 active:scale-95 disabled:opacity-35"
              aria-label={isStartingPlayback ? "Loading playback" : isPlaying ? "Pause" : "Play"}
            >
              {isStartingPlayback ? (
                <Loader2 className="h-5 w-5 animate-spin text-white" />
              ) : isPlaying ? (
                <Pause className="h-6 w-6 fill-current" />
              ) : (
                <Play className="h-6 w-6 translate-x-[1px] fill-current" />
              )}
            </button>
            <button
              type="button"
              onClick={() => void nextTrack()}
              disabled={!hasPlayableTarget}
              className="flex h-9 w-9 items-center justify-center rounded-full text-neutral-200 transition hover:bg-white/10 disabled:opacity-35"
              aria-label="Next"
            >
              <SkipForward className="h-5 w-5 fill-current" />
            </button>
            <span className="ml-2 text-sm tabular-nums text-neutral-400">
              {duration > 0 ? `${formatTime(elapsed)} / ${formatTime(duration)}` : ""}
            </span>
          </div>

          {/* Center: Track info */}
          <div
            onClick={() => setNowPlayingOpen(!nowPlayingOpen)}
            className="flex min-w-0 max-w-md flex-1 cursor-pointer items-center justify-center gap-3 rounded-xl px-2 py-1 transition hover:bg-white/[0.05]"
          >
            <div className="relative h-11 w-11 shrink-0 overflow-hidden rounded-lg bg-[#242424]">
              {art ? (
                <img src={art} alt="" className="h-full w-full object-cover" />
              ) : (
                <div className="flex h-full w-full items-center justify-center text-neutral-500">
                  <Music className="h-5 w-5" />
                </div>
              )}
            </div>
            <div className="min-w-0 flex-1">
              <div className="truncate text-[15px] font-medium text-white">{title}</div>
              <div className="mt-0.5 flex items-center gap-1.5 truncate text-sm text-neutral-400">
                <ProviderIcons domains={currentProviderDomains} className="h-3.5 w-3.5" />
                <span className="truncate">{artist}</span>
              </div>
            </div>
            {currentItem && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  void toggleFavorite(currentItem);
                }}
                className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full transition hover:bg-white/10 ${
                  isItemFavorite(currentItem, favoriteOverrides)
                    ? "text-[#ff0033]"
                    : "text-neutral-400 hover:text-white"
                }`}
                aria-label="Favorite"
              >
                <Heart
                  className={`h-4 w-4 ${
                    isItemFavorite(currentItem, favoriteOverrides) ? "fill-current" : ""
                  }`}
                />
              </button>
            )}
          </div>

          {/* Right: Volume + Shuffle/Repeat + Speaker Pill + Expand */}
          <div className="flex shrink-0 items-center justify-end gap-1.5">
            {player && caps.canVolume && <VolumeSlider player={player} compact />}

            {caps.canRepeat && (
              <button
                type="button"
                onClick={() => void cycleRepeat()}
                className={`flex h-8 w-8 items-center justify-center rounded-full transition hover:bg-white/10 ${
                  queue?.repeat_mode && queue.repeat_mode !== "off"
                    ? "text-white"
                    : "text-neutral-500 hover:text-neutral-200"
                }`}
                title={`Repeat: ${queue?.repeat_mode || "off"}`}
                aria-label="Repeat"
              >
                {queue?.repeat_mode === "one" ? (
                  <Repeat1 className="h-4 w-4" />
                ) : (
                  <Repeat className="h-4 w-4" />
                )}
              </button>
            )}

            {caps.canShuffle && (
              <button
                type="button"
                onClick={() => void toggleShuffle()}
                className={`flex h-8 w-8 items-center justify-center rounded-full transition hover:bg-white/10 ${
                  queue?.shuffle_enabled
                    ? "text-white"
                    : "text-neutral-500 hover:text-neutral-200"
                }`}
                title="Shuffle"
                aria-label="Shuffle"
              >
                <Shuffle className="h-4 w-4" />
              </button>
            )}

            {/* Speaker Output Pill */}
            <button
              type="button"
              onClick={() => setSpeakerPickerOpen(!speakerPickerOpen)}
              aria-expanded={speakerPickerOpen}
              className={`ml-1 inline-flex max-w-[200px] items-center gap-2 rounded-full border px-3.5 py-1.5 text-sm font-medium text-white transition ${
                speakerPickerOpen
                  ? "border-white/35 bg-white/[0.18] shadow-[0_0_20px_rgba(255,255,255,0.12)]"
                  : "border-white/12 bg-white/[0.07] hover:border-white/25 hover:bg-white/[0.14]"
              }`}
              title={speakerPickerOpen ? "Close speakers" : "Switch speaker"}
            >
              {isPlaying ? (
                <EqBars className="h-3" />
              ) : isLocal && sendspin.connecting && !sendspin.connected ? (
                <Loader2 className="h-4 w-4 shrink-0 animate-spin text-neutral-300" />
              ) : isLocal ? (
                <Laptop className="h-4 w-4 shrink-0 text-neutral-300" />
              ) : (
                <Speaker className="h-4 w-4 shrink-0 text-neutral-300" />
              )}
              <span className="truncate">{speakerLabel}</span>
            </button>

            <button
              type="button"
              onClick={() => setNowPlayingOpen(!nowPlayingOpen)}
              className="flex h-8 w-8 items-center justify-center rounded-full text-neutral-300 transition hover:bg-white/10 hover:text-white"
              aria-label={nowPlayingOpen ? "Collapse player" : "Expand player"}
              title={nowPlayingOpen ? "Collapse" : "Up Next & Lyrics"}
            >
              {nowPlayingOpen ? (
                <ChevronDown className="h-5 w-5" />
              ) : (
                <ChevronUp className="h-5 w-5" />
              )}
            </button>
          </div>
        </div>
      </footer>
      )}

      {/* Mobile floating liquid-glass mini-player (sits directly above pill navbar) */}
      {variant !== "desktop" && (
      <div className="liquid-glass-mini relative overflow-hidden rounded-[24px] lg:hidden">
        <div
          onClick={() => setNowPlayingOpen(true)}
          className="flex cursor-pointer items-center gap-3 p-2 pr-2.5"
        >
          <div className="relative h-10 w-10 shrink-0 overflow-hidden rounded-[16px] bg-[#262626] shadow-md">
            {art ? (
              <img src={art} alt="" className="h-full w-full object-cover" />
            ) : (
              <div className="flex h-full w-full items-center justify-center text-neutral-500">
                <Music className="h-4 w-4" />
              </div>
            )}
          </div>
          <div className="min-w-0 flex-1">
            <div className="truncate text-[14px] font-medium leading-tight text-white">{title}</div>
            <div className="mt-0.5 flex items-center gap-1.5 truncate text-[13px] leading-tight text-white/65">
              <ProviderIcons domains={currentProviderDomains} className="h-3.5 w-3.5" />
              <span className="truncate">{artist}</span>
              {hasPlayableTarget && artist !== speakerLabel && (
                <>
                  <span className="text-white/35">·</span>
                  <span className="shrink-0 text-white/80">{speakerLabel}</span>
                </>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setSpeakerPickerOpen(true);
            }}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-white/80 transition hover:bg-white/10 active:bg-white/15"
            aria-label="Switch speaker"
          >
            {isLocal ? <Laptop className="h-4 w-4" /> : <Speaker className="h-4 w-4" />}
          </button>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              void togglePlayPause();
            }}
            disabled={!hasPlayableTarget}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white text-black shadow-md transition active:scale-95 disabled:opacity-40"
            aria-label={isStartingPlayback ? "Loading playback" : isPlaying ? "Pause" : "Play"}
          >
            {isStartingPlayback ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : isPlaying ? (
              <Pause className="h-4 w-4 fill-current" />
            ) : (
              <Play className="h-4 w-4 translate-x-[0.5px] fill-current" />
            )}
          </button>
        </div>

        {/* Hairline bottom progress bar inset clear of rounded corners */}
        <div className="mx-5 mb-[1px] h-[2px] overflow-hidden rounded-full bg-white/12">
          <div
            className="h-full rounded-full bg-gradient-to-r from-[#ff1744] via-[#e5197c] to-[#9b3bff]"
            style={{ width: `${progressPct}%` }}
          />
        </div>
      </div>
      )}
    </>
  );
};
