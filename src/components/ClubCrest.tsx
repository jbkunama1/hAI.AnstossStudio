import React from 'react';
import { CrestConfig } from '../types/game';

interface ClubCrestProps {
  crest: CrestConfig;
  shortName: string;
  size?: number;
  className?: string;
}

export const ClubCrest: React.FC<ClubCrestProps> = ({ crest, shortName, size = 36, className = '' }) => {
  const clipId = React.useId();

  if (crest.customLogoDataUrl) {
    return (
      <img
        src={crest.customLogoDataUrl}
        alt={shortName}
        width={size}
        height={size}
        referrerPolicy="no-referrer"
        style={{ width: size, height: size }}
        className={`shrink-0 object-contain rounded-md select-none ${className}`}
      />
    );
  }

  const renderShapePath = () => {
    switch (crest.shape) {
      case 'circle':
        return 'M50,6 A44,44 0 1,1 49.9,6 Z';
      case 'diamond':
        return 'M50,5 L93,50 L50,95 L7,50 Z';
      case 'crest':
        return 'M14,10 L86,10 L86,52 C86,74 50,94 50,94 C50,94 14,74 14,52 Z';
      case 'shield':
      default:
        return 'M15,12 C35,6 65,6 85,12 L83,56 C81,76 50,93 50,93 C50,93 19,76 17,56 Z';
    }
  };

  const path = renderShapePath();

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 100 100"
      className={`shrink-0 select-none ${className}`}
      aria-label={shortName}
    >
      <defs>
        <clipPath id={clipId}>
          <path d={path} />
        </clipPath>
      </defs>

      <g clipPath={`url(#${clipId})`}>
        <rect x="0" y="0" width="100" height="100" fill={crest.primaryColor} />
        {crest.pattern === 'stripes' && (
          <>
            <rect x="20" y="0" width="16" height="100" fill={crest.secondaryColor} />
            <rect x="52" y="0" width="16" height="100" fill={crest.secondaryColor} />
            <rect x="84" y="0" width="16" height="100" fill={crest.secondaryColor} />
          </>
        )}
        {crest.pattern === 'halves' && (
          <rect x="50" y="0" width="50" height="100" fill={crest.secondaryColor} />
        )}
        {crest.pattern === 'hoops' && (
          <>
            <rect x="0" y="22" width="100" height="18" fill={crest.secondaryColor} />
            <rect x="0" y="58" width="100" height="18" fill={crest.secondaryColor} />
          </>
        )}
        {crest.pattern === 'sash' && (
          <polygon points="-10,75 75,-10 110,15 15,110" fill={crest.secondaryColor} />
        )}
        {crest.pattern === 'cross' && (
          <>
            <rect x="40" y="0" width="20" height="100" fill={crest.secondaryColor} />
            <rect x="0" y="40" width="100" height="20" fill={crest.secondaryColor} />
          </>
        )}
        {crest.pattern === 'diamond' && (
          <>
            <polygon points="50,10 90,50 50,90 10,50" fill={crest.secondaryColor} />
            <polygon points="50,24 76,50 50,76 24,50" fill={crest.accentColor} />
          </>
        )}
      </g>

      <path d={path} fill="none" stroke={crest.accentColor} strokeWidth="5" />

      <rect x="24" y="37" width="52" height="26" rx="4" fill="rgba(11,17,23,0.82)" />
      <text
        x="50"
        y="55"
        textAnchor="middle"
        fill="#F8FAFC"
        fontSize={shortName.length >= 4 ? '15' : '18'}
        fontWeight="700"
        fontFamily="Outfit, sans-serif"
        letterSpacing="0.5"
      >
        {shortName.slice(0, 4)}
      </text>
    </svg>
  );
};
