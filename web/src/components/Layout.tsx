import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Compass,
  Home,
  Library,
  Loader2,
  LogOut,
  Menu,
  MoreVertical,
  Music,
  PanelLeftClose,
  PanelLeftOpen,
  Pause,
  Pin,
  Play,
  Plus,
  RotateCcw,
  Search,
  Settings2,
  SlidersHorizontal,
  X,
} from "lucide-react";
import { maClient, resolveImageUrl } from "../api/maClient";
import type { MediaItem } from "../api/types";
import { useStore, type NavTab } from "../store/useStore";
import { paletteGradient } from "../utils/format";
import {
  isPlaylistCurrentlyLoading,
  isPlaylistCurrentlyPlaying,
} from "../utils/playback";
import {
  DEFAULT_SIDEBAR_PREFERENCES,
  canonicalMediaKey,
  getPlaylistCreateProviders,
  matchesDetailPlaylist,
  playlistSubtitle,
  projectSidebarPlaylists,
} from "../utils/playlists";
import { BrandLogo } from "./BrandLogo";
import { NowPlayingSheet } from "./NowPlayingSheet";
import { PlayerBar } from "./PlayerBar";
import { PlaylistActionMenu, PlaylistViewPopover } from "./PlaylistActionMenu";
import { PlaylistModals } from "./PlaylistModals";
import type { PortalAnchor } from "./PortalMenu";
import { ProviderIcon, getMediaProviderDomain } from "./ProviderIcon";
import { EqBars, SpeakerPicker } from "./SpeakerPicker";

const SidebarThumb: React.FC<{ src: string | null; iconClass?: string }> = ({
  src,
  iconClass = "h-3.5 w-3.5",
}) => {
  const [broken, setBroken] = useState(false);
  useEffect(() => {
    setBroken(false);
  }, [src]);

  if (!src || broken) {
    return (
      <div className="flex h-full w-full items-center justify-center text-white/45">
        <Music className={iconClass} />
      </div>
    );
  }
  return (
    <img
      src={src}
      alt=""
      loading="lazy"
      decoding="async"
      onError={() => setBroken(true)}
      className="h-full w-full object-cover"
    />
  );
};

interface LayoutProps {
  children: React.ReactNode;
}

export const Layout: React.FC<LayoutProps> = ({ children }) => {
  const activeTab = useStore((s) => s.activeTab);
  const detailTarget = useStore((s) => s.detailTarget);
  const navigate = useStore((s) => s.navigate);
  const searchQuery = useStore((s) => s.searchQuery);
  const setSearchQuery = useStore((s) => s.setSearchQuery);
  const haNarrow = useStore((s) => s.haNarrow);
  const toasts = useStore((s) => s.toasts);
  const dismissToast = useStore((s) => s.dismissToast);
  const players = useStore((s) => s.players);
  const queues = useStore((s) => s.queues);
  const activePlayerId = useStore((s) => s.activePlayerId);
  const activePlayer = activePlayerId ? players[activePlayerId] : null;
  const activeQueue = activePlayerId ? queues[activePlayerId] : null;
  const activePalette = activePlayer?.current_media?.palette ?? null;
  const playlists = useStore((s) => s.playlists);
  const playlistsLoaded = useStore((s) => s.playlistsLoaded);
  const sidebarPrefs = useStore((s) => s.sidebarPrefs);
  const favoriteOverrides = useStore((s) => s.favoriteOverrides);
  const providers = useStore((s) => s.providers);
  const pendingPlay = useStore((s) => s.pendingPlay);
  const playingContext = useStore((s) => s.playingContext);
  const playMedia = useStore((s) => s.playMedia);
  const togglePlayPause = useStore((s) => s.togglePlayPause);
  const setPlaylistModal = useStore((s) => s.setPlaylistModal);
  const updateSidebarPrefs = useStore((s) => s.updateSidebarPrefs);
  const unhideAllPlaylists = useStore((s) => s.unhideAllPlaylists);

  const [railCollapsed, setRailCollapsed] = useState(false);
  const [mobileNavHidden, setMobileNavHidden] = useState(false);
  const [topScrolled, setTopScrolled] = useState(false);
  const [mainScrollbarWidth, setMainScrollbarWidth] = useState(0);
  const [viewAnchor, setViewAnchor] = useState<PortalAnchor | null>(null);
  const [rowMenu, setRowMenu] = useState<{ playlist: MediaItem; anchor: PortalAnchor } | null>(
    null
  );
  const searchInputRef = useRef<HTMLInputElement>(null);
  const mainRef = useRef<HTMLElement>(null);
  const asideRef = useRef<HTMLElement>(null);

  const sidebarAnchorRect = (btnEl: HTMLElement): DOMRect => {
    const r = btnEl.getBoundingClientRect();
    const asideRight = asideRef.current?.getBoundingClientRect().right ?? r.right;
    const right = Math.max(r.right, asideRight);
    return new DOMRect(r.left, r.top, right - r.left, r.height);
  };

  const projection = useMemo(
    () => projectSidebarPlaylists(playlists, sidebarPrefs, favoriteOverrides),
    [playlists, sidebarPrefs, favoriteOverrides]
  );
  const canCreatePlaylist = useMemo(
    () => getPlaylistCreateProviders(providers).length > 0,
    [providers]
  );
  const hasActiveSidebarFilters =
    sidebarPrefs.favoritesOnly || !sidebarPrefs.showBuiltInMixes || projection.hiddenCount > 0;

  // Measure <main>'s scrollbar width so the floating desktop header aligns 0px-exact with page content
  useEffect(() => {
    const el = mainRef.current;
    if (!el) return;

    const measure = () => {
      const sbw = Math.max(0, el.offsetWidth - el.clientWidth);
      setMainScrollbarWidth((prev) => (prev === sbw ? prev : sbw));
    };

    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    if (el.firstElementChild) ro.observe(el.firstElementChild);
    const mo = new MutationObserver(measure);
    mo.observe(el, { childList: true, subtree: true });
    return () => {
      ro.disconnect();
      mo.disconnect();
    };
  }, [activeTab, detailTarget]);

  // Reveal floating mobile pill and reset top-bar scroll state whenever switching views
  useEffect(() => {
    setMobileNavHidden(false);
    setTopScrolled((mainRef.current?.scrollTop ?? 0) > 10);
  }, [activeTab, detailTarget]);

  // Auto-hide mobile floating pill on scroll down; reveal immediately on scroll up;
  // track main scroll depth for progressive top-bar blur
  useEffect(() => {
    const container = mainRef.current;
    if (!container) return;

    const lastTopByEl = new WeakMap<HTMLElement, number>();
    let accum = 0;

    const onScroll = (e: Event) => {
      const el = e.target as HTMLElement | null;
      if (!el) return;

      if (el === container) {
        setTopScrolled(el.scrollTop > 10);
      }

      if (el.scrollHeight <= el.clientHeight + 24) return;
      const top = el.scrollTop;
      const prev = lastTopByEl.get(el);
      lastTopByEl.set(el, top);
      if (prev === undefined) return;

      const delta = top - prev;
      if (delta === 0) return;

      if (top <= 16) {
        accum = 0;
        setMobileNavHidden(false);
        return;
      }

      if (top + el.clientHeight >= el.scrollHeight - 12) {
        return;
      }

      if ((delta > 0 && accum < 0) || (delta < 0 && accum > 0)) {
        accum = 0;
      }
      accum += delta;

      if (accum >= 24) {
        setMobileNavHidden(true);
        accum = 0;
      } else if (accum <= -12) {
        setMobileNavHidden(false);
        accum = 0;
      }
    };

    container.addEventListener("scroll", onScroll, { capture: true, passive: true });
    return () => container.removeEventListener("scroll", onScroll, { capture: true });
  }, []);

  // Keyboard shortcut: `/` focuses search
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (
        e.key === "/" &&
        document.activeElement?.tagName !== "INPUT" &&
        document.activeElement?.tagName !== "TEXTAREA"
      ) {
        e.preventDefault();
        navigate("search");
        setTimeout(() => searchInputRef.current?.focus(), 20);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [navigate]);

  const navItems: Array<{
    id: NavTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: "home", label: "Home", icon: Home },
    { id: "explore", label: "Explore", icon: Compass },
    { id: "library", label: "Library", icon: Library },
    { id: "providers", label: "Providers", icon: Settings2 },
  ];
  const activeNavIndex = navItems.findIndex((item) => item.id === activeTab);

  const requestHaSidebarToggle = () => {
    try {
      window.parent.postMessage({ type: "tunema:toggle-sidebar" }, window.location.origin);
    } catch {
      // Standalone window
    }
  };

  return (
    <div className="relative flex h-full w-full flex-col overflow-hidden bg-[#030303] text-white">
      {/* Unified app-wide ambient artwork aura flowing seamlessly behind sidebar, header, and content */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-0"
        style={{ backgroundImage: paletteGradient(activePalette) }}
      />

      <div className="relative z-10 flex min-h-0 flex-1 overflow-hidden">
        {/* Desktop floating liquid-glass collapsible left sidebar */}
        <aside
          ref={asideRef}
          className={`liquid-glass-sidebar desktop-floating-sidebar hidden shrink-0 flex-col overflow-hidden rounded-[24px] transition-[width] duration-200 lg:flex ${
            railCollapsed ? "w-[68px]" : "w-[clamp(244px,15.5vw,304px)]"
          }`}
        >
          {/* Brand header (vertically centered with the floating desktop search bar) */}
          <div
            className={`flex h-14 shrink-0 items-center ${
              railCollapsed ? "justify-center px-2" : "justify-between px-4"
            }`}
          >
            <button
              type="button"
              onClick={() => navigate("home")}
              className="flex items-center gap-2.5 overflow-hidden"
            >
              <BrandLogo className="h-8 w-8 shrink-0" />
              {!railCollapsed && (
                <span className="truncate text-lg font-bold tracking-tight text-white">
                  TuneMA
                </span>
              )}
            </button>

            {!railCollapsed && (
              <button
                type="button"
                onClick={() => setRailCollapsed(true)}
                className="flex h-8 w-8 items-center justify-center rounded-full text-white/60 transition hover:bg-white/10 hover:text-white"
                title="Collapse sidebar"
                aria-label="Collapse sidebar"
              >
                <PanelLeftClose className="h-4 w-4" />
              </button>
            )}
          </div>

          {railCollapsed && (
            <div className="mb-2 flex justify-center">
              <button
                type="button"
                onClick={() => setRailCollapsed(false)}
                className="flex h-9 w-9 items-center justify-center rounded-full text-white/65 transition hover:bg-white/10 hover:text-white"
                title="Expand sidebar"
                aria-label="Expand sidebar"
              >
                <PanelLeftOpen className="h-4 w-4" />
              </button>
            </div>
          )}

          {/* Primary navigation */}
          <nav className="shrink-0 space-y-1 px-2.5 pt-0.5">
            {navItems.map(({ id, label, icon: Icon }) => {
              const active = activeTab === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => navigate(id)}
                  title={railCollapsed ? label : undefined}
                  className={`flex w-full items-center gap-3.5 rounded-[14px] px-3 py-2.5 text-[15px] font-medium transition ${
                    railCollapsed ? "justify-center px-0" : ""
                  } ${
                    active
                      ? "liquid-glass-nav-active text-white"
                      : "text-white/75 hover:bg-white/[0.08] hover:text-white"
                  }`}
                >
                  <Icon className="h-5 w-5 shrink-0" />
                  {!railCollapsed && <span className="truncate">{label}</span>}
                </button>
              );
            })}
          </nav>

          {/* Curated Sidebar Playlists (Expanded) */}
          {!railCollapsed && (
            <div className="mt-3 flex min-h-0 flex-1 flex-col">
              <div className="mx-3 mb-2 h-px shrink-0 bg-gradient-to-r from-transparent via-white/[0.12] to-transparent" />

              {/* Calm Playlists section header with Create (+) and Sort/Filter popover */}
              <div className="flex shrink-0 items-center justify-between gap-2 px-3.5 pb-1.5">
                <span className="truncate text-sm font-semibold text-white/85">Playlists</span>
                <div className="flex items-center gap-0.5">
                  {canCreatePlaylist && (
                    <button
                      type="button"
                      onClick={() => setPlaylistModal({ kind: "create" })}
                      className="flex h-7 w-7 items-center justify-center rounded-full text-white/60 transition hover:bg-white/[0.1] hover:text-white"
                      title="New playlist"
                      aria-label="New playlist"
                    >
                      <Plus className="h-4 w-4" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={(e) => {
                      const rect = sidebarAnchorRect(e.currentTarget);
                      setViewAnchor((prev) =>
                        prev ? null : { kind: "rect", rect, preferredSide: "right" }
                      );
                    }}
                    className={`relative flex h-7 w-7 items-center justify-center rounded-full transition ${
                      viewAnchor || hasActiveSidebarFilters
                        ? "bg-white/[0.12] text-white"
                        : "text-white/60 hover:bg-white/[0.1] hover:text-white"
                    }`}
                    title="Sort & filter playlists"
                    aria-label="Sort & filter playlists"
                    aria-expanded={Boolean(viewAnchor)}
                  >
                    <SlidersHorizontal className="h-3.5 w-3.5" />
                    {hasActiveSidebarFilters && (
                      <span
                        aria-hidden="true"
                        className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-[#ff1744]"
                      />
                    )}
                  </button>
                </div>
              </div>

              <div className="sidebar-scroll sidebar-scroll-fade flex-1 space-y-0.5 overflow-y-auto px-2 pb-6">
                {projection.visible.map((pl) => {
                  const key = canonicalMediaKey(pl);
                  const selected =
                    activeTab === "detail" && matchesDetailPlaylist(pl, detailTarget);
                  const pinned = projection.pinnedKeys.has(key);
                  const art = resolveImageUrl(pl, 80);
                  const provDomain = getMediaProviderDomain(pl);
                  const isPlLoading = isPlaylistCurrentlyLoading(pl, pendingPlay, activePlayerId);
                  const isPlPlaying =
                    !isPlLoading &&
                    isPlaylistCurrentlyPlaying(
                      pl,
                      playingContext,
                      activePlayerId,
                      activePlayer,
                      activeQueue
                    );
                  const plActive = isPlPlaying || isPlLoading;
                  const menuActive =
                    rowMenu?.playlist.uri === pl.uri && rowMenu?.playlist.item_id === pl.item_id;
                  const openPlaylist = () =>
                    navigate("detail", {
                      mediaType: "playlist",
                      itemId: pl.item_id,
                      provider: pl.provider,
                      fallbackItem: pl,
                    });

                  return (
                    <div
                      key={pl.uri}
                      onContextMenu={(e) => {
                        e.preventDefault();
                        setRowMenu({
                          playlist: pl,
                          anchor: { kind: "point", x: e.clientX, y: e.clientY },
                        });
                      }}
                      className={`group relative flex items-center gap-2.5 rounded-[14px] px-2 py-1.5 transition ${
                        selected
                          ? "liquid-glass-nav-active text-white"
                          : menuActive || plActive
                            ? "bg-white/[0.08] text-white"
                            : "text-white/85 hover:bg-white/[0.07] hover:text-white"
                      }`}
                    >
                      {/* Compact 32x32 artwork with live playing/loading indicator & 1-click hover Play/Pause */}
                      <div className="relative h-8 w-8 shrink-0 overflow-hidden rounded-lg bg-white/[0.08]">
                        <SidebarThumb src={art} />
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            if (isPlPlaying) {
                              void togglePlayPause();
                            } else {
                              void playMedia(pl, "replace", false, undefined, { playlist: pl });
                            }
                          }}
                          aria-label={isPlPlaying ? `Pause ${pl.name}` : `Play ${pl.name}`}
                          title={isPlPlaying ? `Pause ${pl.name}` : `Play ${pl.name}`}
                          className={`absolute inset-0 flex items-center justify-center bg-black/55 text-white transition ${
                            plActive
                              ? "opacity-100"
                              : "opacity-0 group-hover:opacity-100 focus-visible:opacity-100"
                          }`}
                        >
                          {isPlLoading ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin text-white" />
                          ) : isPlPlaying ? (
                            <>
                              <EqBars className="h-3 group-hover:hidden" />
                              <Pause className="hidden h-3.5 w-3.5 fill-current group-hover:block" />
                            </>
                          ) : (
                            <Play className="h-3.5 w-3.5 translate-x-[0.5px] fill-current" />
                          )}
                        </button>
                      </div>

                      {/* Title + clean subtitle with service provider icon */}
                      <button
                        type="button"
                        onClick={openPlaylist}
                        className="min-w-0 flex-1 text-left"
                      >
                        <div
                          className={`truncate text-sm font-medium leading-snug ${
                            plActive ? "text-[#ff4e6a]" : ""
                          }`}
                        >
                          {pl.name}
                        </div>
                        <div className="mt-0.5 flex items-center gap-1.5 truncate text-[13px] font-normal text-white/45">
                          {pinned && (
                            <Pin
                              className="h-3 w-3 shrink-0 text-[#ff4e6a]"
                              aria-label="Pinned"
                            />
                          )}
                          <ProviderIcon domain={provDomain} className="h-3.5 w-3.5" />
                          <span className="truncate">{playlistSubtitle(pl)}</span>
                        </div>
                      </button>

                      {/* Right-edge overlaid overflow trigger (never steals resting title width; touch-safe via hover:none) */}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          const rect = sidebarAnchorRect(e.currentTarget);
                          setRowMenu((prev) =>
                            prev && prev.playlist.uri === pl.uri
                              ? null
                              : {
                                  playlist: pl,
                                  anchor: { kind: "rect", rect, preferredSide: "right" },
                                }
                          );
                        }}
                        aria-label={`Options for ${pl.name}`}
                        title="Playlist options"
                        className={`absolute right-1.5 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-full bg-[#16161f]/85 text-white/75 shadow-sm backdrop-blur-md transition hover:bg-white/[0.18] hover:text-white [@media(hover:none)]:opacity-100 ${
                          menuActive
                            ? "opacity-100 text-white"
                            : "opacity-0 group-hover:opacity-100 group-focus-within:opacity-100"
                        }`}
                      >
                        <MoreVertical className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  );
                })}

                {/* Non-lockout empty state so users can always reset filters or restore hidden lists */}
                {playlistsLoaded && projection.visible.length === 0 && (
                  <div className="mx-1 mt-2 rounded-2xl border border-white/[0.08] bg-white/[0.03] px-3 py-4 text-center">
                    <p className="text-[13px] text-white/55">
                      {playlists.length === 0
                        ? "No playlists in your library yet."
                        : "No playlists match the current view."}
                    </p>
                    <div className="mt-2.5 flex flex-wrap justify-center gap-1.5">
                      {playlists.length === 0 && canCreatePlaylist ? (
                        <button
                          type="button"
                          onClick={() => setPlaylistModal({ kind: "create" })}
                          className="liquid-glass-chip inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-medium text-white/90"
                        >
                          <Plus className="h-3.5 w-3.5" /> New playlist
                        </button>
                      ) : (
                        <>
                          {(sidebarPrefs.favoritesOnly || !sidebarPrefs.showBuiltInMixes) && (
                            <button
                              type="button"
                              onClick={() =>
                                updateSidebarPrefs({
                                  favoritesOnly: DEFAULT_SIDEBAR_PREFERENCES.favoritesOnly,
                                  showBuiltInMixes: DEFAULT_SIDEBAR_PREFERENCES.showBuiltInMixes,
                                })
                              }
                              className="liquid-glass-chip inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-medium text-white/90"
                            >
                              <RotateCcw className="h-3 w-3" /> Reset filters
                            </button>
                          )}
                          {projection.hiddenCount > 0 && (
                            <button
                              type="button"
                              onClick={() => unhideAllPlaylists()}
                              className="liquid-glass-chip inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-medium text-white/90"
                            >
                              Show hidden ({projection.hiddenCount})
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Collapsed 68px rail: show ONLY pinned playlists as clean artwork tiles */}
          {railCollapsed && projection.pinned.length > 0 && (
            <div className="mt-3 flex min-h-0 flex-1 flex-col items-center">
              <div className="mb-2.5 h-px w-8 shrink-0 bg-white/[0.14]" />
              <div className="no-scrollbar flex flex-1 flex-col items-center gap-2 overflow-y-auto pb-4">
                {projection.pinned.map((pl) => {
                  const selected =
                    activeTab === "detail" && matchesDetailPlaylist(pl, detailTarget);
                  const art = resolveImageUrl(pl, 80);
                  const isPlLoading = isPlaylistCurrentlyLoading(pl, pendingPlay, activePlayerId);
                  const isPlPlaying =
                    !isPlLoading &&
                    isPlaylistCurrentlyPlaying(
                      pl,
                      playingContext,
                      activePlayerId,
                      activePlayer,
                      activeQueue
                    );
                  return (
                    <button
                      key={pl.uri}
                      type="button"
                      title={pl.name}
                      aria-label={pl.name}
                      onClick={() =>
                        navigate("detail", {
                          mediaType: "playlist",
                          itemId: pl.item_id,
                          provider: pl.provider,
                          fallbackItem: pl,
                        })
                      }
                      onContextMenu={(e) => {
                        e.preventDefault();
                        setRowMenu({
                          playlist: pl,
                          anchor: { kind: "point", x: e.clientX, y: e.clientY },
                        });
                      }}
                      className={`relative h-10 w-10 shrink-0 overflow-hidden rounded-xl bg-white/[0.08] transition hover:scale-105 ${
                        isPlPlaying || isPlLoading
                          ? "ring-2 ring-[#ff4e6a]"
                          : selected
                            ? "ring-2 ring-white/85"
                            : "ring-1 ring-white/12"
                      }`}
                    >
                      <SidebarThumb src={art} iconClass="h-4 w-4" />
                      {(isPlLoading || isPlPlaying) && (
                        <span className="absolute inset-0 flex items-center justify-center bg-black/55">
                          {isPlLoading ? (
                            <Loader2 className="h-4 w-4 animate-spin text-white" />
                          ) : (
                            <EqBars className="h-3.5" />
                          )}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Sign out footer (only when using per-browser login) */}
          {!railCollapsed && !maClient.bootstrap?.hasServerToken && (
            <div className="mt-auto px-2.5 pb-2.5 pt-1">
              <div className="mx-1 mb-2 h-px bg-gradient-to-r from-transparent via-white/[0.1] to-transparent" />
              <button
                type="button"
                onClick={() => maClient.logout()}
                className="flex w-full items-center gap-3 rounded-[14px] px-3 py-2 text-sm font-medium text-white/60 transition hover:bg-white/[0.08] hover:text-white"
              >
                <LogOut className="h-4 w-4" />
                <span>Sign out</span>
              </button>
            </div>
          )}
        </aside>

        {/* Main Column */}
        <div className="relative flex min-w-0 flex-1 flex-col overflow-hidden">
          {/* Frameless Floating Top Bar (aligned to the exact page content grid) */}
          <header className="pt-safe pointer-events-none absolute inset-x-0 top-0 z-20">
            {/* Feathered progressive glass blur that fades in smoothly when scrolling */}
            <div
              aria-hidden="true"
              className={`liquid-glass-top-blur pointer-events-none absolute inset-x-0 top-0 -bottom-5 transition-opacity duration-300 ${
                topScrolled ? "opacity-100" : "opacity-0"
              }`}
            />

            <div
              className="relative"
              style={
                mainScrollbarWidth > 0 ? { paddingRight: `${mainScrollbarWidth}px` } : undefined
              }
            >
              <div className="px-page-safe lg:pt-3 2xl:pt-4">
                <div className="flex h-14 w-full max-w-[1920px] items-center justify-between gap-3">
                  <div className="pointer-events-auto flex items-center gap-2.5 lg:hidden">
                    {haNarrow && (
                      <button
                        type="button"
                        onClick={requestHaSidebarToggle}
                        className="liquid-glass-orb flex h-10 w-10 items-center justify-center rounded-full text-white/90 transition hover:text-white active:scale-95"
                        aria-label="Home Assistant menu"
                      >
                        <Menu className="h-[19px] w-[19px]" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => navigate("home")}
                      className="flex items-center gap-2 drop-shadow-[0_2px_10px_rgba(0,0,0,0.45)]"
                    >
                      <BrandLogo className="h-7 w-7 shrink-0" />
                      <span className="text-lg font-bold tracking-tight text-white">TuneMA</span>
                    </button>
                  </div>

                  {/* Desktop translucent liquid-glass search bar aligned with page content */}
                  <div className="pointer-events-auto hidden max-w-xl flex-1 lg:block 2xl:max-w-[640px]">
                    <div className="relative">
                      <Search className="pointer-events-none absolute left-4 top-1/2 z-10 h-4 w-4 -translate-y-1/2 text-white/60" />
                      <input
                        ref={searchInputRef}
                        type="search"
                        value={searchQuery}
                        onFocus={() => {
                          if (activeTab !== "search") navigate("search");
                        }}
                        onChange={(e) => {
                          setSearchQuery(e.target.value);
                          if (activeTab !== "search") navigate("search");
                        }}
                        placeholder="Search songs, albums, artists, podcasts"
                        className="liquid-glass-input w-full rounded-full py-2.5 pl-11 pr-10 text-sm text-white placeholder-white/50 outline-none transition"
                      />
                      {searchQuery && (
                        <button
                          type="button"
                          onClick={() => setSearchQuery("")}
                          className="absolute right-3.5 top-1/2 -translate-y-1/2 text-neutral-300 hover:text-white"
                          aria-label="Clear search"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Mobile floating glass search orb (speaker selector lives once in PlayerBar) */}
                  <div className="pointer-events-auto flex items-center gap-1.5 lg:hidden">
                    <button
                      type="button"
                      onClick={() => navigate("search")}
                      className="liquid-glass-orb flex h-10 w-10 items-center justify-center rounded-full text-white/90 transition hover:text-white active:scale-95"
                      aria-label="Search"
                    >
                      <Search className="h-[19px] w-[19px]" />
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </header>

          {/* Scrollable main page */}
          <main ref={mainRef} className="min-h-0 flex-1 overflow-y-auto">
            {children}
          </main>
        </div>
      </div>

      {/* Persistent PlayerBar (Desktop bottom bar + Mobile floating glass mini-player) */}
      <PlayerBar variant="desktop" />

      {/* Mobile floating liquid-glass bottom dock (mini-player + compact pill navbar over scrolling content) */}
      <div className="pointer-events-none fixed inset-x-0 bottom-0 z-20 lg:hidden">
        {/* Soft translucent fade behind floating glass controls */}
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#030303]/90 via-[#030303]/42 to-transparent transition-all duration-300 ${
            mobileNavHidden ? "h-28" : "h-48"
          }`}
        />

        <div
          className="relative mx-auto flex w-full max-w-[420px] flex-col items-center gap-2.5"
          style={{
            paddingLeft: "calc(1.25rem + var(--safe-left))",
            paddingRight: "calc(1.25rem + var(--safe-right))",
            paddingBottom: "max(1.125rem, calc(var(--safe-bottom) - 0.125rem))",
          }}
        >
          <div
            className={`pointer-events-auto w-full transition-transform duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] ${
              mobileNavHidden ? "translate-y-[66px]" : "translate-y-0"
            }`}
          >
            <PlayerBar variant="mobile" />
          </div>

          <nav
            aria-label="Primary navigation"
            aria-hidden={mobileNavHidden}
            className={`liquid-glass-bar w-[256px] max-w-[calc(100%-2rem)] rounded-full p-[5px] transition-all duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] ${
              mobileNavHidden
                ? "pointer-events-none translate-y-[calc(100%+2.5rem)] scale-95 opacity-0"
                : "pointer-events-auto translate-y-0 scale-100 opacity-100"
            }`}
          >
            <div className="relative grid grid-cols-4 items-center">
              <div
                aria-hidden="true"
                className={`liquid-glass-pill pointer-events-none absolute inset-y-0 left-0 w-1/4 rounded-full transition-all duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] ${
                  activeNavIndex >= 0 ? "scale-100 opacity-100" : "scale-95 opacity-0"
                }`}
                style={{
                  transform: `translateX(${Math.max(0, activeNavIndex) * 100}%)`,
                }}
              />
              {navItems.map(({ id, label, icon: Icon }) => {
                const active = activeTab === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => navigate(id)}
                    tabIndex={mobileNavHidden ? -1 : undefined}
                    aria-label={label}
                    title={label}
                    aria-current={active ? "page" : undefined}
                    className={`relative z-10 flex h-[46px] items-center justify-center rounded-full transition-colors duration-200 ${
                      active ? "text-white" : "text-white/60 hover:text-white/90"
                    }`}
                  >
                    <Icon
                      className={`h-[21px] w-[21px] transition-transform duration-200 ${
                        active ? "scale-[1.08]" : ""
                      }`}
                    />
                  </button>
                );
              })}
            </div>
          </nav>
        </div>
      </div>

      {/* Fullscreen Now Playing, Speaker Switcher & Portaled Playlist Overlays */}
      <NowPlayingSheet />
      <SpeakerPicker />
      <PlaylistViewPopover anchor={viewAnchor} onClose={() => setViewAnchor(null)} />
      <PlaylistActionMenu
        playlist={rowMenu?.playlist ?? null}
        anchor={rowMenu?.anchor ?? null}
        onClose={() => setRowMenu(null)}
      />
      <PlaylistModals />

      {/* Toasts */}
      {toasts.length > 0 && (
        <div className="pointer-events-none fixed bottom-[calc(9.5rem+max(0.75rem,var(--safe-bottom)))] right-[calc(1rem+var(--safe-right))] z-50 flex flex-col gap-2 lg:bottom-24">
          {toasts.map((t) => (
            <div
              key={t.id}
              onClick={() => dismissToast(t.id)}
              className={`liquid-glass-popover pointer-events-auto cursor-pointer rounded-2xl px-4 py-2.5 text-sm font-medium ${
                t.tone === "error"
                  ? "border-red-400/35 text-red-100"
                  : t.tone === "success"
                    ? "border-emerald-400/30 text-white"
                    : "text-white/90"
              }`}
            >
              {t.message}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
