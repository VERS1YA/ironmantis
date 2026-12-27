import type { CSSProperties } from 'react';
import { UserPlus } from 'lucide-react';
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

export function CaptainBadge({ className = '' }: { className?: string }) {
  return (
    <span
      title="Капитан команды"
      aria-label="Капитан команды"
      className={`inline-flex items-center gap-1 px-1.5 py-[1.5px] rounded-[2px] border border-[#C6F02B]/55 bg-[#C6F02B]/[0.08] text-[#C6F02B] font-mono text-[9px] font-bold uppercase tracking-[0.07em] leading-none whitespace-nowrap shrink-0 select-none ${className}`}
    >
      <span className="w-1 h-1 bg-[#C6F02B] shrink-0" aria-hidden="true" />
      Капитан
    </span>
  );
}
