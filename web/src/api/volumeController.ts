import type { Player } from "./types";

export interface VolumeTransport {
  setRemoteVolume: (playerId: string, volume: number) => Promise<void>;
  setLocalSendspinVolume?: (playerId: string, volume: number) => void;
}

export interface PlayerVolumeState {
  /** Displayed volume (0..100). */
  displayVolume: number;
  /** True when the player never reports live volume (e.g. Alexa) so value is locally remembered. */
  isEstimated: boolean;
  /** True while user is actively dragging. */
  isDragging: boolean;
  /** True while an RPC is in flight or queued. */
  isSyncing: boolean;
  /** True when this player uses commit-on-release mode instead of continuous drag calls. */
  commitOnRelease: boolean;
}

interface InternalSlot {
  lastCommitted: number;
  dragValue: number | null;
  isDragging: boolean;
  inFlight: boolean;
  pendingTarget: number | null;
  settleUntil: number;
  debounceTimer: ReturnType<typeof setTimeout> | null;
  stepTimer: ReturnType<typeof setTimeout> | null;
  throttleTimer: ReturnType<typeof setTimeout> | null;
  lastSentAt: number;
}

const STORAGE_KEY = "tunema:last_player_volumes_v1";
const ALEXA_SETTLE_MS = 3500;
const LOCAL_SETTLE_MS = 850;
const FAST_DRAG_THROTTLE_MS = 220;
const STEP_COALESCE_MS = 320;

export function isSlowCloudPlayer(player: Pick<Player, "provider" | "volume_level">): boolean {
  const prov = (player.provider || "").toLowerCase();
  if (prov.startsWith("alexa")) return true;
  if (player.volume_level === null || player.volume_level === undefined) return true;
  return false;
}

export function clampVolume(v: number): number {
  if (!Number.isFinite(v)) return 0;
  return Math.max(0, Math.min(100, Math.round(v)));
}

export interface RelativeDragResult {
  volume: number;
  nextAnchorX: number;
  nextAnchorVol: number;
}

/**
 * iOS-style relative drag volume math: dragging right/left adjusts from the
 * starting volume regardless of where on the bar the pointer landed, and
 * re-anchors cleanly at 0% / 100% so reversing direction responds immediately.
 */
export function computeRelativeDragVolume(
  anchorX: number,
  anchorVol: number,
  currentX: number,
  trackWidth: number
): RelativeDragResult {
  if (!Number.isFinite(trackWidth) || trackWidth <= 0) {
    const safeVol = clampVolume(anchorVol);
    return { volume: safeVol, nextAnchorX: anchorX, nextAnchorVol: safeVol };
  }
  const raw = anchorVol + ((currentX - anchorX) / trackWidth) * 100;
  if (raw <= 0) {
    return { volume: 0, nextAnchorX: currentX, nextAnchorVol: 0 };
  }
  if (raw >= 100) {
    return { volume: 100, nextAnchorX: currentX, nextAnchorVol: 100 };
  }
  return {
    volume: clampVolume(raw),
    nextAnchorX: anchorX,
    nextAnchorVol: anchorVol,
  };
}

function loadRememberedVolumes(): Record<string, number> {
  try {
    if (typeof localStorage === "undefined") return {};
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function saveRememberedVolume(playerId: string, volume: number): void {
  try {
    if (typeof localStorage === "undefined") return;
    const all = loadRememberedVolumes();
    all[playerId] = volume;
    localStorage.setItem(STORAGE_KEY, JSON.stringify(all));
  } catch {
    // Storage full or disabled; ignore gracefully.
  }
}

/**
 * Anti-spam, zero-lag adaptive volume controller.
 *
 * Design guarantees:
 * 1. Cloud / high-latency players (e.g. Alexa) receive ZERO RPCs during drag and
 *    EXACTLY ONE `players/cmd/volume_set` RPC on release.
 * 2. Single-flight serialization: at most 1 RPC is ever in flight per player;
 *    subsequent changes overwrite a single `pendingTarget` slot rather than queueing spam.
 * 3. Optimistic settle lock: stale server updates are ignored during drag and
 *    for a provider-tuned settle window after commit so the slider never snaps back.
 * 4. Null-volume persistence: players reporting `volume_level: null` remember
 *    the user's last committed volume instead of collapsing to 0.
 * 5. Step (+/-) and wheel events coalesce into a single RPC after 320ms.
 */
export class VolumeController {
  private slots = new Map<string, InternalSlot>();
  private remembered: Record<string, number>;
  private listeners = new Set<() => void>();
  private transport: VolumeTransport;
  private nowFn: () => number;

  constructor(transport: VolumeTransport, nowFn: () => number = () => Date.now()) {
    this.transport = transport;
    this.nowFn = nowFn;
    this.remembered = loadRememberedVolumes();
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private emit(): void {
    for (const l of this.listeners) l();
  }

  private getSlot(player: Pick<Player, "player_id" | "volume_level">): InternalSlot {
    let slot = this.slots.get(player.player_id);
    if (!slot) {
      const initial =
        typeof player.volume_level === "number"
          ? clampVolume(player.volume_level)
          : this.remembered[player.player_id] ?? 35;
      slot = {
        lastCommitted: initial,
        dragValue: null,
        isDragging: false,
        inFlight: false,
        pendingTarget: null,
        settleUntil: 0,
        debounceTimer: null,
        stepTimer: null,
        throttleTimer: null,
        lastSentAt: 0,
      };
      this.slots.set(player.player_id, slot);
    }
    return slot;
  }

  getView(player: Pick<Player, "player_id" | "provider" | "volume_level">): PlayerVolumeState {
    const slot = this.getSlot(player);
    const slow = isSlowCloudPlayer(player);
    const now = this.nowFn();
    const serverHasVolume = typeof player.volume_level === "number";

    let displayVolume: number;
    if (slot.isDragging && slot.dragValue !== null) {
      displayVolume = slot.dragValue;
    } else if (slot.inFlight || slot.pendingTarget !== null || slot.stepTimer !== null || now < slot.settleUntil) {
      displayVolume = slot.pendingTarget ?? slot.lastCommitted;
    } else if (serverHasVolume) {
      displayVolume = clampVolume(player.volume_level as number);
      slot.lastCommitted = displayVolume;
    } else {
      displayVolume = slot.lastCommitted;
    }

    return {
      displayVolume,
      isEstimated: !serverHasVolume,
      isDragging: slot.isDragging,
      isSyncing: slot.inFlight || slot.pendingTarget !== null || slot.stepTimer !== null,
      commitOnRelease: slow,
    };
  }

  beginDrag(player: Pick<Player, "player_id" | "provider" | "volume_level">, value: number): void {
    const slot = this.getSlot(player);
    const clamped = clampVolume(value);
    slot.isDragging = true;
    slot.dragValue = clamped;

    if (slot.stepTimer) {
      clearTimeout(slot.stepTimer);
      slot.stepTimer = null;
    }

    // Local Sendspin player responds in 0ms in Web Audio without touching server yet.
    if (player.provider === "sendspin") {
      this.transport.setLocalSendspinVolume?.(player.player_id, clamped);
    }

    this.emit();
  }

  updateDrag(player: Pick<Player, "player_id" | "provider" | "volume_level">, value: number): void {
    const slot = this.getSlot(player);
    const clamped = clampVolume(value);
    slot.isDragging = true;
    slot.dragValue = clamped;

    if (player.provider === "sendspin") {
      this.transport.setLocalSendspinVolume?.(player.player_id, clamped);
    }

    // Slow/cloud players (Alexa): STRICT ZERO network calls during drag.
    if (!isSlowCloudPlayer(player)) {
      const elapsed = this.nowFn() - slot.lastSentAt;
      if (elapsed >= FAST_DRAG_THROTTLE_MS && !slot.inFlight) {
        this.enqueueRemote(player, clamped);
      } else if (!slot.throttleTimer) {
        slot.throttleTimer = setTimeout(() => {
          slot.throttleTimer = null;
          if (slot.isDragging && slot.dragValue !== null) {
            this.enqueueRemote(player, slot.dragValue);
          }
        }, Math.max(40, FAST_DRAG_THROTTLE_MS - elapsed));
      }
    }

    this.emit();
  }

  endDrag(player: Pick<Player, "player_id" | "provider" | "volume_level">, finalValue?: number): void {
    const slot = this.getSlot(player);
    const target = clampVolume(
      finalValue !== undefined ? finalValue : slot.dragValue ?? slot.lastCommitted
    );
    slot.isDragging = false;
    slot.dragValue = null;

    if (slot.throttleTimer) {
      clearTimeout(slot.throttleTimer);
      slot.throttleTimer = null;
    }

    slot.lastCommitted = target;
    this.remembered[player.player_id] = target;
    saveRememberedVolume(player.player_id, target);

    if (player.provider === "sendspin") {
      this.transport.setLocalSendspinVolume?.(player.player_id, target);
    }

    this.enqueueRemote(player, target);
    this.emit();
  }

  /** Step volume (+/- delta) or scroll wheel with 320ms coalescing into ONE RPC. */
  nudge(player: Pick<Player, "player_id" | "provider" | "volume_level">, delta: number): number {
    const current = this.getView(player).displayVolume;
    const next = clampVolume(current + delta);
    const slot = this.getSlot(player);

    slot.lastCommitted = next;
    slot.pendingTarget = next;
    this.remembered[player.player_id] = next;
    saveRememberedVolume(player.player_id, next);

    if (player.provider === "sendspin") {
      this.transport.setLocalSendspinVolume?.(player.player_id, next);
    }

    if (slot.stepTimer) {
      clearTimeout(slot.stepTimer);
    }
    slot.stepTimer = setTimeout(() => {
      slot.stepTimer = null;
      const committed = slot.pendingTarget ?? slot.lastCommitted;
      slot.pendingTarget = null;
      this.enqueueRemote(player, committed);
      this.emit();
    }, STEP_COALESCE_MS);

    this.emit();
    return next;
  }

  private enqueueRemote(
    player: Pick<Player, "player_id" | "provider" | "volume_level">,
    target: number
  ): void {
    const slot = this.getSlot(player);
    const settleMs = isSlowCloudPlayer(player) ? ALEXA_SETTLE_MS : LOCAL_SETTLE_MS;
    slot.lastCommitted = target;
    slot.settleUntil = this.nowFn() + settleMs;

    if (slot.inFlight) {
      // Single-flight: keep ONLY the latest value, never build a backlog.
      slot.pendingTarget = target;
      return;
    }

    void this.flush(player, target);
  }

  private async flush(
    player: Pick<Player, "player_id" | "provider" | "volume_level">,
    target: number
  ): Promise<void> {
    const slot = this.getSlot(player);
    slot.inFlight = true;
    slot.lastSentAt = this.nowFn();
    this.emit();

    try {
      await this.transport.setRemoteVolume(player.player_id, target);
    } catch {
      // Errors are surfaced by caller/toast if needed; never deadlock the flight lock.
    } finally {
      slot.inFlight = false;
      const settleMs = isSlowCloudPlayer(player) ? ALEXA_SETTLE_MS : LOCAL_SETTLE_MS;
      slot.settleUntil = this.nowFn() + settleMs;

      const next = slot.pendingTarget;
      slot.pendingTarget = null;
      if (next !== null && next !== target) {
        void this.flush(player, next);
      } else {
        this.emit();
      }
    }
  }

  dispose(): void {
    for (const slot of this.slots.values()) {
      if (slot.debounceTimer) clearTimeout(slot.debounceTimer);
      if (slot.stepTimer) clearTimeout(slot.stepTimer);
      if (slot.throttleTimer) clearTimeout(slot.throttleTimer);
    }
    this.slots.clear();
    this.listeners.clear();
  }
}
