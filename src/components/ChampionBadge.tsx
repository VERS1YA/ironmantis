import { useEffect, useState } from 'react';
import type { Champion, TierKey } from '../types';
import { TIER_META } from '../types';

interface ChampionBadgeProps {
  champion: Champion;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'full';
  tier?: TierKey;
  showName?: boolean;
  muted?: boolean;
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<ChampionBadgeProps['size']>, string> = {
  xs: 'w-7 h-7 text-[10px] rounded-[2px]',
  sm: 'w-9 h-9 text-xs rounded-[2px]',
  md: 'w-11 h-11 text-sm rounded-[2px]',
  lg: 'w-14 h-14 text-base rounded-[2px]',
  full: 'w-full h-full text-xs rounded-[2px]',
};

export function ChampionBadge({
  champion,
  size = 'sm',
  tier,
  muted = false,
  className = '',
}: ChampionBadgeProps) {
  const [imgErr, setImgErr] = useState(false);

  useEffect(() => {
    setImgErr(false);
  }, [champion.avatar]);

  const showImg = Boolean(champion.avatar && !imgErr);

  return (
    <div
      className={`relative inline-flex items-center justify-center shrink-0 font-display font-semibold tracking-wide select-none border border-[#262A30] ${SIZE_CLASSES[size]} ${
        muted ? 'opacity-45 grayscale' : ''
      } ${className}`}
      style={{
        backgroundColor: showImg ? '#111315' : `${champion.color}30`,
        color: '#ECEFF2',
      }}
      title={`${champion.name} (${champion.nameEn})`}
    >
      <div className="w-full h-full overflow-hidden rounded-[inherit] flex items-center justify-center">
        {showImg ? (
          <img
            src={champion.avatar}
            alt={champion.name}
            referrerPolicy="no-referrer"
            loading="lazy"
            draggable={false}
            onError={() => setImgErr(true)}
            className="w-full h-full object-cover object-center pointer-events-none"
          />
        ) : (
          <span className="leading-none">{champion.short}</span>
        )}
      </div>
      {tier && (
        <span
          className="absolute -bottom-1 -right-1 z-10 text-[9px] font-mono font-bold leading-none px-1 py-0.5 rounded-[2px] border border-[#262A30]"
          style={{
            color: TIER_META[tier].color,
            backgroundColor: '#111315',
          }}
        >
          {TIER_META[tier].short}
        </span>
      )}
    </div>
  );
}
