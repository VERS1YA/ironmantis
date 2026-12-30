import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  BarChart3,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  Edit3,
  History,
  Loader2,
  Plus,
  RotateCcw,
  Save,
  Send,
  Trash2,
  Trophy,
  X,
} from 'lucide-react';
import { getChampion } from '../data/champions';
import { parseDurationSeconds } from '../lib/stats';
import { downloadMatchCardPng, sendMatchCardApi } from '../lib/telegram';
import type {
  EnemyMatchStat,
  LaneRole,
  MatchGrade,
  MatchMapRecord,
  MatchMedal,
  MatchResultRecord,
  PlayerMatchStat,
  PlayerProfile,
  TeamSide,
} from '../types';
import { LANE_ORDER, ROLE_SHORT } from '../types';
import { ChampionBadge } from './ChampionBadge';
import {
  ChampionPickerModal,
  type PickerAccent,
  type UsedChampionTag,
} from './ChampionPickerModal';
import { ChampionStatsPanel } from './ChampionStatsPanel';
import { PlayerAvatar } from './PlayerAvatar';
import { RoleIcon } from './RoleIcon';
import { TacticalSelect, type TacticalSelectOption } from './TacticalSelect';

interface MatchesViewProps {
  matches: MatchResultRecord[];
  players: PlayerProfile[];
  isAdmin: boolean;
  onSaveMatch: (
    match: MatchResultRecord,
    options?: { sendCardToTelegram?: boolean }
  ) => Promise<{ ok: boolean; message?: string; cardSent?: boolean; cardMessage?: string }>;
  onDeleteMatch: (id: string) => Promise<{ ok: boolean; message?: string }>;
  onOpenPlayer: (id: string) => void;
}

const MATCH_DRAFT_STORAGE_KEY = 'iron_mantis_match_draft_v2';
const LEGACY_DRAFT_STORAGE_KEY = 'iron_mantis_match_draft_v1';

const FORMAT_OPTIONS: { value: 'BO1' | 'BO3' | 'BO5'; label: string }[] = [
  { value: 'BO1', label: 'БО1' },
  { value: 'BO3', label: 'БО3' },
  { value: 'BO5', label: 'БО5' },
];

const FORMAT_LABEL_MAP: Record<string, string> = {
  BO1: 'БО1',
  BO3: 'БО3',
  BO5: 'БО5',
  BO7: 'БО7',
};

function maxMapsForFormat(format: 'BO1' | 'BO3' | 'BO5'): number {
  if (format === 'BO3') return 3;
  if (format === 'BO5') return 5;
  return 1;
}

interface OurRowForm {
  role: LaneRole;
  playerId: string;
  championId: string;
  kills: number;
  deaths: number;
  assists: number;
  gold: number;
  damageDealt: number;
  damageTaken: number;
  turretDamage: number;
  medal: MatchMedal;
  grade: MatchGrade;
}

interface EnemyRowForm {
  role: LaneRole;
  nickname: string;
  championId: string;
  kills: number;
  deaths: number;
  assists: number;
  gold: number;
  damageDealt: number;
  damageTaken: number;
  turretDamage: number;
  medal: MatchMedal;
  grade: MatchGrade;
}

interface MapFormState {
  played: boolean;
  touched: boolean;
  ourSide: TeamSide;
  blueBans: string[]; // length 5
  redBans: string[]; // length 5
  result: 'win' | 'loss';
  duration: string; // MM:SS
  notes: string;
  ourRows: OurRowForm[]; // length 5
  enemyRows: EnemyRowForm[]; // length 5
}

interface MatchFormDraft {
  editingId: string;
  isEdit: boolean;
  tournament: string;
  dateText: string; // DD.MM.YYYY
  format: 'BO1' | 'BO3' | 'BO5';
  opponent: string;
  result: 'win' | 'loss';
  scoreOur: string;
  scoreEnemy: string;
  notes: string;
  maps: MapFormState[];
  activeMapIndex: number;
  savedAt: string;
}

function isoToDateInput(iso?: string): string {
  const d = iso ? new Date(iso) : new Date();
  if (Number.isNaN(d.getTime())) return isoToDateInput(new Date().toISOString());
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yyyy = d.getFullYear();
  return `${dd}.${mm}.${yyyy}`;
}

function parseDateInputToIso(raw: string): string | null {
  const m = raw.trim().match(/^(\d{2})\.(\d{2})\.(\d{4})$/);
  if (!m) return null;
  const day = Number(m[1]);
  const month = Number(m[2]);
  const year = Number(m[3]);
  if (year < 2000 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) return null;
  const d = new Date(year, month - 1, day, 12, 0, 0);
  if (d.getFullYear() !== year || d.getMonth() !== month - 1 || d.getDate() !== day) return null;
  return d.toISOString();
}

function maskDateInput(raw: string): string {
  const digits = raw.replace(/\D/g, '').slice(0, 8);
  if (digits.length <= 2) return digits;
  if (digits.length <= 4) return `${digits.slice(0, 2)}.${digits.slice(2)}`;
  return `${digits.slice(0, 2)}.${digits.slice(2, 4)}.${digits.slice(4)}`;
}

function maskDurationInput(raw: string): string {
  const digits = raw.replace(/\D/g, '').slice(0, 4);
  if (digits.length <= 2) return digits;
  return `${digits.slice(0, 2)}:${digits.slice(2)}`;
}

function defaultPlayerForRole(players: PlayerProfile[], role: LaneRole): string {
  const starter = players.find((p) => !p.isSub && p.role === role);
  if (starter) return starter.id;
  const anyRole = players.find((p) => p.role === role);
  if (anyRole) return anyRole.id;
  return players[0]?.id || '';
}

function createEmptyOurRow(role: LaneRole, playerId: string): OurRowForm {
  return {
    role,
    playerId,
    championId: '',
    kills: 0,
    deaths: 0,
    assists: 0,
    gold: 0,
    damageDealt: 0,
    damageTaken: 0,
    turretDamage: 0,
    medal: 'none',
    grade: 'none',
  };
}

function createEmptyEnemyRow(role: LaneRole): EnemyRowForm {
  return {
    role,
    nickname: '',
    championId: '',
    kills: 0,
    deaths: 0,
    assists: 0,
    gold: 0,
    damageDealt: 0,
    damageTaken: 0,
    turretDamage: 0,
    medal: 'none',
    grade: 'none',
  };
}

function normalizeBans(arr?: string[]): string[] {
  return [0, 1, 2, 3, 4].map((i) => (Array.isArray(arr) && typeof arr[i] === 'string' ? arr[i] : ''));
}

function createEmptyMap(
  players: PlayerProfile[],
  ourSide: TeamSide = 'blue',
  played = true
): MapFormState {
  return {
    played,
    touched: false,
    ourSide,
    blueBans: ['', '', '', '', ''],
    redBans: ['', '', '', '', ''],
    result: 'win',
    duration: '',
    notes: '',
    ourRows: LANE_ORDER.map((role) => createEmptyOurRow(role, defaultPlayerForRole(players, role))),
    enemyRows: LANE_ORDER.map((role) => createEmptyEnemyRow(role)),
  };
}

function hasMapContent(map: MapFormState): boolean {
  if (map.duration.trim()) return true;
  if (map.notes.trim()) return true;
  if (map.blueBans.some(Boolean) || map.redBans.some(Boolean)) return true;
  if (
    map.ourRows.some(
      (r) =>
        Boolean(r.championId) ||
        r.kills > 0 ||
        r.deaths > 0 ||
        r.assists > 0 ||
        r.gold > 0 ||
        r.damageDealt > 0 ||
        r.damageTaken > 0 ||
        r.turretDamage > 0 ||
        r.medal !== 'none' ||
        r.grade !== 'none'
    )
  ) {
    return true;
  }
  if (
    map.enemyRows.some(
      (r) =>
        Boolean(r.nickname.trim()) ||
        Boolean(r.championId) ||
        r.kills > 0 ||
        r.deaths > 0 ||
        r.assists > 0 ||
        r.gold > 0 ||
        r.damageDealt > 0 ||
        r.damageTaken > 0 ||
        r.turretDamage > 0 ||
        r.medal !== 'none' ||
        r.grade !== 'none'
    )
  ) {
    return true;
  }
  return false;
}

function isMapActiveForSeries(map: MapFormState, index: number): boolean {
  if (index === 0) return true;
  return map.played && (map.touched || hasMapContent(map));
}

function computeSeriesScoreFromMaps(maps: MapFormState[]): {
  scoreOur: string;
  scoreEnemy: string;
  result: 'win' | 'loss';
} | null {
  const active = maps.filter((m, idx) => isMapActiveForSeries(m, idx));
  if (active.length === 0) return null;
  const wins = active.filter((m) => m.result === 'win').length;
  const losses = active.length - wins;
  return {
    scoreOur: String(wins),
    scoreEnemy: String(losses),
    result: wins >= losses ? 'win' : 'loss',
  };
}

function createBlankDraft(players: PlayerProfile[]): MatchFormDraft {
  return {
    editingId: `m_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    isEdit: false,
    tournament: '',
    dateText: isoToDateInput(new Date().toISOString()),
    format: 'BO1',
    opponent: '',
    result: 'win',
    scoreOur: '1',
    scoreEnemy: '0',
    notes: '',
    maps: [createEmptyMap(players, 'blue', true)],
    activeMapIndex: 0,
    savedAt: new Date().toISOString(),
  };
}

function buildRowsFromStats(
  players: PlayerProfile[],
  playerStats: PlayerMatchStat[],
  enemyStats: EnemyMatchStat[] | undefined,
  duration?: string
): { ourRows: OurRowForm[]; enemyRows: EnemyRowForm[] } {
  const durMin = parseDurationSeconds(duration) / 60;
  const ourRows: OurRowForm[] = LANE_ORDER.map((role, idx) => {
    const byRole = playerStats.find((s) => s.role === role);
    const byPlayerRole = playerStats.find((s) => {
      const p = players.find((pl) => pl.id === s.playerId);
      return !s.role && p?.role === role;
    });
    const st = byRole || byPlayerRole || playerStats[idx];
    if (!st) return createEmptyOurRow(role, defaultPlayerForRole(players, role));
    return {
      role,
      playerId: st.playerId,
      championId: st.championId || '',
      kills: st.kills || 0,
      deaths: st.deaths || 0,
      assists: st.assists || 0,
      gold: st.gold ?? (durMin > 0 && st.goldPerMin ? Math.round(st.goldPerMin * durMin) : 0),
      damageDealt:
        st.damageDealt ?? (durMin > 0 && st.damagePerMin ? Math.round(st.damagePerMin * durMin) : 0),
      damageTaken:
        st.damageTaken ??
        (durMin > 0 && st.damageTakenPerMin ? Math.round(st.damageTakenPerMin * durMin) : 0),
      turretDamage: st.turretDamage || 0,
      medal: st.medal || 'none',
      grade: st.grade || 'none',
    };
  });

  const enemyRows: EnemyRowForm[] = LANE_ORDER.map((role) => {
    const st = enemyStats?.find((e) => e.role === role);
    if (!st) return createEmptyEnemyRow(role);
    return {
      role,
      nickname: st.nickname || '',
      championId: st.championId || '',
      kills: st.kills || 0,
      deaths: st.deaths || 0,
      assists: st.assists || 0,
      gold: st.gold || 0,
      damageDealt: st.damageDealt || 0,
      damageTaken: st.damageTaken || 0,
      turretDamage: st.turretDamage || 0,
      medal: st.medal || 'none',
      grade: st.grade || 'none',
    };
  });

  return { ourRows, enemyRows };
}

function matchToDraft(match: MatchResultRecord, players: PlayerProfile[]): MatchFormDraft {
  const formatVal: 'BO1' | 'BO3' | 'BO5' =
    match.format === 'BO3' || match.format === 'BO5' ? match.format : 'BO1';
  const maxMaps = maxMapsForFormat(formatVal);
  const scoreParts = (match.score || '').split(':');
  const scoreOur =
    match.scoreOur !== undefined
      ? String(match.scoreOur)
      : scoreParts[0]?.trim() || (match.result === 'win' ? '1' : '0');
  const scoreEnemy =
    match.scoreEnemy !== undefined
      ? String(match.scoreEnemy)
      : scoreParts[1]?.trim() || (match.result === 'win' ? '0' : '1');

  const maps: MapFormState[] = [];
  if (Array.isArray(match.maps) && match.maps.length > 0) {
    for (const m of match.maps.slice(0, maxMaps)) {
      const { ourRows, enemyRows } = buildRowsFromStats(
        players,
        m.playerStats || [],
        m.enemyStats,
        m.duration
      );
      maps.push({
        played: true,
        touched: true,
        ourSide: m.ourSide === 'red' ? 'red' : 'blue',
        blueBans: normalizeBans(m.blueBans),
        redBans: normalizeBans(m.redBans),
        result: m.result === 'loss' ? 'loss' : 'win',
        duration: m.duration || '',
        notes: m.notes || '',
        ourRows,
        enemyRows,
      });
    }
  } else {
    const { ourRows, enemyRows } = buildRowsFromStats(
      players,
      match.playerStats || [],
      match.enemyStats,
      match.duration
    );
    maps.push({
      played: true,
      touched: true,
      ourSide: match.ourSide === 'red' ? 'red' : 'blue',
      blueBans: normalizeBans(match.blueBans),
      redBans: normalizeBans(match.redBans),
      result: match.result === 'loss' ? 'loss' : 'win',
      duration: match.duration || '',
      notes: '',
      ourRows,
      enemyRows,
    });
  }

  while (maps.length < maxMaps) {
    const prevSide = maps[maps.length - 1]?.ourSide || 'blue';
    maps.push(createEmptyMap(players, prevSide === 'blue' ? 'red' : 'blue', true));
  }

  return {
    editingId: match.id,
    isEdit: true,
    tournament: match.tournament || '',
    dateText: isoToDateInput(match.playedAt),
    format: formatVal,
    opponent: match.opponent || '',
    result: match.result === 'loss' ? 'loss' : 'win',
    scoreOur,
    scoreEnemy,
    notes: match.notes || '',
    maps,
    activeMapIndex: 0,
    savedAt: new Date().toISOString(),
  };
}

function isValidMapForm(m: unknown): m is MapFormState {
  if (!m || typeof m !== 'object') return false;
  const obj = m as Partial<MapFormState>;
  return (
    Array.isArray(obj.ourRows) &&
    obj.ourRows.length === 5 &&
    Array.isArray(obj.enemyRows) &&
    obj.enemyRows.length === 5 &&
    Array.isArray(obj.blueBans) &&
    Array.isArray(obj.redBans)
  );
}

function loadStoredDraft(): MatchFormDraft | null {
  try {
    const rawV2 = window.localStorage.getItem(MATCH_DRAFT_STORAGE_KEY);
    if (rawV2) {
      const parsed = JSON.parse(rawV2) as Partial<MatchFormDraft>;
      if (
        parsed &&
        typeof parsed === 'object' &&
        Array.isArray(parsed.maps) &&
        parsed.maps.length > 0 &&
        parsed.maps.every(isValidMapForm)
      ) {
        const formatVal: 'BO1' | 'BO3' | 'BO5' =
          parsed.format === 'BO3' || parsed.format === 'BO5' ? parsed.format : 'BO1';
        return {
          ...(parsed as MatchFormDraft),
          format: formatVal,
          activeMapIndex: Math.min(
            Math.max(0, Number(parsed.activeMapIndex) || 0),
            parsed.maps.length - 1
          ),
        };
      }
    }

    // Migrate legacy single-map v1 draft cleanly
    const rawV1 = window.localStorage.getItem(LEGACY_DRAFT_STORAGE_KEY);
    if (!rawV1) return null;
    const v1 = JSON.parse(rawV1) as {
      editingId?: string;
      isEdit?: boolean;
      tournament?: string;
      dateText?: string;
      format?: 'BO1' | 'BO3' | 'BO5';
      ourSide?: TeamSide;
      opponent?: string;
      blueBans?: string[];
      redBans?: string[];
      result?: 'win' | 'loss';
      scoreOur?: string;
      scoreEnemy?: string;
      duration?: string;
      notes?: string;
      ourRows?: OurRowForm[];
      enemyRows?: EnemyRowForm[];
      savedAt?: string;
    };
    if (
      !v1 ||
      !Array.isArray(v1.ourRows) ||
      v1.ourRows.length !== 5 ||
      !Array.isArray(v1.enemyRows) ||
      v1.enemyRows.length !== 5
    ) {
      return null;
    }
    const formatVal: 'BO1' | 'BO3' | 'BO5' =
      v1.format === 'BO3' || v1.format === 'BO5' ? v1.format : 'BO1';
    const firstMap: MapFormState = {
      played: true,
      touched: true,
      ourSide: v1.ourSide === 'red' ? 'red' : 'blue',
      blueBans: normalizeBans(v1.blueBans),
      redBans: normalizeBans(v1.redBans),
      result: v1.result === 'loss' ? 'loss' : 'win',
      duration: v1.duration || '',
      notes: '',
      ourRows: v1.ourRows,
      enemyRows: v1.enemyRows,
    };
    return {
      editingId: v1.editingId || `m_${Date.now().toString(36)}`,
      isEdit: Boolean(v1.isEdit),
      tournament: v1.tournament || '',
      dateText: v1.dateText || isoToDateInput(new Date().toISOString()),
      format: formatVal,
      opponent: v1.opponent || '',
      result: v1.result === 'loss' ? 'loss' : 'win',
      scoreOur: v1.scoreOur || '1',
      scoreEnemy: v1.scoreEnemy || '0',
      notes: v1.notes || '',
      maps: [firstMap],
      activeMapIndex: 0,
      savedAt: v1.savedAt || new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

function saveStoredDraft(draft: MatchFormDraft): void {
  try {
    window.localStorage.setItem(
      MATCH_DRAFT_STORAGE_KEY,
      JSON.stringify({ ...draft, savedAt: new Date().toISOString() })
    );
  } catch {
    // storage unavailable
  }
}

function clearStoredDraft(): void {
  try {
    window.localStorage.removeItem(MATCH_DRAFT_STORAGE_KEY);
    window.localStorage.removeItem(LEGACY_DRAFT_STORAGE_KEY);
  } catch {
    // storage unavailable
  }
}

function fmtNum(n: number): string {
  return Math.round(n || 0).toLocaleString('ru-RU').replace(/\u00a0/g, ' ');
}

function formatMatchDateShort(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return new Intl.DateTimeFormat('ru-RU', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'Europe/Moscow',
  }).format(d);
}

function serializeMap(map: MapFormState, mapNumber: number): MatchMapRecord {
  const cleanDuration = map.duration.trim();
  const durMin = parseDurationSeconds(cleanDuration) / 60;
  const playerStats: PlayerMatchStat[] = map.ourRows
    .filter((r) => Boolean(r.playerId))
    .map((r) => ({
      playerId: r.playerId,
      role: r.role,
      ...(r.championId ? { championId: r.championId } : {}),
      kills: r.kills,
      deaths: r.deaths,
      assists: r.assists,
      medal: r.medal,
      grade: r.grade,
      gold: r.gold,
      damageDealt: r.damageDealt,
      damageTaken: r.damageTaken,
      goldPerMin: durMin > 0 ? Math.round(r.gold / durMin) : 0,
      damagePerMin: durMin > 0 ? Math.round(r.damageDealt / durMin) : 0,
      damageTakenPerMin: durMin > 0 ? Math.round(r.damageTaken / durMin) : 0,
      turretDamage: r.turretDamage,
    }));

  const enemyStats: EnemyMatchStat[] = map.enemyRows.map((r) => ({
    role: r.role,
    nickname: r.nickname.trim(),
    ...(r.championId ? { championId: r.championId } : {}),
    medal: r.medal,
    grade: r.grade,
    kills: r.kills,
    deaths: r.deaths,
    assists: r.assists,
    gold: r.gold,
    damageDealt: r.damageDealt,
    damageTaken: r.damageTaken,
    turretDamage: r.turretDamage,
  }));

  const cleanNotes = map.notes.trim();
  return {
    mapNumber,
    ourSide: map.ourSide,
    blueBans: map.blueBans.slice(0, 5),
    redBans: map.redBans.slice(0, 5),
    result: map.result,
    ...(cleanDuration ? { duration: cleanDuration } : {}),
    ...(cleanNotes ? { notes: cleanNotes } : {}),
    playerStats,
    enemyStats,
  };
}

export function MatchesView({
  matches,
  players,
  isAdmin,
  onSaveMatch,
  onDeleteMatch,
  onOpenPlayer,
}: MatchesViewProps) {
  const [expandedId, setExpandedId] = useState<string | null>(matches[0]?.id || null);
  const [sectionTab, setSectionTab] = useState<'matches' | 'champions'>('matches');
  const [viewMapIndexByMatch, setViewMapIndexByMatch] = useState<Record<string, number>>({});
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState<MatchFormDraft>(() => createBlankDraft(players));
  const [hasSavedDraft, setHasSavedDraft] = useState<boolean>(() =>
    isAdmin ? Boolean(loadStoredDraft()) : false
  );
  const [restoredNotice, setRestoredNotice] = useState(false);
  const [saving, setSaving] = useState(false);
  const [sendCardOnSave, setSendCardOnSave] = useState(false);
  const [downloadingCardId, setDownloadingCardId] = useState<string | null>(null);
  const [sendingCardId, setSendingCardId] = useState<string | null>(null);
  const [cardNotice, setCardNotice] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [champPicker, setChampPicker] = useState<{
    kind: 'blueBan' | 'redBan' | 'our' | 'enemy';
    index: number;
    title: string;
    selectedId: string;
    clearLabel: string;
    accent: PickerAccent;
    initialRole: 'all' | LaneRole;
  } | null>(null);
  const skipPersistOnce = useRef(false);

  useEffect(() => {
    if (!isAdmin) return;
    setHasSavedDraft(Boolean(loadStoredDraft()));
  }, [isAdmin]);

  // Auto-save draft to localStorage whenever admin edits the form
  useEffect(() => {
    if (!isAdmin || !modalOpen) return;
    if (skipPersistOnce.current) {
      skipPersistOnce.current = false;
      return;
    }
    saveStoredDraft(form);
    setHasSavedDraft(true);
  }, [form, isAdmin, modalOpen]);

  const playerMap = useMemo(
    () => Object.fromEntries(players.map((p) => [p.id, p])),
    [players]
  );

  const winsCount = useMemo(() => matches.filter((m) => m.result === 'win').length, [matches]);
  const lossesCount = matches.length - winsCount;

  const ensureMapsForFormat = (
    draft: MatchFormDraft,
    nextFormat: 'BO1' | 'BO3' | 'BO5'
  ): MatchFormDraft => {
    const targetLen = maxMapsForFormat(nextFormat);
    const nextMaps = [...draft.maps];
    while (nextMaps.length < targetLen) {
      const prev = nextMaps[nextMaps.length - 1];
      const nextSide: TeamSide = prev ? (prev.ourSide === 'blue' ? 'red' : 'blue') : 'blue';
      const fresh = createEmptyMap(players, nextSide, true);
      // Pre-fill enemy nicknames from Map 1 if already typed
      if (nextMaps[0]) {
        fresh.ourRows = fresh.ourRows.map((row, idx) => ({
          ...row,
          playerId: nextMaps[0].ourRows[idx]?.playerId || row.playerId,
        }));
        fresh.enemyRows = fresh.enemyRows.map((row, idx) => ({
          ...row,
          nickname: nextMaps[0].enemyRows[idx]?.nickname || '',
        }));
      }
      nextMaps.push(fresh);
    }
    const trimmed = nextMaps.slice(0, targetLen);
    return {
      ...draft,
      format: nextFormat,
      maps: trimmed,
      activeMapIndex: Math.min(draft.activeMapIndex, trimmed.length - 1),
    };
  };

  const openCreateOrResume = (preferDraft: boolean) => {
    if (!isAdmin) return;
    setErrorText(null);
    const saved = loadStoredDraft();
    if (preferDraft && saved) {
      const normalized = ensureMapsForFormat(saved, saved.format);
      skipPersistOnce.current = true;
      setForm(normalized);
      setRestoredNotice(true);
    } else {
      const fresh = createBlankDraft(players);
      skipPersistOnce.current = true;
      setForm(fresh);
      setRestoredNotice(false);
    }
    setModalOpen(true);
  };

  const openEdit = (match: MatchResultRecord) => {
    if (!isAdmin) return;
    setErrorText(null);
    skipPersistOnce.current = true;
    setForm(matchToDraft(match, players));
    setRestoredNotice(false);
    setModalOpen(true);
  };

  const handleDiscardDraft = () => {
    clearStoredDraft();
    setHasSavedDraft(false);
    setRestoredNotice(false);
    if (modalOpen) {
      skipPersistOnce.current = true;
      setForm(createBlankDraft(players));
    }
  };

  const handleCloseKeepDraft = () => {
    if (isAdmin && modalOpen) {
      saveStoredDraft(form);
      setHasSavedDraft(true);
    }
    setModalOpen(false);
  };

  const handleFormatChange = (nextFormat: 'BO1' | 'BO3' | 'BO5') => {
    setForm((prev) => {
      const next = ensureMapsForFormat(prev, nextFormat);
      if (nextFormat === 'BO1') {
        const firstRes = next.maps[0]?.result || 'win';
        return {
          ...next,
          result: firstRes,
          scoreOur: firstRes === 'win' ? '1' : '0',
          scoreEnemy: firstRes === 'win' ? '0' : '1',
        };
      }
      const computed = computeSeriesScoreFromMaps(next.maps);
      return computed ? { ...next, ...computed } : next;
    });
  };

  const updateMap = (
    mapIdx: number,
    updater: (map: MapFormState) => MapFormState,
    recalcScore = false
  ) => {
    setForm((prev) => {
      const nextMaps = prev.maps.map((m, idx) => (idx === mapIdx ? updater(m) : m));
      if (recalcScore) {
        if (prev.format === 'BO1') {
          const firstRes = nextMaps[0]?.result || 'win';
          return {
            ...prev,
            maps: nextMaps,
            result: firstRes,
            scoreOur: firstRes === 'win' ? '1' : '0',
            scoreEnemy: firstRes === 'win' ? '0' : '1',
          };
        }
        const computed = computeSeriesScoreFromMaps(nextMaps);
        if (computed) {
          return {
            ...prev,
            maps: nextMaps,
            ...computed,
          };
        }
      }
      return { ...prev, maps: nextMaps };
    });
  };

  const activeMapIdx = Math.min(form.activeMapIndex, form.maps.length - 1);
  const activeMap = form.maps[activeMapIdx] || form.maps[0];
  const enemySide: TeamSide = activeMap.ourSide === 'blue' ? 'red' : 'blue';
  const isMultiMap = form.format !== 'BO1';

  const updateBan = (side: TeamSide, index: number, champId: string) => {
    updateMap(activeMapIdx, (m) => {
      const key = side === 'blue' ? 'blueBans' : 'redBans';
      const next = [...m[key]];
      next[index] = champId;
      return { ...m, touched: true, played: true, [key]: next };
    });
  };

  const updateOurRow = (index: number, patch: Partial<OurRowForm>) => {
    updateMap(activeMapIdx, (m) => ({
      ...m,
      touched: true,
      played: true,
      ourRows: m.ourRows.map((row, idx) => (idx === index ? { ...row, ...patch } : row)),
    }));
  };

  const updateEnemyRow = (index: number, patch: Partial<EnemyRowForm>) => {
    updateMap(activeMapIdx, (m) => ({
      ...m,
      touched: true,
      played: true,
      enemyRows: m.enemyRows.map((row, idx) => (idx === index ? { ...row, ...patch } : row)),
    }));
  };

  const handleCopyLineupsFromMap1 = () => {
    if (activeMapIdx === 0 || !form.maps[0]) return;
    const map1 = form.maps[0];
    updateMap(activeMapIdx, (m) => ({
      ...m,
      ourRows: m.ourRows.map((row, idx) => ({
        ...row,
        playerId: map1.ourRows[idx]?.playerId || row.playerId,
      })),
      enemyRows: m.enemyRows.map((row, idx) => ({
        ...row,
        nickname: map1.enemyRows[idx]?.nickname || row.nickname,
      })),
    }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin || saving) return;

    const opponent = form.opponent.trim();
    if (!opponent) {
      setErrorText('Укажите название вражеской команды');
      return;
    }

    const playedAtIso = parseDateInputToIso(form.dateText);
    if (!playedAtIso) {
      setErrorText('Введите дату в формате ДД.ММ.ГГГГ (например, 26.12.2026)');
      return;
    }

    const mapsToInclude: { map: MapFormState; origIdx: number }[] = [];
    for (let i = 0; i < form.maps.length; i += 1) {
      if (isMapActiveForSeries(form.maps[i], i)) {
        mapsToInclude.push({ map: form.maps[i], origIdx: i });
      }
    }

    if (mapsToInclude.length === 0) {
      setErrorText('Заполните хотя бы первую карту');
      return;
    }

    // Validate each included map
    for (const { map, origIdx } of mapsToInclude) {
      const label = isMultiMap ? ` (Карта ${origIdx + 1})` : '';
      const cleanDuration = map.duration.trim();
      if (cleanDuration && !/^\d{1,3}:[0-5]\d$/.test(cleanDuration)) {
        setForm((prev) => ({ ...prev, activeMapIndex: origIdx }));
        setErrorText(`Введите длительность в формате ММ:СС (например, 18:45)${label}`);
        return;
      }
      const pickedIds = map.ourRows.map((r) => r.playerId).filter(Boolean);
      if (new Set(pickedIds).size !== pickedIds.length) {
        setForm((prev) => ({ ...prev, activeMapIndex: origIdx }));
        setErrorText(`Один и тот же игрок нашей команды выбран дважды${label}`);
        return;
      }
    }

    const serializedMaps: MatchMapRecord[] = mapsToInclude.map(({ map }, idx) =>
      serializeMap(map, idx + 1)
    );
    const firstMap = serializedMaps[0];

    const scoreOur = Math.max(0, Math.min(99, parseInt(form.scoreOur || '0', 10) || 0));
    const scoreEnemy = Math.max(0, Math.min(99, parseInt(form.scoreEnemy || '0', 10) || 0));
    const seriesResult: 'win' | 'loss' = isMultiMap ? form.result : firstMap.result;

    const nowIso = new Date().toISOString();
    const existing = form.isEdit ? matches.find((m) => m.id === form.editingId) : undefined;
    const payload: MatchResultRecord = {
      id: form.editingId,
      title: `Iron Mantis vs ${opponent}`,
      opponent,
      tournament: form.tournament.trim(),
      playedAt: playedAtIso,
      format: form.format,
      ourSide: firstMap.ourSide,
      blueBans: firstMap.blueBans,
      redBans: firstMap.redBans,
      result: seriesResult,
      score: `${scoreOur}:${scoreEnemy}`,
      scoreOur,
      scoreEnemy,
      ...(firstMap.duration ? { duration: firstMap.duration } : {}),
      notes: form.notes.trim(),
      playerStats: firstMap.playerStats,
      enemyStats: firstMap.enemyStats,
      maps: serializedMaps,
      createdAt: existing?.createdAt || nowIso,
      updatedAt: nowIso,
    };

    setSaving(true);
    setErrorText(null);
    const shouldSendCard = sendCardOnSave;
    const res = await onSaveMatch(payload, { sendCardToTelegram: shouldSendCard });
    setSaving(false);
    if (!res.ok) {
      setErrorText(res.message || 'Не удалось сохранить матч');
      return;
    }

    clearStoredDraft();
    setHasSavedDraft(false);
    setRestoredNotice(false);
    setSendCardOnSave(false);
    setExpandedId(payload.id);
    setViewMapIndexByMatch((prev) => ({ ...prev, [payload.id]: 0 }));
    setModalOpen(false);
    if (shouldSendCard && res.cardMessage) {
      setCardNotice({ kind: res.cardSent ? 'ok' : 'error', text: res.cardMessage });
    }
  };

  const showCardNotice = (kind: 'ok' | 'error', text: string) => {
    setCardNotice({ kind, text });
    window.setTimeout(() => {
      setCardNotice((prev) => (prev && prev.text === text ? null : prev));
    }, 5000);
  };

  const handleDownloadCard = async (match: MatchResultRecord) => {
    if (downloadingCardId) return;
    setDownloadingCardId(match.id);
    const res = await downloadMatchCardPng(match.id, match.opponent);
    setDownloadingCardId(null);
    if (!res.ok) {
      showCardNotice('error', res.message || 'Не удалось скачать PNG-карточку');
    }
  };

  const handleSendCard = async (match: MatchResultRecord) => {
    if (!isAdmin || sendingCardId) return;
    setSendingCardId(match.id);
    const res = await sendMatchCardApi(match.id);
    setSendingCardId(null);
    if (!res.ok) {
      showCardNotice('error', res.message || 'Не удалось отправить карточку в Telegram');
      return;
    }
    showCardNotice('ok', res.message || 'Карточка матча отправлена в чат команды');
  };

  const handleDelete = async (id: string) => {
    if (!isAdmin) return;
    const res = await onDeleteMatch(id);
    if (res.ok && expandedId === id) {
      setExpandedId(null);
    }
  };

  return (
    <div className="space-y-5 sm:space-y-7">
      {/* Header + Sub-navigation */}
      <div>
        <div className="flex flex-wrap items-end justify-between gap-3 pb-3 border-b border-[#262A30]">
          <div className="inline-flex items-baseline gap-3">
            <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-[0.04em] uppercase text-[#ECEFF2]">
              Матчи
            </h1>
            {matches.length > 0 && (
              <span className="text-xs font-mono tabular-nums text-[#8E95A0]">
                <span className="text-[#C6F02B]">{winsCount}W</span>
                <span className="mx-1 text-[#3A404A]">/</span>
                <span className="text-rose-400">{lossesCount}L</span>
              </span>
            )}
          </div>

          {isAdmin && (
            <div className="flex items-center gap-2">
              {hasSavedDraft && (
                <button
                  type="button"
                  onClick={() => openCreateOrResume(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-mono font-semibold uppercase tracking-[0.06em] text-amber-300 border border-amber-500/40 bg-amber-500/10 hover:bg-amber-500/20 rounded-[2px] transition-colors"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>Черновик</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => openCreateOrResume(false)}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 text-[11px] font-mono font-bold uppercase tracking-[0.08em] text-[#111315] bg-[#C6F02B] hover:bg-[#D4F750] rounded-[2px] transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Добавить матч</span>
              </button>
            </div>
          )}
        </div>

        {/* Sub-navigation: Matches vs Champion Analytics */}
        <div className="flex items-center justify-center gap-4 sm:gap-10 border-b border-[#262A30]">
          <button
            type="button"
            onClick={() => setSectionTab('matches')}
            className={`py-3.5 inline-flex items-center justify-center gap-1.5 sm:gap-2 text-[11px] sm:text-sm font-mono font-semibold uppercase tracking-[0.02em] sm:tracking-[0.06em] leading-none border-b-2 -mb-px whitespace-nowrap shrink-0 text-center transition-colors ${
              sectionTab === 'matches'
                ? 'border-[#C6F02B] text-[#ECEFF2]'
                : 'border-transparent text-[#8E95A0] hover:text-[#ECEFF2]'
            }`}
          >
            <History
              className={`w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0 ${
                sectionTab === 'matches' ? 'text-[#C6F02B]' : 'text-[#5F6670]'
              }`}
            />
            <span>История матчей</span>
          </button>
          <button
            type="button"
            onClick={() => setSectionTab('champions')}
            className={`py-3.5 inline-flex items-center justify-center gap-1.5 sm:gap-2 text-[11px] sm:text-sm font-mono font-semibold uppercase tracking-[0.02em] sm:tracking-[0.06em] leading-none border-b-2 -mb-px whitespace-nowrap shrink-0 text-center transition-colors ${
              sectionTab === 'champions'
                ? 'border-[#C6F02B] text-[#ECEFF2]'
                : 'border-transparent text-[#8E95A0] hover:text-[#ECEFF2]'
            }`}
          >
            <BarChart3
              className={`w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0 ${
                sectionTab === 'champions' ? 'text-[#C6F02B]' : 'text-[#5F6670]'
              }`}
            />
            <span>Статистика чемпионов</span>
          </button>
        </div>
      </div>

      {cardNotice && (
        <div
          className={`px-4 py-2.5 rounded-[2px] border flex items-center justify-between gap-3 text-xs ${
            cardNotice.kind === 'ok'
              ? 'bg-[#C6F02B]/10 border-[#C6F02B]/35 text-[#ECEFF2]'
              : 'bg-rose-500/10 border-rose-500/35 text-rose-200'
          }`}
        >
          <span>{cardNotice.text}</span>
          <button
            type="button"
            onClick={() => setCardNotice(null)}
            aria-label="Скрыть уведомление"
            className="text-[#8E95A0] hover:text-[#ECEFF2]"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Persistent unsaved draft banner */}
      {isAdmin && hasSavedDraft && !modalOpen && sectionTab === 'matches' && (
        <div className="px-4 py-3 rounded-[2px] bg-amber-500/10 border border-amber-500/30 flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs text-amber-100">
            Есть несохранённый черновик матча — вы можете продолжить заполнение.
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => openCreateOrResume(true)}
              className="px-3 py-1.5 text-[11px] font-mono font-bold uppercase tracking-[0.06em] text-[#111315] bg-amber-400 hover:bg-amber-300 rounded-[2px] transition-colors"
            >
              Продолжить
            </button>
            <button
              type="button"
              onClick={handleDiscardDraft}
              className="px-2.5 py-1.5 text-xs text-amber-200/80 hover:text-white rounded-[2px]"
            >
              Очистить
            </button>
          </div>
        </div>
      )}

      {sectionTab === 'champions' ? (
        <ChampionStatsPanel matches={matches} />
      ) : matches.length === 0 ? (
        <div className="bg-[#15181C] border border-[#262A30] rounded-[2px] px-5 py-12 text-center space-y-2">
          <Trophy className="w-8 h-8 text-[#5F6670] mx-auto" />
          <div className="text-sm font-medium text-[#D4D8DD]">
            Результаты матчей пока не добавлены
          </div>
          {isAdmin && (
            <div className="text-xs text-[#8E95A0]">
              Нажмите «Добавить матч», чтобы внести счёт и статистику — профили игроков обновятся автоматически.
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {matches.map((match) => {
            const isWin = match.result === 'win';
            const expanded = expandedId === match.id;
            const mapsList: MatchMapRecord[] =
              Array.isArray(match.maps) && match.maps.length > 0
                ? match.maps
                : [
                    {
                      mapNumber: 1,
                      ourSide: match.ourSide === 'red' ? 'red' : 'blue',
                      blueBans: match.blueBans || [],
                      redBans: match.redBans || [],
                      result: match.result === 'loss' ? 'loss' : 'win',
                      duration: match.duration,
                      playerStats: match.playerStats || [],
                      enemyStats: match.enemyStats,
                    },
                  ];
            const showMapTabs = mapsList.length > 1;
            const viewMapIdx = Math.min(viewMapIndexByMatch[match.id] || 0, mapsList.length - 1);
            const shownMap = mapsList[viewMapIdx] || mapsList[0];
            const matchOurSide: TeamSide = shownMap.ourSide === 'red' ? 'red' : 'blue';
            const matchEnemySide: TeamSide = matchOurSide === 'blue' ? 'red' : 'blue';
            const blueBans = shownMap.blueBans || [];
            const redBans = shownMap.redBans || [];
            const hasBans = blueBans.some(Boolean) || redBans.some(Boolean);
            const hasEnemies = (shownMap.enemyStats || []).some(
              (e) =>
                e.nickname ||
                e.championId ||
                e.kills ||
                e.deaths ||
                e.assists ||
                e.gold ||
                (e.medal && e.medal !== 'none') ||
                (e.grade && e.grade !== 'none')
            );
            const durMin = parseDurationSeconds(shownMap.duration) / 60;

            return (
              <section
                key={match.id}
                className="bg-[#15181C] border border-[#262A30] rounded-[2px] overflow-hidden"
              >
                <div className="p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3 hover:bg-[#1A1D21] transition-colors">
                  <button
                    type="button"
                    onClick={() => setExpandedId(expanded ? null : match.id)}
                    className="flex-1 min-w-0 flex items-center gap-3 sm:gap-5 text-left"
                  >
                    <div
                      className={`w-14 h-12 rounded-[2px] border flex flex-col items-center justify-center shrink-0 font-mono ${
                        isWin
                          ? 'border-[#C6F02B]/50 bg-[#C6F02B]/10 text-[#C6F02B]'
                          : 'border-rose-500/40 bg-rose-500/10 text-rose-400'
                      }`}
                    >
                      <span className="text-base font-bold leading-none tabular-nums">
                        {match.score}
                      </span>
                      <span className="text-[9px] font-bold tracking-[0.1em] mt-1">
                        {isWin ? 'WIN' : 'LOSS'}
                      </span>
                    </div>

                    <div className="min-w-0 flex-1 space-y-1">
                      <h2 className="font-display text-lg sm:text-xl font-bold text-[#ECEFF2] tracking-[0.015em] truncate">
                        Iron Mantis <span className="text-[#5F6670] font-normal">vs</span> {match.opponent}
                      </h2>
                      <div className="text-xs text-[#8E95A0] flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        <span>{formatMatchDateShort(match.playedAt)}</span>
                        <span className="font-mono">{FORMAT_LABEL_MAP[match.format] || match.format}</span>
                        {!showMapTabs && match.ourSide && (
                          <span className={match.ourSide === 'blue' ? 'text-sky-400' : 'text-rose-400'}>
                            {match.ourSide === 'blue' ? 'Синяя сторона' : 'Красная сторона'}
                          </span>
                        )}
                        {!showMapTabs && match.duration && (
                          <span className="font-mono tabular-nums">{match.duration}</span>
                        )}
                        {showMapTabs && (
                          <span className="font-mono tabular-nums text-[#D4D8DD]">
                            {mapsList.length} {mapsList.length < 5 ? 'карты' : 'карт'}
                          </span>
                        )}
                        {match.tournament && (
                          <span className="truncate">{match.tournament}</span>
                        )}
                      </div>
                    </div>

                    <span className="w-8 h-8 inline-flex items-center justify-center text-[#5F6670] shrink-0">
                      {expanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                    </span>
                  </button>

                  <div className="flex items-center justify-end gap-1.5 sm:gap-1 shrink-0 pt-2 border-t border-[#1E2227] sm:pt-0 sm:border-t-0">
                    <button
                      type="button"
                      onClick={() => void handleDownloadCard(match)}
                      disabled={downloadingCardId === match.id}
                      title="Скачать PNG-карточку матча"
                      aria-label="Скачать PNG-карточку матча"
                      className="h-8 px-2.5 sm:px-2 inline-flex items-center gap-1 rounded-[2px] border border-[#262A30] bg-[#111315] hover:bg-[#1A1D21] hover:border-[#3A404A] text-[10px] font-mono font-semibold uppercase tracking-[0.06em] text-[#D4D8DD] hover:text-[#ECEFF2] disabled:opacity-50"
                    >
                      {downloadingCardId === match.id ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Download className="w-3.5 h-3.5" />
                      )}
                      <span>PNG</span>
                    </button>
                    {isAdmin && (
                      <>
                        <button
                          type="button"
                          onClick={() => void handleSendCard(match)}
                          disabled={sendingCardId === match.id}
                          title="Отправить PNG-карточку в чат Telegram"
                          aria-label="Отправить PNG-карточку в чат Telegram"
                          className="h-8 px-2.5 sm:px-2 inline-flex items-center gap-1 rounded-[2px] border border-[#C6F02B]/35 bg-[#C6F02B]/10 hover:bg-[#C6F02B]/20 hover:border-[#C6F02B]/60 text-[10px] font-mono font-semibold uppercase tracking-[0.06em] text-[#C6F02B] disabled:opacity-50"
                        >
                          {sendingCardId === match.id ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Send className="w-3.5 h-3.5" />
                          )}
                          <span>В чат</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => openEdit(match)}
                          aria-label="Редактировать матч"
                          className="w-8 h-8 inline-flex items-center justify-center rounded-[2px] border border-[#262A30] bg-[#111315] hover:bg-[#1A1D21] hover:border-[#3A404A] text-[#D4D8DD] hover:text-[#ECEFF2]"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDelete(match.id)}
                          aria-label="Удалить матч"
                          className="w-8 h-8 inline-flex items-center justify-center rounded-[2px] border border-[#262A30] bg-[#111315] hover:border-rose-500/40 hover:bg-rose-500/10 text-[#8E95A0] hover:text-rose-400"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </>
                    )}
                  </div>
                </div>

                {expanded && (
                  <div className="px-3 sm:px-5 pb-4 sm:pb-5 pt-3 border-t border-[#262A30] space-y-4">
                    {match.notes && (
                      <p className="text-xs text-[#D4D8DD] leading-relaxed">{match.notes}</p>
                    )}

                    {/* Map Tabs for BO3 / BO5 */}
                    {showMapTabs && (
                      <div className="flex flex-wrap items-center gap-1.5 border-b border-[#262A30] pb-3">
                        {mapsList.map((m, idx) => {
                          const active = idx === viewMapIdx;
                          const mapWin = m.result === 'win';
                          return (
                            <button
                              key={`view-map-${match.id}-${idx}`}
                              type="button"
                              onClick={() =>
                                setViewMapIndexByMatch((prev) => ({
                                  ...prev,
                                  [match.id]: idx,
                                }))
                              }
                              className={`inline-flex items-center gap-2 px-3 py-1.5 text-[11px] font-mono font-semibold uppercase tracking-[0.05em] rounded-[2px] border transition-colors ${
                                active
                                  ? 'border-[#C6F02B] bg-[#1A1D21] text-[#ECEFF2]'
                                  : 'border-[#262A30] bg-[#111315] text-[#8E95A0] hover:text-[#ECEFF2] hover:border-[#3A404A]'
                              }`}
                            >
                              <span
                                className={`w-1.5 h-1.5 rounded-none shrink-0 ${
                                  m.ourSide === 'blue' ? 'bg-sky-400' : 'bg-rose-400'
                                }`}
                              />
                              <span>Карта {m.mapNumber || idx + 1}</span>
                              <span className={mapWin ? 'text-[#C6F02B]' : 'text-rose-400'}>
                                {mapWin ? 'W' : 'L'}
                              </span>
                              {m.duration && (
                                <span className="text-[#5F6670] font-normal">{m.duration}</span>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    )}

                    {showMapTabs && shownMap.notes && (
                      <p className="text-xs text-[#8E95A0] leading-relaxed">{shownMap.notes}</p>
                    )}

                    {/* Bans Row */}
                    {hasBans && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div className="bg-[#111315] border border-[#262A30] rounded-[2px] p-3 space-y-2">
                          <div className="text-[10px] font-mono uppercase tracking-[0.08em] font-semibold text-sky-400">
                            Баны Синяя сторона
                          </div>
                          <div className="flex items-center gap-1.5 flex-wrap">
                            {[0, 1, 2, 3, 4].map((idx) => {
                              const cid = blueBans[idx];
                              const champ = cid ? getChampion(cid) : undefined;
                              return (
                                <div
                                  key={`b-${idx}`}
                                  title={champ ? `${idx + 1}. ${champ.name}` : `Бан ${idx + 1}`}
                                  className="relative"
                                >
                                  {champ ? (
                                    <div className="opacity-85">
                                      <ChampionBadge champion={champ} size="xs" />
                                    </div>
                                  ) : (
                                    <div className="w-7 h-7 rounded-[2px] bg-[#15181C] border border-[#262A30] flex items-center justify-center text-[10px] font-mono text-[#5F6670]">
                                      {idx + 1}
                                    </div>
                                  )}
                                  <span className="absolute -bottom-1 -right-1 w-3.5 h-3.5 rounded-[2px] bg-[#111315] border border-[#262A30] text-[8px] font-mono text-[#8E95A0] flex items-center justify-center">
                                    {idx + 1}
                                  </span>
                                </div>
                              );
                            })}
                          </div>
                        </div>

                        <div className="bg-[#111315] border border-[#262A30] rounded-[2px] p-3 space-y-2">
                          <div className="text-[10px] font-mono uppercase tracking-[0.08em] font-semibold text-rose-400">
                            Баны Красная сторона
                          </div>
                          <div className="flex items-center gap-1.5 flex-wrap">
                            {[0, 1, 2, 3, 4].map((idx) => {
                              const cid = redBans[idx];
                              const champ = cid ? getChampion(cid) : undefined;
                              return (
                                <div
                                  key={`r-${idx}`}
                                  title={champ ? `${idx + 1}. ${champ.name}` : `Бан ${idx + 1}`}
                                  className="relative"
                                >
                                  {champ ? (
                                    <div className="opacity-85">
                                      <ChampionBadge champion={champ} size="xs" />
                                    </div>
                                  ) : (
                                    <div className="w-7 h-7 rounded-[2px] bg-[#15181C] border border-[#262A30] flex items-center justify-center text-[10px] font-mono text-[#5F6670]">
                                      {idx + 1}
                                    </div>
                                  )}
                                  <span className="absolute -bottom-1 -right-1 w-3.5 h-3.5 rounded-[2px] bg-[#111315] border border-[#262A30] text-[8px] font-mono text-[#8E95A0] flex items-center justify-center">
                                    {idx + 1}
                                  </span>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      </div>
                    )}

                    {/* Our team table */}
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-[11px] font-mono uppercase tracking-[0.06em] font-semibold">
                        <span className={matchOurSide === 'blue' ? 'text-sky-300' : 'text-rose-300'}>
                          Iron Mantis {matchOurSide === 'blue' ? 'Синяя сторона' : 'Красная сторона'}
                        </span>
                        {showMapTabs && (
                          <span className={shownMap.result === 'win' ? 'text-[#C6F02B]' : 'text-rose-400'}>
                            {shownMap.result === 'win' ? 'Победа' : 'Поражение'}
                            {shownMap.duration ? ` ${shownMap.duration}` : ''}
                          </span>
                        )}
                      </div>
                      {shownMap.playerStats.length === 0 ? (
                        <div className="py-4 text-xs text-[#8E95A0] text-center">
                          Статистика игроков для этой карты не заполнена
                        </div>
                      ) : (
                        <div className="overflow-x-auto -mx-1 px-1">
                          <table className="w-full text-left border-collapse min-w-[700px]">
                            <thead>
                              <tr className="text-[10px] font-mono uppercase tracking-[0.08em] text-[#5F6670] border-b border-[#262A30]">
                                <th className="py-2 pr-3 font-medium">Игрок</th>
                                <th className="py-2 px-2 font-medium text-center">Оценка</th>
                                <th className="py-2 px-2 font-medium text-right">K / D / A</th>
                                <th className="py-2 px-2 font-medium text-right">KDA</th>
                                <th className="py-2 px-2 font-medium text-right">Золото</th>
                                <th className="py-2 px-2 font-medium text-right">Урон</th>
                                <th className="py-2 px-2 font-medium text-right">Принял</th>
                                <th className="py-2 pl-2 font-medium text-right">Башни</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-[#1E2227] text-xs">
                              {shownMap.playerStats.map((st) => {
                                const pl = playerMap[st.playerId];
                                const roleVal = st.role || (pl && pl.role !== 'sub' ? pl.role : 'mid');
                                const champ = st.championId ? getChampion(st.championId) : undefined;
                                const kdaVal = (st.kills + st.assists) / Math.max(1, st.deaths);
                                const goldShow = st.gold ?? (durMin > 0 ? st.goldPerMin * durMin : st.goldPerMin);
                                const dmgShow =
                                  st.damageDealt ?? (durMin > 0 ? st.damagePerMin * durMin : st.damagePerMin);
                                const takenShow =
                                  st.damageTaken ??
                                  (durMin > 0 ? st.damageTakenPerMin * durMin : st.damageTakenPerMin);
                                return (
                                  <tr key={`${st.playerId}-${roleVal}`} className="hover:bg-[#1A1D21]/60">
                                    <td className="py-2.5 pr-3">
                                      <button
                                        type="button"
                                        onClick={() => onOpenPlayer(st.playerId)}
                                        className="inline-flex items-center gap-2.5 text-left hover:text-[#C6F02B] transition-colors"
                                      >
                                        {champ ? (
                                          <ChampionBadge champion={champ} size="xs" />
                                        ) : (
                                          <PlayerAvatar
                                            playerId={st.playerId}
                                            nickname={pl?.nickname || st.playerId}
                                            role={roleVal}
                                            isCaptain={pl?.isCaptain}
                                            className="w-7 h-7 rounded-[2px]"
                                            crownClassName="w-3 h-3 p-[1.5px]"
                                          />
                                        )}
                                        <div className="min-w-0">
                                          <div className="font-medium text-[#ECEFF2] truncate max-w-[160px]">
                                            {pl?.nickname || st.playerId}
                                          </div>
                                          <div className="text-[10px] font-mono text-[#8E95A0] inline-flex items-center gap-1">
                                            <RoleIcon role={roleVal} className="w-3 h-3 text-[#C6F02B]" />
                                            <span>
                                              {ROLE_SHORT[roleVal]}
                                              {champ ? ` ${champ.name}` : ''}
                                            </span>
                                          </div>
                                        </div>
                                      </button>
                                    </td>
                                    <td className="py-2.5 px-2 text-center font-mono whitespace-nowrap">
                                      {st.medal !== 'none' && (
                                        <span
                                          className={`inline-block mr-1 px-1.5 py-0.5 rounded-[2px] text-[10px] font-bold ${
                                            st.medal === 'MVP'
                                              ? 'bg-amber-500/20 text-amber-300'
                                              : 'bg-sky-500/20 text-sky-300'
                                          }`}
                                        >
                                          {st.medal}
                                        </span>
                                      )}
                                      {st.grade !== 'none' && (
                                        <span
                                          className={`inline-block px-1.5 py-0.5 rounded-[2px] text-[10px] font-bold ${
                                            st.grade === 'S'
                                              ? 'bg-orange-500/20 text-orange-300'
                                              : 'bg-yellow-500/20 text-yellow-200'
                                          }`}
                                        >
                                          {st.grade}
                                        </span>
                                      )}
                                      {st.medal === 'none' && st.grade === 'none' && (
                                        <span className="text-[#5F6670]">—</span>
                                      )}
                                    </td>
                                    <td className="py-2.5 px-2 text-right font-mono tabular-nums text-[#ECEFF2]">
                                      {st.kills}/{st.deaths}/{st.assists}
                                    </td>
                                    <td className="py-2.5 px-2 text-right font-mono tabular-nums text-[#C6F02B]">
                                      {kdaVal.toFixed(2)}
                                    </td>
                                    <td className="py-2.5 px-2 text-right font-mono tabular-nums text-amber-200">
                                      {fmtNum(goldShow)}
                                    </td>
                                    <td className="py-2.5 px-2 text-right font-mono tabular-nums text-[#ECEFF2]">
                                      {fmtNum(dmgShow)}
                                    </td>
                                    <td className="py-2.5 px-2 text-right font-mono tabular-nums text-[#D4D8DD]">
                                      {fmtNum(takenShow)}
                                    </td>
                                    <td className="py-2.5 pl-2 text-right font-mono tabular-nums text-[#D4D8DD]">
                                      {fmtNum(st.turretDamage)}
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>

                    {/* Enemy team table */}
                    {hasEnemies && (
                      <div className="space-y-1.5 pt-2 border-t border-[#1E2227]">
                        <div className="text-[11px] font-mono uppercase tracking-[0.06em] font-semibold">
                          <span className={matchEnemySide === 'blue' ? 'text-sky-300' : 'text-rose-300'}>
                            {match.opponent}{' '}
                            {matchEnemySide === 'blue' ? 'Синяя сторона' : 'Красная сторона'}
                          </span>
                        </div>
                        <div className="overflow-x-auto -mx-1 px-1">
                          <table className="w-full text-left border-collapse min-w-[700px]">
                            <thead>
                              <tr className="text-[10px] font-mono uppercase tracking-[0.08em] text-[#5F6670] border-b border-[#262A30]">
                                <th className="py-2 pr-3 font-medium">Игрок</th>
                                <th className="py-2 px-2 font-medium text-center">Оценка</th>
                                <th className="py-2 px-2 font-medium text-right">K / D / A</th>
                                <th className="py-2 px-2 font-medium text-right">KDA</th>
                                <th className="py-2 px-2 font-medium text-right">Золото</th>
                                <th className="py-2 px-2 font-medium text-right">Урон</th>
                                <th className="py-2 px-2 font-medium text-right">Принял</th>
                                <th className="py-2 pl-2 font-medium text-right">Башни</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-[#1E2227] text-xs">
                              {(shownMap.enemyStats || []).map((en) => {
                                const champ = en.championId ? getChampion(en.championId) : undefined;
                                const kdaVal = (en.kills + en.assists) / Math.max(1, en.deaths);
                                const eMedal = en.medal || 'none';
                                const eGrade = en.grade || 'none';
                                return (
                                  <tr key={en.role} className="hover:bg-[#1A1D21]/60">
                                    <td className="py-2.5 pr-3">
                                      <div className="inline-flex items-center gap-2.5">
                                        {champ ? (
                                          <ChampionBadge champion={champ} size="xs" />
                                        ) : (
                                          <div className="w-7 h-7 rounded-[2px] bg-[#111315] border border-[#262A30] flex items-center justify-center">
                                            <RoleIcon role={en.role} className="w-3.5 h-3.5 text-[#8E95A0]" />
                                          </div>
                                        )}
                                        <div className="min-w-0">
                                          <div className="font-medium text-[#ECEFF2] truncate max-w-[160px]">
                                            {en.nickname || '—'}
                                          </div>
                                          <div className="text-[10px] font-mono text-[#8E95A0] inline-flex items-center gap-1">
                                            <RoleIcon role={en.role} className="w-3 h-3 text-[#5F6670]" />
                                            <span>
                                              {ROLE_SHORT[en.role]}
                                              {champ ? ` ${champ.name}` : ''}
                                            </span>
                                          </div>
                                        </div>
                                      </div>
                                    </td>
                                    <td className="py-2.5 px-2 text-center font-mono whitespace-nowrap">
                                      {eMedal !== 'none' && (
                                        <span
                                          className={`inline-block mr-1 px-1.5 py-0.5 rounded-[2px] text-[10px] font-bold ${
                                            eMedal === 'MVP'
                                              ? 'bg-amber-500/20 text-amber-300'
                                              : 'bg-sky-500/20 text-sky-300'
                                          }`}
                                        >
                                          {eMedal}
                                        </span>
                                      )}
                                      {eGrade !== 'none' && (
                                        <span
                                          className={`inline-block px-1.5 py-0.5 rounded-[2px] text-[10px] font-bold ${
                                            eGrade === 'S'
                                              ? 'bg-orange-500/20 text-orange-300'
                                              : 'bg-yellow-500/20 text-yellow-200'
                                          }`}
                                        >
                                          {eGrade}
                                        </span>
                                      )}
                                      {eMedal === 'none' && eGrade === 'none' && (
                                        <span className="text-[#5F6670]">—</span>
                                      )}
                                    </td>
                                    <td className="py-2.5 px-2 text-right font-mono tabular-nums text-[#ECEFF2]">
                                      {en.kills}/{en.deaths}/{en.assists}
                                    </td>
                                    <td className="py-2.5 px-2 text-right font-mono tabular-nums text-[#8E95A0]">
                                      {kdaVal.toFixed(2)}
                                    </td>
                                    <td className="py-2.5 px-2 text-right font-mono tabular-nums text-amber-200/85">
                                      {fmtNum(en.gold)}
                                    </td>
                                    <td className="py-2.5 px-2 text-right font-mono tabular-nums text-[#ECEFF2]">
                                      {fmtNum(en.damageDealt)}
                                    </td>
                                    <td className="py-2.5 px-2 text-right font-mono tabular-nums text-[#D4D8DD]">
                                      {fmtNum(en.damageTaken)}
                                    </td>
                                    <td className="py-2.5 pl-2 text-right font-mono tabular-nums text-[#D4D8DD]">
                                      {fmtNum(en.turretDamage)}
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </section>
            );
          })}
        </div>
      )}

      {/* Admin Add/Edit Match Template Modal */}
      {isAdmin && modalOpen &&
        createPortal(
          <div
            className="fixed inset-0 z-50 flex items-center justify-center p-1.5 sm:p-4 bg-black/80"
            onClick={(e) => {
              if (e.target === e.currentTarget) handleCloseKeepDraft();
            }}
          >
            <form
              onSubmit={(e) => void handleSubmit(e)}
              className="w-full max-w-5xl bg-[#15181C] border border-[#262A30] rounded-[2px] flex flex-col max-h-[94dvh] sm:max-h-[94vh] overflow-hidden"
            >
            {/* Modal Header */}
            <div className="flex items-center justify-between px-4 sm:px-6 py-3.5 border-b border-[#262A30] bg-[#131619] shrink-0">
              <div className="min-w-0">
                <div className="inline-flex items-center gap-2">
                  <Trophy className="w-4 h-4 text-[#C6F02B]" />
                  <h3 className="font-display text-base sm:text-lg font-bold uppercase tracking-[0.04em] text-[#ECEFF2]">
                    {form.isEdit ? 'Редактирование матча' : 'Внесение матча'}
                  </h3>
                </div>
                <div className="text-[11px] text-[#8E95A0]">
                  {restoredNotice
                    ? 'Восстановлен сохранённый черновик'
                    : 'Черновик сохраняется автоматически'}
                </div>
              </div>
              <button
                type="button"
                onClick={handleCloseKeepDraft}
                aria-label="Закрыть (черновик сохранится)"
                className="w-8 h-8 inline-flex items-center justify-center rounded-[2px] text-[#8E95A0] hover:text-[#ECEFF2] hover:bg-[#1A1D21]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-4 sm:p-6 overflow-y-auto space-y-5">
              {errorText && (
                <div className="px-3.5 py-2 text-xs text-rose-200 bg-rose-950/60 border border-rose-500/30 rounded-[2px]">
                  {errorText}
                </div>
              )}

              {/* Section 1: Match Header Info */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                <label className="flex flex-col gap-1 text-[10px] font-mono uppercase tracking-[0.06em] text-[#8E95A0]">
                  <span>Название турнира</span>
                  <input
                    maxLength={80}
                    placeholder="Например, Mantis Cup S4"
                    value={form.tournament}
                    onChange={(e) => setForm({ ...form, tournament: e.target.value })}
                    className="px-3 py-2 text-xs font-sans bg-[#111315] border border-[#262A30] rounded-[2px] text-[#ECEFF2] placeholder:text-[#5F6670] focus:outline-none focus:border-[#C6F02B]"
                  />
                </label>

                <label className="flex flex-col gap-1 text-[10px] font-mono uppercase tracking-[0.06em] text-[#8E95A0]">
                  <span>Дата матча (01.01.2001)</span>
                  <input
                    inputMode="numeric"
                    maxLength={10}
                    placeholder="01.01.2001"
                    value={form.dateText}
                    onChange={(e) => setForm({ ...form, dateText: maskDateInput(e.target.value) })}
                    className="px-3 py-2 text-xs font-mono bg-[#111315] border border-[#262A30] rounded-[2px] text-[#ECEFF2] placeholder:text-[#5F6670] focus:outline-none focus:border-[#C6F02B]"
                  />
                </label>

                <label className="flex flex-col gap-1 text-[10px] font-mono uppercase tracking-[0.06em] text-[#8E95A0]">
                  <span>Название вражеской команды *</span>
                  <input
                    required
                    maxLength={80}
                    placeholder="Соперник"
                    value={form.opponent}
                    onChange={(e) => setForm({ ...form, opponent: e.target.value })}
                    className="px-3 py-2 text-xs font-sans bg-[#111315] border border-[#262A30] rounded-[2px] text-[#ECEFF2] placeholder:text-[#5F6670] focus:outline-none focus:border-[#C6F02B]"
                  />
                </label>
              </div>

              {/* Section 2: Series Format & Score */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="flex flex-col gap-1 text-[10px] font-mono uppercase tracking-[0.06em] text-[#8E95A0]">
                  <span>Формат</span>
                  <div className="grid grid-cols-3 border border-[#262A30] bg-[#111315] rounded-[2px] overflow-hidden divide-x divide-[#262A30]">
                    {FORMAT_OPTIONS.map((opt) => (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => handleFormatChange(opt.value)}
                        className={`py-2 text-xs font-mono font-bold transition-colors ${
                          form.format === opt.value
                            ? 'bg-[#C6F02B] text-[#111315]'
                            : 'text-[#8E95A0] hover:text-[#ECEFF2]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex flex-col gap-1 text-[10px] font-mono uppercase tracking-[0.06em] text-[#8E95A0]">
                  <span>{isMultiMap ? 'Итог серии' : 'Результат карты'}</span>
                  <div className="grid grid-cols-2 border border-[#262A30] bg-[#111315] rounded-[2px] overflow-hidden divide-x divide-[#262A30]">
                    <button
                      type="button"
                      onClick={() => {
                        if (!isMultiMap) {
                          updateMap(0, (m) => ({ ...m, result: 'win', touched: true }), true);
                        } else {
                          setForm({ ...form, result: 'win' });
                        }
                      }}
                      className={`py-2 text-xs font-mono font-bold transition-colors ${
                        form.result === 'win'
                          ? 'bg-[#C6F02B] text-[#111315]'
                          : 'text-[#8E95A0] hover:text-[#ECEFF2]'
                      }`}
                    >
                      Победа
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (!isMultiMap) {
                          updateMap(0, (m) => ({ ...m, result: 'loss', touched: true }), true);
                        } else {
                          setForm({ ...form, result: 'loss' });
                        }
                      }}
                      className={`py-2 text-xs font-mono font-bold transition-colors ${
                        form.result === 'loss'
                          ? 'bg-rose-600 text-white'
                          : 'text-[#8E95A0] hover:text-[#ECEFF2]'
                      }`}
                    >
                      Поражение
                    </button>
                  </div>
                </div>

                <div className="flex flex-col gap-1 text-[10px] font-mono uppercase tracking-[0.06em] text-[#8E95A0]">
                  <span>{isMultiMap ? 'Счёт серии' : 'Счёт карты'}</span>
                  <div className="flex items-center gap-1">
                    <input
                      inputMode="numeric"
                      maxLength={2}
                      placeholder="0"
                      value={form.scoreOur}
                      onChange={(e) =>
                        setForm({ ...form, scoreOur: e.target.value.replace(/\D/g, '').slice(0, 2) })
                      }
                      className="w-full px-2 py-2 text-xs font-mono text-center bg-[#111315] border border-[#262A30] rounded-[2px] text-[#ECEFF2] focus:outline-none focus:border-[#C6F02B]"
                    />
                    <span className="text-[#5F6670] font-mono">:</span>
                    <input
                      inputMode="numeric"
                      maxLength={2}
                      placeholder="0"
                      value={form.scoreEnemy}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          scoreEnemy: e.target.value.replace(/\D/g, '').slice(0, 2),
                        })
                      }
                      className="w-full px-2 py-2 text-xs font-mono text-center bg-[#111315] border border-[#262A30] rounded-[2px] text-[#ECEFF2] focus:outline-none focus:border-[#C6F02B]"
                    />
                  </div>
                </div>

                {!isMultiMap ? (
                  <label className="flex flex-col gap-1 text-[10px] font-mono uppercase tracking-[0.06em] text-[#8E95A0]">
                    <span>Длит. (01:01)</span>
                    <input
                      inputMode="numeric"
                      maxLength={5}
                      placeholder="18:45"
                      value={activeMap.duration}
                      onChange={(e) =>
                        updateMap(0, (m) => ({
                          ...m,
                          touched: true,
                          duration: maskDurationInput(e.target.value),
                        }))
                      }
                      className="px-2.5 py-2 text-xs font-mono text-center bg-[#111315] border border-[#262A30] rounded-[2px] text-[#ECEFF2] placeholder:text-[#5F6670] focus:outline-none focus:border-[#C6F02B]"
                    />
                  </label>
                ) : (
                  <div className="flex flex-col gap-1 text-[10px] font-mono uppercase tracking-[0.06em] text-[#8E95A0]">
                    <span>Заполнено карт</span>
                    <div className="h-[34px] px-3 bg-[#111315] border border-[#262A30] rounded-[2px] flex items-center justify-between text-xs font-mono text-[#ECEFF2]">
                      <span>
                        {form.maps.filter((m, idx) => isMapActiveForSeries(m, idx)).length} / {form.maps.length}
                      </span>
                      <span className="text-[10px] text-[#5F6670]">
                        пустые не сохраняются
                      </span>
                    </div>
                  </div>
                )}
              </div>

              {/* Multi-Map Switcher Bar (BO3 / BO5) */}
              {isMultiMap && (
                <div className="border border-[#262A30] bg-[#131619] rounded-[2px] p-2.5 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[10px] font-mono uppercase tracking-[0.08em] text-[#8E95A0]">
                      Выберите карту для заполнения
                    </span>
                    {activeMapIdx > 0 && (
                      <button
                        type="button"
                        onClick={handleCopyLineupsFromMap1}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[10px] font-mono uppercase tracking-[0.05em] text-[#D4D8DD] border border-[#262A30] bg-[#111315] hover:border-[#C6F02B] hover:text-[#C6F02B] rounded-[2px] transition-colors"
                      >
                        <Copy className="w-3 h-3" />
                        <span>Скопировать составы с карты 1</span>
                      </button>
                    )}
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-1.5">
                    {form.maps.map((m, idx) => {
                      const active = idx === activeMapIdx;
                      const included = isMapActiveForSeries(m, idx);
                      return (
                        <button
                          key={`form-map-tab-${idx}`}
                          type="button"
                          onClick={() => setForm((prev) => ({ ...prev, activeMapIndex: idx }))}
                          className={`px-2.5 py-2 rounded-[2px] border text-left transition-colors flex items-center justify-between gap-2 ${
                            active
                              ? 'border-[#C6F02B] bg-[#1A1D21] text-[#ECEFF2]'
                              : included
                              ? 'border-[#262A30] bg-[#111315] text-[#D4D8DD] hover:border-[#3A404A]'
                              : 'border-[#1E2227] bg-[#111315]/60 text-[#5F6670] hover:border-[#262A30] hover:text-[#8E95A0]'
                          }`}
                        >
                          <span className="inline-flex items-center gap-1.5 min-w-0">
                            <span
                              className={`w-1.5 h-1.5 shrink-0 ${
                                included
                                  ? m.ourSide === 'blue'
                                    ? 'bg-sky-400'
                                    : 'bg-rose-400'
                                  : 'bg-[#3A404A]'
                              }`}
                            />
                            <span className="text-[11px] font-mono font-semibold truncate">
                              Карта {idx + 1}
                            </span>
                          </span>
                          <span
                            className={`text-[10px] font-mono font-bold shrink-0 ${
                              !m.played
                                ? 'text-[#5F6670]'
                                : !included
                                ? 'text-[#5F6670]'
                                : m.result === 'win'
                                ? 'text-[#C6F02B]'
                                : 'text-rose-400'
                            }`}
                          >
                            {!m.played ? 'ВЫКЛ' : !included ? '—' : m.result === 'win' ? 'W' : 'L'}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Active Map Controls (Side, Result & Duration for BO3/BO5, or just Side for BO1) */}
              <div className="border border-[#262A30] bg-[#131619] rounded-[2px] p-3.5 sm:p-4 space-y-5">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-end">
                  <div className="flex flex-col gap-1 text-[10px] font-mono uppercase tracking-[0.06em] text-[#8E95A0]">
                    <span>
                      {isMultiMap ? `Карта ${activeMapIdx + 1} ` : ''}Наша сторона{' '}
                      <span className="text-[9px] text-[#5F6670]">
                        (враг: {enemySide === 'blue' ? 'Синяя' : 'Красная'})
                      </span>
                    </span>
                    <div className="grid grid-cols-2 border border-[#262A30] bg-[#111315] rounded-[2px] overflow-hidden divide-x divide-[#262A30]">
                      <button
                        type="button"
                        onClick={() =>
                          updateMap(activeMapIdx, (m) => ({
                            ...m,
                            ourSide: 'blue',
                            played: true,
                          }))
                        }
                        className={`py-2 text-xs font-mono font-semibold transition-colors ${
                          activeMap.ourSide === 'blue'
                            ? 'bg-sky-600 text-white'
                            : 'text-[#8E95A0] hover:text-[#ECEFF2]'
                        }`}
                      >
                        Синяя
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          updateMap(activeMapIdx, (m) => ({
                            ...m,
                            ourSide: 'red',
                            played: true,
                          }))
                        }
                        className={`py-2 text-xs font-mono font-semibold transition-colors ${
                          activeMap.ourSide === 'red'
                            ? 'bg-rose-600 text-white'
                            : 'text-[#8E95A0] hover:text-[#ECEFF2]'
                        }`}
                      >
                        Красная
                      </button>
                    </div>
                  </div>

                  {isMultiMap && (
                    <>
                      <div className="flex flex-col gap-1 text-[10px] font-mono uppercase tracking-[0.06em] text-[#8E95A0]">
                        <span>Результат карты {activeMapIdx + 1}</span>
                        <div className="grid grid-cols-2 border border-[#262A30] bg-[#111315] rounded-[2px] overflow-hidden divide-x divide-[#262A30]">
                          <button
                            type="button"
                            onClick={() =>
                              updateMap(
                                activeMapIdx,
                                (m) => ({ ...m, result: 'win', played: true, touched: true }),
                                true
                              )
                            }
                            className={`py-2 text-xs font-mono font-bold transition-colors ${
                              activeMap.result === 'win'
                                ? 'bg-[#C6F02B] text-[#111315]'
                                : 'text-[#8E95A0] hover:text-[#ECEFF2]'
                            }`}
                          >
                            Победа
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              updateMap(
                                activeMapIdx,
                                (m) => ({ ...m, result: 'loss', played: true, touched: true }),
                                true
                              )
                            }
                            className={`py-2 text-xs font-mono font-bold transition-colors ${
                              activeMap.result === 'loss'
                                ? 'bg-rose-600 text-white'
                                : 'text-[#8E95A0] hover:text-[#ECEFF2]'
                            }`}
                          >
                            Поражение
                          </button>
                        </div>
                      </div>

                      <label className="flex flex-col gap-1 text-[10px] font-mono uppercase tracking-[0.06em] text-[#8E95A0]">
                        <span>Длит. карты (01:01)</span>
                        <input
                          inputMode="numeric"
                          maxLength={5}
                          placeholder="18:45"
                          value={activeMap.duration}
                          onChange={(e) =>
                            updateMap(activeMapIdx, (m) => ({
                              ...m,
                              played: true,
                              touched: true,
                              duration: maskDurationInput(e.target.value),
                            }))
                          }
                          className="px-2.5 py-2 text-xs font-mono text-center bg-[#111315] border border-[#262A30] rounded-[2px] text-[#ECEFF2] placeholder:text-[#5F6670] focus:outline-none focus:border-[#C6F02B]"
                        />
                      </label>

                      {activeMapIdx > 0 && (
                        <div className="flex flex-col gap-1 text-[10px] font-mono uppercase tracking-[0.06em] text-[#8E95A0]">
                          <span>Статус карты</span>
                          <button
                            type="button"
                            onClick={() =>
                              updateMap(
                                activeMapIdx,
                                (m) => ({ ...m, played: !m.played }),
                                true
                              )
                            }
                            className={`py-2 px-3 text-xs font-mono font-semibold border rounded-[2px] transition-colors ${
                              activeMap.played
                                ? 'border-[#262A30] bg-[#111315] text-[#D4D8DD] hover:border-rose-500/50 hover:text-rose-300'
                                : 'border-[#C6F02B]/60 bg-[#C6F02B]/10 text-[#C6F02B] hover:bg-[#C6F02B]/20'
                            }`}
                          >
                            {activeMap.played ? 'Пометить не сыгранной' : 'Включить карту'}
                          </button>
                        </div>
                      )}
                    </>
                  )}
                </div>

                {/* Section 3: Bans (5 blue left, 5 red right, exact order) */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div className="bg-[#111315] border border-[#262A30] rounded-[2px] p-3 space-y-2">
                    <div className="text-[10px] font-mono font-semibold uppercase tracking-[0.08em] text-sky-400">
                      Баны Синяя сторона (порядок 1–5)
                    </div>
                    <div className="space-y-1.5">
                      {[0, 1, 2, 3, 4].map((idx) => {
                        const champId = activeMap.blueBans[idx];
                        const champ = champId ? getChampion(champId) : undefined;
                        return (
                          <div key={`bb-${idx}`} className="flex items-center gap-2">
                            <span className="w-5 text-[11px] font-mono text-sky-400/80 text-center shrink-0">
                              {idx + 1}
                            </span>
                            <div className="flex-1 min-w-0 flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() =>
                                  setChampPicker({
                                    kind: 'blueBan',
                                    index: idx,
                                    title: `Синий бан ${idx + 1}`,
                                    selectedId: champId,
                                    clearLabel: 'Без бана',
                                    accent: 'sky',
                                    initialRole: 'all',
                                  })
                                }
                                className={`flex-1 min-w-0 h-9 px-2 inline-flex items-center justify-between gap-2 bg-[#15181C] border rounded-[2px] text-left transition-colors ${
                                  champ
                                    ? 'border-[#2E333B] hover:border-sky-400/70 text-[#ECEFF2]'
                                    : 'border-[#262A30] hover:border-sky-400/60 text-[#5F6670]'
                                }`}
                              >
                                <span className="flex items-center gap-2 min-w-0 flex-1">
                                  {champ ? (
                                    <ChampionBadge champion={champ} size="xs" className="w-6 h-6" />
                                  ) : (
                                    <span className="w-6 h-6 rounded-[2px] bg-[#111315] border border-dashed border-[#323740] shrink-0" />
                                  )}
                                  <span className="text-xs font-medium truncate">
                                    {champ ? champ.name : 'Выбрать бан...'}
                                  </span>
                                </span>
                                <ChevronDown className="w-3.5 h-3.5 text-[#5F6670] shrink-0" />
                              </button>
                              {champ && (
                                <button
                                  type="button"
                                  onClick={() => updateBan('blue', idx, '')}
                                  aria-label={`Убрать синий бан ${idx + 1}`}
                                  className="w-8 h-9 inline-flex items-center justify-center rounded-[2px] border border-[#262A30] bg-[#15181C] text-[#6F7782] hover:text-rose-400 hover:border-rose-500/40 shrink-0 transition-colors"
                                >
                                  <X className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  <div className="bg-[#111315] border border-[#262A30] rounded-[2px] p-3 space-y-2">
                    <div className="text-[10px] font-mono font-semibold uppercase tracking-[0.08em] text-rose-400">
                      Баны Красная сторона (порядок 1–5)
                    </div>
                    <div className="space-y-1.5">
                      {[0, 1, 2, 3, 4].map((idx) => {
                        const champId = activeMap.redBans[idx];
                        const champ = champId ? getChampion(champId) : undefined;
                        return (
                          <div key={`rb-${idx}`} className="flex items-center gap-2">
                            <span className="w-5 text-[11px] font-mono text-rose-400/80 text-center shrink-0">
                              {idx + 1}
                            </span>
                            <div className="flex-1 min-w-0 flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() =>
                                  setChampPicker({
                                    kind: 'redBan',
                                    index: idx,
                                    title: `Красный бан ${idx + 1}`,
                                    selectedId: champId,
                                    clearLabel: 'Без бана',
                                    accent: 'rose',
                                    initialRole: 'all',
                                  })
                                }
                                className={`flex-1 min-w-0 h-9 px-2 inline-flex items-center justify-between gap-2 bg-[#15181C] border rounded-[2px] text-left transition-colors ${
                                  champ
                                    ? 'border-[#2E333B] hover:border-rose-400/70 text-[#ECEFF2]'
                                    : 'border-[#262A30] hover:border-rose-400/60 text-[#5F6670]'
                                }`}
                              >
                                <span className="flex items-center gap-2 min-w-0 flex-1">
                                  {champ ? (
                                    <ChampionBadge champion={champ} size="xs" className="w-6 h-6" />
                                  ) : (
                                    <span className="w-6 h-6 rounded-[2px] bg-[#111315] border border-dashed border-[#323740] shrink-0" />
                                  )}
                                  <span className="text-xs font-medium truncate">
                                    {champ ? champ.name : 'Выбрать бан...'}
                                  </span>
                                </span>
                                <ChevronDown className="w-3.5 h-3.5 text-[#5F6670] shrink-0" />
                              </button>
                              {champ && (
                                <button
                                  type="button"
                                  onClick={() => updateBan('red', idx, '')}
                                  aria-label={`Убрать красный бан ${idx + 1}`}
                                  className="w-8 h-9 inline-flex items-center justify-center rounded-[2px] border border-[#262A30] bg-[#15181C] text-[#6F7782] hover:text-rose-400 hover:border-rose-500/40 shrink-0 transition-colors"
                                >
                                  <X className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>

                {/* Section 4: Our Players (5 default role slots, swappable) */}
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-[10px] font-mono uppercase tracking-[0.08em] font-semibold text-[#C6F02B]">
                      Наши игроки{' '}
                      {activeMap.ourSide === 'blue' ? 'Синяя сторона' : 'Красная сторона'}
                    </div>
                    <span className="text-[10px] text-[#8E95A0]">
                      Показатели в минуту в профиле и боте считаются автоматически по длительности карты
                    </span>
                  </div>

                  {activeMap.ourRows.map((row, idx) => (
                    <div key={row.role} className="bg-[#111315] border border-[#262A30] rounded-[2px] p-3 space-y-2.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <div className="inline-flex items-center gap-1.5 w-14 shrink-0 text-[11px] font-mono text-[#C6F02B]">
                          <RoleIcon role={row.role} className="w-3.5 h-3.5" />
                          <span>{ROLE_SHORT[row.role]}</span>
                        </div>

                        <TacticalSelect
                          ariaLabel={`Игрок на линии ${ROLE_SHORT[row.role]}`}
                          className="min-w-[155px] flex-1 sm:flex-initial"
                          menuMinWidth={200}
                          buttonClassName="h-8 font-medium"
                          value={row.playerId}
                          onChange={(val) => updateOurRow(idx, { playerId: val })}
                          options={players.map(
                            (p): TacticalSelectOption => ({
                              value: p.id,
                              label: p.nickname,
                              meta: p.role === 'sub' ? 'SUB' : ROLE_SHORT[p.role],
                              icon: <RoleIcon role={p.role} className="w-3.5 h-3.5" />,
                            })
                          )}
                        />

                        {(() => {
                          const champ = row.championId ? getChampion(row.championId) : undefined;
                          const playerNick = playerMap[row.playerId]?.nickname || '';
                          return (
                            <div className="flex items-center gap-1 min-w-[158px] flex-1 sm:flex-initial">
                              <button
                                type="button"
                                onClick={() =>
                                  setChampPicker({
                                    kind: 'our',
                                    index: idx,
                                    title: `${ROLE_SHORT[row.role]}${playerNick ? ` ${playerNick}` : ''}`,
                                    selectedId: row.championId,
                                    clearLabel: 'Без чемпиона',
                                    accent: 'lime',
                                    initialRole: row.role,
                                  })
                                }
                                className={`flex-1 min-w-0 h-8 px-2 inline-flex items-center justify-between gap-2 bg-[#15181C] border rounded-[2px] text-left transition-colors ${
                                  champ
                                    ? 'border-[#2E333B] hover:border-[#C6F02B]/70 text-[#ECEFF2]'
                                    : 'border-[#262A30] hover:border-[#C6F02B]/60 text-[#5F6670]'
                                }`}
                              >
                                <span className="flex items-center gap-1.5 min-w-0 flex-1">
                                  {champ ? (
                                    <ChampionBadge champion={champ} size="xs" className="w-5 h-5" />
                                  ) : (
                                    <span className="w-5 h-5 rounded-[2px] bg-[#111315] border border-dashed border-[#323740] shrink-0" />
                                  )}
                                  <span className="text-xs font-medium truncate">
                                    {champ ? champ.name : 'Чемпион...'}
                                  </span>
                                </span>
                                <ChevronDown className="w-3.5 h-3.5 text-[#5F6670] shrink-0" />
                              </button>
                              {champ && (
                                <button
                                  type="button"
                                  onClick={() => updateOurRow(idx, { championId: '' })}
                                  aria-label={`Убрать чемпиона на ${ROLE_SHORT[row.role]}`}
                                  className="w-7 h-8 inline-flex items-center justify-center rounded-[2px] border border-[#262A30] bg-[#15181C] text-[#6F7782] hover:text-rose-400 hover:border-rose-500/40 shrink-0 transition-colors"
                                >
                                  <X className="w-3 h-3" />
                                </button>
                              )}
                            </div>
                          );
                        })()}

                        <TacticalSelect
                          ariaLabel="Медаль"
                          accent="amber"
                          className="w-[104px] shrink-0"
                          menuMinWidth={112}
                          buttonClassName="h-8 text-[11px]"
                          value={row.medal}
                          onChange={(val) =>
                            updateOurRow(idx, { medal: val as MatchMedal })
                          }
                          options={[
                            { value: 'none', label: 'Нет' },
                            { value: 'MVP', label: 'MVP' },
                            { value: 'SVP', label: 'SVP' },
                          ]}
                        />

                        <TacticalSelect
                          ariaLabel="Оценка"
                          accent="orange"
                          className="w-[96px] shrink-0"
                          menuMinWidth={104}
                          buttonClassName="h-8 text-[11px]"
                          value={row.grade}
                          onChange={(val) =>
                            updateOurRow(idx, { grade: val as MatchGrade })
                          }
                          options={[
                            { value: 'none', label: 'Нет' },
                            { value: 'S', label: 'S' },
                            { value: 'A', label: 'A' },
                          ]}
                        />
                      </div>

                      <div className="grid grid-cols-3 sm:grid-cols-7 gap-1.5">
                        <StatNumInput
                          label="Убийства"
                          value={row.kills}
                          onChange={(v) => updateOurRow(idx, { kills: v })}
                        />
                        <StatNumInput
                          label="Смерти"
                          value={row.deaths}
                          onChange={(v) => updateOurRow(idx, { deaths: v })}
                        />
                        <StatNumInput
                          label="Содействия"
                          value={row.assists}
                          onChange={(v) => updateOurRow(idx, { assists: v })}
                        />
                        <StatNumInput
                          label="Золото"
                          value={row.gold}
                          onChange={(v) => updateOurRow(idx, { gold: v })}
                        />
                        <StatNumInput
                          label="Нанёс урона"
                          value={row.damageDealt}
                          onChange={(v) => updateOurRow(idx, { damageDealt: v })}
                        />
                        <StatNumInput
                          label="Получил урона"
                          value={row.damageTaken}
                          onChange={(v) => updateOurRow(idx, { damageTaken: v })}
                        />
                        <StatNumInput
                          label="Урон башням"
                          value={row.turretDamage}
                          onChange={(v) => updateOurRow(idx, { turretDamage: v })}
                        />
                      </div>
                    </div>
                  ))}
                </div>

                {/* Section 5: Enemy Players (5 matching roles) */}
                <div className="space-y-2.5">
                  <div className="text-[10px] font-mono uppercase tracking-[0.08em] font-semibold text-rose-400">
                    Вражеские игроки{' '}
                    {enemySide === 'blue' ? 'Синяя сторона' : 'Красная сторона'}
                  </div>

                  {activeMap.enemyRows.map((row, idx) => (
                    <div key={`en-${row.role}`} className="bg-[#111315] border border-[#262A30] rounded-[2px] p-3 space-y-2.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <div className="inline-flex items-center gap-1.5 w-14 shrink-0 text-[11px] font-mono text-[#8E95A0]">
                          <RoleIcon role={row.role} className="w-3.5 h-3.5" />
                          <span>{ROLE_SHORT[row.role]}</span>
                        </div>

                        <input
                          maxLength={40}
                          placeholder="Никнейм соперника"
                          value={row.nickname}
                          onChange={(e) => updateEnemyRow(idx, { nickname: e.target.value })}
                          className="px-2.5 py-1.5 text-xs bg-[#15181C] border border-[#262A30] rounded-[2px] text-[#ECEFF2] placeholder:text-[#5F6670] focus:outline-none focus:border-rose-500"
                        />

                        {(() => {
                          const champ = row.championId ? getChampion(row.championId) : undefined;
                          const nick = row.nickname.trim();
                          return (
                            <div className="flex items-center gap-1 min-w-[158px] flex-1 sm:flex-initial">
                              <button
                                type="button"
                                onClick={() =>
                                  setChampPicker({
                                    kind: 'enemy',
                                    index: idx,
                                    title: `Соперник ${ROLE_SHORT[row.role]}${nick ? ` ${nick}` : ''}`,
                                    selectedId: row.championId,
                                    clearLabel: 'Без чемпиона',
                                    accent: 'rose',
                                    initialRole: row.role,
                                  })
                                }
                                className={`flex-1 min-w-0 h-8 px-2 inline-flex items-center justify-between gap-2 bg-[#15181C] border rounded-[2px] text-left transition-colors ${
                                  champ
                                    ? 'border-[#2E333B] hover:border-rose-400/70 text-[#ECEFF2]'
                                    : 'border-[#262A30] hover:border-rose-400/60 text-[#5F6670]'
                                }`}
                              >
                                <span className="flex items-center gap-1.5 min-w-0 flex-1">
                                  {champ ? (
                                    <ChampionBadge champion={champ} size="xs" className="w-5 h-5" />
                                  ) : (
                                    <span className="w-5 h-5 rounded-[2px] bg-[#111315] border border-dashed border-[#323740] shrink-0" />
                                  )}
                                  <span className="text-xs font-medium truncate">
                                    {champ ? champ.name : 'Чемпион...'}
                                  </span>
                                </span>
                                <ChevronDown className="w-3.5 h-3.5 text-[#5F6670] shrink-0" />
                              </button>
                              {champ && (
                                <button
                                  type="button"
                                  onClick={() => updateEnemyRow(idx, { championId: '' })}
                                  aria-label={`Убрать чемпиона соперника на ${ROLE_SHORT[row.role]}`}
                                  className="w-7 h-8 inline-flex items-center justify-center rounded-[2px] border border-[#262A30] bg-[#15181C] text-[#6F7782] hover:text-rose-400 hover:border-rose-500/40 shrink-0 transition-colors"
                                >
                                  <X className="w-3 h-3" />
                                </button>
                              )}
                            </div>
                          );
                        })()}

                        <TacticalSelect
                          ariaLabel="Медаль соперника"
                          accent="amber"
                          className="w-[104px] shrink-0"
                          menuMinWidth={112}
                          buttonClassName="h-8 text-[11px]"
                          value={row.medal}
                          onChange={(val) =>
                            updateEnemyRow(idx, { medal: val as MatchMedal })
                          }
                          options={[
                            { value: 'none', label: 'Нет' },
                            { value: 'MVP', label: 'MVP' },
                            { value: 'SVP', label: 'SVP' },
                          ]}
                        />

                        <TacticalSelect
                          ariaLabel="Оценка соперника"
                          accent="orange"
                          className="w-[96px] shrink-0"
                          menuMinWidth={104}
                          buttonClassName="h-8 text-[11px]"
                          value={row.grade}
                          onChange={(val) =>
                            updateEnemyRow(idx, { grade: val as MatchGrade })
                          }
                          options={[
                            { value: 'none', label: 'Нет' },
                            { value: 'S', label: 'S' },
                            { value: 'A', label: 'A' },
                          ]}
                        />
                      </div>

                      <div className="grid grid-cols-3 sm:grid-cols-7 gap-1.5">
                        <StatNumInput
                          label="Убийства"
                          value={row.kills}
                          onChange={(v) => updateEnemyRow(idx, { kills: v })}
                        />
                        <StatNumInput
                          label="Смерти"
                          value={row.deaths}
                          onChange={(v) => updateEnemyRow(idx, { deaths: v })}
                        />
                        <StatNumInput
                          label="Содействия"
                          value={row.assists}
                          onChange={(v) => updateEnemyRow(idx, { assists: v })}
                        />
                        <StatNumInput
                          label="Золото"
                          value={row.gold}
                          onChange={(v) => updateEnemyRow(idx, { gold: v })}
                        />
                        <StatNumInput
                          label="Нанёс урона"
                          value={row.damageDealt}
                          onChange={(v) => updateEnemyRow(idx, { damageDealt: v })}
                        />
                        <StatNumInput
                          label="Получил урона"
                          value={row.damageTaken}
                          onChange={(v) => updateEnemyRow(idx, { damageTaken: v })}
                        />
                        <StatNumInput
                          label="Урон башням"
                          value={row.turretDamage}
                          onChange={(v) => updateEnemyRow(idx, { turretDamage: v })}
                        />
                      </div>
                    </div>
                  ))}
                </div>

                {isMultiMap && (
                  <textarea
                    maxLength={400}
                    rows={2}
                    placeholder={`Заметка к карте ${activeMapIdx + 1} (необязательно)`}
                    value={activeMap.notes}
                    onChange={(e) =>
                      updateMap(activeMapIdx, (m) => ({
                        ...m,
                        played: true,
                        touched: Boolean(e.target.value.trim()) || m.touched,
                        notes: e.target.value,
                      }))
                    }
                    className="w-full px-3 py-2 text-xs bg-[#111315] border border-[#262A30] rounded-[2px] text-[#ECEFF2] placeholder:text-[#5F6670] focus:outline-none focus:border-[#C6F02B] resize-none"
                  />
                )}
              </div>

              <textarea
                maxLength={400}
                rows={2}
                placeholder="Заметка к матчу (необязательно)"
                value={form.notes}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
                className="w-full px-3 py-2 text-xs bg-[#111315] border border-[#262A30] rounded-[2px] text-[#ECEFF2] placeholder:text-[#5F6670] focus:outline-none focus:border-[#C6F02B] resize-none"
              />
            </div>

            {/* Footer */}
            <div className="px-4 sm:px-6 py-3 border-t border-[#262A30] bg-[#131619] flex flex-wrap items-center justify-between gap-2 shrink-0">
              <button
                type="button"
                onClick={handleDiscardDraft}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs text-[#8E95A0] hover:text-rose-400 rounded-[2px] transition-colors"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Очистить черновик</span>
              </button>

              <div className="w-full sm:w-auto flex flex-col sm:flex-row sm:items-center gap-2.5 sm:gap-3">
                <label className="inline-flex items-center gap-2 text-xs text-[#D4D8DD] cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={sendCardOnSave}
                    onChange={(e) => setSendCardOnSave(e.target.checked)}
                    className="w-3.5 h-3.5 rounded-[2px] border border-[#3A404A] bg-[#111315] accent-[#C6F02B]"
                  />
                  <span>Отправить PNG в Telegram</span>
                </label>
                <div className="flex items-center justify-between sm:justify-end gap-2">
                  <button
                    type="button"
                    onClick={handleCloseKeepDraft}
                    className="px-3 sm:px-4 py-2 text-xs font-medium text-[#D4D8DD] hover:text-[#ECEFF2] rounded-[2px]"
                  >
                    <span className="sm:hidden">В черновик</span>
                    <span className="hidden sm:inline">Закрыть (сохранить черновик)</span>
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="px-4 sm:px-5 py-2 text-xs font-mono font-bold uppercase tracking-[0.08em] text-[#111315] bg-[#C6F02B] hover:bg-[#D4F750] rounded-[2px] disabled:opacity-60 whitespace-nowrap"
                  >
                    {saving ? 'Сохраняю…' : 'Сохранить матч'}
                  </button>
                </div>
              </div>
            </div>
          </form>
        </div>,
          document.body
        )}

      {champPicker && (
        <ChampionPickerModal
          open
          title={champPicker.title}
          selectedId={champPicker.selectedId}
          clearLabel={champPicker.clearLabel}
          accent={champPicker.accent}
          initialRole={champPicker.initialRole}
          usedTags={(() => {
            const tags: Record<string, UsedChampionTag> = {};
            activeMap.blueBans.forEach((id) => {
              if (id) tags[id] = { label: 'БАН', tone: 'sky' };
            });
            activeMap.redBans.forEach((id) => {
              if (id) tags[id] = { label: 'БАН', tone: 'rose' };
            });
            activeMap.ourRows.forEach((r) => {
              if (r.championId) tags[r.championId] = { label: ROLE_SHORT[r.role], tone: 'lime' };
            });
            activeMap.enemyRows.forEach((r) => {
              if (r.championId) tags[r.championId] = { label: 'ВРАГ', tone: 'rose' };
            });
            return tags;
          })()}
          onSelect={(val) => {
            if (champPicker.kind === 'blueBan') updateBan('blue', champPicker.index, val);
            else if (champPicker.kind === 'redBan') updateBan('red', champPicker.index, val);
            else if (champPicker.kind === 'our') updateOurRow(champPicker.index, { championId: val });
            else updateEnemyRow(champPicker.index, { championId: val });
          }}
          onClose={() => setChampPicker(null)}
        />
      )}
    </div>
  );
}

function StatNumInput({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number;
  onChange: (n: number) => void;
}) {
  return (
    <label className="flex flex-col gap-0.5 text-[10px] text-[#8E95A0]">
      <span className="truncate">{label}</span>
      <input
        type="number"
        min={0}
        max={999999}
        value={value === 0 ? '' : value}
        placeholder="0"
        onChange={(e) => {
          const parsed = Number(e.target.value);
          onChange(Number.isFinite(parsed) && parsed >= 0 ? Math.min(999999, Math.floor(parsed)) : 0);
        }}
        className="w-full px-2 py-1.5 text-xs font-mono tabular-nums bg-[#15181C] border border-[#262A30] rounded-[2px] text-[#ECEFF2] placeholder:text-[#5F6670] focus:outline-none focus:border-[#C6F02B]"
      />
    </label>
  );
}
