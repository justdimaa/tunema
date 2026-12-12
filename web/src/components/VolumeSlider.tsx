import React, { useEffect, useRef, useState } from "react";
import { Minus, Plus, Volume1, Volume2, VolumeX } from "lucide-react";
import type { Player } from "../api/types";
import { useStore, volumeController } from "../store/useStore";

interface VolumeSliderProps {
  player: Player;
  compact?: boolean;
  showStepButtons?: boolean;
  variant?: "line" | "pill";
  className?: string;
}

export const VolumeSlider: React.FC<VolumeSliderProps> = ({
  player,
  compact = false,
  showStepButtons = false,
  variant = "line",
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

  if (variant === "pill") {
    return (
      <div
        className={`flex items-center gap-1.5 select-none ${className}`}
        onWheel={handleWheel}
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={() => void toggleMute(player.player_id)}
          className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full transition ${
            muted
              ? "bg-[#ff1744]/20 text-[#ff5c7a] hover:bg-[#ff1744]/30"
              : "bg-white/[0.07] text-white/80 hover:bg-white/[0.16] hover:text-white"
          }`}
          title={muted ? "Unmute" : "Mute"}
          aria-label={muted ? "Unmute" : "Mute"}
        >
          <VolumeIcon className="h-4 w-4" />
        </button>

        {showStepButtons && (
          <button
            type="button"
            onClick={() => volumeController.nudge(player, -5)}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/[0.07] text-white/75 transition hover:bg-white/[0.16] hover:text-white active:scale-95"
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
          className="liquid-glass-volume-track group relative flex h-9 min-w-[96px] flex-1 cursor-pointer touch-none items-center overflow-hidden rounded-full outline-none focus-visible:ring-2 focus-visible:ring-white/40"
        >
          <div
            className={`pointer-events-none absolute inset-y-0 left-0 rounded-l-full transition-[background-color,opacity] ${
              effectiveVol >= 97 ? "rounded-r-full" : "rounded-r-[8px]"
            } ${
              view.isDragging
                ? "bg-gradient-to-r from-[#ff1744]/85 via-[#e5197c]/85 to-[#9b3bff]/85 shadow-[inset_0_1px_0_rgba(255,255,255,0.38)]"
                : "bg-gradient-to-r from-white/24 via-white/34 to-white/44 shadow-[inset_0_1px_0_rgba(255,255,255,0.34)] group-hover:from-white/28 group-hover:to-white/50"
            }`}
            style={{ width: `${effectiveVol}%` }}
          />
          <div className="pointer-events-none relative z-10 flex w-full items-center justify-end px-3">
            <span className="text-[13px] font-medium tabular-nums text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.45)]">
              {muted ? "Muted" : `${effectiveVol}%`}
            </span>
          </div>
        </div>

        {showStepButtons && (
          <button
            type="button"
            onClick={() => volumeController.nudge(player, 5)}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/[0.07] text-white/75 transition hover:bg-white/[0.16] hover:text-white active:scale-95"
            aria-label="Volume up"
            title="Volume +5%"
          >
            <Plus className="h-3.5 w-3.5" />
          </button>
        )}
      </div>
    );
  }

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
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/[0.06] text-neutral-300 transition hover:bg-white/15 hover:text-white active:scale-95"
          aria-label="Volume down"
          title="Volume -5%"
        >
          <Minus className="h-4 w-4" />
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
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/[0.06] text-neutral-300 transition hover:bg-white/15 hover:text-white active:scale-95"
          aria-label="Volume up"
          title="Volume +5%"
        >
          <Plus className="h-4 w-4" />
        </button>
      )}

      {!compact && (
        <span className="w-10 shrink-0 text-right text-sm tabular-nums text-neutral-300">
          {effectiveVol}%
        </span>
      )}
    </div>
  );
};
