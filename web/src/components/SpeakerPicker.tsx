import React, { useMemo, useState } from "react";
import {
  ArrowRightLeft,
  Check,
  Eye,
  EyeOff,
  Laptop,
  Loader2,
  Pause,
  Play,
  Radio,
  Speaker,
  X,
} from "lucide-react";
import { maClient, resolveImageUrl } from "../api/maClient";
import type { Player } from "../api/types";
import { useStore } from "../store/useStore";
import { formatPlayerLabel, playerCapabilities } from "../utils/format";
import { VolumeSlider } from "./VolumeSlider";

export const EqBars: React.FC<{ className?: string }> = ({ className = "" }) => (
  <span className={`inline-flex h-3.5 items-end gap-[2px] ${className}`} aria-hidden="true">
    <span className="eq-bar-1 h-full w-[3px] rounded-full bg-[#ff1744]" />
    <span className="eq-bar-2 h-full w-[3px] rounded-full bg-[#e5197c]" />
    <span className="eq-bar-3 h-full w-[3px] rounded-full bg-[#9b3bff]" />
  </span>
);

export const SpeakerPicker: React.FC = () => {
  const open = useStore((s) => s.speakerPickerOpen);
  const setOpen = useStore((s) => s.setSpeakerPickerOpen);
  const playersMap = useStore((s) => s.players);
  const queuesMap = useStore((s) => s.queues);
  const activePlayerId = useStore((s) => s.activePlayerId);
  const selectPlayer = useStore((s) => s.selectPlayer);
  const togglePlayPause = useStore((s) => s.togglePlayPause);
  const transferQueue = useStore((s) => s.transferQueue);
  const sendspin = useStore((s) => s.sendspin);
  const toast = useStore((s) => s.toast);

  const [showHidden, setShowHidden] = useState(false);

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
  const groupableMembers = activePlayer
    ? activePlayer.can_group_with
        .filter((id) => id !== activePlayer.player_id)
        .map((id) => playersMap[id])
        .filter((m): m is Player => Boolean(m && m.available && m.enabled))
    : [];

  const localId = sendspin.clientId;
  const localSelected = Boolean(localId && activePlayerId === localId);
  const localConnected = Boolean(localPlayer && sendspin.connected && localPlayer.available);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 backdrop-blur-sm lg:items-end lg:justify-end lg:bg-black/35 lg:p-4 lg:pb-24"
      onClick={() => setOpen(false)}
    >
      <div
        className="flex max-h-[82dvh] w-full flex-col overflow-hidden rounded-t-3xl border border-white/10 bg-[#141414]/98 shadow-2xl lg:max-h-[72dvh] lg:w-[440px] lg:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Mobile grab handle */}
        <div className="flex justify-center pt-2.5 lg:hidden">
          <div className="h-1 w-10 rounded-full bg-white/20" />
        </div>

        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/[0.08] px-5 py-4">
          <div className="flex items-center gap-3">
            <Speaker className="h-5 w-5 text-white" />
            <h2 className="text-lg font-bold leading-tight text-white">Speakers</h2>
          </div>
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="flex h-8 w-8 items-center justify-center rounded-full text-neutral-400 hover:bg-white/10 hover:text-white"
            aria-label="Close speaker picker"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Content */}
        <div className="flex-1 space-y-5 overflow-y-auto p-4 pb-[calc(1rem+var(--safe-bottom))] lg:pb-4">
          {/* This Device (Browser Audio — always directly selectable, auto-connects on select or play) */}
          {localId && (
            <div className="space-y-2.5">
              <div className="px-1 text-sm font-medium text-neutral-400">This device</div>

              {localConnected && localPlayer ? (
                <SpeakerRow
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
                  className={`cursor-pointer rounded-2xl border p-3.5 transition ${
                    localSelected
                      ? "border-white/30 bg-white/[0.11]"
                      : "border-white/[0.08] bg-white/[0.04] hover:border-white/18 hover:bg-white/[0.07]"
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
                      <div className="mt-0.5 truncate text-sm text-neutral-400">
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
                        className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full bg-white/10 px-3 text-sm font-medium text-white transition hover:bg-white hover:text-black"
                        title="Move current queue here"
                      >
                        <ArrowRightLeft className="h-3.5 w-3.5" />
                        <span className="hidden sm:inline">Move</span>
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

          {/* Room Speakers */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between px-1">
              <span className="text-sm font-medium text-neutral-400">Other speakers</span>
              {hiddenCount > 0 && (
                <button
                  type="button"
                  onClick={() => setShowHidden((v) => !v)}
                  className="inline-flex items-center gap-1.5 text-sm text-neutral-400 hover:text-white"
                >
                  {showHidden ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  {showHidden ? "Hide unavailable" : `Show ${hiddenCount} hidden`}
                </button>
              )}
            </div>

            {visibleSpeakers.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-white/10 p-6 text-center text-sm text-neutral-400">
                No speakers available yet. Add a player provider in Providers.
              </div>
            ) : (
              <div className="space-y-2.5">
                {visibleSpeakers.map((p) => (
                  <SpeakerRow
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

          {/* Sync grouping — only displayed when other groupable speakers exist */}
          {activePlayer && groupableMembers.length > 0 && (
            <div className="rounded-2xl border border-white/[0.08] bg-white/[0.04] p-4">
              <div className="mb-2.5 flex items-center gap-2 text-sm font-medium text-neutral-300">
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

interface SpeakerRowProps {
  player: Player;
  selected: boolean;
  canTransferHere: boolean;
  isLocal?: boolean;
  localFallbackSubtitle?: string;
  onSelect: () => void;
  onTogglePlay: () => void;
  onTransfer: () => void;
}

const SpeakerRow: React.FC<SpeakerRowProps> = ({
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
      className={`cursor-pointer rounded-2xl border p-3.5 transition ${
        selected
          ? "border-white/30 bg-white/[0.11]"
          : "border-white/[0.08] bg-white/[0.04] hover:border-white/18 hover:bg-white/[0.07]"
      }`}
    >
      <div className="flex items-center gap-3">
        {/* Artwork or speaker glyph */}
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

        {/* Name & current track */}
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="truncate text-[15px] font-medium text-white">
              {formatPlayerLabel(player, isLocal)}
            </span>
            {selected && <Check className="h-4 w-4 shrink-0 text-white" />}
          </div>
          <div className="mt-0.5 truncate text-sm text-neutral-400">
            {player.current_media?.title
              ? `${player.current_media.title}${
                  player.current_media.artist ? ` · ${player.current_media.artist}` : ""
                }`
              : isLocal && localFallbackSubtitle
                ? localFallbackSubtitle
                : player.available
                  ? "Idle"
                  : "Offline"}
          </div>
        </div>

        {/* Actions */}
        <div className="flex shrink-0 items-center gap-1.5">
          {canTransferHere && player.available && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onTransfer();
              }}
              className="inline-flex h-9 items-center gap-1.5 rounded-full bg-white/10 px-3 text-sm font-medium text-white transition hover:bg-white hover:text-black"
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
              className="flex h-9 w-9 items-center justify-center rounded-full bg-white/10 text-white transition hover:bg-white/20"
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

      {/* Inline non-spamming volume slider */}
      {caps.canVolume && player.available && (
        <div className="mt-2.5 border-t border-white/[0.06] pt-2">
          <VolumeSlider player={player} showStepButtons />
        </div>
      )}
    </div>
  );
};
