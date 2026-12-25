import type { CSSProperties } from 'react';
import { Crown, UserPlus } from 'lucide-react';
import type { RoleKey } from '../types';

const ROLE_ICON_PATHS: Partial<Record<RoleKey, string>> = {
  top: '/assets/aistudio/top_8b7bac24.webp',
  jungle: '/assets/aistudio/jungle_7cd2a698.webp',
  mid: '/assets/aistudio/mid_a946229e.webp',
  adc: '/assets/aistudio/bot_f869c9ee.webp',
  sup: '/assets/aistudio/sup_8a3833b0.webp',
};

export function RoleIcon({
  role,
  className = 'w-4 h-4',
}: {
  role: RoleKey;
  className?: string;
}) {
  const src = ROLE_ICON_PATHS[role];

  if (src) {
    const maskStyle: CSSProperties = {
      WebkitMaskImage: `url(${src})`,
      maskImage: `url(${src})`,
      WebkitMaskRepeat: 'no-repeat',
      maskRepeat: 'no-repeat',
      WebkitMaskPosition: 'center',
      maskPosition: 'center',
      WebkitMaskSize: 'contain',
      maskSize: 'contain',
      maskMode: 'alpha',
    };

    return (
      <span
        role="img"
        aria-label={role}
        className={`inline-block shrink-0 bg-current ${className}`}
        style={maskStyle}
      />
    );
  }

  // Substitute / reserve icon matching the Users ("Состав") icon style
  return <UserPlus className={`shrink-0 ${className}`} aria-label="Запас" />;
}

export function CaptainBadge({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <span
      title="Капитан"
      aria-label="Капитан"
      className={`inline-flex items-center justify-center text-amber-400 shrink-0 select-none ${className}`}
    >
      <Crown className="w-full h-full fill-amber-400/25 stroke-[2.2]" aria-hidden="true" />
    </span>
  );
}
