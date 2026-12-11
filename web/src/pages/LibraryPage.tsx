import React, { useEffect, useMemo, useRef, useState } from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import { AlertCircle, Heart, Library, Loader2, Search, Settings2, X } from "lucide-react";
import { maClient } from "../api/maClient";
import type { MediaItem } from "../api/types";
import { useStore } from "../store/useStore";
import { MediaCard } from "../components/MediaCard";
import { TrackRow } from "../components/TrackRow";

type LibSubTab = "playlists" | "tracks" | "albums" | "artists";

export const LibraryPage: React.FC = () => {
  const providers = useStore((s) => s.providers);
  const manifests = useStore((s) => s.manifests);
  const players = useStore((s) => s.players);
  const activePlayerId = useStore((s) => s.activePlayerId);
  const navigate = useStore((s) => s.navigate);
  const playMedia = useStore((s) => s.playMedia);

  const [subTab, setSubTab] = useState<LibSubTab>("playlists");
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [filterText, setFilterText] = useState("");
  const [items, setItems] = useState<MediaItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [dismissedJfHint, setDismissedJfHint] = useState(false);

  const scrollParentRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);

    const cmd = `music/${subTab}/library_items`;
    maClient
      .send<MediaItem[]>(cmd, {
        favorite: favoritesOnly ? true : null,
        search: filterText.trim() || null,
        limit: 500,
        offset: 0,
      })
      .then((res) => {
        if (!cancelled) setItems(Array.isArray(res) ? res : []);
      })
      .catch(() => {
        if (!cancelled) setItems([]);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [subTab, favoritesOnly, filterText]);

  const hasUnmaintainedJellyfin = useMemo(
    () =>
      providers.some(
        (p) => p.domain === "jellyfin" && manifests.jellyfin?.stage === "unmaintained"
      ),
    [providers, manifests]
  );

  const hasJellyfinTracks = useMemo(
    () =>
      items.some((i) =>
        i.provider_mappings?.some((m) => m.provider_domain === "jellyfin")
      ),
    [items]
  );

  const activePlayer = activePlayerId ? players[activePlayerId] : null;
  const activeUri = activePlayer?.current_media?.uri ?? null;
  const activeIsPlaying = activePlayer?.playback_state === "playing";

  const rowVirtualizer = useVirtualizer({
    count: subTab === "tracks" ? items.length : 0,
    getScrollElement: () => scrollParentRef.current,
    estimateSize: () => 60,
    overscan: 12,
  });

  return (
    <div className="px-page-safe pt-top-bar h-full lg:pb-6">
      <div className="flex h-full w-full max-w-[1920px] flex-col">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Library className="h-7 w-7 text-white" />
          <h1 className="text-2xl font-bold tracking-tight text-white sm:text-3xl">Library</h1>
        </div>

        <div className="flex items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400" />
            <input
              type="text"
              value={filterText}
              onChange={(e) => setFilterText(e.target.value)}
              placeholder={`Filter ${subTab}`}
              className="w-48 rounded-full border border-white/10 bg-white/[0.06] py-2 pl-9 pr-3.5 text-sm text-white placeholder-neutral-400 outline-none focus:border-white/30 sm:w-60"
            />
          </div>

          <button
            type="button"
            onClick={() => setFavoritesOnly((f) => !f)}
            className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-sm font-medium transition ${
              favoritesOnly
                ? "bg-[#ff0033] text-white"
                : "border border-white/10 bg-white/[0.06] text-neutral-300 hover:bg-white/12"
            }`}
          >
            <Heart className={`h-4 w-4 ${favoritesOnly ? "fill-current" : ""}`} />
            Favorites
          </button>
        </div>
      </div>

      {/* Sub-tabs */}
      <div className="mt-4 flex items-center gap-2 border-b border-white/[0.08] pb-3">
        {(
          [
            { id: "playlists", label: "Playlists" },
            { id: "tracks", label: "Songs" },
            { id: "albums", label: "Albums" },
            { id: "artists", label: "Artists" },
          ] as const
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setSubTab(t.id)}
            className={`rounded-lg px-3.5 py-1.5 text-sm font-medium transition ${
              subTab === t.id
                ? "bg-white text-black"
                : "bg-white/[0.06] text-neutral-300 hover:bg-white/12 hover:text-white"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Helpful native notice for MA's unmaintained Jellyfin Tracks sync quirk */}
      {subTab === "tracks" &&
        hasUnmaintainedJellyfin &&
        !hasJellyfinTracks &&
        !loading &&
        !dismissedJfHint && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-500/20 bg-amber-500/[0.07] px-4 py-3 text-sm text-amber-200">
            <div className="flex flex-1 items-start gap-2.5">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
              <span>
                Music Assistant&apos;s Jellyfin connector does not populate the flat{" "}
                <strong>Songs</strong> view. Your Jellyfin library is available under{" "}
                <strong>Albums</strong>, <strong>Artists</strong>, and <strong>Search</strong>, or
                you can add a Filesystem/SMB or OpenSubsonic provider for full track sync.
              </span>
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                onClick={() => navigate("providers")}
                className="inline-flex items-center gap-1.5 rounded-full bg-amber-400/20 px-3.5 py-1.5 text-sm font-medium text-amber-100 hover:bg-amber-400/30"
              >
                <Settings2 className="h-4 w-4" /> Providers
              </button>
              <button
                type="button"
                onClick={() => setDismissedJfHint(true)}
                className="flex h-8 w-8 items-center justify-center rounded-full text-amber-300/70 hover:bg-amber-400/20 hover:text-amber-100"
                aria-label="Dismiss notice"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}

      {/* Body */}
      <div ref={scrollParentRef} className="pb-mobile-dock mt-4 min-h-0 flex-1 overflow-y-auto lg:pb-0">
        {loading ? (
          <div className="flex items-center justify-center py-16 text-neutral-400">
            <Loader2 className="h-6 w-6 animate-spin" />
          </div>
        ) : items.length === 0 ? (
          <div className="py-16 text-center text-sm text-neutral-400">
            No {subTab} found{filterText ? ` matching "${filterText}"` : ""}.
          </div>
        ) : subTab === "tracks" ? (
          <div
            style={{
              height: `${rowVirtualizer.getTotalSize()}px`,
              position: "relative",
              width: "100%",
            }}
          >
            {rowVirtualizer.getVirtualItems().map((vRow) => {
              const track = items[vRow.index];
              return (
                <div
                  key={track.uri}
                  style={{
                    position: "absolute",
                    top: 0,
                    left: 0,
                    width: "100%",
                    transform: `translateY(${vRow.start}px)`,
                  }}
                >
                  <TrackRow
                    item={track}
                    isPlaying={activeIsPlaying && activeUri === track.uri}
                    onPlay={() =>
                      void playMedia(items.slice(vRow.index, vRow.index + 100), "replace")
                    }
                  />
                </div>
              );
            })}
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-x-4 gap-y-6 pb-8 sm:grid-cols-[repeat(auto-fill,minmax(172px,1fr))] 2xl:gap-x-5">
            {items.map((item) => (
              <MediaCard key={item.uri} item={item} fluid />
            ))}
          </div>
        )}
      </div>
      </div>
    </div>
  );
};
