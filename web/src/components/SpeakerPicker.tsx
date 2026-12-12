import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowRightLeft,
  Check,
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  Laptop,
  Link2,
  Loader2,
  Pause,
  Play,
  Plus,
  Radio,
  Speaker,
  Volume2,
  X,
} from "lucide-react";
import { maClient, resolveImageUrl } from "../api/maClient";
import type { Player } from "../api/types";
import { useStore } from "../store/useStore";
import { formatPlayerLabel, playerCapabilities, providerBadgeLabel } from "../utils/format";
import { VolumeSlider } from "./VolumeSlider";

export const EqBars: React.FC<{ className?: string }> = ({ className = "" }) => (
  <span className={`inline-flex h-3.5 items-end gap-[2px] ${className}`} aria-hidden="true">
    <span className="eq-bar-1 h-full w-[3px] rounded-full bg-[#ff1744]" />
    <span className="eq-bar-2 h-full w-[3px] rounded-full bg-[#e5197c]" />
    <span className="eq-bar-3 h-full w-[3px] rounded-full bg-[#9b3bff]" />
  </span>
);

function cardAmbientStyle(player: Player | null): React.CSSProperties | undefined {
  const primary = player?.current_media?.palette?.primary || player?.current_media?.palette?.background_dark;
  const accent = player?.current_media?.palette?.accent || primary;
  if (!primary) return undefined;
  const [r1, g1, b1] = primary;
  const [r2, g2, b2] = accent || primary;
  return {
    backgroundImage: `radial-gradient(ellipse 95% 85% at 18% 0%, rgba(${r1}, ${g1}, ${b1}, 0.32) 0%, rgba(${r2}, ${g2}, ${b2}, 0.1) 52%, transparent 82%)`,
  };
}

export const SpeakerPicker: React.FC = () => {
  const open = useStore((s) => s.speakerPickerOpen);
  const setOpen = useStore((s) => s.setSpeakerPickerOpen);
  const playersMap = useStore((s) => s.players);
  const queuesMap = useStore((s) => s.queues);
  const activePlayerId = useStore((s) => s.activePlayerId);
  const selectPlayer = useStore((s) => s.selectPlayer);
  const togglePlayPause = useStore((s) => s.togglePlayPause);
  const transferQueue = useStore((s) => s.transferQueue);
  const navigate = useStore((s) => s.navigate);
  const sendspin = useStore((s) => s.sendspin);
  const toast = useStore((s) => s.toast);

  const [showHidden, setShowHidden] = useState(false);
  const [scrollState, setScrollState] = useState({ left: false, right: false });
  const stripRef = useRef<HTMLDivElement>(null);

  // Close with Escape
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        setOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, setOpen]);

  const allPlayers = useMemo(() => Object.values(playersMap), [playersMap]);

  const { visibleSpeakers, hiddenCount, localPlayer } = useMemo(() => {
    let local: Player | null = null;
    const visible: Player[] = [];
    let hidden = 0;

    for (const p of allPlayers) {
      if (sendspin.clientId && p.player_id === sendspin.clientId) {
        local = p;
        continue;
      }
      const isHidden =
        !p.enabled ||
        !p.available ||
        Boolean(p.hide_in_ui) ||
        (p.provider === "sendspin" && p.private);
      if (isHidden) {
        hidden += 1;
        if (showHidden) visible.push(p);
      } else {
        visible.push(p);
      }
    }

    visible.sort((a, b) => {
      if (a.player_id === activePlayerId) return -1;
      if (b.player_id === activePlayerId) return 1;
      if (a.playback_state === "playing" && b.playback_state !== "playing") return -1;
      if (b.playback_state === "playing" && a.playback_state !== "playing") return 1;
      return (a.display_name || a.name).localeCompare(b.display_name || b.name);
    });

    return { visibleSpeakers: visible, hiddenCount: hidden, localPlayer: local };
  }, [allPlayers, activePlayerId, sendspin.clientId, showHidden]);

  const activeQueue = activePlayerId ? queuesMap[activePlayerId] : null;
  const hasTransferableQueue = Boolean(
    activePlayerId && activeQueue && (activeQueue.items > 0 || activeQueue.current_item)
  );

  const localId = sendspin.clientId;
  const localSelected = Boolean(localId && activePlayerId === localId);
  const localConnected = Boolean(localPlayer && sendspin.connected && localPlayer.available);

  // Unified horizontal card order for desktop: active speaker leads, then playing rooms, then This browser, then remaining rooms
  const desktopEntries = useMemo(() => {
    const entries: Array<{ id: string; isLocal: boolean; player: Player | null }> = [];
    const localEntry = localId ? { id: localId, isLocal: true, player: localConnected ? localPlayer : null } : null;

    if (localEntry && localSelected) {
      entries.push(localEntry);
      for (const p of visibleSpeakers) {
        entries.push({ id: p.player_id, isLocal: false, player: p });
      }
      return entries;
    }

    let insertedLocal = false;
    for (const p of visibleSpeakers) {
      const isActiveOrPlaying = p.player_id === activePlayerId || p.playback_state === "playing";
      if (!insertedLocal && localEntry && !isActiveOrPlaying) {
        entries.push(localEntry);
        insertedLocal = true;
      }
      entries.push({ id: p.player_id, isLocal: false, player: p });
    }
    if (!insertedLocal && localEntry) {
      entries.push(localEntry);
    }
    return entries;
  }, [visibleSpeakers, localId, localConnected, localPlayer, localSelected, activePlayerId]);

  const updateScrollButtons = useCallback(() => {
    const el = stripRef.current;
    if (!el) return;
    const left = el.scrollLeft > 4;
    const right = el.scrollLeft + el.clientWidth < el.scrollWidth - 4;
    setScrollState((prev) => (prev.left === left && prev.right === right ? prev : { left, right }));
  }, []);

  useEffect(() => {
    if (!open) return;
    const el = stripRef.current;
    if (!el) return;
    updateScrollButtons();
    const ro = new ResizeObserver(updateScrollButtons);
    ro.observe(el);
    return () => ro.disconnect();
  }, [open, desktopEntries.length, updateScrollButtons]);

  const scrollStrip = (dir: -1 | 1) => {
    const el = stripRef.current;
    if (!el) return;
    el.scrollBy({ left: dir * 336, behavior: "smooth" });
  };

  const handleStripWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    const el = stripRef.current;
    if (!el || el.scrollWidth <= el.clientWidth + 4) return;
    if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
      el.scrollLeft += e.deltaY;
    }
  };

  const handleGroupToggle = async (leader: Player, memberId: string, grouped: boolean) => {
    try {
      await maClient.send(grouped ? "players/cmd/ungroup" : "players/cmd/group", {
        player_id: memberId,
        ...(grouped ? {} : { target_player: leader.player_id }),
      });
    } catch (err) {
      toast(err instanceof Error ? err.message : "Could not update speaker group", "error");
    }
  };

  if (!open) return null;

  const activePlayer = activePlayerId ? playersMap[activePlayerId] : null;
  const activeLabel = formatPlayerLabel(activePlayer, localSelected);
  const activeIsPlaying = (activeQueue?.state || activePlayer?.playback_state) === "playing";
  const playingCount = desktopEntries.filter((e) => e.player?.playback_state === "playing").length;

  const groupableMembers = activePlayer
    ? activePlayer.can_group_with
        .filter((id) => id !== activePlayer.player_id)
        .map((id) => playersMap[id])
        .filter((m): m is Player => Boolean(m && m.available && m.enabled))
    : [];

  const headerContext = activeIsPlaying
    ? playingCount > 1
      ? `Playing on ${activeLabel} and ${playingCount - 1} more`
      : `Playing on ${activeLabel}`
    : activePlayer || localSelected
      ? `${activeLabel} selected`
      : `${desktopEntries.length} ${desktopEntries.length === 1 ? "speaker" : "speakers"}`;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/55 backdrop-blur-[2px] lg:bottom-[74px] lg:bg-gradient-to-t lg:from-black/55 lg:via-black/18 lg:to-black/5 lg:px-5 lg:pb-4 lg:backdrop-blur-none"
      onClick={() => setOpen(false)}
    >
      {/* Floating Horizontal Liquid-Glass Stage (desktop) / Bottom Liquid-Glass Sheet (mobile) */}
      <div
        role="dialog"
        aria-label="Speakers"
        className="liquid-glass-stage animate-speaker-dock flex max-h-[84dvh] w-full flex-col overflow-hidden rounded-t-[28px] lg:max-h-none lg:w-fit lg:max-w-[min(1560px,calc(100vw-2.5rem))] lg:rounded-[28px]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Mobile grab handle */}
        <div className="flex justify-center pt-2.5 lg:hidden">
          <div className="h-1 w-10 rounded-full bg-white/25" />
        </div>

        {/* Header */}
        <div className="flex items-center justify-between gap-4 px-5 py-3.5 lg:px-6 lg:py-3.5">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/[0.09] text-white">
              <Speaker className="h-4 w-4" />
            </div>
            <div className="flex min-w-0 flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
              <h2 className="text-[17px] font-bold leading-tight tracking-tight text-white">
                Speakers
              </h2>
              <span className="truncate text-sm text-white/55">{headerContext}</span>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {hiddenCount > 0 && (
              <button
                type="button"
                onClick={() => setShowHidden((v) => !v)}
                className="hidden h-8 items-center gap-1.5 rounded-full border border-white/12 bg-white/[0.06] px-3 text-[13px] font-medium text-white/75 transition hover:border-white/22 hover:bg-white/[0.12] hover:text-white lg:inline-flex"
              >
                {showHidden ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                {showHidden ? "Hide unavailable" : `Show ${hiddenCount} hidden`}
              </button>
            )}

            {(scrollState.left || scrollState.right) && (
              <div className="hidden items-center gap-1 lg:flex">
                <button
                  type="button"
                  onClick={() => scrollStrip(-1)}
                  disabled={!scrollState.left}
                  className="flex h-8 w-8 items-center justify-center rounded-full border border-white/12 bg-white/[0.07] text-white transition hover:bg-white/[0.16] disabled:opacity-30"
                  aria-label="Scroll speakers left"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => scrollStrip(1)}
                  disabled={!scrollState.right}
                  className="flex h-8 w-8 items-center justify-center rounded-full border border-white/12 bg-white/[0.07] text-white transition hover:bg-white/[0.16] disabled:opacity-30"
                  aria-label="Scroll speakers right"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={() => setOpen(false)}
              className="flex h-8 w-8 items-center justify-center rounded-full bg-white/[0.07] text-white/70 transition hover:bg-white/[0.16] hover:text-white"
              aria-label="Close speaker picker"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Feathered divider matching desktop floating sidebar */}
        <div className="mx-5 h-px shrink-0 bg-gradient-to-r from-transparent via-white/[0.14] to-transparent lg:mx-6" />

        {/* DESKTOP: Horizontal Liquid-Glass Speaker Stage */}
        <div className="hidden lg:block">
          <div
            ref={stripRef}
            onScroll={updateScrollButtons}
            onWheel={handleStripWheel}
            className={`no-scrollbar flex items-stretch gap-3 overflow-x-auto scroll-smooth px-5 py-4 ${
              scrollState.left && scrollState.right
                ? "speaker-strip-fade-both"
                : scrollState.right
                  ? "speaker-strip-fade-right"
                  : scrollState.left
                    ? "speaker-strip-fade-left"
                    : ""
            }`}
          >
            {desktopEntries.map((entry) => {
              const p = entry.player;
              const selected = activePlayerId === entry.id;
              const canTransferHere = hasTransferableQueue && !selected;

              if (entry.isLocal && !p) {
                return (
                  <DesktopLocalStandbyCard
                    key={entry.id}
                    selected={selected}
                    connecting={sendspin.connecting}
                    error={sendspin.error}
                    subtitle={
                      sendspin.connecting
                        ? "Connecting…"
                        : sendspin.isIOS
                          ? "Plays while this tab stays open"
                          : sendspin.deviceName
                    }
                    label={formatPlayerLabel(localPlayer, true)}
                    canTransferHere={canTransferHere}
                    onSelect={() => {
                      selectPlayer(entry.id);
                      setOpen(false);
                    }}
                    onTransfer={() => {
                      if (activePlayerId) {
                        void transferQueue(activePlayerId, entry.id);
                        setOpen(false);
                      }
                    }}
                  />
                );
              }

              if (!p) return null;

              const canGroupWithActive = Boolean(
                activePlayer &&
                  p.player_id !== activePlayer.player_id &&
                  p.available &&
                  p.enabled &&
                  activePlayer.can_group_with.includes(p.player_id)
              );
              const isGroupedWithActive = Boolean(
                activePlayer &&
                  p.player_id !== activePlayer.player_id &&
                  activePlayer.group_members.includes(p.player_id)
              );
              const syncedToPlayer =
                p.synced_to && p.synced_to !== p.player_id ? playersMap[p.synced_to] : null;
              const groupedChildrenNames = p.group_members
                .filter((id) => id !== p.player_id)
                .map((id) => playersMap[id]?.display_name || playersMap[id]?.name)
                .filter((name): name is string => Boolean(name));

              return (
                <DesktopSpeakerCard
                  key={p.player_id}
                  player={p}
                  selected={selected}
                  isLocal={entry.isLocal}
                  localFallbackSubtitle={
                    sendspin.isIOS ? "Plays while this tab stays open" : sendspin.deviceName
                  }
                  canTransferHere={canTransferHere}
                  canGroupWithActive={canGroupWithActive}
                  isGroupedWithActive={isGroupedWithActive}
                  syncedToName={
                    syncedToPlayer ? formatPlayerLabel(syncedToPlayer, syncedToPlayer.player_id === localId) : null
                  }
                  groupedChildrenNames={groupedChildrenNames}
                  onSelect={() => {
                    selectPlayer(p.player_id);
                    setOpen(false);
                  }}
                  onTogglePlay={() => void togglePlayPause(p.player_id)}
                  onTransfer={() => {
                    if (activePlayerId) {
                      void transferQueue(activePlayerId, p.player_id);
                      setOpen(false);
                    }
                  }}
                  onToggleGroup={() => {
                    if (activePlayer) {
                      void handleGroupToggle(activePlayer, p.player_id, isGroupedWithActive);
                    } else if (syncedToPlayer) {
                      void handleGroupToggle(syncedToPlayer, p.player_id, true);
                    }
                  }}
                />
              );
            })}

            {visibleSpeakers.length === 0 && (
              <div className="flex w-[296px] shrink-0 flex-col items-center justify-center gap-3 rounded-[22px] border border-dashed border-white/15 bg-white/[0.03] p-5 text-center">
                <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-white/[0.08] text-white/70">
                  <Plus className="h-5 w-5" />
                </div>
                <div>
                  <div className="text-[15px] font-medium text-white">Add room speakers</div>
                  <p className="mt-0.5 text-[13px] text-white/55">
                    Connect Alexa, Sonos, Cast, or AirPlay in Providers.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setOpen(false);
                    navigate("providers");
                  }}
                  className="rounded-full bg-white/12 px-4 py-1.5 text-[13px] font-medium text-white transition hover:bg-white hover:text-black"
                >
                  Open Providers
                </button>
              </div>
            )}
          </div>
        </div>

        {/* MOBILE: Liquid-Glass Vertical Bottom Sheet */}
        <div className="flex-1 space-y-5 overflow-y-auto p-4 pb-[calc(1rem+var(--safe-bottom))] lg:hidden">
          {localId && (
            <div className="space-y-2.5">
              <div className="px-1 text-sm font-medium text-white/55">This device</div>

              {localConnected && localPlayer ? (
                <MobileSpeakerRow
                  player={localPlayer}
                  selected={localSelected}
                  canTransferHere={hasTransferableQueue && !localSelected}
                  isLocal
                  localFallbackSubtitle={
                    sendspin.isIOS ? "Plays while this tab stays open" : sendspin.deviceName
                  }
                  onSelect={() => {
                    selectPlayer(localId);
                    setOpen(false);
                  }}
                  onTogglePlay={() => void togglePlayPause(localId)}
                  onTransfer={() => {
                    if (activePlayerId) {
                      void transferQueue(activePlayerId, localId);
                      setOpen(false);
                    }
                  }}
                />
              ) : (
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => {
                    selectPlayer(localId);
                    setOpen(false);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      selectPlayer(localId);
                      setOpen(false);
                    }
                  }}
                  className={`cursor-pointer rounded-2xl p-3.5 transition ${
                    localSelected ? "liquid-glass-speaker-active" : "liquid-glass-speaker-card"
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-white/10 text-neutral-200">
                      {sendspin.connecting ? (
                        <Loader2 className="h-5 w-5 animate-spin" />
                      ) : (
                        <Laptop className="h-5 w-5" />
                      )}
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="truncate text-[15px] font-medium text-white">
                          {formatPlayerLabel(localPlayer, true)}
                        </span>
                        {localSelected && <Check className="h-4 w-4 shrink-0 text-white" />}
                      </div>
                      <div className="mt-0.5 truncate text-sm text-white/55">
                        {sendspin.connecting
                          ? "Connecting…"
                          : sendspin.isIOS
                            ? "Plays while this tab stays open"
                            : sendspin.deviceName}
                      </div>
                    </div>

                    {hasTransferableQueue && !localSelected && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          if (activePlayerId) {
                            void transferQueue(activePlayerId, localId);
                            setOpen(false);
                          }
                        }}
                        className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full bg-white/12 px-3 text-sm font-medium text-white transition hover:bg-white hover:text-black"
                        title="Move current queue here"
                      >
                        <ArrowRightLeft className="h-3.5 w-3.5" />
                        <span>Move</span>
                      </button>
                    )}
                  </div>
                  {sendspin.error && (
                    <p className="mt-2.5 text-sm text-red-400">{sendspin.error}</p>
                  )}
                </div>
              )}
            </div>
          )}

          <div className="space-y-2.5">
            <div className="flex items-center justify-between px-1">
              <span className="text-sm font-medium text-white/55">Other speakers</span>
              {hiddenCount > 0 && (
                <button
                  type="button"
                  onClick={() => setShowHidden((v) => !v)}
                  className="inline-flex items-center gap-1.5 text-sm text-white/60 hover:text-white"
                >
                  {showHidden ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  {showHidden ? "Hide unavailable" : `Show ${hiddenCount} hidden`}
                </button>
              )}
            </div>

            {visibleSpeakers.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-white/12 bg-white/[0.03] p-6 text-center text-sm text-white/55">
                No speakers available yet. Add a player provider in Providers.
              </div>
            ) : (
              <div className="space-y-2.5">
                {visibleSpeakers.map((p) => (
                  <MobileSpeakerRow
                    key={p.player_id}
                    player={p}
                    selected={activePlayerId === p.player_id}
                    canTransferHere={hasTransferableQueue && activePlayerId !== p.player_id}
                    onSelect={() => {
                      selectPlayer(p.player_id);
                      setOpen(false);
                    }}
                    onTogglePlay={() => void togglePlayPause(p.player_id)}
                    onTransfer={() => {
                      if (activePlayerId) {
                        void transferQueue(activePlayerId, p.player_id);
                        setOpen(false);
                      }
                    }}
                  />
                ))}
              </div>
            )}
          </div>

          {activePlayer && groupableMembers.length > 0 && (
            <div className="liquid-glass-speaker-card rounded-2xl p-4">
              <div className="mb-2.5 flex items-center gap-2 text-sm font-medium text-white/80">
                <Radio className="h-4 w-4" />
                Group with{" "}
                {formatPlayerLabel(
                  activePlayer,
                  Boolean(localId && activePlayer.player_id === localId)
                )}
              </div>
              <div className="flex flex-wrap gap-2">
                {groupableMembers.map((member) => {
                  const grouped = activePlayer.group_members.includes(member.player_id);
                  return (
                    <button
                      key={member.player_id}
                      type="button"
                      onClick={() => void handleGroupToggle(activePlayer, member.player_id, grouped)}
                      className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-sm font-medium transition ${
                        grouped
                          ? "bg-white text-black"
                          : "bg-white/10 text-neutral-200 hover:bg-white/20"
                      }`}
                    >
                      {grouped && <Check className="h-3.5 w-3.5" />}
                      {member.display_name || member.name}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

interface DesktopSpeakerCardProps {
  player: Player;
  selected: boolean;
  isLocal: boolean;
  localFallbackSubtitle?: string;
  canTransferHere: boolean;
  canGroupWithActive: boolean;
  isGroupedWithActive: boolean;
  syncedToName: string | null;
  groupedChildrenNames: string[];
  onSelect: () => void;
  onTogglePlay: () => void;
  onTransfer: () => void;
  onToggleGroup: () => void;
}

const DesktopSpeakerCard: React.FC<DesktopSpeakerCardProps> = ({
  player,
  selected,
  isLocal,
  localFallbackSubtitle,
  canTransferHere,
  canGroupWithActive,
  isGroupedWithActive,
  syncedToName,
  groupedChildrenNames,
  onSelect,
  onTogglePlay,
  onTransfer,
  onToggleGroup,
}) => {
  const art = resolveImageUrl(player.current_media?.image_url, 160);
  const playing = player.playback_state === "playing";
  const caps = playerCapabilities(player);
  const ambientStyle = cardAmbientStyle(player);
  const providerLabel = isLocal ? "This device" : providerBadgeLabel(player.provider);

  const subtitle = player.current_media?.title
    ? `${player.current_media.title}${
        player.current_media.artist ? ` · ${player.current_media.artist}` : ""
      }`
    : syncedToName
      ? `Synced with ${syncedToName}`
      : isLocal && localFallbackSubtitle
        ? localFallbackSubtitle
        : player.available
          ? "Ready"
          : "Offline";

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onSelect}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onSelect();
        }
      }}
      className={`group relative flex w-[312px] shrink-0 cursor-pointer flex-col justify-between gap-3.5 overflow-hidden rounded-[22px] p-4 transition-all duration-200 2xl:w-[324px] ${
        selected ? "liquid-glass-speaker-active" : "liquid-glass-speaker-card"
      } ${!player.available ? "opacity-55" : ""}`}
    >
      {/* Subtle album-art ambient glow inside card */}
      {ambientStyle ? (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-90"
          style={ambientStyle}
        />
      ) : art ? (
        <img
          src={art}
          alt=""
          aria-hidden="true"
          className="pointer-events-none absolute -top-6 left-0 h-32 w-full scale-125 object-cover opacity-[0.16] blur-2xl"
        />
      ) : null}

      {/* Signature TuneMA hairline highlight on selected card */}
      {selected && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-7 top-0 h-[2px] rounded-full bg-gradient-to-r from-[#ff1744] via-[#e5197c] to-[#9b3bff] opacity-90"
        />
      )}

      {/* Top row: Artwork/Icon + Room Name + Now Playing + Play/Pause */}
      <div className="relative z-10 flex items-center gap-3">
        <div className="relative h-[52px] w-[52px] shrink-0 overflow-hidden rounded-[14px] border border-white/10 bg-white/[0.08] shadow-md">
          {art ? (
            <img src={art} alt="" className="h-full w-full object-cover" loading="lazy" />
          ) : (
            <div className="flex h-full w-full items-center justify-center text-white/80">
              {isLocal ? <Laptop className="h-5 w-5" /> : <Speaker className="h-5 w-5" />}
            </div>
          )}
          {playing && (
            <div className="absolute inset-0 flex items-center justify-center bg-black/45">
              <EqBars />
            </div>
          )}
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <span className="truncate text-[15px] font-semibold leading-snug text-white">
              {formatPlayerLabel(player, isLocal)}
            </span>
            {selected && <Check className="h-4 w-4 shrink-0 text-white" />}
          </div>
          <div className="mt-0.5 truncate text-[13px] text-white/60">{subtitle}</div>
        </div>

        {player.available && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onTogglePlay();
            }}
            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition active:scale-95 ${
              playing
                ? "bg-white text-black shadow-md hover:bg-neutral-200"
                : "bg-white/[0.11] text-white hover:bg-white/[0.22]"
            }`}
            aria-label={playing ? "Pause" : "Play"}
            title={playing ? "Pause" : "Play"}
          >
            {playing ? (
              <Pause className="h-4 w-4 fill-current" />
            ) : (
              <Play className="h-4 w-4 translate-x-[0.5px] fill-current" />
            )}
          </button>
        )}
      </div>

      {/* Middle row: Quick Handoff / Group Sync / Quiet Room Context */}
      <div className="relative z-10 flex min-h-[32px] items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-1.5">
          {canTransferHere && player.available && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onTransfer();
              }}
              className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border border-white/14 bg-white/[0.1] px-3 text-[13px] font-medium text-white transition hover:border-white hover:bg-white hover:text-black"
              title="Move current queue to this speaker"
            >
              <ArrowRightLeft className="h-3.5 w-3.5" />
              <span>Move here</span>
            </button>
          )}

          {(canGroupWithActive || isGroupedWithActive) && player.available && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onToggleGroup();
              }}
              className={`inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border px-3 text-[13px] font-medium transition ${
                isGroupedWithActive
                  ? "border-white bg-white text-black hover:bg-neutral-200"
                  : "border-white/14 bg-white/[0.08] text-white/85 hover:border-white/30 hover:bg-white/[0.16] hover:text-white"
              }`}
              title={isGroupedWithActive ? "Remove from speaker group" : "Group with active speaker"}
            >
              {isGroupedWithActive ? (
                <Check className="h-3.5 w-3.5" />
              ) : (
                <Link2 className="h-3.5 w-3.5" />
              )}
              <span>{isGroupedWithActive ? "Grouped" : "Group"}</span>
            </button>
          )}

          {selected && groupedChildrenNames.length > 0 && (
            <span className="inline-flex min-w-0 items-center gap-1.5 truncate text-[13px] text-white/75">
              <Link2 className="h-3.5 w-3.5 shrink-0 text-white/60" />
              <span className="truncate">
                Synced with{" "}
                {groupedChildrenNames.length === 1
                  ? groupedChildrenNames[0]
                  : `${groupedChildrenNames.length} rooms`}
              </span>
            </span>
          )}

          {selected && groupedChildrenNames.length === 0 && (
            <span className="truncate text-[13px] text-white/50">
              {playing ? "Active output" : "Selected speaker"}
            </span>
          )}

          {!selected && !canTransferHere && !canGroupWithActive && !isGroupedWithActive && (
            <span className="truncate text-[13px] text-white/45">
              {player.available ? "Click to switch" : "Offline"}
            </span>
          )}
        </div>

        {providerLabel && (
          <span className="shrink-0 text-[13px] text-white/40">{providerLabel}</span>
        )}
      </div>

      {/* Bottom row: Full-width tactile Liquid Glass Volume Pill */}
      <div className="relative z-10">
        {caps.canVolume && player.available ? (
          <VolumeSlider player={player} variant="pill" showStepButtons />
        ) : (
          <div className="flex h-9 items-center justify-between rounded-full border border-white/[0.08] bg-white/[0.04] px-3.5 text-[13px] text-white/40">
            <span>{player.available ? "Fixed volume" : "Speaker offline"}</span>
            <Volume2 className="h-4 w-4 opacity-50" />
          </div>
        )}
      </div>
    </div>
  );
};

interface DesktopLocalStandbyCardProps {
  label: string;
  subtitle: string;
  selected: boolean;
  connecting: boolean;
  error: string | null;
  canTransferHere: boolean;
  onSelect: () => void;
  onTransfer: () => void;
}

const DesktopLocalStandbyCard: React.FC<DesktopLocalStandbyCardProps> = ({
  label,
  subtitle,
  selected,
  connecting,
  error,
  canTransferHere,
  onSelect,
  onTransfer,
}) => (
  <div
    role="button"
    tabIndex={0}
    onClick={onSelect}
    onKeyDown={(e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        onSelect();
      }
    }}
    className={`relative flex w-[312px] shrink-0 cursor-pointer flex-col justify-between gap-3.5 overflow-hidden rounded-[22px] p-4 transition-all duration-200 2xl:w-[324px] ${
      selected ? "liquid-glass-speaker-active" : "liquid-glass-speaker-card"
    }`}
  >
    {selected && (
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-7 top-0 h-[2px] rounded-full bg-gradient-to-r from-[#ff1744] via-[#e5197c] to-[#9b3bff] opacity-90"
      />
    )}

    <div className="relative z-10 flex items-center gap-3">
      <div className="flex h-[52px] w-[52px] shrink-0 items-center justify-center rounded-[14px] border border-white/10 bg-white/[0.08] text-white/85 shadow-md">
        {connecting ? (
          <Loader2 className="h-5 w-5 animate-spin" />
        ) : (
          <Laptop className="h-5 w-5" />
        )}
      </div>

      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5">
          <span className="truncate text-[15px] font-semibold leading-snug text-white">
            {label}
          </span>
          {selected && <Check className="h-4 w-4 shrink-0 text-white" />}
        </div>
        <div className="mt-0.5 truncate text-[13px] text-white/60">{subtitle}</div>
      </div>
    </div>

    <div className="relative z-10 flex min-h-[32px] items-center justify-between gap-2">
      <div className="flex min-w-0 items-center gap-1.5">
        {canTransferHere ? (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onTransfer();
            }}
            className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border border-white/14 bg-white/[0.1] px-3 text-[13px] font-medium text-white transition hover:border-white hover:bg-white hover:text-black"
            title="Move current queue to this browser"
          >
            <ArrowRightLeft className="h-3.5 w-3.5" />
            <span>Move here</span>
          </button>
        ) : (
          <span className="truncate text-[13px] text-white/50">
            {selected ? "Ready to play here" : "Instant browser playback"}
          </span>
        )}
      </div>
      <span className="shrink-0 text-[13px] text-white/40">This device</span>
    </div>

    <div className="relative z-10">
      {error ? (
        <div className="flex h-9 items-center rounded-full border border-red-400/25 bg-red-500/12 px-3.5 text-[13px] text-red-300">
          <span className="truncate">{error}</span>
        </div>
      ) : (
        <div className="flex h-9 items-center justify-between rounded-full border border-white/[0.09] bg-white/[0.05] px-3.5 text-[13px] text-white/55">
          <span>{connecting ? "Connecting audio…" : "Select to play in browser"}</span>
          <Volume2 className="h-4 w-4 opacity-60" />
        </div>
      )}
    </div>
  </div>
);

interface MobileSpeakerRowProps {
  player: Player;
  selected: boolean;
  canTransferHere: boolean;
  isLocal?: boolean;
  localFallbackSubtitle?: string;
  onSelect: () => void;
  onTogglePlay: () => void;
  onTransfer: () => void;
}

const MobileSpeakerRow: React.FC<MobileSpeakerRowProps> = ({
  player,
  selected,
  canTransferHere,
  isLocal = false,
  localFallbackSubtitle,
  onSelect,
  onTogglePlay,
  onTransfer,
}) => {
  const art = resolveImageUrl(player.current_media?.image_url, 128);
  const playing = player.playback_state === "playing";
  const caps = playerCapabilities(player);

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onSelect}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onSelect();
        }
      }}
      className={`cursor-pointer rounded-2xl p-3.5 transition ${
        selected ? "liquid-glass-speaker-active" : "liquid-glass-speaker-card"
      }`}
    >
      <div className="flex items-center gap-3">
        <div className="relative h-12 w-12 shrink-0 overflow-hidden rounded-xl bg-white/10">
          {art ? (
            <img src={art} alt="" className="h-full w-full object-cover" loading="lazy" />
          ) : (
            <div className="flex h-full w-full items-center justify-center text-neutral-300">
              {isLocal ? <Laptop className="h-5 w-5" /> : <Speaker className="h-5 w-5" />}
            </div>
          )}
          {playing && (
            <div className="absolute inset-0 flex items-center justify-center bg-black/45">
              <EqBars />
            </div>
          )}
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="truncate text-[15px] font-medium text-white">
              {formatPlayerLabel(player, isLocal)}
            </span>
            {selected && <Check className="h-4 w-4 shrink-0 text-white" />}
          </div>
          <div className="mt-0.5 truncate text-sm text-white/55">
            {player.current_media?.title
              ? `${player.current_media.title}${
                  player.current_media.artist ? ` · ${player.current_media.artist}` : ""
                }`
              : isLocal && localFallbackSubtitle
                ? localFallbackSubtitle
                : player.available
                  ? "Ready"
                  : "Offline"}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {canTransferHere && player.available && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onTransfer();
              }}
              className="inline-flex h-9 items-center gap-1.5 rounded-full bg-white/12 px-3 text-sm font-medium text-white transition hover:bg-white hover:text-black"
              title="Move current queue here"
            >
              <ArrowRightLeft className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Move</span>
            </button>
          )}
          {player.available && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onTogglePlay();
              }}
              className={`flex h-9 w-9 items-center justify-center rounded-full transition ${
                playing
                  ? "bg-white text-black hover:bg-neutral-200"
                  : "bg-white/12 text-white hover:bg-white/22"
              }`}
              aria-label={playing ? "Pause" : "Play"}
            >
              {playing ? (
                <Pause className="h-4 w-4 fill-current" />
              ) : (
                <Play className="h-4 w-4 translate-x-[0.5px] fill-current" />
              )}
            </button>
          )}
        </div>
      </div>

      {caps.canVolume && player.available && (
        <div className="mt-3">
          <VolumeSlider player={player} variant="pill" showStepButtons />
        </div>
      )}
    </div>
  );
};
