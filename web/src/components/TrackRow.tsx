import React, { useState } from "react";
import {
  Heart,
  ListEnd,
  ListStart,
  MoreVertical,
  Music,
  Play,
  Radio,
} from "lucide-react";
import { resolveImageUrl } from "../api/maClient";
import type { MediaItem } from "../api/types";
import { useStore } from "../store/useStore";
import { artistNames, formatTime } from "../utils/format";
import { EqBars } from "./SpeakerPicker";

interface TrackRowProps {
  item: MediaItem;
  index?: number;
  isPlaying?: boolean;
  showArt?: boolean;
  compact?: boolean;
  onPlay?: () => void;
}

export const TrackRow: React.FC<TrackRowProps> = ({
  item,
  index,
  isPlaying = false,
  showArt = true,
  compact = false,
  onPlay,
}) => {
  const playMedia = useStore((s) => s.playMedia);
  const toggleFavorite = useStore((s) => s.toggleFavorite);
  const navigate = useStore((s) => s.navigate);
  const [menuOpen, setMenuOpen] = useState(false);

  const art = showArt ? resolveImageUrl(item, 128) : null;
  const artists = artistNames(item);

  const triggerPlay = () => {
    if (onPlay) onPlay();
    else void playMedia(item, "replace");
  };

  return (
    <div
      onClick={triggerPlay}
      className={`group relative flex cursor-pointer items-center gap-3 rounded-xl px-2.5 transition hover:bg-white/[0.08] ${
        compact ? "py-1.5" : "py-2"
      } ${isPlaying ? "bg-white/[0.06]" : ""}`}
    >
      {/* Track number or artwork */}
      {showArt ? (
        <div className="relative h-11 w-11 shrink-0 overflow-hidden rounded-lg bg-[#1c1c1c]">
          {art ? (
            <img
              src={art}
              alt=""
              loading="lazy"
              decoding="async"
              className="h-full w-full object-cover"
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center text-neutral-500">
              <Music className="h-4 w-4" />
            </div>
          )}
          <div
            className={`absolute inset-0 flex items-center justify-center bg-black/55 transition ${
              isPlaying ? "opacity-100" : "opacity-0 group-hover:opacity-100"
            }`}
          >
            {isPlaying ? (
              <EqBars />
            ) : (
              <Play className="h-4 w-4 translate-x-[0.5px] fill-white text-white" />
            )}
          </div>
        </div>
      ) : (
        <div className="flex w-7 shrink-0 items-center justify-center text-sm tabular-nums text-neutral-400">
          {isPlaying ? (
            <EqBars />
          ) : (
            <>
              <span className="group-hover:hidden">{(index ?? 0) + 1}</span>
              <Play className="hidden h-3.5 w-3.5 fill-white text-white group-hover:block" />
            </>
          )}
        </div>
      )}

      {/* Title & artist */}
      <div className="min-w-0 flex-1">
        <div
          className={`truncate text-[15px] font-medium ${
            isPlaying ? "text-[#ff4e6a]" : "text-white"
          }`}
        >
          {item.name}
          {item.version ? (
            <span className="ml-1.5 font-normal text-neutral-400">({item.version})</span>
          ) : null}
        </div>
        <div className="mt-0.5 flex items-center gap-1.5 truncate text-sm text-neutral-400">
          {item.artists && item.artists.length > 0 ? (
            <span
              onClick={(e) => {
                e.stopPropagation();
                const a = item.artists![0];
                navigate("detail", {
                  mediaType: "artist",
                  itemId: a.item_id,
                  provider: a.provider,
                });
              }}
              className="cursor-pointer truncate hover:text-white hover:underline"
            >
              {artists}
            </span>
          ) : (
            <span className="truncate">{artists || "Unknown artist"}</span>
          )}
          {item.album?.name && !compact && (
            <>
              <span className="text-neutral-600">•</span>
              <span
                onClick={(e) => {
                  e.stopPropagation();
                  navigate("detail", {
                    mediaType: "album",
                    itemId: item.album!.item_id,
                    provider: item.album!.provider,
                  });
                }}
                className="hidden cursor-pointer truncate hover:text-white hover:underline md:inline"
              >
                {item.album.name}
              </span>
            </>
          )}
        </div>
      </div>

      {/* Hover quick actions + duration */}
      <div className="flex shrink-0 items-center gap-1">
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            void toggleFavorite(item);
          }}
          className={`flex h-8 w-8 items-center justify-center rounded-full transition hover:bg-white/10 ${
            item.favorite
              ? "text-[#ff0033]"
              : "text-neutral-400 opacity-0 hover:text-white group-hover:opacity-100"
          }`}
          aria-label="Toggle favorite"
        >
          <Heart className={`h-4 w-4 ${item.favorite ? "fill-current" : ""}`} />
        </button>

        {typeof item.duration === "number" && item.duration > 0 && (
          <span className="hidden w-12 text-right text-sm tabular-nums text-neutral-400 sm:inline">
            {formatTime(item.duration)}
          </span>
        )}

        <div className="relative">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setMenuOpen((o) => !o);
            }}
            className="flex h-8 w-8 items-center justify-center rounded-full text-neutral-400 transition hover:bg-white/10 hover:text-white"
            aria-label="Track actions"
          >
            <MoreVertical className="h-4 w-4" />
          </button>

          {menuOpen && (
            <>
              <div
                className="fixed inset-0 z-30"
                onClick={(e) => {
                  e.stopPropagation();
                  setMenuOpen(false);
                }}
              />
              <div
                onClick={(e) => e.stopPropagation()}
                className="liquid-glass-popover absolute right-0 top-9 z-40 w-52 overflow-hidden rounded-2xl p-1.5"
              >
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    void playMedia(item, "next");
                  }}
                  className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-sm text-white/85 transition hover:bg-white/[0.12] hover:text-white"
                >
                  <ListStart className="h-4 w-4" /> Play next
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    void playMedia(item, "add");
                  }}
                  className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-sm text-white/85 transition hover:bg-white/[0.12] hover:text-white"
                >
                  <ListEnd className="h-4 w-4" /> Add to queue
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    void playMedia(item, "replace", true);
                  }}
                  className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-sm text-white/85 transition hover:bg-white/[0.12] hover:text-white"
                >
                  <Radio className="h-4 w-4" /> Start radio mix
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    void toggleFavorite(item);
                  }}
                  className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-sm text-white/85 transition hover:bg-white/[0.12] hover:text-white"
                >
                  <Heart className="h-4 w-4" />{" "}
                  {item.favorite ? "Remove from favorites" : "Add to favorites"}
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
