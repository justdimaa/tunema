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
  }

  connectedCallback() {
    window.addEventListener("message", this._onMessage);
    this._applyFullHeight();
    if (!this._iframe || !this.contains(this._iframe)) {
      this._bootstrapped = false;
      this._renderLoading();
      if (this._hass) {
        this._bootstrap();
      }
    }
  }

  _applyFullHeight() {
    // Home Assistant's <ha-panel-custom> host has height: auto by default,
    // which causes child percentage heights and iframes to collapse to 150px.
    const host = this.parentElement || this.getRootNode?.()?.host;
    if (host && host.tagName === "HA-PANEL-CUSTOM") {
      host.style.display = "block";
      host.style.width = "100%";
      host.style.height = "100%";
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
    });
  }

  disconnectedCallback() {
    window.removeEventListener("message", this._onMessage);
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
      this._iframe = iframe;
      this.innerHTML = "";
      this.appendChild(iframe);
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
