import React, { useEffect } from "react";
import { Disc3, HardDrive, Layers, Speaker, Sparkles } from "lucide-react";
import type { ProviderType } from "../api/types";
import { useStore } from "../store/useStore";
import { providerBadgeLabel } from "../utils/format";
import {
  getActivePlaybackProviderDomains,
  getMediaProviderDomain,
  getMediaProviderDomains,
  normalizeProviderDomain,
} from "../utils/providers";

export {
  getActivePlaybackProviderDomains,
  getMediaProviderDomain,
  getMediaProviderDomains,
  normalizeProviderDomain,
};

interface ProviderIconProps {
  domain: string | null | undefined;
  category?: ProviderType;
  className?: string;
}

export const ProviderIcon: React.FC<ProviderIconProps> = ({
  domain,
  category,
  className = "h-3.5 w-3.5",
}) => {
  const normDomain = normalizeProviderDomain(domain);
  const dataUri = useStore((s) => (normDomain ? s.providerIcons[normDomain] : undefined));
  const manifest = useStore((s) => (normDomain ? s.manifests[normDomain] : undefined));
  const connection = useStore((s) => s.connection);
  const loadProviderIcons = useStore((s) => s.loadProviderIcons);

  useEffect(() => {
    if (normDomain && !dataUri && connection === "ready") {
      void loadProviderIcons([normDomain]);
    }
  }, [normDomain, dataUri, connection, loadProviderIcons]);

  if (!normDomain) return null;

  const label =
    normDomain === "builtin"
      ? "Music Assistant"
      : manifest?.name || providerBadgeLabel(normDomain);

  if (dataUri) {
    return (
      <img
        src={dataUri}
        alt=""
        title={label}
        aria-label={label}
        className={`${className} shrink-0 rounded-[3px] object-contain opacity-95`}
      />
    );
  }

  const effectiveType = category ?? manifest?.type;

  if (normDomain === "builtin" || effectiveType === "metadata") {
    return (
      <span title={label} aria-label={label} className="inline-flex shrink-0 text-sky-400/85">
        <Sparkles className={className} />
      </span>
    );
  }
  if (normDomain.startsWith("filesystem")) {
    return (
      <span title={label} aria-label={label} className="inline-flex shrink-0 text-white/60">
        <HardDrive className={className} />
      </span>
    );
  }
  if (effectiveType === "player") {
    return (
      <span title={label} aria-label={label} className="inline-flex shrink-0 text-white/65">
        <Speaker className={className} />
      </span>
    );
  }
  if (effectiveType === "plugin") {
    return (
      <span title={label} aria-label={label} className="inline-flex shrink-0 text-white/65">
        <Layers className={className} />
      </span>
    );
  }
  return (
    <span title={label} aria-label={label} className="inline-flex shrink-0 text-white/60">
      <Disc3 className={className} />
    </span>
  );
};

interface ProviderIconsProps {
  domains: string[];
  className?: string;
  max?: number;
}

export const ProviderIcons: React.FC<ProviderIconsProps> = ({
  domains,
  className = "h-3.5 w-3.5",
  max = 2,
}) => {
  if (!domains || domains.length === 0) return null;
  const shown = domains.slice(0, max);
  if (shown.length === 1) {
    return <ProviderIcon domain={shown[0]} className={className} />;
  }
  return (
    <span className="inline-flex shrink-0 items-center gap-1">
      {shown.map((dom) => (
        <ProviderIcon key={dom} domain={dom} className={className} />
      ))}
    </span>
  );
};
