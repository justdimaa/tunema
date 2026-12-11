import React from "react";
import { Disc3, Music, Play, Radio, User } from "lucide-react";
import { resolveImageUrl } from "../api/maClient";
import type { MediaItem } from "../api/types";
import { useStore } from "../store/useStore";
import { mediaSubtitle, providerBadgeLabel } from "../utils/format";

interface MediaCardProps {
  item: MediaItem;
  size?: "sm" | "md";
}

export const MediaCard: React.FC<MediaCardProps> = ({ item, size = "md" }) => {
  const playMedia = useStore((s) => s.playMedia);
  const navigate = useStore((s) => s.navigate);

  const img = resolveImageUrl(item, 384);
  const isArtist = item.media_type === "artist";
  const widthClass = size === "sm" ? "w-36 sm:w-40" : "w-40 sm:w-44 md:w-48";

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
      void playMedia(item, "play");
    }
  };

  const handlePlay = (e: React.MouseEvent) => {
    e.stopPropagation();
    void playMedia(item, "play");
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
      className={`group shrink-0 cursor-pointer select-none ${widthClass}`}
    >
      <div
        className={`relative aspect-square w-full overflow-hidden bg-[#181818] shadow-lg transition duration-200 ${
          isArtist ? "rounded-full" : "rounded-xl"
        }`}
      >
        {img ? (
          <img
            src={img}
            alt={item.name}
            loading="lazy"
            decoding="async"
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
        <button
          type="button"
          onClick={handlePlay}
          aria-label={`Play ${item.name}`}
          className={`absolute flex h-11 w-11 items-center justify-center rounded-full bg-white text-black shadow-xl transition duration-200 hover:scale-105 active:scale-95 ${
            isArtist
              ? "left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 opacity-0 group-hover:opacity-100"
              : "bottom-2.5 right-2.5 translate-y-1 opacity-0 group-hover:translate-y-0 group-hover:opacity-100"
          }`}
        >
          <Play className="h-5 w-5 translate-x-[1px] fill-current" />
        </button>

        {/* Subtle provider chip on hover */}
        {!isArtist && item.provider && item.provider !== "library" && (
          <span className="pointer-events-none absolute left-2 top-2 rounded-md bg-black/65 px-1.5 py-0.5 text-[10px] font-medium text-neutral-200 opacity-0 backdrop-blur-md transition group-hover:opacity-100">
            {providerBadgeLabel(item.provider)}
          </span>
        )}
      </div>

      <div className={`mt-2.5 ${isArtist ? "text-center" : ""}`}>
        <div className="line-clamp-1 text-sm font-medium text-white group-hover:underline">
          {item.name}
        </div>
        <div className="mt-0.5 line-clamp-1 text-xs text-neutral-400">
          {mediaSubtitle(item)}
        </div>
      </div>
    </div>
  );
};
