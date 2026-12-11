import React, { useEffect, useState } from "react";
import { ChevronRight, Compass, Folder, Home, Loader2, Radio } from "lucide-react";
import { maClient } from "../api/maClient";
import type { MediaItem } from "../api/types";
import { useStore } from "../store/useStore";
import { MediaCard } from "../components/MediaCard";
import { TrackRow } from "../components/TrackRow";

interface Crumb {
  label: string;
  path: string;
}

export const ExplorePage: React.FC = () => {
  const activePlayerId = useStore((s) => s.activePlayerId);
  const navigate = useStore((s) => s.navigate);
  const playMedia = useStore((s) => s.playMedia);

  const [crumbs, setCrumbs] = useState<Crumb[]>([{ label: "Sources", path: "root" }]);
  const [items, setItems] = useState<MediaItem[]>([]);
  const [radios, setRadios] = useState<MediaItem[]>([]);
  const [loading, setLoading] = useState(true);

  const currentPath = crumbs[crumbs.length - 1].path;

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    maClient
      .send<MediaItem[]>("music/browse", {
        path: currentPath === "root" ? null : currentPath,
        ...(activePlayerId ? { player_id: activePlayerId } : {}),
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
  }, [currentPath, activePlayerId]);

  useEffect(() => {
    maClient
      .send<MediaItem[]>("music/radios/library_items", { limit: 24 })
      .then((res) => setRadios(Array.isArray(res) ? res : []))
      .catch(() => {});
  }, []);

  const folders = items.filter((i) => i.media_type === "folder" || Boolean(i.path));
  const tracks = items.filter((i) => i.media_type === "track");
  const cards = items.filter(
    (i) => i.media_type !== "folder" && !i.path && i.media_type !== "track"
  );

  const openFolder = (item: MediaItem) => {
    if (item.path) {
      setCrumbs((prev) => [...prev, { label: item.name, path: item.path! }]);
    } else if (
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
      void playMedia(item);
    }
  };

  return (
    <div className="mx-auto max-w-[1440px] space-y-8 px-4 pb-10 pt-5 sm:px-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Compass className="h-7 w-7 text-white" />
          <h1 className="text-2xl font-bold tracking-tight text-white sm:text-3xl">Explore</h1>
        </div>

        {/* Breadcrumbs */}
        <nav className="flex flex-wrap items-center gap-1 text-xs text-neutral-400">
          {crumbs.map((c, idx) => (
            <React.Fragment key={`${c.path}-${idx}`}>
              {idx > 0 && <ChevronRight className="h-3.5 w-3.5 text-neutral-600" />}
              <button
                type="button"
                onClick={() => setCrumbs(crumbs.slice(0, idx + 1))}
                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 transition ${
                  idx === crumbs.length - 1
                    ? "bg-white/12 font-medium text-white"
                    : "hover:bg-white/[0.06] hover:text-white"
                }`}
              >
                {idx === 0 && <Home className="h-3 w-3" />}
                {c.label}
              </button>
            </React.Fragment>
          ))}
        </nav>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-16 text-neutral-400">
          <Loader2 className="h-6 w-6 animate-spin" />
        </div>
      ) : (
        <div className="space-y-8">
          {folders.length > 0 && (
            <section>
              <h2 className="mb-3 text-sm font-semibold uppercase tracking-wider text-neutral-400">
                Browse folders &amp; sources
              </h2>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
                {folders.map((f, idx) => (
                  <button
                    key={`${f.path || f.uri}-${idx}`}
                    type="button"
                    onClick={() => openFolder(f)}
                    className="flex items-center gap-3 rounded-2xl border border-white/[0.08] bg-white/[0.04] px-4 py-3.5 text-left transition hover:border-white/20 hover:bg-white/[0.09]"
                  >
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/10 text-white">
                      <Folder className="h-5 w-5" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-semibold text-white">{f.name}</div>
                      <div className="truncate text-xs text-neutral-400">Open source</div>
                    </div>
                    <ChevronRight className="h-4 w-4 shrink-0 text-neutral-500" />
                  </button>
                ))}
              </div>
            </section>
          )}

          {cards.length > 0 && (
            <section>
              <h2 className="mb-3 text-sm font-semibold uppercase tracking-wider text-neutral-400">
                Collections
              </h2>
              <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
                {cards.map((item, idx) => (
                  <MediaCard key={`${item.uri}-${idx}`} item={item} size="sm" />
                ))}
              </div>
            </section>
          )}

          {tracks.length > 0 && (
            <section>
              <h2 className="mb-2 text-sm font-semibold uppercase tracking-wider text-neutral-400">
                Tracks ({tracks.length})
              </h2>
              <div className="space-y-0.5">
                {tracks.map((t) => (
                  <TrackRow key={t.uri} item={t} />
                ))}
              </div>
            </section>
          )}

          {currentPath === "root" && radios.length > 0 && (
            <section>
              <div className="mb-3 flex items-center gap-2">
                <Radio className="h-4 w-4 text-neutral-400" />
                <h2 className="text-sm font-semibold uppercase tracking-wider text-neutral-400">
                  Radio stations
                </h2>
              </div>
              <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
                {radios.map((r) => (
                  <MediaCard key={r.uri} item={r} size="sm" />
                ))}
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
};
