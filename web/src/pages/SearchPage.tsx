import React, { useEffect, useState } from "react";
import { Loader2, Play, Radio, Search as SearchIcon } from "lucide-react";
import { maClient, resolveImageUrl } from "../api/maClient";
import type { MediaItem, SearchResults } from "../api/types";
import { useStore } from "../store/useStore";
import { mediaSubtitle } from "../utils/format";
import {
  isActivePlaybackPlaying,
  isPlaylistCurrentlyLoading,
  isPlaylistCurrentlyPlaying,
  isTrackCurrentlyLoading,
  matchesActiveTrack,
} from "../utils/playback";
import { MediaCard } from "../components/MediaCard";
import { ProviderIcons, getMediaProviderDomains } from "../components/ProviderIcon";
import { TrackRow } from "../components/TrackRow";

export const SearchPage: React.FC = () => {
  const query = useStore((s) => s.searchQuery);
  const setQuery = useStore((s) => s.setSearchQuery);
  const playMedia = useStore((s) => s.playMedia);
  const navigate = useStore((s) => s.navigate);
  const players = useStore((s) => s.players);
  const queues = useStore((s) => s.queues);
  const activePlayerId = useStore((s) => s.activePlayerId);
  const pendingPlay = useStore((s) => s.pendingPlay);
  const playingContext = useStore((s) => s.playingContext);
  const storePlaylists = useStore((s) => s.playlists);

  const [libraryOnly, setLibraryOnly] = useState(false);
  const [results, setResults] = useState<SearchResults | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const trimmed = query.trim();
    if (!trimmed) {
      setResults(null);
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);
    const timer = setTimeout(() => {
      maClient
        .send<SearchResults>("music/search", {
          search_query: trimmed,
          limit: 16,
          library_only: libraryOnly,
        })
        .then((res) => {
          if (!cancelled) setResults(res);
        })
        .catch(() => {
          if (!cancelled) setResults(null);
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    }, 260);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query, libraryOnly]);

  const activePlayer = activePlayerId ? players[activePlayerId] : null;
  const activeQueue = activePlayerId ? queues[activePlayerId] : null;
  const activeIsPlaying = isActivePlaybackPlaying(activePlayer, activeQueue);
  const topResult: MediaItem | null =
    results?.tracks?.[0] ||
    results?.artists?.[0] ||
    results?.albums?.[0] ||
    results?.playlists?.[0] ||
    null;

  const hasAny = Boolean(
    results &&
      (results.tracks?.length ||
        results.artists?.length ||
        results.albums?.length ||
        results.playlists?.length ||
        results.radio?.length)
  );

  return (
    <div className="px-page-safe pt-top-bar pb-mobile-dock min-h-full">
      <div className="w-full max-w-[1920px] space-y-7">
      {/* Mobile inline search input + scope toggle */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative flex-1 lg:hidden">
          <SearchIcon className="pointer-events-none absolute left-3.5 top-1/2 z-10 h-4 w-4 -translate-y-1/2 text-white/55" />
          <input
            type="search"
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search songs, albums, artists…"
            className="liquid-glass-input w-full rounded-full py-2.5 pl-10 pr-4 text-sm text-white placeholder-white/45 outline-none transition"
          />
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setLibraryOnly(false)}
            className={`rounded-full px-4 py-1.5 text-sm font-medium transition ${
              !libraryOnly
                ? "bg-white text-black shadow-md"
                : "liquid-glass-chip text-white/80 hover:text-white"
            }`}
          >
            All Providers
          </button>
          <button
            type="button"
            onClick={() => setLibraryOnly(true)}
            className={`rounded-full px-4 py-1.5 text-sm font-medium transition ${
              libraryOnly
                ? "bg-white text-black shadow-md"
                : "liquid-glass-chip text-white/80 hover:text-white"
            }`}
          >
            Library Only
          </button>
        </div>
      </div>

      {!query.trim() ? (
        <div className="py-20 text-center text-sm text-neutral-400">
          Search across YouTube Music, Jellyfin, and every connected provider in one place.
        </div>
      ) : loading ? (
        <div className="flex items-center justify-center py-20 text-neutral-400">
          <Loader2 className="h-6 w-6 animate-spin" />
        </div>
      ) : !hasAny ? (
        <div className="py-20 text-center text-sm text-neutral-400">
          No results found for &ldquo;{query}&rdquo;.
        </div>
      ) : (
        <div className="space-y-8">
          {/* YT Music Top Result + Songs split */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-[360px_1fr]">
            {topResult && (
              <section className="space-y-3">
                <h2 className="text-lg font-bold tracking-tight text-white">Top result</h2>
                <div
                  onClick={() => {
                    if (
                      topResult.media_type === "artist" ||
                      topResult.media_type === "album" ||
                      topResult.media_type === "playlist" ||
                      topResult.media_type === "radio"
                    ) {
                      navigate("detail", {
                        mediaType: topResult.media_type,
                        itemId: topResult.item_id,
                        provider: topResult.provider,
                        fallbackItem: topResult,
                      });
                    } else {
                      void playMedia(topResult, "replace", false, results?.tracks);
                    }
                  }}
                  className="liquid-glass-card-interactive relative cursor-pointer overflow-hidden rounded-[24px] p-5"
                >
                  {resolveImageUrl(topResult, 256) && (
                    <img
                      src={resolveImageUrl(topResult, 256)!}
                      alt=""
                      aria-hidden="true"
                      className="pointer-events-none absolute -top-8 left-0 h-44 w-full scale-125 object-cover opacity-[0.18] blur-2xl"
                    />
                  )}
                  <div className="relative z-10 flex items-center gap-4">
                    <div
                      className={`h-24 w-24 shrink-0 overflow-hidden border border-white/12 bg-white/[0.08] shadow-xl ${
                        topResult.media_type === "artist" ? "rounded-full" : "rounded-2xl"
                      }`}
                    >
                      {resolveImageUrl(topResult, 256) && (
                        <img
                          src={resolveImageUrl(topResult, 256)!}
                          alt={topResult.name}
                          className="h-full w-full object-cover"
                        />
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="line-clamp-2 text-xl font-bold text-white">
                        {topResult.name}
                      </div>
                      <div className="mt-1 flex items-center gap-1.5 truncate text-sm text-white/65">
                        <ProviderIcons
                          domains={getMediaProviderDomains(topResult, {
                            knownPlaylists:
                              topResult.media_type === "playlist" ? storePlaylists : undefined,
                          })}
                          className="h-4 w-4"
                        />
                        <span className="truncate">{mediaSubtitle(topResult)}</span>
                      </div>
                    </div>
                  </div>
                  <div className="relative z-10 mt-5 flex items-center gap-2.5">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        void playMedia(topResult, "replace", false, results?.tracks);
                      }}
                      className="inline-flex items-center gap-1.5 rounded-full bg-white px-5 py-2 text-sm font-semibold text-black shadow-md transition hover:bg-neutral-200 active:scale-95"
                    >
                      <Play className="h-4 w-4 fill-current" /> Play
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        void playMedia(topResult, "replace", true);
                      }}
                      className="liquid-glass-chip inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-sm font-medium text-white transition"
                    >
                      <Radio className="h-4 w-4" /> Radio
                    </button>
                  </div>
                </div>
              </section>
            )}

            {results!.tracks && results!.tracks.length > 0 && (
              <section className="space-y-2">
                <h2 className="text-lg font-bold text-white">Songs</h2>
                <div className="space-y-0.5">
                  {results!.tracks.slice(0, 6).map((t) => {
                    const trackLoading = isTrackCurrentlyLoading(t, pendingPlay, activePlayerId);
                    const trackPlaying =
                      !trackLoading &&
                      activeIsPlaying &&
                      matchesActiveTrack(t, activePlayer, activeQueue);
                    return (
                      <TrackRow
                        key={t.uri}
                        item={t}
                        isLoading={trackLoading}
                        isPlaying={trackPlaying}
                        onPlay={() => void playMedia(t, "replace", false, results!.tracks)}
                      />
                    );
                  })}
                </div>
              </section>
            )}
          </div>

          {results!.albums && results!.albums.length > 0 && (
            <section className="space-y-3">
              <h2 className="text-lg font-bold text-white">Albums</h2>
              <div className="no-scrollbar flex gap-4 overflow-x-auto pb-1">
                {results!.albums.map((a) => (
                  <MediaCard key={a.uri} item={a} />
                ))}
              </div>
            </section>
          )}

          {results!.artists && results!.artists.length > 0 && (
            <section className="space-y-3">
              <h2 className="text-lg font-bold text-white">Artists</h2>
              <div className="no-scrollbar flex gap-4 overflow-x-auto pb-1">
                {results!.artists.map((a) => (
                  <MediaCard key={a.uri} item={a} />
                ))}
              </div>
            </section>
          )}

          {results!.playlists && results!.playlists.length > 0 && (
            <section className="space-y-3">
              <h2 className="text-lg font-bold text-white">Playlists</h2>
              <div className="no-scrollbar flex gap-4 overflow-x-auto pb-1">
                {results!.playlists.map((p) => {
                  const plLoading = isPlaylistCurrentlyLoading(p, pendingPlay, activePlayerId);
                  const plPlaying =
                    !plLoading &&
                    isPlaylistCurrentlyPlaying(
                      p,
                      playingContext,
                      activePlayerId,
                      activePlayer,
                      activeQueue
                    );
                  return (
                    <MediaCard
                      key={p.uri}
                      item={p}
                      isLoading={plLoading}
                      isPlaying={plPlaying}
                    />
                  );
                })}
              </div>
            </section>
          )}
        </div>
      )}
      </div>
    </div>
  );
};
