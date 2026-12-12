import React, { useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  Heart,
  Loader2,
  MoreVertical,
  Music,
  Play,
  Plus,
  Radio,
  Shuffle,
} from "lucide-react";
import { maClient, resolveImageUrl } from "../api/maClient";
import type { MediaItem } from "../api/types";
import { useStore } from "../store/useStore";
import { artistNames, mediaSubtitle } from "../utils/format";
import {
  isActivePlaybackPlaying,
  isPlaylistCurrentlyLoading,
  isPlaylistCurrentlyPlaying,
  isTrackCurrentlyLoading,
  matchesActiveTrack,
} from "../utils/playback";
import {
  canEditPlaylistTracks,
  isItemFavorite,
  matchesDetailPlaylist,
} from "../utils/playlists";
import { MediaCard } from "../components/MediaCard";
import { PlaylistActionMenu } from "../components/PlaylistActionMenu";
import type { PortalAnchor } from "../components/PortalMenu";
import { ProviderIcons, getMediaProviderDomains } from "../components/ProviderIcon";
import { EqBars } from "../components/SpeakerPicker";
import { TrackRow } from "../components/TrackRow";

export const DetailPage: React.FC = () => {
  const detail = useStore((s) => s.detailTarget);
  const goBack = useStore((s) => s.goBack);
  const playMedia = useStore((s) => s.playMedia);
  const togglePlayPause = useStore((s) => s.togglePlayPause);
  const toggleFavorite = useStore((s) => s.toggleFavorite);
  const players = useStore((s) => s.players);
  const queues = useStore((s) => s.queues);
  const activePlayerId = useStore((s) => s.activePlayerId);
  const pendingPlay = useStore((s) => s.pendingPlay);
  const playingContext = useStore((s) => s.playingContext);
  const toast = useStore((s) => s.toast);
  const providers = useStore((s) => s.providers);
  const storePlaylists = useStore((s) => s.playlists);
  const favoriteOverrides = useStore((s) => s.favoriteOverrides);
  const removeTrackFromPlaylist = useStore((s) => s.removeTrackFromPlaylist);

  const [item, setItem] = useState<MediaItem | null>(detail?.fallbackItem ?? null);
  const [tracks, setTracks] = useState<MediaItem[]>([]);
  const [albums, setAlbums] = useState<MediaItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [menuAnchor, setMenuAnchor] = useState<PortalAnchor | null>(null);

  useEffect(() => {
    if (!detail) return;
    let cancelled = false;
    setLoading(true);
    setItem(detail.fallbackItem ?? null);
    setTracks([]);
    setAlbums([]);

    const args = {
      item_id: detail.itemId,
      provider_instance_id_or_domain: detail.provider,
    };

    (async () => {
      try {
        if (detail.mediaType === "artist") {
          const [artistRes, tracksRes, albumsRes] = await Promise.all([
            maClient.send<MediaItem>("music/artists/get", args).catch(() => detail.fallbackItem ?? null),
            maClient.send<MediaItem[]>("music/artists/artist_tracks", args).catch(() => []),
            maClient.send<MediaItem[]>("music/artists/artist_albums", args).catch(() => []),
          ]);
          if (!cancelled) {
            if (artistRes) setItem(artistRes);
            setTracks(Array.isArray(tracksRes) ? tracksRes : []);
            setAlbums(Array.isArray(albumsRes) ? albumsRes : []);
          }
        } else if (detail.mediaType === "album") {
          const [albumRes, tracksRes] = await Promise.all([
            maClient.send<MediaItem>("music/albums/get", args).catch(() => detail.fallbackItem ?? null),
            maClient.send<MediaItem[]>("music/albums/album_tracks", args).catch(() => []),
          ]);
          if (!cancelled) {
            if (albumRes) setItem(albumRes);
            setTracks(Array.isArray(tracksRes) ? tracksRes : []);
          }
        } else if (detail.mediaType === "playlist") {
          const [plRes, tracksRes] = await Promise.all([
            maClient.send<MediaItem>("music/playlists/get", args).catch(() => detail.fallbackItem ?? null),
            maClient.send<MediaItem[]>("music/playlists/playlist_tracks", args).catch(() => []),
          ]);
          if (!cancelled) {
            if (plRes) setItem(plRes);
            setTracks(Array.isArray(tracksRes) ? tracksRes : []);
          }
        } else if (detail.mediaType === "radio") {
          const [radRes, tracksRes] = await Promise.all([
            maClient.send<MediaItem>("music/radios/get", args).catch(() => detail.fallbackItem ?? null),
            maClient.send<MediaItem[]>("music/radios/radio_tracks", args).catch(() => []),
          ]);
          if (!cancelled) {
            if (radRes) setItem(radRes);
            setTracks(Array.isArray(tracksRes) ? tracksRes : []);
          }
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [detail]);

  // Keep playlist metadata (e.g. after rename) synced with the store playlist list
  const matchingStorePlaylist = useMemo(() => {
    if (!detail || detail.mediaType !== "playlist") return null;
    return storePlaylists.find((pl) => matchesDetailPlaylist(pl, detail)) ?? null;
  }, [detail, storePlaylists]);

  const displayItem = useMemo(() => {
    if (!item) return matchingStorePlaylist;
    if (matchingStorePlaylist && matchingStorePlaylist.name !== item.name) {
      return { ...item, name: matchingStorePlaylist.name };
    }
    return item;
  }, [item, matchingStorePlaylist]);

  if (!detail) return null;

  const activePlayer = activePlayerId ? players[activePlayerId] : null;
  const activeQueue = activePlayerId ? queues[activePlayerId] : null;
  const activeIsPlaying = isActivePlaybackPlaying(activePlayer, activeQueue);
  const art = resolveImageUrl(displayItem, 512);
  const isArtist = detail.mediaType === "artist";
  const isPlaylist = detail.mediaType === "playlist";
  const isFav = isItemFavorite(displayItem, favoriteOverrides);
  const editablePlaylist =
    isPlaylist && displayItem ? canEditPlaylistTracks(displayItem, providers) : false;
  const playlistContext = isPlaylist && displayItem ? { playlist: displayItem } : undefined;
  const isCurrentPlaylistLoading =
    isPlaylist && isPlaylistCurrentlyLoading(displayItem, pendingPlay, activePlayerId);
  const isCurrentPlaylistPlaying =
    isPlaylist &&
    !isCurrentPlaylistLoading &&
    isPlaylistCurrentlyPlaying(
      displayItem,
      playingContext,
      activePlayerId,
      activePlayer,
      activeQueue
    );
  const detailProviderDomains = getMediaProviderDomains(displayItem, {
    knownPlaylists: isPlaylist ? storePlaylists : undefined,
  });

  const addToLibrary = async () => {
    if (!displayItem?.uri) return;
    try {
      await maClient.send("music/library/add_item", { item: displayItem.uri });
      toast("Saved to library", "success");
    } catch (err) {
      toast(err instanceof Error ? err.message : "Could not add to library", "error");
    }
  };

  return (
    <div className="px-page-safe pt-top-bar pb-mobile-dock min-h-full">
      <div className="w-full max-w-[1920px] space-y-8">
      <button
        type="button"
        onClick={goBack}
        className="liquid-glass-chip inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm font-medium text-white/85 transition hover:text-white"
      >
        <ArrowLeft className="h-4 w-4" /> Back
      </button>

      {/* Hero header */}
      <div className="flex flex-col items-center gap-6 sm:flex-row sm:items-end">
        <div
          className={`h-48 w-48 shrink-0 overflow-hidden border border-white/12 bg-white/[0.06] shadow-[0_24px_60px_rgba(0,0,0,0.65)] sm:h-56 sm:w-56 ${
            isArtist ? "rounded-full" : "rounded-[22px]"
          }`}
        >
          {art ? (
            <img src={art} alt={displayItem?.name || ""} className="h-full w-full object-cover" />
          ) : (
            <div className="flex h-full w-full items-center justify-center text-neutral-600">
              <Music className="h-16 w-16" />
            </div>
          )}
        </div>

        <div className="min-w-0 flex-1 text-center sm:text-left">
          <h1 className="text-3xl font-bold tracking-tight text-white sm:text-5xl">
            {displayItem?.name || "Loading…"}
          </h1>
          {displayItem && (
            <p className="mt-2.5 inline-flex items-center justify-center gap-2 text-base text-neutral-300 sm:justify-start">
              <ProviderIcons domains={detailProviderDomains} className="h-4 w-4" />
              <span>
                {isArtist ? artistNames(displayItem) || "Artist" : mediaSubtitle(displayItem)}
                {tracks.length > 0 && ` • ${tracks.length} songs`}
              </span>
            </p>
          )}
          {displayItem?.metadata?.description && (
            <p className="mt-2 line-clamp-2 max-w-2xl text-sm leading-relaxed text-neutral-400">
              {displayItem.metadata.description}
            </p>
          )}

          <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5 sm:justify-start">
            <button
              type="button"
              onClick={() => {
                if (isCurrentPlaylistPlaying) {
                  void togglePlayPause();
                } else if (displayItem) {
                  void playMedia(displayItem, "replace", false, undefined, playlistContext);
                } else if (tracks.length > 0) {
                  void playMedia(tracks, "replace", false, undefined, playlistContext);
                }
              }}
              className="inline-flex items-center gap-2 rounded-full bg-white px-6 py-2.5 text-sm font-semibold text-black transition hover:bg-neutral-200 active:scale-95"
            >
              {isCurrentPlaylistLoading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" /> Loading…
                </>
              ) : isCurrentPlaylistPlaying ? (
                <>
                  <EqBars className="h-3.5" /> Playing
                </>
              ) : (
                <>
                  <Play className="h-4 w-4 fill-current" /> Play
                </>
              )}
            </button>

            {tracks.length > 1 && (
              <button
                type="button"
                onClick={() => {
                  const shuffled = [...tracks].sort(() => Math.random() - 0.5);
                  void playMedia(shuffled, "replace", false, undefined, playlistContext);
                }}
                className="liquid-glass-chip inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-sm font-semibold text-white transition"
              >
                <Shuffle className="h-4 w-4" /> Shuffle
              </button>
            )}

            {displayItem && (
              <button
                type="button"
                onClick={() => void playMedia(displayItem, "replace", true, undefined, playlistContext)}
                className="liquid-glass-chip inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-sm font-semibold text-white transition"
              >
                <Radio className="h-4 w-4" /> Radio
              </button>
            )}

            {displayItem && (
              <button
                type="button"
                onClick={() => void toggleFavorite(displayItem)}
                className={`liquid-glass-orb flex h-10 w-10 items-center justify-center rounded-full transition ${
                  isFav ? "text-[#ff1744]" : "text-white/80 hover:text-white"
                }`}
                aria-label={isFav ? "Remove from favorites" : "Add to favorites"}
              >
                <Heart className={`h-4 w-4 ${isFav ? "fill-current" : ""}`} />
              </button>
            )}

            {isPlaylist && displayItem && (
              <button
                type="button"
                onClick={(e) => {
                  const rect = e.currentTarget.getBoundingClientRect();
                  setMenuAnchor((prev) =>
                    prev ? null : { kind: "rect", rect, preferredSide: "bottom-left" }
                  );
                }}
                className="liquid-glass-orb flex h-10 w-10 items-center justify-center rounded-full text-white/80 transition hover:text-white"
                aria-label="Playlist options"
                title="Playlist options"
              >
                <MoreVertical className="h-4 w-4" />
              </button>
            )}

            {displayItem && displayItem.provider !== "library" && (
              <button
                type="button"
                onClick={() => void addToLibrary()}
                className="liquid-glass-chip inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-sm font-medium text-white/85 transition hover:text-white"
              >
                <Plus className="h-4 w-4" /> Save to library
              </button>
            )}
          </div>
        </div>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-12 text-neutral-400">
          <Loader2 className="h-6 w-6 animate-spin" />
        </div>
      ) : (
        <div className="space-y-10">
          {tracks.length > 0 && (
            <section>
              {isArtist && (
                <h2 className="mb-3 text-xl font-bold text-white">Songs</h2>
              )}
              <div className="space-y-0.5">
                {tracks.map((t, idx) => {
                  const trackLoading = isTrackCurrentlyLoading(t, pendingPlay, activePlayerId);
                  const trackPlaying =
                    !trackLoading &&
                    activeIsPlaying &&
                    matchesActiveTrack(t, activePlayer, activeQueue);
                  return (
                    <TrackRow
                      key={`${t.uri}-${idx}`}
                      item={t}
                      index={idx}
                      showArt={detail.mediaType !== "album"}
                      fallbackProvider={detailProviderDomains[0] ?? null}
                      isLoading={trackLoading}
                      isPlaying={trackPlaying}
                      onPlay={() =>
                        void playMedia(
                          tracks.slice(idx),
                          "replace",
                          false,
                          undefined,
                          playlistContext
                        )
                      }
                      onRemoveFromPlaylist={
                        editablePlaylist && displayItem
                          ? async () => {
                              const pos = typeof t.position === "number" ? t.position : idx + 1;
                              const ok = await removeTrackFromPlaylist(displayItem, pos);
                              if (ok) {
                                setTracks((prev) => prev.filter((_, i) => i !== idx));
                              }
                            }
                          : undefined
                      }
                    />
                  );
                })}
              </div>
            </section>
          )}

          {albums.length > 0 && (
            <section className="space-y-3">
              <h2 className="text-xl font-bold text-white">Albums &amp; Singles</h2>
              <div className="grid grid-cols-2 gap-4 sm:grid-cols-[repeat(auto-fill,minmax(172px,1fr))]">
                {albums.map((al) => (
                  <MediaCard key={al.uri} item={al} fluid />
                ))}
              </div>
            </section>
          )}
        </div>
      )}
      </div>

      {isPlaylist && (
        <PlaylistActionMenu
          playlist={matchingStorePlaylist ?? displayItem}
          anchor={menuAnchor}
          onClose={() => setMenuAnchor(null)}
        />
      )}
    </div>
  );
};
