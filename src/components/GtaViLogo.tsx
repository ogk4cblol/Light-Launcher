import React from 'react';

/**
 * Clean, transparent stylized GTA VI wordmark SVG (no square background box,
 * so it sits directly over the cinematic full-bleed background).
 */
export const GtaViLogo: React.FC<{ className?: string }> = ({ className }) => {
  return (
    <svg
      className={className || 'game-logo-svg'}
      viewBox="0 0 320 175"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-label="Grand Theft Auto VI"
    >
      <defs>
        <linearGradient id="viSunsetGrad" x1="15%" y1="5%" x2="88%" y2="95%">
          <stop offset="0%" stopColor="#6366f1" />
          <stop offset="38%" stopColor="#a855f7" />
          <stop offset="68%" stopColor="#ec4899" />
          <stop offset="100%" stopColor="#fb923c" />
        </linearGradient>
        <linearGradient id="viRim" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="rgba(255,255,255,0.65)" />
          <stop offset="100%" stopColor="rgba(255,255,255,0.08)" />
        </linearGradient>
        <filter id="logoShadow" x="-15%" y="-15%" width="130%" height="140%">
          <feDropShadow dx="0" dy="10" stdDeviation="10" floodColor="#000000" floodOpacity="0.65" />
        </filter>
      </defs>

      <g filter="url(#logoShadow)">
        {/* Roman Numeral VI */}
        <path
          d="M16 14 H66 L108 118 L150 14 H196 L128 160 H84 L16 14 Z"
          fill="url(#viSunsetGrad)"
          stroke="#180d2c"
          strokeWidth="9"
          strokeLinejoin="round"
        />
        <path
          d="M210 14 H260 V160 H210 V14 Z"
          fill="url(#viSunsetGrad)"
          stroke="#180d2c"
          strokeWidth="9"
          strokeLinejoin="round"
        />
        {/* Subtle inner highlight rim */}
        <path
          d="M22 18 H63 L108 128 L153 18 H190"
          stroke="url(#viRim)"
          strokeWidth="2"
          strokeLinecap="round"
          opacity="0.7"
        />
        <line x1="215" y1="19" x2="255" y2="19" stroke="url(#viRim)" strokeWidth="2" opacity="0.7" />

        {/* Crisp white stacked wordmark */}
        <text
          x="74"
          y="70"
          fontFamily="'Segoe UI Black', 'Arial Black', Impact, sans-serif"
          fontSize="38"
          fontWeight="900"
          letterSpacing="-0.5"
          fill="#ffffff"
          stroke="#11091f"
          strokeWidth="8"
          paintOrder="stroke"
        >
          grand
        </text>
        <text
          x="90"
          y="106"
          fontFamily="'Segoe UI Black', 'Arial Black', Impact, sans-serif"
          fontSize="38"
          fontWeight="900"
          letterSpacing="-0.5"
          fill="#ffffff"
          stroke="#11091f"
          strokeWidth="8"
          paintOrder="stroke"
        >
          theft
        </text>
        <text
          x="104"
          y="142"
          fontFamily="'Segoe UI Black', 'Arial Black', Impact, sans-serif"
          fontSize="38"
          fontWeight="900"
          letterSpacing="-0.5"
          fill="#ffffff"
          stroke="#11091f"
          strokeWidth="8"
          paintOrder="stroke"
        >
          auto
        </text>
      </g>
    </svg>
  );
};
