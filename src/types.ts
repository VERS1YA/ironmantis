export type RoleKey = 'top' | 'jungle' | 'mid' | 'adc' | 'sup' | 'sub';
export type LaneRole = 'top' | 'jungle' | 'mid' | 'adc' | 'sup';
export type TierKey = 'confident' | 'stable' | 'situational';
export type TeamSide = 'blue' | 'red';
export type NavTab = 'home' | 'roster' | 'matches' | 'meta' | 'lobbies' | 'draft' | 'sandbox';

export interface Champion {
  id: string;
  name: string;
  nameEn: string;
  roles: LaneRole[];
  archetype: 'fighter' | 'tank' | 'assassin' | 'mage' | 'marksman' | 'support';
  color: string;
  short: string;
  avatar?: string;
}

export interface TierListMap {
  confident: string[];
  stable: string[];
  situational: string[];
}

export const MAX_POOL_CATEGORY_SIZE = 48;
export const MAX_FEATURED_CHAMPIONS = 5;

export function createEmptyPool(): TierListMap {
  return { confident: [], stable: [], situational: [] };
}

function cleanPoolIds(arr: unknown, maxLen: number): string[] {
  if (!Array.isArray(arr)) return [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const item of arr) {
    if (typeof item !== 'string') continue;
    const id = item.trim().slice(0, 64);
    if (!id || seen.has(id)) continue;
    seen.add(id);
    out.push(id);
    if (out.length >= maxLen) break;
  }
  return out;
}

/**
 * Normalizes either the new 3-category pool ({ confident, stable, situational })
 * or legacy 5-tier format ({ S, A, B, C, D }) without losing any champions.
 * Mapping: S -> confident, A -> stable, B/C/D -> situational.
 */
export function normalizePoolMap(
  raw: unknown,
  maxLen: number = MAX_POOL_CATEGORY_SIZE
): TierListMap {
  if (!raw || typeof raw !== 'object') return createEmptyPool();
  const obj = raw as Record<string, unknown>;
  const hasNew =
    Array.isArray(obj.confident) ||
    Array.isArray(obj.stable) ||
    Array.isArray(obj.situational);
  const confidentRaw = hasNew ? obj.confident : obj.S;
  const stableRaw = hasNew ? obj.stable : obj.A;
  const situationalRaw = hasNew
    ? obj.situational
    : [
        ...(Array.isArray(obj.B) ? obj.B : []),
        ...(Array.isArray(obj.C) ? obj.C : []),
        ...(Array.isArray(obj.D) ? obj.D : []),
      ];

  const seen = new Set<string>();
  const dedupe = (list: string[]): string[] => {
    const res: string[] = [];
    for (const id of list) {
      if (seen.has(id)) continue;
      seen.add(id);
      res.push(id);
      if (res.length >= maxLen) break;
    }
    return res;
  };

  return {
    confident: dedupe(cleanPoolIds(confidentRaw, maxLen)),
    stable: dedupe(cleanPoolIds(stableRaw, maxLen)),
    situational: dedupe(cleanPoolIds(situationalRaw, maxLen)),
  };
}

export function normalizeFeaturedChampions(raw: unknown): string[] {
  return cleanPoolIds(raw, MAX_FEATURED_CHAMPIONS);
}

export function getPlayerPreviewChampions(
  player: Pick<PlayerProfile, 'featured' | 'tiers'>,
  maxCount: number = MAX_FEATURED_CHAMPIONS
): string[] {
  return normalizeFeaturedChampions(player.featured).slice(0, maxCount);
}

export type MetaCategoryKey =
  | 'first_pick'
  | 'strong'
  | 'special'
  | 'default'
  | 'otp'
  | 'weak';

export type MetaTierMap = Record<MetaCategoryKey, string[]>;

export interface MetaListData {
  patch?: string;
  categories: MetaTierMap;
  updatedAt?: string;
}

export const MAX_META_CATEGORY_SIZE = 60;

export const META_CATEGORY_ORDER: MetaCategoryKey[] = [
  'first_pick',
  'strong',
  'special',
  'default',
  'otp',
  'weak',
];

export const META_CATEGORY_META: Record<
  MetaCategoryKey,
  { label: string; short: string; color: string; bg: string; border: string }
> = {
  first_pick: {
    label: 'First Pick',
    short: 'FP',
    color: '#C6F02B',
    bg: 'rgba(198, 240, 43, 0.14)',
    border: 'rgba(198, 240, 43, 0.42)',
  },
  strong: {
    label: 'Strong',
    short: 'ST',
    color: '#4ADE80',
    bg: 'rgba(74, 222, 128, 0.13)',
    border: 'rgba(74, 222, 128, 0.36)',
  },
  special: {
    label: 'Special',
    short: 'SP',
    color: '#C084FC',
    bg: 'rgba(192, 132, 252, 0.13)',
    border: 'rgba(192, 132, 252, 0.36)',
  },
  default: {
    label: 'Default',
    short: 'DF',
    color: '#60A5FA',
    bg: 'rgba(96, 165, 250, 0.13)',
    border: 'rgba(96, 165, 250, 0.36)',
  },
  otp: {
    label: 'OTP',
    short: 'OT',
    color: '#FBBF24',
    bg: 'rgba(251, 191, 36, 0.13)',
    border: 'rgba(251, 191, 36, 0.36)',
  },
  weak: {
    label: 'Weak',
    short: 'WK',
    color: '#F87171',
    bg: 'rgba(248, 113, 113, 0.13)',
    border: 'rgba(248, 113, 113, 0.36)',
  },
};

export function createEmptyMetaMap(): MetaTierMap {
  return {
    first_pick: [],
    strong: [],
    special: [],
    default: [],
    otp: [],
    weak: [],
  };
}

export function normalizeMetaMap(
  raw: unknown,
  maxLen: number = MAX_META_CATEGORY_SIZE
): MetaTierMap {
  if (!raw || typeof raw !== 'object') return createEmptyMetaMap();
  const obj = raw as Record<string, unknown>;
  const seen = new Set<string>();
  const dedupe = (list: string[]): string[] => {
    const out: string[] = [];
    for (const id of list) {
      if (seen.has(id)) continue;
      seen.add(id);
      out.push(id);
      if (out.length >= maxLen) break;
    }
    return out;
  };
  return {
    first_pick: dedupe(cleanPoolIds(obj.first_pick ?? obj.firstPick, maxLen)),
    strong: dedupe(cleanPoolIds(obj.strong, maxLen)),
    special: dedupe(cleanPoolIds(obj.special, maxLen)),
    default: dedupe(cleanPoolIds(obj.default, maxLen)),
    otp: dedupe(cleanPoolIds(obj.otp, maxLen)),
    weak: dedupe(cleanPoolIds(obj.weak, maxLen)),
  };
}

export interface PlayerProfile {
  id: string;
  nickname: string;
  role: RoleKey;
  isSub: boolean;
  isCaptain?: boolean;
  bio: string;
  joinedAt?: string; // YYYY-MM-DD
  tiers: TierListMap;
  featured?: string[];
  updatedAt?: string;
}

export interface FormerPlayerEntry {
  id: string;
  nickname: string;
  role: RoleKey;
  isSub: boolean;
  isCaptain?: boolean;
  bio?: string;
  joinedAt?: string; // YYYY-MM-DD
  leftAt: string; // YYYY-MM-DD
  removedAt: string; // ISO
}

export type EventCategory = 'rank' | 'tournament' | 'scrim' | 'match' | 'training' | 'meeting' | 'other';

export interface EventInfo {
  title: string;
  category: EventCategory;
  scheduledAt: string; // ISO string
  opponent?: string;
  place?: string;
  details?: string;
  updatedAt?: string;
}

export const EVENT_CATEGORY_LABELS: Record<EventCategory, string> = {
  rank: 'Ранг',
  tournament: 'Турнир',
  scrim: 'Скрим',
  match: 'Матч',
  training: 'Тренировка',
  meeting: 'Сбор',
  other: 'Событие',
};

export interface MatchInfo {
  opponent: string;
  opponentTag: string;
  tournament: string;
  stage: string;
  scheduledAt: string; // ISO string
  format: 'BO1' | 'BO3' | 'BO5' | 'BO7';
  side: TeamSide;
  patch: string;
  notes: string;
  updatedAt?: string;
}

export type LobbySide = 'blue' | 'red' | 'any';
export type LobbyStatus = 'scheduled' | 'ready' | 'cancelled' | 'finished';
export type LobbyRole = LaneRole | 'sub' | 'flex';
export type LobbyRsvpResponse = 'in' | 'maybe' | 'out';

export interface LobbyRsvp {
  userId: string;
  displayName: string;
  role: LobbyRole;
  response: LobbyRsvpResponse;
  updatedAt?: string;
}

export interface TelegramReaction {
  id: string;
  displayName: string;
  tgName?: string;
  role: LobbyRole;
  playerId?: string;
  response: LobbyRsvpResponse;
  emoji: string;
  source: 'reaction' | 'button';
  updatedAt: string;
}

export interface TelegramPlayerLink {
  tgUserKey: string;
  playerId: string;
  nickname: string;
  role: LobbyRole;
  tgName: string;
  tgUsername?: string;
  siteUid?: string;
  updatedAt: string;
}

export type MatchMedal = 'none' | 'MVP' | 'SVP';
export type MatchGrade = 'none' | 'S' | 'A';

export interface PlayerMatchStat {
  playerId: string;
  role?: LaneRole;
  championId?: string;
  kills: number;
  deaths: number;
  assists: number;
  medal: MatchMedal;
  grade: MatchGrade;
  gold?: number;
  damageDealt?: number;
  damageTaken?: number;
  goldPerMin: number;
  damagePerMin: number;
  damageTakenPerMin: number;
  turretDamage: number;
}

export interface EnemyMatchStat {
  role: LaneRole;
  nickname: string;
  championId?: string;
  medal?: MatchMedal;
  grade?: MatchGrade;
  kills: number;
  deaths: number;
  assists: number;
  gold: number;
  damageDealt: number;
  damageTaken: number;
  turretDamage: number;
}

export interface MatchMapRecord {
  mapNumber: number; // 1..7
  ourSide: TeamSide;
  blueBans: string[]; // length 5, preserved order
  redBans: string[]; // length 5, preserved order
  result: 'win' | 'loss';
  duration?: string; // "MM:SS"
  notes?: string;
  playerStats: PlayerMatchStat[];
  enemyStats?: EnemyMatchStat[];
}

export interface MatchResultRecord {
  id: string;
  title: string;
  opponent: string;
  tournament?: string;
  playedAt: string; // ISO string
  format: 'BO1' | 'BO3' | 'BO5' | 'BO7';
  ourSide?: TeamSide;
  blueBans?: string[]; // length 5, preserved order
  redBans?: string[]; // length 5, preserved order
  result: 'win' | 'loss';
  score: string; // e.g. "2:1"
  scoreOur?: number;
  scoreEnemy?: number;
  duration?: string; // "MM:SS"
  notes?: string;
  playerStats: PlayerMatchStat[];
  enemyStats?: EnemyMatchStat[];
  maps?: MatchMapRecord[];
  createdAt: string;
  updatedAt: string;
}

export interface ComputedPlayerStats {
  games: number;
  wins: number;
  losses: number;
  winRate: number;
  mvpCount: number;
  svpCount: number;
  sGradeCount: number;
  aGradeCount: number;
  totalKills: number;
  totalDeaths: number;
  totalAssists: number;
  kda: number;
  avgKills: number;
  avgDeaths: number;
  avgAssists: number;
  avgGoldPerMin: number;
  avgDamagePerMin: number;
  avgDamageTakenPerMin: number;
  avgTurretDamage: number;
  killParticipation: number;
}

export type TelegramReactionsMap = Record<
  string,
  { messageId: number; reactions: TelegramReaction[]; updatedAt: string }
>;

export interface MatchLobby {
  id: string;
  ownerId: string;
  title: string;
  opponent?: string;
  format: 'BO1' | 'BO3' | 'BO5' | 'BO7';
  side: LobbySide;
  scheduledAt: string; // ISO string
  place?: string;
  notes?: string;
  status: LobbyStatus;
  createdAt?: string;
  updatedAt?: string;
  rsvps?: LobbyRsvp[];
}

export const LOBBY_STATUS_LABELS: Record<LobbyStatus, string> = {
  scheduled: 'Запланировано',
  ready: 'Готовы',
  cancelled: 'Отменено',
  finished: 'Завершено',
};

export const LOBBY_SIDE_LABELS: Record<LobbySide, string> = {
  blue: 'Синие',
  red: 'Красные',
  any: 'Любая',
};

export interface DraftPreset {
  id: string;
  name: string;
  note: string;
  ourSide: TeamSide;
  blueBans: string[]; // length 5 (empty string if empty)
  redBans: string[];  // length 5
  bluePicks: string[]; // length 5 (index 0=top, 1=jg, 2=mid, 3=adc, 4=sup)
  redPicks: string[];  // length 5
  ourLineup: string[]; // player IDs for indices 0..4
  createdAt: string;
  updatedAt: string;
}

export type MapTokenKind = 'champ-blue' | 'champ-red' | 'ward-yellow' | 'ward-red';

export interface MapToken {
  id: string;
  kind: MapTokenKind;
  x: number; // 0..100
  y: number; // 0..100
  championId?: string;
  role?: LaneRole;
  label?: string;
}

export interface MapTower {
  id: string;
  side: TeamSide;
  lane: 'top' | 'mid' | 'bot' | 'base';
  tier: 'outer' | 'inner' | 'inhib' | 'nexus';
  x: number; // 0..100
  y: number; // 0..100
  label: string;
}

export interface MapObjective {
  id: string;
  name: string;
  short: string;
  x: number;
  y: number;
  kind: 'baron' | 'dragon' | 'blue' | 'red' | 'scuttle' | 'camp';
  respawnText: string;
}

export interface TacticSetup {
  id: string;
  name: string;
  draftName: string;
  tokens: MapToken[];
  destroyedTowers: string[];
  notes: string;
  updatedAt: string;
}

export interface DrawingStroke {
  id: string;
  color: string;
  points: { x: number; y: number }[];
}

export const ROLE_LABELS: Record<RoleKey, string> = {
  top: 'Топ',
  jungle: 'Лес',
  mid: 'Мид',
  adc: 'АДК',
  sup: 'Саппорт',
  sub: 'Замена',
};

export const ROLE_SHORT: Record<LaneRole, string> = {
  top: 'TOP',
  jungle: 'JGL',
  mid: 'MID',
  adc: 'ADC',
  sup: 'SUP',
};

export const LANE_ORDER: LaneRole[] = ['top', 'jungle', 'mid', 'adc', 'sup'];

export const TIER_ORDER: TierKey[] = ['confident', 'stable', 'situational'];

export const TIER_META: Record<
  TierKey,
  { label: string; short: string; color: string; bg: string; border: string }
> = {
  confident: {
    label: 'Уверенно',
    short: 'УВ',
    color: '#4ADE80',
    bg: 'rgba(34, 197, 94, 0.14)',
    border: 'rgba(74, 222, 128, 0.35)',
  },
  stable: {
    label: 'Стабильно',
    short: 'СТ',
    color: '#FDE047',
    bg: 'rgba(234, 179, 8, 0.14)',
    border: 'rgba(253, 224, 71, 0.35)',
  },
  situational: {
    label: 'Ситуативно',
    short: 'СИ',
    color: '#60A5FA',
    bg: 'rgba(59, 130, 246, 0.14)',
    border: 'rgba(96, 165, 250, 0.35)',
  },
};

export const HERO_BANNER_URL = '/src/assets/images/hero_arena_mantis_1798135151318.jpg';
export const TEAM_EMBLEM_URL = '/assets/aistudio/iron_mantis_emblem.png';
export const MINIMAP_IMAGE_URL = '/src/assets/images/wildrift_minimap_styled.webp';
