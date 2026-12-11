import React, { useEffect, useRef, useState } from "react";
import { Minus, Plus, Volume1, Volume2, VolumeX } from "lucide-react";
import type { Player } from "../api/types";
import { useStore, volumeController } from "../store/useStore";

interface VolumeSliderProps {
  player: Player;
  compact?: boolean;
  showStepButtons?: boolean;
  className?: string;
}

export const VolumeSlider: React.FC<VolumeSliderProps> = ({
  player,
  compact = false,
  showStepButtons = false,
  className = "",
}) => {
  const toggleMute = useStore((s) => s.toggleMute);
  const trackRef = useRef<HTMLDivElement>(null);
  const [, setTick] = useState(0);

  useEffect(() => {
    return volumeController.subscribe(() => setTick((t) => t + 1));
  }, []);

  const view = volumeController.getView(player);
  const muted = Boolean(player.volume_muted);
  const effectiveVol = muted ? 0 : view.displayVolume;

  const valueFromClientX = (clientX: number): number => {
    const el = trackRef.current;
    if (!el) return view.displayVolume;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return view.displayVolume;
    const ratio = (clientX - rect.left) / rect.width;
    return Math.max(0, Math.min(100, Math.round(ratio * 100)));
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    const next = valueFromClientX(e.clientX);
    volumeController.beginDrag(player, next);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
    e.stopPropagation();
    const next = valueFromClientX(e.clientX);
    volumeController.updateDrag(player, next);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
    e.stopPropagation();
    e.currentTarget.releasePointerCapture(e.pointerId);
    const next = valueFromClientX(e.clientX);
    volumeController.endDrag(player, next);
  };

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    const step = e.deltaY < 0 ? 5 : -5;
    volumeController.nudge(player, step);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "ArrowRight" || e.key === "ArrowUp") {
      e.preventDefault();
      volumeController.nudge(player, 5);
    } else if (e.key === "ArrowLeft" || e.key === "ArrowDown") {
      e.preventDefault();
      volumeController.nudge(player, -5);
    }
  };

  const VolumeIcon =
    muted || effectiveVol === 0 ? VolumeX : effectiveVol < 50 ? Volume1 : Volume2;

  return (
    <div
      className={`flex items-center gap-2 select-none ${className}`}
      onWheel={handleWheel}
      onClick={(e) => e.stopPropagation()}
    >
      <button
        type="button"
        onClick={() => void toggleMute(player.player_id)}
        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-neutral-300 transition hover:bg-white/10 hover:text-white"
        title={muted ? "Unmute" : "Mute"}
        aria-label={muted ? "Unmute" : "Mute"}
      >
        <VolumeIcon className="h-4 w-4" />
      </button>

      {showStepButtons && (
        <button
          type="button"
          onClick={() => volumeController.nudge(player, -5)}
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-white/[0.06] text-neutral-300 transition hover:bg-white/15 hover:text-white active:scale-95"
          aria-label="Volume down"
          title="Volume -5%"
        >
          <Minus className="h-3.5 w-3.5" />
        </button>
      )}

      <div
        ref={trackRef}
        role="slider"
        tabIndex={0}
        aria-label={`Volume for ${player.display_name || player.name}`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={effectiveVol}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onKeyDown={handleKeyDown}
        className={`group relative flex cursor-pointer touch-none items-center py-3 outline-none ${
          compact ? "w-24 sm:w-28" : "w-full min-w-[96px]"
        }`}
      >
        {/* Floating live pill while dragging */}
        {view.isDragging && (
          <div
            className="pointer-events-none absolute -top-7 z-30 -translate-x-1/2 whitespace-nowrap rounded-full bg-white px-2 py-0.5 text-[11px] font-semibold text-black shadow-lg"
            style={{ left: `${effectiveVol}%` }}
          >
            {effectiveVol}%
            {view.commitOnRelease && (
              <span className="ml-1 font-normal text-neutral-600">· release</span>
            )}
          </div>
        )}

        {/* Rail */}
        <div className="relative h-1 w-full overflow-hidden rounded-full bg-white/20 transition-all group-hover:h-1.5">
          <div
            className={`h-full rounded-full transition-colors ${
              view.isDragging ? "bg-[#ff0033]" : "bg-white group-hover:bg-white"
            }`}
            style={{ width: `${effectiveVol}%` }}
          />
        </div>

        {/* Thumb */}
        <div
          className={`pointer-events-none absolute top-1/2 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white shadow-md transition-transform ${
            view.isDragging
              ? "scale-125 ring-4 ring-white/25"
              : "scale-0 group-hover:scale-100 group-focus-visible:scale-100"
          }`}
          style={{ left: `${effectiveVol}%` }}
        />
      </div>

      {showStepButtons && (
        <button
          type="button"
          onClick={() => volumeController.nudge(player, 5)}
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-white/[0.06] text-neutral-300 transition hover:bg-white/15 hover:text-white active:scale-95"
          aria-label="Volume up"
          title="Volume +5%"
        >
          <Plus className="h-3.5 w-3.5" />
        </button>
      )}

      {!compact && (
        <span
          className="w-9 shrink-0 text-right text-xs tabular-nums text-neutral-400"
          title={
            view.isEstimated
              ? "Remembered volume (this speaker does not report live volume)"
              : "Current volume"
          }
        >
          {effectiveVol}%
          {view.isEstimated && <span className="ml-0.5 text-neutral-500">~</span>}
        </span>
      )}
    </div>
  );
};
