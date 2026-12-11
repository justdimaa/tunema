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
import { EqBars } from "./SpeakerPicker";
import { VolumeSlider } from "./VolumeSlider";

export const PlayerBar: React.FC = () => {
  const players = useStore((s) => s.players);
  const queues = useStore((s) => s.queues);
  const activePlayerId = useStore((s) => s.activePlayerId);
  const nowPlayingOpen = useStore((s) => s.nowPlayingOpen);
  const setNowPlayingOpen = useStore((s) => s.setNowPlayingOpen);
  const setSpeakerPickerOpen = useStore((s) => s.setSpeakerPickerOpen);
  const togglePlayPause = useStore((s) => s.togglePlayPause);
  const nextTrack = useStore((s) => s.nextTrack);
  const previousTrack = useStore((s) => s.previousTrack);
  const seekTo = useStore((s) => s.seekTo);
  const toggleShuffle = useStore((s) => s.toggleShuffle);
  const cycleRepeat = useStore((s) => s.cycleRepeat);
  const toggleFavorite = useStore((s) => s.toggleFavorite);
  const sendspin = useStore((s) => s.sendspin);

  const [nowSec, setNowSec] = useState(() => Date.now() / 1000);
  const [seekPreview, setSeekPreview] = useState<number | null>(null);

  const player = activePlayerId ? players[activePlayerId] : null;
  const queue = activePlayerId ? queues[activePlayerId] : null;
  const isPlaying = (queue?.state || player?.playback_state) === "playing";

  useEffect(() => {
    if (!isPlaying) return;
    const id = setInterval(() => setNowSec(Date.now() / 1000), 500);
    return () => clearInterval(id);
  }, [isPlaying]);

  const isLocal = Boolean(sendspin.clientId && activePlayerId === sendspin.clientId);
  const hasPlayableTarget = Boolean(player || isLocal);
  const speakerLabel = formatPlayerLabel(player, isLocal);

  const currentItem = queue?.current_item?.media_item;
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
      <footer className="relative z-30 hidden h-[74px] shrink-0 border-t border-white/[0.08] bg-[#161616]/95 backdrop-blur-xl lg:flex lg:flex-col">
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
              aria-label={isPlaying ? "Pause" : "Play"}
            >
              {isPlaying ? (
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
              <div className="truncate text-sm text-neutral-400">{artist}</div>
            </div>
            {currentItem && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  void toggleFavorite(currentItem);
                }}
                className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full transition hover:bg-white/10 ${
                  currentItem.favorite ? "text-[#ff0033]" : "text-neutral-400 hover:text-white"
                }`}
                aria-label="Favorite"
              >
                <Heart className={`h-4 w-4 ${currentItem.favorite ? "fill-current" : ""}`} />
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
              onClick={() => setSpeakerPickerOpen(true)}
              className="ml-1 inline-flex max-w-[200px] items-center gap-2 rounded-full border border-white/12 bg-white/[0.07] px-3.5 py-1.5 text-sm font-medium text-white transition hover:border-white/25 hover:bg-white/[0.14]"
              title="Switch speaker"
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

      {/* Mobile sticky mini-player (sits directly above mobile bottom nav) */}
      <div className="pl-safe pr-safe relative z-20 shrink-0 lg:hidden">
        <div className="mx-2 mb-1.5 overflow-hidden rounded-2xl border border-white/10 bg-[#1a1a1a]/95 shadow-2xl backdrop-blur-xl">
          <div
            onClick={() => setNowPlayingOpen(true)}
            className="flex cursor-pointer items-center gap-3 px-3 py-2"
          >
            <div className="relative h-11 w-11 shrink-0 overflow-hidden rounded-lg bg-[#262626]">
              {art ? (
                <img src={art} alt="" className="h-full w-full object-cover" />
              ) : (
                <div className="flex h-full w-full items-center justify-center text-neutral-500">
                  <Music className="h-4 w-4" />
                </div>
              )}
            </div>
            <div className="min-w-0 flex-1">
              <div className="truncate text-[15px] font-medium text-white">{title}</div>
              <div className="flex items-center gap-1.5 truncate text-sm text-neutral-400">
                <span className="truncate">{artist}</span>
                {hasPlayableTarget && artist !== speakerLabel && (
                  <>
                    <span className="text-neutral-600">·</span>
                    <span className="shrink-0 text-neutral-300">{speakerLabel}</span>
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
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-neutral-300 active:bg-white/10"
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
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white text-black active:scale-95 disabled:opacity-40"
              aria-label={isPlaying ? "Pause" : "Play"}
            >
              {isPlaying ? (
                <Pause className="h-4 w-4 fill-current" />
              ) : (
                <Play className="h-4 w-4 translate-x-[0.5px] fill-current" />
              )}
            </button>
          </div>

          {/* Hairline bottom progress bar */}
          <div className="h-[2px] w-full bg-white/10">
            <div
              className="h-full bg-gradient-to-r from-[#ff1744] via-[#e5197c] to-[#9b3bff]"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>
      </div>
    </>
  );
};
