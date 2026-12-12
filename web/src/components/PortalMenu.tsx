import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

export type PortalAnchor =
  | { kind: "rect"; rect: DOMRect; preferredSide?: "right" | "bottom-left" | "bottom-right" }
  | { kind: "point"; x: number; y: number };

interface PortalMenuProps {
  anchor: PortalAnchor | null;
  onClose: () => void;
  widthClass?: string;
  children: React.ReactNode;
  ariaLabel?: string;
}

const VIEWPORT_PAD = 12;

export const PortalMenu: React.FC<PortalMenuProps> = ({
  anchor,
  onClose,
  widthClass = "w-56",
  children,
  ariaLabel = "Menu",
}) => {
  const menuRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number; ready: boolean }>({
    left: -9999,
    top: -9999,
    ready: false,
  });

  useLayoutEffect(() => {
    if (!anchor) return;
    const el = menuRef.current;
    if (!el) return;

    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const mw = el.offsetWidth || 224;
    const mh = el.offsetHeight || 220;

    let left = VIEWPORT_PAD;
    let top = VIEWPORT_PAD;

    if (anchor.kind === "point") {
      left = anchor.x + 2;
      top = anchor.y + 2;
      if (left + mw > vw - VIEWPORT_PAD) left = anchor.x - mw - 2;
      if (top + mh > vh - VIEWPORT_PAD) top = anchor.y - mh - 2;
    } else {
      const r = anchor.rect;
      const side = anchor.preferredSide ?? "bottom-right";
      if (side === "right") {
        left = r.right + 8;
        top = r.top - 4;
        if (left + mw > vw - VIEWPORT_PAD) {
          left = r.left - mw - 8;
        }
      } else if (side === "bottom-left") {
        left = r.left;
        top = r.bottom + 8;
      } else {
        // bottom-right aligned with trigger right edge
        left = r.right - mw;
        top = r.bottom + 8;
      }
      if (top + mh > vh - VIEWPORT_PAD) {
        top = Math.max(VIEWPORT_PAD, r.top - mh - 8);
      }
    }

    left = Math.max(VIEWPORT_PAD, Math.min(vw - mw - VIEWPORT_PAD, left));
    top = Math.max(VIEWPORT_PAD, Math.min(vh - mh - VIEWPORT_PAD, top));
    setPos({ left, top, ready: true });
  }, [anchor]);

  useEffect(() => {
    if (!anchor) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
      }
    };
    const onResize = () => onClose();
    const onScroll = (e: Event) => {
      // Allow scrolling inside the popover itself (e.g. hidden playlists list)
      if (menuRef.current && e.target instanceof Node && menuRef.current.contains(e.target)) {
        return;
      }
      onClose();
    };
    window.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("resize", onResize);
    window.addEventListener("scroll", onScroll, true);
    return () => {
      window.removeEventListener("keydown", onKeyDown, true);
      window.removeEventListener("resize", onResize);
      window.removeEventListener("scroll", onScroll, true);
    };
  }, [anchor, onClose]);

  if (!anchor) return null;

  return createPortal(
    <>
      <div
        className="fixed inset-0 z-[70]"
        onClick={(e) => {
          e.stopPropagation();
          onClose();
        }}
        onContextMenu={(e) => {
          e.preventDefault();
          e.stopPropagation();
          onClose();
        }}
      />
      <div
        ref={menuRef}
        role="menu"
        aria-label={ariaLabel}
        onClick={(e) => e.stopPropagation()}
        style={{
          left: `${pos.left}px`,
          top: `${pos.top}px`,
          visibility: pos.ready ? "visible" : "hidden",
        }}
        className={`liquid-glass-popover fixed z-[80] max-h-[calc(100vh-24px)] overflow-y-auto rounded-2xl p-1.5 text-white ${widthClass}`}
      >
        {children}
      </div>
    </>,
    document.body
  );
};
