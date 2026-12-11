import React, { useState } from "react";
import { AlertTriangle, ExternalLink, Eye, EyeOff } from "lucide-react";
import type { ConfigEntry } from "../api/types";

export function isEntryVisible(
  entry: ConfigEntry,
  values: Record<string, unknown>,
  showAdvanced: boolean
): boolean {
  if (entry.hidden) return false;
  if (entry.advanced && !showAdvanced) return false;
  if (entry.depends_on) {
    const depVal = values[entry.depends_on];
    if (entry.depends_on_value !== undefined && entry.depends_on_value !== null) {
      if (depVal !== entry.depends_on_value) return false;
    } else if (
      entry.depends_on_value_not !== undefined &&
      entry.depends_on_value_not !== null
    ) {
      if (depVal === entry.depends_on_value_not) return false;
    } else if (!depVal) {
      return false;
    }
  }
  return true;
}

interface ConfigEntryFieldProps {
  entry: ConfigEntry;
  value: unknown;
  error?: string;
  onChange: (key: string, value: unknown) => void;
  onInvokeAction?: (action: string) => void;
}

export const ConfigEntryField: React.FC<ConfigEntryFieldProps> = ({
  entry,
  value,
  error,
  onChange,
  onInvokeAction,
}) => {
  const [reveal, setReveal] = useState(false);

  if (entry.type === "divider") {
    return <hr className="my-2 border-white/10" />;
  }

  if (entry.type === "alert") {
    return (
      <div className="flex items-start gap-2.5 rounded-xl border border-amber-500/25 bg-amber-500/10 px-3.5 py-2.5 text-xs leading-relaxed text-amber-200">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
        <div>
          {entry.label && <div className="font-semibold">{entry.label}</div>}
          {entry.description && <div className="mt-0.5 text-amber-200/90">{entry.description}</div>}
        </div>
      </div>
    );
  }

  if (entry.type === "label") {
    return (
      <div className="rounded-xl bg-white/[0.04] px-3.5 py-2.5 text-xs leading-relaxed text-neutral-300">
        {entry.label && <div className="font-medium text-white">{entry.label}</div>}
        {entry.description && <div className="mt-1 text-neutral-400">{entry.description}</div>}
      </div>
    );
  }

  if (entry.type === "action") {
    return (
      <div className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-3">
        <div>
          <div className="text-sm font-medium text-white">
            {entry.label || entry.key.replace(/_/g, " ")}
          </div>
          {entry.description && (
            <p className="mt-0.5 text-xs text-neutral-400">{entry.description}</p>
          )}
        </div>
        <button
          type="button"
          onClick={() => onInvokeAction?.(entry.action || entry.key)}
          className="shrink-0 rounded-full bg-white px-4 py-1.5 text-xs font-semibold text-black hover:bg-neutral-200"
        >
          {entry.action_label || entry.label || "Run"}
        </button>
      </div>
    );
  }

  if (entry.type === "pairing_code") {
    return (
      <div className="rounded-xl border border-white/15 bg-black/50 p-4 text-center">
        {entry.label && <div className="text-xs text-neutral-400">{entry.label}</div>}
        <div className="mt-1.5 font-mono text-2xl font-bold tracking-[0.25em] text-white">
          {String(value ?? entry.default_value ?? "")}
        </div>
        {entry.description && (
          <p className="mt-1.5 text-xs text-neutral-400">{entry.description}</p>
        )}
      </div>
    );
  }

  const label = entry.label || entry.key.replace(/_/g, " ");

  if (entry.type === "boolean") {
    const checked = Boolean(value);
    return (
      <div className="flex items-start justify-between gap-4 rounded-xl border border-white/[0.07] bg-white/[0.02] px-3.5 py-2.5">
        <div className="min-w-0">
          <div className="text-sm font-medium text-white">{label}</div>
          {entry.description && (
            <p className="mt-0.5 text-xs leading-relaxed text-neutral-400">{entry.description}</p>
          )}
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={checked}
          disabled={entry.read_only}
          onClick={() => onChange(entry.key, !checked)}
          className={`relative mt-0.5 h-6 w-11 shrink-0 rounded-full transition ${
            checked ? "bg-white" : "bg-white/20"
          } disabled:opacity-40`}
        >
          <span
            className={`absolute left-0.5 top-0.5 h-5 w-5 rounded-full transition-transform ${
              checked ? "translate-x-5 bg-black" : "translate-x-0 bg-white"
            }`}
          />
        </button>
      </div>
    );
  }

  const hasOptions = Array.isArray(entry.options) && entry.options.length > 0;

  return (
    <div>
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <label className="text-xs font-medium text-neutral-200">
          {label}
          {entry.required && <span className="ml-1 text-[#ff4e6a]">*</span>}
        </label>
        {entry.help_link && (
          <a
            href={entry.help_link}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 text-[11px] text-neutral-400 hover:text-white"
          >
            Docs <ExternalLink className="h-3 w-3" />
          </a>
        )}
      </div>

      {hasOptions && entry.multi_value ? (
        <div className="flex flex-wrap gap-1.5">
          {entry.options!.map((opt) => {
            const arr = Array.isArray(value) ? value : [];
            const selected = arr.includes(opt.value);
            return (
              <button
                key={String(opt.value)}
                type="button"
                disabled={entry.read_only}
                onClick={() => {
                  const next = selected
                    ? arr.filter((v) => v !== opt.value)
                    : [...arr, opt.value];
                  onChange(entry.key, next);
                }}
                className={`rounded-full px-3 py-1 text-xs font-medium transition ${
                  selected
                    ? "bg-white text-black"
                    : "border border-white/12 bg-white/[0.05] text-neutral-300 hover:bg-white/10"
                }`}
              >
                {opt.title}
              </button>
            );
          })}
        </div>
      ) : hasOptions ? (
        <select
          value={String(value ?? "")}
          disabled={entry.read_only}
          onChange={(e) => {
            const raw = e.target.value;
            const match = entry.options!.find((o) => String(o.value) === raw);
            onChange(entry.key, match ? match.value : raw);
          }}
          className="w-full rounded-xl border border-white/12 bg-[#1a1a1a] px-3 py-2.5 text-sm text-white outline-none focus:border-white/40 disabled:opacity-50"
        >
          {entry.options!.map((opt) => (
            <option key={String(opt.value)} value={String(opt.value)} className="bg-[#1a1a1a]">
              {opt.title}
            </option>
          ))}
        </select>
      ) : entry.type === "integer" || entry.type === "float" ? (
        <input
          type="number"
          step={entry.type === "float" ? "any" : 1}
          min={entry.range?.[0]}
          max={entry.range?.[1]}
          disabled={entry.read_only}
          value={value === null || value === undefined ? "" : String(value)}
          onChange={(e) => {
            const raw = e.target.value;
            if (raw === "") onChange(entry.key, null);
            else onChange(entry.key, entry.type === "float" ? parseFloat(raw) : parseInt(raw, 10));
          }}
          className="w-full rounded-xl border border-white/12 bg-black/55 px-3 py-2 text-sm text-white outline-none focus:border-white/40 disabled:opacity-50"
        />
      ) : entry.type === "secure_string" ? (
        <div className="relative">
          <input
            type={reveal ? "text" : "password"}
            disabled={entry.read_only}
            value={String(value ?? "")}
            onChange={(e) => onChange(entry.key, e.target.value)}
            className="w-full rounded-xl border border-white/12 bg-black/55 py-2 pl-3 pr-10 text-sm text-white outline-none focus:border-white/40 disabled:opacity-50"
          />
          <button
            type="button"
            onClick={() => setReveal((r) => !r)}
            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-white"
            aria-label={reveal ? "Hide secret" : "Show secret"}
          >
            {reveal ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
          </button>
        </div>
      ) : entry.type === "splitted_string" ? (
        <input
          type="text"
          disabled={entry.read_only}
          value={Array.isArray(value) ? value.join(", ") : String(value ?? "")}
          onChange={(e) =>
            onChange(
              entry.key,
              e.target.value
                .split(",")
                .map((s) => s.trim())
                .filter(Boolean)
            )
          }
          placeholder="Comma-separated values…"
          className="w-full rounded-xl border border-white/12 bg-black/55 px-3 py-2 text-sm text-white outline-none focus:border-white/40 disabled:opacity-50"
        />
      ) : (
        <input
          type={entry.type === "url" ? "url" : "text"}
          disabled={entry.read_only}
          value={String(value ?? "")}
          onChange={(e) => onChange(entry.key, e.target.value)}
          className="w-full rounded-xl border border-white/12 bg-black/55 px-3 py-2 text-sm text-white outline-none focus:border-white/40 disabled:opacity-50"
        />
      )}

      {entry.description && (
        <p className="mt-1 text-[11px] leading-relaxed text-neutral-400">{entry.description}</p>
      )}
      {error && <p className="mt-1 text-xs text-red-400">{error}</p>}
    </div>
  );
};
