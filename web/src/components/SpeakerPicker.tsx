import React, { useMemo, useState } from "react";
import {
  ArrowRightLeft,
  Check,
  Eye,
  EyeOff,
  Headphones,
  Laptop,
  Pause,
  Play,
  Radio,
  Speaker,
  X,
} from "lucide-react";
import { maClient, resolveImageUrl } from "../api/maClient";
import type { Player } from "../api/types";
import { useStore } from "../store/useStore";
import { playerCapabilities, providerBadgeLabel } from "../utils/format";
import { VolumeSlider } from "./VolumeSlider";

export const EqBars: React.FC<{ className?: string }> = ({ className = "" }) => (
  <span className={`inline-flex h-3.5 items-end gap-[2px] ${className}`} aria-hidden="true">
    <span className="eq-bar-1 h-full w-[3px] rounded-full bg-[#ff0033]" />
    <span className="eq-bar-2 h-full w-[3px] rounded-full bg-[#ff0033]" />
    <span className="eq-bar-3 h-full w-[3px] rounded-full bg-[#ff0033]" />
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
  const enableLocal = useStore((s) => s.enableLocalPlayerAndSelect);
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

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 backdrop-blur-sm lg:items-end lg:justify-end lg:bg-black/35 lg:p-4 lg:pb-24"
      onClick={() => setOpen(false)}
    >
      <div
        className="flex max-h-[82dvh] w-full flex-col overflow-hidden rounded-t-3xl border border-white/10 bg-[#141414]/98 shadow-2xl lg:max-h-[70dvh] lg:w-[420px] lg:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Mobile grab handle */}
        <div className="flex justify-center pt-2.5 lg:hidden">
          <div className="h-1 w-10 rounded-full bg-white/20" />
        </div>

        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/[0.08] px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <Speaker className="h-5 w-5 text-white" />
            <div>
              <h2 className="text-base font-semibold leading-tight">Switch speaker</h2>
              <p className="text-xs text-neutral-400">
                Choose output, adjust volume, or transfer queue
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="flex h-8 w-8 items-center justify-center rounded-full text-neutral-400 hover:bg-white/10 hover:text-white"
            aria-label="Close speaker picker"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Content */}
        <div className="flex-1 space-y-4 overflow-y-auto p-4 pb-safe">
          {/* This Device (Browser Sendspin) */}
          <div>
            <div className="mb-2 flex items-center justify-between px-1">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-neutral-400">
                This device
              </span>
              {sendspin.connected && sendspin.codec && (
                <span className="rounded-full bg-white/10 px-2 py-0.5 text-[10px] font-medium uppercase text-neutral-300">
                  Sendspin · {sendspin.codec}
                </span>
              )}
            </div>

            {localPlayer && sendspin.connected ? (
              <SpeakerRow
                player={localPlayer}
                selected={activePlayerId === localPlayer.player_id}
                canTransferHere={
                  hasTransferableQueue && activePlayerId !== localPlayer.player_id
                }
                isLocal
                onSelect={() => {
                  selectPlayer(localPlayer.player_id);
                  setOpen(false);
                }}
                onTogglePlay={() => void togglePlayPause(localPlayer.player_id)}
                onTransfer={() => {
                  if (activePlayerId) {
                    void transferQueue(activePlayerId, localPlayer.player_id);
                    setOpen(false);
                  }
                }}
              />
            ) : (
              <div className="rounded-2xl border border-white/[0.08] bg-white/[0.03] p-3.5">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/10 text-white">
                      <Laptop className="h-5 w-5" />
                    </div>
                    <div>
                      <div className="text-sm font-medium text-white">Play on this browser</div>
                      <div className="text-xs text-neutral-400">
                        {sendspin.isIOS
                          ? "Active tab audio (for locked-screen iOS audio, use a native MA app)"
                          : "Direct low-latency audio via Sendspin"}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void enableLocal()}
                    className="shrink-0 rounded-full bg-white px-3.5 py-1.5 text-xs font-semibold text-black transition hover:bg-neutral-200 active:scale-95"
                  >
                    Enable
                  </button>
                </div>
                {sendspin.error && (
                  <p className="mt-2 text-xs text-red-400">{sendspin.error}</p>
                )}
              </div>
            )}
          </div>

          {/* Room Speakers */}
          <div>
            <div className="mb-2 flex items-center justify-between px-1">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-neutral-400">
                Speakers ({visibleSpeakers.length})
              </span>
              {hiddenCount > 0 && (
                <button
                  type="button"
                  onClick={() => setShowHidden((v) => !v)}
                  className="inline-flex items-center gap-1 text-[11px] text-neutral-400 hover:text-white"
                >
                  {showHidden ? <EyeOff className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
                  {showHidden ? "Hide offline/hidden" : `Show ${hiddenCount} hidden`}
                </button>
              )}
            </div>

            {visibleSpeakers.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-white/10 p-6 text-center text-sm text-neutral-400">
                No speakers available yet. Add a player provider in Settings.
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

          {/* Sync grouping — only displayed when the active player genuinely supports grouping */}
          {activePlayer && playerCapabilities(activePlayer).canGroup && (
            <div className="rounded-2xl border border-white/[0.08] bg-white/[0.03] p-3.5">
              <div className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-neutral-300">
                <Radio className="h-3.5 w-3.5" />
                Group with {activePlayer.display_name || activePlayer.name}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {activePlayer.can_group_with.map((memberId) => {
                  const member = playersMap[memberId];
                  if (!member) return null;
                  const grouped = activePlayer.group_members.includes(memberId);
                  return (
                    <button
                      key={memberId}
                      type="button"
                      onClick={() => void handleGroupToggle(activePlayer, memberId, grouped)}
                      className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium transition ${
                        grouped
                          ? "bg-white text-black"
                          : "bg-white/10 text-neutral-200 hover:bg-white/20"
                      }`}
                    >
                      {grouped && <Check className="h-3 w-3" />}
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
  onSelect: () => void;
  onTogglePlay: () => void;
  onTransfer: () => void;
}

const SpeakerRow: React.FC<SpeakerRowProps> = ({
  player,
  selected,
  canTransferHere,
  isLocal = false,
  onSelect,
  onTogglePlay,
  onTransfer,
}) => {
  const art = resolveImageUrl(player.current_media?.image_url, 128);
  const playing = player.playback_state === "playing";
  const caps = playerCapabilities(player);

  return (
    <div
      onClick={onSelect}
      className={`cursor-pointer rounded-2xl border p-3 transition ${
        selected
          ? "border-white/30 bg-white/[0.11]"
          : "border-white/[0.07] bg-white/[0.03] hover:border-white/15 hover:bg-white/[0.06]"
      }`}
    >
      <div className="flex items-center gap-3">
        {/* Artwork or speaker glyph */}
        <div className="relative h-11 w-11 shrink-0 overflow-hidden rounded-xl bg-white/10">
          {art ? (
            <img src={art} alt="" className="h-full w-full object-cover" loading="lazy" />
          ) : (
            <div className="flex h-full w-full items-center justify-center text-neutral-300">
              {isLocal ? <Headphones className="h-5 w-5" /> : <Speaker className="h-5 w-5" />}
            </div>
          )}
          {playing && (
            <div className="absolute inset-0 flex items-center justify-center bg-black/45">
              <EqBars />
            </div>
          )}
        </div>

        {/* Name & status */}
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="truncate text-sm font-semibold text-white">
              {player.display_name || player.name}
            </span>
            {selected && (
              <span className="rounded-full bg-white/20 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-white">
                Active
              </span>
            )}
          </div>
          <div className="flex items-center gap-1.5 text-xs text-neutral-400">
            <span className="truncate">
              {player.current_media?.title
                ? `${player.current_media.title}${
                    player.current_media.artist ? ` · ${player.current_media.artist}` : ""
                  }`
                : player.available
                  ? "Idle"
                  : "Offline"}
            </span>
          </div>
          <div className="mt-0.5 flex items-center gap-1.5 text-[10px] text-neutral-500">
            <span>{providerBadgeLabel(player.provider)}</span>
            {caps.isAlexa && <span>· commit-on-release volume</span>}
          </div>
        </div>

        {/* Actions */}
        <div className="flex shrink-0 items-center gap-1">
          {canTransferHere && player.available && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onTransfer();
              }}
              className="inline-flex h-8 items-center gap-1 rounded-full bg-white/10 px-2.5 text-[11px] font-medium text-white transition hover:bg-white hover:text-black"
              title="Transfer current queue here"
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
              className="flex h-8 w-8 items-center justify-center rounded-full bg-white/10 text-white transition hover:bg-white/20"
              aria-label={playing ? "Pause" : "Play"}
            >
              {playing ? (
                <Pause className="h-3.5 w-3.5 fill-current" />
              ) : (
                <Play className="h-3.5 w-3.5 translate-x-[0.5px] fill-current" />
              )}
            </button>
          )}
        </div>
      </div>

      {/* Inline non-spamming volume slider */}
      {caps.canVolume && player.available && (
        <div className="mt-2 border-t border-white/[0.06] pt-1.5">
          <VolumeSlider player={player} showStepButtons />
        </div>
      )}
    </div>
  );
};
