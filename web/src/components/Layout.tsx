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

  const [railCollapsed, setRailCollapsed] = useState(false);
  const [playlists, setPlaylists] = useState<MediaItem[]>([]);
  const searchInputRef = useRef<HTMLInputElement>(null);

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

  const requestHaSidebarToggle = () => {
    try {
      window.parent.postMessage({ type: "tunema:toggle-sidebar" }, window.location.origin);
    } catch {
      // Standalone window
    }
  };

  return (
    <div className="flex h-full w-full flex-col overflow-hidden bg-[#030303] text-white">
      <div className="flex min-h-0 flex-1 overflow-hidden">
        {/* Desktop YouTube Music collapsible left rail */}
        <aside
          className={`pt-safe pl-safe hidden shrink-0 flex-col border-r border-white/[0.08] bg-[#030303] transition-[width] duration-200 lg:flex ${
            railCollapsed ? "w-[74px]" : "w-[244px]"
          }`}
        >
          {/* Brand header */}
          <div className="flex h-16 shrink-0 items-center justify-between px-4">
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
                className="flex h-8 w-8 items-center justify-center rounded-full text-neutral-400 hover:bg-white/10 hover:text-white"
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
                className="flex h-9 w-9 items-center justify-center rounded-full text-neutral-400 hover:bg-white/10 hover:text-white"
                title="Expand sidebar"
                aria-label="Expand sidebar"
              >
                <PanelLeftOpen className="h-4 w-4" />
              </button>
            </div>
          )}

          {/* Primary navigation */}
          <nav className="shrink-0 space-y-1 px-2.5">
            {navItems.map(({ id, label, icon: Icon }) => {
              const active = activeTab === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => navigate(id)}
                  title={railCollapsed ? label : undefined}
                  className={`flex w-full items-center gap-4 rounded-xl px-3 py-2.5 text-[15px] font-medium transition ${
                    railCollapsed ? "justify-center px-0" : ""
                  } ${
                    active
                      ? "bg-white/[0.12] text-white"
                      : "text-neutral-200 hover:bg-white/[0.07] hover:text-white"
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
            <div className="mt-4 flex min-h-0 flex-1 flex-col border-t border-white/[0.08] px-2.5 pt-3">
              <div className="flex-1 space-y-0.5 overflow-y-auto pb-4">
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
                      className={`w-full rounded-xl px-3 py-2 text-left transition ${
                        selected
                          ? "bg-white/[0.12] text-white"
                          : "text-neutral-200 hover:bg-white/[0.07] hover:text-white"
                      }`}
                    >
                      <div className="truncate text-sm font-medium leading-snug">{pl.name}</div>
                      {pl.owner && (
                        <div className="mt-0.5 truncate text-[13px] font-normal text-neutral-400">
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
            <div className="mt-auto border-t border-white/[0.07] px-2.5 py-2.5">
              <button
                type="button"
                onClick={() => maClient.logout()}
                className="flex w-full items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium text-neutral-400 transition hover:bg-white/[0.07] hover:text-white"
              >
                <LogOut className="h-4 w-4" />
                <span>Sign out</span>
              </button>
            </div>
          )}
        </aside>

        {/* Main Column */}
        <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
          {/* Sticky Top Bar */}
          <header className="pt-safe pl-safe pr-safe z-20 shrink-0 border-b border-white/[0.06] bg-[#030303]/85 backdrop-blur-xl">
            <div className="flex h-14 items-center justify-between gap-3 px-4 sm:px-8 lg:h-16">
              <div className="flex items-center gap-2 lg:hidden">
                {haNarrow && (
                  <button
                    type="button"
                    onClick={requestHaSidebarToggle}
                    className="flex h-9 w-9 items-center justify-center rounded-full text-neutral-300 hover:bg-white/10"
                    aria-label="Home Assistant menu"
                  >
                    <Menu className="h-5 w-5" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => navigate("home")}
                  className="flex items-center gap-2"
                >
                  <BrandLogo className="h-7 w-7 shrink-0" />
                  <span className="text-lg font-bold tracking-tight">TuneMA</span>
                </button>
              </div>

              {/* Desktop YouTube Music search bar */}
              <div className="hidden max-w-xl flex-1 lg:block">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400" />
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
                    className="w-full rounded-xl border border-white/12 bg-[#161616] py-2.5 pl-11 pr-10 text-sm text-white placeholder-neutral-400 outline-none transition focus:border-white/30 focus:bg-[#1e1e1e]"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery("")}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-white"
                      aria-label="Clear search"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  )}
                </div>
              </div>

              {/* Mobile search quick action (speaker selector lives once in PlayerBar) */}
              <div className="flex items-center gap-1.5 lg:hidden">
                <button
                  type="button"
                  onClick={() => navigate("search")}
                  className="flex h-9 w-9 items-center justify-center rounded-full text-neutral-300 hover:bg-white/10 hover:text-white"
                  aria-label="Search"
                >
                  <Search className="h-5 w-5" />
                </button>
              </div>
            </div>
          </header>

          {/* Scrollable main page */}
          <main className="min-h-0 flex-1 overflow-y-auto">{children}</main>
        </div>
      </div>

      {/* Persistent PlayerBar (Desktop bottom bar + Mobile sticky mini-player) */}
      <PlayerBar />

      {/* Mobile bottom tab navigation */}
      <nav className="pb-safe pl-safe pr-safe z-20 shrink-0 border-t border-white/[0.08] bg-[#0d0d0d]/95 backdrop-blur-xl lg:hidden">
        <div className="grid grid-cols-4">
          {navItems.map(({ id, label, icon: Icon }) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => navigate(id)}
                className={`flex flex-col items-center justify-center gap-1 py-2 text-xs font-medium transition ${
                  active ? "text-white" : "text-neutral-400"
                }`}
              >
                <Icon className="h-5 w-5" />
                <span>{label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Fullscreen Now Playing + Speaker Switcher */}
      <NowPlayingSheet />
      <SpeakerPicker />

      {/* Toasts */}
      {toasts.length > 0 && (
        <div className="pointer-events-none fixed bottom-[calc(6rem+var(--safe-bottom))] right-[calc(1rem+var(--safe-right))] z-50 flex flex-col gap-2">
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
