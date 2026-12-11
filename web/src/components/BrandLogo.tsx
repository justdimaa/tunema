import React, { useId } from "react";

interface BrandLogoProps {
  className?: string;
}

/**
 * TuneMA brand mark: five center-aligned rounded visualizer bars sweeping from
 * crimson red through magenta to violet.
 */
export const BrandLogo: React.FC<BrandLogoProps> = ({ className = "h-8 w-8" }) => {
  const gradId = useId();
  return (
    <svg
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient
          id={gradId}
          x1="5"
          y1="14"
          x2="59"
          y2="50"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor="#FF1744" />
          <stop offset="46%" stopColor="#E5197C" />
          <stop offset="78%" stopColor="#A82BFF" />
          <stop offset="100%" stopColor="#7C3AED" />
        </linearGradient>
      </defs>
      <rect x="5.2" y="22" width="7.2" height="20" rx="3.6" fill={`url(#${gradId})`} />
      <rect x="16.8" y="13" width="7.2" height="38" rx="3.6" fill={`url(#${gradId})`} />
      <rect x="28.4" y="6" width="7.2" height="52" rx="3.6" fill={`url(#${gradId})`} />
      <rect x="40.0" y="15" width="7.2" height="34" rx="3.6" fill={`url(#${gradId})`} />
      <rect x="51.6" y="21" width="7.2" height="22" rx="3.6" fill={`url(#${gradId})`} />
    </svg>
  );
};
