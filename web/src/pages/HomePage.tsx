import React, { useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Plus, RefreshCw, Sparkles } from "lucide-react";
import type { MediaItem, RecommendationFolder } from "../api/types";
import { useStore } from "../store/useStore";
import { paletteGradient, providerBadgeLabel } from "../utils/format";
import { MediaCard } from "../components/MediaCard";
import { TrackRow } from "../components/TrackRow";

const Shelf: React.FC<{
  title: string;
  subtitle?: string;
  items: MediaItem[];
}> = ({ title, subtitle, items }) => {
  const scrollerRef = useRef<HTMLDivElement>(null);

  const scrollBy = (dir: number) => {
    const el = scrollerRef.current;
    if (!el) return;
    el.scrollBy({ left: dir * Math.max(320, el.clientWidth * 0.75), behavior: "smooth" });
  };

  if (items.length === 0) return null;

  return (
    <section className="space-y-3">
      <div className="flex items-end justify-between gap-4">
        <div className="min-w-0">
          {subtitle && (
            <div className="text-[11px] font-medium uppercase tracking-wider text-neutral-400">
              {subtitle}
            </div>
          )}
          <h2 className="truncate text-xl font-bold tracking-tight text-white sm:text-2xl">
            {title}
          </h2>
        </div>

        <div className="hidden shrink-0 items-center gap-1.5 sm:flex">
          <button
            type="button"
            onClick={() => scrollBy(-1)}
            className="flex h-8 w-8 items-center justify-center rounded-full border border-white/12 bg-white/[0.04] text-neutral-300 transition hover:bg-white/15 hover:text-white"
            aria-label={`Scroll ${title} left`}
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => scrollBy(1)}
            className="flex h-8 w-8 items-center justify-center rounded-full border border-white/12 bg-white/[0.04] text-neutral-300 transition hover:bg-white/15 hover:text-white"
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
        {items.map((item, idx) => (
          <MediaCard key={`${item.uri}-${idx}`} item={item} />
        ))}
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
  const activePlayerId = useStore((s) => s.activePlayerId);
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
    const base: Array<{ id: string; label: string }> = [{ id: "all", label: "All" }];
    for (const p of musicProviders) {
      base.push({ id: p.instance_id, label: providerBadgeLabel(p.domain) });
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
  const quickPicks = useMemo(() => {
    const seen = new Set<string>();
    const tracks: MediaItem[] = [];
    for (const folder of filteredFolders) {
      for (const item of folder.items) {
        if (item.media_type === "track" && !seen.has(item.uri)) {
          seen.add(item.uri);
          tracks.push(item);
          if (tracks.length >= 16) return tracks;
        }
      }
    }
    return tracks;
  }, [filteredFolders]);

  const activePlayer = activePlayerId ? players[activePlayerId] : null;
  const activeUri = activePlayer?.current_media?.uri;
  const activeIsPlaying = activePlayer?.playback_state === "playing";

  return (
    <div
      className="min-h-full px-4 pb-10 pt-4 sm:px-8 sm:pt-6"
      style={{ backgroundImage: paletteGradient(activePlayer?.current_media?.palette) }}
    >
      <div className="mx-auto max-w-[1440px] space-y-8">
        {/* YT Music horizontal filter chips */}
        <div className="flex items-center justify-between gap-3">
          <div className="no-scrollbar flex items-center gap-2 overflow-x-auto py-0.5">
            {chips.map((c) => {
              const active = selectedChip === c.id;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setSelectedChip(c.id)}
                  className={`shrink-0 rounded-lg px-3.5 py-1.5 text-sm font-medium transition ${
                    active
                      ? "bg-white text-black"
                      : "border border-white/10 bg-white/[0.07] text-neutral-200 hover:bg-white/[0.14]"
                  }`}
                >
                  {c.label}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => void refreshRecommendations(true)}
            disabled={loading}
            className="hidden h-9 w-9 shrink-0 items-center justify-center rounded-full text-neutral-400 transition hover:bg-white/10 hover:text-white sm:flex"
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
          <div className="mx-auto max-w-lg rounded-3xl border border-white/10 bg-white/[0.03] p-8 text-center">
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
          <section className="space-y-3">
            <div>
              <div className="text-[11px] font-medium uppercase tracking-wider text-neutral-400">
                Start listening from a track
              </div>
              <h2 className="text-xl font-bold tracking-tight text-white sm:text-2xl">
                Quick picks
              </h2>
            </div>

            <div className="no-scrollbar -mx-4 flex gap-4 overflow-x-auto px-4 pb-1 sm:-mx-0 sm:px-0">
              {Array.from({ length: Math.ceil(quickPicks.length / 4) }).map((_, colIdx) => (
                <div
                  key={colIdx}
                  className="w-[84vw] max-w-[380px] shrink-0 space-y-1 sm:w-[340px]"
                >
                  {quickPicks.slice(colIdx * 4, colIdx * 4 + 4).map((track) => (
                    <TrackRow
                      key={track.uri}
                      item={track}
                      compact
                      isPlaying={activeIsPlaying && activeUri === track.uri}
                    />
                  ))}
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
            subtitle={
              folder.provider && folder.provider !== "recommendations"
                ? providerBadgeLabel(folder.provider)
                : undefined
            }
            items={folder.items}
          />
        ))}
      </div>
    </div>
  );
};
