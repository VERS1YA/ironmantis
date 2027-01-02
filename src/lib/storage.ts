import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  where,
} from 'firebase/firestore';
import { db, handleFirestoreError, isFirestoreOfflineError, OperationType } from './firebase';
import { DEFAULT_DRAFTS, DEFAULT_EVENT, DEFAULT_MATCH, DEFAULT_PLAYERS } from '../data/defaults';
import {
  MAX_FEATURED_CHAMPIONS,
  MAX_META_CATEGORY_SIZE,
  MAX_POOL_CATEGORY_SIZE,
  createEmptyMetaMap,
  normalizeFeaturedChampions,
  normalizeMetaMap,
  normalizePoolMap,
  type DraftPreset,
  type EventCategory,
  type EventInfo,
  type LobbyRole,
  type LobbyRsvp,
  type LobbyRsvpResponse,
  type LobbySide,
  type LobbyStatus,
  type MatchInfo,
  type MatchLobby,
  type MetaListData,
  type PlayerProfile,
  type TacticSetup,
} from '../types';

const LS_KEYS = {
  event: 'im_event_v1',
  match: 'im_match_v1',
  players: 'im_players_v1',
  drafts: 'im_drafts_v1',
  tactics: 'im_tactics_v1',
  lobbies: 'im_lobbies_v1',
  meta: 'im_meta_v1',
};

function readLS<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeLS<T>(key: string, value: T): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore storage quota failures
  }
}

function toIsoString(val: unknown): string {
  if (val instanceof Timestamp) return val.toDate().toISOString();
  if (typeof val === 'string') return val;
  return new Date().toISOString();
}

function toOptionalIsoString(val: unknown): string | undefined {
  if (val instanceof Timestamp) return val.toDate().toISOString();
  if (typeof val === 'string' && !Number.isNaN(new Date(val).getTime())) return val;
  return undefined;
}

function sanitizeArray(arr: string[], maxLen: number): string[] {
  return arr.slice(0, maxLen).map((s) => (typeof s === 'string' ? s.slice(0, 64) : ''));
}

function normalizePlayer(p: PlayerProfile): PlayerProfile {
  const normalizedTiers = normalizePoolMap(p.tiers, MAX_POOL_CATEGORY_SIZE);
  const featured = Array.isArray(p.featured) ? normalizeFeaturedChampions(p.featured) : undefined;
  const base: PlayerProfile = {
    ...p,
    tiers: normalizedTiers,
    ...(featured !== undefined ? { featured } : {}),
  };
  if (base.id === 'turbopudge2007') {
    return {
      ...base,
      nickname: 'TurboPudge2007',
      isCaptain: base.isCaptain ?? true,
    };
  }
  if (base.id === 'brasl' && base.role === 'sub') {
    return {
      ...base,
      role: 'mid',
    };
  }
  return base;
}

const ROLE_SORT_ORDER: Record<string, number> = {
  top: 0,
  jungle: 1,
  mid: 2,
  adc: 3,
  sup: 4,
  sub: 5,
};

function sortRosterPlayers(list: PlayerProfile[]): PlayerProfile[] {
  const defaultOrder = DEFAULT_PLAYERS.map((p) => p.id);
  const seen = new Set<string>();
  const normalized: PlayerProfile[] = [];
  for (const raw of list) {
    const p = normalizePlayer(raw);
    if (!p.id || seen.has(p.id)) continue;
    seen.add(p.id);
    normalized.push(p);
  }
  normalized.sort((a, b) => {
    if (Boolean(a.isSub) !== Boolean(b.isSub)) return a.isSub ? 1 : -1;
    const ra = ROLE_SORT_ORDER[a.role] ?? 9;
    const rb = ROLE_SORT_ORDER[b.role] ?? 9;
    if (ra !== rb) return ra - rb;
    const ia = defaultOrder.indexOf(a.id);
    const ib = defaultOrder.indexOf(b.id);
    if (ia !== -1 && ib !== -1) return ia - ib;
    if (ia !== -1) return -1;
    if (ib !== -1) return 1;
    return a.nickname.localeCompare(b.nickname, 'ru');
  });
  return normalized;
}

export const localStore = {
  getEvent: (): EventInfo => readLS(LS_KEYS.event, DEFAULT_EVENT),
  setEvent: (event: EventInfo) => writeLS(LS_KEYS.event, event),
  getMatch: (): MatchInfo => readLS(LS_KEYS.match, DEFAULT_MATCH),
  setMatch: (match: MatchInfo) => writeLS(LS_KEYS.match, match),
  getPlayers: (): PlayerProfile[] => {
    const saved = readLS<PlayerProfile[]>(LS_KEYS.players, DEFAULT_PLAYERS);
    return sortRosterPlayers(Array.isArray(saved) && saved.length > 0 ? saved : DEFAULT_PLAYERS);
  },
  setPlayers: (players: PlayerProfile[]) => writeLS(LS_KEYS.players, players),
  getDrafts: (): DraftPreset[] => readLS(LS_KEYS.drafts, DEFAULT_DRAFTS),
  setDrafts: (drafts: DraftPreset[]) => writeLS(LS_KEYS.drafts, drafts),
  getTactics: (): TacticSetup[] => readLS(LS_KEYS.tactics, []),
  setTactics: (tactics: TacticSetup[]) => writeLS(LS_KEYS.tactics, tactics),
  getLobbies: (): MatchLobby[] => readLS(LS_KEYS.lobbies, []),
  setLobbies: (lobbies: MatchLobby[]) => writeLS(LS_KEYS.lobbies, lobbies),
  getMeta: (): MetaListData => {
    const saved = readLS<Partial<MetaListData> | null>(LS_KEYS.meta, null);
    if (!saved || typeof saved !== 'object') {
      return { patch: '', categories: createEmptyMetaMap() };
    }
    return {
      patch: typeof saved.patch === 'string' ? saved.patch.slice(0, 24) : '',
      categories: normalizeMetaMap(saved.categories, MAX_META_CATEGORY_SIZE),
      ...(typeof saved.updatedAt === 'string' ? { updatedAt: saved.updatedAt } : {}),
    };
  },
  setMeta: (meta: MetaListData) => writeLS(LS_KEYS.meta, meta),
};

const VALID_EVENT_CATEGORIES: EventCategory[] = [
  'rank',
  'tournament',
  'scrim',
  'match',
  'training',
  'meeting',
  'other',
];

// Public shared upcoming event (writable only by verified admin in firestore.rules)
export async function fetchSharedEvent(): Promise<EventInfo | null> {
  const path = 'events';
  try {
    const q = query(collection(db, path), where('isPublic', '==', true), limit(1));
    const snap = await getDocs(q);
    if (snap.empty) return null;
    const d = snap.docs[0].data();
    const rawCat = d.category as EventCategory;
    const category = VALID_EVENT_CATEGORIES.includes(rawCat) ? rawCat : 'scrim';
    const opponent = d.opponent
      ? String(d.opponent)
      : (category === 'scrim' || category === 'tournament') && d.place
      ? String(d.place)
      : '';
    return {
      title: String(d.title || DEFAULT_EVENT.title),
      category,
      scheduledAt: String(d.scheduledAt || DEFAULT_EVENT.scheduledAt),
      opponent,
      place: d.place ? String(d.place) : '',
      details: d.details ? String(d.details) : '',
      updatedAt: toOptionalIsoString(d.updatedAt),
    };
  } catch (error) {
    console.warn(`Could not load shared event (${path}):`, error);
    return null;
  }
}

export async function saveSharedEventToCloud(uid: string, event: EventInfo): Promise<void> {
  const path = 'events/next';
  try {
    // Firestore rules accept ['match', 'scrim', 'tournament', 'training', 'meeting', 'other']
    // and fields ['ownerId', 'title', 'category', 'scheduledAt', 'place', 'details', 'isPublic', 'updatedAt'].
    // Map 'rank' -> 'other' and store opponent in 'place' for backward-compatible cloud backup;
    // full payload (rank + opponent) is stored in server Redis via /api/schedule.
    const firestoreCategory =
      event.category === 'tournament' || event.category === 'scrim' ? event.category : 'other';
    const opponent =
      event.category === 'scrim' || event.category === 'tournament'
        ? (event.opponent || '').trim().slice(0, 80)
        : '';
    await setDoc(doc(db, 'events', 'next'), {
      ownerId: uid,
      title: event.title.trim().slice(0, 100) || 'Событие',
      category: firestoreCategory,
      scheduledAt: event.scheduledAt.slice(0, 40),
      place: opponent,
      details: (event.details || '').trim().slice(0, 300),
      isPublic: true,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

// Public shared roster (writable only by verified admin in firestore.rules)
export async function fetchSharedPlayers(): Promise<PlayerProfile[] | null> {
  const playersPath = 'players';
  try {
    const q = query(collection(db, playersPath), where('isPublic', '==', true), limit(30));
    const snap = await getDocs(q);
    if (snap.empty) return null;

    const joinedAtRe = /^\d{4}-\d{2}-\d{2}$/;
    const loaded: PlayerProfile[] = snap.docs.map((docSnap) => {
      const d = docSnap.data();
      const rawJoinedAt = typeof d.joinedAt === 'string' && joinedAtRe.test(d.joinedAt) ? d.joinedAt : undefined;
      return normalizePlayer({
        id: docSnap.id,
        nickname: String(d.nickname || docSnap.id),
        role: d.role,
        isSub: Boolean(d.isSub),
        isCaptain: typeof d.isCaptain === 'boolean' ? d.isCaptain : undefined,
        bio: String(d.bio || ''),
        joinedAt: rawJoinedAt,
        tiers:
          Array.isArray(d.poolConfident) ||
          Array.isArray(d.poolStable) ||
          Array.isArray(d.poolSituational)
            ? normalizePoolMap(
                {
                  confident: d.poolConfident,
                  stable: d.poolStable,
                  situational: d.poolSituational,
                },
                MAX_POOL_CATEGORY_SIZE
              )
            : normalizePoolMap(
                {
                  S: d.tierS,
                  A: d.tierA,
                  B: d.tierB,
                  C: d.tierC,
                  D: d.tierD,
                },
                MAX_POOL_CATEGORY_SIZE
              ),
        ...(Array.isArray(d.featuredChampions)
          ? { featured: normalizeFeaturedChampions(d.featuredChampions) }
          : {}),
        updatedAt: toOptionalIsoString(d.updatedAt),
      });
    });

    return sortRosterPlayers(loaded);
  } catch (error) {
    console.warn('Could not load shared players:', error);
    return null;
  }
}

export async function saveSharedPlayerToCloud(uid: string, player: PlayerProfile): Promise<void> {
  const path = `players/${player.id}`;
  const validJoinedAt =
    typeof player.joinedAt === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(player.joinedAt)
      ? player.joinedAt
      : undefined;
  try {
    await setDoc(doc(db, 'players', player.id), {
      ownerId: uid,
      id: player.id,
      nickname: player.nickname.slice(0, 40),
      role: player.role,
      isSub: player.isSub,
      isCaptain: Boolean(player.isCaptain),
      isPublic: true,
      bio: (player.bio || '').slice(0, 300),
      ...(validJoinedAt ? { joinedAt: validJoinedAt } : {}),
      poolConfident: sanitizeArray(player.tiers.confident, MAX_POOL_CATEGORY_SIZE),
      poolStable: sanitizeArray(player.tiers.stable, MAX_POOL_CATEGORY_SIZE),
      poolSituational: sanitizeArray(player.tiers.situational, MAX_POOL_CATEGORY_SIZE),
      featuredChampions: sanitizeArray(
        normalizeFeaturedChampions(player.featured),
        MAX_FEATURED_CHAMPIONS
      ),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteSharedPlayerFromCloud(playerId: string): Promise<void> {
  const path = `players/${playerId}`;
  try {
    await deleteDoc(doc(db, 'players', playerId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// User-scoped workspace (matches, drafts, tactics)
export async function fetchUserWorkspace(uid: string): Promise<{
  match: MatchInfo | null;
  drafts: DraftPreset[] | null;
  tactics: TacticSetup[] | null;
}> {
  let match: MatchInfo | null = null;
  let drafts: DraftPreset[] | null = null;
  let tactics: TacticSetup[] | null = null;

  const matchPath = `users/${uid}/matches`;
  try {
    const matchSnap = await getDoc(doc(db, matchPath, 'next'));
    if (matchSnap.exists()) {
      const d = matchSnap.data();
      match = {
        opponent: String(d.opponent || DEFAULT_MATCH.opponent),
        opponentTag: String(d.opponentTag || DEFAULT_MATCH.opponentTag),
        tournament: String(d.tournament || DEFAULT_MATCH.tournament),
        stage: String(d.stage || ''),
        scheduledAt: String(d.scheduledAt || DEFAULT_MATCH.scheduledAt),
        format: (d.format as MatchInfo['format']) || 'BO3',
        side: d.side === 'red' ? 'red' : 'blue',
        patch: String(d.patch || ''),
        notes: String(d.notes || ''),
        updatedAt: toIsoString(d.updatedAt),
      };
    }
  } catch (error) {
    if (!isFirestoreOfflineError(error)) {
      handleFirestoreError(error, OperationType.GET, `${matchPath}/next`);
    }
  }

  const draftsPath = `users/${uid}/drafts`;
  try {
    const q = query(collection(db, draftsPath), where('ownerId', '==', uid), limit(50));
    const snap = await getDocs(q);
    if (!snap.empty) {
      drafts = snap.docs
        .map((docSnap) => {
          const d = docSnap.data();
          return {
            id: docSnap.id,
            name: String(d.name || 'Без названия'),
            note: String(d.note || ''),
            ourSide: (d.ourSide === 'red' ? 'red' : 'blue') as 'blue' | 'red',
            blueBans: Array.isArray(d.blueBans) ? d.blueBans.map(String) : ['', '', '', '', ''],
            redBans: Array.isArray(d.redBans) ? d.redBans.map(String) : ['', '', '', '', ''],
            bluePicks: Array.isArray(d.bluePicks) ? d.bluePicks.map(String) : ['', '', '', '', ''],
            redPicks: Array.isArray(d.redPicks) ? d.redPicks.map(String) : ['', '', '', '', ''],
            ourLineup: Array.isArray(d.ourLineup)
              ? d.ourLineup.map(String)
              : DEFAULT_PLAYERS.slice(0, 5).map((p) => p.id),
            createdAt: toIsoString(d.createdAt),
            updatedAt: toIsoString(d.updatedAt),
          };
        })
        .sort((a, b) => (b.updatedAt > a.updatedAt ? 1 : -1));
    }
  } catch (error) {
    if (!isFirestoreOfflineError(error)) {
      handleFirestoreError(error, OperationType.LIST, draftsPath);
    }
  }

  const tacticsPath = `users/${uid}/tactics`;
  try {
    const q = query(collection(db, tacticsPath), where('ownerId', '==', uid), limit(30));
    const snap = await getDocs(q);
    if (!snap.empty) {
      tactics = snap.docs
        .map((docSnap) => {
          const d = docSnap.data();
          return {
            id: docSnap.id,
            name: String(d.name || 'Схема'),
            draftName: String(d.draftName || ''),
            tokens: Array.isArray(d.tokens) ? d.tokens : [],
            destroyedTowers: Array.isArray(d.destroyedTowers) ? d.destroyedTowers.map(String) : [],
            notes: String(d.notes || ''),
            updatedAt: toIsoString(d.updatedAt),
          };
        })
        .sort((a, b) => (b.updatedAt > a.updatedAt ? 1 : -1));
    }
  } catch (error) {
    if (!isFirestoreOfflineError(error)) {
      handleFirestoreError(error, OperationType.LIST, tacticsPath);
    }
  }

  return { match, drafts, tactics };
}

export async function saveMatchToCloud(uid: string, match: MatchInfo): Promise<void> {
  const path = `users/${uid}/matches/next`;
  try {
    await setDoc(doc(db, 'users', uid, 'matches', 'next'), {
      ownerId: uid,
      opponent: match.opponent.trim().slice(0, 80) || 'Соперник',
      opponentTag: match.opponentTag.trim().slice(0, 10) || 'OPP',
      tournament: match.tournament.trim().slice(0, 100) || 'Турнир',
      stage: (match.stage || '').trim().slice(0, 60),
      scheduledAt: match.scheduledAt.slice(0, 40),
      format: match.format,
      side: match.side,
      patch: (match.patch || '').trim().slice(0, 24),
      notes: (match.notes || '').trim().slice(0, 600),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function saveDraftToCloud(uid: string, draft: DraftPreset, isNew: boolean): Promise<void> {
  const path = `users/${uid}/drafts/${draft.id}`;
  try {
    const base = {
      ownerId: uid,
      name: draft.name.trim().slice(0, 80) || 'Без названия',
      note: (draft.note || '').trim().slice(0, 400),
      ourSide: draft.ourSide,
      blueBans: sanitizeArray(draft.blueBans, 5),
      redBans: sanitizeArray(draft.redBans, 5),
      bluePicks: sanitizeArray(draft.bluePicks, 5),
      redPicks: sanitizeArray(draft.redPicks, 5),
      ourLineup: sanitizeArray(draft.ourLineup, 5),
      updatedAt: serverTimestamp(),
    };
    if (isNew) {
      await setDoc(doc(db, 'users', uid, 'drafts', draft.id), {
        ...base,
        createdAt: serverTimestamp(),
      });
    } else {
      await setDoc(doc(db, 'users', uid, 'drafts', draft.id), base, { merge: true });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteDraftFromCloud(uid: string, draftId: string): Promise<void> {
  const path = `users/${uid}/drafts/${draftId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'drafts', draftId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveTacticToCloud(uid: string, tactic: TacticSetup): Promise<void> {
  const path = `users/${uid}/tactics/${tactic.id}`;
  try {
    await setDoc(doc(db, 'users', uid, 'tactics', tactic.id), {
      ownerId: uid,
      name: tactic.name.trim().slice(0, 80) || 'Схема',
      draftName: (tactic.draftName || '').slice(0, 80),
      tokens: tactic.tokens.slice(0, 50),
      destroyedTowers: sanitizeArray(tactic.destroyedTowers, 24),
      notes: (tactic.notes || '').slice(0, 400),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteTacticFromCloud(uid: string, tacticId: string): Promise<void> {
  const path = `users/${uid}/tactics/${tacticId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'tactics', tacticId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

const VALID_LOBBY_FORMATS: MatchLobby['format'][] = ['BO1', 'BO3', 'BO5', 'BO7'];
const VALID_LOBBY_SIDES: LobbySide[] = ['blue', 'red', 'any'];
const VALID_LOBBY_STATUSES: LobbyStatus[] = ['scheduled', 'ready', 'cancelled', 'finished'];
const VALID_LOBBY_ROLES: LobbyRole[] = ['top', 'jungle', 'mid', 'adc', 'sup', 'sub', 'flex'];
const VALID_LOBBY_RESPONSES: LobbyRsvpResponse[] = ['in', 'maybe', 'out'];

export async function fetchLobbyRsvps(lobbyId: string): Promise<LobbyRsvp[]> {
  const path = `lobbies/${lobbyId}/rsvps`;
  try {
    const q = query(
      collection(db, path),
      where('response', 'in', ['in', 'maybe', 'out']),
      limit(25)
    );
    const snap = await getDocs(q);
    return snap.docs.map((docSnap) => {
      const d = docSnap.data();
      const role = VALID_LOBBY_ROLES.includes(d.role as LobbyRole)
        ? (d.role as LobbyRole)
        : 'flex';
      const response = VALID_LOBBY_RESPONSES.includes(d.response as LobbyRsvpResponse)
        ? (d.response as LobbyRsvpResponse)
        : 'maybe';
      return {
        userId: docSnap.id,
        displayName: String(d.displayName || 'Игрок').slice(0, 40),
        role,
        response,
        updatedAt: toIsoString(d.updatedAt),
      };
    });
  } catch (error) {
    console.warn(`Could not load lobby RSVPs (${path}):`, error);
    return [];
  }
}

export async function fetchSharedLobbies(): Promise<MatchLobby[]> {
  const path = 'lobbies';
  try {
    const q = query(collection(db, path), where('isPublic', '==', true), limit(25));
    const snap = await getDocs(q);
    if (snap.empty) return [];

    const base: MatchLobby[] = snap.docs.map((docSnap) => {
      const d = docSnap.data();
      const format = VALID_LOBBY_FORMATS.includes(d.format as MatchLobby['format'])
        ? (d.format as MatchLobby['format'])
        : 'BO3';
      const side = VALID_LOBBY_SIDES.includes(d.side as LobbySide)
        ? (d.side as LobbySide)
        : 'any';
      const status = VALID_LOBBY_STATUSES.includes(d.status as LobbyStatus)
        ? (d.status as LobbyStatus)
        : 'scheduled';
      return {
        id: docSnap.id,
        ownerId: String(d.ownerId || ''),
        title: String(d.title || 'Матч').slice(0, 100),
        opponent: d.opponent ? String(d.opponent).slice(0, 80) : '',
        format,
        side,
        scheduledAt: String(d.scheduledAt || new Date().toISOString()).slice(0, 40),
        place: d.place ? String(d.place).slice(0, 80) : '',
        notes: d.notes ? String(d.notes).slice(0, 300) : '',
        status,
        createdAt: toIsoString(d.createdAt),
        updatedAt: toIsoString(d.updatedAt),
        rsvps: [],
      };
    });

    const withRsvps = await Promise.all(
      base.map(async (lobby) => ({
        ...lobby,
        rsvps: await fetchLobbyRsvps(lobby.id),
      }))
    );

    withRsvps.sort((a, b) => new Date(a.scheduledAt).getTime() - new Date(b.scheduledAt).getTime());
    return withRsvps;
  } catch (error) {
    console.warn('Could not load shared lobbies:', error);
    return [];
  }
}

export async function saveSharedLobbyToCloud(
  uid: string,
  lobby: MatchLobby,
  isNew: boolean
): Promise<void> {
  const path = `lobbies/${lobby.id}`;
  try {
    const payload = {
      ownerId: uid,
      title: lobby.title.trim().slice(0, 100) || 'Матч',
      opponent: (lobby.opponent || '').trim().slice(0, 80),
      format: VALID_LOBBY_FORMATS.includes(lobby.format) ? lobby.format : 'BO3',
      side: VALID_LOBBY_SIDES.includes(lobby.side) ? lobby.side : 'any',
      scheduledAt: lobby.scheduledAt.slice(0, 40),
      place: (lobby.place || '').trim().slice(0, 80),
      notes: (lobby.notes || '').trim().slice(0, 300),
      status: VALID_LOBBY_STATUSES.includes(lobby.status) ? lobby.status : 'scheduled',
      isPublic: true,
      updatedAt: serverTimestamp(),
    };
    if (isNew) {
      await setDoc(doc(db, 'lobbies', lobby.id), {
        ...payload,
        createdAt: serverTimestamp(),
      });
    } else {
      await setDoc(doc(db, 'lobbies', lobby.id), payload, { merge: true });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteSharedLobbyFromCloud(lobbyId: string): Promise<void> {
  const path = `lobbies/${lobbyId}`;
  try {
    await deleteDoc(doc(db, 'lobbies', lobbyId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveLobbyRsvpToCloud(
  lobbyId: string,
  rsvp: LobbyRsvp
): Promise<void> {
  const path = `lobbies/${lobbyId}/rsvps/${rsvp.userId}`;
  try {
    await setDoc(doc(db, 'lobbies', lobbyId, 'rsvps', rsvp.userId), {
      userId: rsvp.userId,
      displayName: rsvp.displayName.trim().slice(0, 40) || 'Игрок',
      role: VALID_LOBBY_ROLES.includes(rsvp.role) ? rsvp.role : 'flex',
      response: VALID_LOBBY_RESPONSES.includes(rsvp.response) ? rsvp.response : 'maybe',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

// Public shared meta tier list (single doc /meta/current, writable strictly by verified admin)
export async function fetchSharedMeta(): Promise<MetaListData | null> {
  const path = 'meta/current';
  try {
    const snap = await getDoc(doc(db, 'meta', 'current'));
    if (!snap.exists()) return null;
    const d = snap.data();
    return {
      patch: typeof d.patch === 'string' ? d.patch.slice(0, 24) : '',
      categories: normalizeMetaMap(
        {
          firstPick: d.firstPick,
          strong: d.strong,
          special: d.special,
          default: d.default,
          otp: d.otp,
          weak: d.weak,
        },
        MAX_META_CATEGORY_SIZE
      ),
      updatedAt: toOptionalIsoString(d.updatedAt),
    };
  } catch (error) {
    const code =
      typeof error === 'object' && error !== null && 'code' in error
        ? String((error as { code?: unknown }).code || '')
        : '';
    if (code === 'permission-denied' || code === 'not-found' || isFirestoreOfflineError(error)) {
      return null;
    }
    console.warn(`Could not load shared meta (${path}):`, error);
    return null;
  }
}

export async function saveSharedMetaToCloud(uid: string, meta: MetaListData): Promise<void> {
  const path = 'meta/current';
  try {
    const patch = (meta.patch || '').trim().slice(0, 24);
    await setDoc(doc(db, 'meta', 'current'), {
      ownerId: uid,
      ...(patch ? { patch } : {}),
      firstPick: sanitizeArray(meta.categories.first_pick, MAX_META_CATEGORY_SIZE),
      strong: sanitizeArray(meta.categories.strong, MAX_META_CATEGORY_SIZE),
      special: sanitizeArray(meta.categories.special, MAX_META_CATEGORY_SIZE),
      default: sanitizeArray(meta.categories.default, MAX_META_CATEGORY_SIZE),
      otp: sanitizeArray(meta.categories.otp, MAX_META_CATEGORY_SIZE),
      weak: sanitizeArray(meta.categories.weak, MAX_META_CATEGORY_SIZE),
      isPublic: true,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}
