import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { DEFAULT_PLAYERS } from './src/data/defaults.ts';
import { renderTierListPng } from './tierListImage.ts';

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
  in: '✅ Буду',
  maybe: '❓ Под ?',
  out: '❌ Нет',
};

const RSVP_EMOJI: Record<RsvpValue, string> = {
  in: '✅',
  maybe: '❓',
  out: '❌',
};

interface KnownPlayer {
  id: string;
  nickname: string;
  displayLabel: string;
  role: RoleValue;
  aliases: string[];
}

const KNOWN_ROSTER: KnownPlayer[] = [
  {
    id: 'vers1ya',
    nickname: 'vers1ya',
    displayLabel: '[Top] vers1ya',
    role: 'top',
    aliases: ['vers1ya', 'versiya'],
  },
  {
    id: 'vhn',
    nickname: 'Vhn',
    displayLabel: '[Jungle] Vhn',
    role: 'jungle',
    aliases: ['vhn'],
  },
  {
    id: 'levimtvshow',
    nickname: 'LevimTVSHOW',
    displayLabel: '[Mid] LevimTV',
    role: 'mid',
    aliases: ['levimtvshow', 'levimtv', 'levim'],
  },
  {
    id: 'skadi',
    nickname: 'Skadi',
    displayLabel: '[Adc] Skadi',
    role: 'adc',
    aliases: ['skadi'],
  },
  {
    id: 'turbopudge2007',
    nickname: 'TurboPudge',
    displayLabel: '[Sup] TurboPudge',
    role: 'sup',
    aliases: ['turbopudge', 'turbopudge2007', 'pudge'],
  },
  {
    id: 'brasl',
    nickname: 'BrasL',
    displayLabel: '[Mid²] BrasL',
    role: 'sub',
    aliases: ['brasl'],
  },
];

function formatAuthProfileLabel(link: {
  playerId?: string;
  role: RoleValue;
  nickname: string;
}): string {
  if (link.playerId) {
    const matched = KNOWN_ROSTER.find((p) => p.id === link.playerId);
    if (matched) return matched.displayLabel;
  }
  const roleNames: Record<RoleValue, string> = {
    top: 'Top',
    jungle: 'Jungle',
    mid: 'Mid',
    adc: 'Adc',
    sup: 'Sup',
    sub: 'Mid²',
    flex: 'Flex',
  };
  return `[${roleNames[link.role]}] ${link.nickname}`;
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

interface StoredPlayerTiers {
  S: string[];
  A: string[];
  B: string[];
  C: string[];
  D: string[];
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

interface SyncStore {
  lastUpdateId: number;
  playerLinks: Record<string, PlayerLink>;
  lobbies: Record<string, TrackedLobby>;
  playerTiers: Record<string, StoredPlayerTiers>;
  tgSessions: Record<string, StoredTgSession>;
  teamDrafts: Record<string, StoredTeamDraft>;
}

const DATA_DIR = process.env.DATA_DIR
  ? path.resolve(process.env.DATA_DIR)
  : path.resolve(__dirname, '.data');
const SYNC_FILE = path.join(DATA_DIR, 'telegram-sync.json');
const REDIS_SYNC_KEY = 'iron-mantis:telegram-sync:v1';
const CHAMP_ID_RE = /^[a-z0-9_-]{1,40}$/;
const DRAFT_ID_RE = /^[A-Za-z0-9_-]{4,64}$/;
const SESSION_HASH_RE = /^[a-f0-9]{64}$/;
const MAX_TG_SESSIONS = 100;
const MAX_TEAM_DRAFTS = 50;

function createEmptyStore(): SyncStore {
  return {
    lastUpdateId: 0,
    playerLinks: {},
    lobbies: {},
    playerTiers: {},
    tgSessions: {},
    teamDrafts: {},
  };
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
      out.push(KNOWN_ROSTER.some((p) => p.id === clean) ? clean : '');
    } else {
      out.push(CHAMP_ID_RE.test(clean) ? clean : '');
    }
  }
  return out;
}

function hashSessionToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

function sanitizeTierList(raw: unknown, seen: Set<string>): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  for (const item of raw) {
    if (out.length >= 24) break;
    if (typeof item !== 'string') continue;
    const id = item.trim().toLowerCase();
    if (!CHAMP_ID_RE.test(id) || seen.has(id)) continue;
    seen.add(id);
    out.push(id);
  }
  return out;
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

function parseSyncStore(raw: string): SyncStore {
  try {
    const parsed = JSON.parse(raw) as Partial<SyncStore>;
    if (!parsed || typeof parsed !== 'object') return createEmptyStore();

    const playerLinks: Record<string, PlayerLink> = {};
    if (parsed.playerLinks && typeof parsed.playerLinks === 'object') {
      for (const [k, v] of Object.entries(parsed.playerLinks)) {
        if (!TG_USER_KEY_RE.test(k) || !v || typeof v !== 'object') continue;
        const entry = v as Partial<PlayerLink>;
        if (typeof entry.nickname !== 'string' || typeof entry.role !== 'string') continue;
        if (!VALID_ROLES.has(entry.role)) continue;
        playerLinks[k] = {
          tgUserKey: k,
          playerId: typeof entry.playerId === 'string' ? entry.playerId.slice(0, 40) : '',
          nickname: entry.nickname.slice(0, 40),
          role: entry.role as RoleValue,
          tgName: typeof entry.tgName === 'string' ? entry.tgName.slice(0, 40) : '',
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

    const playerTiers: Record<string, StoredPlayerTiers> = {};
    if (parsed.playerTiers && typeof parsed.playerTiers === 'object') {
      for (const [pid, val] of Object.entries(parsed.playerTiers)) {
        if (!KNOWN_ROSTER.some((p) => p.id === pid) || !val || typeof val !== 'object') continue;
        const t = val as Partial<StoredPlayerTiers>;
        const seen = new Set<string>();
        playerTiers[pid] = {
          S: sanitizeTierList(t.S, seen),
          A: sanitizeTierList(t.A, seen),
          B: sanitizeTierList(t.B, seen),
          C: sanitizeTierList(t.C, seen),
          D: sanitizeTierList(t.D, seen),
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

    return {
      lastUpdateId:
        typeof parsed.lastUpdateId === 'number' && Number.isFinite(parsed.lastUpdateId)
          ? parsed.lastUpdateId
          : 0,
      playerLinks,
      lobbies,
      playerTiers,
      tgSessions,
      teamDrafts,
    };
  } catch {
    return createEmptyStore();
  }
}

const syncStore: SyncStore = loadSyncStore();
const pendingAuthCodes = new Map<string, PendingAuthCode>();
const pendingLoginSessions = new Map<string, PendingLoginSession>();
const loginCodeToToken = new Map<string, string>();
let persistTimer: ReturnType<typeof setTimeout> | null = null;
let redisWriteInFlight = false;
let redisWriteDirty = false;
let redisHydrated = false;

function loadSyncStore(): SyncStore {
  try {
    if (!fs.existsSync(SYNC_FILE)) return createEmptyStore();
    return parseSyncStore(fs.readFileSync(SYNC_FILE, 'utf8'));
  } catch {
    return createEmptyStore();
  }
}

async function hydrateSyncStoreFromRedis(): Promise<void> {
  const cfg = getUpstashConfig();
  if (!cfg) return;
  try {
    const resp = await fetch(`${cfg.url}/get/${encodeURIComponent(REDIS_SYNC_KEY)}`, {
      method: 'GET',
      headers: { Authorization: `Bearer ${cfg.token}` },
      signal: AbortSignal.timeout(6000),
    });
    if (!resp.ok) {
      console.error('Upstash Redis read failed with status:', resp.status);
      return;
    }
    const body = (await resp.json()) as { result?: unknown };
    if (typeof body.result === 'string' && body.result.length > 0) {
      const remote = parseSyncStore(body.result);
      syncStore.lastUpdateId = Math.max(syncStore.lastUpdateId, remote.lastUpdateId);
      syncStore.playerLinks = { ...remote.playerLinks, ...syncStore.playerLinks };
      syncStore.lobbies = { ...remote.lobbies, ...syncStore.lobbies };
      for (const [pid, remoteTiers] of Object.entries(remote.playerTiers)) {
        const local = syncStore.playerTiers[pid];
        if (!local || new Date(remoteTiers.updatedAt).getTime() >= new Date(local.updatedAt).getTime()) {
          syncStore.playerTiers[pid] = remoteTiers;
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
      pruneStore();
      writeLocalSyncFile();
    }
    redisHydrated = true;
  } catch {
    console.error('Failed to hydrate Telegram sync state from Upstash Redis');
  }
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

async function flushSyncStoreToRedis(): Promise<void> {
  const cfg = getUpstashConfig();
  if (!cfg) return;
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
      redisHydrated = true;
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

  for (const player of KNOWN_ROSTER) {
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

function buildAuthPickerKeyboard() {
  return {
    inline_keyboard: [
      [
        { text: '[Top] vers1ya', callback_data: 'auth:vers1ya' },
        { text: '[Jungle] Vhn', callback_data: 'auth:vhn' },
      ],
      [
        { text: '[Mid] LevimTV', callback_data: 'auth:levimtvshow' },
        { text: '[Adc] Skadi', callback_data: 'auth:skadi' },
      ],
      [
        { text: '[Sup] TurboPudge', callback_data: 'auth:turbopudge2007' },
        { text: '[Mid²] BrasL', callback_data: 'auth:brasl' },
      ],
    ],
  };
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
  siteUid?: string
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
    syncStore.playerLinks[userKey] = {
      tgUserKey: userKey,
      playerId,
      nickname: nickname || playerId,
      role,
      tgName: tgName || syncStore.playerLinks[userKey]?.tgName || '',
      siteUid: siteUid || syncStore.playerLinks[userKey]?.siteUid,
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
  const rows: Array<Array<{ text: string; callback_data?: string; url?: string }>> = [
    [
      { text: '✅ Буду', callback_data: `l:in:${lobbyId}` },
      { text: '❓ Под ?', callback_data: `l:maybe:${lobbyId}` },
      { text: '❌ Нет', callback_data: `l:out:${lobbyId}` },
    ],
    [
      { text: 'TOP', callback_data: `r:top:${lobbyId}` },
      { text: 'JGL', callback_data: `r:jungle:${lobbyId}` },
      { text: 'MID', callback_data: `r:mid:${lobbyId}` },
    ],
    [
      { text: 'ADC', callback_data: `r:adc:${lobbyId}` },
      { text: 'SUP', callback_data: `r:sup:${lobbyId}` },
      { text: 'SUB', callback_data: `r:sub:${lobbyId}` },
    ],
  ];

  if (cachedBotUsername) {
    rows.push([
      {
        text: '🔐 Авторизоваться / выбрать свой профиль',
        url: `https://t.me/${cachedBotUsername}?start=auth`,
      },
    ]);
  }

  return { inline_keyboard: rows };
}

function buildBaseLobbyHtml(body: Record<string, unknown>, action: string): string | null {
  const title = cleanText(body.title, 100);
  if (!title) return null;

  const opponent = cleanText(body.opponent, 80);
  const format =
    typeof body.format === 'string' && VALID_FORMATS.has(body.format) ? body.format : 'BO3';
  const side = typeof body.side === 'string' && VALID_SIDES.has(body.side) ? body.side : 'any';
  const scheduledAt = cleanText(body.scheduledAt, 40);
  const place = cleanText(body.place, 80);
  const notes = cleanText(body.notes, 300);

  const headerMap: Record<string, string> = {
    created: '🟢 <b>Iron Mantis · Новое лобби матча</b>',
    updated: '🟡 <b>Iron Mantis · Обновление лобби</b>',
    reminder: '🔔 <b>Iron Mantis · Напоминание о матче</b>',
    cancelled: '🔴 <b>Iron Mantis · Матч отменён</b>',
  };

  const lines: string[] = [headerMap[action] || headerMap.created];
  lines.push(`<b>${escapeHtml(title)}</b>`);
  if (opponent) lines.push(`Соперник: ${escapeHtml(opponent)}`);
  lines.push(`Формат: ${format} · ${SIDE_LABELS[side]}`);
  if (scheduledAt) lines.push(`Когда: ${escapeHtml(formatDateRu(scheduledAt))}`);
  if (place) lines.push(`Место / код: ${escapeHtml(place)}`);
  if (notes) lines.push(`\n${escapeHtml(notes)}`);

  return lines.join('\n');
}

function renderLobbyWithAttendance(lobby: TrackedLobby): string {
  const merged: { name: string; role: RoleValue; response: RsvpValue; emoji: string }[] = [];
  const seenNames = new Set<string>();

  for (const r of Object.values(lobby.siteRsvps)) {
    merged.push({
      name: r.displayName,
      role: r.role,
      response: r.response,
      emoji: RSVP_EMOJI[r.response],
    });
    seenNames.add(r.displayName.toLowerCase());
  }

  for (const r of Object.values(lobby.reactions)) {
    if (seenNames.has(r.displayName.toLowerCase())) continue;
    merged.push({
      name: r.displayName,
      role: r.role,
      response: r.response,
      emoji: r.emoji || RSVP_EMOJI[r.response],
    });
  }

  const inCount = merged.filter((e) => e.response === 'in').length;
  const lines: string[] = [lobby.baseHtml];

  if (lobby.status === 'active') {
    lines.push('');
    lines.push(`👥 <b>Состав по ролям (${inCount}/5):</b>`);
    for (const slot of ROLE_ORDER) {
      const slotEntries = merged.filter((e) => e.role === slot && e.response !== 'out');
      if (slotEntries.length > 0) {
        lines.push(
          `<b>${ROLE_LABELS[slot]}:</b> ` +
            slotEntries.map((e) => `${e.emoji} ${escapeHtml(e.name)}`).join(', ')
        );
      } else {
        lines.push(`<b>${ROLE_LABELS[slot]}:</b> —`);
      }
    }

    const flexEntries = merged.filter((e) => e.role === 'flex' && e.response !== 'out');
    if (flexEntries.length > 0) {
      lines.push(
        `<b>Без роли:</b> ` +
          flexEntries.map((e) => `${e.emoji} ${escapeHtml(e.name)}`).join(', ')
      );
    }

    const outEntries = merged.filter((e) => e.response === 'out');
    if (outEntries.length > 0) {
      lines.push(`<b>Не смогут:</b> ` + outEntries.map((e) => `❌ ${escapeHtml(e.name)}`).join(', '));
    }

    lines.push('');
    lines.push(
      '<i>Один раз авторизуйтесь в боте — после этого любая реакция (👍/🤔/👎) автоматически отметит ваш профиль и роль.</i>'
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

async function sendTelegramPhoto(
  token: string,
  chatId: number | string,
  pngBuffer: Buffer,
  captionHtml: string,
  filename = 'tierlist.png'
): Promise<{ ok: boolean; status: number; description?: string }> {
  try {
    const form = new FormData();
    form.append('chat_id', String(chatId));
    form.append('caption', captionHtml);
    form.append('parse_mode', 'HTML');
    form.append(
      'photo',
      new Blob([new Uint8Array(pngBuffer)], { type: 'image/png' }),
      filename
    );
    const resp = await fetch(`https://api.telegram.org/bot${token}/sendPhoto`, {
      method: 'POST',
      body: form,
      signal: AbortSignal.timeout(15000),
    });
    const body = (await resp.json().catch(() => null)) as {
      ok?: boolean;
      description?: string;
    } | null;
    if (!resp.ok || !body?.ok) {
      return { ok: false, status: resp.status, description: body?.description || '' };
    }
    return { ok: true, status: resp.status };
  } catch {
    return { ok: false, status: 0, description: 'network_error' };
  }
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

async function sendAuthMenuToChat(
  token: string,
  chatId: number | string,
  userKey: string,
  autoDelete: boolean
) {
  const existing = syncStore.playerLinks[userKey];
  const text = existing
    ? [
        '🕵️ <b>Авторизация</b>',
        `Ваш аккаунт привязан как <b>${escapeHtml(formatAuthProfileLabel(existing))}</b>, если хотите изменить выберите из списка ниже.`,
      ].join('\n')
    : [
        '🕵️ <b>Авторизация</b>',
        'Ваш аккаунт не привязан, выберите из списка ниже.',
      ].join('\n');

  const res = await telegramApiCall(token, 'sendMessage', {
    chat_id: chatId,
    text,
    parse_mode: 'HTML',
    reply_markup: buildAuthPickerKeyboard(),
  });
  const sent = res.result as { message_id?: unknown } | undefined;
  if (autoDelete && res.ok && typeof sent?.message_id === 'number') {
    scheduleAutoDelete(token, chatId, sent.message_id, 5000);
  }
}

let syncLoopActive = false;
let syncLoopStopped = false;
let cachedBotUsername = '';
let currentPollAbort: AbortController | null = null;

async function handleTelegramUpdate(
  update: Record<string, unknown>,
  token: string,
  teamChatId: string
) {
  // 1) Bot commands in DM or group (/start, /auth, /me)
  const msg = update.message as
    | {
        message_id?: unknown;
        chat?: { id?: unknown; type?: unknown };
        from?: { id?: unknown; first_name?: unknown; last_name?: unknown; username?: unknown };
        text?: unknown;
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

    // Handle /start c_<code> deep-link from the website (single-use verified link!)
    const codeMatch = text.match(/^\/start(?:@\w+)?\s+c_([a-f0-9]{12})$/i);
    if (isPrivate && codeMatch) {
      prunePendingCodes();
      const code = codeMatch[1].toLowerCase();
      const pending = pendingAuthCodes.get(code);
      if (!pending || pending.expiresAt <= Date.now()) {
        await telegramApiCall(token, 'sendMessage', {
          chat_id: msgChatId,
          text: '⚠️ Ссылка для привязки устарела или уже использована. Откройте раздел «Игры» на сайте и сгенерируйте новую.',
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
        pending.siteUid
      );
      const label = formatAuthProfileLabel({
        playerId: pending.playerId,
        role: pending.role,
        nickname: pending.nickname,
      });
      await telegramApiCall(token, 'sendMessage', {
        chat_id: msgChatId,
        text: [
          '🕵️ <b>Авторизация</b>',
          `Ваш аккаунт привязан как <b>${escapeHtml(label)}</b>.`,
        ].join('\n'),
        parse_mode: 'HTML',
      });
      await Promise.all(
        updatedLobbies.map((l) => updateTelegramLobbyMessage(token, teamChatId, l))
      );
      return;
    }

    // Handle /start s_<code> login session deep-link from the website
    const sessMatch = text.match(/^\/start(?:@\w+)?\s+s_([a-f0-9]{12})$/i);
    if (isPrivate && sessMatch) {
      prunePendingCodes();
      const code = sessMatch[1].toLowerCase();
      const sessToken = loginCodeToToken.get(code);
      const sess = sessToken ? pendingLoginSessions.get(sessToken) : undefined;
      if (!sess || sess.expiresAt <= Date.now()) {
        await telegramApiCall(token, 'sendMessage', {
          chat_id: msgChatId,
          text: '⚠️ Ссылка для входа устарела. Нажмите «Авторизация через Telegram» на сайте, чтобы получить новую.',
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
          text: '🔒 Вход доступен только участникам командного чата Iron Mantis.',
        });
        return;
      }

      sess.tgUserKey = userKey;
      const existing = syncStore.playerLinks[userKey];
      if (existing) {
        if (sess.siteUid && existing.siteUid !== sess.siteUid) {
          existing.siteUid = sess.siteUid;
          existing.updatedAt = new Date().toISOString();
          schedulePersist();
        }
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
      } else {
        sess.status = 'awaiting_role';
      }

      await sendAuthMenuToChat(token, msgChatId, userKey, false);
      return;
    }

    // Handle /start, /auth, /me, /my profile
    const isStartOrAuth = /^\/(?:start|auth)(?:@\w+)?(?:\s+auth)?$/i.test(text);
    const isMe = /^\/me(?:@\w+)?$/i.test(text);
    const isMyProfile = /^\/(?:my(?:\s+profile|profile|_profile)?|profile)(?:@\w+)?(?:\s+profile)?$/i.test(
      text
    );

    if (isMyProfile && (isPrivate || isTeamGroup)) {
      const link = syncStore.playerLinks[userKey];
      if (!link) {
        const res = await telegramApiCall(token, 'sendMessage', {
          chat_id: msgChatId,
          text: '⚠️ Вы ещё не привязали профиль. Напишите /auth, выберите свою роль, а затем используйте /my profile.',
        });
        const sent = res.result as { message_id?: unknown } | undefined;
        if (!isPrivate && res.ok && typeof sent?.message_id === 'number') {
          scheduleAutoDelete(token, msgChatId, sent.message_id, 5000);
        }
        return;
      }

      const defaultPlayer = DEFAULT_PLAYERS.find((p) => p.id === link.playerId);
      const overrideTiers = syncStore.playerTiers[link.playerId];
      const tiers = overrideTiers
        ? {
            S: overrideTiers.S,
            A: overrideTiers.A,
            B: overrideTiers.B,
            C: overrideTiers.C,
            D: overrideTiers.D,
          }
        : defaultPlayer?.tiers || { S: [], A: [], B: [], C: [], D: [] };

      await telegramApiCall(token, 'sendChatAction', {
        chat_id: msgChatId,
        action: 'upload_photo',
      });

      try {
        const pngBuffer = await renderTierListPng({
          playerId: link.playerId,
          nickname: defaultPlayer?.nickname || link.nickname,
          role: defaultPlayer?.role || link.role,
          isSub: defaultPlayer?.isSub,
          tiers,
          updatedAt: overrideTiers?.updatedAt || defaultPlayer?.updatedAt,
        });
        const label = formatAuthProfileLabel(link);
        const caption = `🎮 <b>${escapeHtml(label)}</b> · Текущий тирлист`;
        const photoRes = await sendTelegramPhoto(
          token,
          msgChatId,
          pngBuffer,
          caption,
          `${link.playerId}-tierlist.png`
        );
        if (!photoRes.ok) {
          console.error('Failed to send tierlist photo:', photoRes.status, photoRes.description);
        }
      } catch (err) {
        console.error('Tierlist render error:', err);
        await telegramApiCall(token, 'sendMessage', {
          chat_id: msgChatId,
          text: '⚠️ Не удалось сформировать картинку тирлиста. Попробуйте ещё раз чуть позже.',
        });
      }
      return;
    }

    if (isMe && (isPrivate || isTeamGroup)) {
      const link = syncStore.playerLinks[userKey];
      await telegramApiCall(token, 'sendMessage', {
        chat_id: msgChatId,
        text: link
          ? `👤 Вы авторизованы как <b>${escapeHtml(link.nickname)}</b> (${ROLE_LABELS[link.role]}).\nОтправьте /my profile, чтобы получить картинку тирлиста.`
          : '⚠️ Вы ещё не привязали профиль. Напишите /auth или нажмите кнопку «Авторизоваться» под сообщением о матче.',
        parse_mode: 'HTML',
        ...(isPrivate ? { reply_markup: buildAuthPickerKeyboard() } : {}),
      });
      return;
    }

    if (isStartOrAuth && (isPrivate || isTeamGroup)) {
      if (isPrivate) {
        const allowed = await isMemberOfTeamChat(
          token,
          teamChatId,
          msg.from.id as number | string
        );
        if (!allowed) {
          await telegramApiCall(token, 'sendMessage', {
            chat_id: msgChatId,
            text: '🔒 Авторизация доступна только участникам командного чата Iron Mantis (или по персональной ссылке с сайта).',
          });
          return;
        }
      }
      await sendAuthMenuToChat(token, msgChatId, userKey, !isPrivate);
      return;
    }
    return;
  }

  // 2) Callback queries (auth profile selection OR lobby status/role button)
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

    // 2a) Player profile authorization button (auth:<playerId>)
    const authMatch = rawData.match(/^auth:([a-z0-9_]{2,40})$/);
    if (authMatch) {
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
            text: 'Доступно только участникам команды',
            show_alert: true,
          });
          return;
        }
      }

      const player = KNOWN_ROSTER.find((p) => p.id === authMatch[1]);
      if (!player) {
        await telegramApiCall(token, 'answerCallbackQuery', { callback_query_id: cb.id });
        return;
      }

      // Prevent hijacking a profile already claimed by a different TG account
      const ownerLink = findLinkByPlayerId(player.id);
      if (ownerLink && ownerLink.tgUserKey !== userKey) {
        await telegramApiCall(token, 'answerCallbackQuery', {
          callback_query_id: cb.id,
          text: `Профиль ${player.nickname} уже привязан к другому аккаунту. Перепривязать может админ на сайте.`,
          show_alert: true,
        });
        return;
      }

      // Complete any active website login session waiting for this Telegram user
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
        boundSiteUid
      );
      if (boundSiteUid || Object.keys(syncStore.tgSessions).length > 0) {
        persistNow();
      }

      await telegramApiCall(token, 'answerCallbackQuery', {
        callback_query_id: cb.id,
        text: `Привязано: ${player.displayLabel}`,
      });

      if (typeof cb.message.message_id === 'number') {
        await telegramApiCall(token, 'editMessageText', {
          chat_id: cbChatId,
          message_id: cb.message.message_id,
          text: [
            '🕵️ <b>Авторизация</b>',
            `Ваш аккаунт привязан как <b>${escapeHtml(player.displayLabel)}</b>.`,
          ].join('\n'),
          parse_mode: 'HTML',
          reply_markup: { inline_keyboard: [] },
        });
        if (!isPrivate) {
          scheduleAutoDelete(token, cbChatId, cb.message.message_id, 5000);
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
      const rosterPlayer = KNOWN_ROSTER.find((p) => p.role === role);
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
        text: `${savedLink.nickname} (${ROLE_LABELS[role]}) · ✅ Буду`,
      });
      await updateTelegramLobbyMessage(token, teamChatId, lobby);
      return;
    }

    // Status button (Буду / Под ? / Нет)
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
      ? `${identity.displayName} (${ROLE_LABELS[identity.role]}) · ${RSVP_LABELS[response]}`
      : `${RSVP_LABELS[response]}! Нажмите «Авторизоваться», чтобы привязать профиль`;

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

  const me = await telegramApiCall(token, 'getMe', {}, 8000);
  if (me.ok && me.result && typeof me.result === 'object') {
    const uname = (me.result as { username?: unknown }).username;
    if (typeof uname === 'string') cachedBotUsername = uname;
  }

  // Register clean bot command menu in Telegram
  await telegramApiCall(
    token,
    'setMyCommands',
    {
      commands: [
        { command: 'myprofile', description: 'Мой тирлист одной картинкой' },
        { command: 'auth', description: 'Выбрать свой профиль и роль' },
        { command: 'me', description: 'Мой привязанный профиль' },
        { command: 'start', description: 'Авторизация в Iron Mantis' },
      ],
    },
    8000
  );

  while (!syncLoopStopped) {
    const current = getTelegramCredentials();
    if (!current.configured) {
      await new Promise((r) => setTimeout(r, 10000));
      continue;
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
  app.use(express.json({ limit: '16kb' }));

  await hydrateSyncStoreFromRedis();

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.get('/api/telegram/status', (_req, res) => {
    const { configured } = getTelegramCredentials();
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

  app.get('/api/telegram/reactions', (_req, res) => {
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
    res.set('Cache-Control', 'no-store');
    res.json({ lobbies: result, playerLinks: syncStore.playerLinks });
  });

  // Standalone website login session via Telegram bot (works with or without Google sign-in)
  app.post('/api/telegram/session', async (req, res) => {
    const { configured } = getTelegramCredentials();
    if (!configured || !cachedBotUsername) {
      res.status(503).json({
        ok: false,
        message: 'Telegram-бот ещё запускается или не настроен',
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
      botUsername: cachedBotUsername,
      deepLink: `https://t.me/${cachedBotUsername}?start=s_${code}`,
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

  app.get('/api/players/tiers', (_req, res) => {
    res.set('Cache-Control', 'no-store');
    res.json({ tiers: syncStore.playerTiers });
  });

  // Only the verified admin OR the player linked to this profile (via Google or Telegram session) can update its tier list
  app.post('/api/players/:playerId/tiers', async (req, res) => {
    const playerId = typeof req.params.playerId === 'string' ? req.params.playerId.trim() : '';
    if (!KNOWN_ROSTER.some((p) => p.id === playerId)) {
      res.status(404).json({ ok: false, message: 'Профиль игрока не найден' });
      return;
    }

    if (getUpstashConfig() && !redisHydrated) {
      await hydrateSyncStoreFromRedis();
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
        message: 'Авторизуйтесь, чтобы редактировать свой тирлист',
      });
      return;
    }
    if (!authorized) {
      res.status(403).json({ ok: false, message: 'Можно редактировать только свой профиль' });
      return;
    }

    const body =
      req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : null;
    const tiersRaw =
      body?.tiers && typeof body.tiers === 'object'
        ? (body.tiers as Record<string, unknown>)
        : null;
    if (!tiersRaw) {
      res.status(400).json({ ok: false, message: 'Некорректные данные тирлиста' });
      return;
    }

    const seen = new Set<string>();
    const next: StoredPlayerTiers = {
      S: sanitizeTierList(tiersRaw.S, seen),
      A: sanitizeTierList(tiersRaw.A, seen),
      B: sanitizeTierList(tiersRaw.B, seen),
      C: sanitizeTierList(tiersRaw.C, seen),
      D: sanitizeTierList(tiersRaw.D, seen),
      updatedAt: new Date().toISOString(),
    };

    syncStore.playerTiers[playerId] = next;
    schedulePersist();

    res.json({ ok: true, playerId, tiers: next });
  });

  async function resolveTeamMember(req: express.Request): Promise<
    | { ok: true; isAdmin: boolean; authorLabel: string }
    | { ok: false; status: 401 | 403; message: string }
  > {
    if (getUpstashConfig() && !redisHydrated) {
      await hydrateSyncStoreFromRedis();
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
        if (link && KNOWN_ROSTER.some((p) => p.id === link.playerId)) {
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
            KNOWN_ROSTER.some((p) => p.id === l.playerId)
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
    const existing = syncStore.teamDrafts[id];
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
    if (syncStore.teamDrafts[id]) {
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

    const { configured } = getTelegramCredentials();
    if (!configured || !cachedBotUsername) {
      res.status(503).json({
        ok: false,
        message: 'Telegram-бот ещё запускается или не настроен',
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

    const matched = KNOWN_ROSTER.find((p) => p.id === playerId);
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
      botUsername: cachedBotUsername,
      deepLink: `https://t.me/${cachedBotUsername}?start=c_${code}`,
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

    const updatedLobbies = applyPlayerLinkToStore(
      tgUserKey,
      playerId,
      nickname,
      role,
      tgName
    );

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
        '<b>Iron Mantis · Ответ по лобби</b>',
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
      schedulePersist();
    }

    res.json({ ok: true, configured: true, ...(messageId ? { messageId } : {}) });
  });

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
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
    void flushSyncStoreToRedis().finally(() => {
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
