import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Clock,
  Edit3,
  Plus,
  RotateCcw,
  Save,
  Trash2,
  Trophy,
  X,
} from 'lucide-react';
import { CHAMPIONS, getChampion } from '../data/champions';
import { parseDurationSeconds } from '../lib/stats';
import type {
  EnemyMatchStat,
  LaneRole,
  MatchGrade,
  MatchMedal,
  MatchResultRecord,
  PlayerMatchStat,
  PlayerProfile,
  TeamSide,
} from '../types';
import { LANE_ORDER, ROLE_SHORT } from '../types';
import { ChampionBadge } from './ChampionBadge';
import { PlayerAvatar } from './PlayerAvatar';
import { RoleIcon } from './RoleIcon';

interface MatchesViewProps {
  matches: MatchResultRecord[];
  players: PlayerProfile[];
  isAdmin: boolean;
  onSaveMatch: (match: MatchResultRecord) => Promise<{ ok: boolean; message?: string }>;
  onDeleteMatch: (id: string) => Promise<{ ok: boolean; message?: string }>;
  onOpenPlayer: (id: string) => void;
}

const MATCH_DRAFT_STORAGE_KEY = 'iron_mantis_match_draft_v1';

const SORTED_CHAMPIONS = [...CHAMPIONS].sort((a, b) => a.name.localeCompare(b.name, 'ru'));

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
}

interface MatchFormDraft {
  editingId: string;
  isEdit: boolean;
  tournament: string;
  dateText: string; // DD.MM.YYYY
  format: 'BO1' | 'BO3' | 'BO5';
  ourSide: TeamSide;
  opponent: string;
  blueBans: string[]; // length 5
  redBans: string[]; // length 5
  result: 'win' | 'loss';
  scoreOur: string;
  scoreEnemy: string;
  duration: string; // MM:SS
  notes: string;
  ourRows: OurRowForm[]; // length 5
  enemyRows: EnemyRowForm[]; // length 5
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
  };
}

function createBlankDraft(players: PlayerProfile[]): MatchFormDraft {
  return {
    editingId: `m_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    isEdit: false,
    tournament: '',
    dateText: isoToDateInput(new Date().toISOString()),
    format: 'BO1',
    ourSide: 'blue',
    opponent: '',
    blueBans: ['', '', '', '', ''],
    redBans: ['', '', '', '', ''],
    result: 'win',
    scoreOur: '1',
    scoreEnemy: '0',
    duration: '',
    notes: '',
    ourRows: LANE_ORDER.map((role) => createEmptyOurRow(role, defaultPlayerForRole(players, role))),
    enemyRows: LANE_ORDER.map((role) => createEmptyEnemyRow(role)),
    savedAt: new Date().toISOString(),
  };
}

function matchToDraft(match: MatchResultRecord, players: PlayerProfile[]): MatchFormDraft {
  const formatVal: 'BO1' | 'BO3' | 'BO5' =
    match.format === 'BO3' || match.format === 'BO5' ? match.format : 'BO1';
  const scoreParts = (match.score || '').split(':');
  const scoreOur =
    match.scoreOur !== undefined
      ? String(match.scoreOur)
      : scoreParts[0]?.trim() || (match.result === 'win' ? '1' : '0');
  const scoreEnemy =
    match.scoreEnemy !== undefined
      ? String(match.scoreEnemy)
      : scoreParts[1]?.trim() || (match.result === 'win' ? '0' : '1');
  const durMin = parseDurationSeconds(match.duration) / 60;

  const ourRows: OurRowForm[] = LANE_ORDER.map((role, idx) => {
    const byRole = match.playerStats.find((s) => s.role === role);
    const byPlayerRole = match.playerStats.find((s) => {
      const p = players.find((pl) => pl.id === s.playerId);
      return !s.role && p?.role === role;
    });
    const st = byRole || byPlayerRole || match.playerStats[idx];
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
    const st = match.enemyStats?.find((e) => e.role === role);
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
    };
  });

  const normalizeBans = (arr?: string[]) =>
    [0, 1, 2, 3, 4].map((i) => (Array.isArray(arr) && typeof arr[i] === 'string' ? arr[i] : ''));

  return {
    editingId: match.id,
    isEdit: true,
    tournament: match.tournament || '',
    dateText: isoToDateInput(match.playedAt),
    format: formatVal,
    ourSide: match.ourSide === 'red' ? 'red' : 'blue',
    opponent: match.opponent || '',
    blueBans: normalizeBans(match.blueBans),
    redBans: normalizeBans(match.redBans),
    result: match.result === 'loss' ? 'loss' : 'win',
    scoreOur,
    scoreEnemy,
    duration: match.duration || '',
    notes: match.notes || '',
    ourRows,
    enemyRows,
    savedAt: new Date().toISOString(),
  };
}

function loadStoredDraft(): MatchFormDraft | null {
  try {
    const raw = window.localStorage.getItem(MATCH_DRAFT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<MatchFormDraft>;
    if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.ourRows)) return null;
    if (parsed.ourRows.length !== 5 || !Array.isArray(parsed.enemyRows) || parsed.enemyRows.length !== 5) {
      return null;
    }
    return parsed as MatchFormDraft;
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
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yyyy = d.getFullYear();
  return `${dd}.${mm}.${yyyy}`;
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
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState<MatchFormDraft>(() => createBlankDraft(players));
  const [hasSavedDraft, setHasSavedDraft] = useState<boolean>(() =>
    isAdmin ? Boolean(loadStoredDraft()) : false
  );
  const [restoredNotice, setRestoredNotice] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);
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

  const openCreateOrResume = (preferDraft: boolean) => {
    if (!isAdmin) return;
    setErrorText(null);
    const saved = loadStoredDraft();
    if (preferDraft && saved) {
      skipPersistOnce.current = true;
      setForm(saved);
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

  const updateBan = (side: TeamSide, index: number, champId: string) => {
    setForm((prev) => {
      const key = side === 'blue' ? 'blueBans' : 'redBans';
      const next = [...prev[key]];
      next[index] = champId;
      return { ...prev, [key]: next };
    });
  };

  const updateOurRow = (index: number, patch: Partial<OurRowForm>) => {
    setForm((prev) => ({
      ...prev,
      ourRows: prev.ourRows.map((row, idx) => (idx === index ? { ...row, ...patch } : row)),
    }));
  };

  const updateEnemyRow = (index: number, patch: Partial<EnemyRowForm>) => {
    setForm((prev) => ({
      ...prev,
      enemyRows: prev.enemyRows.map((row, idx) => (idx === index ? { ...row, ...patch } : row)),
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

    const cleanDuration = form.duration.trim();
    if (cleanDuration && !/^\d{1,3}:[0-5]\d$/.test(cleanDuration)) {
      setErrorText('Введите длительность в формате ММ:СС (например, 18:45)');
      return;
    }

    const scoreOur = Math.max(0, Math.min(99, parseInt(form.scoreOur || '0', 10) || 0));
    const scoreEnemy = Math.max(0, Math.min(99, parseInt(form.scoreEnemy || '0', 10) || 0));

    // Guard against duplicate roster player selection in our 5 rows
    const pickedIds = form.ourRows.map((r) => r.playerId).filter(Boolean);
    if (new Set(pickedIds).size !== pickedIds.length) {
      setErrorText('Один и тот же игрок нашей команды выбран дважды');
      return;
    }

    const durMin = parseDurationSeconds(cleanDuration) / 60;
    const playerStats: PlayerMatchStat[] = form.ourRows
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

    const enemyStats: EnemyMatchStat[] = form.enemyRows.map((r) => ({
      role: r.role,
      nickname: r.nickname.trim(),
      ...(r.championId ? { championId: r.championId } : {}),
      kills: r.kills,
      deaths: r.deaths,
      assists: r.assists,
      gold: r.gold,
      damageDealt: r.damageDealt,
      damageTaken: r.damageTaken,
      turretDamage: r.turretDamage,
    }));

    const nowIso = new Date().toISOString();
    const existing = form.isEdit ? matches.find((m) => m.id === form.editingId) : undefined;
    const payload: MatchResultRecord = {
      id: form.editingId,
      title: `Iron Mantis vs ${opponent}`,
      opponent,
      tournament: form.tournament.trim(),
      playedAt: playedAtIso,
      format: form.format,
      ourSide: form.ourSide,
      blueBans: form.blueBans.slice(0, 5),
      redBans: form.redBans.slice(0, 5),
      result: form.result,
      score: `${scoreOur}:${scoreEnemy}`,
      scoreOur,
      scoreEnemy,
      ...(cleanDuration ? { duration: cleanDuration } : {}),
      notes: form.notes.trim(),
      playerStats,
      enemyStats,
      createdAt: existing?.createdAt || nowIso,
      updatedAt: nowIso,
    };

    setSaving(true);
    setErrorText(null);
    const res = await onSaveMatch(payload);
    setSaving(false);
    if (!res.ok) {
      setErrorText(res.message || 'Не удалось сохранить матч');
      return;
    }

    clearStoredDraft();
    setHasSavedDraft(false);
    setRestoredNotice(false);
    setExpandedId(payload.id);
    setModalOpen(false);
  };

  const handleDelete = async (id: string) => {
    if (!isAdmin) return;
    const res = await onDeleteMatch(id);
    if (res.ok && expandedId === id) {
      setExpandedId(null);
    }
  };

  const enemySide: TeamSide = form.ourSide === 'blue' ? 'red' : 'blue';

  return (
    <div className="space-y-5 sm:space-y-7">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-1">
        <div className="inline-flex items-center gap-2.5">
          <Trophy className="w-5 h-5 text-[#22C55E]" />
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-wide text-white">
            Матчи
          </h1>
          {matches.length > 0 && (
            <span className="ml-1 text-xs font-mono tabular-nums text-[#9AA5B1]">
              <span className="text-[#4ADE80]">{winsCount}W</span>
              <span className="mx-1 text-white/20">/</span>
              <span className="text-red-400">{lossesCount}L</span>
            </span>
          )}
        </div>

        {isAdmin && (
          <div className="flex items-center gap-2">
            {hasSavedDraft && (
              <button
                type="button"
                onClick={() => openCreateOrResume(true)}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-amber-200 bg-amber-500/18 hover:bg-amber-500/28 rounded-lg transition-colors"
              >
                <Save className="w-3.5 h-3.5" />
                <span>Черновик</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => openCreateOrResume(false)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#16A34A] hover:bg-[#15803D] rounded-lg transition-colors"
            >
              <Plus className="w-4 h-4" />
              <span>Добавить матч</span>
            </button>
          </div>
        )}
      </div>

      {/* Persistent unsaved draft banner */}
      {isAdmin && hasSavedDraft && !modalOpen && (
        <div className="px-4 py-3 rounded-xl bg-amber-500/12 border border-amber-500/25 flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs text-amber-100">
            Есть несохранённый черновик матча — вы можете продолжить заполнение.
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => openCreateOrResume(true)}
              className="px-3 py-1.5 text-xs font-semibold text-[#0B0E11] bg-amber-400 hover:bg-amber-300 rounded-lg transition-colors"
            >
              Продолжить
            </button>
            <button
              type="button"
              onClick={handleDiscardDraft}
              className="px-2.5 py-1.5 text-xs text-amber-200/80 hover:text-white rounded-lg"
            >
              Очистить
            </button>
          </div>
        </div>
      )}

      {/* Matches List */}
      {matches.length === 0 ? (
        <div className="bg-[#12161B] rounded-2xl px-5 py-12 text-center space-y-2">
          <Trophy className="w-8 h-8 text-[#525D6A] mx-auto" />
          <div className="text-sm font-medium text-[#C4CCD4]">
            Результаты матчей пока не добавлены
          </div>
          {isAdmin && (
            <div className="text-xs text-[#7A8694]">
              Нажмите «Добавить матч», чтобы внести счёт и статистику — профили игроков обновятся автоматически.
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {matches.map((match) => {
            const isWin = match.result === 'win';
            const expanded = expandedId === match.id;
            const matchOurSide: TeamSide = match.ourSide === 'red' ? 'red' : 'blue';
            const matchEnemySide: TeamSide = matchOurSide === 'blue' ? 'red' : 'blue';
            const blueBans = match.blueBans || [];
            const redBans = match.redBans || [];
            const hasBans = blueBans.some(Boolean) || redBans.some(Boolean);
            const hasEnemies = (match.enemyStats || []).some(
              (e) => e.nickname || e.championId || e.kills || e.deaths || e.assists || e.gold
            );
            const durMin = parseDurationSeconds(match.duration) / 60;

            return (
              <section key={match.id} className="bg-[#12161B] rounded-2xl overflow-hidden">
                <div className="p-4 sm:p-5 flex items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => setExpandedId(expanded ? null : match.id)}
                    className="flex-1 min-w-0 flex items-center gap-3 sm:gap-4 text-left"
                  >
                    <div
                      className={`w-12 sm:w-14 h-12 sm:h-14 rounded-xl flex flex-col items-center justify-center shrink-0 font-mono ${
                        isWin
                          ? 'bg-[#16A34A]/18 text-[#4ADE80]'
                          : 'bg-red-500/15 text-red-400'
                      }`}
                    >
                      <span className="text-base sm:text-lg font-bold leading-none tabular-nums">
                        {match.score}
                      </span>
                      <span className="text-[9px] uppercase tracking-wider mt-1">
                        {isWin ? 'WIN' : 'LOSS'}
                      </span>
                    </div>

                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        <h2 className="font-display text-lg sm:text-xl font-semibold text-white tracking-wide truncate">
                          Iron Mantis vs {match.opponent}
                        </h2>
                        <span className="text-[11px] font-mono text-[#7A8694]">
                          {FORMAT_LABEL_MAP[match.format] || match.format}
                        </span>
                        {match.ourSide && (
                          <span
                            className={`text-[10px] font-semibold px-1.5 py-0.5 rounded ${
                              matchOurSide === 'blue'
                                ? 'bg-sky-500/15 text-sky-300'
                                : 'bg-rose-500/15 text-rose-300'
                            }`}
                          >
                            {matchOurSide === 'blue' ? 'Синяя' : 'Красная'}
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-[#9AA5B1] flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
                        <span>{formatMatchDateShort(match.playedAt)}</span>
                        {match.duration && (
                          <>
                            <span className="text-white/20">·</span>
                            <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                              <Clock className="w-3 h-3 text-[#7A8694]" />
                              {match.duration}
                            </span>
                          </>
                        )}
                        {match.tournament && (
                          <>
                            <span className="text-white/20">·</span>
                            <span className="truncate">{match.tournament}</span>
                          </>
                        )}
                      </div>
                    </div>

                    <span className="w-8 h-8 inline-flex items-center justify-center rounded-lg text-[#7A8694] shrink-0">
                      {expanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                    </span>
                  </button>

                  {isAdmin && (
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => openEdit(match)}
                        aria-label="Редактировать матч"
                        className="w-8 h-8 inline-flex items-center justify-center rounded-lg bg-white/6 hover:bg-white/12 text-[#C4CCD4] hover:text-white"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDelete(match.id)}
                        aria-label="Удалить матч"
                        className="w-8 h-8 inline-flex items-center justify-center rounded-lg bg-white/6 hover:bg-red-500/20 text-[#9AA5B1] hover:text-red-400"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>

                {expanded && (
                  <div className="px-3 sm:px-5 pb-4 sm:pb-5 pt-2 border-t border-white/6 space-y-4">
                    {match.notes && (
                      <p className="text-xs text-[#C4CCD4] leading-relaxed">{match.notes}</p>
                    )}

                    {/* Bans Row */}
                    {hasBans && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div className="bg-[#0B0E11] rounded-xl p-3 space-y-2">
                          <div className="text-[10px] uppercase tracking-wider font-semibold text-sky-300">
                            Баны · Синяя сторона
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
                                    <div className="w-7 h-7 rounded-md bg-white/[0.04] flex items-center justify-center text-[10px] font-mono text-[#525D6A]">
                                      {idx + 1}
                                    </div>
                                  )}
                                  <span className="absolute -bottom-1 -right-1 w-3.5 h-3.5 rounded-full bg-[#0B0E11] text-[8px] font-mono text-[#9AA5B1] flex items-center justify-center">
                                    {idx + 1}
                                  </span>
                                </div>
                              );
                            })}
                          </div>
                        </div>

                        <div className="bg-[#0B0E11] rounded-xl p-3 space-y-2">
                          <div className="text-[10px] uppercase tracking-wider font-semibold text-rose-300">
                            Баны · Красная сторона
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
                                    <div className="w-7 h-7 rounded-md bg-white/[0.04] flex items-center justify-center text-[10px] font-mono text-[#525D6A]">
                                      {idx + 1}
                                    </div>
                                  )}
                                  <span className="absolute -bottom-1 -right-1 w-3.5 h-3.5 rounded-full bg-[#0B0E11] text-[8px] font-mono text-[#9AA5B1] flex items-center justify-center">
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
                      <div className="flex items-center justify-between text-[11px] uppercase tracking-wider font-semibold">
                        <span className={matchOurSide === 'blue' ? 'text-sky-300' : 'text-rose-300'}>
                          Iron Mantis · {matchOurSide === 'blue' ? 'Синяя сторона' : 'Красная сторона'}
                        </span>
                      </div>
                      {match.playerStats.length === 0 ? (
                        <div className="py-4 text-xs text-[#7A8694] text-center">
                          Статистика игроков для этого матча не заполнена
                        </div>
                      ) : (
                        <div className="overflow-x-auto -mx-1 px-1">
                          <table className="w-full text-left border-collapse min-w-[700px]">
                            <thead>
                              <tr className="text-[10px] uppercase tracking-wider text-[#7A8694] border-b border-white/6">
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
                            <tbody className="divide-y divide-white/[0.04] text-xs">
                              {match.playerStats.map((st) => {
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
                                  <tr key={`${st.playerId}-${roleVal}`} className="hover:bg-white/[0.02]">
                                    <td className="py-2.5 pr-3">
                                      <button
                                        type="button"
                                        onClick={() => onOpenPlayer(st.playerId)}
                                        className="inline-flex items-center gap-2.5 text-left hover:text-[#4ADE80] transition-colors"
                                      >
                                        {champ ? (
                                          <ChampionBadge champion={champ} size="xs" />
                                        ) : (
                                          <PlayerAvatar
                                            playerId={st.playerId}
                                            nickname={pl?.nickname || st.playerId}
                                            isCaptain={pl?.isCaptain}
                                            className="w-7 h-7 rounded-md"
                                            crownClassName="w-3 h-3 p-[1.5px]"
                                          />
                                        )}
                                        <div className="min-w-0">
                                          <div className="font-medium text-white truncate max-w-[160px]">
                                            {pl?.nickname || st.playerId}
                                          </div>
                                          <div className="text-[10px] font-mono text-[#7A8694] inline-flex items-center gap-1">
                                            <RoleIcon role={roleVal} className="w-3 h-3 text-[#22C55E]" />
                                            <span>
                                              {ROLE_SHORT[roleVal]}
                                              {champ ? ` · ${champ.name}` : ''}
                                            </span>
                                          </div>
                                        </div>
                                      </button>
                                    </td>
                                    <td className="py-2.5 px-2 text-center font-mono whitespace-nowrap">
                                      {st.medal !== 'none' && (
                                        <span
                                          className={`inline-block mr-1 px-1.5 py-0.5 rounded text-[10px] font-bold ${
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
                                          className={`inline-block px-1.5 py-0.5 rounded text-[10px] font-bold ${
                                            st.grade === 'S'
                                              ? 'bg-orange-500/20 text-orange-300'
                                              : 'bg-yellow-500/20 text-yellow-200'
                                          }`}
                                        >
                                          {st.grade}
                                        </span>
                                      )}
                                      {st.medal === 'none' && st.grade === 'none' && (
                                        <span className="text-[#525D6A]">—</span>
                                      )}
                                    </td>
                                    <td className="py-2.5 px-2 text-right font-mono tabular-nums text-[#E6EAEF]">
                                      {st.kills}/{st.deaths}/{st.assists}
                                    </td>
                                    <td className="py-2.5 px-2 text-right font-mono tabular-nums text-[#4ADE80]">
                                      {kdaVal.toFixed(2)}
                                    </td>
                                    <td className="py-2.5 px-2 text-right font-mono tabular-nums text-amber-200">
                                      {fmtNum(goldShow)}
                                    </td>
                                    <td className="py-2.5 px-2 text-right font-mono tabular-nums text-[#E6EAEF]">
                                      {fmtNum(dmgShow)}
                                    </td>
                                    <td className="py-2.5 px-2 text-right font-mono tabular-nums text-[#C4CCD4]">
                                      {fmtNum(takenShow)}
                                    </td>
                                    <td className="py-2.5 pl-2 text-right font-mono tabular-nums text-[#C4CCD4]">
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
                      <div className="space-y-1.5 pt-2 border-t border-white/[0.04]">
                        <div className="text-[11px] uppercase tracking-wider font-semibold">
                          <span className={matchEnemySide === 'blue' ? 'text-sky-300' : 'text-rose-300'}>
                            {match.opponent} ·{' '}
                            {matchEnemySide === 'blue' ? 'Синяя сторона' : 'Красная сторона'}
                          </span>
                        </div>
                        <div className="overflow-x-auto -mx-1 px-1">
                          <table className="w-full text-left border-collapse min-w-[660px]">
                            <thead>
                              <tr className="text-[10px] uppercase tracking-wider text-[#7A8694] border-b border-white/6">
                                <th className="py-2 pr-3 font-medium">Игрок</th>
                                <th className="py-2 px-2 font-medium text-right">K / D / A</th>
                                <th className="py-2 px-2 font-medium text-right">KDA</th>
                                <th className="py-2 px-2 font-medium text-right">Золото</th>
                                <th className="py-2 px-2 font-medium text-right">Урон</th>
                                <th className="py-2 px-2 font-medium text-right">Принял</th>
                                <th className="py-2 pl-2 font-medium text-right">Башни</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-white/[0.04] text-xs">
                              {(match.enemyStats || []).map((en) => {
                                const champ = en.championId ? getChampion(en.championId) : undefined;
                                const kdaVal = (en.kills + en.assists) / Math.max(1, en.deaths);
                                return (
                                  <tr key={en.role} className="hover:bg-white/[0.02]">
                                    <td className="py-2.5 pr-3">
                                      <div className="inline-flex items-center gap-2.5">
                                        {champ ? (
                                          <ChampionBadge champion={champ} size="xs" />
                                        ) : (
                                          <div className="w-7 h-7 rounded-md bg-white/[0.06] flex items-center justify-center">
                                            <RoleIcon role={en.role} className="w-3.5 h-3.5 text-[#9AA5B1]" />
                                          </div>
                                        )}
                                        <div className="min-w-0">
                                          <div className="font-medium text-[#E6EAEF] truncate max-w-[160px]">
                                            {en.nickname || '—'}
                                          </div>
                                          <div className="text-[10px] font-mono text-[#7A8694] inline-flex items-center gap-1">
                                            <RoleIcon role={en.role} className="w-3 h-3 text-[#7A8694]" />
                                            <span>
                                              {ROLE_SHORT[en.role]}
                                              {champ ? ` · ${champ.name}` : ''}
                                            </span>
                                          </div>
                                        </div>
                                      </div>
                                    </td>
                                    <td className="py-2.5 px-2 text-right font-mono tabular-nums text-[#E6EAEF]">
                                      {en.kills}/{en.deaths}/{en.assists}
                                    </td>
                                    <td className="py-2.5 px-2 text-right font-mono tabular-nums text-[#9AA5B1]">
                                      {kdaVal.toFixed(2)}
                                    </td>
                                    <td className="py-2.5 px-2 text-right font-mono tabular-nums text-amber-200/85">
                                      {fmtNum(en.gold)}
                                    </td>
                                    <td className="py-2.5 px-2 text-right font-mono tabular-nums text-[#E6EAEF]">
                                      {fmtNum(en.damageDealt)}
                                    </td>
                                    <td className="py-2.5 px-2 text-right font-mono tabular-nums text-[#C4CCD4]">
                                      {fmtNum(en.damageTaken)}
                                    </td>
                                    <td className="py-2.5 pl-2 text-right font-mono tabular-nums text-[#C4CCD4]">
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
      {isAdmin && modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 bg-black/80 backdrop-blur-[2px]"
          onClick={(e) => {
            if (e.target === e.currentTarget) handleCloseKeepDraft();
          }}
        >
          <form
            onSubmit={(e) => void handleSubmit(e)}
            className="w-full max-w-5xl bg-[#12161B] rounded-t-2xl sm:rounded-2xl flex flex-col max-h-[94vh] overflow-hidden"
          >
            {/* Modal Header */}
            <div className="flex items-center justify-between px-4 sm:px-6 py-3.5 border-b border-white/6 shrink-0">
              <div className="min-w-0">
                <div className="inline-flex items-center gap-2">
                  <Trophy className="w-4 h-4 text-[#22C55E]" />
                  <h3 className="font-display text-lg font-semibold text-white">
                    {form.isEdit ? 'Редактирование матча' : 'Внесение матча'}
                  </h3>
                </div>
                <div className="text-[11px] text-[#7A8694]">
                  {restoredNotice
                    ? 'Восстановлен сохранённый черновик'
                    : 'Черновик сохраняется автоматически'}
                </div>
              </div>
              <button
                type="button"
                onClick={handleCloseKeepDraft}
                aria-label="Закрыть (черновик сохранится)"
                className="w-9 h-9 inline-flex items-center justify-center rounded-lg text-[#9AA5B1] hover:text-white hover:bg-white/8"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-4 sm:p-6 overflow-y-auto space-y-5">
              {errorText && (
                <div className="px-3.5 py-2 text-xs text-red-200 bg-red-950/60 rounded-lg">
                  {errorText}
                </div>
              )}

              {/* Section 1: Match Header Info */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                <label className="flex flex-col gap-1 text-[11px] text-[#9AA5B1]">
                  <span>Название турнира</span>
                  <input
                    maxLength={80}
                    placeholder="Например, Mantis Cup S4"
                    value={form.tournament}
                    onChange={(e) => setForm({ ...form, tournament: e.target.value })}
                    className="px-3 py-2 text-xs bg-[#0B0E11] rounded-lg text-white placeholder:text-[#525D6A] focus:outline-none focus:ring-1 focus:ring-[#22C55E]"
                  />
                </label>

                <label className="flex flex-col gap-1 text-[11px] text-[#9AA5B1]">
                  <span>Дата матча (01.01.2001)</span>
                  <input
                    inputMode="numeric"
                    maxLength={10}
                    placeholder="01.01.2001"
                    value={form.dateText}
                    onChange={(e) => setForm({ ...form, dateText: maskDateInput(e.target.value) })}
                    className="px-3 py-2 text-xs font-mono bg-[#0B0E11] rounded-lg text-white placeholder:text-[#525D6A] focus:outline-none focus:ring-1 focus:ring-[#22C55E]"
                  />
                </label>

                <label className="flex flex-col gap-1 text-[11px] text-[#9AA5B1]">
                  <span>Название вражеской команды *</span>
                  <input
                    required
                    maxLength={80}
                    placeholder="Соперник"
                    value={form.opponent}
                    onChange={(e) => setForm({ ...form, opponent: e.target.value })}
                    className="px-3 py-2 text-xs bg-[#0B0E11] rounded-lg text-white placeholder:text-[#525D6A] focus:outline-none focus:ring-1 focus:ring-[#22C55E]"
                  />
                </label>
              </div>

              {/* Section 2: Toggles, Score & Duration */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="flex flex-col gap-1 text-[11px] text-[#9AA5B1]">
                  <span>Формат</span>
                  <div className="grid grid-cols-3 gap-1 bg-[#0B0E11] p-1 rounded-lg">
                    {FORMAT_OPTIONS.map((opt) => (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => setForm({ ...form, format: opt.value })}
                        className={`py-1.5 text-xs font-semibold rounded-md transition-colors ${
                          form.format === opt.value
                            ? 'bg-[#16A34A] text-white'
                            : 'text-[#83909E] hover:text-white'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex flex-col gap-1 text-[11px] text-[#9AA5B1]">
                  <span>
                    Наша сторона{' '}
                    <span className="text-[10px] text-[#6B7685]">
                      (враг: {enemySide === 'blue' ? 'Синяя' : 'Красная'})
                    </span>
                  </span>
                  <div className="grid grid-cols-2 gap-1 bg-[#0B0E11] p-1 rounded-lg">
                    <button
                      type="button"
                      onClick={() => setForm({ ...form, ourSide: 'blue' })}
                      className={`py-1.5 text-xs font-semibold rounded-md transition-colors ${
                        form.ourSide === 'blue'
                          ? 'bg-sky-600 text-white'
                          : 'text-[#83909E] hover:text-white'
                      }`}
                    >
                      Синяя
                    </button>
                    <button
                      type="button"
                      onClick={() => setForm({ ...form, ourSide: 'red' })}
                      className={`py-1.5 text-xs font-semibold rounded-md transition-colors ${
                        form.ourSide === 'red'
                          ? 'bg-rose-600 text-white'
                          : 'text-[#83909E] hover:text-white'
                      }`}
                    >
                      Красная
                    </button>
                  </div>
                </div>

                <div className="flex flex-col gap-1 text-[11px] text-[#9AA5B1]">
                  <span>Результат карты/матча</span>
                  <div className="grid grid-cols-2 gap-1 bg-[#0B0E11] p-1 rounded-lg">
                    <button
                      type="button"
                      onClick={() => setForm({ ...form, result: 'win' })}
                      className={`py-1.5 text-xs font-semibold rounded-md transition-colors ${
                        form.result === 'win'
                          ? 'bg-[#16A34A] text-white'
                          : 'text-[#83909E] hover:text-white'
                      }`}
                    >
                      Победа
                    </button>
                    <button
                      type="button"
                      onClick={() => setForm({ ...form, result: 'loss' })}
                      className={`py-1.5 text-xs font-semibold rounded-md transition-colors ${
                        form.result === 'loss'
                          ? 'bg-red-600 text-white'
                          : 'text-[#83909E] hover:text-white'
                      }`}
                    >
                      Поражение
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div className="flex flex-col gap-1 text-[11px] text-[#9AA5B1]">
                    <span>Счёт карты</span>
                    <div className="flex items-center gap-1">
                      <input
                        inputMode="numeric"
                        maxLength={2}
                        placeholder="0"
                        value={form.scoreOur}
                        onChange={(e) =>
                          setForm({ ...form, scoreOur: e.target.value.replace(/\D/g, '').slice(0, 2) })
                        }
                        className="w-full px-2 py-2 text-xs font-mono text-center bg-[#0B0E11] rounded-lg text-white focus:outline-none focus:ring-1 focus:ring-[#22C55E]"
                      />
                      <span className="text-[#7A8694] font-mono">:</span>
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
                        className="w-full px-2 py-2 text-xs font-mono text-center bg-[#0B0E11] rounded-lg text-white focus:outline-none focus:ring-1 focus:ring-[#22C55E]"
                      />
                    </div>
                  </div>

                  <label className="flex flex-col gap-1 text-[11px] text-[#9AA5B1]">
                    <span>Длит. (01:01)</span>
                    <input
                      inputMode="numeric"
                      maxLength={5}
                      placeholder="18:45"
                      value={form.duration}
                      onChange={(e) =>
                        setForm({ ...form, duration: maskDurationInput(e.target.value) })
                      }
                      className="px-2.5 py-2 text-xs font-mono text-center bg-[#0B0E11] rounded-lg text-white placeholder:text-[#525D6A] focus:outline-none focus:ring-1 focus:ring-[#22C55E]"
                    />
                  </label>
                </div>
              </div>

              {/* Section 3: Bans (5 blue left, 5 red right, exact order) */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div className="bg-[#0B0E11] rounded-xl p-3 space-y-2">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-sky-300">
                    Баны · Синяя сторона (порядок 1–5)
                  </div>
                  <div className="space-y-1.5">
                    {[0, 1, 2, 3, 4].map((idx) => {
                      const champ = form.blueBans[idx] ? getChampion(form.blueBans[idx]) : undefined;
                      return (
                        <div key={`bb-${idx}`} className="flex items-center gap-2">
                          <span className="w-5 text-[11px] font-mono text-sky-300/80 text-center">
                            {idx + 1}
                          </span>
                          {champ ? (
                            <ChampionBadge champion={champ} size="xs" />
                          ) : (
                            <div className="w-7 h-7 rounded-md bg-white/[0.04] shrink-0" />
                          )}
                          <select
                            value={form.blueBans[idx]}
                            onChange={(e) => updateBan('blue', idx, e.target.value)}
                            className="flex-1 min-w-0 px-2.5 py-1.5 text-xs bg-[#12161B] rounded-md text-white focus:outline-none focus:ring-1 focus:ring-sky-500"
                          >
                            <option value="">Без бана</option>
                            {SORTED_CHAMPIONS.map((c) => (
                              <option key={c.id} value={c.id}>
                                {c.name}
                              </option>
                            ))}
                          </select>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="bg-[#0B0E11] rounded-xl p-3 space-y-2">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-rose-300">
                    Баны · Красная сторона (порядок 1–5)
                  </div>
                  <div className="space-y-1.5">
                    {[0, 1, 2, 3, 4].map((idx) => {
                      const champ = form.redBans[idx] ? getChampion(form.redBans[idx]) : undefined;
                      return (
                        <div key={`rb-${idx}`} className="flex items-center gap-2">
                          <span className="w-5 text-[11px] font-mono text-rose-300/80 text-center">
                            {idx + 1}
                          </span>
                          {champ ? (
                            <ChampionBadge champion={champ} size="xs" />
                          ) : (
                            <div className="w-7 h-7 rounded-md bg-white/[0.04] shrink-0" />
                          )}
                          <select
                            value={form.redBans[idx]}
                            onChange={(e) => updateBan('red', idx, e.target.value)}
                            className="flex-1 min-w-0 px-2.5 py-1.5 text-xs bg-[#12161B] rounded-md text-white focus:outline-none focus:ring-1 focus:ring-rose-500"
                          >
                            <option value="">Без бана</option>
                            {SORTED_CHAMPIONS.map((c) => (
                              <option key={c.id} value={c.id}>
                                {c.name}
                              </option>
                            ))}
                          </select>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Section 4: Our Players (5 default role slots, swappable) */}
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-[11px] uppercase tracking-wider font-semibold text-[#4ADE80]">
                    Наши игроки ·{' '}
                    {form.ourSide === 'blue' ? 'Синяя сторона' : 'Красная сторона'}
                  </div>
                  <span className="text-[10px] text-[#7A8694]">
                    Показатели в минуту в профиле и боте считаются автоматически по длительности матча
                  </span>
                </div>

                {form.ourRows.map((row, idx) => (
                  <div key={row.role} className="bg-[#0B0E11] rounded-xl p-3 space-y-2.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <div className="inline-flex items-center gap-1.5 w-14 shrink-0 text-[11px] font-mono text-[#22C55E]">
                        <RoleIcon role={row.role} className="w-3.5 h-3.5" />
                        <span>{ROLE_SHORT[row.role]}</span>
                      </div>

                      <select
                        value={row.playerId}
                        onChange={(e) => updateOurRow(idx, { playerId: e.target.value })}
                        className="px-2.5 py-1.5 text-xs font-medium bg-[#12161B] rounded-md text-white focus:outline-none focus:ring-1 focus:ring-[#22C55E]"
                      >
                        {players.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.nickname} ({p.role === 'sub' ? 'SUB' : ROLE_SHORT[p.role]})
                          </option>
                        ))}
                      </select>

                      <select
                        value={row.championId}
                        onChange={(e) => updateOurRow(idx, { championId: e.target.value })}
                        className="px-2.5 py-1.5 text-xs bg-[#12161B] rounded-md text-white focus:outline-none focus:ring-1 focus:ring-[#22C55E]"
                      >
                        <option value="">Чемпион…</option>
                        {SORTED_CHAMPIONS.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name}
                          </option>
                        ))}
                      </select>

                      <select
                        value={row.medal}
                        onChange={(e) =>
                          updateOurRow(idx, { medal: e.target.value as MatchMedal })
                        }
                        className="px-2 py-1.5 text-[11px] bg-[#12161B] rounded-md text-amber-200 focus:outline-none"
                      >
                        <option value="none">Медаль</option>
                        <option value="MVP">MVP</option>
                        <option value="SVP">SVP</option>
                      </select>

                      <select
                        value={row.grade}
                        onChange={(e) =>
                          updateOurRow(idx, { grade: e.target.value as MatchGrade })
                        }
                        className="px-2 py-1.5 text-[11px] bg-[#12161B] rounded-md text-orange-200 focus:outline-none"
                      >
                        <option value="none">Оценка</option>
                        <option value="S">S</option>
                        <option value="A">A</option>
                      </select>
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
                <div className="text-[11px] uppercase tracking-wider font-semibold text-rose-300">
                  Вражеские игроки ·{' '}
                  {enemySide === 'blue' ? 'Синяя сторона' : 'Красная сторона'}
                </div>

                {form.enemyRows.map((row, idx) => (
                  <div key={`en-${row.role}`} className="bg-[#0B0E11] rounded-xl p-3 space-y-2.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <div className="inline-flex items-center gap-1.5 w-14 shrink-0 text-[11px] font-mono text-[#9AA5B1]">
                        <RoleIcon role={row.role} className="w-3.5 h-3.5" />
                        <span>{ROLE_SHORT[row.role]}</span>
                      </div>

                      <input
                        maxLength={40}
                        placeholder="Никнейм соперника"
                        value={row.nickname}
                        onChange={(e) => updateEnemyRow(idx, { nickname: e.target.value })}
                        className="px-2.5 py-1.5 text-xs bg-[#12161B] rounded-md text-white placeholder:text-[#525D6A] focus:outline-none focus:ring-1 focus:ring-rose-500"
                      />

                      <select
                        value={row.championId}
                        onChange={(e) => updateEnemyRow(idx, { championId: e.target.value })}
                        className="px-2.5 py-1.5 text-xs bg-[#12161B] rounded-md text-white focus:outline-none focus:ring-1 focus:ring-rose-500"
                      >
                        <option value="">Чемпион…</option>
                        {SORTED_CHAMPIONS.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name}
                          </option>
                        ))}
                      </select>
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

              <textarea
                maxLength={400}
                rows={2}
                placeholder="Заметка к матчу (необязательно)"
                value={form.notes}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
                className="w-full px-3 py-2 text-xs bg-[#0B0E11] rounded-lg text-white placeholder:text-[#525D6A] focus:outline-none focus:ring-1 focus:ring-[#22C55E] resize-none"
              />
            </div>

            {/* Footer */}
            <div className="px-4 sm:px-6 py-3 border-t border-white/6 flex flex-wrap items-center justify-between gap-2 shrink-0">
              <button
                type="button"
                onClick={handleDiscardDraft}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs text-[#9AA5B1] hover:text-red-300 rounded-lg transition-colors"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Очистить черновик</span>
              </button>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleCloseKeepDraft}
                  className="px-4 py-2 text-xs font-medium text-[#C4CCD4] hover:text-white rounded-lg"
                >
                  Закрыть (сохранить черновик)
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 text-xs font-semibold text-white bg-[#16A34A] hover:bg-[#15803D] rounded-lg disabled:opacity-60"
                >
                  {saving ? 'Сохраняю…' : 'Сохранить матч'}
                </button>
              </div>
            </div>
          </form>
        </div>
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
    <label className="flex flex-col gap-0.5 text-[10px] text-[#7A8694]">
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
        className="w-full px-2 py-1.5 text-xs font-mono tabular-nums bg-[#12161B] rounded-md text-white placeholder:text-[#4B5563] focus:outline-none focus:ring-1 focus:ring-[#22C55E]"
      />
    </label>
  );
}
