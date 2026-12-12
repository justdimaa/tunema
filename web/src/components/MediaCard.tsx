import React, { useEffect, useState } from "react";
import { Disc3, Loader2, MoreVertical, Music, Pause, Pin, Play, Radio, User } from "lucide-react";
import { resolveImageUrl } from "../api/maClient";
import type { MediaItem } from "../api/types";
import { useStore } from "../store/useStore";
import { mediaSubtitle } from "../utils/format";
import type { PortalAnchor } from "./PortalMenu";
import { ProviderIcons, getMediaProviderDomains } from "./ProviderIcon";
import { EqBars } from "./SpeakerPicker";

interface MediaCardProps {
  item: MediaItem;
  size?: "sm" | "md";
  fluid?: boolean;
  pinned?: boolean;
  isPlaying?: boolean;
  isLoading?: boolean;
  providerDomain?: string | null;
  fallbackProvider?: string | null;
  subtitleOverride?: string;
  onOpenMenu?: (anchor: PortalAnchor) => void;
}

export const MediaCard: React.FC<MediaCardProps> = ({
  item,
  size = "md",
  fluid = false,
  pinned = false,
  isPlaying = false,
  isLoading = false,
  providerDomain,
  fallbackProvider,
  subtitleOverride,
  onOpenMenu,
}) => {
  const playMedia = useStore((s) => s.playMedia);
  const togglePlayPause = useStore((s) => s.togglePlayPause);
  const navigate = useStore((s) => s.navigate);
  const storePlaylists = useStore((s) => s.playlists);

  const resolvedProviderDomains =
    providerDomain !== undefined
      ? providerDomain
        ? [providerDomain]
        : []
      : getMediaProviderDomains(item, {
          fallbackProvider,
          knownPlaylists: item.media_type === "playlist" ? storePlaylists : undefined,
        });

  const img = resolveImageUrl(item, 384);
  const [imgBroken, setImgBroken] = useState(false);
  useEffect(() => {
    setImgBroken(false);
  }, [img]);
  const isArtist = item.media_type === "artist";
  const widthClass = fluid
    ? "w-full"
    : size === "sm"
      ? "w-36 sm:w-40"
      : "w-40 sm:w-44 md:w-48 2xl:w-[208px]";

  const handleOpen = () => {
    if (
      item.media_type === "artist" ||
      item.media_type === "album" ||
      item.media_type === "playlist" ||
      item.media_type === "radio"
    ) {
      navigate("detail", {
        mediaType: item.media_type,
        itemId: item.item_id,
        provider: item.provider,
        fallbackItem: item,
      });
    } else {
      void playMedia(item, "replace");
    }
  };

  const handlePlay = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (isPlaying) {
      void togglePlayPause();
    } else {
      void playMedia(
        item,
        "replace",
        false,
        undefined,
        item.media_type === "playlist" ? { playlist: item } : undefined
      );
    }
  };

  const FallbackIcon =
    item.media_type === "artist"
      ? User
      : item.media_type === "album"
        ? Disc3
        : item.media_type === "radio"
          ? Radio
          : Music;

  return (
    <div
      onClick={handleOpen}
      onContextMenu={
        onOpenMenu
          ? (e) => {
              e.preventDefault();
              onOpenMenu({ kind: "point", x: e.clientX, y: e.clientY });
            }
          : undefined
      }
      className={`group shrink-0 cursor-pointer select-none ${widthClass}`}
    >
      <div
        className={`relative aspect-square w-full overflow-hidden bg-[#181818] shadow-lg transition duration-200 ${
          isArtist ? "rounded-full" : "rounded-xl"
        }`}
      >
        {img && !imgBroken ? (
          <img
            src={img}
            alt={item.name}
            loading="lazy"
            decoding="async"
            onError={() => setImgBroken(true)}
            className="h-full w-full object-cover transition duration-300 group-hover:scale-[1.04]"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-neutral-800 to-neutral-900 text-neutral-500">
            <FallbackIcon className="h-12 w-12" />
          </div>
        )}

        {/* Hover overlay + Play FAB */}
        <div
          className={`absolute inset-0 bg-black/0 transition group-hover:bg-black/35 ${
            isArtist ? "rounded-full" : "rounded-xl"
          }`}
        />
        {onOpenMenu && !isArtist && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              const rect = e.currentTarget.getBoundingClientRect();
              onOpenMenu({ kind: "rect", rect, preferredSide: "bottom-right" });
            }}
            aria-label={`Options for ${item.name}`}
            className="absolute right-2 top-2 flex h-8 w-8 items-center justify-center rounded-full bg-black/55 text-white/90 opacity-100 backdrop-blur-md transition hover:bg-black/80 hover:text-white lg:opacity-0 lg:group-hover:opacity-100 lg:group-focus-within:opacity-100 [@media(hover:none)]:opacity-100"
          >
            <MoreVertical className="h-4 w-4" />
          </button>
        )}
        <button
          type="button"
          onClick={handlePlay}
          aria-label={isPlaying ? `Pause ${item.name}` : `Play ${item.name}`}
          className={`absolute flex h-11 w-11 items-center justify-center rounded-full shadow-xl transition duration-200 hover:scale-105 active:scale-95 ${
            isPlaying && !isLoading
              ? "bg-black/75 text-white ring-1 ring-white/20 backdrop-blur-md"
              : "bg-white text-black"
          } ${
            isArtist
              ? `left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 ${
                  isPlaying || isLoading ? "opacity-100" : "opacity-0 group-hover:opacity-100"
                }`
              : `bottom-2.5 right-2.5 ${
                  isPlaying || isLoading
                    ? "translate-y-0 opacity-100"
                    : "translate-y-1 opacity-0 group-hover:translate-y-0 group-hover:opacity-100"
                }`
          }`}
        >
          {isLoading ? (
            <Loader2 className="h-5 w-5 animate-spin" />
          ) : isPlaying ? (
            <>
              <EqBars className="h-4 group-hover:hidden" />
              <Pause className="hidden h-5 w-5 fill-current group-hover:block" />
            </>
          ) : (
            <Play className="h-5 w-5 translate-x-[1px] fill-current" />
          )}
        </button>
      </div>

      <div className={`mt-2.5 ${isArtist ? "text-center" : ""}`}>
        <div
          className={`line-clamp-1 text-[15px] font-medium group-hover:underline ${
            isPlaying || isLoading ? "text-[#ff4e6a]" : "text-white"
          }`}
        >
          {item.name}
        </div>
        <div
          className={`mt-0.5 flex items-center gap-1.5 text-sm text-neutral-400 ${
            isArtist ? "justify-center" : ""
          }`}
        >
          {pinned && <Pin className="h-3 w-3 shrink-0 text-[#ff4e6a]" aria-label="Pinned" />}
          <ProviderIcons domains={resolvedProviderDomains} className="h-3.5 w-3.5" />
          <span className="line-clamp-1">{subtitleOverride ?? mediaSubtitle(item)}</span>
        </div>
      </div>
    </div>
  );
};
