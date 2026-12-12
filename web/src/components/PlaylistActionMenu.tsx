import React, { useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  Check,
  ChevronDown,
  ChevronRight,
  Eye,
  EyeOff,
  Heart,
  ListEnd,
  ListStart,
  Music,
  Pencil,
  Pin,
  PinOff,
  Play,
  Radio,
  RotateCcw,
  SlidersHorizontal,
  Trash2,
} from "lucide-react";
import { resolveImageUrl } from "../api/maClient";
import type { MediaItem, SidebarSortMode } from "../api/types";
import { useStore } from "../store/useStore";
import {
  canDeletePlaylist,
  canRenamePlaylist,
  canonicalMediaKey,
  isItemFavorite,
  projectSidebarPlaylists,
} from "../utils/playlists";
import { PortalMenu, type PortalAnchor } from "./PortalMenu";

interface PlaylistActionMenuProps {
  playlist: MediaItem | null;
  anchor: PortalAnchor | null;
  onClose: () => void;
}

export const PlaylistActionMenu: React.FC<PlaylistActionMenuProps> = ({
  playlist,
  anchor,
  onClose,
}) => {
  const playMedia = useStore((s) => s.playMedia);
  const toggleFavorite = useStore((s) => s.toggleFavorite);
  const togglePinPlaylist = useStore((s) => s.togglePinPlaylist);
  const movePinnedPlaylist = useStore((s) => s.movePinnedPlaylist);
  const hidePlaylist = useStore((s) => s.hidePlaylist);
  const unhidePlaylist = useStore((s) => s.unhidePlaylist);
  const setPlaylistModal = useStore((s) => s.setPlaylistModal);
  const sidebarPrefs = useStore((s) => s.sidebarPrefs);
  const favoriteOverrides = useStore((s) => s.favoriteOverrides);
  const providers = useStore((s) => s.providers);

  if (!playlist || !anchor) return null;

  const key = canonicalMediaKey(playlist);
  const pinnedList = sidebarPrefs.pinned.filter((p) => p.mediaType === "playlist");
  const pinIdx = pinnedList.findIndex((p) => p.key === key);
  const isPinned = pinIdx >= 0;
  const isHidden = sidebarPrefs.hidden.includes(key);
  const fav = isItemFavorite(playlist, favoriteOverrides);
  const canRename = canRenamePlaylist(playlist, providers);
  const canDelete = canDeletePlaylist(playlist, providers);

  const itemCls =
    "flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-sm text-white/85 transition hover:bg-white/[0.12] hover:text-white";

  return (
    <PortalMenu anchor={anchor} onClose={onClose} widthClass="w-56" ariaLabel={`${playlist.name} actions`}>
      <button
        type="button"
        onClick={() => {
          onClose();
          void playMedia(playlist, "replace", false, undefined, { playlist });
        }}
        className={itemCls}
      >
        <Play className="h-4 w-4 shrink-0 fill-current" /> Play now
      </button>
      <button
        type="button"
        onClick={() => {
          onClose();
          void playMedia(playlist, "next");
        }}
        className={itemCls}
      >
        <ListStart className="h-4 w-4 shrink-0" /> Play next
      </button>
      <button
        type="button"
        onClick={() => {
          onClose();
          void playMedia(playlist, "add");
        }}
        className={itemCls}
      >
        <ListEnd className="h-4 w-4 shrink-0" /> Add to queue
      </button>
      <button
        type="button"
        onClick={() => {
          onClose();
          void playMedia(playlist, "replace", true, undefined, { playlist });
        }}
        className={itemCls}
      >
        <Radio className="h-4 w-4 shrink-0" /> Start radio
      </button>

      <div className="my-1.5 h-px bg-white/[0.1]" />

      <button
        type="button"
        onClick={() => {
          onClose();
          togglePinPlaylist(playlist);
        }}
        className={itemCls}
      >
        {isPinned ? (
          <>
            <PinOff className="h-4 w-4 shrink-0" /> Unpin from top
          </>
        ) : (
          <>
            <Pin className="h-4 w-4 shrink-0" /> Pin to top
          </>
        )}
      </button>

      {isPinned && pinnedList.length > 1 && (
        <>
          {pinIdx > 0 && (
            <button
              type="button"
              onClick={() => {
                onClose();
                movePinnedPlaylist(key, -1);
              }}
              className={itemCls}
            >
              <ArrowUp className="h-4 w-4 shrink-0" /> Move pin up
            </button>
          )}
          {pinIdx < pinnedList.length - 1 && (
            <button
              type="button"
              onClick={() => {
                onClose();
                movePinnedPlaylist(key, 1);
              }}
              className={itemCls}
            >
              <ArrowDown className="h-4 w-4 shrink-0" /> Move pin down
            </button>
          )}
        </>
      )}

      <button
        type="button"
        onClick={() => {
          onClose();
          void toggleFavorite(playlist);
        }}
        className={itemCls}
      >
        <Heart className={`h-4 w-4 shrink-0 ${fav ? "fill-[#ff1744] text-[#ff1744]" : ""}`} />
        {fav ? "Remove from favorites" : "Add to favorites"}
      </button>

      <button
        type="button"
        onClick={() => {
          onClose();
          if (isHidden) unhidePlaylist(key);
          else hidePlaylist(playlist);
        }}
        className={itemCls}
      >
        {isHidden ? (
          <>
            <Eye className="h-4 w-4 shrink-0" /> Show in sidebar
          </>
        ) : (
          <>
            <EyeOff className="h-4 w-4 shrink-0" /> Hide from sidebar
          </>
        )}
      </button>

      {(canRename || canDelete) && (
        <>
          <div className="my-1.5 h-px bg-white/[0.1]" />
          {canRename && (
            <button
              type="button"
              onClick={() => {
                onClose();
                setPlaylistModal({ kind: "rename", playlist });
              }}
              className={itemCls}
            >
              <Pencil className="h-4 w-4 shrink-0" /> Rename playlist
            </button>
          )}
          {canDelete && (
            <button
              type="button"
              onClick={() => {
                onClose();
                setPlaylistModal({ kind: "delete", playlist });
              }}
              className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-sm text-red-300 transition hover:bg-red-500/20 hover:text-red-100"
            >
              <Trash2 className="h-4 w-4 shrink-0" /> Delete playlist
            </button>
          )}
        </>
      )}
    </PortalMenu>
  );
};

interface PlaylistViewPopoverProps {
  anchor: PortalAnchor | null;
  onClose: () => void;
}

const SORT_OPTIONS: Array<{ id: SidebarSortMode; label: string }> = [
  { id: "recent", label: "Recently played" },
  { id: "added", label: "Recently added" },
  { id: "name", label: "Name (A–Z)" },
];

export const PlaylistViewPopover: React.FC<PlaylistViewPopoverProps> = ({ anchor, onClose }) => {
  const playlists = useStore((s) => s.playlists);
  const sidebarPrefs = useStore((s) => s.sidebarPrefs);
  const favoriteOverrides = useStore((s) => s.favoriteOverrides);
  const providerConfigs = useStore((s) => s.providerConfigs);
  const updateSidebarPrefs = useStore((s) => s.updateSidebarPrefs);
  const unhidePlaylist = useStore((s) => s.unhidePlaylist);
  const unhideAllPlaylists = useStore((s) => s.unhideAllPlaylists);
  const setPlaylistModal = useStore((s) => s.setPlaylistModal);

  const [hiddenExpanded, setHiddenExpanded] = useState(false);

  if (!anchor) return null;

  const projection = projectSidebarPlaylists(playlists, sidebarPrefs, favoriteOverrides);
  const hasBuiltInConfig = providerConfigs.some((c) => c.domain === "builtin");

  return (
    <PortalMenu
      anchor={anchor}
      onClose={onClose}
      widthClass="w-64"
      ariaLabel="Playlist display options"
    >
      <div className="px-2.5 pb-1 pt-1.5 text-[13px] font-medium text-white/50">Sort by</div>
      <div className="space-y-0.5">
        {SORT_OPTIONS.map((opt) => {
          const active = sidebarPrefs.sort === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              onClick={() => updateSidebarPrefs({ sort: opt.id })}
              className={`flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-left text-sm transition ${
                active
                  ? "bg-white/[0.12] font-medium text-white"
                  : "text-white/80 hover:bg-white/[0.08] hover:text-white"
              }`}
            >
              <span>{opt.label}</span>
              {active && <Check className="h-4 w-4 text-white" />}
            </button>
          );
        })}
      </div>

      <div className="my-2 h-px bg-white/[0.1]" />

      <div className="space-y-0.5">
        <button
          type="button"
          role="switch"
          aria-checked={sidebarPrefs.showBuiltInMixes}
          onClick={() =>
            updateSidebarPrefs({ showBuiltInMixes: !sidebarPrefs.showBuiltInMixes })
          }
          className="flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-left text-sm text-white/85 transition hover:bg-white/[0.08] hover:text-white"
        >
          <span>Show smart mixes</span>
          <span
            className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
              sidebarPrefs.showBuiltInMixes ? "bg-white/90" : "bg-white/20"
            }`}
          >
            <span
              className={`h-3.5 w-3.5 rounded-full transition-transform ${
                sidebarPrefs.showBuiltInMixes
                  ? "translate-x-[18px] bg-black"
                  : "translate-x-[3px] bg-white/80"
              }`}
            />
          </span>
        </button>

        <button
          type="button"
          role="switch"
          aria-checked={sidebarPrefs.favoritesOnly}
          onClick={() => updateSidebarPrefs({ favoritesOnly: !sidebarPrefs.favoritesOnly })}
          className="flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-left text-sm text-white/85 transition hover:bg-white/[0.08] hover:text-white"
        >
          <span>Favorites only</span>
          <span
            className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
              sidebarPrefs.favoritesOnly ? "bg-[#ff1744]" : "bg-white/20"
            }`}
          >
            <span
              className={`h-3.5 w-3.5 rounded-full bg-white transition-transform ${
                sidebarPrefs.favoritesOnly ? "translate-x-[18px]" : "translate-x-[3px]"
              }`}
            />
          </span>
        </button>
      </div>

      {(projection.hiddenCount > 0 || hasBuiltInConfig) && (
        <div className="my-2 h-px bg-white/[0.1]" />
      )}

      {projection.hiddenCount > 0 && (
        <div>
          <button
            type="button"
            onClick={() => setHiddenExpanded((v) => !v)}
            className="flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-left text-sm text-white/85 transition hover:bg-white/[0.08] hover:text-white"
          >
            <span className="flex items-center gap-2">
              <EyeOff className="h-4 w-4 text-white/60" />
              Hidden ({projection.hiddenCount})
            </span>
            {hiddenExpanded ? (
              <ChevronDown className="h-4 w-4 text-white/55" />
            ) : (
              <ChevronRight className="h-4 w-4 text-white/55" />
            )}
          </button>

          {hiddenExpanded && (
            <div className="mt-1 space-y-1 px-1 pb-1">
              <div className="max-h-44 space-y-0.5 overflow-y-auto pr-0.5">
                {projection.hiddenItems.map((pl) => {
                  const key = canonicalMediaKey(pl);
                  const art = resolveImageUrl(pl, 80);
                  return (
                    <div
                      key={key}
                      className="flex items-center gap-2 rounded-xl px-2 py-1.5 text-sm hover:bg-white/[0.07]"
                    >
                      <div className="h-7 w-7 shrink-0 overflow-hidden rounded-md bg-white/[0.08]">
                        {art ? (
                          <img src={art} alt="" className="h-full w-full object-cover" />
                        ) : (
                          <div className="flex h-full w-full items-center justify-center text-white/40">
                            <Music className="h-3.5 w-3.5" />
                          </div>
                        )}
                      </div>
                      <span className="min-w-0 flex-1 truncate text-[13px] text-white/80">
                        {pl.name}
                      </span>
                      <button
                        type="button"
                        onClick={() => unhidePlaylist(key)}
                        className="shrink-0 rounded-full bg-white/[0.1] px-2.5 py-1 text-xs font-medium text-white/90 transition hover:bg-white/[0.2]"
                      >
                        Show
                      </button>
                    </div>
                  );
                })}
              </div>
              {projection.hiddenCount > 1 && (
                <button
                  type="button"
                  onClick={() => {
                    unhideAllPlaylists();
                    setHiddenExpanded(false);
                  }}
                  className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-white/[0.08] py-1.5 text-[13px] font-medium text-white/85 transition hover:bg-white/[0.15] hover:text-white"
                >
                  <RotateCcw className="h-3.5 w-3.5" /> Restore all hidden
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {hasBuiltInConfig && (
        <button
          type="button"
          onClick={() => {
            onClose();
            setPlaylistModal({ kind: "manageBuiltIn" });
          }}
          className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-sm text-white/80 transition hover:bg-white/[0.08] hover:text-white"
        >
          <SlidersHorizontal className="h-4 w-4 shrink-0 text-white/60" />
          Manage built-in mixes…
        </button>
      )}
    </PortalMenu>
  );
};
