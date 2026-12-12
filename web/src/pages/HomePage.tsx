import React, { useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Plus, RefreshCw, Sparkles } from "lucide-react";
import type { MediaItem, RecommendationFolder } from "../api/types";
import { useStore } from "../store/useStore";
import { providerBadgeLabel } from "../utils/format";
import {
  isActivePlaybackPlaying,
  isPlaylistCurrentlyLoading,
  isPlaylistCurrentlyPlaying,
  isTrackCurrentlyLoading,
  matchesActiveTrack,
} from "../utils/playback";
import { MediaCard } from "../components/MediaCard";
import { ProviderIcon } from "../components/ProviderIcon";
import { TrackRow } from "../components/TrackRow";

const Shelf: React.FC<{
  title: string;
  items: MediaItem[];
  folderProvider?: string;
}> = ({ title, items, folderProvider }) => {
  const scrollerRef = useRef<HTMLDivElement>(null);
  const players = useStore((s) => s.players);
  const queues = useStore((s) => s.queues);
  const activePlayerId = useStore((s) => s.activePlayerId);
  const pendingPlay = useStore((s) => s.pendingPlay);
  const playingContext = useStore((s) => s.playingContext);
  const activePlayer = activePlayerId ? players[activePlayerId] : null;
  const activeQueue = activePlayerId ? queues[activePlayerId] : null;
  const activeIsPlaying = isActivePlaybackPlaying(activePlayer, activeQueue);

  const scrollBy = (dir: number) => {
    const el = scrollerRef.current;
    if (!el) return;
    el.scrollBy({ left: dir * Math.max(320, el.clientWidth * 0.75), behavior: "smooth" });
  };

  if (items.length === 0) return null;

  return (
    <section className="space-y-3.5">
      <div className="flex items-center justify-between gap-4">
        <h2 className="truncate text-2xl font-bold tracking-tight text-white sm:text-[28px]">
          {title}
        </h2>

        <div className="hidden shrink-0 items-center gap-1.5 sm:flex">
          <button
            type="button"
            onClick={() => scrollBy(-1)}
            className="liquid-glass-orb flex h-8 w-8 items-center justify-center rounded-full text-white/75 transition hover:text-white active:scale-95"
            aria-label={`Scroll ${title} left`}
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => scrollBy(1)}
            className="liquid-glass-orb flex h-8 w-8 items-center justify-center rounded-full text-white/75 transition hover:text-white active:scale-95"
            aria-label={`Scroll ${title} right`}
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </div>

      <div
        ref={scrollerRef}
        className="no-scrollbar -mx-4 flex gap-4 overflow-x-auto px-4 pb-1 sm:-mx-0 sm:px-0"
      >
        {items.map((item, idx) => {
          const isPl = item.media_type === "playlist";
          const isTr = item.media_type === "track";
          const cardLoading = isPl
            ? isPlaylistCurrentlyLoading(item, pendingPlay, activePlayerId)
            : isTr
              ? isTrackCurrentlyLoading(item, pendingPlay, activePlayerId)
              : false;
          const cardPlaying = !cardLoading
            ? isPl
              ? isPlaylistCurrentlyPlaying(
                  item,
                  playingContext,
                  activePlayerId,
                  activePlayer,
                  activeQueue
                )
              : isTr
                ? activeIsPlaying && matchesActiveTrack(item, activePlayer, activeQueue)
                : false
            : false;
          return (
            <MediaCard
              key={`${item.uri}-${idx}`}
              item={item}
              isLoading={cardLoading}
              isPlaying={cardPlaying}
              fallbackProvider={folderProvider}
            />
          );
        })}
      </div>
    </section>
  );
};

export const HomePage: React.FC = () => {
  const recommendations = useStore((s) => s.recommendations);
  const loading = useStore((s) => s.recommendationsLoading);
  const refreshRecommendations = useStore((s) => s.refreshRecommendations);
  const providers = useStore((s) => s.providers);
  const players = useStore((s) => s.players);
  const queues = useStore((s) => s.queues);
  const activePlayerId = useStore((s) => s.activePlayerId);
  const pendingPlay = useStore((s) => s.pendingPlay);
  const navigate = useStore((s) => s.navigate);

  const [selectedChip, setSelectedChip] = useState<string>("all");

  const musicProviders = useMemo(
    () =>
      providers.filter(
        (p) => p.type === "music" && p.domain !== "builtin" && p.domain !== "ambient_sounds"
      ),
    [providers]
  );

  const chips = useMemo(() => {
    const base: Array<{ id: string; label: string; domain?: string }> = [
      { id: "all", label: "All" },
    ];
    for (const p of musicProviders) {
      base.push({ id: p.instance_id, label: providerBadgeLabel(p.domain), domain: p.domain });
    }
    base.push(
      { id: "type:track", label: "Songs" },
      { id: "type:album", label: "Albums" },
      { id: "type:playlist", label: "Playlists" }
    );
    return base;
  }, [musicProviders]);

  const filteredFolders = useMemo(() => {
    if (selectedChip === "all") return recommendations;
    if (selectedChip.startsWith("type:")) {
      const targetType = selectedChip.slice(5);
      return recommendations
        .map((f) => ({
          ...f,
          items: f.items.filter((i) => i.media_type === targetType),
        }))
        .filter((f) => f.items.length > 0);
    }
    return recommendations
      .map((f) => {
        if (f.provider === selectedChip) return f;
        const matching = f.items.filter(
          (i) =>
            i.provider === selectedChip ||
            i.provider_mappings?.some((m) => m.provider_instance === selectedChip)
        );
        return { ...f, items: matching };
      })
      .filter((f) => f.items.length > 0);
  }, [recommendations, selectedChip]);

  // YT Music signature 4-row Quick Picks grid built from top track items
  const quickPickEntries = useMemo(() => {
    const seen = new Set<string>();
    const entries: Array<{ track: MediaItem; folderProvider: string }> = [];
    for (const folder of filteredFolders) {
      for (const item of folder.items) {
        if (item.media_type === "track" && !seen.has(item.uri)) {
          seen.add(item.uri);
          entries.push({ track: item, folderProvider: folder.provider });
          if (entries.length >= 20) return entries;
        }
      }
    }
    return entries;
  }, [filteredFolders]);

  const quickPicks = useMemo(
    () => quickPickEntries.map((e) => e.track),
    [quickPickEntries]
  );

  const activePlayer = activePlayerId ? players[activePlayerId] : null;
  const activeQueue = activePlayerId ? queues[activePlayerId] : null;
  const activeIsPlaying = isActivePlaybackPlaying(activePlayer, activeQueue);
  const playMedia = useStore((s) => s.playMedia);

  return (
    <div className="px-page-safe pt-top-bar pb-mobile-dock min-h-full">
      <div className="w-full max-w-[1920px] space-y-8">
        {/* Unified Liquid Glass horizontal filter pills */}
        <div className="flex items-center justify-between gap-3">
          <div className="no-scrollbar flex items-center gap-2 overflow-x-auto py-0.5">
            {chips.map((c) => {
              const active = selectedChip === c.id;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setSelectedChip(c.id)}
                  className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-4 py-1.5 text-sm font-medium transition ${
                    active
                      ? "bg-white text-black shadow-md"
                      : "liquid-glass-chip text-white/80 hover:text-white"
                  }`}
                >
                  {c.domain && <ProviderIcon domain={c.domain} className="h-3.5 w-3.5" />}
                  {c.label}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => void refreshRecommendations(true)}
            disabled={loading}
            className="liquid-glass-orb hidden h-9 w-9 shrink-0 items-center justify-center rounded-full text-white/75 transition hover:text-white active:scale-95 sm:flex"
            title="Refresh home feed"
            aria-label="Refresh home feed"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
          </button>
        </div>

        {/* Loading skeletons */}
        {loading && recommendations.length === 0 && (
          <div className="space-y-8">
            {[1, 2].map((row) => (
              <div key={row} className="space-y-3">
                <div className="h-7 w-44 animate-pulse rounded-lg bg-white/10" />
                <div className="flex gap-4 overflow-hidden">
                  {[1, 2, 3, 4, 5, 6].map((c) => (
                    <div key={c} className="w-44 shrink-0 space-y-2.5">
                      <div className="aspect-square animate-pulse rounded-xl bg-white/[0.08]" />
                      <div className="h-4 w-32 animate-pulse rounded bg-white/[0.08]" />
                      <div className="h-3 w-20 animate-pulse rounded bg-white/[0.05]" />
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Empty / fresh Music Assistant onboarding */}
        {!loading && recommendations.length === 0 && (
          <div className="liquid-glass-card mx-auto max-w-lg rounded-[26px] p-8 text-center">
            <Sparkles className="mx-auto h-10 w-10 text-neutral-300" />
            <h2 className="mt-4 text-xl font-bold text-white">Welcome to TuneMA</h2>
            <p className="mt-2 text-sm text-neutral-400">
              Connect a music source (YouTube Music, Spotify, Jellyfin, SMB share, or Subsonic)
              to fill your home feed with personalized mixes and albums.
            </p>
            <button
              type="button"
              onClick={() => navigate("providers")}
              className="mt-5 inline-flex items-center gap-2 rounded-full bg-white px-5 py-2.5 text-sm font-semibold text-black hover:bg-neutral-200"
            >
              <Plus className="h-4 w-4" /> Set up music providers
            </button>
          </div>
        )}

        {/* Quick Picks (4-row YT Music grid) */}
        {quickPicks.length >= 4 && (
          <section className="space-y-3.5">
            <h2 className="text-2xl font-bold tracking-tight text-white sm:text-[28px]">
              Quick picks
            </h2>

            <div className="no-scrollbar -mx-4 flex gap-4 overflow-x-auto px-1.5 pb-1 sm:-mx-2.5 sm:px-0">
              {Array.from({ length: Math.ceil(quickPickEntries.length / 4) }).map((_, colIdx) => (
                <div
                  key={colIdx}
                  className="w-[84vw] max-w-[440px] shrink-0 space-y-1 sm:w-[360px] 2xl:w-[396px] 2xl:min-w-[380px] 2xl:flex-1"
                >
                  {quickPickEntries.slice(colIdx * 4, colIdx * 4 + 4).map(({ track, folderProvider }) => {
                    const trackLoading = isTrackCurrentlyLoading(
                      track,
                      pendingPlay,
                      activePlayerId
                    );
                    const trackPlaying =
                      !trackLoading &&
                      activeIsPlaying &&
                      matchesActiveTrack(track, activePlayer, activeQueue);
                    return (
                      <TrackRow
                        key={track.uri}
                        item={track}
                        compact
                        fallbackProvider={folderProvider}
                        isLoading={trackLoading}
                        isPlaying={trackPlaying}
                        onPlay={() => void playMedia(track, "replace", false, quickPicks)}
                      />
                    );
                  })}
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Dynamic Recommendation Shelves */}
        {filteredFolders.map((folder: RecommendationFolder) => (
          <Shelf
            key={`${folder.provider}-${folder.item_id}`}
            title={folder.name}
            items={folder.items}
            folderProvider={folder.provider}
          />
        ))}
      </div>
    </div>
  );
};
