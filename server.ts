import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { DEFAULT_PLAYERS } from './src/data/defaults.ts';
import { computePlayerStats, formatPlayerStatsLines, parseDurationSeconds } from './src/lib/stats.ts';
import {
  MAX_FEATURED_CHAMPIONS,
  MAX_META_CATEGORY_SIZE,
  MAX_POOL_CATEGORY_SIZE,
  META_CATEGORY_ORDER,
  createEmptyPool,
  normalizeFeaturedChampions,
  normalizeMetaMap,
  normalizePoolMap,
  type EnemyMatchStat,
  type EventCategory,
  type EventInfo,
  type LaneRole,
  type MatchGrade,
  type MatchMapRecord,
  type MatchMedal,
  type MatchResultRecord,
  type MetaListData,
  type PlayerMatchStat,
  type TeamSide,
  type TierListMap,
} from './src/types.ts';
import { renderMatchCardPng } from './matchCardImage.ts';
import { getMetaCardCacheKey, renderMetaCardPng } from './metaCardImage.ts';
import { getTierListCacheKey, renderTierListPng } from './tierListImage.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const ADMIN_EMAIL = 'wildriftboostvers1ya@gmail.com';
const GOOGLE_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';

const VALID_ACTIONS = new Set(['created', 'updated', 'reminder', 'cancelled', 'rsvp']);
const VALID_FORMATS = new Set(['BO1', 'BO3', 'BO5', 'BO7']);
const VALID_SIDES = new Set(['blue', 'red', 'any']);
const VALID_ROLES = new Set(['top', 'jungle', 'mid', 'adc', 'sup', 'sub', 'flex']);
const VALID_RSVP = new Set(['in', 'maybe', 'out']);
const LOBBY_ID_RE = /^[A-Za-z0-9_-]{4,48}$/;
const TG_USER_KEY_RE = /^tg_[a-f0-9]{12}$/;
const AUTH_CODE_RE = /^[a-f0-9]{12}$/;

const MAX_TRACKED_LOBBIES = 100;
const MAX_REACTIONS_PER_LOBBY = 50;
const AUTH_CODE_TTL_MS = 10 * 60 * 1000;
const MAX_PENDING_CODES = 100;

const SIDE_LABELS: Record<string, string> = {
  blue: 'Синяя сторона',
  red: 'Красная сторона',
  any: 'Любая сторона',
};

const ROLE_ORDER: RoleValue[] = ['top', 'jungle', 'mid', 'adc', 'sup', 'sub'];

const ROLE_LABELS: Record<string, string> = {
  top: 'TOP',
  jungle: 'JGL',
  mid: 'MID',
  adc: 'ADC',
  sup: 'SUP',
  sub: 'SUB',
  flex: 'FLEX',
};

const RSVP_LABELS: Record<string, string> = {
  in: '🟢 Буду',
  maybe: '🟠 Возможно',
  out: '🔴 Нет',
};

const RSVP_EMOJI: Record<RsvpValue, string> = {
  in: '🟢',
  maybe: '🟠',
  out: '🔴',
};

interface KnownPlayer {
  id: string;
  nickname: string;
  displayLabel: string;
  role: RoleValue;
  aliases: string[];
}

interface RosterPlayerEntry {
  id: string;
  nickname: string;
  role: RoleValue;
  isSub: boolean;
  isCaptain?: boolean;
  bio?: string;
  joinedAt?: string;
  aliases?: string[];
}

interface FormerPlayerEntry {
  id: string;
  nickname: string;
  role: RoleValue;
  isSub: boolean;
  isCaptain?: boolean;
  bio?: string;
  joinedAt?: string;
  leftAt: string;
  removedAt: string;
}

const KNOWN_ROSTER: KnownPlayer[] = [
  {
    id: 'vers1ya',
    nickname: 'Vers1ya',
    displayLabel: 'Top | Vers1ya',
    role: 'top',
    aliases: ['vers1ya', 'versiya'],
  },
  {
    id: 'vhn',
    nickname: 'Vhn',
    displayLabel: 'Jungle | Vhn',
    role: 'jungle',
    aliases: ['vhn'],
  },
  {
    id: 'aphalin',
    nickname: 'Aphalin',
    displayLabel: 'Jungle | Aphalin',
    role: 'jungle',
    aliases: ['aphalin'],
  },
  {
    id: 'levimtvshow',
    nickname: 'LevimTVSHOW',
    displayLabel: 'Mid | LevimTVSHOW',
    role: 'mid',
    aliases: ['levimtvshow', 'levimtv', 'levim'],
  },
  {
    id: 'brasl',
    nickname: 'BrasL',
    displayLabel: 'Mid | BrasL',
    role: 'sub',
    aliases: ['brasl'],
  },
  {
    id: 'skadi',
    nickname: 'Skadi',
    displayLabel: 'Adc | Skadi',
    role: 'adc',
    aliases: ['skadi'],
  },
  {
    id: 'turbopudge2007',
    nickname: 'TurboPudge2007',
    displayLabel: 'Sup | TurboPudge2007',
    role: 'sup',
    aliases: ['turbopudge2007', 'turbopudge', 'pudge'],
  },
];

const DEFAULT_ROSTER_ENTRIES: RosterPlayerEntry[] = KNOWN_ROSTER.map((p) => {
  const def = DEFAULT_PLAYERS.find((d) => d.id === p.id);
  return {
    id: p.id,
    nickname: def?.nickname || p.nickname,
    role: p.role,
    isSub: def ? def.isSub : p.role === 'sub',
    isCaptain: Boolean(def?.isCaptain),
    bio: def?.bio || '',
    aliases: [...p.aliases],
  };
});

const ROLE_DISPLAY_LABEL: Record<RoleValue, string> = {
  top: 'Top',
  jungle: 'Jungle',
  mid: 'Mid',
  adc: 'Adc',
  sup: 'Sup',
  sub: 'Sub',
  flex: 'Flex',
};

const ROLE_SORT_ORDER: Record<RoleValue, number> = {
  top: 0,
  jungle: 1,
  mid: 2,
  adc: 3,
  sup: 4,
  sub: 5,
  flex: 6,
};

function rosterEntryToKnownPlayer(entry: RosterPlayerEntry): KnownPlayer {
  const fallback = KNOWN_ROSTER.find((p) => p.id === entry.id);
  const effectiveRole: RoleValue =
    entry.role === 'sub' ? 'sub' : entry.role;
  const rolePrefix =
    effectiveRole === 'sub'
      ? 'Sub'
      : ROLE_DISPLAY_LABEL[effectiveRole] || 'Flex';
  const aliasSet = new Set<string>([
    entry.id.toLowerCase(),
    entry.nickname.toLowerCase(),
    ...(fallback?.aliases || []),
    ...(Array.isArray(entry.aliases) ? entry.aliases.map((a) => a.toLowerCase()) : []),
  ]);
  return {
    id: entry.id,
    nickname: entry.nickname,
    displayLabel: `${rolePrefix} | ${entry.nickname}`,
    role: effectiveRole,
    aliases: Array.from(aliasSet).filter(Boolean),
  };
}

function getActiveRosterEntries(): RosterPlayerEntry[] {
  const list =
    Array.isArray(syncStore.roster) && syncStore.roster.length > 0
      ? syncStore.roster
      : DEFAULT_ROSTER_ENTRIES;
  return [...list].sort((a, b) => {
    if (Boolean(a.isSub) !== Boolean(b.isSub)) return a.isSub ? 1 : -1;
    const ra = ROLE_SORT_ORDER[a.role] ?? 9;
    const rb = ROLE_SORT_ORDER[b.role] ?? 9;
    if (ra !== rb) return ra - rb;
    return a.nickname.localeCompare(b.nickname, 'ru');
  });
}

function getActiveRoster(): KnownPlayer[] {
  return getActiveRosterEntries().map(rosterEntryToKnownPlayer);
}

function getFormerPlayers(): FormerPlayerEntry[] {
  const list = Array.isArray(syncStore.formerPlayers) ? syncStore.formerPlayers : [];
  return [...list].sort(
    (a, b) => new Date(b.removedAt).getTime() - new Date(a.removedAt).getTime()
  );
}

function getTodayMoscowDate(): string {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Europe/Moscow',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(new Date());
    const get = (t: string) => parts.find((p) => p.type === t)?.value || '';
    const res = `${get('year')}-${get('month')}-${get('day')}`;
    if (/^\d{4}-\d{2}-\d{2}$/.test(res)) return res;
  } catch {
    // fallback below
  }
  return new Date().toISOString().slice(0, 10);
}

function formatAuthProfileLabel(link: {
  playerId?: string;
  role: RoleValue;
  nickname: string;
}): string {
  if (link.playerId) {
    const matched = getActiveRoster().find((p) => p.id === link.playerId);
    if (matched) return matched.displayLabel;
  }
  return `${ROLE_DISPLAY_LABEL[link.role] || 'Flex'} | ${link.nickname}`;
}

const IN_EMOJIS = new Set([
  '👍',
  '🔥',
  '❤',
  '❤️',
  '❤‍🔥',
  '❤️‍🔥',
  '✅',
  '🎉',
  '👌',
  '👏',
  '⚡',
  '💪',
  '🤝',
  '🫡',
  '😁',
  '🤩',
  '💯',
  '🏆',
  '😍',
  '🥳',
  '🙏',
  '😎',
  '🟢',
]);

const MAYBE_EMOJIS = new Set([
  '🤔',
  '👀',
  '❓',
  '❔',
  '🤷',
  '🤷‍♂️',
  '🤷‍♀️',
  '😐',
  '🤨',
  '⏳',
  '⏰',
  '🧐',
  '😴',
  '🟠',
]);

const OUT_EMOJIS = new Set([
  '👎',
  '❌',
  '✖',
  '✖️',
  '😢',
  '😭',
  '😡',
  '🤬',
  '🚫',
  '🔴',
  '🤮',
  '💔',
  '😔',
  '😞',
  '🙅',
  '🙅‍♂️',
  '🙅‍♀️',
]);

type RsvpValue = 'in' | 'maybe' | 'out';
type RoleValue = 'top' | 'jungle' | 'mid' | 'adc' | 'sup' | 'sub' | 'flex';

interface PlayerLink {
  tgUserKey: string;
  playerId: string;
  nickname: string;
  role: RoleValue;
  tgName: string;
  tgUsername?: string;
  siteUid?: string;
  updatedAt: string;
}

interface PendingAuthCode {
  code: string;
  siteUid: string;
  playerId: string;
  nickname: string;
  role: RoleValue;
  expiresAt: number;
}

interface PendingLoginSession {
  token: string;
  code: string;
  siteUid?: string;
  status: 'pending' | 'awaiting_role' | 'linked';
  tgUserKey?: string;
  profile?: {
    tgUserKey: string;
    playerId: string;
    nickname: string;
    role: RoleValue;
    tgName: string;
  };
  expiresAt: number;
}

interface TrackedTgReaction {
  id: string;
  displayName: string;
  tgName: string;
  role: RoleValue;
  playerId?: string;
  response: RsvpValue;
  emoji: string;
  source: 'reaction' | 'button';
  updatedAt: string;
}

interface TrackedSiteRsvp {
  uid: string;
  displayName: string;
  role: RoleValue;
  response: RsvpValue;
  updatedAt: string;
}

interface TrackedLobby {
  lobbyId: string;
  messageId: number;
  baseHtml: string;
  status: 'active' | 'cancelled';
  reactions: Record<string, TrackedTgReaction>;
  siteRsvps: Record<string, TrackedSiteRsvp>;
  updatedAt: string;
}

interface StoredPlayerPool extends TierListMap {
  featured?: string[];
  updatedAt: string;
}

interface StoredTgSession {
  tgUserKey: string;
  updatedAt: string;
}

interface StoredTeamDraft {
  id: string;
  name: string;
  note: string;
  ourSide: 'blue' | 'red';
  blueBans: string[];
  redBans: string[];
  bluePicks: string[];
  redPicks: string[];
  ourLineup: string[];
  authorLabel?: string;
  createdAt: string;
  updatedAt: string;
}

interface NotifSubscriber {
  chatId: number | string;
  enabled: boolean;
  updatedAt: string;
}

interface SyncStore {
  lastUpdateId: number;
  roster?: RosterPlayerEntry[];
  formerPlayers?: FormerPlayerEntry[];
  playerLinks: Record<string, PlayerLink>;
  lobbies: Record<string, TrackedLobby>;
  playerPools: Record<string, StoredPlayerPool>;
  tgSessions: Record<string, StoredTgSession>;
  teamDrafts: Record<string, StoredTeamDraft>;
  matches: Record<string, MatchResultRecord>;
  scheduleEvent: EventInfo | null;
  metaList: MetaListData | null;
  notifSubscribers: Record<string, NotifSubscriber>;
}

const DATA_DIR = process.env.DATA_DIR
  ? path.resolve(process.env.DATA_DIR)
  : path.resolve(__dirname, '.data');
const SYNC_FILE = path.join(DATA_DIR, 'telegram-sync.json');
const REDIS_SYNC_KEY = 'iron-mantis:telegram-sync:v1';
const CHAMP_ID_RE = /^[a-z0-9_-]{1,40}$/;
const DRAFT_ID_RE = /^[A-Za-z0-9_-]{4,64}$/;
const MATCH_ID_RE = /^[A-Za-z0-9_-]{4,64}$/;
const SESSION_HASH_RE = /^[a-f0-9]{64}$/;
const MAX_TG_SESSIONS = 100;
const MAX_TEAM_DRAFTS = 50;
const MAX_MATCHES = 200;
const VALID_EVENT_CATEGORIES = new Set<EventCategory>([
  'rank',
  'tournament',
  'scrim',
  'match',
  'training',
  'meeting',
  'other',
]);
const VALID_MEDALS = new Set<MatchMedal>(['none', 'MVP', 'SVP']);
const VALID_GRADES = new Set<MatchGrade>(['none', 'S', 'A']);

const PLAYER_ID_RE = /^[a-zA-Z0-9_-]{2,40}$/;
const FORBIDDEN_IDS = new Set(['__proto__', 'constructor', 'prototype']);
const JOINED_AT_RE = /^\d{4}-\d{2}-\d{2}$/;
const MAX_ROSTER_SIZE = 30;
const MAX_FORMER_PLAYERS = 100;

function isSafePlayerId(id: string): boolean {
  return PLAYER_ID_RE.test(id) && !FORBIDDEN_IDS.has(id);
}

function sanitizeFormerPlayers(raw: unknown): FormerPlayerEntry[] {
  if (!Array.isArray(raw)) return [];
  const out: FormerPlayerEntry[] = [];
  const seen = new Set<string>();
  const nowIso = new Date().toISOString();
  const today = getTodayMoscowDate();
  for (const item of raw) {
    if (out.length >= MAX_FORMER_PLAYERS) break;
    if (!item || typeof item !== 'object') continue;
    const r = item as Record<string, unknown>;
    const id = typeof r.id === 'string' ? r.id.trim().toLowerCase() : '';
    if (!isSafePlayerId(id) || seen.has(id)) continue;
    const nickname = typeof r.nickname === 'string' ? r.nickname.trim().slice(0, 40) : '';
    if (!nickname) continue;
    const roleRaw = typeof r.role === 'string' ? r.role.trim().toLowerCase() : '';
    if (!VALID_ROLES.has(roleRaw)) continue;
    const joinedAt =
      typeof r.joinedAt === 'string' && JOINED_AT_RE.test(r.joinedAt.trim())
        ? r.joinedAt.trim()
        : undefined;
    const leftAt =
      typeof r.leftAt === 'string' && JOINED_AT_RE.test(r.leftAt.trim())
        ? r.leftAt.trim()
        : today;
    const removedAt =
      typeof r.removedAt === 'string' && !Number.isNaN(new Date(r.removedAt).getTime())
        ? r.removedAt
        : nowIso;
    const bioRaw = typeof r.bio === 'string' ? r.bio.trim().slice(0, 300) : undefined;
    seen.add(id);
    out.push({
      id,
      nickname,
      role: roleRaw as RoleValue,
      isSub: Boolean(r.isSub) || roleRaw === 'sub',
      ...(r.isCaptain ? { isCaptain: true } : {}),
      ...(bioRaw ? { bio: bioRaw } : {}),
      ...(joinedAt ? { joinedAt } : {}),
      leftAt,
      removedAt,
    });
  }
  out.sort((a, b) => new Date(b.removedAt).getTime() - new Date(a.removedAt).getTime());
  return out;
}

function sanitizeRosterEntries(raw: unknown): RosterPlayerEntry[] {
  if (!Array.isArray(raw)) return [];
  const out: RosterPlayerEntry[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (out.length >= MAX_ROSTER_SIZE) break;
    if (!item || typeof item !== 'object') continue;
    const r = item as Record<string, unknown>;
    const id = typeof r.id === 'string' ? r.id.trim().toLowerCase() : '';
    if (!isSafePlayerId(id) || seen.has(id)) continue;
    const nickname = typeof r.nickname === 'string' ? r.nickname.trim().slice(0, 40) : '';
    if (!nickname) continue;
    const roleRaw = typeof r.role === 'string' ? r.role.trim().toLowerCase() : '';
    if (!VALID_ROLES.has(roleRaw)) continue;
    const joinedRaw =
      typeof r.joinedAt === 'string' && JOINED_AT_RE.test(r.joinedAt.trim())
        ? r.joinedAt.trim()
        : undefined;
    const bioRaw = typeof r.bio === 'string' ? r.bio.trim().slice(0, 300) : undefined;
    const aliases = Array.isArray(r.aliases)
      ? r.aliases
          .filter((a): a is string => typeof a === 'string' && a.trim().length > 0)
          .map((a) => a.trim().toLowerCase().slice(0, 40))
          .slice(0, 8)
      : undefined;
    seen.add(id);
    out.push({
      id,
      nickname,
      role: roleRaw as RoleValue,
      isSub: Boolean(r.isSub) || roleRaw === 'sub',
      ...(r.isCaptain ? { isCaptain: true } : {}),
      ...(bioRaw ? { bio: bioRaw } : {}),
      ...(joinedRaw ? { joinedAt: joinedRaw } : {}),
      ...(aliases && aliases.length > 0 ? { aliases } : {}),
    });
  }
  return out;
}

function createEmptyStore(): SyncStore {
  return {
    lastUpdateId: 0,
    roster: [],
    formerPlayers: [],
    playerLinks: {},
    lobbies: {},
    playerPools: {},
    tgSessions: {},
    teamDrafts: {},
    matches: {},
    scheduleEvent: null,
    metaList: null,
    notifSubscribers: {},
  };
}

function clampNonNegInt(raw: unknown, max = 500000): number {
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.min(max, Math.round(n));
}

const VALID_LANE_ROLES = new Set<LaneRole>(['top', 'jungle', 'mid', 'adc', 'sup']);

function sanitizePlayerMatchStats(rawStats: unknown, durMin: number): PlayerMatchStat[] {
  const statsOut: PlayerMatchStat[] = [];
  const seenPlayers = new Set<string>();
  if (!Array.isArray(rawStats)) return statsOut;
  for (const item of rawStats) {
    if (!item || typeof item !== 'object') continue;
    const s = item as Record<string, unknown>;
    const pid = typeof s.playerId === 'string' ? s.playerId.trim().toLowerCase() : '';
    if (!isSafePlayerId(pid) || seenPlayers.has(pid)) continue;
    seenPlayers.add(pid);
    const roleVal =
      typeof s.role === 'string' && VALID_LANE_ROLES.has(s.role as LaneRole)
        ? (s.role as LaneRole)
        : undefined;
    const champRaw = typeof s.championId === 'string' ? s.championId.trim().toLowerCase() : '';
    const championId = CHAMP_ID_RE.test(champRaw) ? champRaw : undefined;
    const medal =
      typeof s.medal === 'string' && VALID_MEDALS.has(s.medal as MatchMedal)
        ? (s.medal as MatchMedal)
        : 'none';
    const grade =
      typeof s.grade === 'string' && VALID_GRADES.has(s.grade as MatchGrade)
        ? (s.grade as MatchGrade)
        : 'none';

    const hasGoldTotal = s.gold !== undefined;
    const hasDmgTotal = s.damageDealt !== undefined;
    const hasTakenTotal = s.damageTaken !== undefined;
    const gold = hasGoldTotal ? clampNonNegInt(s.gold, 250000) : undefined;
    const damageDealt = hasDmgTotal ? clampNonNegInt(s.damageDealt, 500000) : undefined;
    const damageTaken = hasTakenTotal ? clampNonNegInt(s.damageTaken, 500000) : undefined;

    const goldPerMin =
      gold !== undefined && durMin > 0
        ? clampNonNegInt(gold / durMin, 5000)
        : clampNonNegInt(s.goldPerMin, 5000);
    const damagePerMin =
      damageDealt !== undefined && durMin > 0
        ? clampNonNegInt(damageDealt / durMin, 20000)
        : clampNonNegInt(s.damagePerMin, 20000);
    const damageTakenPerMin =
      damageTaken !== undefined && durMin > 0
        ? clampNonNegInt(damageTaken / durMin, 25000)
        : clampNonNegInt(s.damageTakenPerMin, 25000);

    statsOut.push({
      playerId: pid,
      ...(roleVal ? { role: roleVal } : {}),
      ...(championId ? { championId } : {}),
      kills: clampNonNegInt(s.kills, 100),
      deaths: clampNonNegInt(s.deaths, 100),
      assists: clampNonNegInt(s.assists, 150),
      medal,
      grade,
      ...(gold !== undefined ? { gold } : {}),
      ...(damageDealt !== undefined ? { damageDealt } : {}),
      ...(damageTaken !== undefined ? { damageTaken } : {}),
      goldPerMin,
      damagePerMin,
      damageTakenPerMin,
      turretDamage: clampNonNegInt(s.turretDamage, 200000),
    });
  }
  return statsOut;
}

function sanitizeEnemyMatchStats(rawEnemyStats: unknown): EnemyMatchStat[] {
  const enemyStatsOut: EnemyMatchStat[] = [];
  const seenEnemyRoles = new Set<LaneRole>();
  if (!Array.isArray(rawEnemyStats)) return enemyStatsOut;
  for (const item of rawEnemyStats) {
    if (!item || typeof item !== 'object') continue;
    const s = item as Record<string, unknown>;
    const roleVal =
      typeof s.role === 'string' && VALID_LANE_ROLES.has(s.role as LaneRole)
        ? (s.role as LaneRole)
        : null;
    if (!roleVal || seenEnemyRoles.has(roleVal)) continue;
    seenEnemyRoles.add(roleVal);
    const champRaw = typeof s.championId === 'string' ? s.championId.trim().toLowerCase() : '';
    const championId = CHAMP_ID_RE.test(champRaw) ? champRaw : undefined;
    const medal =
      typeof s.medal === 'string' && VALID_MEDALS.has(s.medal as MatchMedal)
        ? (s.medal as MatchMedal)
        : 'none';
    const grade =
      typeof s.grade === 'string' && VALID_GRADES.has(s.grade as MatchGrade)
        ? (s.grade as MatchGrade)
        : 'none';
    enemyStatsOut.push({
      role: roleVal,
      nickname: cleanText(s.nickname, 40),
      ...(championId ? { championId } : {}),
      medal,
      grade,
      kills: clampNonNegInt(s.kills, 100),
      deaths: clampNonNegInt(s.deaths, 100),
      assists: clampNonNegInt(s.assists, 150),
      gold: clampNonNegInt(s.gold, 250000),
      damageDealt: clampNonNegInt(s.damageDealt, 500000),
      damageTaken: clampNonNegInt(s.damageTaken, 500000),
      turretDamage: clampNonNegInt(s.turretDamage, 200000),
    });
  }
  return enemyStatsOut;
}

function maxMapsForFormat(format: MatchResultRecord['format']): number {
  if (format === 'BO3') return 3;
  if (format === 'BO5') return 5;
  if (format === 'BO7') return 7;
  return 1;
}

function sanitizeMatchRecord(raw: Record<string, unknown>, idOverride?: string): MatchResultRecord | null {
  const rawId = typeof idOverride === 'string' ? idOverride : typeof raw.id === 'string' ? raw.id.trim() : '';
  const id = MATCH_ID_RE.test(rawId) ? rawId : `match_${Date.now().toString(36)}`;
  const title = cleanText(raw.title, 100);
  const opponent = cleanText(raw.opponent, 80);
  if (!title && !opponent) return null;

  const format =
    typeof raw.format === 'string' && VALID_FORMATS.has(raw.format)
      ? (raw.format as MatchResultRecord['format'])
      : 'BO1';
  const result: 'win' | 'loss' = raw.result === 'loss' ? 'loss' : 'win';
  const playedAtRaw = cleanText(raw.playedAt, 40);
  const playedAtDate = playedAtRaw ? new Date(playedAtRaw) : new Date();
  const playedAt = Number.isNaN(playedAtDate.getTime())
    ? new Date().toISOString()
    : playedAtDate.toISOString();

  const maxMaps = maxMapsForFormat(format);
  const mapsOut: MatchMapRecord[] = [];
  if (Array.isArray(raw.maps)) {
    for (let i = 0; i < raw.maps.length && mapsOut.length < maxMaps; i += 1) {
      const mRaw = raw.maps[i];
      if (!mRaw || typeof mRaw !== 'object') continue;
      const m = mRaw as Record<string, unknown>;
      const mSide: TeamSide = m.ourSide === 'red' ? 'red' : 'blue';
      const mResult: 'win' | 'loss' = m.result === 'loss' ? 'loss' : 'win';
      const mRawDur = cleanText(m.duration, 10);
      const mDuration = /^\d{1,3}:[0-5]\d$/.test(mRawDur) ? mRawDur : undefined;
      const mDurMin = parseDurationSeconds(mDuration) / 60;
      const mNotes = cleanText(m.notes, 400);
      const mPlayerStats = sanitizePlayerMatchStats(m.playerStats, mDurMin);
      const mEnemyStats = sanitizeEnemyMatchStats(m.enemyStats);
      mapsOut.push({
        mapNumber: mapsOut.length + 1,
        ourSide: mSide,
        blueBans: sanitizeDraftSlotArray(m.blueBans),
        redBans: sanitizeDraftSlotArray(m.redBans),
        result: mResult,
        ...(mDuration ? { duration: mDuration } : {}),
        ...(mNotes ? { notes: mNotes } : {}),
        playerStats: mPlayerStats,
        ...(mEnemyStats.length > 0 ? { enemyStats: mEnemyStats } : {}),
      });
    }
  }

  const firstMap = mapsOut[0];
  const ourSide: TeamSide = firstMap ? firstMap.ourSide : raw.ourSide === 'red' ? 'red' : 'blue';
  const blueBans = firstMap ? firstMap.blueBans : sanitizeDraftSlotArray(raw.blueBans);
  const redBans = firstMap ? firstMap.redBans : sanitizeDraftSlotArray(raw.redBans);
  const rawDuration = cleanText(raw.duration, 10);
  const duration = firstMap
    ? firstMap.duration
    : /^\d{1,3}:[0-5]\d$/.test(rawDuration)
    ? rawDuration
    : undefined;
  const durMin = parseDurationSeconds(duration) / 60;

  const scoreOur = raw.scoreOur !== undefined ? clampNonNegInt(raw.scoreOur, 99) : undefined;
  const scoreEnemy = raw.scoreEnemy !== undefined ? clampNonNegInt(raw.scoreEnemy, 99) : undefined;
  const scoreStr =
    scoreOur !== undefined && scoreEnemy !== undefined
      ? `${scoreOur}:${scoreEnemy}`
      : cleanText(raw.score, 20) || (result === 'win' ? '1:0' : '0:1');

  const statsOut = firstMap
    ? firstMap.playerStats
    : sanitizePlayerMatchStats(raw.playerStats, durMin);
  const enemyStatsOut = firstMap
    ? firstMap.enemyStats || []
    : sanitizeEnemyMatchStats(raw.enemyStats);

  const nowIso = new Date().toISOString();
  const tournament = cleanText(raw.tournament, 80);
  const notes = cleanText(raw.notes, 500);
  return {
    id,
    title: title || opponent,
    opponent: opponent || title,
    ...(tournament ? { tournament } : {}),
    playedAt,
    format,
    ourSide,
    blueBans,
    redBans,
    result,
    score: scoreStr,
    ...(scoreOur !== undefined ? { scoreOur } : {}),
    ...(scoreEnemy !== undefined ? { scoreEnemy } : {}),
    ...(duration ? { duration } : {}),
    ...(notes ? { notes } : {}),
    playerStats: statsOut,
    ...(enemyStatsOut.length > 0 ? { enemyStats: enemyStatsOut } : {}),
    ...(mapsOut.length > 0 ? { maps: mapsOut } : {}),
    createdAt: typeof raw.createdAt === 'string' ? raw.createdAt : nowIso,
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : nowIso,
  };
}

function sanitizeEventInfo(raw: unknown): EventInfo | null {
  if (!raw || typeof raw !== 'object') return null;
  const e = raw as Record<string, unknown>;
  const title = cleanText(e.title, 120);
  const scheduledAtRaw = cleanText(e.scheduledAt, 40);
  if (!title || !scheduledAtRaw) return null;
  const d = new Date(scheduledAtRaw);
  if (Number.isNaN(d.getTime())) return null;
  const category =
    typeof e.category === 'string' && VALID_EVENT_CATEGORIES.has(e.category as EventCategory)
      ? (e.category as EventCategory)
      : 'scrim';
  const opponent =
    category === 'scrim' || category === 'tournament' ? cleanText(e.opponent, 80) : '';
  const details = cleanText(e.details, 400);
  return {
    title,
    category,
    scheduledAt: d.toISOString(),
    ...(opponent ? { opponent } : {}),
    ...(details ? { details } : {}),
    updatedAt: typeof e.updatedAt === 'string' ? e.updatedAt : new Date().toISOString(),
  };
}

function sanitizeMetaListData(raw: unknown): MetaListData | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const srcCategories =
    obj.categories && typeof obj.categories === 'object' ? obj.categories : obj;
  const normalized = normalizeMetaMap(srcCategories, MAX_META_CATEGORY_SIZE);
  const seen = new Set<string>();
  const cleanCat = (list: string[]): string[] => {
    const out: string[] = [];
    for (const rawId of list) {
      const id = rawId.trim().toLowerCase();
      if (!CHAMP_ID_RE.test(id) || seen.has(id)) continue;
      seen.add(id);
      out.push(id);
      if (out.length >= MAX_META_CATEGORY_SIZE) break;
    }
    return out;
  };
  const categories: MetaListData['categories'] = {
    first_pick: cleanCat(normalized.first_pick),
    strong: cleanCat(normalized.strong),
    special: cleanCat(normalized.special),
    default: cleanCat(normalized.default),
    otp: cleanCat(normalized.otp),
    weak: cleanCat(normalized.weak),
  };
  const patch = cleanText(obj.patch, 24);
  const updatedAt =
    typeof obj.updatedAt === 'string' && !Number.isNaN(new Date(obj.updatedAt).getTime())
      ? obj.updatedAt
      : new Date().toISOString();
  return {
    ...(patch ? { patch } : {}),
    categories,
    updatedAt,
  };
}

function countMetaChampions(meta: MetaListData | null | undefined): number {
  if (!meta?.categories) return 0;
  return META_CATEGORY_ORDER.reduce((sum, cat) => sum + (meta.categories[cat]?.length || 0), 0);
}

function sanitizeDraftSlotArray(raw: unknown, allowPlayerId = false): string[] {
  const out: string[] = [];
  const src = Array.isArray(raw) ? raw : [];
  for (let i = 0; i < 5; i += 1) {
    const val = src[i];
    if (typeof val !== 'string') {
      out.push('');
      continue;
    }
    const clean = val.trim().toLowerCase().slice(0, 40);
    if (!clean) {
      out.push('');
      continue;
    }
    if (allowPlayerId) {
      out.push(isSafePlayerId(clean) ? clean : '');
    } else {
      out.push(CHAMP_ID_RE.test(clean) ? clean : '');
    }
  }
  return out;
}

function hashSessionToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

function sanitizePoolMap(raw: unknown): TierListMap {
  const normalized = normalizePoolMap(raw, MAX_POOL_CATEGORY_SIZE);
  const seen = new Set<string>();
  const filterValid = (list: string[]): string[] => {
    const out: string[] = [];
    for (const item of list) {
      if (out.length >= MAX_POOL_CATEGORY_SIZE) break;
      const id = item.trim().toLowerCase();
      if (!CHAMP_ID_RE.test(id) || seen.has(id)) continue;
      seen.add(id);
      out.push(id);
    }
    return out;
  };
  return {
    confident: filterValid(normalized.confident),
    stable: filterValid(normalized.stable),
    situational: filterValid(normalized.situational),
  };
}

function sanitizeFeaturedList(raw: unknown): string[] {
  return normalizeFeaturedChampions(raw)
    .map((id) => id.trim().toLowerCase())
    .filter((id) => CHAMP_ID_RE.test(id))
    .slice(0, MAX_FEATURED_CHAMPIONS);
}

function getUpstashConfig(): { url: string; token: string } | null {
  const rawUrl = (process.env.UPSTASH_REDIS_REST_URL || '').trim().replace(/\/+$/, '');
  const token = (process.env.UPSTASH_REDIS_REST_TOKEN || '').trim();
  if (!rawUrl || !token) return null;
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return null;
    return { url: parsed.origin + parsed.pathname.replace(/\/+$/, ''), token };
  } catch {
    return null;
  }
}

function parseSyncStoreStrict(raw: string): SyncStore | null {
  try {
    const parsed = JSON.parse(raw) as Partial<SyncStore>;
    if (!parsed || typeof parsed !== 'object') return null;
    return parseSyncStoreObject(parsed);
  } catch {
    return null;
  }
}

function parseSyncStore(raw: string): SyncStore {
  return parseSyncStoreStrict(raw) ?? createEmptyStore();
}

function parseSyncStoreObject(
  parsed: Partial<SyncStore> & { playerTiers?: Record<string, unknown> },
  extraRosterIds?: Iterable<string>
): SyncStore {
    const parsedRoster = sanitizeRosterEntries(parsed.roster);
    const activeIds = new Set(
      (parsedRoster.length > 0 ? parsedRoster : DEFAULT_ROSTER_ENTRIES).map((p) => p.id)
    );
    if (extraRosterIds) {
      for (const id of extraRosterIds) {
        if (isSafePlayerId(id)) activeIds.add(id);
      }
    }
    const playerLinks: Record<string, PlayerLink> = {};
    if (parsed.playerLinks && typeof parsed.playerLinks === 'object') {
      for (const [k, v] of Object.entries(parsed.playerLinks)) {
        if (!TG_USER_KEY_RE.test(k) || !v || typeof v !== 'object') continue;
        const entry = v as Partial<PlayerLink>;
        if (typeof entry.nickname !== 'string' || typeof entry.role !== 'string') continue;
        if (!VALID_ROLES.has(entry.role)) continue;
        const pid = typeof entry.playerId === 'string' ? entry.playerId.slice(0, 40) : '';
        if (pid && !activeIds.has(pid)) continue;
        playerLinks[k] = {
          tgUserKey: k,
          playerId: pid,
          nickname: entry.nickname.slice(0, 40),
          role: entry.role as RoleValue,
          tgName: typeof entry.tgName === 'string' ? entry.tgName.slice(0, 40) : '',
          ...(typeof entry.tgUsername === 'string' && entry.tgUsername.trim()
            ? { tgUsername: entry.tgUsername.trim().toLowerCase().replace(/^@/, '').slice(0, 64) }
            : {}),
          siteUid: typeof entry.siteUid === 'string' ? entry.siteUid.slice(0, 64) : undefined,
          updatedAt:
            typeof entry.updatedAt === 'string' ? entry.updatedAt : new Date().toISOString(),
        };
      }
    }

    const lobbies: Record<string, TrackedLobby> = {};
    if (parsed.lobbies && typeof parsed.lobbies === 'object') {
      for (const [key, val] of Object.entries(parsed.lobbies)) {
        if (!LOBBY_ID_RE.test(key) || !val || typeof val !== 'object') continue;
        const entry = val as Partial<TrackedLobby>;
        if (typeof entry.messageId !== 'number' || typeof entry.baseHtml !== 'string') continue;
        const reactions: Record<string, TrackedTgReaction> = {};
        if (entry.reactions && typeof entry.reactions === 'object') {
          for (const [rk, rv] of Object.entries(entry.reactions)) {
            if (!TG_USER_KEY_RE.test(rk) || !rv || typeof rv !== 'object') continue;
            const r = rv as Partial<TrackedTgReaction>;
            const roleVal =
              typeof r.role === 'string' && VALID_ROLES.has(r.role)
                ? (r.role as RoleValue)
                : 'flex';
            const respVal =
              typeof r.response === 'string' && VALID_RSVP.has(r.response)
                ? (r.response as RsvpValue)
                : 'in';
            reactions[rk] = {
              id: rk,
              displayName: typeof r.displayName === 'string' ? r.displayName.slice(0, 40) : 'Игрок',
              tgName: typeof r.tgName === 'string' ? r.tgName.slice(0, 40) : '',
              role: roleVal,
              playerId: typeof r.playerId === 'string' ? r.playerId.slice(0, 40) : undefined,
              response: respVal,
              emoji: typeof r.emoji === 'string' ? r.emoji.slice(0, 8) : RSVP_EMOJI[respVal],
              source: r.source === 'reaction' ? 'reaction' : 'button',
              updatedAt:
                typeof r.updatedAt === 'string' ? r.updatedAt : new Date().toISOString(),
            };
          }
        }
        lobbies[key] = {
          lobbyId: key,
          messageId: entry.messageId,
          baseHtml: entry.baseHtml,
          status: entry.status === 'cancelled' ? 'cancelled' : 'active',
          reactions,
          siteRsvps:
            entry.siteRsvps && typeof entry.siteRsvps === 'object' ? entry.siteRsvps : {},
          updatedAt:
            typeof entry.updatedAt === 'string' ? entry.updatedAt : new Date().toISOString(),
        };
      }
    }

    const playerPools: Record<string, StoredPlayerPool> = {};
    const rawPoolsSource =
      parsed.playerPools && typeof parsed.playerPools === 'object'
        ? parsed.playerPools
        : parsed.playerTiers && typeof parsed.playerTiers === 'object'
          ? parsed.playerTiers
          : null;
    if (rawPoolsSource) {
      for (const [pid, val] of Object.entries(rawPoolsSource)) {
        if (!activeIds.has(pid) || !val || typeof val !== 'object') continue;
        const t = val as Record<string, unknown>;
        const clean = sanitizePoolMap(t);
        playerPools[pid] = {
          ...clean,
          ...(Array.isArray(t.featured) ? { featured: sanitizeFeaturedList(t.featured) } : {}),
          updatedAt: typeof t.updatedAt === 'string' ? t.updatedAt : new Date().toISOString(),
        };
      }
    }

    const tgSessions: Record<string, StoredTgSession> = {};
    if (parsed.tgSessions && typeof parsed.tgSessions === 'object') {
      for (const [hash, val] of Object.entries(parsed.tgSessions)) {
        if (!SESSION_HASH_RE.test(hash) || !val || typeof val !== 'object') continue;
        const s = val as Partial<StoredTgSession>;
        if (typeof s.tgUserKey !== 'string' || !TG_USER_KEY_RE.test(s.tgUserKey)) continue;
        tgSessions[hash] = {
          tgUserKey: s.tgUserKey,
          updatedAt: typeof s.updatedAt === 'string' ? s.updatedAt : new Date().toISOString(),
        };
      }
    }

    const teamDrafts: Record<string, StoredTeamDraft> = {};
    if (parsed.teamDrafts && typeof parsed.teamDrafts === 'object') {
      for (const [id, val] of Object.entries(parsed.teamDrafts)) {
        if (!DRAFT_ID_RE.test(id) || !val || typeof val !== 'object') continue;
        const d = val as Partial<StoredTeamDraft>;
        const nowIso = new Date().toISOString();
        teamDrafts[id] = {
          id,
          name: typeof d.name === 'string' ? d.name.trim().slice(0, 80) || 'Без названия' : 'Без названия',
          note: typeof d.note === 'string' ? d.note.trim().slice(0, 400) : '',
          ourSide: d.ourSide === 'red' ? 'red' : 'blue',
          blueBans: sanitizeDraftSlotArray(d.blueBans),
          redBans: sanitizeDraftSlotArray(d.redBans),
          bluePicks: sanitizeDraftSlotArray(d.bluePicks),
          redPicks: sanitizeDraftSlotArray(d.redPicks),
          ourLineup: sanitizeDraftSlotArray(d.ourLineup, true),
          ...(typeof d.authorLabel === 'string' ? { authorLabel: d.authorLabel.slice(0, 40) } : {}),
          createdAt: typeof d.createdAt === 'string' ? d.createdAt : nowIso,
          updatedAt: typeof d.updatedAt === 'string' ? d.updatedAt : nowIso,
        };
      }
    }

    const matches: Record<string, MatchResultRecord> = {};
    if (parsed.matches && typeof parsed.matches === 'object') {
      for (const [id, val] of Object.entries(parsed.matches)) {
        if (!MATCH_ID_RE.test(id) || !val || typeof val !== 'object') continue;
        const clean = sanitizeMatchRecord(val as unknown as Record<string, unknown>, id);
        if (clean) matches[id] = clean;
      }
    }

    const scheduleEvent = sanitizeEventInfo(parsed.scheduleEvent);
    const metaList = sanitizeMetaListData(parsed.metaList);

    const notifSubscribers: Record<string, NotifSubscriber> = {};
    if (parsed.notifSubscribers && typeof parsed.notifSubscribers === 'object') {
      for (const [k, v] of Object.entries(parsed.notifSubscribers)) {
        if (!TG_USER_KEY_RE.test(k) || !v || typeof v !== 'object') continue;
        const entry = v as Partial<NotifSubscriber>;
        if (typeof entry.chatId !== 'number' && typeof entry.chatId !== 'string') continue;
        notifSubscribers[k] = {
          chatId: entry.chatId,
          enabled: Boolean(entry.enabled),
          updatedAt:
            typeof entry.updatedAt === 'string' ? entry.updatedAt : new Date().toISOString(),
        };
      }
    }

    const parsedFormerPlayers = sanitizeFormerPlayers(parsed.formerPlayers);

    return {
      lastUpdateId:
        typeof parsed.lastUpdateId === 'number' && Number.isFinite(parsed.lastUpdateId)
          ? parsed.lastUpdateId
          : 0,
      roster: parsedRoster,
      formerPlayers: parsedFormerPlayers,
      playerLinks,
      lobbies,
      playerPools,
      tgSessions,
      teamDrafts,
      matches,
      scheduleEvent,
      metaList,
      notifSubscribers,
    };
}

const syncStore: SyncStore = loadSyncStore();
const pendingAuthCodes = new Map<string, PendingAuthCode>();
const pendingLoginSessions = new Map<string, PendingLoginSession>();
const loginCodeToToken = new Map<string, string>();
let persistTimer: ReturnType<typeof setTimeout> | null = null;
let redisWriteInFlight = false;
let redisWriteDirty = false;
let redisHydrated = false;
let redisHydratePromise: Promise<boolean> | null = null;

function loadSyncStore(): SyncStore {
  try {
    if (!fs.existsSync(SYNC_FILE)) return createEmptyStore();
    return parseSyncStore(fs.readFileSync(SYNC_FILE, 'utf8'));
  } catch {
    return createEmptyStore();
  }
}

async function hydrateSyncStoreFromRedis(): Promise<boolean> {
  const cfg = getUpstashConfig();
  if (!cfg) return true;
  if (redisHydrated) return true;
  if (redisHydratePromise) return redisHydratePromise;

  redisHydratePromise = (async () => {
    try {
      const resp = await fetch(`${cfg.url}/get/${encodeURIComponent(REDIS_SYNC_KEY)}`, {
        method: 'GET',
        headers: { Authorization: `Bearer ${cfg.token}` },
        signal: AbortSignal.timeout(6000),
      });
      if (!resp.ok) {
        console.error('Upstash Redis read failed with status:', resp.status);
        return false;
      }
      const body = (await resp.json()) as { result?: unknown };
      if (body.result === null || body.result === undefined) {
        redisHydrated = true;
        return true;
      }
      if (typeof body.result !== 'string') {
        console.error('Unexpected Upstash Redis payload type; refusing to mark store hydrated');
        return false;
      }
      if (body.result.length > 0) {
        const remote = parseSyncStoreStrict(body.result);
        if (!remote) {
          console.error('Failed to parse Upstash Redis sync state; refusing to overwrite remote data');
          return false;
        }
        syncStore.lastUpdateId = Math.max(syncStore.lastUpdateId, remote.lastUpdateId);
        if (remote.roster && remote.roster.length > 0 && (!syncStore.roster || syncStore.roster.length === 0)) {
          syncStore.roster = remote.roster;
        }
        if (remote.formerPlayers && remote.formerPlayers.length > 0) {
          const mergedFormer = new Map<string, FormerPlayerEntry>();
          for (const entry of remote.formerPlayers) {
            mergedFormer.set(entry.id, entry);
          }
          for (const localEntry of syncStore.formerPlayers || []) {
            const existing = mergedFormer.get(localEntry.id);
            if (!existing || new Date(localEntry.removedAt).getTime() >= new Date(existing.removedAt).getTime()) {
              mergedFormer.set(localEntry.id, localEntry);
            }
          }
          syncStore.formerPlayers = Array.from(mergedFormer.values()).sort(
            (a, b) => new Date(b.removedAt).getTime() - new Date(a.removedAt).getTime()
          );
        }
        syncStore.playerLinks = { ...remote.playerLinks, ...syncStore.playerLinks };
        syncStore.lobbies = { ...remote.lobbies, ...syncStore.lobbies };
        for (const [pid, remotePool] of Object.entries(remote.playerPools)) {
          const local = syncStore.playerPools[pid];
          if (!local || new Date(remotePool.updatedAt).getTime() >= new Date(local.updatedAt).getTime()) {
            syncStore.playerPools[pid] = remotePool;
          }
        }
        syncStore.tgSessions = { ...remote.tgSessions, ...syncStore.tgSessions };
        for (const [id, remoteDraft] of Object.entries(remote.teamDrafts)) {
          const local = syncStore.teamDrafts[id];
          if (
            !local ||
            new Date(remoteDraft.updatedAt).getTime() >= new Date(local.updatedAt).getTime()
          ) {
            syncStore.teamDrafts[id] = remoteDraft;
          }
        }
        for (const [id, remoteMatch] of Object.entries(remote.matches)) {
          const local = syncStore.matches[id];
          if (
            !local ||
            new Date(remoteMatch.updatedAt).getTime() >= new Date(local.updatedAt).getTime()
          ) {
            syncStore.matches[id] = remoteMatch;
          }
        }
        if (remote.scheduleEvent) {
          const localEv = syncStore.scheduleEvent;
          const remoteTs = remote.scheduleEvent.updatedAt
            ? new Date(remote.scheduleEvent.updatedAt).getTime() || 0
            : 0;
          const localTs = localEv?.updatedAt ? new Date(localEv.updatedAt).getTime() || 0 : 0;
          if (!localEv || remoteTs >= localTs) {
            syncStore.scheduleEvent = remote.scheduleEvent;
          }
        }
        if (remote.metaList) {
          const localMeta = syncStore.metaList;
          const remoteTs = remote.metaList.updatedAt
            ? new Date(remote.metaList.updatedAt).getTime() || 0
            : 0;
          const localTs = localMeta?.updatedAt ? new Date(localMeta.updatedAt).getTime() || 0 : 0;
          if (!localMeta || remoteTs >= localTs) {
            syncStore.metaList = remote.metaList;
          }
        }
        for (const [k, remoteSub] of Object.entries(remote.notifSubscribers)) {
          const local = syncStore.notifSubscribers[k];
          if (
            !local ||
            new Date(remoteSub.updatedAt).getTime() >= new Date(local.updatedAt).getTime()
          ) {
            syncStore.notifSubscribers[k] = remoteSub;
          }
        }
        pruneStore();
        writeLocalSyncFile();
      }
      redisHydrated = true;
      return true;
    } catch {
      console.error('Failed to hydrate Telegram sync state from Upstash Redis');
      return false;
    } finally {
      redisHydratePromise = null;
    }
  })();

  return redisHydratePromise;
}

function prunePendingCodes(): void {
  const now = Date.now();
  for (const [k, v] of pendingAuthCodes) {
    if (v.expiresAt <= now) pendingAuthCodes.delete(k);
  }
  if (pendingAuthCodes.size > MAX_PENDING_CODES) {
    const excess = pendingAuthCodes.size - MAX_PENDING_CODES;
    let count = 0;
    for (const k of pendingAuthCodes.keys()) {
      pendingAuthCodes.delete(k);
      count += 1;
      if (count >= excess) break;
    }
  }
  for (const [tok, sess] of pendingLoginSessions) {
    if (sess.expiresAt <= now) {
      pendingLoginSessions.delete(tok);
      loginCodeToToken.delete(sess.code);
    }
  }
  if (pendingLoginSessions.size > MAX_PENDING_CODES) {
    const excess = pendingLoginSessions.size - MAX_PENDING_CODES;
    let count = 0;
    for (const [tok, sess] of pendingLoginSessions) {
      pendingLoginSessions.delete(tok);
      loginCodeToToken.delete(sess.code);
      count += 1;
      if (count >= excess) break;
    }
  }
}

function pruneStore(): void {
  const keys = Object.keys(syncStore.lobbies);
  if (keys.length > MAX_TRACKED_LOBBIES) {
    keys.sort((a, b) => {
      const ta = new Date(syncStore.lobbies[a].updatedAt).getTime() || 0;
      const tb = new Date(syncStore.lobbies[b].updatedAt).getTime() || 0;
      return ta - tb;
    });
    const toDrop = keys.slice(0, keys.length - MAX_TRACKED_LOBBIES);
    for (const k of toDrop) {
      delete syncStore.lobbies[k];
    }
  }
  const sessKeys = Object.keys(syncStore.tgSessions);
  if (sessKeys.length > MAX_TG_SESSIONS) {
    sessKeys.sort((a, b) => {
      const ta = new Date(syncStore.tgSessions[a].updatedAt).getTime() || 0;
      const tb = new Date(syncStore.tgSessions[b].updatedAt).getTime() || 0;
      return ta - tb;
    });
    for (const k of sessKeys.slice(0, sessKeys.length - MAX_TG_SESSIONS)) {
      delete syncStore.tgSessions[k];
    }
  }
  const draftKeys = Object.keys(syncStore.teamDrafts);
  if (draftKeys.length > MAX_TEAM_DRAFTS) {
    draftKeys.sort((a, b) => {
      const ta = new Date(syncStore.teamDrafts[a].updatedAt).getTime() || 0;
      const tb = new Date(syncStore.teamDrafts[b].updatedAt).getTime() || 0;
      return ta - tb;
    });
    for (const k of draftKeys.slice(0, draftKeys.length - MAX_TEAM_DRAFTS)) {
      delete syncStore.teamDrafts[k];
    }
  }
  const matchKeys = Object.keys(syncStore.matches);
  if (matchKeys.length > MAX_MATCHES) {
    matchKeys.sort((a, b) => {
      const ta = new Date(syncStore.matches[a].playedAt).getTime() || 0;
      const tb = new Date(syncStore.matches[b].playedAt).getTime() || 0;
      return ta - tb;
    });
    for (const k of matchKeys.slice(0, matchKeys.length - MAX_MATCHES)) {
      delete syncStore.matches[k];
    }
  }
  if (Array.isArray(syncStore.formerPlayers) && syncStore.formerPlayers.length > MAX_FORMER_PLAYERS) {
    syncStore.formerPlayers = [...syncStore.formerPlayers]
      .sort((a, b) => new Date(b.removedAt).getTime() - new Date(a.removedAt).getTime())
      .slice(0, MAX_FORMER_PLAYERS);
  }
}

function writeLocalSyncFile(): void {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const tmpFile = `${SYNC_FILE}.tmp`;
    fs.writeFileSync(tmpFile, JSON.stringify(syncStore), 'utf8');
    fs.renameSync(tmpFile, SYNC_FILE);
  } catch {
    console.error('Failed to persist Telegram sync state locally');
  }
}

async function flushSyncStoreToRedis(skipHydrateBeforeWrite = false): Promise<void> {
  const cfg = getUpstashConfig();
  if (!cfg) return;
  if (!redisHydrated) {
    if (skipHydrateBeforeWrite) {
      console.error('Skipped Upstash Redis write on shutdown because store is not hydrated');
      return;
    }
    const ok = await hydrateSyncStoreFromRedis();
    if (!ok || !redisHydrated) {
      console.error('Refusing to overwrite Upstash Redis before hydration succeeds');
      return;
    }
  }
  if (redisWriteInFlight) {
    redisWriteDirty = true;
    return;
  }
  redisWriteInFlight = true;
  try {
    do {
      redisWriteDirty = false;
      pruneStore();
      const resp = await fetch(cfg.url, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${cfg.token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(['SET', REDIS_SYNC_KEY, JSON.stringify(syncStore)]),
        signal: AbortSignal.timeout(6000),
      });
      if (!resp.ok) {
        console.error('Upstash Redis write failed with status:', resp.status);
        break;
      }
    } while (redisWriteDirty);
  } catch {
    console.error('Failed to persist Telegram sync state to Upstash Redis');
  } finally {
    redisWriteInFlight = false;
  }
}

function schedulePersist(): void {
  if (persistTimer) return;
  persistTimer = setTimeout(() => {
    persistTimer = null;
    pruneStore();
    writeLocalSyncFile();
    void flushSyncStoreToRedis();
  }, 250);
}

function persistNow(): void {
  if (persistTimer) {
    clearTimeout(persistTimer);
    persistTimer = null;
  }
  pruneStore();
  writeLocalSyncFile();
  void flushSyncStoreToRedis();
}

function findLobbyByMessageId(messageId: number): TrackedLobby | null {
  for (const lobby of Object.values(syncStore.lobbies)) {
    if (lobby.messageId === messageId) return lobby;
  }
  return null;
}

function findLinkByPlayerId(playerId: string): PlayerLink | null {
  if (!playerId) return null;
  for (const link of Object.values(syncStore.playerLinks)) {
    if (link.playerId === playerId) return link;
  }
  return null;
}

function hashTgUserId(rawId: number | string): string {
  return 'tg_' + crypto.createHash('sha256').update(String(rawId)).digest('hex').slice(0, 12);
}

function formatTgUserName(user: {
  first_name?: unknown;
  last_name?: unknown;
  username?: unknown;
}): string {
  const first = typeof user.first_name === 'string' ? user.first_name.trim() : '';
  const last = typeof user.last_name === 'string' ? user.last_name.trim() : '';
  const username = typeof user.username === 'string' ? user.username.trim() : '';
  if (first && last) {
    return `${first} ${last.charAt(0)}.`.slice(0, 40);
  }
  if (first) return first.slice(0, 40);
  if (username) return `@${username}`.slice(0, 40);
  return 'Игрок';
}

function matchRosterByTgProfile(user: {
  first_name?: unknown;
  last_name?: unknown;
  username?: unknown;
}): KnownPlayer | null {
  const candidates = [
    typeof user.first_name === 'string' ? user.first_name.trim().toLowerCase() : '',
    typeof user.username === 'string' ? user.username.trim().toLowerCase().replace(/^@/, '') : '',
  ].filter(Boolean);

  for (const player of getActiveRoster()) {
    for (const c of candidates) {
      if (player.aliases.some((alias) => c === alias || c.includes(alias))) {
        return player;
      }
    }
  }
  return null;
}

function resolveTgIdentity(
  userKey: string,
  from: { first_name?: unknown; last_name?: unknown; username?: unknown },
  existingRole?: RoleValue
): {
  displayName: string;
  tgName: string;
  role: RoleValue;
  playerId?: string;
  isAuthorized: boolean;
} {
  const tgName = formatTgUserName(from);
  const savedLink = syncStore.playerLinks[userKey];
  if (savedLink) {
    return {
      displayName: savedLink.nickname,
      tgName,
      role: savedLink.role,
      playerId: savedLink.playerId || undefined,
      isAuthorized: true,
    };
  }
  const matched = matchRosterByTgProfile(from);
  if (matched) {
    return {
      displayName: matched.nickname,
      tgName,
      role: existingRole && existingRole !== 'flex' ? existingRole : matched.role,
      playerId: matched.id,
      isAuthorized: true,
    };
  }
  return {
    displayName: tgName,
    tgName,
    role: existingRole || 'flex',
    isAuthorized: false,
  };
}

function mapEmojiToRsvp(emoji: string): { response: RsvpValue; emoji: string } | null {
  const clean = emoji.trim();
  if (!clean) return null;
  if (IN_EMOJIS.has(clean)) return { response: 'in', emoji: clean };
  if (MAYBE_EMOJIS.has(clean)) return { response: 'maybe', emoji: clean };
  if (OUT_EMOJIS.has(clean)) return { response: 'out', emoji: clean };
  return null;
}

function normalizeTgUsername(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const clean = raw.trim().toLowerCase().replace(/^@/, '').slice(0, 64);
  return clean || undefined;
}

function buildRegistrationStep1Keyboard() {
  const roster = getActiveRoster();
  const rows: { text: string; callback_data: string }[][] = [];
  for (let i = 0; i < roster.length; i += 2) {
    const row = roster.slice(i, i + 2).map((p) => ({
      text: p.displayLabel,
      callback_data: `reg:pick:${p.id}`,
    }));
    rows.push(row);
  }
  return { inline_keyboard: rows };
}

function buildRegistrationStep2Keyboard(playerId: string) {
  return {
    inline_keyboard: [
      [
        { text: '🟢 Подтвердить', callback_data: `reg:confirm:${playerId}` },
        { text: '🔴 Отмена', callback_data: 'reg:back' },
      ],
    ],
  };
}

const REG_STEP1_TEXT = [
  '🔐 <b>Регистрация</b>',
  'Шаг 1 из 2',
  '',
  'Привяжите свой аккаунт для получения доступа к функциям команды',
].join('\n');

const NOT_IN_CHAT_TEXT = '😢 Сожалеем функция доступна только пользователям чата Iron Mantis';

const INFO_COMMANDS_TEXT = [
  '📜 <b>Справочник команд</b>',
  '/start - регистрация в системе',
  '/profile @тег участника - показывать статистику игрока и его пул (статистика текстом, пул - картинка)',
  '/myprofile - показывать мою статистику (статистика текстом, пул - картинка)',
  '/meta - актуальная мета команды (картинка)',
  '/notification - присылать мне уведомление о предстоящих матчах',
].join('\n');

function buildAuthPickerKeyboard() {
  return buildRegistrationStep1Keyboard();
}

function formatMskDateAndTime(iso: string): { dateStr: string; timeStr: string } {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return { dateStr: iso, timeStr: '' };
  try {
    const dateStr = new Intl.DateTimeFormat('ru-RU', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      timeZone: 'Europe/Moscow',
    }).format(d);
    const timeStr = new Intl.DateTimeFormat('ru-RU', {
      hour: '2-digit',
      minute: '2-digit',
      timeZone: 'Europe/Moscow',
    }).format(d);
    return { dateStr, timeStr };
  } catch {
    return { dateStr: d.toISOString().slice(0, 10), timeStr: d.toISOString().slice(11, 16) };
  }
}

async function sendScheduleNotificationsToSubscribers(
  token: string,
  title: string,
  scheduledAt: string,
  opponent?: string
): Promise<number> {
  const { dateStr, timeStr } = formatMskDateAndTime(scheduledAt);
  const lines = [`🏆 Событие: ${title}`];
  if (opponent && opponent.trim()) {
    lines.push(`⚔️ Соперник: ${opponent.trim()}`);
  }
  lines.push(`📅 Дата: ${dateStr}`);
  lines.push(`⏰ Время МСК: ${timeStr || '—'}`);
  const text = lines.join('\n');

  const targets = Object.entries(syncStore.notifSubscribers).filter(
    ([, sub]) => sub.enabled && sub.chatId !== undefined && sub.chatId !== ''
  );
  if (targets.length === 0) return 0;

  let sent = 0;
  for (const [userKey, sub] of targets) {
    const res = await telegramApiCall(token, 'sendMessage', {
      chat_id: sub.chatId,
      text,
      disable_web_page_preview: true,
    });
    if (res.ok) {
      sent += 1;
    } else if (res.status === 403) {
      // User blocked bot — disable subscription automatically
      syncStore.notifSubscribers[userKey] = {
        ...sub,
        enabled: false,
        updatedAt: new Date().toISOString(),
      };
      schedulePersist();
    }
  }
  return sent;
}

function getAppPublicUrl(): string {
  const raw = (process.env.APP_URL || process.env.RENDER_EXTERNAL_URL || '')
    .trim()
    .replace(/\/+$/, '');
  try {
    const parsed = new URL(raw);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.origin;
    }
  } catch {
    // APP_URL / RENDER_EXTERNAL_URL not configured
  }
  return '';
}

function createTelegramMagicLoginUrl(userKey: string): string | null {
  const appUrl = getAppPublicUrl();
  if (!appUrl) return null;
  const freshToken = crypto.randomBytes(12).toString('hex');
  syncStore.tgSessions[hashSessionToken(freshToken)] = {
    tgUserKey: userKey,
    updatedAt: new Date().toISOString(),
  };
  persistNow();
  return `${appUrl}/?tg_login=${freshToken}`;
}

const authDeleteTimers = new Map<string, ReturnType<typeof setTimeout>>();

function scheduleAutoDelete(
  token: string,
  chatId: number | string,
  messageId: number,
  delayMs = 5000
): void {
  const key = `${chatId}:${messageId}`;
  const prev = authDeleteTimers.get(key);
  if (prev) clearTimeout(prev);

  const timer = setTimeout(() => {
    authDeleteTimers.delete(key);
    telegramApiCall(token, 'deleteMessage', {
      chat_id: chatId,
      message_id: messageId,
    }).catch(() => {
      // Ignore if message was already deleted or bot lacks delete permission
    });
  }, delayMs);

  authDeleteTimers.set(key, timer);
}

function applyPlayerLinkToStore(
  userKey: string,
  playerId: string,
  nickname: string,
  role: RoleValue,
  tgName: string,
  siteUid?: string,
  tgUsername?: string
): TrackedLobby[] {
  const nowIso = new Date().toISOString();

  // Ensure a single player slot isn't held by two different TG accounts
  if (playerId) {
    for (const [k, existing] of Object.entries(syncStore.playerLinks)) {
      if (k !== userKey && existing.playerId === playerId) {
        delete syncStore.playerLinks[k];
      }
    }
  }
  // Ensure a single Google UID isn't bound to two different TG accounts
  if (siteUid) {
    for (const [k, existing] of Object.entries(syncStore.playerLinks)) {
      if (k !== userKey && existing.siteUid === siteUid) {
        delete syncStore.playerLinks[k];
      }
    }
  }

  if (!playerId) {
    delete syncStore.playerLinks[userKey];
  } else {
    const prev = syncStore.playerLinks[userKey];
    const cleanUname = normalizeTgUsername(tgUsername) || prev?.tgUsername;
    syncStore.playerLinks[userKey] = {
      tgUserKey: userKey,
      playerId,
      nickname: nickname || playerId,
      role,
      tgName: tgName || prev?.tgName || '',
      ...(cleanUname ? { tgUsername: cleanUname } : {}),
      siteUid: siteUid || prev?.siteUid,
      updatedAt: nowIso,
    };
  }

  const updatedLobbies: TrackedLobby[] = [];
  for (const lobby of Object.values(syncStore.lobbies)) {
    const r = lobby.reactions[userKey];
    if (!r) continue;
    if (playerId) {
      r.displayName = nickname || playerId;
      r.role = role;
      r.playerId = playerId;
    } else {
      r.displayName = r.tgName || r.displayName;
      r.role = 'flex';
      r.playerId = undefined;
    }
    r.updatedAt = nowIso;
    lobby.updatedAt = nowIso;
    if (lobby.status === 'active') updatedLobbies.push(lobby);
  }
  schedulePersist();
  return updatedLobbies;
}

interface FirebaseConfigFile {
  projectId?: string;
}

function loadProjectId(): string {
  try {
    const raw = fs.readFileSync(path.resolve(__dirname, 'firebase-applet-config.json'), 'utf8');
    const parsed = JSON.parse(raw) as FirebaseConfigFile;
    if (typeof parsed.projectId === 'string' && parsed.projectId.trim()) {
      return parsed.projectId.trim();
    }
  } catch {
    // Fallback to env if file is unavailable
  }
  return (process.env.FIREBASE_PROJECT_ID || '').trim();
}

const FIREBASE_PROJECT_ID = loadProjectId();

let cachedCerts: Record<string, string> = {};
let certsExpiresAt = 0;

async function getGooglePublicCerts(): Promise<Record<string, string>> {
  const now = Date.now();
  if (now < certsExpiresAt && Object.keys(cachedCerts).length > 0) {
    return cachedCerts;
  }
  const resp = await fetch(GOOGLE_CERTS_URL, { signal: AbortSignal.timeout(8000) });
  if (!resp.ok) {
    throw new Error('Failed to fetch Firebase public certificates');
  }
  const data = (await resp.json()) as Record<string, string>;
  const cacheControl = resp.headers.get('cache-control') || '';
  const match = cacheControl.match(/max-age=(\d+)/i);
  const maxAgeSec = match ? Math.max(60, Math.min(21600, Number(match[1]))) : 3600;
  cachedCerts = data;
  certsExpiresAt = now + maxAgeSec * 1000;
  return cachedCerts;
}

interface VerifiedFirebaseUser {
  uid: string;
  email: string;
  emailVerified: boolean;
}

function decodeBase64Url(input: string): Buffer {
  const normalized = input.replace(/-/g, '+').replace(/_/g, '/');
  const pad = normalized.length % 4;
  return Buffer.from(pad ? normalized + '='.repeat(4 - pad) : normalized, 'base64');
}

async function verifyFirebaseIdToken(
  authHeader: string | undefined
): Promise<VerifiedFirebaseUser | null> {
  if (!FIREBASE_PROJECT_ID || !authHeader || !authHeader.startsWith('Bearer ')) {
    return null;
  }
  const token = authHeader.slice(7).trim();
  const parts = token.split('.');
  if (parts.length !== 3) return null;

  try {
    const header = JSON.parse(decodeBase64Url(parts[0]).toString('utf8')) as {
      alg?: string;
      kid?: string;
    };
    if (header.alg !== 'RS256' || typeof header.kid !== 'string' || !header.kid) {
      return null;
    }

    const certs = await getGooglePublicCerts();
    const cert = certs[header.kid];
    if (!cert) return null;

    const verifier = crypto.createVerify('RSA-SHA256');
    verifier.update(`${parts[0]}.${parts[1]}`);
    verifier.end();
    const isValidSig = verifier.verify(cert, decodeBase64Url(parts[2]));
    if (!isValidSig) return null;

    const payload = JSON.parse(decodeBase64Url(parts[1]).toString('utf8')) as {
      aud?: string;
      iss?: string;
      sub?: string;
      exp?: number;
      iat?: number;
      email?: string;
      email_verified?: boolean;
    };

    const nowSec = Math.floor(Date.now() / 1000);
    if (payload.aud !== FIREBASE_PROJECT_ID) return null;
    if (payload.iss !== `https://securetoken.google.com/${FIREBASE_PROJECT_ID}`) return null;
    if (typeof payload.sub !== 'string' || !payload.sub) return null;
    if (typeof payload.exp !== 'number' || payload.exp <= nowSec) return null;
    if (typeof payload.iat !== 'number' || payload.iat > nowSec + 60) return null;
    if (payload.email_verified !== true || typeof payload.email !== 'string') return null;

    return {
      uid: payload.sub,
      email: payload.email,
      emailVerified: true,
    };
  } catch {
    return null;
  }
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function cleanText(val: unknown, maxLen: number): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

function formatDateRu(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  try {
    return (
      new Intl.DateTimeFormat('ru-RU', {
        day: 'numeric',
        month: 'long',
        hour: '2-digit',
        minute: '2-digit',
        timeZone: 'Europe/Moscow',
      }).format(d) + ' МСК'
    );
  } catch {
    return d.toISOString().slice(0, 16).replace('T', ' ');
  }
}

const lastNotifyByUid = new Map<string, number>();

function checkRateLimit(uid: string): boolean {
  const now = Date.now();
  const prev = lastNotifyByUid.get(uid) || 0;
  if (now - prev < 1200) return false;
  lastNotifyByUid.set(uid, now);
  if (lastNotifyByUid.size > 500) {
    for (const [k, ts] of lastNotifyByUid) {
      if (now - ts > 60000) lastNotifyByUid.delete(k);
    }
  }
  return true;
}

function getTelegramCredentials() {
  const token = (process.env.TELEGRAM_BOT_TOKEN || '').trim();
  const chatId = (process.env.TELEGRAM_CHAT_ID || '').trim();
  return { token, chatId, configured: Boolean(token && chatId) };
}

function buildLobbyReplyMarkup(lobbyId: string) {
  return {
    inline_keyboard: [
      [
        { text: '🟢 Буду', callback_data: `l:in:${lobbyId}` },
        { text: '🟠 Возможно', callback_data: `l:maybe:${lobbyId}` },
        { text: '🔴 Нет', callback_data: `l:out:${lobbyId}` },
      ],
    ],
  };
}

function buildBaseLobbyHtml(body: Record<string, unknown>, action: string): string | null {
  const title = cleanText(body.title, 100);
  if (!title) return null;

  const scheduledAt = cleanText(body.scheduledAt, 40);

  const headerMap: Record<string, string> = {
    created: '🟢 <b>Iron Mantis Новая игра</b>',
    updated: '🟡 <b>Iron Mantis Обновление игры</b>',
    reminder: '🔔 <b>Iron Mantis Напоминание об игре</b>',
    cancelled: '🔴 <b>Iron Mantis Игра отменена</b>',
  };

  const lines: string[] = [headerMap[action] || headerMap.created];
  lines.push(`🏆 <b>${escapeHtml(title)}</b>`);
  if (scheduledAt) {
    const { dateStr, timeStr } = formatMskDateAndTime(scheduledAt);
    lines.push(`📅 Дата: ${escapeHtml(dateStr)}`);
    if (timeStr) {
      lines.push(`⏰ Время МСК: ${escapeHtml(timeStr)}`);
    }
  }

  return lines.join('\n');
}

function renderLobbyWithAttendance(lobby: TrackedLobby): string {
  const merged: { label: string; response: RsvpValue; rawName: string }[] = [];
  const seenKeys = new Set<string>();

  for (const r of Object.values(lobby.siteRsvps)) {
    const linkedByUid = Object.values(syncStore.playerLinks).find(
      (link) => link.siteUid && link.siteUid === r.uid
    );
    const label = linkedByUid
      ? `${ROLE_LABELS[linkedByUid.role] || 'FLEX'} | ${linkedByUid.nickname}`
      : r.role && r.role !== 'flex'
      ? `${ROLE_LABELS[r.role]} | ${r.displayName}`
      : r.displayName;
    const rawName = (linkedByUid?.nickname || r.displayName).toLowerCase();
    seenKeys.add(rawName);
    merged.push({ label, response: r.response, rawName });
  }

  for (const [userKey, r] of Object.entries(lobby.reactions)) {
    const linked = syncStore.playerLinks[userKey];
    const displayNick = linked?.nickname || r.displayName;
    const displayRole = linked?.role || r.role;
    const rawName = displayNick.toLowerCase();
    if (seenKeys.has(rawName)) continue;
    seenKeys.add(rawName);
    const label =
      linked || (displayRole && displayRole !== 'flex')
        ? `${ROLE_LABELS[displayRole] || 'FLEX'} | ${displayNick}`
        : displayNick;
    merged.push({ label, response: r.response, rawName });
  }

  const inList = merged.filter((e) => e.response === 'in');
  const maybeList = merged.filter((e) => e.response === 'maybe');
  const outList = merged.filter((e) => e.response === 'out');

  const lines: string[] = [lobby.baseHtml];

  if (lobby.status === 'active') {
    lines.push('');
    lines.push(
      `🟢 <b>Буду (${inList.length}):</b> ` +
        (inList.length > 0 ? inList.map((e) => escapeHtml(e.label)).join(', ') : '—')
    );
    lines.push(
      `🟠 <b>Возможно (${maybeList.length}):</b> ` +
        (maybeList.length > 0 ? maybeList.map((e) => escapeHtml(e.label)).join(', ') : '—')
    );
    lines.push(
      `🔴 <b>Нет (${outList.length}):</b> ` +
        (outList.length > 0 ? outList.map((e) => escapeHtml(e.label)).join(', ') : '—')
    );
  }

  return lines.join('\n');
}

async function telegramApiCall(
  token: string,
  method: string,
  payload: Record<string, unknown>,
  timeoutMs = 10000
): Promise<{ ok: boolean; status: number; result?: unknown; description?: string }> {
  try {
    const resp = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(timeoutMs),
    });
    const data = (await resp.json().catch(() => null)) as {
      ok?: boolean;
      result?: unknown;
      description?: string;
    } | null;
    if (!resp.ok || !data?.ok) {
      return {
        ok: false,
        status: resp.status,
        description: data?.description || '',
      };
    }
    return { ok: true, status: resp.status, result: data.result };
  } catch {
    return { ok: false, status: 0, description: 'network_error' };
  }
}

const tierCardFileIdCache = new Map<string, string>();
const MAX_TIER_FILE_ID_CACHE = 60;
const metaCardFileIdCache = new Map<string, string>();
const MAX_META_FILE_ID_CACHE = 20;

async function sendTelegramPhoto(
  token: string,
  chatId: number | string,
  pngBuffer: Buffer,
  captionHtml: string,
  filename = 'pool.png'
): Promise<{ ok: boolean; status: number; description?: string; fileId?: string }> {
  try {
    const form = new FormData();
    const isLongCaption = captionHtml.length > 1000;
    const safeCaption = isLongCaption
      ? captionHtml.replace(/<[^>]+>/g, '').slice(0, 1000)
      : captionHtml;
    form.append('chat_id', String(chatId));
    form.append('caption', safeCaption);
    if (!isLongCaption) {
      form.append('parse_mode', 'HTML');
    }
    form.append(
      'photo',
      new Blob([new Uint8Array(pngBuffer)], { type: 'image/png' }),
      filename
    );
    const resp = await fetch(`https://api.telegram.org/bot${token}/sendPhoto`, {
      method: 'POST',
      body: form,
      signal: AbortSignal.timeout(25000),
    });
    const body = (await resp.json().catch(() => null)) as {
      ok?: boolean;
      description?: string;
      result?: { photo?: Array<{ file_id?: string }> };
    } | null;
    if (!resp.ok || !body?.ok) {
      return { ok: false, status: resp.status, description: body?.description || '' };
    }
    const photos = body.result?.photo;
    const fileId =
      Array.isArray(photos) && photos.length > 0 ? photos[photos.length - 1]?.file_id : undefined;
    return { ok: true, status: resp.status, fileId };
  } catch {
    return { ok: false, status: 0, description: 'network_error' };
  }
}

async function sendTelegramPhotoByFileId(
  token: string,
  chatId: number | string,
  fileId: string,
  captionHtml: string
): Promise<{ ok: boolean; status: number; description?: string }> {
  const isLongCaption = captionHtml.length > 1000;
  const safeCaption = isLongCaption
    ? captionHtml.replace(/<[^>]+>/g, '').slice(0, 1000)
    : captionHtml;
  const res = await telegramApiCall(token, 'sendPhoto', {
    chat_id: chatId,
    photo: fileId,
    caption: safeCaption,
    ...(isLongCaption ? {} : { parse_mode: 'HTML' }),
  });
  return { ok: res.ok, status: res.status, description: res.description };
}

async function isMemberOfTeamChat(
  token: string,
  teamChatId: string,
  userId: number | string
): Promise<boolean> {
  // If TELEGRAM_CHAT_ID is a personal DM chat ID (positive), only that exact user is authorized
  if (!teamChatId.startsWith('-')) {
    return String(userId) === String(teamChatId);
  }
  const res = await telegramApiCall(token, 'getChatMember', {
    chat_id: teamChatId,
    user_id: userId,
  });
  if (!res.ok || !res.result || typeof res.result !== 'object') return false;
  const status = (res.result as { status?: unknown }).status;
  return (
    status === 'creator' ||
    status === 'administrator' ||
    status === 'member' ||
    status === 'restricted'
  );
}

async function updateTelegramLobbyMessage(token: string, chatId: string, lobby: TrackedLobby) {
  const payload: Record<string, unknown> = {
    chat_id: chatId,
    message_id: lobby.messageId,
    text: renderLobbyWithAttendance(lobby),
    parse_mode: 'HTML',
    disable_web_page_preview: true,
    reply_markup:
      lobby.status === 'active'
        ? buildLobbyReplyMarkup(lobby.lobbyId)
        : { inline_keyboard: [] },
  };
  const res = await telegramApiCall(token, 'editMessageText', payload);
  if (!res.ok && res.description && !res.description.includes('message is not modified')) {
    console.warn('Telegram editMessageText failed:', res.status, res.description.slice(0, 80));
  }
  return res;
}

async function sendPlayerProfileCard(
  token: string,
  chatId: number | string,
  playerId: string,
  fallbackNickname?: string,
  fallbackRole?: RoleValue
): Promise<void> {
  const known = getActiveRoster().find((p) => p.id === playerId);
  const defaultPlayer = DEFAULT_PLAYERS.find((p) => p.id === playerId);
  const overridePool = syncStore.playerPools[playerId];
  const tiers: TierListMap = overridePool
    ? {
        confident: overridePool.confident,
        stable: overridePool.stable,
        situational: overridePool.situational,
      }
    : defaultPlayer?.tiers || createEmptyPool();

  const allMatches = Object.values(syncStore.matches);
  const stats = computePlayerStats(playerId, allMatches);
  const statsText = formatPlayerStatsLines(stats);
  const roleMap: Record<RoleValue, string> = {
    top: 'Top',
    jungle: 'Jungle',
    mid: 'Mid',
    adc: 'Adc',
    sup: 'Sup',
    sub: 'Mid',
    flex: 'Flex',
  };
  const displayNick = known?.nickname || defaultPlayer?.nickname || fallbackNickname || playerId;
  const displayRole = known
    ? known.displayLabel.split('|')[0].trim()
    : roleMap[defaultPlayer?.role || fallbackRole || 'flex'] || 'Flex';

  const captionHtml = [
    `Ник: <b>${escapeHtml(displayNick)}</b>`,
    `Роль: <b>${escapeHtml(displayRole)}</b>`,
    '',
    escapeHtml(statsText),
  ].join('\n');

  const cardInput = {
    playerId,
    nickname: known?.nickname || defaultPlayer?.nickname || fallbackNickname || playerId,
    role: defaultPlayer?.role || known?.role || fallbackRole || 'flex',
    isSub: defaultPlayer?.isSub,
    tiers,
    featured: overridePool?.featured,
    updatedAt: overridePool?.updatedAt || defaultPlayer?.updatedAt,
  };
  const cacheKey = getTierListCacheKey(cardInput);
  const cachedFileId = tierCardFileIdCache.get(cacheKey);

  if (cachedFileId) {
    const fastRes = await sendTelegramPhotoByFileId(token, chatId, cachedFileId, captionHtml);
    if (fastRes.ok) return;
    tierCardFileIdCache.delete(cacheKey);
  }

  // Do not block image rendering/upload on the typing indicator round-trip
  void telegramApiCall(token, 'sendChatAction', {
    chat_id: chatId,
    action: 'upload_photo',
  });

  try {
    const pngBuffer = await renderTierListPng(cardInput);
    const photoRes = await sendTelegramPhoto(
      token,
      chatId,
      pngBuffer,
      captionHtml,
      `${playerId}-profile.png`
    );
    if (photoRes.ok && photoRes.fileId) {
      if (tierCardFileIdCache.size >= MAX_TIER_FILE_ID_CACHE) {
        const oldestKey = tierCardFileIdCache.keys().next().value;
        if (oldestKey) tierCardFileIdCache.delete(oldestKey);
      }
      tierCardFileIdCache.set(cacheKey, photoRes.fileId);
    }
    if (!photoRes.ok) {
      console.error('Failed to send profile photo:', photoRes.status, photoRes.description);
      await telegramApiCall(token, 'sendMessage', {
        chat_id: chatId,
        text: `${captionHtml}\n\n<i>⚠️ Не удалось отправить картинку пула (${escapeHtml(photoRes.description || String(photoRes.status))}).</i>`,
        parse_mode: 'HTML',
      });
    }
  } catch (err) {
    console.error('Pool card render error:', err);
    await telegramApiCall(token, 'sendMessage', {
      chat_id: chatId,
      text: `${captionHtml}\n\n<i>⚠️ Картинку пула временно не удалось сформировать.</i>`,
      parse_mode: 'HTML',
    });
  }
}

function buildMetaCardCaptionHtml(meta: MetaListData): string {
  const totalCount = countMetaChampions(meta);
  const lines = ['<b>Iron Mantis</b>  Актуальная мета'];
  if (meta.patch?.trim()) {
    lines.push(`Патч: <b>${escapeHtml(meta.patch.trim())}</b>`);
  }
  lines.push(`Героев в мете: <b>${totalCount}</b>`);
  return lines.join('\n');
}

async function sendMetaCardToChat(
  token: string,
  chatId: number | string,
  meta: MetaListData | null
): Promise<{ ok: boolean; message: string }> {
  const totalCount = countMetaChampions(meta);
  if (!meta || totalCount === 0) {
    return { ok: false, message: 'Список меты пока пуст' };
  }

  const captionHtml = buildMetaCardCaptionHtml(meta);
  const cacheKey = getMetaCardCacheKey(meta);
  const cachedFileId = metaCardFileIdCache.get(cacheKey);
  if (cachedFileId) {
    const fastRes = await sendTelegramPhotoByFileId(token, chatId, cachedFileId, captionHtml);
    if (fastRes.ok) {
      return { ok: true, message: 'Карточка меты отправлена в чат команды' };
    }
    metaCardFileIdCache.delete(cacheKey);
  }

  void telegramApiCall(token, 'sendChatAction', {
    chat_id: chatId,
    action: 'upload_photo',
  });

  try {
    const pngBuffer = await renderMetaCardPng(meta);
    const patchSlug = (meta.patch || '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 20);
    const filename = patchSlug ? `iron-mantis-meta-${patchSlug}.png` : 'iron-mantis-meta.png';
    const photoRes = await sendTelegramPhoto(token, chatId, pngBuffer, captionHtml, filename);
    if (photoRes.ok && photoRes.fileId) {
      if (metaCardFileIdCache.size >= MAX_META_FILE_ID_CACHE) {
        const oldestKey = metaCardFileIdCache.keys().next().value;
        if (oldestKey) metaCardFileIdCache.delete(oldestKey);
      }
      metaCardFileIdCache.set(cacheKey, photoRes.fileId);
    }
    if (!photoRes.ok) {
      console.error('Failed to send meta card:', photoRes.status, photoRes.description);
      return {
        ok: false,
        message: photoRes.description
          ? `Ошибка Telegram: ${photoRes.description}`
          : 'Не удалось отправить карточку меты в Telegram',
      };
    }
    return { ok: true, message: 'Карточка меты отправлена в чат команды' };
  } catch (err) {
    console.error('Meta card render error:', err);
    return { ok: false, message: 'Не удалось сформировать PNG-карточку меты' };
  }
}

async function sendAlreadyRegisteredMessage(
  token: string,
  chatId: number | string,
  existing: PlayerLink,
  loginCode?: string
): Promise<void> {
  const label = formatAuthProfileLabel(existing);
  const text = [
    '🤔 <b>Ваш аккаунт уже привязан</b>',
    `Профиль: <b>${escapeHtml(label)}</b>`,
    'Нажмите кнопку ниже, чтобы обновить вход на сайте без повторного выбора роли.',
    'Если у вас возникли вопросы пишите @yeminnickolay',
  ].join('\n');

  const rows: Array<Array<{ text: string; callback_data?: string; url?: string }>> = [];
  if (loginCode) {
    rows.push([{ text: '🟢 Подтвердить вход', callback_data: `reg:siteauth:${loginCode}` }]);
  }
  rows.push([{ text: '🔄 Обновить', callback_data: 'reg:refresh' }]);

  await telegramApiCall(token, 'sendMessage', {
    chat_id: chatId,
    text,
    parse_mode: 'HTML',
    reply_markup: { inline_keyboard: rows },
  });
}

async function sendAuthMenuToChat(
  token: string,
  chatId: number | string,
  userKey: string,
  autoDelete: boolean,
  loginCode?: string
) {
  const existing = syncStore.playerLinks[userKey];
  if (existing && existing.playerId) {
    await sendAlreadyRegisteredMessage(token, chatId, existing, loginCode);
    return;
  }

  const res = await telegramApiCall(token, 'sendMessage', {
    chat_id: chatId,
    text: REG_STEP1_TEXT,
    parse_mode: 'HTML',
    reply_markup: buildRegistrationStep1Keyboard(),
  });
  const sent = res.result as { message_id?: unknown } | undefined;
  if (autoDelete && res.ok && typeof sent?.message_id === 'number') {
    scheduleAutoDelete(token, chatId, sent.message_id, 15000);
  }
}

let syncLoopActive = false;
let syncLoopStopped = false;
let cachedBotUsername = '';
let botUsernameInFlight: Promise<string> | null = null;
let currentPollAbort: AbortController | null = null;

async function ensureBotUsername(token: string): Promise<string> {
  if (cachedBotUsername) return cachedBotUsername;
  const cleanToken = (token || '').trim();
  if (!cleanToken) return '';
  if (botUsernameInFlight) return botUsernameInFlight;

  botUsernameInFlight = (async () => {
    const me = await telegramApiCall(cleanToken, 'getMe', {}, 8000);
    if (me.ok && me.result && typeof me.result === 'object') {
      const uname = (me.result as { username?: unknown }).username;
      if (typeof uname === 'string' && uname.trim()) {
        cachedBotUsername = uname.trim().replace(/^@/, '');
        return cachedBotUsername;
      }
    } else if (me.status || me.description) {
      console.warn('Telegram getMe failed:', me.status, me.description || 'unknown error');
    }
    const envFallback = (process.env.TELEGRAM_BOT_USERNAME || '').trim().replace(/^@/, '');
    if (envFallback) {
      cachedBotUsername = envFallback;
      return cachedBotUsername;
    }
    return '';
  })().finally(() => {
    botUsernameInFlight = null;
  });

  return botUsernameInFlight;
}

async function handleTelegramUpdate(
  update: Record<string, unknown>,
  token: string,
  teamChatId: string
) {
  // 1) Bot commands in DM or group (/start, /info, /profile @tag, /myprofile, /notification)
  const msg = update.message as
    | {
        message_id?: unknown;
        chat?: { id?: unknown; type?: unknown };
        from?: { id?: unknown; first_name?: unknown; last_name?: unknown; username?: unknown };
        text?: unknown;
        entities?: Array<{
          type?: string;
          offset?: number;
          length?: number;
          user?: { id?: number | string; first_name?: string; username?: string };
        }>;
      }
    | undefined;

  if (msg && msg.chat && msg.from && msg.from.id !== undefined && typeof msg.text === 'string') {
    const text = msg.text.trim();
    const chatType = typeof msg.chat.type === 'string' ? msg.chat.type : '';
    const msgChatId = msg.chat.id as number | string;
    const isPrivate = chatType === 'private';
    const isTeamGroup = String(msgChatId) === String(teamChatId);
    const userKey = hashTgUserId(msg.from.id as number | string);
    const tgName = formatTgUserName(msg.from);
    const tgUsername = normalizeTgUsername(msg.from.username);

    // Keep linked Telegram username fresh for /profile @tag lookups
    const existingLink = syncStore.playerLinks[userKey];
    if (existingLink && tgUsername && existingLink.tgUsername !== tgUsername) {
      existingLink.tgUsername = tgUsername;
      existingLink.updatedAt = new Date().toISOString();
      schedulePersist();
    }

    // Handle /start c_<code> or bare c_<code> deep-link from the website
    const codeMatch = text.match(/^(?:\/start(?:@\w+)?\s+)?c_([a-f0-9]{12})$/i);
    if (isPrivate && codeMatch) {
      prunePendingCodes();
      const code = codeMatch[1].toLowerCase();
      const pending = pendingAuthCodes.get(code);
      if (!pending || pending.expiresAt <= Date.now()) {
        if (existingLink && existingLink.playerId) {
          await sendAlreadyRegisteredMessage(token, msgChatId, existingLink);
          return;
        }
        await telegramApiCall(token, 'sendMessage', {
          chat_id: msgChatId,
          text: '⚠️ Ссылка для привязки устарела или уже использована. Откройте сайт и нажмите «Войти через Telegram» или отправьте /start.',
        });
        return;
      }
      pendingAuthCodes.delete(code);

      const updatedLobbies = applyPlayerLinkToStore(
        userKey,
        pending.playerId,
        pending.nickname,
        pending.role,
        tgName,
        pending.siteUid,
        tgUsername
      );
      persistNow();
      await telegramApiCall(token, 'sendMessage', {
        chat_id: msgChatId,
        text: [
          '🎉 Поздравляю! Ваш аккаунт привязан, вы можете получить доступ к командным функциям на сайте.',
          'Список доступных команд /info',
        ].join('\n'),
        reply_markup: {
          inline_keyboard: [[{ text: '🔄 Обновить вход на сайте', callback_data: 'reg:refresh' }]],
        },
      });
      await Promise.all(
        updatedLobbies.map((l) => updateTelegramLobbyMessage(token, teamChatId, l))
      );
      return;
    }

    // Handle /start s_<code> or bare s_<code> login session deep-link from the website
    const sessMatch = text.match(/^(?:\/start(?:@\w+)?\s+)?s_([a-f0-9]{12})$/i);
    if (isPrivate && sessMatch) {
      prunePendingCodes();
      const code = sessMatch[1].toLowerCase();
      const sessToken = loginCodeToToken.get(code);
      const sess = sessToken ? pendingLoginSessions.get(sessToken) : undefined;
      if (!sess || sess.expiresAt <= Date.now()) {
        if (existingLink && existingLink.playerId) {
          await sendAlreadyRegisteredMessage(token, msgChatId, existingLink);
          return;
        }
        await telegramApiCall(token, 'sendMessage', {
          chat_id: msgChatId,
          text: '⚠️ Ссылка для входа устарела. Откройте сайт и нажмите «Войти через Telegram» или отправьте /start в боте.',
        });
        return;
      }

      const allowed = await isMemberOfTeamChat(
        token,
        teamChatId,
        msg.from.id as number | string
      );
      if (!allowed) {
        await telegramApiCall(token, 'sendMessage', {
          chat_id: msgChatId,
          text: NOT_IN_CHAT_TEXT,
        });
        return;
      }

      sess.tgUserKey = userKey;
      const existing = syncStore.playerLinks[userKey];
      if (existing && existing.playerId) {
        if (sess.siteUid && existing.siteUid !== sess.siteUid) {
          existing.siteUid = sess.siteUid;
        }
        if (tgUsername) existing.tgUsername = tgUsername;
        existing.updatedAt = new Date().toISOString();
        sess.status = 'linked';
        sess.profile = {
          tgUserKey: userKey,
          playerId: existing.playerId,
          nickname: existing.nickname,
          role: existing.role,
          tgName: existing.tgName || tgName,
        };
        syncStore.tgSessions[hashSessionToken(sess.token)] = {
          tgUserKey: userKey,
          updatedAt: new Date().toISOString(),
        };
        persistNow();

        const appUrl = getAppPublicUrl();
        const rows: Array<Array<{ text: string; callback_data?: string; url?: string }>> = [];
        if (appUrl) {
          rows.push([{ text: '🌐 Перейти на сайт', url: appUrl }]);
        }
        rows.push([{ text: '🔄 Обновить', callback_data: 'reg:refresh' }]);
        await telegramApiCall(token, 'sendMessage', {
          chat_id: msgChatId,
          text: `✅ Вход подтверждён для <b>${escapeHtml(formatAuthProfileLabel(existing))}</b>. Вернитесь на сайт — вы уже авторизованы!`,
          parse_mode: 'HTML',
          reply_markup: { inline_keyboard: rows },
        });
        return;
      }
      sess.status = 'awaiting_role';
      await telegramApiCall(token, 'sendMessage', {
        chat_id: msgChatId,
        text: REG_STEP1_TEXT,
        parse_mode: 'HTML',
        reply_markup: buildRegistrationStep1Keyboard(),
      });
      return;
    }

    // Command matchers (strip optional @botname suffix appended by Telegram slash menu)
    const isInfo = /^\/info(?:@\w+)?$/i.test(text);
    const isMeta = /^\/meta(?:@\w+)?$/i.test(text);
    const isNotification = /^\/notification(?:@\w+)?$/i.test(text);
    const isStart = /^\/start(?:@\w+)?$/i.test(text);
    const isMyProfile = /^\/(?:my(?:\s+profile|profile|_profile)?)(?:@\w+)?$/i.test(text);
    const profileCmdMatch = text.match(/^\/profile(?:@(\w+))?(?:\s+([\s\S]+))?$/i);

    if (isInfo && (isPrivate || isTeamGroup)) {
      await telegramApiCall(token, 'sendMessage', {
        chat_id: msgChatId,
        text: INFO_COMMANDS_TEXT,
        parse_mode: 'HTML',
      });
      return;
    }

    if (isMeta && (isPrivate || isTeamGroup)) {
      if (getUpstashConfig() && !redisHydrated) {
        await hydrateSyncStoreFromRedis();
      }
      const res = await sendMetaCardToChat(token, msgChatId, syncStore.metaList);
      if (!res.ok) {
        await telegramApiCall(token, 'sendMessage', {
          chat_id: msgChatId,
          text:
            countMetaChampions(syncStore.metaList) === 0
              ? 'Список меты пока пуст. Администратор может добавить героев на сайте.'
              : `Не удалось отправить карточку меты: ${res.message}`,
        });
      }
      return;
    }

    if (isNotification) {
      if (!isPrivate) {
        await telegramApiCall(token, 'sendMessage', {
          chat_id: msgChatId,
          text: '🔔 Чтобы включить личные уведомления, напишите /notification в личный чат с ботом.',
        });
        return;
      }
      const allowed = await isMemberOfTeamChat(
        token,
        teamChatId,
        msg.from.id as number | string
      );
      if (!allowed) {
        await telegramApiCall(token, 'sendMessage', {
          chat_id: msgChatId,
          text: NOT_IN_CHAT_TEXT,
        });
        return;
      }
      const currentSub = syncStore.notifSubscribers[userKey];
      if (currentSub?.enabled) {
        await telegramApiCall(token, 'sendMessage', {
          chat_id: msgChatId,
          text: '🔔 Личные уведомления о предстоящих матчах уже включены.',
          reply_markup: {
            inline_keyboard: [
              [
                { text: '🔕 Отключить', callback_data: 'notif:off' },
                { text: '🔴 Отмена', callback_data: 'notif:cancel' },
              ],
            ],
          },
        });
      } else {
        await telegramApiCall(token, 'sendMessage', {
          chat_id: msgChatId,
          text: '🔔 Вы будете получать личные уведомления о всех предстоящих матчах которые будут опубликованы на сайте',
          reply_markup: {
            inline_keyboard: [
              [
                { text: '🟢 Подтвердить', callback_data: 'notif:on' },
                { text: '🔴 Отмена', callback_data: 'notif:cancel' },
              ],
            ],
          },
        });
      }
      return;
    }

    if (profileCmdMatch && (isPrivate || isTeamGroup)) {
      const cmdBotSuffix = (profileCmdMatch[1] || '').trim().toLowerCase();
      const knownBotUsername = (
        cachedBotUsername ||
        process.env.TELEGRAM_BOT_USERNAME ||
        ''
      )
        .trim()
        .replace(/^@/, '')
        .toLowerCase();
      const botHandles = new Set<string>(
        [cmdBotSuffix, knownBotUsername].filter(Boolean)
      );

      // Strip leading @bot_username mentions (e.g. if Telegram autocomplete inserted /profile @ironmantis_bot @player)
      const tokens = (profileCmdMatch[2] || '')
        .trim()
        .split(/\s+/)
        .filter((t) => {
          if (!t) return false;
          if (t.startsWith('@')) {
            const clean = t.slice(1).toLowerCase();
            if (botHandles.has(clean)) return false;
          }
          return true;
        });
      const rawArg = tokens.join(' ').trim();

      if (!rawArg) {
        // Check if caller actually tapped /profile @ironmantis_bot with no player tag
        const hadBotMention = (profileCmdMatch[2] || '')
          .trim()
          .split(/\s+/)
          .some((t) => t.startsWith('@') && botHandles.has(t.slice(1).toLowerCase()));
        if (hadBotMention) {
          await telegramApiCall(token, 'sendMessage', {
            chat_id: msgChatId,
            text: 'ℹ️ Укажите тег игрока после команды, например: /profile @username (или отправьте /myprofile для своего профиля).',
          });
          return;
        }
        // Without argument fall back to caller's own profile if bound, else hint
        const selfLink = syncStore.playerLinks[userKey];
        if (selfLink && selfLink.playerId) {
          await sendPlayerProfileCard(token, msgChatId, selfLink.playerId, selfLink.nickname, selfLink.role);
        } else {
          await telegramApiCall(token, 'sendMessage', {
            chat_id: msgChatId,
            text: 'ℹ️ Укажите тег участника, например: /profile @username или отправьте /myprofile',
          });
        }
        return;
      }

      let resolvedPlayerId: string | null = null;
      let resolvedNickname: string | undefined;
      let resolvedRole: RoleValue | undefined;

      // 1) text_mention entity (users without @username) — skip bot users
      const mentionEntity = Array.isArray(msg.entities)
        ? msg.entities.find((e) => {
            if (e.type !== 'text_mention' || e.user?.id === undefined) return false;
            const u = e.user as { id?: number | string; is_bot?: boolean; username?: string };
            if (u.is_bot) return false;
            if (u.username && botHandles.has(u.username.toLowerCase())) return false;
            return true;
          })
        : undefined;
      if (mentionEntity?.user?.id !== undefined) {
        const targetKey = hashTgUserId(mentionEntity.user.id);
        const targetLink = syncStore.playerLinks[targetKey];
        if (targetLink?.playerId) {
          resolvedPlayerId = targetLink.playerId;
          resolvedNickname = targetLink.nickname;
          resolvedRole = targetLink.role;
        }
      }

      // 2) @username match against registered playerLinks
      if (!resolvedPlayerId && rawArg.startsWith('@')) {
        const handle = rawArg.slice(1).split(/\s+/)[0].trim().toLowerCase();
        if (handle && !botHandles.has(handle)) {
          const matchedLink = Object.values(syncStore.playerLinks).find(
            (l) => l.tgUsername && l.tgUsername.toLowerCase() === handle && l.playerId
          );
          if (matchedLink) {
            resolvedPlayerId = matchedLink.playerId;
            resolvedNickname = matchedLink.nickname;
            resolvedRole = matchedLink.role;
          } else {
            const byAlias = getActiveRoster().find((p) =>
              p.aliases.some((a) => handle === a || (a.length >= 4 && handle.includes(a)))
            );
            if (byAlias) {
              resolvedPlayerId = byAlias.id;
              resolvedNickname = byAlias.nickname;
              resolvedRole = byAlias.role;
            }
          }
        }
      }

      // 3) Nickname / id / alias match
      if (!resolvedPlayerId) {
        const needle = rawArg.replace(/^@/, '').toLowerCase();
        if (needle && !botHandles.has(needle)) {
          const byRoster = getActiveRoster().find(
            (p) =>
              p.id.toLowerCase() === needle ||
              p.nickname.toLowerCase() === needle ||
              p.displayLabel.toLowerCase() === needle ||
              p.aliases.some((a) => a === needle || (a.length >= 4 && needle.includes(a)))
          );
          if (byRoster) {
            resolvedPlayerId = byRoster.id;
            resolvedNickname = byRoster.nickname;
            resolvedRole = byRoster.role;
          }
        }
      }

      if (!resolvedPlayerId) {
        await telegramApiCall(token, 'sendMessage', {
          chat_id: msgChatId,
          text: '⚠️ Игрок не найден или ещё не зарегистрирован через /start.',
        });
        return;
      }

      await sendPlayerProfileCard(
        token,
        msgChatId,
        resolvedPlayerId,
        resolvedNickname,
        resolvedRole
      );
      return;
    }

    if (isMyProfile && (isPrivate || isTeamGroup)) {
      const link = syncStore.playerLinks[userKey];
      if (!link || !link.playerId) {
        const res = await telegramApiCall(token, 'sendMessage', {
          chat_id: msgChatId,
          text: '⚠️ Вы ещё не зарегистрированы. Отправьте /start, чтобы привязать свой аккаунт.',
        });
        const sent = res.result as { message_id?: unknown } | undefined;
        if (!isPrivate && res.ok && typeof sent?.message_id === 'number') {
          scheduleAutoDelete(token, msgChatId, sent.message_id, 6000);
        }
        return;
      }
      await sendPlayerProfileCard(token, msgChatId, link.playerId, link.nickname, link.role);
      return;
    }

    if (isStart && (isPrivate || isTeamGroup)) {
      if (isPrivate) {
        const allowed = await isMemberOfTeamChat(
          token,
          teamChatId,
          msg.from.id as number | string
        );
        if (!allowed) {
          await telegramApiCall(token, 'sendMessage', {
            chat_id: msgChatId,
            text: NOT_IN_CHAT_TEXT,
          });
          return;
        }
      }
      await sendAuthMenuToChat(token, msgChatId, userKey, !isPrivate);
      return;
    }
    return;
  }

  // 2) Callback queries (registration, notifications, OR lobby status/role button)
  const cb = update.callback_query as
    | {
        id?: unknown;
        from?: { id?: unknown; first_name?: unknown; last_name?: unknown; username?: unknown };
        message?: { message_id?: unknown; chat?: { id?: unknown; type?: unknown } };
        data?: unknown;
      }
    | undefined;

  if (cb && typeof cb.id === 'string' && cb.from && cb.from.id !== undefined && cb.message?.chat) {
    const rawData = typeof cb.data === 'string' ? cb.data : '';
    const cbChatId = cb.message.chat.id as number | string;
    const isPrivate = cb.message.chat.type === 'private';
    const isTeamGroup = String(cbChatId) === String(teamChatId);
    const userKey = hashTgUserId(cb.from.id as number | string);
    const tgName = formatTgUserName(cb.from);
    const tgUsername = normalizeTgUsername(cb.from.username);

    // 2a) Notifications toggle / cancel
    if (rawData === 'notif:on' || rawData === 'notif:off' || rawData === 'notif:cancel') {
      if (!isPrivate) {
        await telegramApiCall(token, 'answerCallbackQuery', { callback_query_id: cb.id });
        return;
      }
      if (rawData === 'notif:cancel') {
        await telegramApiCall(token, 'answerCallbackQuery', { callback_query_id: cb.id });
        if (typeof cb.message.message_id === 'number') {
          await telegramApiCall(token, 'deleteMessage', {
            chat_id: cbChatId,
            message_id: cb.message.message_id,
          });
        }
        return;
      }
      const allowed = await isMemberOfTeamChat(
        token,
        teamChatId,
        cb.from.id as number | string
      );
      if (!allowed) {
        await telegramApiCall(token, 'answerCallbackQuery', {
          callback_query_id: cb.id,
          text: NOT_IN_CHAT_TEXT,
          show_alert: true,
        });
        return;
      }
      const enable = rawData === 'notif:on';
      syncStore.notifSubscribers[userKey] = {
        chatId: cbChatId,
        enabled: enable,
        updatedAt: new Date().toISOString(),
      };
      persistNow();
      await telegramApiCall(token, 'answerCallbackQuery', {
        callback_query_id: cb.id,
        text: enable ? 'Уведомления включены' : 'Уведомления отключены',
      });
      if (typeof cb.message.message_id === 'number') {
        await telegramApiCall(token, 'editMessageText', {
          chat_id: cbChatId,
          message_id: cb.message.message_id,
          text: enable
            ? '🔔 Уведомления включены! Теперь вы будете получать личные сообщения о всех предстоящих матчах с сайта.'
            : '🔕 Личные уведомления о матчах отключены.',
          reply_markup: { inline_keyboard: [] },
        });
      }
      return;
    }

    // 2b) Already-registered site auth confirmation & one-tap refresh (reg:refresh / reg:siteauth:<code>)
    if (rawData === 'reg:refresh') {
      if (!isPrivate) {
        await telegramApiCall(token, 'answerCallbackQuery', {
          callback_query_id: cb.id,
          text: 'Откройте личный чат с ботом и нажмите «Обновить»',
          show_alert: true,
        });
        return;
      }
      const existing = syncStore.playerLinks[userKey];
      if (!existing || !existing.playerId) {
        await telegramApiCall(token, 'answerCallbackQuery', {
          callback_query_id: cb.id,
          text: 'Сначала завершите регистрацию через /start',
          show_alert: true,
        });
        return;
      }

      if (tgUsername) existing.tgUsername = tgUsername;
      existing.updatedAt = new Date().toISOString();

      // Also complete any active pending login session waiting for this player
      for (const sess of pendingLoginSessions.values()) {
        if (sess.tgUserKey === userKey && sess.status !== 'linked' && sess.expiresAt > Date.now()) {
          sess.status = 'linked';
          sess.profile = {
            tgUserKey: userKey,
            playerId: existing.playerId,
            nickname: existing.nickname,
            role: existing.role,
            tgName: existing.tgName || tgName,
          };
          syncStore.tgSessions[hashSessionToken(sess.token)] = {
            tgUserKey: userKey,
            updatedAt: new Date().toISOString(),
          };
        }
      }

      const magicUrl = createTelegramMagicLoginUrl(userKey);
      await telegramApiCall(token, 'answerCallbackQuery', {
        callback_query_id: cb.id,
        text: magicUrl ? 'Ссылка входа обновлена!' : 'Сессия обновлена!',
      });

      const rows: Array<Array<{ text: string; callback_data?: string; url?: string }>> = [];
      if (magicUrl) {
        rows.push([{ text: '🌐 Войти на сайт', url: magicUrl }]);
      }
      rows.push([{ text: '🔄 Обновить', callback_data: 'reg:refresh' }]);

      const textOut = magicUrl
        ? `✅ Вход обновлён для <b>${escapeHtml(formatAuthProfileLabel(existing))}</b>.\nНажмите «Войти на сайт» — повторно выбирать роль не нужно.`
        : `✅ Профиль <b>${escapeHtml(formatAuthProfileLabel(existing))}</b> подтверждён. Откройте сайт и нажмите «Войти через Telegram».`;

      if (typeof cb.message.message_id === 'number') {
        await telegramApiCall(token, 'editMessageText', {
          chat_id: cbChatId,
          message_id: cb.message.message_id,
          text: textOut,
          parse_mode: 'HTML',
          reply_markup: { inline_keyboard: rows },
        });
      }
      return;
    }

    const siteAuthMatch = rawData.match(/^reg:siteauth:([a-f0-9]{12}|ok)$/);
    if (siteAuthMatch) {
      const code = siteAuthMatch[1];
      const existing = syncStore.playerLinks[userKey];
      if (!existing || !existing.playerId) {
        await telegramApiCall(token, 'answerCallbackQuery', {
          callback_query_id: cb.id,
          text: 'Сначала завершите регистрацию через /start',
          show_alert: true,
        });
        return;
      }
      prunePendingCodes();
      const sessToken = code === 'ok' ? undefined : loginCodeToToken.get(code);
      const sess = sessToken ? pendingLoginSessions.get(sessToken) : undefined;
      if (!sess || sess.expiresAt <= Date.now()) {
        // Fallback smoothly to one-tap magic login link instead of a dead error
        const magicUrl = isPrivate ? createTelegramMagicLoginUrl(userKey) : null;
        await telegramApiCall(token, 'answerCallbackQuery', {
          callback_query_id: cb.id,
          text: magicUrl ? 'Создана новая ссылка для входа!' : 'Откройте личный чат с ботом',
          show_alert: !magicUrl,
        });
        if (magicUrl && typeof cb.message.message_id === 'number') {
          await telegramApiCall(token, 'editMessageText', {
            chat_id: cbChatId,
            message_id: cb.message.message_id,
            text: `✅ Вход обновлён для <b>${escapeHtml(formatAuthProfileLabel(existing))}</b>.\nНажмите «Войти на сайт» — повторно выбирать роль не нужно.`,
            parse_mode: 'HTML',
            reply_markup: {
              inline_keyboard: [
                [{ text: '🌐 Войти на сайт', url: magicUrl }],
                [{ text: '🔄 Обновить', callback_data: 'reg:refresh' }],
              ],
            },
          });
        }
        return;
      }
      if (sess.siteUid && existing.siteUid !== sess.siteUid) {
        existing.siteUid = sess.siteUid;
      }
      if (tgUsername) existing.tgUsername = tgUsername;
      existing.updatedAt = new Date().toISOString();
      sess.tgUserKey = userKey;
      sess.status = 'linked';
      sess.profile = {
        tgUserKey: userKey,
        playerId: existing.playerId,
        nickname: existing.nickname,
        role: existing.role,
        tgName: existing.tgName || tgName,
      };
      syncStore.tgSessions[hashSessionToken(sess.token)] = {
        tgUserKey: userKey,
        updatedAt: new Date().toISOString(),
      };
      persistNow();

      await telegramApiCall(token, 'answerCallbackQuery', {
        callback_query_id: cb.id,
        text: 'Авторизация на сайте подтверждена!',
      });
      if (typeof cb.message.message_id === 'number') {
        const appUrl = getAppPublicUrl();
        const rows: Array<Array<{ text: string; callback_data?: string; url?: string }>> = [];
        if (appUrl) {
          rows.push([{ text: '🌐 Перейти на сайт', url: appUrl }]);
        }
        rows.push([{ text: '🔄 Обновить', callback_data: 'reg:refresh' }]);
        await telegramApiCall(token, 'editMessageText', {
          chat_id: cbChatId,
          message_id: cb.message.message_id,
          text: `✅ Авторизация подтверждена для <b>${escapeHtml(formatAuthProfileLabel(existing))}</b>. Вернитесь на сайт!`,
          parse_mode: 'HTML',
          reply_markup: { inline_keyboard: rows },
        });
      }
      return;
    }

    // 2c) 2-step permanent registration flow (reg:pick / reg:back / reg:confirm)
    const regPickMatch = rawData.match(/^reg:pick:([a-z0-9_]{2,40})$/);
    const regBack = rawData === 'reg:back';
    const regConfirmMatch = rawData.match(/^reg:confirm:([a-z0-9_]{2,40})$/);

    if (regPickMatch || regBack || regConfirmMatch) {
      if (!isPrivate && !isTeamGroup) {
        await telegramApiCall(token, 'answerCallbackQuery', { callback_query_id: cb.id });
        return;
      }
      if (isPrivate) {
        const allowed = await isMemberOfTeamChat(
          token,
          teamChatId,
          cb.from.id as number | string
        );
        if (!allowed) {
          await telegramApiCall(token, 'answerCallbackQuery', {
            callback_query_id: cb.id,
            text: NOT_IN_CHAT_TEXT,
            show_alert: true,
          });
          return;
        }
      }

      // Already permanently bound — lock against re-picking
      const currentLink = syncStore.playerLinks[userKey];
      if (currentLink && currentLink.playerId) {
        await telegramApiCall(token, 'answerCallbackQuery', {
          callback_query_id: cb.id,
          text: `Аккаунт уже привязан (${formatAuthProfileLabel(currentLink)})`,
          show_alert: true,
        });
        return;
      }

      if (regBack) {
        await telegramApiCall(token, 'answerCallbackQuery', { callback_query_id: cb.id });
        if (typeof cb.message.message_id === 'number') {
          await telegramApiCall(token, 'editMessageText', {
            chat_id: cbChatId,
            message_id: cb.message.message_id,
            text: REG_STEP1_TEXT,
            parse_mode: 'HTML',
            reply_markup: buildRegistrationStep1Keyboard(),
          });
        }
        return;
      }

      if (regPickMatch) {
        const player = getActiveRoster().find((p) => p.id === regPickMatch[1]);
        if (!player) {
          await telegramApiCall(token, 'answerCallbackQuery', { callback_query_id: cb.id });
          return;
        }
        const ownerLink = findLinkByPlayerId(player.id);
        if (ownerLink && ownerLink.tgUserKey !== userKey) {
          await telegramApiCall(token, 'answerCallbackQuery', {
            callback_query_id: cb.id,
            text: `Профиль ${player.displayLabel} уже привязан к другому аккаунту.`,
            show_alert: true,
          });
          return;
        }
        await telegramApiCall(token, 'answerCallbackQuery', { callback_query_id: cb.id });
        if (typeof cb.message.message_id === 'number') {
          await telegramApiCall(token, 'editMessageText', {
            chat_id: cbChatId,
            message_id: cb.message.message_id,
            text: [
              '🔐 <b>Регистрация</b>',
              'Шаг 2 из 2',
              '',
              `Вы выбрали аккаунт <b>${escapeHtml(player.displayLabel)}</b>, уверены?`,
            ].join('\n'),
            parse_mode: 'HTML',
            reply_markup: buildRegistrationStep2Keyboard(player.id),
          });
        }
        return;
      }

      // regConfirmMatch
      const player = getActiveRoster().find((p) => p.id === regConfirmMatch![1]);
      if (!player) {
        await telegramApiCall(token, 'answerCallbackQuery', { callback_query_id: cb.id });
        return;
      }
      const ownerLink = findLinkByPlayerId(player.id);
      if (ownerLink && ownerLink.tgUserKey !== userKey) {
        await telegramApiCall(token, 'answerCallbackQuery', {
          callback_query_id: cb.id,
          text: `Профиль ${player.displayLabel} уже привязан к другому аккаунту.`,
          show_alert: true,
        });
        return;
      }

      let boundSiteUid: string | undefined;
      prunePendingCodes();
      for (const sess of pendingLoginSessions.values()) {
        if (sess.tgUserKey === userKey) {
          sess.status = 'linked';
          sess.profile = {
            tgUserKey: userKey,
            playerId: player.id,
            nickname: player.nickname,
            role: player.role,
            tgName,
          };
          syncStore.tgSessions[hashSessionToken(sess.token)] = {
            tgUserKey: userKey,
            updatedAt: new Date().toISOString(),
          };
          if (sess.siteUid) boundSiteUid = sess.siteUid;
        }
      }

      const updatedLobbies = applyPlayerLinkToStore(
        userKey,
        player.id,
        player.nickname,
        player.role,
        tgName,
        boundSiteUid,
        tgUsername
      );
      persistNow();

      await telegramApiCall(token, 'answerCallbackQuery', {
        callback_query_id: cb.id,
        text: `Привязано: ${player.displayLabel}`,
      });

      if (typeof cb.message.message_id === 'number') {
        await telegramApiCall(token, 'editMessageText', {
          chat_id: cbChatId,
          message_id: cb.message.message_id,
          text: [
            '🎉 Поздравляю! Ваш аккаунт привязан, вы можете получить доступ к командным функциям на сайте.',
            'Список доступных команд /info',
          ].join('\n'),
          reply_markup: { inline_keyboard: [] },
        });
        if (!isPrivate) {
          scheduleAutoDelete(token, cbChatId, cb.message.message_id, 10000);
        }
      }

      await Promise.all(
        updatedLobbies.map((l) => updateTelegramLobbyMessage(token, teamChatId, l))
      );
      return;
    }

    // 2b) Lobby status/role buttons (must be in team chat)
    if (!isTeamGroup) {
      await telegramApiCall(token, 'answerCallbackQuery', { callback_query_id: cb.id });
      return;
    }

    const statusMatch = rawData.match(/^(?:l|lobby):(in|maybe|out):([A-Za-z0-9_-]{4,48})$/);
    const roleMatch = rawData.match(/^r:(top|jungle|mid|adc|sup|sub):([A-Za-z0-9_-]{4,48})$/);

    if (!statusMatch && !roleMatch) {
      await telegramApiCall(token, 'answerCallbackQuery', { callback_query_id: cb.id });
      return;
    }

    const lobbyId = statusMatch ? statusMatch[2] : roleMatch![2];
    const lobby = syncStore.lobbies[lobbyId];
    if (!lobby || lobby.status !== 'active') {
      await telegramApiCall(token, 'answerCallbackQuery', {
        callback_query_id: cb.id,
        text: 'Лобби уже закрыто',
      });
      return;
    }

    const existing = lobby.reactions[userKey];

    if (roleMatch) {
      const role = roleMatch[1] as RoleValue;
      const identity = resolveTgIdentity(userKey, cb.from, role);
      const rosterPlayer = getActiveRoster().find((p) => p.role === role);
      const currentOwner = rosterPlayer ? findLinkByPlayerId(rosterPlayer.id) : null;

      // Remember this role link automatically if unbound and slot is free
      if (!syncStore.playerLinks[userKey]) {
        syncStore.playerLinks[userKey] = {
          tgUserKey: userKey,
          playerId:
            rosterPlayer && (!currentOwner || currentOwner.tgUserKey === userKey)
              ? rosterPlayer.id
              : '',
          nickname:
            rosterPlayer && (!currentOwner || currentOwner.tgUserKey === userKey)
              ? rosterPlayer.nickname
              : identity.tgName,
          role,
          tgName: identity.tgName,
          updatedAt: new Date().toISOString(),
        };
      } else if (!syncStore.playerLinks[userKey].playerId) {
        syncStore.playerLinks[userKey].role = role;
        syncStore.playerLinks[userKey].updatedAt = new Date().toISOString();
      }

      if (Object.keys(lobby.reactions).length >= MAX_REACTIONS_PER_LOBBY && !existing) {
        await telegramApiCall(token, 'answerCallbackQuery', {
          callback_query_id: cb.id,
          text: 'Достигнут лимит отметок',
        });
        return;
      }

      const savedLink = syncStore.playerLinks[userKey];
      lobby.reactions[userKey] = {
        id: userKey,
        displayName: savedLink.nickname,
        tgName: identity.tgName,
        role,
        playerId: savedLink.playerId || undefined,
        response: 'in',
        emoji: RSVP_EMOJI.in,
        source: 'button',
        updatedAt: new Date().toISOString(),
      };
      lobby.updatedAt = new Date().toISOString();
      schedulePersist();

      await telegramApiCall(token, 'answerCallbackQuery', {
        callback_query_id: cb.id,
        text: `${savedLink.nickname} (${ROLE_LABELS[role]}) 🟢 Буду`,
      });
      await updateTelegramLobbyMessage(token, teamChatId, lobby);
      return;
    }

    // Status button (🟢 Буду / 🟠 Возможно / 🔴 Нет)
    const response = statusMatch![1] as RsvpValue;
    if (existing && existing.source === 'button' && existing.response === response) {
      delete lobby.reactions[userKey];
      lobby.updatedAt = new Date().toISOString();
      schedulePersist();
      await telegramApiCall(token, 'answerCallbackQuery', {
        callback_query_id: cb.id,
        text: 'Отметка снята',
      });
      await updateTelegramLobbyMessage(token, teamChatId, lobby);
      return;
    }

    if (Object.keys(lobby.reactions).length >= MAX_REACTIONS_PER_LOBBY && !existing) {
      await telegramApiCall(token, 'answerCallbackQuery', {
        callback_query_id: cb.id,
        text: 'Достигнут лимит отметок',
      });
      return;
    }

    const identity = resolveTgIdentity(userKey, cb.from, existing?.role);
    lobby.reactions[userKey] = {
      id: userKey,
      displayName: identity.displayName,
      tgName: identity.tgName,
      role: identity.role,
      playerId: identity.playerId,
      response,
      emoji: RSVP_EMOJI[response],
      source: 'button',
      updatedAt: new Date().toISOString(),
    };
    lobby.updatedAt = new Date().toISOString();
    schedulePersist();

    const tip = identity.isAuthorized
      ? `${ROLE_LABELS[identity.role]} | ${identity.displayName} ${RSVP_LABELS[response]}`
      : `${RSVP_LABELS[response]}! Привяжите аккаунт через /start в боте`;

    await telegramApiCall(token, 'answerCallbackQuery', {
      callback_query_id: cb.id,
      text: tip.slice(0, 190),
    });
    await updateTelegramLobbyMessage(token, teamChatId, lobby);
    return;
  }

  // 3) Native Telegram emoji reaction on the lobby message (auto-identifies authorized player!)
  const mr = update.message_reaction as
    | {
        chat?: { id?: unknown };
        message_id?: unknown;
        user?: { id?: unknown; first_name?: unknown; last_name?: unknown; username?: unknown };
        new_reaction?: Array<{ type?: string; emoji?: string }>;
      }
    | undefined;

  if (mr && mr.chat && typeof mr.message_id === 'number' && mr.user && mr.user.id !== undefined) {
    if (String(mr.chat.id) !== String(teamChatId)) return;

    const lobby = findLobbyByMessageId(mr.message_id);
    if (!lobby || lobby.status !== 'active') return;

    const userKey = hashTgUserId(mr.user.id as number | string);
    const list = Array.isArray(mr.new_reaction) ? mr.new_reaction : [];

    let matched: { response: RsvpValue; emoji: string } | null = null;
    for (let i = list.length - 1; i >= 0; i -= 1) {
      const item = list[i];
      if (item && item.type === 'emoji' && typeof item.emoji === 'string') {
        const mapped = mapEmojiToRsvp(item.emoji);
        if (mapped) {
          matched = mapped;
          break;
        }
      }
    }

    if (!matched) {
      if (lobby.reactions[userKey]?.source === 'reaction') {
        delete lobby.reactions[userKey];
        lobby.updatedAt = new Date().toISOString();
        schedulePersist();
        await updateTelegramLobbyMessage(token, teamChatId, lobby);
      }
      return;
    }

    if (
      Object.keys(lobby.reactions).length >= MAX_REACTIONS_PER_LOBBY &&
      !lobby.reactions[userKey]
    ) {
      return;
    }

    const identity = resolveTgIdentity(userKey, mr.user, lobby.reactions[userKey]?.role);
    lobby.reactions[userKey] = {
      id: userKey,
      displayName: identity.displayName,
      tgName: identity.tgName,
      role: identity.role,
      playerId: identity.playerId,
      response: matched.response,
      emoji: matched.emoji,
      source: 'reaction',
      updatedAt: new Date().toISOString(),
    };
    lobby.updatedAt = new Date().toISOString();
    schedulePersist();
    await updateTelegramLobbyMessage(token, teamChatId, lobby);
  }
}

async function runTelegramPollingLoop() {
  if (syncLoopActive) return;
  const { token, configured } = getTelegramCredentials();
  if (!configured) return;

  syncLoopActive = true;
  let conflictLogged = false;

  await ensureBotUsername(token);

  // Wipe old cached command menus across all scopes and languages, then register only current commands
  const privateBotCommands = [
    { command: 'start', description: 'Регистрация и вход на сайт' },
    { command: 'info', description: 'Справочник команд' },
    { command: 'profile', description: 'Статистика и пул игрока (@тег)' },
    { command: 'myprofile', description: 'Моя статистика и пул' },
    { command: 'meta', description: 'Актуальная мета (картинка)' },
    { command: 'notification', description: 'Личные уведомления о матчах' },
  ];
  const groupBotCommands = [
    { command: 'info', description: 'Справочник команд' },
    { command: 'profile', description: 'Статистика и пул игрока (@тег)' },
    { command: 'myprofile', description: 'Моя статистика и пул' },
    { command: 'meta', description: 'Актуальная мета (картинка)' },
  ];
  const { chatId: teamChatId } = getTelegramCredentials();
  const clearScopes: Array<Record<string, unknown>> = [
    { type: 'default' },
    { type: 'all_private_chats' },
    { type: 'all_group_chats' },
    { type: 'all_chat_administrators' },
  ];
  if (teamChatId) {
    clearScopes.push({ type: 'chat', chat_id: teamChatId });
    clearScopes.push({ type: 'chat_administrators', chat_id: teamChatId });
  }
  for (const scope of clearScopes) {
    await telegramApiCall(token, 'deleteMyCommands', { scope }, 6000);
    for (const language_code of ['ru', 'en']) {
      await telegramApiCall(token, 'deleteMyCommands', { scope, language_code }, 6000);
    }
  }
  await telegramApiCall(
    token,
    'setMyCommands',
    { scope: { type: 'default' }, commands: privateBotCommands },
    6000
  );
  await telegramApiCall(
    token,
    'setMyCommands',
    { scope: { type: 'all_private_chats' }, commands: privateBotCommands },
    6000
  );
  await telegramApiCall(
    token,
    'setMyCommands',
    { scope: { type: 'all_group_chats' }, commands: groupBotCommands },
    6000
  );
  if (teamChatId) {
    await telegramApiCall(
      token,
      'setMyCommands',
      { scope: { type: 'chat', chat_id: teamChatId }, commands: groupBotCommands },
      6000
    );
  }

  while (!syncLoopStopped) {
    const current = getTelegramCredentials();
    if (!current.configured) {
      await new Promise((r) => setTimeout(r, 10000));
      continue;
    }
    if (!cachedBotUsername) {
      void ensureBotUsername(current.token);
    }

    const controller = new AbortController();
    currentPollAbort = controller;
    const timeoutId = setTimeout(() => controller.abort(), 30000);

    try {
      const resp = await fetch(`https://api.telegram.org/bot${current.token}/getUpdates`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          offset: syncStore.lastUpdateId ? syncStore.lastUpdateId + 1 : undefined,
          timeout: 20,
          allowed_updates: ['message', 'message_reaction', 'callback_query'],
        }),
        signal: controller.signal,
      });

      clearTimeout(timeoutId);

      if (resp.status === 409) {
        if (!conflictLogged) {
          console.warn(
            'Telegram getUpdates conflict (409) — another poller or webhook may be active.'
          );
          conflictLogged = true;
        }
        await new Promise((r) => setTimeout(r, 60000));
        continue;
      }

      if (!resp.ok) {
        await new Promise((r) => setTimeout(r, 5000));
        continue;
      }

      conflictLogged = false;
      const data = (await resp.json().catch(() => null)) as {
        ok?: boolean;
        result?: Array<Record<string, unknown>>;
      } | null;

      if (data?.ok && Array.isArray(data.result)) {
        for (const update of data.result) {
          const updateId = typeof update.update_id === 'number' ? update.update_id : 0;
          if (updateId > syncStore.lastUpdateId) {
            syncStore.lastUpdateId = updateId;
            schedulePersist();
          }
          await handleTelegramUpdate(update, current.token, current.chatId);
        }
      }
    } catch {
      clearTimeout(timeoutId);
      if (syncLoopStopped) break;
      await new Promise((r) => setTimeout(r, 4000));
    } finally {
      currentPollAbort = null;
    }
  }

  syncLoopActive = false;
}

async function createServer() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });
  app.use(express.json({ limit: '1mb' }));

  await hydrateSyncStoreFromRedis();

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.get('/api/telegram/status', (_req, res) => {
    const { token, configured } = getTelegramCredentials();
    if (configured && !cachedBotUsername) {
      void ensureBotUsername(token);
    }
    const hasRedis = Boolean(getUpstashConfig());
    res.json({
      configured,
      syncActive: configured && syncLoopActive,
      storageMode: hasRedis ? 'redis' : 'file',
      ...(hasRedis ? { redisReady: redisHydrated } : {}),
      ...(cachedBotUsername ? { botUsername: cachedBotUsername } : {}),
      trackedLobbiesCount: Object.keys(syncStore.lobbies).length,
    });
  });

  app.get('/api/telegram/reactions', async (_req, res) => {
    if (getUpstashConfig() && !redisHydrated) {
      await hydrateSyncStoreFromRedis();
    }
    const result: Record<
      string,
      { messageId: number; reactions: TrackedTgReaction[]; updatedAt: string }
    > = {};
    for (const [lobbyId, lobby] of Object.entries(syncStore.lobbies)) {
      if (!LOBBY_ID_RE.test(lobbyId)) continue;
      result[lobbyId] = {
        messageId: lobby.messageId,
        reactions: Object.values(lobby.reactions),
        updatedAt: lobby.updatedAt,
      };
    }
    const publicPlayerLinks: Record<string, Omit<PlayerLink, 'tgUsername'>> = {};
    for (const [k, link] of Object.entries(syncStore.playerLinks)) {
      const { tgUsername: _hidden, ...rest } = link;
      publicPlayerLinks[k] = rest;
    }
    res.set('Cache-Control', 'no-store');
    res.json({ lobbies: result, playerLinks: publicPlayerLinks });
  });

  // Standalone website login session via Telegram bot (works with or without Google sign-in)
  app.post('/api/telegram/session', async (req, res) => {
    const { token, configured } = getTelegramCredentials();
    const botUsername = configured ? await ensureBotUsername(token) : '';
    if (!configured || !botUsername) {
      res.status(503).json({
        ok: false,
        message: 'Не удалось связаться с Telegram-ботом — проверьте TELEGRAM_BOT_TOKEN или повторите через пару секунд',
      });
      return;
    }

    const maybeUser = req.headers.authorization
      ? await verifyFirebaseIdToken(req.headers.authorization)
      : null;

    prunePendingCodes();
    const sessionToken = crypto.randomBytes(12).toString('hex');
    const code = crypto.randomBytes(6).toString('hex');
    const expiresAt = Date.now() + 10 * 60 * 1000;

    pendingLoginSessions.set(sessionToken, {
      token: sessionToken,
      code,
      ...(maybeUser?.uid ? { siteUid: maybeUser.uid } : {}),
      status: 'pending',
      expiresAt,
    });
    loginCodeToToken.set(code, sessionToken);

    res.set('Cache-Control', 'no-store');
    res.json({
      ok: true,
      sessionToken,
      command: `/start s_${code}`,
      botUsername,
      deepLink: `https://t.me/${botUsername}?start=s_${code}`,
      expiresAt,
    });
  });

  app.get('/api/telegram/session', (req, res) => {
    const token = typeof req.query.token === 'string' ? req.query.token.trim().toLowerCase() : '';
    if (!/^[a-f0-9]{24}$/.test(token)) {
      res.status(400).json({ ok: false, status: 'expired' });
      return;
    }
    prunePendingCodes();
    const sess = pendingLoginSessions.get(token);
    res.set('Cache-Control', 'no-store');
    if (!sess) {
      res.json({ ok: true, status: 'expired' });
      return;
    }
    if (sess.status === 'linked' && sess.profile) {
      const hash = hashSessionToken(sess.token);
      if (!syncStore.tgSessions[hash]) {
        syncStore.tgSessions[hash] = {
          tgUserKey: sess.profile.tgUserKey,
          updatedAt: new Date().toISOString(),
        };
        persistNow();
      }
      const fresh = syncStore.playerLinks[sess.profile.tgUserKey];
      res.json({
        ok: true,
        status: 'linked',
        profile: fresh
          ? {
              tgUserKey: fresh.tgUserKey,
              playerId: fresh.playerId,
              nickname: fresh.nickname,
              role: fresh.role,
              tgName: fresh.tgName,
              ...(fresh.siteUid ? { siteUid: fresh.siteUid } : {}),
              updatedAt: fresh.updatedAt,
            }
          : {
              ...sess.profile,
              updatedAt: new Date().toISOString(),
            },
      });
      return;
    }
    res.json({ ok: true, status: sess.status });
  });

  app.get('/api/telegram/me', async (req, res) => {
    res.set('Cache-Control', 'no-store');
    if (getUpstashConfig() && !redisHydrated) {
      await hydrateSyncStoreFromRedis();
      if (!redisHydrated) {
        res.status(503).json({ ok: false, message: 'Хранилище временно недоступно' });
        return;
      }
    }
    const raw =
      typeof req.headers['x-telegram-session'] === 'string'
        ? req.headers['x-telegram-session'].trim().toLowerCase()
        : '';
    if (!/^[a-f0-9]{24}$/.test(raw)) {
      res.json({ ok: true, valid: false });
      return;
    }
    const sess = syncStore.tgSessions[hashSessionToken(raw)];
    if (!sess) {
      res.json({ ok: true, valid: false });
      return;
    }
    const link = syncStore.playerLinks[sess.tgUserKey];
    if (!link) {
      res.json({ ok: true, valid: false });
      return;
    }
    res.json({
      ok: true,
      valid: true,
      profile: {
        tgUserKey: link.tgUserKey,
        playerId: link.playerId,
        nickname: link.nickname,
        role: link.role,
        tgName: link.tgName,
        ...(link.siteUid ? { siteUid: link.siteUid } : {}),
        updatedAt: link.updatedAt,
      },
    });
  });

  app.post('/api/telegram/logout', (req, res) => {
    const raw =
      typeof req.headers['x-telegram-session'] === 'string'
        ? req.headers['x-telegram-session'].trim().toLowerCase()
        : '';
    if (/^[a-f0-9]{24}$/.test(raw)) {
      const hash = hashSessionToken(raw);
      if (syncStore.tgSessions[hash]) {
        delete syncStore.tgSessions[hash];
        persistNow();
      }
    }
    res.json({ ok: true });
  });

  app.get('/api/roster', async (_req, res) => {
    res.set('Cache-Control', 'no-store');
    if (getUpstashConfig() && !redisHydrated) {
      await hydrateSyncStoreFromRedis();
    }
    res.json({
      ok: true,
      roster: getActiveRosterEntries(),
      formerPlayers: getFormerPlayers(),
      custom: Array.isArray(syncStore.roster) && syncStore.roster.length > 0,
    });
  });

  app.post('/api/roster', async (req, res) => {
    const user = await verifyFirebaseIdToken(req.headers.authorization);
    if (!user) {
      res.status(401).json({ ok: false, message: 'Требуется вход через Google' });
      return;
    }
    if (user.email.toLowerCase() !== ADMIN_EMAIL.toLowerCase()) {
      res.status(403).json({ ok: false, message: 'Только администратор может изменять состав' });
      return;
    }
    if (getUpstashConfig() && !redisHydrated) {
      await hydrateSyncStoreFromRedis();
      if (!redisHydrated) {
        res.status(503).json({ ok: false, message: 'Хранилище временно недоступно — повторите позже' });
        return;
      }
    }

    const body =
      req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : null;
    if (!body) {
      res.status(400).json({ ok: false, message: 'Некорректные данные игрока' });
      return;
    }

    const id = typeof body.id === 'string' ? body.id.trim().toLowerCase() : '';
    const nickname = typeof body.nickname === 'string' ? body.nickname.trim().slice(0, 40) : '';
    const roleRaw = typeof body.role === 'string' ? body.role.trim().toLowerCase() : '';
    if (!isSafePlayerId(id) || !nickname || !VALID_ROLES.has(roleRaw)) {
      res.status(400).json({ ok: false, message: 'Укажите корректные ID (латиница), ник и роль' });
      return;
    }

    const current = getActiveRosterEntries();
    const existingIdx = current.findIndex((p) => p.id === id);
    if (existingIdx < 0 && current.length >= MAX_ROSTER_SIZE) {
      res.status(400).json({ ok: false, message: `Максимум ${MAX_ROSTER_SIZE} игроков в составе` });
      return;
    }

    const joinedAt =
      typeof body.joinedAt === 'string' && JOINED_AT_RE.test(body.joinedAt.trim())
        ? body.joinedAt.trim()
        : undefined;
    const bio = typeof body.bio === 'string' ? body.bio.trim().slice(0, 300) : undefined;
    const existingAliases = existingIdx >= 0 ? current[existingIdx].aliases : undefined;

    const entry: RosterPlayerEntry = {
      id,
      nickname,
      role: roleRaw as RoleValue,
      isSub: Boolean(body.isSub) || roleRaw === 'sub',
      ...(body.isCaptain ? { isCaptain: true } : {}),
      ...(bio ? { bio } : {}),
      ...(joinedAt ? { joinedAt } : {}),
      ...(existingAliases && existingAliases.length > 0 ? { aliases: existingAliases } : {}),
    };

    const next = [...current];
    if (existingIdx >= 0) {
      next[existingIdx] = entry;
    } else {
      next.push(entry);
    }
    syncStore.roster = next;
    if (Array.isArray(syncStore.formerPlayers) && syncStore.formerPlayers.length > 0) {
      syncStore.formerPlayers = syncStore.formerPlayers.filter((fp) => fp.id !== id);
    }

    // Keep linked player nickname/role synchronized in bot
    for (const link of Object.values(syncStore.playerLinks)) {
      if (link.playerId === id) {
        link.nickname = entry.nickname;
        link.role = entry.role;
        link.updatedAt = new Date().toISOString();
      }
    }

    persistNow();
    res.json({
      ok: true,
      player: entry,
      roster: getActiveRosterEntries(),
      formerPlayers: getFormerPlayers(),
    });
  });

  app.delete('/api/roster/:playerId', async (req, res) => {
    const user = await verifyFirebaseIdToken(req.headers.authorization);
    if (!user) {
      res.status(401).json({ ok: false, message: 'Требуется вход через Google' });
      return;
    }
    if (user.email.toLowerCase() !== ADMIN_EMAIL.toLowerCase()) {
      res.status(403).json({ ok: false, message: 'Только администратор может удалять игроков' });
      return;
    }
    if (getUpstashConfig() && !redisHydrated) {
      await hydrateSyncStoreFromRedis();
      if (!redisHydrated) {
        res.status(503).json({ ok: false, message: 'Хранилище временно недоступно — повторите позже' });
        return;
      }
    }

    const playerId = typeof req.params.playerId === 'string' ? req.params.playerId.trim().toLowerCase() : '';
    const current = getActiveRosterEntries();
    const removedPlayer = current.find((p) => p.id === playerId);
    if (!removedPlayer) {
      res.status(404).json({ ok: false, message: 'Игрок не найден в составе' });
      return;
    }
    if (current.length <= 1) {
      res.status(400).json({ ok: false, message: 'В составе должен остаться хотя бы один игрок' });
      return;
    }

    syncStore.roster = current.filter((p) => p.id !== playerId);
    delete syncStore.playerPools[playerId];

    // Record deleted player in team player history
    const nowIso = new Date().toISOString();
    const formerEntry: FormerPlayerEntry = {
      id: removedPlayer.id,
      nickname: removedPlayer.nickname,
      role: removedPlayer.role,
      isSub: Boolean(removedPlayer.isSub),
      ...(removedPlayer.isCaptain ? { isCaptain: true } : {}),
      ...(removedPlayer.bio ? { bio: removedPlayer.bio } : {}),
      ...(removedPlayer.joinedAt ? { joinedAt: removedPlayer.joinedAt } : {}),
      leftAt: getTodayMoscowDate(),
      removedAt: nowIso,
    };
    const existingHistory = Array.isArray(syncStore.formerPlayers) ? syncStore.formerPlayers : [];
    syncStore.formerPlayers = [
      formerEntry,
      ...existingHistory.filter((fp) => fp.id !== playerId),
    ].slice(0, MAX_FORMER_PLAYERS);

    // Remove playerLinks & invalidate sessions belonging to deleted player
    const removedKeys = new Set<string>();
    for (const [k, link] of Object.entries(syncStore.playerLinks)) {
      if (link.playerId === playerId) {
        removedKeys.add(k);
        delete syncStore.playerLinks[k];
      }
    }
    if (removedKeys.size > 0) {
      for (const [hash, sess] of Object.entries(syncStore.tgSessions)) {
        if (removedKeys.has(sess.tgUserKey)) {
          delete syncStore.tgSessions[hash];
        }
      }
    }

    persistNow();
    res.json({
      ok: true,
      roster: getActiveRosterEntries(),
      formerPlayers: getFormerPlayers(),
    });
  });

  app.delete('/api/roster/history/:playerId', async (req, res) => {
    const user = await verifyFirebaseIdToken(req.headers.authorization);
    if (!user) {
      res.status(401).json({ ok: false, message: 'Требуется вход через Google' });
      return;
    }
    if (user.email.toLowerCase() !== ADMIN_EMAIL.toLowerCase()) {
      res.status(403).json({ ok: false, message: 'Только администратор может изменять историю состава' });
      return;
    }
    if (getUpstashConfig() && !redisHydrated) {
      await hydrateSyncStoreFromRedis();
      if (!redisHydrated) {
        res.status(503).json({ ok: false, message: 'Хранилище временно недоступно — повторите позже' });
        return;
      }
    }
    const playerId = typeof req.params.playerId === 'string' ? req.params.playerId.trim().toLowerCase() : '';
    if (!isSafePlayerId(playerId)) {
      res.status(400).json({ ok: false, message: 'Некорректный ID игрока' });
      return;
    }
    const prev = Array.isArray(syncStore.formerPlayers) ? syncStore.formerPlayers : [];
    const next = prev.filter((fp) => fp.id !== playerId);
    if (next.length !== prev.length) {
      syncStore.formerPlayers = next;
      persistNow();
    }
    res.json({ ok: true, formerPlayers: getFormerPlayers() });
  });

  app.get('/api/players/tiers', async (_req, res) => {
    res.set('Cache-Control', 'no-store');
    if (getUpstashConfig() && !redisHydrated) {
      await hydrateSyncStoreFromRedis();
    }
    res.json({ pools: syncStore.playerPools, tiers: syncStore.playerPools });
  });

  // Only the verified admin OR the player linked to this profile (via Google or Telegram session) can update its champion pool
  app.post('/api/players/:playerId/tiers', async (req, res) => {
    const playerId = typeof req.params.playerId === 'string' ? req.params.playerId.trim().toLowerCase() : '';
    if (getUpstashConfig() && !redisHydrated) {
      await hydrateSyncStoreFromRedis();
      if (!redisHydrated) {
        res.status(503).json({ ok: false, message: 'Хранилище временно недоступно — повторите позже' });
        return;
      }
    }
    if (!getActiveRoster().some((p) => p.id === playerId)) {
      res.status(404).json({ ok: false, message: 'Профиль игрока не найден' });
      return;
    }

    let authorized = false;
    let authenticated = false;

    const tgRaw =
      typeof req.headers['x-telegram-session'] === 'string'
        ? req.headers['x-telegram-session'].trim().toLowerCase()
        : '';
    if (/^[a-f0-9]{24}$/.test(tgRaw)) {
      const sess = syncStore.tgSessions[hashSessionToken(tgRaw)];
      if (sess) {
        authenticated = true;
        const link = syncStore.playerLinks[sess.tgUserKey];
        if (link && link.playerId === playerId) {
          authorized = true;
        }
      }
    }

    if (!authorized && req.headers.authorization) {
      const user = await verifyFirebaseIdToken(req.headers.authorization);
      if (user) {
        authenticated = true;
        if (user.email.toLowerCase() === ADMIN_EMAIL.toLowerCase()) {
          authorized = true;
        } else {
          const linked = Object.values(syncStore.playerLinks).find(
            (l) => l.siteUid && l.siteUid === user.uid && l.playerId === playerId
          );
          if (linked) {
            authorized = true;
          }
        }
      }
    }

    if (!authenticated) {
      res.status(401).json({
        ok: false,
        code: 'session_invalid',
        message: 'Авторизуйтесь, чтобы редактировать свой пул',
      });
      return;
    }
    if (!authorized) {
      res.status(403).json({ ok: false, message: 'Можно редактировать только свой профиль' });
      return;
    }

    const body =
      req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : null;
    const rawPool =
      body?.pool && typeof body.pool === 'object'
        ? (body.pool as Record<string, unknown>)
        : body?.tiers && typeof body.tiers === 'object'
          ? (body.tiers as Record<string, unknown>)
          : null;
    if (!rawPool) {
      res.status(400).json({ ok: false, message: 'Некорректные данные пула' });
      return;
    }

    const cleanPool = sanitizePoolMap(rawPool);
    const existingFeatured = syncStore.playerPools[playerId]?.featured;
    const nextFeatured = Array.isArray(rawPool.featured)
      ? sanitizeFeaturedList(rawPool.featured)
      : Array.isArray(body?.featured)
        ? sanitizeFeaturedList(body.featured)
        : existingFeatured;
    const next: StoredPlayerPool = {
      ...cleanPool,
      ...(nextFeatured !== undefined ? { featured: nextFeatured } : {}),
      updatedAt: new Date().toISOString(),
    };

    syncStore.playerPools[playerId] = next;
    persistNow();

    // Pre-warm rendered PNG cache so the next /profile or /myprofile in team chat responds fast
    const knownPlayer = getActiveRoster().find((p) => p.id === playerId);
    const defaultPlayer = DEFAULT_PLAYERS.find((p) => p.id === playerId);
    void renderTierListPng({
      playerId,
      nickname: knownPlayer?.nickname || defaultPlayer?.nickname || playerId,
      role: defaultPlayer?.role || knownPlayer?.role || 'flex',
      isSub: defaultPlayer?.isSub,
      tiers: cleanPool,
      featured: next.featured,
      updatedAt: next.updatedAt,
    }).catch(() => {
      // Non-fatal background cache warm-up
    });

    res.json({ ok: true, playerId, pool: next, tiers: next });
  });

  function buildMatchCardCaptionHtml(match: MatchResultRecord, playerNames: Map<string, string>): string {
    const isWin = match.result === 'win';
    const formatRu =
      match.format === 'BO1'
        ? 'БО1'
        : match.format === 'BO3'
          ? 'БО3'
          : match.format === 'BO5'
            ? 'БО5'
            : match.format;
    const score = match.score || `${match.scoreOur ?? 0}:${match.scoreEnemy ?? 0}`;
    const lines: string[] = [
      `${isWin ? '🏆' : '⚔️'} <b>Iron Mantis vs ${escapeHtml(match.opponent || 'Соперник')}</b>`,
      `Итог: <b>${isWin ? 'ПОБЕДА' : 'ПОРАЖЕНИЕ'}</b> <b>${escapeHtml(score)}</b> (${escapeHtml(formatRu)})`,
    ];
    if (match.tournament?.trim()) {
      lines.push(`Турнир: ${escapeHtml(match.tournament.trim())}`);
    }
    const { dateStr, timeStr } = formatMskDateAndTime(match.playedAt);
    if (dateStr) {
      lines.push(`Дата: ${escapeHtml(dateStr)}${timeStr ? ` ${escapeHtml(timeStr)} МСК` : ''}`);
    }

    const maps = Array.isArray(match.maps) && match.maps.length > 0
      ? match.maps
      : [{ mapNumber: 1, playerStats: match.playerStats || [] }];
    const mvps: string[] = [];
    for (const m of maps) {
      for (const ps of m.playerStats || []) {
        if (ps.medal === 'MVP' || ps.medal === 'SVP') {
          const nick = playerNames.get(ps.playerId) || ps.playerId;
          const prefix = maps.length > 1 ? `К${m.mapNumber} ` : '';
          mvps.push(`${prefix}${ps.medal}: <b>${escapeHtml(nick)}</b> (${ps.kills}/${ps.deaths}/${ps.assists})`);
        }
      }
    }
    if (mvps.length > 0) {
      lines.push('', ...mvps.slice(0, 5));
    }
    return lines.join('\n');
  }

  async function sendMatchCardToTeamChat(
    match: MatchResultRecord
  ): Promise<{ ok: boolean; message: string }> {
    const creds = getTelegramCredentials();
    if (!creds.configured) {
      return {
        ok: false,
        message: 'Telegram не настроен на сервере (нужны TELEGRAM_BOT_TOKEN и TELEGRAM_CHAT_ID)',
      };
    }
    try {
      const roster = getActiveRoster();
      const playerNames = new Map<string, string>(roster.map((p) => [p.id, p.nickname]));
      const pngBuffer = await renderMatchCardPng(
        match,
        roster.map((p) => ({ id: p.id, nickname: p.nickname, role: p.role }))
      );
      const captionHtml = buildMatchCardCaptionHtml(match, playerNames);
      const safeFileSlug = (match.opponent || 'match')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 32) || 'match';
      const photoRes = await sendTelegramPhoto(
        creds.token,
        creds.chatId,
        pngBuffer,
        captionHtml,
        `iron-mantis-${safeFileSlug}.png`
      );
      if (!photoRes.ok) {
        return {
          ok: false,
          message: photoRes.description
            ? `Ошибка Telegram: ${photoRes.description}`
            : 'Не удалось отправить карточку в чат Telegram',
        };
      }
      return { ok: true, message: 'Карточка матча отправлена в чат команды' };
    } catch {
      return { ok: false, message: 'Не удалось сформировать PNG-карточку матча' };
    }
  }

  // Public match results (read-only for everyone; write/delete strictly for admin)
  app.get('/api/matches', async (_req, res) => {
    res.set('Cache-Control', 'no-store');
    if (getUpstashConfig() && !redisHydrated) {
      await hydrateSyncStoreFromRedis();
    }
    const list = Object.values(syncStore.matches).sort(
      (a, b) => new Date(b.playedAt).getTime() - new Date(a.playedAt).getTime()
    );
    res.json({ ok: true, matches: list });
  });

  app.get('/api/matches/:id/card', async (req, res) => {
    res.set('Cache-Control', 'no-store');
    if (getUpstashConfig() && !redisHydrated) {
      await hydrateSyncStoreFromRedis();
    }
    const id = typeof req.params.id === 'string' ? req.params.id.trim() : '';
    if (!MATCH_ID_RE.test(id)) {
      res.status(400).json({ ok: false, message: 'Некорректный ID матча' });
      return;
    }
    const match = Object.prototype.hasOwnProperty.call(syncStore.matches, id)
      ? syncStore.matches[id]
      : undefined;
    if (!match) {
      res.status(404).json({ ok: false, message: 'Матч не найден' });
      return;
    }
    try {
      const roster = getActiveRoster();
      const pngBuffer = await renderMatchCardPng(
        match,
        roster.map((p) => ({ id: p.id, nickname: p.nickname, role: p.role }))
      );
      res.set('Content-Type', 'image/png');
      res.send(pngBuffer);
    } catch {
      res.status(500).json({ ok: false, message: 'Не удалось сформировать PNG-карточку' });
    }
  });

  app.post('/api/matches/:id/send-card', async (req, res) => {
    const user = await verifyFirebaseIdToken(req.headers.authorization);
    if (!user) {
      res.status(401).json({ ok: false, message: 'Требуется вход через Google' });
      return;
    }
    if (user.email.toLowerCase() !== ADMIN_EMAIL.toLowerCase()) {
      res.status(403).json({ ok: false, message: 'Только администратор может отправлять карточки в Telegram' });
      return;
    }
    if (getUpstashConfig() && !redisHydrated) {
      await hydrateSyncStoreFromRedis();
      if (!redisHydrated) {
        res.status(503).json({ ok: false, message: 'Хранилище временно недоступно — повторите позже' });
        return;
      }
    }
    const id = typeof req.params.id === 'string' ? req.params.id.trim() : '';
    if (!MATCH_ID_RE.test(id)) {
      res.status(400).json({ ok: false, message: 'Некорректный ID матча' });
      return;
    }
    const match = Object.prototype.hasOwnProperty.call(syncStore.matches, id)
      ? syncStore.matches[id]
      : undefined;
    if (!match) {
      res.status(404).json({ ok: false, message: 'Матч не найден' });
      return;
    }
    const sendRes = await sendMatchCardToTeamChat(match);
    if (!sendRes.ok) {
      res.status(502).json({ ok: false, message: sendRes.message });
      return;
    }
    res.json({ ok: true, message: sendRes.message });
  });

  app.post('/api/matches', async (req, res) => {
    const user = await verifyFirebaseIdToken(req.headers.authorization);
    if (!user) {
      res.status(401).json({ ok: false, message: 'Требуется вход через Google' });
      return;
    }
    if (user.email.toLowerCase() !== ADMIN_EMAIL.toLowerCase()) {
      res.status(403).json({ ok: false, message: 'Только администратор может вносить результаты матчей' });
      return;
    }
    if (getUpstashConfig() && !redisHydrated) {
      await hydrateSyncStoreFromRedis();
      if (!redisHydrated) {
        res.status(503).json({ ok: false, message: 'Хранилище временно недоступно — повторите позже' });
        return;
      }
    }
    const body =
      req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : null;
    const rawMatch =
      body?.match && typeof body.match === 'object'
        ? (body.match as Record<string, unknown>)
        : null;
    if (!rawMatch) {
      res.status(400).json({ ok: false, message: 'Некорректные данные матча' });
      return;
    }
    const clean = sanitizeMatchRecord(rawMatch);
    if (!clean) {
      res.status(400).json({ ok: false, message: 'Укажите название или соперника' });
      return;
    }
    const existing = Object.prototype.hasOwnProperty.call(syncStore.matches, clean.id)
      ? syncStore.matches[clean.id]
      : undefined;
    const nowIso = new Date().toISOString();
    const saved: MatchResultRecord = {
      ...clean,
      createdAt: existing?.createdAt || clean.createdAt || nowIso,
      updatedAt: nowIso,
    };
    syncStore.matches[saved.id] = saved;
    persistNow();

    let cardSent: boolean | undefined;
    let cardMessage: string | undefined;
    if (body?.sendCardToTelegram === true) {
      const sendRes = await sendMatchCardToTeamChat(saved);
      cardSent = sendRes.ok;
      cardMessage = sendRes.message;
    }

    res.json({ ok: true, match: saved, ...(cardSent !== undefined ? { cardSent, cardMessage } : {}) });
  });

  app.delete('/api/matches/:id', async (req, res) => {
    const user = await verifyFirebaseIdToken(req.headers.authorization);
    if (!user) {
      res.status(401).json({ ok: false, message: 'Требуется вход через Google' });
      return;
    }
    if (user.email.toLowerCase() !== ADMIN_EMAIL.toLowerCase()) {
      res.status(403).json({ ok: false, message: 'Только администратор может удалять матчи' });
      return;
    }
    if (getUpstashConfig() && !redisHydrated) {
      await hydrateSyncStoreFromRedis();
      if (!redisHydrated) {
        res.status(503).json({ ok: false, message: 'Хранилище временно недоступно — повторите позже' });
        return;
      }
    }
    const id = typeof req.params.id === 'string' ? req.params.id.trim() : '';
    if (!MATCH_ID_RE.test(id)) {
      res.status(400).json({ ok: false, message: 'Некорректный ID матча' });
      return;
    }
    if (Object.prototype.hasOwnProperty.call(syncStore.matches, id)) {
      delete syncStore.matches[id];
      persistNow();
    }
    res.json({ ok: true });
  });

  // Shared upcoming event schedule persisted in Redis + broadcasts DM alerts to /notification subscribers
  app.get('/api/schedule', async (_req, res) => {
    res.set('Cache-Control', 'no-store');
    if (getUpstashConfig() && !redisHydrated) {
      await hydrateSyncStoreFromRedis();
    }
    res.json({ ok: true, event: syncStore.scheduleEvent });
  });

  app.post('/api/schedule', async (req, res) => {
    const user = await verifyFirebaseIdToken(req.headers.authorization);
    if (!user) {
      res.status(401).json({ ok: false, message: 'Требуется вход через Google' });
      return;
    }
    if (user.email.toLowerCase() !== ADMIN_EMAIL.toLowerCase()) {
      res.status(403).json({ ok: false, message: 'Только администратор может менять расписание' });
      return;
    }
    if (getUpstashConfig() && !redisHydrated) {
      await hydrateSyncStoreFromRedis();
      if (!redisHydrated) {
        res.status(503).json({ ok: false, message: 'Хранилище временно недоступно — повторите позже' });
        return;
      }
    }
    const body =
      req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : null;
    const clean = sanitizeEventInfo(body?.event);
    if (!clean) {
      res.status(400).json({ ok: false, message: 'Некорректные данные события' });
      return;
    }
    clean.updatedAt = new Date().toISOString();
    syncStore.scheduleEvent = clean;
    persistNow();

    let notifiedCount = 0;
    const { token, configured } = getTelegramCredentials();
    if (configured) {
      notifiedCount = await sendScheduleNotificationsToSubscribers(
        token,
        clean.title,
        clean.scheduledAt,
        clean.opponent
      );
    }

    res.json({ ok: true, event: clean, notifiedCount });
  });

  // Shared Meta tier list persisted in .data/telegram-sync.json & Redis
  app.get('/api/meta', async (_req, res) => {
    res.set('Cache-Control', 'no-store');
    if (getUpstashConfig() && !redisHydrated) {
      await hydrateSyncStoreFromRedis();
    }
    res.json({ ok: true, meta: syncStore.metaList });
  });

  app.post('/api/meta', async (req, res) => {
    const user = await verifyFirebaseIdToken(req.headers.authorization);
    if (!user) {
      res.status(401).json({ ok: false, message: 'Требуется вход через Google' });
      return;
    }
    if (user.email.toLowerCase() !== ADMIN_EMAIL.toLowerCase()) {
      res.status(403).json({ ok: false, message: 'Только администратор может изменять мету' });
      return;
    }
    if (getUpstashConfig() && !redisHydrated) {
      await hydrateSyncStoreFromRedis();
      if (!redisHydrated) {
        res.status(503).json({ ok: false, message: 'Хранилище временно недоступно — повторите позже' });
        return;
      }
    }
    const body =
      req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : null;
    const rawMeta = body?.meta && typeof body.meta === 'object' ? body.meta : body;
    const clean = sanitizeMetaListData(rawMeta);
    if (!clean) {
      res.status(400).json({ ok: false, message: 'Некорректные данные меты' });
      return;
    }
    clean.updatedAt = new Date().toISOString();
    syncStore.metaList = clean;
    persistNow();
    res.json({ ok: true, meta: clean });
  });

  app.get('/api/meta/card', async (_req, res) => {
    res.set('Cache-Control', 'no-store');
    if (getUpstashConfig() && !redisHydrated) {
      await hydrateSyncStoreFromRedis();
    }
    const meta = syncStore.metaList;
    if (!meta || countMetaChampions(meta) === 0) {
      res.status(404).json({ ok: false, message: 'Список меты пока пуст' });
      return;
    }
    try {
      const pngBuffer = await renderMetaCardPng(meta);
      res.set('Content-Type', 'image/png');
      res.send(pngBuffer);
    } catch {
      res.status(500).json({ ok: false, message: 'Не удалось сформировать PNG-карточку меты' });
    }
  });

  app.post('/api/meta/send-card', async (req, res) => {
    const user = await verifyFirebaseIdToken(req.headers.authorization);
    if (!user) {
      res.status(401).json({ ok: false, message: 'Требуется вход через Google' });
      return;
    }
    if (user.email.toLowerCase() !== ADMIN_EMAIL.toLowerCase()) {
      res.status(403).json({
        ok: false,
        message: 'Только администратор может отправлять карточку меты в Telegram',
      });
      return;
    }
    if (getUpstashConfig() && !redisHydrated) {
      await hydrateSyncStoreFromRedis();
      if (!redisHydrated) {
        res.status(503).json({ ok: false, message: 'Хранилище временно недоступно — повторите позже' });
        return;
      }
    }
    const creds = getTelegramCredentials();
    if (!creds.configured) {
      res.status(503).json({
        ok: false,
        message: 'Telegram не настроен на сервере (нужны TELEGRAM_BOT_TOKEN и TELEGRAM_CHAT_ID)',
      });
      return;
    }
    const meta = syncStore.metaList;
    if (!meta || countMetaChampions(meta) === 0) {
      res.status(400).json({ ok: false, message: 'Список меты пока пуст' });
      return;
    }
    const sendRes = await sendMetaCardToChat(creds.token, creds.chatId, meta);
    if (!sendRes.ok) {
      res.status(502).json({ ok: false, message: sendRes.message });
      return;
    }
    res.json({ ok: true, message: sendRes.message });
  });

  // Admin-only full JSON backup & restore (excludes session token hashes)
  app.get('/api/admin/backup', async (req, res) => {
    res.set('Cache-Control', 'no-store');
    const user = await verifyFirebaseIdToken(req.headers.authorization);
    if (!user) {
      res.status(401).json({ ok: false, message: 'Требуется вход через Google' });
      return;
    }
    if (user.email.toLowerCase() !== ADMIN_EMAIL.toLowerCase()) {
      res.status(403).json({ ok: false, message: 'Только администратор может скачивать бэкап' });
      return;
    }
    if (getUpstashConfig() && !redisHydrated) {
      await hydrateSyncStoreFromRedis();
      if (!redisHydrated) {
        res.status(503).json({ ok: false, message: 'Хранилище временно недоступно — повторите позже' });
        return;
      }
    }
    const payload = {
      format: 'iron-mantis-backup',
      version: 1,
      exportedAt: new Date().toISOString(),
      data: {
        roster: getActiveRosterEntries(),
        formerPlayers: getFormerPlayers(),
        playerPools: syncStore.playerPools,
        matches: syncStore.matches,
        teamDrafts: syncStore.teamDrafts,
        scheduleEvent: syncStore.scheduleEvent,
        metaList: syncStore.metaList,
        lobbies: syncStore.lobbies,
        playerLinks: syncStore.playerLinks,
        notifSubscribers: syncStore.notifSubscribers,
      },
    };
    const datePart = payload.exportedAt.slice(0, 10);
    res.set('Cache-Control', 'no-store');
    res.set('Content-Disposition', `attachment; filename="iron-mantis-backup-${datePart}.json"`);
    res.json(payload);
  });

  app.post('/api/admin/restore', async (req, res) => {
    const user = await verifyFirebaseIdToken(req.headers.authorization);
    if (!user) {
      res.status(401).json({ ok: false, message: 'Требуется вход через Google' });
      return;
    }
    if (user.email.toLowerCase() !== ADMIN_EMAIL.toLowerCase()) {
      res.status(403).json({ ok: false, message: 'Только администратор может восстанавливать бэкап' });
      return;
    }
    if (getUpstashConfig() && !redisHydrated) {
      await hydrateSyncStoreFromRedis();
      if (!redisHydrated) {
        res.status(503).json({ ok: false, message: 'Хранилище временно недоступно — повторите позже' });
        return;
      }
    }

    const body =
      req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : null;
    const rawBackup =
      body?.backup && typeof body.backup === 'object'
        ? (body.backup as Record<string, unknown>)
        : body;
    const mode: 'merge' | 'replace' = body?.mode === 'replace' ? 'replace' : 'merge';

    if (
      !rawBackup ||
      rawBackup.format !== 'iron-mantis-backup' ||
      !rawBackup.data ||
      typeof rawBackup.data !== 'object'
    ) {
      res.status(400).json({ ok: false, message: 'Неверный формат файла бэкапа' });
      return;
    }

    const incoming = parseSyncStoreObject(
      rawBackup.data as Partial<SyncStore>,
      mode === 'merge' ? getActiveRosterEntries().map((p) => p.id) : undefined
    );

    if (mode === 'replace') {
      if (incoming.roster && incoming.roster.length > 0) {
        syncStore.roster = [...incoming.roster];
      }
      if (Array.isArray((rawBackup.data as Partial<SyncStore>).formerPlayers)) {
        syncStore.formerPlayers = [...(incoming.formerPlayers || [])];
      }
      syncStore.playerPools = { ...incoming.playerPools };
      syncStore.matches = { ...incoming.matches };
      syncStore.teamDrafts = { ...incoming.teamDrafts };
      syncStore.scheduleEvent = incoming.scheduleEvent;
      if (Object.prototype.hasOwnProperty.call(rawBackup.data, 'metaList')) {
        syncStore.metaList = incoming.metaList;
      }
      if (Object.keys(incoming.lobbies).length > 0) {
        syncStore.lobbies = { ...incoming.lobbies };
      }
      if (Object.keys(incoming.playerLinks).length > 0) {
        syncStore.playerLinks = { ...incoming.playerLinks };
      }
      if (Object.keys(incoming.notifSubscribers).length > 0) {
        syncStore.notifSubscribers = { ...incoming.notifSubscribers };
      }
    } else {
      if (incoming.roster && incoming.roster.length > 0) {
        const merged = [...getActiveRosterEntries()];
        for (const inc of incoming.roster) {
          const idx = merged.findIndex((p) => p.id === inc.id);
          if (idx >= 0) merged[idx] = inc;
          else merged.push(inc);
        }
        syncStore.roster = merged;
      }
      if (incoming.formerPlayers && incoming.formerPlayers.length > 0) {
        const byId = new Map<string, FormerPlayerEntry>();
        for (const cur of syncStore.formerPlayers || []) byId.set(cur.id, cur);
        for (const inc of incoming.formerPlayers) {
          const prev = byId.get(inc.id);
          if (!prev || new Date(inc.removedAt).getTime() >= new Date(prev.removedAt).getTime()) {
            byId.set(inc.id, inc);
          }
        }
        syncStore.formerPlayers = Array.from(byId.values()).sort(
          (a, b) => new Date(b.removedAt).getTime() - new Date(a.removedAt).getTime()
        );
      }
      for (const [pid, t] of Object.entries(incoming.playerPools)) {
        const cur = syncStore.playerPools[pid];
        if (!cur || new Date(t.updatedAt).getTime() >= new Date(cur.updatedAt).getTime()) {
          syncStore.playerPools[pid] = t;
        }
      }
      for (const [id, m] of Object.entries(incoming.matches)) {
        const cur = syncStore.matches[id];
        if (!cur || new Date(m.updatedAt).getTime() >= new Date(cur.updatedAt).getTime()) {
          syncStore.matches[id] = m;
        }
      }
      for (const [id, d] of Object.entries(incoming.teamDrafts)) {
        const cur = syncStore.teamDrafts[id];
        if (!cur || new Date(d.updatedAt).getTime() >= new Date(cur.updatedAt).getTime()) {
          syncStore.teamDrafts[id] = d;
        }
      }
      if (incoming.scheduleEvent) {
        const cur = syncStore.scheduleEvent;
        const incTs = incoming.scheduleEvent.updatedAt
          ? new Date(incoming.scheduleEvent.updatedAt).getTime() || 0
          : 0;
        const curTs = cur?.updatedAt ? new Date(cur.updatedAt).getTime() || 0 : 0;
        if (!cur || incTs >= curTs) {
          syncStore.scheduleEvent = incoming.scheduleEvent;
        }
      }
      if (incoming.metaList) {
        const cur = syncStore.metaList;
        const incTs = incoming.metaList.updatedAt
          ? new Date(incoming.metaList.updatedAt).getTime() || 0
          : 0;
        const curTs = cur?.updatedAt ? new Date(cur.updatedAt).getTime() || 0 : 0;
        if (!cur || incTs >= curTs) {
          syncStore.metaList = incoming.metaList;
        }
      }
      for (const [k, lb] of Object.entries(incoming.lobbies)) {
        const cur = syncStore.lobbies[k];
        if (!cur || new Date(lb.updatedAt).getTime() >= new Date(cur.updatedAt).getTime()) {
          syncStore.lobbies[k] = lb;
        }
      }
      for (const [k, l] of Object.entries(incoming.playerLinks)) {
        const cur = syncStore.playerLinks[k];
        if (!cur || new Date(l.updatedAt).getTime() >= new Date(cur.updatedAt).getTime()) {
          syncStore.playerLinks[k] = l;
        }
      }
      for (const [k, s] of Object.entries(incoming.notifSubscribers)) {
        const cur = syncStore.notifSubscribers[k];
        if (!cur || new Date(s.updatedAt).getTime() >= new Date(cur.updatedAt).getTime()) {
          syncStore.notifSubscribers[k] = s;
        }
      }
    }

    pruneStore();
    persistNow();

    res.json({
      ok: true,
      mode,
      counts: {
        roster: getActiveRosterEntries().length,
        formerPlayers: getFormerPlayers().length,
        pools: Object.keys(syncStore.playerPools).length,
        matches: Object.keys(syncStore.matches).length,
        drafts: Object.keys(syncStore.teamDrafts).length,
        schedule: Boolean(syncStore.scheduleEvent),
        meta: countMetaChampions(syncStore.metaList),
        lobbies: Object.keys(syncStore.lobbies).length,
        links: Object.keys(syncStore.playerLinks).length,
      },
      data: {
        roster: getActiveRosterEntries(),
        formerPlayers: getFormerPlayers(),
        playerPools: syncStore.playerPools,
        matches: Object.values(syncStore.matches).sort(
          (a, b) => new Date(b.playedAt).getTime() - new Date(a.playedAt).getTime()
        ),
        teamDrafts: Object.values(syncStore.teamDrafts).sort(
          (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
        ),
        scheduleEvent: syncStore.scheduleEvent,
        metaList: syncStore.metaList,
        lobbies: syncStore.lobbies,
      },
    });
  });

  async function resolveTeamMember(req: express.Request): Promise<
    | { ok: true; isAdmin: boolean; authorLabel: string }
    | { ok: false; status: 401 | 403 | 503; message: string }
  > {
    if (getUpstashConfig() && !redisHydrated) {
      await hydrateSyncStoreFromRedis();
      if (!redisHydrated) {
        return {
          ok: false,
          status: 503,
          message: 'Хранилище временно недоступно — повторите позже',
        };
      }
    }

    let authenticated = false;
    const tgRaw =
      typeof req.headers['x-telegram-session'] === 'string'
        ? req.headers['x-telegram-session'].trim().toLowerCase()
        : '';
    if (/^[a-f0-9]{24}$/.test(tgRaw)) {
      const sess = syncStore.tgSessions[hashSessionToken(tgRaw)];
      if (sess) {
        authenticated = true;
        const link = syncStore.playerLinks[sess.tgUserKey];
        if (link && getActiveRoster().some((p) => p.id === link.playerId)) {
          return { ok: true, isAdmin: false, authorLabel: link.nickname };
        }
      }
    }

    if (req.headers.authorization) {
      const user = await verifyFirebaseIdToken(req.headers.authorization);
      if (user) {
        authenticated = true;
        if (user.email.toLowerCase() === ADMIN_EMAIL.toLowerCase()) {
          return { ok: true, isAdmin: true, authorLabel: 'admin' };
        }
        const linked = Object.values(syncStore.playerLinks).find(
          (l) =>
            l.siteUid &&
            l.siteUid === user.uid &&
            getActiveRoster().some((p) => p.id === l.playerId)
        );
        if (linked) {
          return { ok: true, isAdmin: false, authorLabel: linked.nickname };
        }
      }
    }

    if (!authenticated) {
      return {
        ok: false,
        status: 401,
        message: 'Авторизуйтесь в команде, чтобы видеть сохранённые драфты',
      };
    }
    return {
      ok: false,
      status: 403,
      message: 'Драфты команды доступны только участникам состава',
    };
  }

  // Team-only saved drafts (players, captain, admin)
  app.get('/api/team/drafts', async (req, res) => {
    res.set('Cache-Control', 'no-store');
    const authRes = await resolveTeamMember(req);
    if (!authRes.ok) {
      res.status(authRes.status).json({ ok: false, message: authRes.message });
      return;
    }
    const list = Object.values(syncStore.teamDrafts).sort(
      (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
    );
    res.json({ ok: true, drafts: list });
  });

  app.post('/api/team/drafts', async (req, res) => {
    const authRes = await resolveTeamMember(req);
    if (!authRes.ok) {
      res.status(authRes.status).json({ ok: false, message: authRes.message });
      return;
    }
    const body =
      req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : null;
    const rawDraft =
      body?.draft && typeof body.draft === 'object'
        ? (body.draft as Record<string, unknown>)
        : null;
    if (!rawDraft) {
      res.status(400).json({ ok: false, message: 'Некорректные данные драфта' });
      return;
    }

    const rawId = typeof rawDraft.id === 'string' ? rawDraft.id.trim() : '';
    const id = DRAFT_ID_RE.test(rawId) ? rawId : `draft-${Date.now()}`;
    const existing = Object.prototype.hasOwnProperty.call(syncStore.teamDrafts, id)
      ? syncStore.teamDrafts[id]
      : undefined;
    const nowIso = new Date().toISOString();

    const saved: StoredTeamDraft = {
      id,
      name: cleanText(rawDraft.name, 80) || 'Без названия',
      note: cleanText(rawDraft.note, 400),
      ourSide: rawDraft.ourSide === 'red' ? 'red' : 'blue',
      blueBans: sanitizeDraftSlotArray(rawDraft.blueBans),
      redBans: sanitizeDraftSlotArray(rawDraft.redBans),
      bluePicks: sanitizeDraftSlotArray(rawDraft.bluePicks),
      redPicks: sanitizeDraftSlotArray(rawDraft.redPicks),
      ourLineup: sanitizeDraftSlotArray(rawDraft.ourLineup, true),
      authorLabel: authRes.authorLabel,
      createdAt: existing?.createdAt || nowIso,
      updatedAt: nowIso,
    };

    syncStore.teamDrafts[id] = saved;
    persistNow();

    res.json({ ok: true, draft: saved });
  });

  app.delete('/api/team/drafts/:id', async (req, res) => {
    const authRes = await resolveTeamMember(req);
    if (!authRes.ok) {
      res.status(authRes.status).json({ ok: false, message: authRes.message });
      return;
    }
    const id = typeof req.params.id === 'string' ? req.params.id.trim() : '';
    if (!DRAFT_ID_RE.test(id)) {
      res.status(400).json({ ok: false, message: 'Некорректный ID драфта' });
      return;
    }
    if (Object.prototype.hasOwnProperty.call(syncStore.teamDrafts, id)) {
      delete syncStore.teamDrafts[id];
      persistNow();
    }
    res.json({ ok: true });
  });

  // Any verified signed-in user can generate a 1-time deep link code to bind their Telegram account
  app.post('/api/telegram/auth-code', async (req, res) => {
    const user = await verifyFirebaseIdToken(req.headers.authorization);
    if (!user) {
      res.status(401).json({ ok: false, message: 'Требуется вход через Google' });
      return;
    }

    const { token, configured } = getTelegramCredentials();
    const botUsername = configured ? await ensureBotUsername(token) : '';
    if (!configured || !botUsername) {
      res.status(503).json({
        ok: false,
        message: 'Не удалось связаться с Telegram-ботом — проверьте TELEGRAM_BOT_TOKEN или повторите через пару секунд',
      });
      return;
    }

    const body =
      req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : null;
    const playerId = body ? cleanText(body.playerId, 40) : '';
    const nickname = body ? cleanText(body.nickname, 40) : '';
    const role =
      body && typeof body.role === 'string' && VALID_ROLES.has(body.role)
        ? (body.role as RoleValue)
        : 'flex';

    const matched = getActiveRoster().find((p) => p.id === playerId);
    const resolvedPlayerId = matched ? matched.id : playerId;
    const resolvedNickname = matched ? matched.nickname : nickname || 'Игрок';
    const resolvedRole = matched ? matched.role : role;

    prunePendingCodes();
    const code = crypto.randomBytes(6).toString('hex');
    if (!AUTH_CODE_RE.test(code)) {
      res.status(500).json({ ok: false, message: 'Не удалось создать код' });
      return;
    }

    // Revoke any previous pending code from the same Google user
    for (const [k, v] of pendingAuthCodes) {
      if (v.siteUid === user.uid) pendingAuthCodes.delete(k);
    }

    pendingAuthCodes.set(code, {
      code,
      siteUid: user.uid,
      playerId: resolvedPlayerId,
      nickname: resolvedNickname,
      role: resolvedRole,
      expiresAt: Date.now() + AUTH_CODE_TTL_MS,
    });

    res.json({
      ok: true,
      code,
      command: `/start c_${code}`,
      botUsername,
      deepLink: `https://t.me/${botUsername}?start=c_${code}`,
    });
  });

  // Admin-only: manually link/unlink a Telegram account hash to a roster player
  app.post('/api/telegram/link-player', async (req, res) => {
    const user = await verifyFirebaseIdToken(req.headers.authorization);
    if (!user) {
      res.status(401).json({ ok: false, message: 'Требуется вход через Google' });
      return;
    }
    if (user.email.toLowerCase() !== ADMIN_EMAIL.toLowerCase()) {
      res.status(403).json({ ok: false, message: 'Только админ может привязывать аккаунты' });
      return;
    }

    const body =
      req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : null;
    if (!body) {
      res.status(400).json({ ok: false, message: 'Некорректный запрос' });
      return;
    }

    const tgUserKey = typeof body.tgUserKey === 'string' ? body.tgUserKey.trim() : '';
    if (!TG_USER_KEY_RE.test(tgUserKey)) {
      res.status(400).json({ ok: false, message: 'Неверный ключ пользователя Telegram' });
      return;
    }

    const playerId = cleanText(body.playerId, 40);
    const nickname = cleanText(body.nickname, 40);
    const role =
      typeof body.role === 'string' && VALID_ROLES.has(body.role)
        ? (body.role as RoleValue)
        : 'flex';
    const tgName = cleanText(body.tgName, 40);

    if (getUpstashConfig() && !redisHydrated) {
      await hydrateSyncStoreFromRedis();
      if (!redisHydrated) {
        res.status(503).json({ ok: false, message: 'Хранилище временно недоступно — повторите позже' });
        return;
      }
    }

    const updatedLobbies = applyPlayerLinkToStore(
      tgUserKey,
      playerId,
      nickname,
      role,
      tgName
    );
    persistNow();

    const { token, chatId, configured } = getTelegramCredentials();
    if (configured) {
      await Promise.all(
        updatedLobbies.map((l) => updateTelegramLobbyMessage(token, chatId, l))
      );
    }

    res.json({ ok: true });
  });

  app.post('/api/telegram/notify', async (req, res) => {
    const user = await verifyFirebaseIdToken(req.headers.authorization);
    if (!user) {
      res.status(401).json({ ok: false, message: 'Требуется вход через Google' });
      return;
    }

    const body =
      req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : null;
    if (!body) {
      res.status(400).json({ ok: false, message: 'Некорректные данные запроса' });
      return;
    }

    const action =
      typeof body.action === 'string' && VALID_ACTIONS.has(body.action) ? body.action : '';
    if (!action) {
      res.status(400).json({ ok: false, message: 'Неизвестное действие' });
      return;
    }

    const isAdmin = user.email.toLowerCase() === ADMIN_EMAIL.toLowerCase();
    if (action !== 'rsvp' && !isAdmin) {
      res
        .status(403)
        .json({ ok: false, message: 'Только админ может отправлять уведомления о лобби' });
      return;
    }

    if (!checkRateLimit(user.uid)) {
      res
        .status(429)
        .json({ ok: false, message: 'Слишком частые запросы, подождите пару секунд' });
      return;
    }

    const { token, chatId, configured } = getTelegramCredentials();
    if (!configured) {
      res.status(503).json({
        ok: false,
        configured: false,
        message: 'Уведомления Telegram ещё не настроены на сервере',
      });
      return;
    }

    if (getUpstashConfig() && !redisHydrated) {
      await hydrateSyncStoreFromRedis();
    }

    const rawLobbyId = typeof body.lobbyId === 'string' ? body.lobbyId.trim() : '';
    const lobbyId = LOBBY_ID_RE.test(rawLobbyId)
      ? rawLobbyId
      : `lb_${Date.now().toString(36)}`;

    if (action === 'rsvp') {
      const nickname = cleanText(body.nickname, 40) || 'Игрок';
      const role =
        typeof body.role === 'string' && VALID_ROLES.has(body.role)
          ? (body.role as RoleValue)
          : 'flex';
      const response =
        typeof body.response === 'string' && VALID_RSVP.has(body.response)
          ? (body.response as RsvpValue)
          : null;
      if (!response) {
        res.status(400).json({ ok: false, message: 'Некорректный статус ответа' });
        return;
      }

      if (syncStore.lobbies[lobbyId]) {
        const lobby = syncStore.lobbies[lobbyId];
        lobby.siteRsvps[user.uid] = {
          uid: user.uid,
          displayName: nickname,
          role,
          response,
          updatedAt: new Date().toISOString(),
        };
        lobby.updatedAt = new Date().toISOString();
        schedulePersist();

        const editRes = await updateTelegramLobbyMessage(token, chatId, lobby);
        if (
          !editRes.ok &&
          editRes.description &&
          !editRes.description.includes('message is not modified')
        ) {
          res.status(502).json({
            ok: false,
            configured: true,
            message: 'Не удалось обновить сообщение в Telegram',
          });
          return;
        }
        res.json({ ok: true, configured: true, messageId: lobby.messageId });
        return;
      }

      const title = cleanText(body.title, 100) || 'Матч';
      const scheduledAt = cleanText(body.scheduledAt, 40);
      const lines = [
        '<b>Iron Mantis Ответ по лобби</b>',
        `Матч: <b>${escapeHtml(title)}</b>`,
        `${escapeHtml(nickname)} (${ROLE_LABELS[role]}): ${RSVP_LABELS[response]}`,
      ];
      if (scheduledAt) lines.push(`Время: ${escapeHtml(formatDateRu(scheduledAt))}`);

      const sendRes = await telegramApiCall(token, 'sendMessage', {
        chat_id: chatId,
        text: lines.join('\n'),
        parse_mode: 'HTML',
        disable_web_page_preview: true,
      });
      if (!sendRes.ok) {
        console.error('Telegram API returned status:', sendRes.status, sendRes.description);
        res.status(502).json({
          ok: false,
          configured: true,
          message: 'Не удалось доставить сообщение в Telegram',
        });
        return;
      }
      res.json({ ok: true, configured: true });
      return;
    }

    const baseHtml = buildBaseLobbyHtml(body, action);
    if (!baseHtml) {
      res.status(400).json({ ok: false, message: 'Заполните обязательные поля лобби' });
      return;
    }

    if ((action === 'updated' || action === 'cancelled') && syncStore.lobbies[lobbyId]) {
      const existing = syncStore.lobbies[lobbyId];
      existing.baseHtml = baseHtml;
      existing.status = action === 'cancelled' ? 'cancelled' : 'active';
      existing.updatedAt = new Date().toISOString();
      schedulePersist();

      const editRes = await updateTelegramLobbyMessage(token, chatId, existing);
      if (
        editRes.ok ||
        (editRes.description && editRes.description.includes('message is not modified'))
      ) {
        res.json({ ok: true, configured: true, messageId: existing.messageId });
        return;
      }
    }

    const existingLobby = syncStore.lobbies[lobbyId];
    const tempLobby: TrackedLobby = {
      lobbyId,
      messageId: 0,
      baseHtml,
      status: action === 'cancelled' ? 'cancelled' : 'active',
      reactions: existingLobby ? existingLobby.reactions : {},
      siteRsvps: existingLobby ? existingLobby.siteRsvps : {},
      updatedAt: new Date().toISOString(),
    };

    const sendPayload: Record<string, unknown> = {
      chat_id: chatId,
      text: renderLobbyWithAttendance(tempLobby),
      parse_mode: 'HTML',
      disable_web_page_preview: true,
    };
    if (tempLobby.status === 'active') {
      sendPayload.reply_markup = buildLobbyReplyMarkup(lobbyId);
    }

    const sendRes = await telegramApiCall(token, 'sendMessage', sendPayload);
    if (!sendRes.ok) {
      console.error('Telegram API returned status:', sendRes.status, sendRes.description);
      const hint = sendRes.description?.includes('chat not found')
        ? 'Чат не найден — проверьте TELEGRAM_CHAT_ID'
        : sendRes.description?.includes('not enough rights')
        ? 'У бота нет прав писать сообщения в этот чат'
        : 'Не удалось доставить сообщение в Telegram';
      res.status(502).json({ ok: false, configured: true, message: hint });
      return;
    }

    const sentMsg = sendRes.result as { message_id?: unknown } | undefined;
    const messageId = typeof sentMsg?.message_id === 'number' ? sentMsg.message_id : undefined;

    if (messageId) {
      tempLobby.messageId = messageId;
      syncStore.lobbies[lobbyId] = tempLobby;
      persistNow();
    }

    // Also notify personal DM subscribers for created/updated/reminder schedules
    if (action === 'created' || action === 'updated' || action === 'reminder') {
      const evTitle = cleanText(body.title, 100);
      const evScheduledAt = cleanText(body.scheduledAt, 40);
      if (evTitle && evScheduledAt) {
        void sendScheduleNotificationsToSubscribers(token, evTitle, evScheduledAt);
      }
    }

    res.json({ ok: true, configured: true, ...(messageId ? { messageId } : {}) });
  });

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(`Iron Mantis server running on http://0.0.0.0:${PORT}`);
    runTelegramPollingLoop().catch(() => {
      console.error('Telegram polling loop stopped unexpectedly');
    });
  });

  const shutdown = () => {
    syncLoopStopped = true;
    if (currentPollAbort) currentPollAbort.abort();
    if (persistTimer) {
      clearTimeout(persistTimer);
      persistTimer = null;
    }
    pruneStore();
    writeLocalSyncFile();
    void flushSyncStoreToRedis(true).finally(() => {
      server.close(() => process.exit(0));
    });
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

createServer().catch((err) => {
  console.error('Server startup failed:', err);
  process.exit(1);
});
