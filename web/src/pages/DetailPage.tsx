import React, { useEffect, useState } from "react";
import {
  ArrowLeft,
  Heart,
  Loader2,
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
import { MediaCard } from "../components/MediaCard";
import { TrackRow } from "../components/TrackRow";

export const DetailPage: React.FC = () => {
  const detail = useStore((s) => s.detailTarget);
  const goBack = useStore((s) => s.goBack);
  const playMedia = useStore((s) => s.playMedia);
  const toggleFavorite = useStore((s) => s.toggleFavorite);
  const players = useStore((s) => s.players);
  const activePlayerId = useStore((s) => s.activePlayerId);
  const toast = useStore((s) => s.toast);

  const [item, setItem] = useState<MediaItem | null>(detail?.fallbackItem ?? null);
  const [tracks, setTracks] = useState<MediaItem[]>([]);
  const [albums, setAlbums] = useState<MediaItem[]>([]);
  const [loading, setLoading] = useState(true);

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

  if (!detail) return null;

  const activePlayer = activePlayerId ? players[activePlayerId] : null;
  const activeUri = activePlayer?.current_media?.uri ?? null;
  const activeIsPlaying = activePlayer?.playback_state === "playing";
  const art = resolveImageUrl(item, 512);
  const isArtist = detail.mediaType === "artist";

  const addToLibrary = async () => {
    if (!item?.uri) return;
    try {
      await maClient.send("music/library/add_item", { item: item.uri });
      toast("Saved to library", "success");
    } catch (err) {
      toast(err instanceof Error ? err.message : "Could not add to library", "error");
    }
  };

  return (
    <div className="mx-auto max-w-[1440px] space-y-8 px-4 pb-12 pt-4 sm:px-8">
      <button
        type="button"
        onClick={goBack}
        className="inline-flex items-center gap-2 rounded-full bg-white/[0.06] px-3.5 py-1.5 text-xs font-medium text-neutral-300 hover:bg-white/12 hover:text-white"
      >
        <ArrowLeft className="h-3.5 w-3.5" /> Back
      </button>

      {/* Hero header */}
      <div className="flex flex-col items-center gap-6 sm:flex-row sm:items-end">
        <div
          className={`h-48 w-48 shrink-0 overflow-hidden bg-[#1a1a1a] shadow-2xl sm:h-56 sm:w-56 ${
            isArtist ? "rounded-full" : "rounded-2xl"
          }`}
        >
          {art ? (
            <img src={art} alt={item?.name || ""} className="h-full w-full object-cover" />
          ) : (
            <div className="flex h-full w-full items-center justify-center text-neutral-600">
              <Music className="h-16 w-16" />
            </div>
          )}
        </div>

        <div className="min-w-0 flex-1 text-center sm:text-left">
          <div className="text-xs font-semibold uppercase tracking-widest text-neutral-400">
            {detail.mediaType}
          </div>
          <h1 className="mt-1 text-3xl font-extrabold tracking-tight text-white sm:text-5xl">
            {item?.name || "Loading…"}
          </h1>
          {item && (
            <p className="mt-2 text-sm text-neutral-300">
              {isArtist ? artistNames(item) || "Artist" : mediaSubtitle(item)}
              {tracks.length > 0 && ` • ${tracks.length} songs`}
            </p>
          )}
          {item?.metadata?.description && (
            <p className="mt-2 line-clamp-2 max-w-2xl text-xs leading-relaxed text-neutral-400">
              {item.metadata.description}
            </p>
          )}

          <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5 sm:justify-start">
            <button
              type="button"
              onClick={() => {
                if (item) void playMedia(item, "play");
                else if (tracks.length > 0) void playMedia(tracks, "play");
              }}
              className="inline-flex items-center gap-2 rounded-full bg-white px-6 py-2.5 text-sm font-semibold text-black transition hover:bg-neutral-200 active:scale-95"
            >
              <Play className="h-4 w-4 fill-current" /> Play
            </button>

            {tracks.length > 1 && (
              <button
                type="button"
                onClick={() => {
                  const shuffled = [...tracks].sort(() => Math.random() - 0.5);
                  void playMedia(shuffled, "play");
                }}
                className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/[0.06] px-5 py-2.5 text-sm font-semibold text-white hover:bg-white/15"
              >
                <Shuffle className="h-4 w-4" /> Shuffle
              </button>
            )}

            {item && (
              <button
                type="button"
                onClick={() => void playMedia(item, "play", true)}
                className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/[0.06] px-5 py-2.5 text-sm font-semibold text-white hover:bg-white/15"
              >
                <Radio className="h-4 w-4" /> Radio
              </button>
            )}

            {item && (
              <button
                type="button"
                onClick={() => void toggleFavorite(item)}
                className={`flex h-10 w-10 items-center justify-center rounded-full border border-white/15 hover:bg-white/10 ${
                  item.favorite ? "text-[#ff0033]" : "text-neutral-300"
                }`}
                aria-label="Favorite"
              >
                <Heart className={`h-4 w-4 ${item.favorite ? "fill-current" : ""}`} />
              </button>
            )}

            {item && item.provider !== "library" && (
              <button
                type="button"
                onClick={() => void addToLibrary()}
                className="inline-flex items-center gap-1.5 rounded-full border border-white/15 px-3.5 py-2 text-xs font-medium text-neutral-300 hover:bg-white/10 hover:text-white"
              >
                <Plus className="h-3.5 w-3.5" /> Save to library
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
                {tracks.map((t, idx) => (
                  <TrackRow
                    key={`${t.uri}-${idx}`}
                    item={t}
                    index={idx}
                    showArt={detail.mediaType !== "album"}
                    isPlaying={activeIsPlaying && activeUri === t.uri}
                    onPlay={() => void playMedia(tracks.slice(idx), "play")}
                  />
                ))}
              </div>
            </section>
          )}

          {albums.length > 0 && (
            <section className="space-y-3">
              <h2 className="text-xl font-bold text-white">Albums &amp; Singles</h2>
              <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
                {albums.map((al) => (
                  <MediaCard key={al.uri} item={al} size="sm" />
                ))}
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
};
