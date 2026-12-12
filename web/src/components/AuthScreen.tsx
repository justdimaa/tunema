import React, { useState } from "react";
import { KeyRound, Loader2, LogIn } from "lucide-react";
import { maClient } from "../api/maClient";
import { BrandLogo } from "./BrandLogo";

export const AuthScreen: React.FC = () => {
  const [mode, setMode] = useState<"credentials" | "token">("credentials");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [token, setToken] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      if (mode === "credentials") {
        await maClient.loginWithCredentials(username.trim(), password);
      } else {
        await maClient.loginWithToken(token);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Sign-in failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="flex h-full w-full items-center justify-center overflow-y-auto bg-[#030303] px-4 pb-[calc(1.5rem+var(--safe-bottom))] pt-[calc(1.5rem+var(--safe-top))]"
      style={{
        backgroundImage:
          "radial-gradient(ellipse 75% 55% at 50% 0%, rgba(229, 25, 124, 0.22) 0%, rgba(155, 59, 255, 0.1) 48%, rgba(3, 3, 3, 0) 80%)",
      }}
    >
      <div className="liquid-glass-stage w-full max-w-sm rounded-[28px] p-7">
        <div className="mb-6 flex items-center gap-3">
          <BrandLogo className="h-11 w-11 shrink-0 drop-shadow-[0_0_16px_rgba(229,25,124,0.4)]" />
          <div>
            <h1 className="text-xl font-bold tracking-tight text-white">TuneMA</h1>
            <p className="text-sm text-white/55">
              Sign in to Music Assistant
              {maClient.serverInfo?.server_version
                ? ` v${maClient.serverInfo.server_version}`
                : ""}
            </p>
          </div>
        </div>

        <div className="mb-5 grid grid-cols-2 rounded-full bg-white/[0.06] p-1 text-sm font-medium">
          <button
            type="button"
            onClick={() => {
              setMode("credentials");
              setError(null);
            }}
            className={`rounded-full py-1.5 transition ${
              mode === "credentials" ? "bg-white text-black shadow-sm" : "text-white/70 hover:text-white"
            }`}
          >
            Account
          </button>
          <button
            type="button"
            onClick={() => {
              setMode("token");
              setError(null);
            }}
            className={`rounded-full py-1.5 transition ${
              mode === "token" ? "bg-white text-black shadow-sm" : "text-white/70 hover:text-white"
            }`}
          >
            Access Token
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {mode === "credentials" ? (
            <>
              <div>
                <label className="mb-1.5 block text-sm font-medium text-white/80">
                  Username
                </label>
                <input
                  type="text"
                  autoComplete="username"
                  required
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="admin"
                  className="liquid-glass-field w-full rounded-2xl px-3.5 py-2.5 text-sm text-white placeholder-white/35 outline-none"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-sm font-medium text-white/80">
                  Password
                </label>
                <input
                  type="password"
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="liquid-glass-field w-full rounded-2xl px-3.5 py-2.5 text-sm text-white placeholder-white/35 outline-none"
                />
              </div>
            </>
          ) : (
            <div>
              <label className="mb-1.5 block text-sm font-medium text-white/80">
                Long-lived Music Assistant Token
              </label>
              <input
                type="password"
                required
                value={token}
                onChange={(e) => setToken(e.target.value)}
                placeholder="Paste access token…"
                className="liquid-glass-field w-full rounded-2xl px-3.5 py-2.5 text-sm text-white placeholder-white/35 outline-none"
              />
            </div>
          )}

          {error && (
            <div className="rounded-2xl border border-red-400/30 bg-red-500/12 px-3.5 py-2.5 text-sm text-red-200">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={busy}
            className="flex w-full items-center justify-center gap-2 rounded-full bg-white py-2.5 text-sm font-semibold text-black shadow-md transition hover:bg-neutral-200 disabled:opacity-50"
          >
            {busy ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : mode === "credentials" ? (
              <LogIn className="h-4 w-4" />
            ) : (
              <KeyRound className="h-4 w-4" />
            )}
            {busy ? "Signing in…" : "Sign in"}
          </button>
        </form>

        <p className="mt-5 text-center text-[13px] leading-relaxed text-white/50">
          Your browser receives its own Music Assistant session token. You can also configure an
          optional shared token in Home Assistant → Devices &amp; Services → TuneMA.
        </p>
      </div>
    </div>
  );
};
