import React, { useState } from "react";
import {
  Heart,
  ListEnd,
  ListPlus,
  ListStart,
  Loader2,
  MoreVertical,
  Music,
  Play,
  Radio,
  Trash2,
} from "lucide-react";
import { resolveImageUrl } from "../api/maClient";
import type { MediaItem } from "../api/types";
import { useStore } from "../store/useStore";
import { artistNames, formatTime } from "../utils/format";
import { isItemFavorite } from "../utils/playlists";
import { PortalMenu, type PortalAnchor } from "./PortalMenu";
import { ProviderIcons, getMediaProviderDomains } from "./ProviderIcon";
import { EqBars } from "./SpeakerPicker";

interface TrackRowProps {
  item: MediaItem;
  index?: number;
  isPlaying?: boolean;
  isLoading?: boolean;
  showArt?: boolean;
  compact?: boolean;
  fallbackProvider?: string | null;
  onPlay?: () => void;
  onRemoveFromPlaylist?: () => void;
}

export const TrackRow: React.FC<TrackRowProps> = ({
  item,
  index,
  isPlaying = false,
  isLoading = false,
  showArt = true,
  compact = false,
  fallbackProvider,
  onPlay,
  onRemoveFromPlaylist,
}) => {
  const playMedia = useStore((s) => s.playMedia);
  const toggleFavorite = useStore((s) => s.toggleFavorite);
  const navigate = useStore((s) => s.navigate);
  const favoriteOverrides = useStore((s) => s.favoriteOverrides);
  const setPlaylistModal = useStore((s) => s.setPlaylistModal);
  const [menuAnchor, setMenuAnchor] = useState<PortalAnchor | null>(null);

  const art = showArt ? resolveImageUrl(item, 128) : null;
  const artists = artistNames(item);
  const fav = isItemFavorite(item, favoriteOverrides);
  const providerDomains = getMediaProviderDomains(item, { fallbackProvider });

  const triggerPlay = () => {
    if (onPlay) onPlay();
    else void playMedia(item, "replace");
  };

  const activeRow = isPlaying || isLoading;

  return (
    <div
      onClick={triggerPlay}
      className={`group relative flex cursor-pointer items-center gap-3 rounded-xl px-2.5 transition hover:bg-white/[0.08] ${
        compact ? "py-1.5" : "py-2"
      } ${activeRow ? "bg-white/[0.07]" : ""}`}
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
              activeRow ? "opacity-100" : "opacity-0 group-hover:opacity-100"
            }`}
          >
            {isLoading ? (
              <Loader2 className="h-4 w-4 animate-spin text-white" aria-label="Loading track" />
            ) : isPlaying ? (
              <EqBars />
            ) : (
              <Play className="h-4 w-4 translate-x-[0.5px] fill-white text-white" />
            )}
          </div>
        </div>
      ) : (
        <div className="flex w-7 shrink-0 items-center justify-center text-sm tabular-nums text-neutral-400">
          {isLoading ? (
            <Loader2 className="h-4 w-4 animate-spin text-white" aria-label="Loading track" />
          ) : isPlaying ? (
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
            activeRow ? "text-[#ff4e6a]" : "text-white"
          }`}
        >
          {item.name}
          {item.version ? (
            <span className="ml-1.5 font-normal text-neutral-400">({item.version})</span>
          ) : null}
        </div>
        <div className="mt-0.5 flex items-center gap-1.5 truncate text-sm text-neutral-400">
          <ProviderIcons domains={providerDomains} className="h-3.5 w-3.5" />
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
            fav
              ? "text-[#ff0033]"
              : "text-neutral-400 opacity-0 hover:text-white group-hover:opacity-100 [@media(hover:none)]:opacity-100"
          }`}
          aria-label="Toggle favorite"
        >
          <Heart className={`h-4 w-4 ${fav ? "fill-current" : ""}`} />
        </button>

        {typeof item.duration === "number" && item.duration > 0 && (
          <span className="hidden w-12 text-right text-sm tabular-nums text-neutral-400 sm:inline">
            {formatTime(item.duration)}
          </span>
        )}

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            const rect = e.currentTarget.getBoundingClientRect();
            setMenuAnchor((prev) =>
              prev ? null : { kind: "rect", rect, preferredSide: "bottom-right" }
            );
          }}
          className="flex h-8 w-8 items-center justify-center rounded-full text-neutral-400 transition hover:bg-white/10 hover:text-white"
          aria-label="Track actions"
        >
          <MoreVertical className="h-4 w-4" />
        </button>
      </div>

      <PortalMenu
        anchor={menuAnchor}
        onClose={() => setMenuAnchor(null)}
        widthClass="w-56"
        ariaLabel="Track actions"
      >
        <button
          type="button"
          onClick={() => {
            setMenuAnchor(null);
            void playMedia(item, "next");
          }}
          className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-sm text-white/85 transition hover:bg-white/[0.12] hover:text-white"
        >
          <ListStart className="h-4 w-4 shrink-0" /> Play next
        </button>
        <button
          type="button"
          onClick={() => {
            setMenuAnchor(null);
            void playMedia(item, "add");
          }}
          className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-sm text-white/85 transition hover:bg-white/[0.12] hover:text-white"
        >
          <ListEnd className="h-4 w-4 shrink-0" /> Add to queue
        </button>
        <button
          type="button"
          onClick={() => {
            setMenuAnchor(null);
            void playMedia(item, "replace", true);
          }}
          className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-sm text-white/85 transition hover:bg-white/[0.12] hover:text-white"
        >
          <Radio className="h-4 w-4 shrink-0" /> Start radio mix
        </button>
        <div className="my-1.5 h-px bg-white/[0.1]" />
        <button
          type="button"
          onClick={() => {
            setMenuAnchor(null);
            setPlaylistModal({ kind: "addTrack", track: item });
          }}
          className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-sm text-white/85 transition hover:bg-white/[0.12] hover:text-white"
        >
          <ListPlus className="h-4 w-4 shrink-0" /> Add to playlist
        </button>
        <button
          type="button"
          onClick={() => {
            setMenuAnchor(null);
            void toggleFavorite(item);
          }}
          className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-sm text-white/85 transition hover:bg-white/[0.12] hover:text-white"
        >
          <Heart className={`h-4 w-4 shrink-0 ${fav ? "fill-[#ff1744] text-[#ff1744]" : ""}`} />{" "}
          {fav ? "Remove from favorites" : "Add to favorites"}
        </button>
        {onRemoveFromPlaylist && (
          <>
            <div className="my-1.5 h-px bg-white/[0.1]" />
            <button
              type="button"
              onClick={() => {
                setMenuAnchor(null);
                onRemoveFromPlaylist();
              }}
              className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-sm text-red-300 transition hover:bg-red-500/20 hover:text-red-100"
            >
              <Trash2 className="h-4 w-4 shrink-0" /> Remove from playlist
            </button>
          </>
        )}
      </PortalMenu>
    </div>
  );
};
