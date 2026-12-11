import React, { useEffect, useRef, useState } from "react";
import {
  Compass,
  Home,
  Library,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  Settings2,
  X,
} from "lucide-react";
import { maClient } from "../api/maClient";
import type { MediaItem } from "../api/types";
import { useStore, type NavTab } from "../store/useStore";
import { paletteGradient } from "../utils/format";
import { BrandLogo } from "./BrandLogo";
import { NowPlayingSheet } from "./NowPlayingSheet";
import { PlayerBar } from "./PlayerBar";
import { SpeakerPicker } from "./SpeakerPicker";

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
  const activePlayerId = useStore((s) => s.activePlayerId);
  const activePalette = activePlayerId ? players[activePlayerId]?.current_media?.palette : null;

  const [railCollapsed, setRailCollapsed] = useState(false);
  const [playlists, setPlaylists] = useState<MediaItem[]>([]);
  const [mobileNavHidden, setMobileNavHidden] = useState(false);
  const [topScrolled, setTopScrolled] = useState(false);
  const [mainScrollbarWidth, setMainScrollbarWidth] = useState(0);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const mainRef = useRef<HTMLElement>(null);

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

  // Load sidebar playlists once ready
  useEffect(() => {
    maClient
      .send<MediaItem[]>("music/playlists/library_items", { limit: 20, offset: 0 })
      .then((res) => setPlaylists(Array.isArray(res) ? res : []))
      .catch(() => {});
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

          {/* Sidebar playlists matching YouTube Music styling */}
          {!railCollapsed && playlists.length > 0 && (
            <div className="mt-3 flex min-h-0 flex-1 flex-col">
              <div className="mx-3 mb-2.5 h-px shrink-0 bg-gradient-to-r from-transparent via-white/[0.12] to-transparent" />
              <div className="sidebar-scroll sidebar-scroll-fade flex-1 space-y-0.5 overflow-y-auto px-2.5 pb-6">
                {playlists.map((pl) => {
                  const selected =
                    activeTab === "detail" &&
                    detailTarget?.mediaType === "playlist" &&
                    detailTarget.itemId === pl.item_id;
                  return (
                    <button
                      key={pl.uri}
                      type="button"
                      onClick={() =>
                        navigate("detail", {
                          mediaType: "playlist",
                          itemId: pl.item_id,
                          provider: pl.provider,
                          fallbackItem: pl,
                        })
                      }
                      className={`w-full rounded-[14px] px-3 py-2 text-left transition ${
                        selected
                          ? "liquid-glass-nav-active text-white"
                          : "text-white/80 hover:bg-white/[0.07] hover:text-white"
                      }`}
                    >
                      <div className="truncate text-sm font-medium leading-snug">{pl.name}</div>
                      {pl.owner && (
                        <div className="mt-0.5 truncate text-[13px] font-normal text-white/45">
                          {pl.owner}
                        </div>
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
                      <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-white/60" />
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

      {/* Fullscreen Now Playing + Speaker Switcher */}
      <NowPlayingSheet />
      <SpeakerPicker />

      {/* Toasts */}
      {toasts.length > 0 && (
        <div className="pointer-events-none fixed bottom-[calc(9.5rem+max(0.75rem,var(--safe-bottom)))] right-[calc(1rem+var(--safe-right))] z-50 flex flex-col gap-2 lg:bottom-24">
          {toasts.map((t) => (
            <div
              key={t.id}
              onClick={() => dismissToast(t.id)}
              className={`pointer-events-auto cursor-pointer rounded-xl border px-4 py-2.5 text-sm font-medium shadow-2xl backdrop-blur-md ${
                t.tone === "error"
                  ? "border-red-500/35 bg-red-950/90 text-red-100"
                  : t.tone === "success"
                    ? "border-emerald-500/30 bg-[#181818]/95 text-white"
                    : "border-white/15 bg-[#1a1a1a]/95 text-neutral-100"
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
