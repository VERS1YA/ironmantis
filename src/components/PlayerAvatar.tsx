import { Crown } from 'lucide-react';
import type { RoleKey } from '../types';

const PENGU_AVATAR_URL = '/assets/aistudio/pengu_cutout.png';

export const ROLE_FRAME_COLORS: Record<RoleKey, string> = {
  top: '#F59E0B',
  jungle: '#10B981',
  mid: '#A78BFA',
  adc: '#F43F5E',
  sup: '#38BDF8',
  sub: '#71717A',
};

const PLAYER_ROLE_FALLBACK: Record<string, RoleKey> = {
  vers1ya: 'top',
  vhn: 'jungle',
  aphalin: 'jungle',
  levimtvshow: 'mid',
  brasl: 'mid',
  skadi: 'adc',
  turbopudge2007: 'sup',
};

interface PlayerAvatarProps {
  playerId: string;
  nickname: string;
  role?: RoleKey;
  isCaptain?: boolean;
  className?: string;
  crownClassName?: string;
}

export function PlayerAvatar({
  playerId,
  nickname,
  role,
  isCaptain = false,
  className = 'w-10 h-10 rounded-[2px]',
  crownClassName = 'w-3 h-3 p-[1.5px]',
}: PlayerAvatarProps) {
  const resolvedRole: RoleKey = role || PLAYER_ROLE_FALLBACK[playerId.toLowerCase()] || 'sub';
  const frameColor = ROLE_FRAME_COLORS[resolvedRole];

  return (
    <div
      className={`relative shrink-0 select-none bg-[#171A1E] ${className}`}
      style={{ border: `1px solid ${frameColor}99` }}
    >
      <div className="w-full h-full overflow-hidden rounded-[inherit] bg-[#16191D]">
        <img
          src={PENGU_AVATAR_URL}
          alt={nickname}
          referrerPolicy="no-referrer"
          draggable={false}
          className="w-full h-full object-cover object-bottom pointer-events-none contrast-[1.03] saturate-[0.88]"
        />
      </div>
      <span
        aria-hidden="true"
        className="absolute top-0 left-0 w-2 h-[2px]"
        style={{ backgroundColor: frameColor }}
      />
      {isCaptain && (
        <span
          title="Капитан"
          aria-label="Капитан"
          className="absolute -top-1.5 -right-1.5 z-10 inline-flex items-center justify-center rounded-[2px] bg-[#111315] border border-[#C6F02B]/75 text-[#C6F02B] shadow-[0_1px_4px_rgba(0,0,0,0.65)] pointer-events-none"
        >
          <Crown
            className={`box-content ${crownClassName}`}
            strokeWidth={2.25}
            aria-hidden="true"
          />
        </span>
      )}
    </div>
  );
}
