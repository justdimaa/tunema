/**
 * Minimal Home Assistant custom panel shell for TuneMA.
 * Uses only HA's stable public WebSocket API (hass.callWS) to obtain a single-use
 * bootstrap code, then mounts TuneMA inside a full-bleed same-origin iframe.
 */
class TuneMAPanel extends HTMLElement {
  constructor() {
    super();
    this._bootstrapped = false;
    this._onMessage = this._handleMessage.bind(this);
    this._onResize = this._syncSafeArea.bind(this);
    this._savedHostStyle = null;
    this._hostEl = null;
    this._resizeObserver = null;
    this._docObserver = null;
    this._safeProbe = null;
  }

  connectedCallback() {
    window.addEventListener("message", this._onMessage);
    window.addEventListener("resize", this._onResize);
    window.addEventListener("orientationchange", this._onResize);
    window.visualViewport?.addEventListener("resize", this._onResize);

    if (typeof ResizeObserver !== "undefined" && !this._resizeObserver) {
      this._resizeObserver = new ResizeObserver(this._onResize);
      this._resizeObserver.observe(this);
    }
    if (typeof MutationObserver !== "undefined" && !this._docObserver) {
      this._docObserver = new MutationObserver(this._onResize);
      this._docObserver.observe(document.documentElement, {
        attributes: true,
        attributeFilter: ["style", "class"],
      });
    }

    this._applyFullHeight();
    if (!this._iframe || !this.contains(this._iframe)) {
      this._bootstrapped = false;
      this._renderLoading();
      if (this._hass) {
        this._bootstrap();
      }
    } else {
      this._syncSafeArea();
    }
  }

  _applyFullHeight() {
    // Home Assistant's <ha-panel-custom> host has height: auto by default and,
    // when handle_safe_area is false (e.g. older HA or pre-restart), adds outer
    // safe-area padding with HA's background color. Make TuneMA true edge-to-edge
    // so our header and bottom nav reach under the iOS/Android system bars cleanly.
    const host = this.parentElement || this.getRootNode?.()?.host;
    if (host && host.tagName === "HA-PANEL-CUSTOM") {
      if (!this._savedHostStyle) {
        this._savedHostStyle = {
          display: host.style.display,
          width: host.style.width,
          height: host.style.height,
          padding: host.style.padding,
          paddingTop: host.style.paddingTop,
          paddingRight: host.style.paddingRight,
          paddingBottom: host.style.paddingBottom,
          paddingLeft: host.style.paddingLeft,
          margin: host.style.margin,
          backgroundColor: host.style.backgroundColor,
        };
      }
      this._hostEl = host;
      host.style.display = "block";
      host.style.width = "100%";
      host.style.height = "100%";
      host.style.padding = "0";
      host.style.margin = "0";
      host.style.backgroundColor = "#030303";
    }
    this.style.display = "block";
    this.style.width = "100%";
    this.style.height = "100%";
    this.style.overflow = "hidden";
    this.style.background = "#030303";

    // Defensive fallback if an HA theme/wrapper still lacks a definite height
    requestAnimationFrame(() => {
      const h = this.getBoundingClientRect().height;
      if (h < 250) {
        this.style.height = "100dvh";
      }
      this._syncSafeArea();
    });
  }

  disconnectedCallback() {
    window.removeEventListener("message", this._onMessage);
    window.removeEventListener("resize", this._onResize);
    window.removeEventListener("orientationchange", this._onResize);
    window.visualViewport?.removeEventListener("resize", this._onResize);
    this._resizeObserver?.disconnect();
    this._resizeObserver = null;
    this._docObserver?.disconnect();
    this._docObserver = null;

    if (this._hostEl && this._savedHostStyle) {
      const s = this._savedHostStyle;
      this._hostEl.style.display = s.display;
      this._hostEl.style.width = s.width;
      this._hostEl.style.height = s.height;
      this._hostEl.style.padding = s.padding;
      this._hostEl.style.paddingTop = s.paddingTop;
      this._hostEl.style.paddingRight = s.paddingRight;
      this._hostEl.style.paddingBottom = s.paddingBottom;
      this._hostEl.style.paddingLeft = s.paddingLeft;
      this._hostEl.style.margin = s.margin;
      this._hostEl.style.backgroundColor = s.backgroundColor;
      this._savedHostStyle = null;
      this._hostEl = null;
    }
  }

  _ensureSafeAreaProbe() {
    if (!this._safeProbe) {
      const probe = document.createElement("div");
      probe.setAttribute("aria-hidden", "true");
      probe.style.cssText =
        "position:fixed;top:0;left:0;width:0;height:0;visibility:hidden;pointer-events:none;" +
        "padding-top:var(--safe-area-inset-top,env(safe-area-inset-top,0px));" +
        "padding-bottom:var(--safe-area-inset-bottom,env(safe-area-inset-bottom,0px));" +
        "padding-left:var(--safe-area-content-inset-left,var(--safe-area-inset-left,env(safe-area-inset-left,0px)));" +
        "padding-right:var(--safe-area-content-inset-right,var(--safe-area-inset-right,env(safe-area-inset-right,0px)));";
      this._safeProbe = probe;
    }
    if (!this.contains(this._safeProbe)) {
      this.appendChild(this._safeProbe);
    }
    return this._safeProbe;
  }

  _computeSafeAreaInsets() {
    const probe = this._ensureSafeAreaProbe();
    const cs = getComputedStyle(probe);
    const haTop = parseFloat(cs.paddingTop) || 0;
    const haBottom = parseFloat(cs.paddingBottom) || 0;
    const haLeft = parseFloat(cs.paddingLeft) || 0;
    const haRight = parseFloat(cs.paddingRight) || 0;

    const rect = this.getBoundingClientRect();
    const vw = window.innerWidth || document.documentElement.clientWidth || 0;
    const vh = window.innerHeight || document.documentElement.clientHeight || 0;
    const hasLayout = rect.width > 0 && rect.height > 0 && vw > 0 && vh > 0;

    const resolveEdge = (haVal, outerOffset) => {
      if (hasLayout && outerOffset >= 1) {
        // Panel is already inset from this screen edge; subtract outer offset so the
        // iframe never applies a second safe-area inset on top of HA's wrapper.
        return `${Math.max(0, Math.round(haVal - outerOffset))}px`;
      }
      // Panel reaches this screen edge: forward HA's resolved inset (covers Android
      // --app-safe-area-inset-* and iOS), or leave unset so iframe env() applies directly.
      return haVal > 0 ? `${Math.round(haVal)}px` : null;
    };

    return {
      top: resolveEdge(haTop, Math.max(0, rect.top)),
      bottom: resolveEdge(haBottom, Math.max(0, vh - rect.bottom)),
      left: resolveEdge(haLeft, Math.max(0, rect.left)),
      right: resolveEdge(haRight, Math.max(0, vw - rect.right)),
    };
  }

  _syncSafeArea() {
    const iframe = this._iframe;
    if (!iframe) return;
    const insets = this._computeSafeAreaInsets();
    try {
      const root = iframe.contentDocument?.documentElement;
      if (root) {
        for (const [edge, val] of Object.entries(insets)) {
          const prop = `--tunema-safe-${edge}`;
          if (val === null) root.style.removeProperty(prop);
          else root.style.setProperty(prop, val);
        }
      }
    } catch {
      // Cross-origin guard
    }
    try {
      iframe.contentWindow?.postMessage(
        { type: "tunema:safe-area", insets },
        window.location.origin
      );
    } catch {
      // Ignore before iframe is ready
    }
  }

  set hass(hass) {
    this._hass = hass;
    if (this.isConnected && !this._bootstrapped) {
      this._bootstrap();
    }
  }

  set narrow(value) {
    this._narrow = Boolean(value);
    if (this._iframe?.contentWindow) {
      this._iframe.contentWindow.postMessage(
        { type: "tunema:ha-narrow", narrow: this._narrow },
        window.location.origin
      );
    }
    this._syncSafeArea();
  }

  _handleMessage(event) {
    if (event.origin !== window.location.origin || !event.data) return;
    if (event.data.type === "tunema:toggle-sidebar") {
      this.dispatchEvent(
        new CustomEvent("hass-toggle-menu", { bubbles: true, composed: true })
      );
    } else if (event.data.type === "tunema:ready") {
      this._iframe?.contentWindow?.postMessage(
        { type: "tunema:ha-narrow", narrow: Boolean(this._narrow) },
        window.location.origin
      );
      this._syncSafeArea();
    }
  }

  _renderLoading() {
    this.innerHTML = `
      <div style="display:flex;align-items:center;justify-content:center;width:100%;height:100%;background:#030303;color:#aaa;font-family:system-ui,-apple-system,sans-serif;font-size:14px;">
        Loading TuneMA…
      </div>
    `;
  }

  async _bootstrap() {
    if (!this._hass || this._bootstrapped) return;
    this._bootstrapped = true;

    try {
      const res = await this._hass.callWS({ type: "tunema/create_session" });
      const bootstrapUrl = `/api/tunema/auth/bootstrap?code=${encodeURIComponent(res.code)}`;

      const params = new URLSearchParams(window.location.search);
      if (params.get("standalone") === "1") {
        window.location.replace(bootstrapUrl);
        return;
      }

      const iframe = document.createElement("iframe");
      iframe.src = bootstrapUrl;
      iframe.title = "TuneMA";
      iframe.setAttribute("allow", "autoplay; clipboard-write; fullscreen");
      iframe.style.cssText =
        "border:0;width:100%;height:100%;display:block;background:#030303;";
      iframe.addEventListener("load", () => this._syncSafeArea());
      this._iframe = iframe;
      this.innerHTML = "";
      this.appendChild(iframe);
      this._ensureSafeAreaProbe();
      this._syncSafeArea();
    } catch (err) {
      this._bootstrapped = false;
      this.innerHTML = `
        <div style="display:flex;flex-direction:column;gap:12px;align-items:center;justify-content:center;width:100%;height:100%;background:#030303;color:#e5e5e5;font-family:system-ui,-apple-system,sans-serif;padding:24px;text-align:center;">
          <div style="font-size:16px;font-weight:600;">Could not start TuneMA session</div>
          <div style="font-size:13px;color:#999;max-width:420px;">${String(err?.message || err)}</div>
          <button id="tunema-retry" style="background:#fff;color:#030303;border:0;border-radius:999px;padding:8px 18px;font-weight:600;cursor:pointer;">Retry</button>
        </div>
      `;
      this.querySelector("#tunema-retry")?.addEventListener("click", () => {
        this._renderLoading();
        this._bootstrap();
      });
    }
  }
}

if (!customElements.get("tunema-panel")) {
  customElements.define("tunema-panel", TuneMAPanel);
}
