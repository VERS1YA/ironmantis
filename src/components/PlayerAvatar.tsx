import { CaptainBadge } from './RoleIcon';

const PENGU_AVATAR_URL = '/assets/aistudio/pengu_cutout.png';

const PLAYER_AVATAR_BG: Record<string, string> = {
  vers1ya: 'bg-gradient-to-br from-[#34D399] via-[#16A34A] to-[#065F46]',
  vhn: 'bg-gradient-to-br from-[#38BDF8] via-[#0284C7] to-[#1E3A8A]',
  utakejgigotroll: 'bg-gradient-to-br from-[#2DD4BF] via-[#0D9488] to-[#115E59]',
  levimtvshow: 'bg-gradient-to-br from-[#C084FC] via-[#9333EA] to-[#4C1D95]',
  skadi: 'bg-gradient-to-br from-[#FB923C] via-[#EA580C] to-[#7C2D12]',
  turbopudge2007: 'bg-gradient-to-br from-[#FDE047] via-[#D97706] to-[#78350F]',
  brasl: 'bg-gradient-to-br from-[#FB7185] via-[#E11D48] to-[#881337]',
};

const FALLBACK_BG = [
  'bg-gradient-to-br from-[#2DD4BF] via-[#0D9488] to-[#115E59]',
  'bg-gradient-to-br from-[#818CF8] via-[#4F46E5] to-[#312E81]',
  'bg-gradient-to-br from-[#F472B6] via-[#DB2777] to-[#831843]',
];

function getPlayerBg(playerId: string): string {
  const exact = PLAYER_AVATAR_BG[playerId.toLowerCase()];
  if (exact) return exact;
  let hash = 0;
  for (let i = 0; i < playerId.length; i++) {
    hash = (hash * 31 + playerId.charCodeAt(i)) >>> 0;
  }
  return FALLBACK_BG[hash % FALLBACK_BG.length];
}

interface PlayerAvatarProps {
  playerId: string;
  nickname: string;
  isCaptain?: boolean;
  className?: string;
  crownClassName?: string;
}

export function PlayerAvatar({
  playerId,
  nickname,
  isCaptain = false,
  className = 'w-11 h-11 rounded-xl',
  crownClassName = 'w-3.5 h-3.5 p-[2px]',
}: PlayerAvatarProps) {
  return (
    <div
      className={`relative shrink-0 select-none ${className}`}
    >
      <div className={`w-full h-full overflow-hidden rounded-[inherit] ${getPlayerBg(playerId)}`}>
        <img
          src={PENGU_AVATAR_URL}
          alt={nickname}
          referrerPolicy="no-referrer"
          draggable={false}
          className="w-full h-full object-cover object-bottom pointer-events-none"
        />
      </div>
      {isCaptain && (
        <span className="absolute -bottom-0.5 -right-0.5 inline-flex items-center justify-center rounded-full bg-[#0B0E11]/90 shadow-md">
          <CaptainBadge className={crownClassName} />
        </span>
      )}
    </div>
  );
}
