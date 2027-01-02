import { auth } from './firebase';
import {
  MAX_META_CATEGORY_SIZE,
  MAX_POOL_CATEGORY_SIZE,
  normalizeFeaturedChampions,
  normalizeMetaMap,
  normalizePoolMap,
  type DraftPreset,
  type EventInfo,
  type LobbyRole,
  type LobbyRsvpResponse,
  type MatchLobby,
  type MatchResultRecord,
  type MetaListData,
  type TacticSetup,
  type TelegramPlayerLink,
  type TelegramReactionsMap,
  type TierListMap,
} from '../types';

export type TelegramNotifyAction = 'created' | 'updated' | 'reminder' | 'cancelled' | 'rsvp';

export interface TelegramStatusResult {
  configured: boolean;
  syncActive?: boolean;
  botUsername?: string;
  trackedLobbiesCount?: number;
}

export interface TelegramSyncData {
  lobbies: TelegramReactionsMap;
  playerLinks: Record<string, TelegramPlayerLink>;
}

export interface TelegramNotifyResult {
  ok: boolean;
  configured?: boolean;
  messageId?: number;
  message?: string;
  status?: number;
  code?: string;
}

export async function fetchTelegramStatus(): Promise<TelegramStatusResult> {
  try {
    const resp = await fetch('/api/telegram/status');
    if (!resp.ok) return { configured: false };
    const data = (await resp.json()) as Partial<TelegramStatusResult>;
    return {
      configured: Boolean(data.configured),
      syncActive: Boolean(data.syncActive),
      botUsername: typeof data.botUsername === 'string' ? data.botUsername : undefined,
      trackedLobbiesCount:
        typeof data.trackedLobbiesCount === 'number' ? data.trackedLobbiesCount : 0,
    };
  } catch {
    return { configured: false };
  }
}

export async function fetchTelegramReactions(): Promise<TelegramSyncData> {
  try {
    const resp = await fetch('/api/telegram/reactions', { cache: 'no-store' });
    if (!resp.ok) return { lobbies: {}, playerLinks: {} };
    const data = (await resp.json()) as Partial<TelegramSyncData>;
    return {
      lobbies: data.lobbies && typeof data.lobbies === 'object' ? data.lobbies : {},
      playerLinks:
        data.playerLinks && typeof data.playerLinks === 'object' ? data.playerLinks : {},
    };
  } catch {
    return { lobbies: {}, playerLinks: {} };
  }
}

export async function linkTelegramUserToPlayer(params: {
  tgUserKey: string;
  playerId: string;
  nickname: string;
  role: LobbyRole;
  tgName: string;
}): Promise<TelegramNotifyResult> {
  const user = auth.currentUser;
  if (!user) {
    return { ok: false, message: 'Войдите через Google' };
  }
  try {
    const idToken = await user.getIdToken();
    const resp = await fetch('/api/telegram/link-player', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify(params),
    });
    const data = (await resp.json()) as TelegramNotifyResult;
    if (!resp.ok) {
      return { ok: false, message: data.message || 'Не удалось привязать аккаунт' };
    }
    return { ok: true };
  } catch {
    return { ok: false, message: 'Сервер недоступен' };
  }
}

export interface TelegramAuthCodeResult {
  ok: boolean;
  code?: string;
  command?: string;
  botUsername?: string;
  deepLink?: string;
  message?: string;
}

export async function createTelegramAuthCode(params: {
  playerId: string;
  nickname: string;
  role: LobbyRole;
}): Promise<TelegramAuthCodeResult> {
  const user = auth.currentUser;
  if (!user) {
    return { ok: false, message: 'Войдите через Google' };
  }
  try {
    const idToken = await user.getIdToken();
    const resp = await fetch('/api/telegram/auth-code', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify(params),
    });
    const data = (await resp.json()) as TelegramAuthCodeResult;
    if (!resp.ok || !data.ok) {
      return { ok: false, message: data.message || 'Не удалось создать ссылку' };
    }
    return data;
  } catch {
    return { ok: false, message: 'Сервер недоступен' };
  }
}

export interface TelegramLoginSessionResult {
  ok: boolean;
  sessionToken?: string;
  command?: string;
  botUsername?: string;
  deepLink?: string;
  expiresAt?: number;
  message?: string;
}

export interface TelegramLoginPollResult {
  ok: boolean;
  status: 'pending' | 'awaiting_role' | 'linked' | 'expired';
  profile?: TelegramPlayerLink;
}

export async function createTelegramLoginSession(): Promise<TelegramLoginSessionResult> {
  try {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    const user = auth.currentUser;
    if (user) {
      try {
        headers.Authorization = `Bearer ${await user.getIdToken()}`;
      } catch {
        // proceed without Google token
      }
    }
    const resp = await fetch('/api/telegram/session', {
      method: 'POST',
      headers,
      cache: 'no-store',
    });
    const data = (await resp.json()) as TelegramLoginSessionResult;
    if (!resp.ok || !data.ok) {
      return { ok: false, message: data.message || 'Не удалось создать ссылку для входа' };
    }
    return data;
  } catch {
    return { ok: false, message: 'Сервер недоступен' };
  }
}

export async function pollTelegramLoginSession(
  sessionToken: string
): Promise<TelegramLoginPollResult> {
  try {
    const resp = await fetch(
      `/api/telegram/session?token=${encodeURIComponent(sessionToken)}`,
      { cache: 'no-store' }
    );
    if (!resp.ok) return { ok: false, status: 'expired' };
    return (await resp.json()) as TelegramLoginPollResult;
  } catch {
    return { ok: false, status: 'pending' };
  }
}

export interface VerifyTelegramSessionResult {
  state: 'valid' | 'invalid' | 'unknown';
  profile?: TelegramPlayerLink;
}

export async function verifyTelegramSession(
  sessionToken: string
): Promise<VerifyTelegramSessionResult> {
  try {
    const resp = await fetch('/api/telegram/me', {
      headers: { 'X-Telegram-Session': sessionToken },
      cache: 'no-store',
    });
    if (!resp.ok) return { state: 'unknown' };
    const data = (await resp.json()) as {
      ok?: boolean;
      valid?: boolean;
      profile?: TelegramPlayerLink;
    };
    if (!data.ok) return { state: 'unknown' };
    if (data.valid && data.profile) {
      return { state: 'valid', profile: data.profile };
    }
    return { state: 'invalid' };
  } catch {
    return { state: 'unknown' };
  }
}

export async function revokeTelegramSession(sessionToken: string): Promise<void> {
  try {
    await fetch('/api/telegram/logout', {
      method: 'POST',
      headers: { 'X-Telegram-Session': sessionToken },
    });
  } catch {
    // ignore network failures during logout
  }
}

export interface ServerPlayerTiers extends TierListMap {
  featured?: string[];
  updatedAt: string;
}

export async function fetchServerPlayerTiers(): Promise<Record<string, ServerPlayerTiers>> {
  try {
    const resp = await fetch('/api/players/tiers', { cache: 'no-store' });
    if (!resp.ok) return {};
    const data = (await resp.json()) as {
      pools?: Record<string, Record<string, unknown>>;
      tiers?: Record<string, Record<string, unknown>>;
    };
    const raw =
      data.pools && typeof data.pools === 'object'
        ? data.pools
        : data.tiers && typeof data.tiers === 'object'
          ? data.tiers
          : {};
    const out: Record<string, ServerPlayerTiers> = {};
    for (const [pid, val] of Object.entries(raw)) {
      if (!val || typeof val !== 'object') continue;
      out[pid] = {
        ...normalizePoolMap(val, MAX_POOL_CATEGORY_SIZE),
        ...(Array.isArray(val.featured)
          ? { featured: normalizeFeaturedChampions(val.featured) }
          : {}),
        updatedAt: typeof val.updatedAt === 'string' ? val.updatedAt : new Date().toISOString(),
      };
    }
    return out;
  } catch {
    return {};
  }
}

export async function fetchTeamDrafts(
  tgSessionToken?: string | null
): Promise<DraftPreset[] | null> {
  try {
    const headers: Record<string, string> = {};
    if (tgSessionToken) {
      headers['X-Telegram-Session'] = tgSessionToken;
    }
    const user = auth.currentUser;
    if (user) {
      try {
        headers.Authorization = `Bearer ${await user.getIdToken()}`;
      } catch {
        // fallback to Telegram session token
      }
    }
    if (!headers['X-Telegram-Session'] && !headers.Authorization) return null;
    const resp = await fetch('/api/team/drafts', { headers, cache: 'no-store' });
    if (!resp.ok) return null;
    const data = (await resp.json()) as { ok?: boolean; drafts?: DraftPreset[] };
    if (!data.ok || !Array.isArray(data.drafts)) return null;
    return data.drafts;
  } catch {
    return null;
  }
}

export async function saveTeamDraft(
  draft: DraftPreset,
  tgSessionToken?: string | null
): Promise<{ ok: boolean; draft?: DraftPreset; status?: number; message?: string }> {
  try {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (tgSessionToken) {
      headers['X-Telegram-Session'] = tgSessionToken;
    }
    const user = auth.currentUser;
    if (user) {
      try {
        headers.Authorization = `Bearer ${await user.getIdToken()}`;
      } catch {
        // fallback to Telegram session token
      }
    }
    const resp = await fetch('/api/team/drafts', {
      method: 'POST',
      headers,
      body: JSON.stringify({ draft }),
    });
    const data = (await resp.json().catch(() => ({}))) as {
      ok?: boolean;
      draft?: DraftPreset;
      message?: string;
    };
    if (!resp.ok || !data.ok) {
      return { ok: false, status: resp.status, message: data.message || 'Не удалось сохранить драфт' };
    }
    return { ok: true, draft: data.draft, status: resp.status };
  } catch {
    return { ok: false, message: 'Сервер недоступен' };
  }
}

export async function deleteTeamDraft(
  id: string,
  tgSessionToken?: string | null
): Promise<boolean> {
  try {
    const headers: Record<string, string> = {};
    if (tgSessionToken) {
      headers['X-Telegram-Session'] = tgSessionToken;
    }
    const user = auth.currentUser;
    if (user) {
      try {
        headers.Authorization = `Bearer ${await user.getIdToken()}`;
      } catch {
        // fallback to Telegram session token
      }
    }
    const resp = await fetch(`/api/team/drafts/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers,
    });
    return resp.ok;
  } catch {
    return false;
  }
}

export async function fetchMatchResults(): Promise<MatchResultRecord[] | null> {
  try {
    const resp = await fetch('/api/matches', { cache: 'no-store' });
    if (!resp.ok) return null;
    const data = (await resp.json()) as { ok?: boolean; matches?: MatchResultRecord[] };
    if (!data.ok || !Array.isArray(data.matches)) return null;
    return data.matches;
  } catch {
    return null;
  }
}

export async function saveMatchResultApi(
  match: MatchResultRecord,
  options?: { sendCardToTelegram?: boolean }
): Promise<{
  ok: boolean;
  match?: MatchResultRecord;
  message?: string;
  cardSent?: boolean;
  cardMessage?: string;
}> {
  const user = auth.currentUser;
  if (!user) {
    return { ok: false, message: 'Войдите через Google как администратор' };
  }
  try {
    const idToken = await user.getIdToken();
    const resp = await fetch('/api/matches', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({
        match,
        ...(options?.sendCardToTelegram ? { sendCardToTelegram: true } : {}),
      }),
    });
    const data = (await resp.json().catch(() => ({}))) as {
      ok?: boolean;
      match?: MatchResultRecord;
      message?: string;
      cardSent?: boolean;
      cardMessage?: string;
    };
    if (!resp.ok || !data.ok) {
      return { ok: false, message: data.message || 'Не удалось сохранить матч' };
    }
    return {
      ok: true,
      match: data.match,
      cardSent: data.cardSent,
      cardMessage: data.cardMessage,
    };
  } catch {
    return { ok: false, message: 'Сервер недоступен' };
  }
}

export async function downloadMatchCardPng(
  matchId: string,
  opponent?: string
): Promise<{ ok: boolean; message?: string }> {
  try {
    const resp = await fetch(`/api/matches/${encodeURIComponent(matchId)}/card`, {
      cache: 'no-store',
    });
    if (!resp.ok) {
      const data = (await resp.json().catch(() => ({}))) as { message?: string };
      return { ok: false, message: data.message || 'Не удалось сформировать PNG' };
    }
    const blob = await resp.blob();
    const url = URL.createObjectURL(blob);
    const slug =
      (opponent || 'match')
        .toLowerCase()
        .replace(/[^a-z0-9а-яё]+/gi, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 32) || 'match';
    const link = document.createElement('a');
    link.href = url;
    link.download = `iron-mantis-${slug}.png`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1500);
    return { ok: true };
  } catch {
    return { ok: false, message: 'Сервер недоступен' };
  }
}

export async function sendMatchCardApi(
  matchId: string
): Promise<{ ok: boolean; message?: string }> {
  const user = auth.currentUser;
  if (!user) {
    return { ok: false, message: 'Войдите через Google как администратор' };
  }
  try {
    const idToken = await user.getIdToken();
    const resp = await fetch(`/api/matches/${encodeURIComponent(matchId)}/send-card`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${idToken}` },
    });
    const data = (await resp.json().catch(() => ({}))) as { ok?: boolean; message?: string };
    if (!resp.ok || !data.ok) {
      return { ok: false, message: data.message || 'Не удалось отправить карточку в Telegram' };
    }
    return { ok: true, message: data.message || 'Карточка матча отправлена в чат команды' };
  } catch {
    return { ok: false, message: 'Сервер недоступен' };
  }
}

export async function deleteMatchResultApi(
  id: string
): Promise<{ ok: boolean; message?: string }> {
  const user = auth.currentUser;
  if (!user) {
    return { ok: false, message: 'Войдите через Google как администратор' };
  }
  try {
    const idToken = await user.getIdToken();
    const resp = await fetch(`/api/matches/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${idToken}` },
    });
    const data = (await resp.json().catch(() => ({}))) as { ok?: boolean; message?: string };
    if (!resp.ok || !data.ok) {
      return { ok: false, message: data.message || 'Не удалось удалить матч' };
    }
    return { ok: true };
  } catch {
    return { ok: false, message: 'Сервер недоступен' };
  }
}

export async function fetchServerSchedule(): Promise<EventInfo | null> {
  try {
    const resp = await fetch('/api/schedule', { cache: 'no-store' });
    if (!resp.ok) return null;
    const data = (await resp.json()) as { ok?: boolean; event?: EventInfo | null };
    return data.ok && data.event ? data.event : null;
  } catch {
    return null;
  }
}

export async function saveServerSchedule(
  event: EventInfo
): Promise<{ ok: boolean; notifiedCount?: number; message?: string }> {
  const user = auth.currentUser;
  if (!user) return { ok: false, message: 'Требуется вход администратора' };
  try {
    const idToken = await user.getIdToken();
    const resp = await fetch('/api/schedule', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({ event }),
    });
    const data = (await resp.json().catch(() => ({}))) as {
      ok?: boolean;
      notifiedCount?: number;
      message?: string;
    };
    if (!resp.ok || !data.ok) {
      return { ok: false, message: data.message || 'Не удалось сохранить расписание' };
    }
    return { ok: true, notifiedCount: data.notifiedCount };
  } catch {
    return { ok: false, message: 'Сервер недоступен' };
  }
}

export async function fetchServerMeta(): Promise<MetaListData | null> {
  try {
    const resp = await fetch('/api/meta', { cache: 'no-store' });
    if (!resp.ok) return null;
    const data = (await resp.json()) as { ok?: boolean; meta?: unknown };
    if (!data.ok || !data.meta || typeof data.meta !== 'object') return null;
    const obj = data.meta as Record<string, unknown>;
    const srcCategories =
      obj.categories && typeof obj.categories === 'object' ? obj.categories : obj;
    return {
      patch: typeof obj.patch === 'string' ? obj.patch.slice(0, 24) : '',
      categories: normalizeMetaMap(srcCategories, MAX_META_CATEGORY_SIZE),
      updatedAt: typeof obj.updatedAt === 'string' ? obj.updatedAt : undefined,
    };
  } catch {
    return null;
  }
}

export async function saveServerMeta(
  meta: MetaListData
): Promise<{ ok: boolean; meta?: MetaListData; message?: string }> {
  const user = auth.currentUser;
  if (!user) return { ok: false, message: 'Требуется вход администратора' };
  try {
    const idToken = await user.getIdToken();
    const resp = await fetch('/api/meta', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({ meta }),
    });
    const data = (await resp.json().catch(() => ({}))) as {
      ok?: boolean;
      meta?: MetaListData;
      message?: string;
    };
    if (!resp.ok || !data.ok) {
      return { ok: false, message: data.message || 'Не удалось сохранить мету на сервере' };
    }
    return { ok: true, meta: data.meta };
  } catch {
    return { ok: false, message: 'Сервер недоступен' };
  }
}

export async function downloadMetaCardPng(
  patch?: string
): Promise<{ ok: boolean; message?: string }> {
  try {
    const resp = await fetch('/api/meta/card', { cache: 'no-store' });
    if (!resp.ok) {
      const data = (await resp.json().catch(() => ({}))) as { message?: string };
      return { ok: false, message: data.message || 'Не удалось сформировать PNG-карточку меты' };
    }
    const blob = await resp.blob();
    const url = URL.createObjectURL(blob);
    const slug = (patch || '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 20);
    const link = document.createElement('a');
    link.href = url;
    link.download = slug ? `iron-mantis-meta-${slug}.png` : 'iron-mantis-meta.png';
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1500);
    return { ok: true };
  } catch {
    return { ok: false, message: 'Сервер недоступен' };
  }
}

export async function sendMetaCardApi(): Promise<{ ok: boolean; message?: string }> {
  const user = auth.currentUser;
  if (!user) {
    return { ok: false, message: 'Войдите через Google как администратор' };
  }
  try {
    const idToken = await user.getIdToken();
    const resp = await fetch('/api/meta/send-card', {
      method: 'POST',
      headers: { Authorization: `Bearer ${idToken}` },
    });
    const data = (await resp.json().catch(() => ({}))) as { ok?: boolean; message?: string };
    if (!resp.ok || !data.ok) {
      return { ok: false, message: data.message || 'Не удалось отправить карточку меты в Telegram' };
    }
    return { ok: true, message: data.message || 'Карточка меты отправлена в чат команды' };
  } catch {
    return { ok: false, message: 'Сервер недоступен' };
  }
}

export async function saveServerPlayerTiers(
  playerId: string,
  pool: TierListMap,
  tgSessionToken?: string | null,
  featured?: string[]
): Promise<TelegramNotifyResult> {
  try {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (tgSessionToken) {
      headers['X-Telegram-Session'] = tgSessionToken;
    }
    const user = auth.currentUser;
    if (user) {
      try {
        headers.Authorization = `Bearer ${await user.getIdToken()}`;
      } catch {
        // fallback to Telegram session token if present
      }
    }
    const resp = await fetch(`/api/players/${encodeURIComponent(playerId)}/tiers`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        pool: {
          ...pool,
          ...(featured !== undefined ? { featured: normalizeFeaturedChampions(featured) } : {}),
        },
      }),
    });
    const data = (await resp.json().catch(() => ({}))) as TelegramNotifyResult;
    if (!resp.ok || !data.ok) {
      return {
        ok: false,
        status: resp.status,
        code: data.code,
        message: data.message || 'Не удалось сохранить пул',
      };
    }
    return { ok: true, status: resp.status };
  } catch {
    return { ok: false, message: 'Сервер недоступен' };
  }
}

export async function sendTelegramNotification(
  action: TelegramNotifyAction,
  lobby: MatchLobby,
  rsvp?: { nickname: string; role: LobbyRole; response: LobbyRsvpResponse }
): Promise<TelegramNotifyResult> {
  const user = auth.currentUser;
  if (!user) {
    return { ok: false, message: 'Войдите через Google для отправки уведомлений' };
  }

  try {
    const idToken = await user.getIdToken();
    const resp = await fetch('/api/telegram/notify', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({
        action,
        lobbyId: lobby.id,
        title: lobby.title,
        opponent: lobby.opponent || '',
        format: lobby.format,
        side: lobby.side,
        scheduledAt: lobby.scheduledAt,
        place: lobby.place || '',
        notes: lobby.notes || '',
        ...(rsvp
          ? {
              nickname: rsvp.nickname,
              role: rsvp.role,
              response: rsvp.response,
            }
          : {}),
      }),
    });

    const data = (await resp.json()) as TelegramNotifyResult;
    if (!resp.ok) {
      return {
        ok: false,
        configured: data.configured,
        message: data.message || 'Не удалось отправить уведомление',
      };
    }
    return { ok: true, configured: true, messageId: data.messageId };
  } catch {
    return { ok: false, message: 'Сервер уведомлений недоступен' };
  }
}

export interface ServerRosterPlayer {
  id: string;
  nickname: string;
  role: LobbyRole;
  isSub: boolean;
  isCaptain?: boolean;
  bio?: string;
  joinedAt?: string;
}

export interface ServerFormerPlayer {
  id: string;
  nickname: string;
  role: LobbyRole;
  isSub: boolean;
  isCaptain?: boolean;
  bio?: string;
  joinedAt?: string;
  leftAt: string;
  removedAt: string;
}

export async function fetchServerRoster(): Promise<{
  roster: ServerRosterPlayer[];
  formerPlayers: ServerFormerPlayer[];
  custom: boolean;
} | null> {
  try {
    const resp = await fetch('/api/roster', { cache: 'no-store' });
    if (!resp.ok) return null;
    const data = (await resp.json()) as {
      ok?: boolean;
      roster?: ServerRosterPlayer[];
      formerPlayers?: ServerFormerPlayer[];
      custom?: boolean;
    };
    if (!data?.ok || !Array.isArray(data.roster)) return null;
    return {
      roster: data.roster,
      formerPlayers: Array.isArray(data.formerPlayers) ? data.formerPlayers : [],
      custom: Boolean(data.custom),
    };
  } catch {
    return null;
  }
}

export async function upsertServerRosterPlayer(
  player: ServerRosterPlayer
): Promise<{
  ok: boolean;
  roster?: ServerRosterPlayer[];
  formerPlayers?: ServerFormerPlayer[];
  message?: string;
}> {
  const user = auth.currentUser;
  if (!user) return { ok: false, message: 'Войдите через Google как администратор' };
  try {
    const idToken = await user.getIdToken();
    const resp = await fetch('/api/roster', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify(player),
    });
    const data = (await resp.json().catch(() => null)) as {
      ok?: boolean;
      roster?: ServerRosterPlayer[];
      formerPlayers?: ServerFormerPlayer[];
      message?: string;
    } | null;
    if (!resp.ok || !data?.ok) {
      return { ok: false, message: data?.message || 'Не удалось обновить состав на сервере' };
    }
    return { ok: true, roster: data.roster, formerPlayers: data.formerPlayers };
  } catch {
    return { ok: false, message: 'Сервер бота недоступен' };
  }
}

export async function deleteServerRosterPlayer(
  playerId: string
): Promise<{
  ok: boolean;
  roster?: ServerRosterPlayer[];
  formerPlayers?: ServerFormerPlayer[];
  message?: string;
}> {
  const user = auth.currentUser;
  if (!user) return { ok: false, message: 'Войдите через Google как администратор' };
  try {
    const idToken = await user.getIdToken();
    const resp = await fetch(`/api/roster/${encodeURIComponent(playerId)}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${idToken}` },
    });
    const data = (await resp.json().catch(() => null)) as {
      ok?: boolean;
      roster?: ServerRosterPlayer[];
      formerPlayers?: ServerFormerPlayer[];
      message?: string;
    } | null;
    if (!resp.ok || !data?.ok) {
      return { ok: false, message: data?.message || 'Не удалось удалить игрока на сервере' };
    }
    return { ok: true, roster: data.roster, formerPlayers: data.formerPlayers };
  } catch {
    return { ok: false, message: 'Сервер бота недоступен' };
  }
}

export async function deleteServerFormerPlayer(
  playerId: string
): Promise<{ ok: boolean; formerPlayers?: ServerFormerPlayer[]; message?: string }> {
  const user = auth.currentUser;
  if (!user) return { ok: false, message: 'Войдите через Google как администратор' };
  try {
    const idToken = await user.getIdToken();
    const resp = await fetch(`/api/roster/history/${encodeURIComponent(playerId)}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${idToken}` },
    });
    const data = (await resp.json().catch(() => null)) as {
      ok?: boolean;
      formerPlayers?: ServerFormerPlayer[];
      message?: string;
    } | null;
    if (!resp.ok || !data?.ok) {
      return { ok: false, message: data?.message || 'Не удалось убрать запись из истории' };
    }
    return { ok: true, formerPlayers: data.formerPlayers };
  } catch {
    return { ok: false, message: 'Сервер бота недоступен' };
  }
}

export interface AdminBackupData {
  roster?: ServerRosterPlayer[];
  formerPlayers?: ServerFormerPlayer[];
  playerPools: Record<string, ServerPlayerTiers>;
  /** Legacy field accepted when importing older backup files */
  playerTiers?: Record<string, unknown>;
  matches: Record<string, MatchResultRecord>;
  teamDrafts: Record<string, DraftPreset>;
  scheduleEvent: EventInfo | null;
  metaList?: MetaListData | null;
  lobbies?: Record<string, unknown>;
  tactics?: TacticSetup[];
  playerLinks?: Record<string, TelegramPlayerLink>;
  notifSubscribers?: Record<string, unknown>;
}

export interface AdminBackupPayload {
  format: 'iron-mantis-backup';
  version: number;
  exportedAt: string;
  data: AdminBackupData;
}

export interface AdminBackupCounts {
  roster?: number;
  formerPlayers?: number;
  pools: number;
  matches: number;
  drafts: number;
  schedule: boolean;
  meta?: number;
  lobbies?: number;
  tactics?: number;
  links: number;
}

export async function fetchAdminBackup(): Promise<{
  ok: boolean;
  backup?: AdminBackupPayload;
  message?: string;
}> {
  const user = auth.currentUser;
  if (!user) return { ok: false, message: 'Войдите через Google как администратор' };
  try {
    const idToken = await user.getIdToken();
    const resp = await fetch('/api/admin/backup', {
      headers: { Authorization: `Bearer ${idToken}` },
      cache: 'no-store',
    });
    const data = (await resp.json().catch(() => null)) as
      | (AdminBackupPayload & { ok?: boolean; message?: string })
      | null;
    if (!resp.ok || !data || data.format !== 'iron-mantis-backup') {
      return { ok: false, message: data?.message || 'Не удалось скачать бэкап' };
    }
    return { ok: true, backup: data };
  } catch {
    return { ok: false, message: 'Сервер недоступен' };
  }
}

export async function restoreAdminBackup(
  backup: AdminBackupPayload,
  mode: 'merge' | 'replace'
): Promise<{
  ok: boolean;
  counts?: AdminBackupCounts;
  data?: {
    roster?: ServerRosterPlayer[];
    formerPlayers?: ServerFormerPlayer[];
    playerPools: Record<string, ServerPlayerTiers>;
    matches: MatchResultRecord[];
    teamDrafts: DraftPreset[];
    scheduleEvent: EventInfo | null;
    metaList?: MetaListData | null;
    lobbies?: Record<string, unknown>;
  };
  message?: string;
}> {
  const user = auth.currentUser;
  if (!user) return { ok: false, message: 'Войдите через Google как администратор' };
  try {
    const idToken = await user.getIdToken();
    const resp = await fetch('/api/admin/restore', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({ backup, mode }),
    });
    const data = (await resp.json().catch(() => null)) as {
      ok?: boolean;
      counts?: AdminBackupCounts;
      data?: {
        roster?: ServerRosterPlayer[];
        formerPlayers?: ServerFormerPlayer[];
        playerPools: Record<string, ServerPlayerTiers>;
        matches: MatchResultRecord[];
        teamDrafts: DraftPreset[];
        scheduleEvent: EventInfo | null;
        metaList?: MetaListData | null;
        lobbies?: Record<string, unknown>;
      };
      message?: string;
    } | null;
    if (!resp.ok || !data?.ok) {
      return { ok: false, message: data?.message || 'Не удалось восстановить бэкап' };
    }
    return { ok: true, counts: data.counts, data: data.data };
  } catch {
    return { ok: false, message: 'Сервер недоступен' };
  }
}
