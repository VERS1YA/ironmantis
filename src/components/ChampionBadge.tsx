import { useEffect, useState } from 'react';
import type { Champion, TierKey } from '../types';
import { TIER_META } from '../types';

interface ChampionBadgeProps {
  champion: Champion;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  tier?: TierKey;
  showName?: boolean;
  muted?: boolean;
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<ChampionBadgeProps['size']>, string> = {
  xs: 'w-7 h-7 text-[10px] rounded-md',
  sm: 'w-9 h-9 text-xs rounded-lg',
  md: 'w-11 h-11 text-sm rounded-lg',
  lg: 'w-14 h-14 text-base rounded-xl',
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
      className={`relative inline-flex items-center justify-center shrink-0 font-display font-semibold tracking-wide select-none ${SIZE_CLASSES[size]} ${
        muted ? 'opacity-45 grayscale' : ''
      } ${className}`}
      style={{
        backgroundColor: showImg ? '#0B0E11' : `${champion.color}30`,
        color: '#F8FAFC',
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
          className="absolute -bottom-1 -right-1 z-10 text-[9px] font-mono font-semibold leading-none px-1 py-0.5 rounded-sm shadow-sm"
          style={{
            color: TIER_META[tier].color,
            backgroundColor: '#0B0E11',
          }}
        >
          {tier}
        </span>
      )}
    </div>
  );
}
