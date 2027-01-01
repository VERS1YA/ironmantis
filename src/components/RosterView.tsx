import { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  ArrowLeftRight,
  Calendar,
  Castle,
  Check,
  ChevronRight,
  Coins,
  Crosshair,
  Crown,
  Flame,
  History,
  Lock,
  Medal,
  Pencil,
  Percent,
  Plus,
  RotateCcw,
  Search,
  Shield,
  Star,
  Swords,
  Trash2,
  Trophy,
  UserPlus,
  X,
} from 'lucide-react';
import { CHAMPIONS, getChampion } from '../data/champions';
import { computePlayerChampionStats, computePlayerStats } from '../lib/stats';
import type {
  FormerPlayerEntry,
  LaneRole,
  MatchResultRecord,
  PlayerProfile,
  TierKey,
} from '../types';
import {
  LANE_ORDER,
  MAX_FEATURED_CHAMPIONS,
  MAX_POOL_CATEGORY_SIZE,
  ROLE_LABELS,
  ROLE_SHORT,
  TIER_META,
  TIER_ORDER,
  createEmptyPool,
  getPlayerPreviewChampions,
  normalizeFeaturedChampions,
} from '../types';
import { ChampionBadge } from './ChampionBadge';
import { PlayerAvatar, ROLE_FRAME_COLORS } from './PlayerAvatar';
import { RoleIcon } from './RoleIcon';
import { TacticalSelect } from './TacticalSelect';

interface RosterViewProps {
  players: PlayerProfile[];
  formerPlayers?: FormerPlayerEntry[];
  matches: MatchResultRecord[];
  selectedPlayerId: string | null;
  onSelectPlayer: (id: string | null) => void;
  onUpdatePlayer: (player: PlayerProfile) => void;
  onAddPlayer: (player: PlayerProfile) => void;
  onDeletePlayer: (playerId: string) => void;
  onRemoveFormerPlayer?: (playerId: string) => void;
  onUsePlayerInDraft: (playerId: string) => void;
  isAdmin: boolean;
  editablePlayerId: string | null;
  onOpenTelegramAuth: () => void;
  needsReauth?: boolean;
  saveError?: string | null;
  onClearSaveError?: () => void;
}

const RU_MONTHS_GEN = [
  'января',
  'февраля',
  'марта',
  'апреля',
  'мая',
  'июня',
  'июля',
  'августа',
  'сентября',
  'октября',
  'ноября',
  'декабря',
];

function formatJoinedDate(dateStr?: string): string | null {
  if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return null;
  const [yStr, mStr, dStr] = dateStr.split('-');
  const m = Number(mStr);
  const d = Number(dStr);
  if (!m || m < 1 || m > 12 || !d || d < 1 || d > 31) return null;
  return `${d} ${RU_MONTHS_GEN[m - 1]} ${yStr}`;
}

function pluralDaysRu(n: number): string {
  const abs = Math.abs(Math.floor(n)) % 100;
  const mod10 = abs % 10;
  if (abs >= 11 && abs <= 19) return `${n} дней`;
  if (mod10 === 1) return `${n} день`;
  if (mod10 >= 2 && mod10 <= 4) return `${n} дня`;
  return `${n} дней`;
}

function formatTenure(dateStr?: string): string | null {
  if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return null;
  const joined = new Date(`${dateStr}T00:00:00Z`);
  if (Number.isNaN(joined.getTime())) return null;
  const diffDays = Math.floor((Date.now() - joined.getTime()) / 86400000);
  if (diffDays < 0) return null;
  if (diffDays === 0) return 'сегодня';
  return pluralDaysRu(diffDays);
}

type StatIconKind =
  | 'games'
  | 'medals'
  | 'grades'
  | 'kda'
  | 'kp'
  | 'gold'
  | 'damage'
  | 'tank'
  | 'turret';

function StatIcon({
  kind,
  className = 'w-6 h-6',
  strokeWidth = 1.75,
}: {
  kind: StatIconKind;
  className?: string;
  strokeWidth?: number;
}) {
  switch (kind) {
    case 'games':
      return <Swords className={className} strokeWidth={strokeWidth} aria-hidden="true" />;
    case 'medals':
      return <Medal className={className} strokeWidth={strokeWidth} aria-hidden="true" />;
    case 'grades':
      return <Star className={className} strokeWidth={strokeWidth} aria-hidden="true" />;
    case 'kda':
      return <Crosshair className={className} strokeWidth={strokeWidth} aria-hidden="true" />;
    case 'kp':
      return <Percent className={className} strokeWidth={strokeWidth} aria-hidden="true" />;
    case 'gold':
      return <Coins className={className} strokeWidth={strokeWidth} aria-hidden="true" />;
    case 'damage':
      return <Flame className={className} strokeWidth={strokeWidth} aria-hidden="true" />;
    case 'tank':
      return <Shield className={className} strokeWidth={strokeWidth} aria-hidden="true" />;
    case 'turret':
      return <Castle className={className} strokeWidth={strokeWidth} aria-hidden="true" />;
  }
}

function slugifyPlayerId(raw: string): string {
  const cyrMap: Record<string, string> = {
    а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'e', ж: 'zh',
    з: 'z', и: 'i', й: 'y', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o',
    п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'h', ц: 'ts',
    ч: 'ch', ш: 'sh', щ: 'sch', ъ: '', ы: 'y', ь: '', э: 'e', ю: 'yu', я: 'ya',
  };
  return raw
    .toLowerCase()
    .split('')
    .map((ch) => (ch in cyrMap ? cyrMap[ch] : ch))
    .join('')
    .replace(/[^a-z0-9_-]+/g, '_')
    .replace(/^[_-]+|[_-]+$/g, '')
    .slice(0, 32);
}

export function RosterView({
  players,
  formerPlayers = [],
  matches,
  selectedPlayerId,
  onSelectPlayer,
  onUpdatePlayer,
  onAddPlayer,
  onDeletePlayer,
  onRemoveFormerPlayer,
  onUsePlayerInDraft,
  isAdmin,
  editablePlayerId,
  onOpenTelegramAuth,
  needsReauth = false,
  saveError,
  onClearSaveError,
}: RosterViewProps) {
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<'all' | LaneRole>('all');
  const [pickerTier, setPickerTier] = useState<TierKey | null>(null);
  const [featuredPickerOpen, setFeaturedPickerOpen] = useState(false);
  const [featuredScope, setFeaturedScope] = useState<'pool' | 'all'>('pool');
  const [featuredSearch, setFeaturedSearch] = useState('');
  const [featuredRoleFilter, setFeaturedRoleFilter] = useState<'all' | LaneRole>('all');
  const [dragChamp, setDragChamp] = useState<{ id: string; fromTier: TierKey } | null>(null);
  const [dropTier, setDropTier] = useState<TierKey | null>(null);
  const [profileTab, setProfileTab] = useState<'tiers' | 'stats'>('tiers');
  const [editingJoinedAt, setEditingJoinedAt] = useState(false);
  const [joinedAtDraft, setJoinedAtDraft] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deleteConfirmNick, setDeleteConfirmNick] = useState('');
  const [confirmRemoveHistoryId, setConfirmRemoveHistoryId] = useState<string | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [newNick, setNewNick] = useState('');
  const [newId, setNewId] = useState('');
  const [newIdTouched, setNewIdTouched] = useState(false);
  const [newRole, setNewRole] = useState<LaneRole>('mid');
  const [newIsSub, setNewIsSub] = useState(true);
  const [newIsCaptain, setNewIsCaptain] = useState(false);
  const [newJoinedAt, setNewJoinedAt] = useState(() => new Date().toISOString().slice(0, 10));
  const [addError, setAddError] = useState<string | null>(null);

  const mainRoster = players.filter((p) => !p.isSub);
  const subs = players.filter((p) => p.isSub);
  const activePlayer = players.find((p) => p.id === selectedPlayerId) || null;
  const isOwnCard = Boolean(activePlayer && editablePlayerId && activePlayer.id === editablePlayerId);
  const canEditActive = isAdmin || (isOwnCard && !needsReauth);

  const playerStatsMap = useMemo(() => {
    const map: Record<string, ReturnType<typeof computePlayerStats>> = {};
    for (const p of players) {
      map[p.id] = computePlayerStats(p.id, matches);
    }
    return map;
  }, [players, matches]);

  const formerStatsMap = useMemo(() => {
    const map: Record<string, ReturnType<typeof computePlayerStats>> = {};
    for (const fp of formerPlayers) {
      map[fp.id] = computePlayerStats(fp.id, matches);
    }
    return map;
  }, [formerPlayers, matches]);

  const activeStats = activePlayer ? playerStatsMap[activePlayer.id] || null : null;

  const activeBestChampion = useMemo(() => {
    if (!activePlayer) return null;
    const champStats = computePlayerChampionStats(activePlayer.id, matches);
    const entries = Object.entries(champStats)
      .map(([cid, stat]) => ({ champion: getChampion(cid), stat }))
      .filter(
        (x): x is { champion: NonNullable<ReturnType<typeof getChampion>>; stat: typeof x.stat } =>
          Boolean(x.champion)
      );
    if (entries.length === 0) return null;
    const withMin2 = entries.filter((x) => x.stat.games >= 2);
    const pool = withMin2.length > 0 ? withMin2 : entries;
    pool.sort(
      (a, b) =>
        b.stat.winRate - a.stat.winRate ||
        b.stat.games - a.stat.games ||
        b.stat.kda - a.stat.kda
    );
    return pool[0];
  }, [activePlayer, matches]);

  const assignedIds = useMemo(() => {
    if (!activePlayer) return new Set<string>();
    const s = new Set<string>();
    TIER_ORDER.forEach((t) => activePlayer.tiers[t].forEach((id) => s.add(id)));
    return s;
  }, [activePlayer]);

  const filteredCatalog = useMemo(() => {
    const q = search.trim().toLowerCase();
    return CHAMPIONS.filter((c) => {
      if (roleFilter !== 'all' && !c.roles.includes(roleFilter)) return false;
      if (q && !c.name.toLowerCase().includes(q) && !c.nameEn.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [search, roleFilter]);

  const openPicker = (tier: TierKey) => {
    if (!canEditActive) return;
    setPickerTier(tier);
    setSearch('');
    setRoleFilter(activePlayer && activePlayer.role !== 'sub' ? activePlayer.role : 'all');
  };

  const addChampToTier = (champId: string, tier: TierKey) => {
    if (!canEditActive || !activePlayer) return;
    if (activePlayer.tiers[tier].length >= MAX_POOL_CATEGORY_SIZE) return;
    const nextTiers = { ...activePlayer.tiers };
    TIER_ORDER.forEach((t) => {
      nextTiers[t] = nextTiers[t].filter((id) => id !== champId);
    });
    nextTiers[tier] = [...nextTiers[tier], champId];
    onUpdatePlayer({
      ...activePlayer,
      tiers: nextTiers,
      updatedAt: new Date().toISOString(),
    });
  };

  const removeChamp = (champId: string, tier: TierKey) => {
    if (!canEditActive || !activePlayer) return;
    const nextTiers = {
      ...activePlayer.tiers,
      [tier]: activePlayer.tiers[tier].filter((id) => id !== champId),
    };
    onUpdatePlayer({
      ...activePlayer,
      tiers: nextTiers,
      updatedAt: new Date().toISOString(),
    });
  };

  const moveChamp = (champId: string, from: TierKey, dir: -1 | 1) => {
    if (!canEditActive || !activePlayer) return;
    const idx = TIER_ORDER.indexOf(from);
    const to = TIER_ORDER[idx + dir];
    if (!to) return;
    addChampToTier(champId, to);
  };

  const openFeaturedPicker = () => {
    if (!canEditActive || !activePlayer) return;
    setFeaturedSearch('');
    setFeaturedRoleFilter('all');
    setFeaturedScope(assignedIds.size >= MAX_FEATURED_CHAMPIONS ? 'pool' : 'all');
    setFeaturedPickerOpen(true);
  };

  const toggleFeaturedChamp = (champId: string) => {
    if (!canEditActive || !activePlayer) return;
    const current = normalizeFeaturedChampions(activePlayer.featured);
    let next: string[];
    if (current.includes(champId)) {
      next = current.filter((id) => id !== champId);
    } else {
      if (current.length >= MAX_FEATURED_CHAMPIONS) return;
      next = [...current, champId];
    }
    onUpdatePlayer({
      ...activePlayer,
      featured: next,
      updatedAt: new Date().toISOString(),
    });
  };

  const resetFeaturedChamps = () => {
    if (!canEditActive || !activePlayer) return;
    onUpdatePlayer({
      ...activePlayer,
      featured: [],
      updatedAt: new Date().toISOString(),
    });
  };

  const handleDropOnTier = (targetTier: TierKey) => {
    if (!canEditActive || !dragChamp) return;
    if (dragChamp.fromTier !== targetTier) {
      addChampToTier(dragChamp.id, targetTier);
    }
    setDragChamp(null);
    setDropTier(null);
  };

  if (activePlayer) {
    const roleColor = ROLE_FRAME_COLORS[activePlayer.role] || ROLE_FRAME_COLORS.sub;
    return (
      <div className="space-y-4 sm:space-y-5">
        {/* Top bar */}
        <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-[#262A30]">
          <button
            onClick={() => {
              setEditingJoinedAt(false);
              setConfirmDeleteId(null);
              onSelectPlayer(null);
            }}
            aria-label="Назад к составу"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-mono uppercase tracking-[0.06em] text-[#D4D8DD] border border-[#262A30] bg-[#15181C] hover:bg-[#1A1D21] hover:border-[#3A404A] rounded-[2px] transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Состав</span>
          </button>

          <button
            onClick={() => onUsePlayerInDraft(activePlayer.id)}
            className="inline-flex items-center gap-1.5 px-4 py-1.5 text-[11px] font-mono font-bold uppercase tracking-[0.08em] text-[#111315] bg-[#C6F02B] hover:bg-[#D4F750] rounded-[2px] transition-colors"
          >
            Драфт
          </button>
        </div>

        {/* Profile Header — role-tinted banner inside tactical frame (corner ticks remain crisp outside) */}
        <section className="tac-frame bg-[#15181C] border border-[#262A30] rounded-[2px]">
          <div className="relative overflow-hidden rounded-[2px]">
            {/* Role-tinted ambient backdrop (0 network cost, zero blur filters) */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0"
              style={{
                background: `radial-gradient(ellipse 60% 120% at 88% 20%, ${roleColor}24 0%, transparent 62%), linear-gradient(110deg, ${roleColor}18 0%, rgba(21,24,28,0) 48%)`,
              }}
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 tactical-grid opacity-80"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute top-0 inset-x-0 h-[2px]"
              style={{
                background: `linear-gradient(90deg, ${roleColor} 0%, ${roleColor}55 38%, transparent 82%)`,
              }}
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -right-4 sm:right-6 top-1/2 -translate-y-1/2 opacity-[0.07]"
              style={{ color: roleColor }}
            >
              <RoleIcon role={activePlayer.role} className="w-32 h-32 sm:w-40 sm:h-40" />
            </div>

            {/* Compact top-right admin corner actions: Captain toggle & Delete */}
            {isAdmin && (
              <div className="absolute top-3 right-3 z-20 flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    onUpdatePlayer({
                      ...activePlayer,
                      isCaptain: !activePlayer.isCaptain,
                      updatedAt: new Date().toISOString(),
                    })
                  }
                  title={activePlayer.isCaptain ? 'Снять капитана' : 'Назначить капитаном'}
                  aria-label={activePlayer.isCaptain ? 'Снять капитана' : 'Назначить капитаном'}
                  className={`w-7 h-7 inline-flex items-center justify-center rounded-[2px] border transition-colors ${
                    activePlayer.isCaptain
                      ? 'bg-[#C6F02B]/18 border-[#C6F02B]/80 text-[#C6F02B]'
                      : 'bg-[#111315]/85 border-[#2E333B] text-[#8E95A0] hover:text-[#C6F02B] hover:border-[#C6F02B]/60'
                  }`}
                >
                  <Crown className="w-3.5 h-3.5" />
                </button>
                {players.length > 1 && (
                  <button
                    type="button"
                    onClick={() => {
                      setDeleteConfirmNick('');
                      setConfirmDeleteId(activePlayer.id);
                    }}
                    title="Удалить игрока"
                    aria-label="Удалить игрока"
                    className="w-7 h-7 inline-flex items-center justify-center rounded-[2px] border bg-rose-600/20 border-rose-500/70 text-rose-400 hover:text-white hover:border-rose-500 hover:bg-rose-600 transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            )}

            <div className={`relative z-10 p-4 sm:p-6 flex items-center justify-between gap-3 ${isAdmin ? 'pr-20 sm:pr-24' : ''}`}>
              <div className="flex items-center gap-4 min-w-0">
                <PlayerAvatar
                  playerId={activePlayer.id}
                  nickname={activePlayer.nickname}
                  role={activePlayer.role}
                  isCaptain={activePlayer.isCaptain}
                  className="w-14 h-14 sm:w-[70px] sm:h-[70px] rounded-[2px]"
                  crownClassName="w-4 h-4 p-[2.5px]"
                />
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-[0.015em] text-[#ECEFF2] truncate leading-tight">
                    {activePlayer.nickname}
                  </h1>
                </div>
                <div className="flex items-center gap-2 text-[11px] font-mono mt-1">
                  <RoleIcon
                    role={activePlayer.role}
                    className="w-3.5 h-3.5 shrink-0"
                  />
                  <span style={{ color: roleColor }} className="font-semibold">
                    {activePlayer.role === 'sub' ? 'SUB' : ROLE_SHORT[activePlayer.role]}
                  </span>
                  <span className="text-[#8E95A0] uppercase tracking-[0.06em]">
                    {activePlayer.isSub ? 'Запас' : 'Основа'}
                  </span>
                  {activeStats && activeStats.games > 0 && (
                    <span className="text-[#C6F02B] tabular-nums">
                      KDA {activeStats.kda.toFixed(2)}
                    </span>
                  )}
                </div>

                {/* Join date */}
                {(() => {
                  const formatted = formatJoinedDate(activePlayer.joinedAt);
                  const tenure = formatTenure(activePlayer.joinedAt);
                  if (isAdmin && editingJoinedAt) {
                    return (
                      <div className="flex flex-wrap items-center gap-1.5 mt-2">
                        <input
                          type="date"
                          value={joinedAtDraft}
                          onChange={(e) => setJoinedAtDraft(e.target.value)}
                          aria-label="Дата вступления в команду"
                          className="h-7 px-2 text-[11px] font-mono bg-[#111315] border border-[#323740] focus:border-[#C6F02B] focus:outline-none text-[#ECEFF2] rounded-[2px]"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            const val = /^\d{4}-\d{2}-\d{2}$/.test(joinedAtDraft)
                              ? joinedAtDraft
                              : undefined;
                            onUpdatePlayer({
                              ...activePlayer,
                              joinedAt: val,
                            });
                            setEditingJoinedAt(false);
                          }}
                          aria-label="Сохранить дату"
                          className="h-7 px-2 inline-flex items-center gap-1 text-[10px] font-mono font-bold uppercase tracking-[0.06em] bg-[#C6F02B] hover:bg-[#D4F750] text-[#111315] rounded-[2px] transition-colors"
                        >
                          <Check className="w-3 h-3" />
                          <span>Сохранить</span>
                        </button>
                        {activePlayer.joinedAt && (
                          <button
                            type="button"
                            onClick={() => {
                              onUpdatePlayer({
                                ...activePlayer,
                                joinedAt: undefined,
                              });
                              setEditingJoinedAt(false);
                            }}
                            className="h-7 px-2 text-[10px] font-mono uppercase tracking-[0.06em] text-rose-300 bg-[#111315] border border-[#262A30] hover:border-rose-500/40 rounded-[2px] transition-colors"
                          >
                            Убрать
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setEditingJoinedAt(false)}
                          aria-label="Отменить"
                          className="h-7 w-7 inline-flex items-center justify-center text-[#8E95A0] hover:text-white bg-[#111315] border border-[#262A30] rounded-[2px] transition-colors"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    );
                  }
                  if (formatted) {
                    return (
                      <div className="flex items-center gap-1.5 mt-1.5 text-[11px] font-mono text-[#8E95A0] whitespace-nowrap">
                        <Calendar className="w-3 h-3 text-[#5F6670] shrink-0" />
                        <span className="tabular-nums">
                          с <span className="text-[#CFD4DC]">{formatted}</span>
                          {tenure ? <span className="text-[#5F6670]"> ({tenure})</span> : null}
                        </span>
                        {isAdmin && (
                          <button
                            type="button"
                            onClick={() => {
                              setJoinedAtDraft(activePlayer.joinedAt || '');
                              setEditingJoinedAt(true);
                            }}
                            title="Изменить дату вступления"
                            aria-label="Изменить дату вступления"
                            className="w-5 h-5 inline-flex items-center justify-center text-[#5F6670] hover:text-[#C6F02B] rounded-[2px] transition-colors shrink-0"
                          >
                            <Pencil className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    );
                  }
                  if (isAdmin) {
                    return (
                      <button
                        type="button"
                        onClick={() => {
                          setJoinedAtDraft(new Date().toISOString().slice(0, 10));
                          setEditingJoinedAt(true);
                        }}
                        className="mt-1.5 inline-flex items-center gap-1.5 text-[10px] font-mono uppercase tracking-[0.06em] text-[#6F7782] hover:text-[#C6F02B] transition-colors whitespace-nowrap"
                      >
                        <Calendar className="w-3 h-3 shrink-0" />
                        <span>+ Дата вступления</span>
                      </button>
                    );
                  }
                  return null;
                })()}
              </div>
            </div>
            </div>
          </div>

          {saveError && (
            <div className="mx-4 sm:mx-5 mb-4 px-3.5 py-2 text-xs text-rose-200 bg-rose-950/60 border border-rose-500/30 rounded-[2px] flex items-center justify-between gap-2">
              <span>{saveError}</span>
              <div className="flex items-center gap-2 shrink-0">
                {needsReauth && (
                  <button
                    type="button"
                    onClick={onOpenTelegramAuth}
                    className="px-2.5 py-1 rounded-[2px] bg-[#1A1D21] hover:bg-[#262A30] text-[#ECEFF2] font-medium transition-colors"
                  >
                    Войти
                  </button>
                )}
                {onClearSaveError && (
                  <button
                    type="button"
                    onClick={onClearSaveError}
                    className="text-rose-300 hover:text-white"
                    aria-label="Закрыть ошибку"
                  >
                    ×
                  </button>
                )}
              </div>
            </div>
          )}

          {isAdmin && (
            <div className="flex flex-wrap items-center justify-between gap-2 px-4 sm:px-5 py-2.5 border-t border-[#262A30] bg-[#111315]">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    onUpdatePlayer({
                      ...activePlayer,
                      isSub: !activePlayer.isSub,
                      updatedAt: new Date().toISOString(),
                    })
                  }
                  className="h-7 px-2.5 inline-flex items-center gap-1.5 text-[10px] font-mono font-semibold uppercase tracking-[0.06em] text-[#ECEFF2] bg-[#15181C] border border-[#2E333B] hover:border-[#C6F02B] hover:text-[#C6F02B] rounded-[2px] transition-colors"
                >
                  <ArrowLeftRight className="w-3 h-3" />
                  <span>{activePlayer.isSub ? 'В основу' : 'В запас'}</span>
                </button>

                <TacticalSelect
                  ariaLabel="Роль игрока"
                  compact
                  uppercase
                  className="w-[132px] shrink-0"
                  menuMinWidth={164}
                  value={activePlayer.role === 'sub' ? 'mid' : activePlayer.role}
                  onChange={(val) =>
                    onUpdatePlayer({
                      ...activePlayer,
                      role: val as LaneRole,
                      updatedAt: new Date().toISOString(),
                    })
                  }
                  options={(['top', 'jungle', 'mid', 'adc', 'sup'] as const).map((r) => ({
                    value: r,
                    label: ROLE_LABELS[r],
                    icon: <RoleIcon role={r} className="w-3.5 h-3.5" />,
                  }))}
                />
              </div>
            </div>
          )}

          {/* Delete player confirmation modal (requires typing nickname) */}
          {isAdmin && confirmDeleteId === activePlayer.id && (() => {
            const matchesNick =
              deleteConfirmNick.trim().toLowerCase() === activePlayer.nickname.trim().toLowerCase();
            const closeDelete = () => {
              setConfirmDeleteId(null);
              setDeleteConfirmNick('');
            };
            return (
              <div
                className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80"
                role="dialog"
                aria-modal="true"
                onClick={(e) => {
                  if (e.target === e.currentTarget) closeDelete();
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') closeDelete();
                }}
              >
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!matchesNick) return;
                    onDeletePlayer(activePlayer.id);
                    closeDelete();
                  }}
                  className="w-full max-w-[420px] bg-[#131619] border border-rose-500/40 rounded-[2px] overflow-hidden shadow-2xl"
                >
                  <div className="flex items-center justify-between px-4 py-3 border-b border-[#262A30] bg-[#111315]">
                    <div className="flex items-center gap-2 min-w-0">
                      <Trash2 className="w-4 h-4 text-rose-400 shrink-0" />
                      <h2 className="font-display text-sm font-bold uppercase tracking-[0.08em] text-[#ECEFF2] truncate">
                        Удаление игрока
                      </h2>
                    </div>
                    <button
                      type="button"
                      onClick={closeDelete}
                      aria-label="Закрыть"
                      className="w-7 h-7 inline-flex items-center justify-center rounded-[2px] text-[#8E95A0] hover:text-white hover:bg-[#1A1D21]"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="p-4 space-y-3.5">
                    <div className="flex items-center gap-3 p-3 bg-[#111315] border border-[#262A30] rounded-[2px]">
                      <PlayerAvatar
                        playerId={activePlayer.id}
                        nickname={activePlayer.nickname}
                        role={activePlayer.role}
                        isCaptain={activePlayer.isCaptain}
                        className="w-10 h-10 rounded-[2px] shrink-0"
                        crownClassName="w-3 h-3 p-[1.5px]"
                      />
                      <div className="min-w-0">
                        <div className="font-display text-base font-bold text-[#ECEFF2] truncate">
                          {activePlayer.nickname}
                        </div>
                        <div className="text-[11px] font-mono text-[#8E95A0]">
                          {ROLE_LABELS[activePlayer.role]} {activePlayer.isSub ? 'Запас' : 'Основа'}
                        </div>
                      </div>
                    </div>

                    <p className="text-xs text-[#CFD4DC] leading-relaxed">
                      Игрок будет удалён из активного состава и Telegram-бота и перенесён в{' '}
                      <span className="text-[#ECEFF2] font-medium">историю игроков команды</span>. Статистика прошлых матчей сохранится.
                    </p>

                    <label className="block space-y-1.5">
                      <span className="text-[11px] text-[#8E95A0]">
                        Для подтверждения введите ник:{' '}
                        <strong className="text-[#ECEFF2] font-mono select-all">
                          {activePlayer.nickname}
                        </strong>
                      </span>
                      <input
                        autoFocus
                        type="text"
                        value={deleteConfirmNick}
                        onChange={(e) => setDeleteConfirmNick(e.target.value)}
                        placeholder={activePlayer.nickname}
                        autoComplete="off"
                        className="w-full h-9 px-3 text-sm bg-[#111315] border border-[#262A30] focus:border-rose-400 focus:outline-none text-[#ECEFF2] placeholder:text-[#4C535D] rounded-[2px]"
                      />
                    </label>

                    <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#262A30]">
                      <button
                        type="button"
                        onClick={closeDelete}
                        className="h-9 px-3.5 text-xs font-medium text-[#8E95A0] hover:text-white bg-[#15181C] border border-[#262A30] rounded-[2px]"
                      >
                        Отмена
                      </button>
                      <button
                        type="submit"
                        disabled={!matchesNick}
                        className="h-9 px-4 text-xs font-bold uppercase tracking-[0.06em] text-white bg-rose-500 hover:bg-rose-400 disabled:opacity-35 disabled:cursor-not-allowed rounded-[2px] transition-colors"
                      >
                        Удалить игрока
                      </button>
                    </div>
                  </div>
                </form>
              </div>
            );
          })()}

          {/* Profile underline tabs + right action (+ Герой / Войти) */}
          <div className="flex items-center justify-between gap-3 px-4 sm:px-5 border-t border-[#262A30] bg-[#131619]">
            <div className="flex items-center gap-6">
              <button
                type="button"
                onClick={() => setProfileTab('tiers')}
                className={`py-2.5 text-[11px] font-mono font-semibold uppercase tracking-[0.08em] border-b-2 transition-colors ${
                  profileTab === 'tiers'
                    ? 'border-[#C6F02B] text-[#ECEFF2]'
                    : 'border-transparent text-[#8E95A0] hover:text-[#ECEFF2]'
                }`}
              >
                Пул
              </button>
              <button
                type="button"
                onClick={() => setProfileTab('stats')}
                className={`py-2.5 text-[11px] font-mono font-semibold uppercase tracking-[0.08em] border-b-2 transition-colors ${
                  profileTab === 'stats'
                    ? 'border-[#C6F02B] text-[#ECEFF2]'
                    : 'border-transparent text-[#8E95A0] hover:text-[#ECEFF2]'
                }`}
              >
                Статистика
              </button>
            </div>

            {canEditActive ? (
              profileTab === 'tiers' && (
                <button
                  type="button"
                  onClick={() => openPicker('confident')}
                  aria-label="Добавить героя"
                  title="Добавить героя"
                  className="h-7 px-2.5 inline-flex items-center gap-1 rounded-[2px] border border-[#2E333B] bg-[#15181C] hover:border-[#C6F02B] hover:text-[#C6F02B] text-[10px] font-mono font-semibold uppercase tracking-[0.06em] text-[#ECEFF2] transition-colors shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Герой</span>
                </button>
              )
            ) : !editablePlayerId || (isOwnCard && needsReauth) ? (
              <button
                type="button"
                onClick={onOpenTelegramAuth}
                title={
                  isOwnCard && needsReauth
                    ? 'Подтвердите вход в Telegram, чтобы редактировать пул'
                    : 'Авторизуйтесь, чтобы редактировать свой профиль'
                }
                className="h-7 px-2.5 inline-flex items-center gap-1.5 rounded-[2px] border border-[#262A30] bg-[#111315] hover:bg-[#1A1D21] hover:border-[#3A404A] text-[10px] font-mono uppercase tracking-[0.06em] text-[#D4D8DD] hover:text-[#ECEFF2] transition-colors shrink-0"
              >
                <Lock className="w-3 h-3 text-[#5F6670]" />
                <span>{isOwnCard && needsReauth ? 'Подтвердить' : 'Войти'}</span>
              </button>
            ) : (
              <span
                title="Можно редактировать только свой профиль"
                aria-label="Только просмотр"
                className="text-[#5F6670] shrink-0"
              >
                <Lock className="w-3.5 h-3.5" />
              </span>
            )}
          </div>
        </section>

        {profileTab === 'stats' && activeStats ? (
          <section className="space-y-4">
            <div className="grid grid-cols-2 lg:grid-cols-5 border border-[#262A30] rounded-[2px] overflow-hidden bg-[#15181C] divide-x divide-y divide-[#1E2227]">
              {(
                [
                  {
                    kind: 'games' as StatIconKind,
                    label: 'Игры',
                    value: String(activeStats.games),
                    accent: 'text-[#ECEFF2]',
                    hex: '#D4D8DD',
                    iconBox: 'bg-[#1D2127] border-[#343B46] text-[#ECEFF2]',
                  },
                  {
                    kind: 'medals' as StatIconKind,
                    label: 'MVP / SVP',
                    value: `${activeStats.mvpCount}/${activeStats.svpCount}`,
                    accent: 'text-amber-300',
                    hex: '#FCD34D',
                    iconBox: 'bg-amber-500/12 border-amber-400/40 text-amber-300',
                  },
                  {
                    kind: 'grades' as StatIconKind,
                    label: 'Оценки S / A',
                    value: `${activeStats.sGradeCount}/${activeStats.aGradeCount}`,
                    accent: 'text-orange-300',
                    hex: '#FDBA74',
                    iconBox: 'bg-orange-500/12 border-orange-400/40 text-orange-300',
                  },
                  {
                    kind: 'kda' as StatIconKind,
                    label: 'KDA',
                    value: activeStats.games === 0 ? '0' : activeStats.kda.toFixed(2),
                    accent: 'text-[#C6F02B]',
                    hex: '#C6F02B',
                    iconBox: 'bg-[#C6F02B]/12 border-[#C6F02B]/45 text-[#C6F02B]',
                  },
                  {
                    kind: 'kp' as StatIconKind,
                    label: 'Участие (KP)',
                    value: `${activeStats.killParticipation}%`,
                    accent: 'text-emerald-300',
                    hex: '#6EE7B7',
                    iconBox: 'bg-emerald-500/12 border-emerald-400/40 text-emerald-300',
                  },
                  {
                    kind: 'gold' as StatIconKind,
                    label: 'Золото / мин',
                    value: activeStats.avgGoldPerMin.toLocaleString('ru-RU').replace(/\u00a0/g, ' '),
                    accent: 'text-amber-200',
                    hex: '#FDE68A',
                    iconBox: 'bg-amber-400/10 border-amber-300/35 text-amber-200',
                  },
                  {
                    kind: 'damage' as StatIconKind,
                    label: 'Урон / мин',
                    value: activeStats.avgDamagePerMin.toLocaleString('ru-RU').replace(/\u00a0/g, ' '),
                    accent: 'text-rose-300',
                    hex: '#FDA4AF',
                    iconBox: 'bg-rose-500/12 border-rose-400/40 text-rose-300',
                  },
                  {
                    kind: 'tank' as StatIconKind,
                    label: 'Получено / мин',
                    value: activeStats.avgDamageTakenPerMin
                      .toLocaleString('ru-RU')
                      .replace(/\u00a0/g, ' '),
                    accent: 'text-sky-300',
                    hex: '#7DD3FC',
                    iconBox: 'bg-sky-500/12 border-sky-400/40 text-sky-300',
                  },
                  {
                    kind: 'turret' as StatIconKind,
                    label: 'Башням / игру',
                    value: activeStats.avgTurretDamage.toLocaleString('ru-RU').replace(/\u00a0/g, ' '),
                    accent: 'text-violet-300',
                    hex: '#C4B5FD',
                    iconBox: 'bg-violet-500/12 border-violet-400/40 text-violet-300',
                  },
                ]
              ).map((card) => (
                <div
                  key={card.label}
                  className="relative overflow-hidden flex items-center gap-2.5 sm:gap-3 px-3 py-2.5 sm:px-3.5 sm:py-3 bg-[#15181C]"
                >
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute top-0 inset-x-0 h-[1px] opacity-45"
                    style={{
                      background: `linear-gradient(90deg, transparent 0%, ${card.hex} 50%, transparent 100%)`,
                    }}
                  />
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute -bottom-3 -right-2 opacity-[0.035]"
                    style={{ color: card.hex }}
                  >
                    <StatIcon kind={card.kind} className="w-14 h-14 sm:w-16 sm:h-16" strokeWidth={1.25} />
                  </div>
                  <div
                    className={`relative z-10 w-10 h-10 sm:w-11 sm:h-11 rounded-[2px] border inline-flex items-center justify-center shrink-0 ${card.iconBox}`}
                    style={{ boxShadow: `0 0 18px ${card.hex}16` }}
                  >
                    <span
                      aria-hidden="true"
                      className="absolute top-0 left-0 w-1.5 h-[2px]"
                      style={{ backgroundColor: card.hex }}
                    />
                    <span
                      aria-hidden="true"
                      className="absolute bottom-0 right-0 w-1.5 h-[2px]"
                      style={{ backgroundColor: card.hex }}
                    />
                    <StatIcon kind={card.kind} className="w-5 h-5" strokeWidth={1.85} />
                  </div>
                  <div className="relative z-10 flex-1 min-w-0 flex flex-col items-center justify-center text-center">
                    <div
                      className={`font-mono text-xl sm:text-2xl font-bold tabular-nums leading-none tracking-tight ${card.accent}`}
                    >
                      {card.value}
                    </div>
                    <div className="text-[9px] sm:text-[10px] font-mono uppercase tracking-[0.05em] text-[#8E95A0] leading-tight mt-1">
                      {card.label}
                    </div>
                  </div>
                </div>
              ))}

              {/* 10th symmetrical card: Best Champion */}
              <div
                title={
                  activeBestChampion
                    ? `${activeBestChampion.champion.name} ${activeBestChampion.stat.wins}W/${activeBestChampion.stat.losses}L ${activeBestChampion.stat.winRate}% KDA ${activeBestChampion.stat.kda.toFixed(2)}`
                    : undefined
                }
                className="relative overflow-hidden flex items-center gap-2.5 sm:gap-3 px-3 py-2.5 sm:px-3.5 sm:py-3 bg-[#15181C]"
              >
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute top-0 inset-x-0 h-[1px] opacity-50"
                  style={{
                    background:
                      'linear-gradient(90deg, transparent 0%, #C6F02B 50%, transparent 100%)',
                  }}
                />
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute -bottom-3 -right-2 opacity-[0.04] text-[#C6F02B]"
                >
                  <Trophy className="w-14 h-14 sm:w-16 sm:h-16" strokeWidth={1.25} />
                </div>
                <div
                  className="relative z-10 w-10 h-10 sm:w-11 sm:h-11 rounded-[2px] border border-[#C6F02B]/45 bg-[#C6F02B]/12 text-[#C6F02B] inline-flex items-center justify-center shrink-0"
                  style={{ boxShadow: '0 0 18px #C6F02B18' }}
                >
                  {activeBestChampion ? (
                    <ChampionBadge
                      champion={activeBestChampion.champion}
                      size="full"
                      className="border-0"
                    />
                  ) : (
                    <Trophy className="w-5 h-5" strokeWidth={1.85} aria-hidden="true" />
                  )}
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute top-0 left-0 w-1.5 h-[2px] bg-[#C6F02B] z-10"
                  />
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute bottom-0 right-0 w-1.5 h-[2px] bg-[#C6F02B] z-10"
                  />
                </div>
                <div className="relative z-10 flex-1 min-w-0 flex flex-col items-center justify-center text-center">
                  <div
                    className={`leading-tight max-w-full ${
                      activeBestChampion
                        ? 'font-display text-base sm:text-lg font-bold text-[#ECEFF2] truncate'
                        : 'font-mono text-xl sm:text-2xl font-bold text-[#5F6670]'
                    }`}
                  >
                    {activeBestChampion ? activeBestChampion.champion.name : '—'}
                  </div>
                  <div className="text-[9px] sm:text-[10px] font-mono uppercase tracking-[0.05em] text-[#8E95A0] leading-tight mt-1">
                    Лучший герой
                  </div>
                </div>
              </div>
            </div>

            {activeStats.games === 0 && (
              <div className="bg-[#15181C] border border-[#262A30] rounded-[2px] px-4 py-6 text-center text-xs text-[#8E95A0]">
                Статистика считается автоматически после добавления результатов во вкладке «Матчи».
              </div>
            )}
          </section>
        ) : (
          <div className="space-y-3">
            {/* Top-5 Best Heroes Preview Bar */}
            {(() => {
              const customFeatured = normalizeFeaturedChampions(activePlayer.featured);
              return (
                <section className="w-full max-w-full rounded-[2px] border border-[#262A30] bg-[#15181C] p-3 sm:px-4 sm:py-2.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 overflow-hidden">
                  <div className="flex items-center justify-between gap-2 min-w-0 sm:contents">
                    <div className="min-w-0 sm:shrink-0 sm:order-1">
                      <div className="flex items-center gap-1.5 text-[10px] font-mono uppercase tracking-[0.08em] text-[#8E95A0] whitespace-nowrap">
                        <Star className="w-3 h-3 text-[#C6F02B] shrink-0" />
                        <span>Топ-5</span>
                      </div>
                      <div className="text-[10px] font-mono text-[#5F6670] tabular-nums mt-0.5">
                        {customFeatured.length} / {MAX_FEATURED_CHAMPIONS}
                      </div>
                    </div>

                    {canEditActive && (
                      <div className="flex items-center gap-1.5 shrink-0 sm:order-3">
                        {customFeatured.length > 0 && (
                          <button
                            type="button"
                            onClick={resetFeaturedChamps}
                            className="h-7 px-2 text-[10px] font-mono uppercase tracking-[0.06em] text-[#8E95A0] hover:text-[#ECEFF2] border border-[#262A30] hover:border-[#3A404A] bg-[#111315] rounded-[2px] transition-colors"
                          >
                            Сброс
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={openFeaturedPicker}
                          className="h-7 px-2.5 inline-flex items-center gap-1.5 text-[10px] font-mono font-semibold uppercase tracking-[0.06em] text-[#ECEFF2] hover:text-[#C6F02B] border border-[#2E333B] hover:border-[#C6F02B] bg-[#111315] rounded-[2px] transition-colors"
                        >
                          <Star className="w-3 h-3" />
                          <span>Выбрать</span>
                        </button>
                      </div>
                    )}
                  </div>

                  <div className="grid grid-cols-5 gap-2 w-full sm:w-auto sm:flex sm:items-center sm:gap-1.5 sm:order-2 sm:mr-auto sm:ml-2 pt-1 sm:pt-0">
                    {Array.from({ length: MAX_FEATURED_CHAMPIONS }).map((_, slotIdx) => {
                      const champId = customFeatured[slotIdx];
                      const champ = champId ? getChampion(champId) : undefined;
                      if (champ && champId) {
                        return (
                          <div
                            key={`${champId}-${slotIdx}`}
                            className="relative group w-full aspect-square max-w-[44px] mx-auto sm:mx-0 sm:w-9 sm:h-9"
                          >
                            <ChampionBadge
                              champion={champ}
                              size="full"
                              className="border-[#C6F02B]/55"
                            />
                            {canEditActive && (
                              <button
                                type="button"
                                onClick={() => toggleFeaturedChamp(champId)}
                                aria-label={`Убрать ${champ.name} из топ-5`}
                                className="absolute -top-1.5 -right-1.5 z-20 w-4 h-4 rounded-[2px] bg-[#111315] border border-[#3A404A] hover:border-rose-400 text-[#8E95A0] hover:text-rose-400 inline-flex items-center justify-center transition-colors"
                              >
                                <X className="w-2.5 h-2.5" />
                              </button>
                            )}
                          </div>
                        );
                      }
                      return canEditActive ? (
                        <button
                          key={`empty-${slotIdx}`}
                          type="button"
                          onClick={openFeaturedPicker}
                          aria-label="Выбрать героя в топ-5"
                          className="w-full aspect-square max-w-[44px] mx-auto sm:mx-0 sm:w-9 sm:h-9 rounded-[2px] border border-dashed border-[#323740] hover:border-[#C6F02B] bg-[#111315] text-[#5F6670] hover:text-[#C6F02B] inline-flex items-center justify-center transition-colors"
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                      ) : (
                        <div
                          key={`empty-${slotIdx}`}
                          className="w-full aspect-square max-w-[44px] mx-auto sm:mx-0 sm:w-9 sm:h-9 rounded-[2px] border border-dashed border-[#262A30] bg-[#111315]/60"
                        />
                      );
                    })}
                  </div>
                </section>
              );
            })()}

            {/* Horizontal Pool: Уверенно -> Стабильно -> Ситуативно */}
            <section className="rounded-[2px] border border-[#262A30] overflow-hidden bg-[#15181C] divide-y divide-[#1E2227]">
            {TIER_ORDER.map((tier) => {
              const meta = TIER_META[tier];
              const list = activePlayer.tiers[tier];
              const isDropActive = canEditActive && dropTier === tier;
              return (
                <div
                  key={tier}
                  onDragOver={(e) => {
                    if (!canEditActive) return;
                    e.preventDefault();
                    setDropTier(tier);
                  }}
                  onDragLeave={() => {
                    if (dropTier === tier) setDropTier(null);
                  }}
                  onDrop={(e) => {
                    if (!canEditActive) return;
                    e.preventDefault();
                    handleDropOnTier(tier);
                  }}
                  className={`flex flex-row items-stretch transition-colors ${
                    isDropActive ? 'bg-[#1A1D21]' : 'bg-[#15181C]'
                  }`}
                >
                  <div
                    className="w-24 sm:w-32 shrink-0 flex flex-col items-center justify-center gap-0.5 py-3 px-2 border-r border-[#262A30] text-center"
                    style={{ backgroundColor: meta.bg }}
                  >
                    <span
                      className="font-display text-xs sm:text-sm font-bold leading-tight tracking-[0.02em]"
                      style={{ color: meta.color }}
                    >
                      {meta.label}
                    </span>
                    <span className="text-[10px] font-mono tabular-nums text-[#8E95A0]">
                      {list.length}
                    </span>
                  </div>

                  <div className="flex-1 p-2 sm:p-2.5 flex flex-wrap items-center gap-1.5 min-h-[58px]">
                    {list.map((champId) => {
                      const champ = getChampion(champId);
                      if (!champ) return null;
                      return (
                        <div
                          key={champId}
                          draggable={canEditActive}
                          onDragStart={() => {
                            if (!canEditActive) return;
                            setDragChamp({ id: champId, fromTier: tier });
                          }}
                          onDragEnd={() => {
                            setDragChamp(null);
                            setDropTier(null);
                          }}
                          className={`flex items-center gap-1.5 pl-1 ${
                            canEditActive ? 'pr-0.5 cursor-grab active:cursor-grabbing' : 'pr-2'
                          } py-1 bg-[#111315] border border-[#262A30] rounded-[2px]`}
                        >
                          <ChampionBadge champion={champ} size="xs" />
                          <span className="text-[11px] sm:text-xs font-medium text-[#ECEFF2] whitespace-nowrap">
                            {champ.name}
                          </span>
                          {canEditActive && (
                            <div className="flex items-center">
                              {tier !== 'confident' && (
                                <button
                                  onClick={() => moveChamp(champId, tier, -1)}
                                  aria-label="Выше"
                                  className="w-5 h-5 inline-flex items-center justify-center rounded-[2px] text-[#5F6670] hover:text-[#C6F02B]"
                                >
                                  <ArrowUp className="w-3 h-3" />
                                </button>
                              )}
                              {tier !== 'situational' && (
                                <button
                                  onClick={() => moveChamp(champId, tier, 1)}
                                  aria-label="Ниже"
                                  className="w-5 h-5 inline-flex items-center justify-center rounded-[2px] text-[#5F6670] hover:text-amber-300"
                                >
                                  <ArrowDown className="w-3 h-3" />
                                </button>
                              )}
                              <button
                                onClick={() => removeChamp(champId, tier)}
                                aria-label="Удалить"
                                className="w-5 h-5 inline-flex items-center justify-center rounded-[2px] text-[#5F6670] hover:text-rose-400"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })}

                    {canEditActive && (
                      <button
                        onClick={() => openPicker(tier)}
                        aria-label={`Добавить в ${meta.label}`}
                        className="w-8 h-8 inline-flex items-center justify-center text-[#8E95A0] hover:text-[#C6F02B] bg-[#111315] border border-dashed border-[#323740] hover:border-[#C6F02B] rounded-[2px] transition-colors"
                      >
                        <Plus className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
            </section>
          </div>
        )}

        {/* Top-5 Featured Preview Picker Modal */}
        {canEditActive && featuredPickerOpen &&
          createPortal(
            (() => {
              const selectedIds = normalizeFeaturedChampions(activePlayer.featured);
              const q = featuredSearch.trim().toLowerCase();
              const poolIdsOrdered = [
                ...activePlayer.tiers.confident,
                ...activePlayer.tiers.stable,
                ...activePlayer.tiers.situational,
              ];
              const poolIdSet = new Set(poolIdsOrdered);
              const baseList =
                featuredScope === 'pool'
                  ? poolIdsOrdered
                      .map((id) => getChampion(id))
                      .filter((c): c is NonNullable<typeof c> => Boolean(c))
                  : CHAMPIONS;
              const catalog = baseList.filter((c) => {
                if (featuredRoleFilter !== 'all' && !c.roles.includes(featuredRoleFilter)) {
                  return false;
                }
                if (
                  q &&
                  !c.name.toLowerCase().includes(q) &&
                  !c.nameEn.toLowerCase().includes(q)
                ) {
                  return false;
                }
                return true;
              });

              return (
                <div
                  role="dialog"
                  aria-modal="true"
                  aria-label="Выбор 5 лучших героев"
                  onClick={(e) => {
                    if (e.target === e.currentTarget) setFeaturedPickerOpen(false);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') {
                      e.stopPropagation();
                      setFeaturedPickerOpen(false);
                    }
                  }}
                  className="fixed inset-0 z-[70] flex items-center justify-center p-2 sm:p-4 bg-black/80"
                >
                  <div className="w-full max-w-4xl bg-[#15181C] border border-[#2E333B] rounded-[2px] flex flex-col max-h-[88dvh] sm:max-h-[84vh] overflow-hidden shadow-[0_24px_64px_rgba(0,0,0,0.75)]">
                    <div className="flex items-center justify-between gap-2 px-3 sm:px-5 py-2.5 sm:py-3 border-b border-[#262A30] bg-[#131619] shrink-0">
                      <div className="flex items-center gap-2 min-w-0">
                        <Star className="w-4 h-4 text-[#C6F02B] shrink-0" />
                        <span className="font-display text-sm font-bold uppercase tracking-[0.06em] text-[#ECEFF2] truncate">
                          Топ-5
                        </span>
                        <span className="text-xs font-mono text-[#8E95A0] tabular-nums shrink-0">
                          {selectedIds.length} / {MAX_FEATURED_CHAMPIONS}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setFeaturedPickerOpen(false)}
                        aria-label="Закрыть"
                        className="w-8 h-8 inline-flex items-center justify-center rounded-[2px] text-[#8E95A0] hover:text-[#ECEFF2] hover:bg-[#1A1D21] transition-colors"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>

                    {/* Selected 5 slots preview */}
                    <div className="px-3 sm:px-5 py-2.5 border-b border-[#262A30] bg-[#14171B] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 shrink-0">
                      <div className="grid grid-cols-5 gap-2 w-full sm:w-auto sm:flex sm:items-center sm:gap-1.5 pt-1 sm:pt-0">
                        {Array.from({ length: MAX_FEATURED_CHAMPIONS }).map((_, i) => {
                          const cid = selectedIds[i];
                          const champ = cid ? getChampion(cid) : undefined;
                          if (champ && cid) {
                            return (
                              <button
                                key={`sel-${cid}`}
                                type="button"
                                onClick={() => toggleFeaturedChamp(cid)}
                                title={`Убрать ${champ.name}`}
                                className="relative group w-full aspect-square max-w-[44px] mx-auto sm:mx-0 sm:w-9 sm:h-9"
                              >
                                <ChampionBadge
                                  champion={champ}
                                  size="full"
                                  className="border-[#C6F02B]/70"
                                />
                                <span className="absolute -top-1 -left-1 z-10 w-3.5 h-3.5 rounded-[2px] bg-[#C6F02B] text-[#111315] text-[9px] font-mono font-bold inline-flex items-center justify-center leading-none">
                                  {i + 1}
                                </span>
                              </button>
                            );
                          }
                          return (
                            <div
                              key={`sel-empty-${i}`}
                              className="w-full aspect-square max-w-[44px] mx-auto sm:mx-0 sm:w-9 sm:h-9 rounded-[2px] border border-dashed border-[#323740] bg-[#111315] text-[10px] font-mono text-[#5F6670] inline-flex items-center justify-center"
                            >
                              {i + 1}
                            </div>
                          );
                        })}
                      </div>

                      <div className="grid grid-cols-2 sm:flex sm:items-center w-full sm:w-auto border border-[#262A30] bg-[#111315] rounded-[2px] divide-x divide-[#262A30]">
                        <button
                          type="button"
                          onClick={() => setFeaturedScope('pool')}
                          className={`h-7 px-2.5 text-[10px] font-mono uppercase tracking-[0.06em] whitespace-nowrap transition-colors ${
                            featuredScope === 'pool'
                              ? 'bg-[#C6F02B]/15 text-[#C6F02B] font-bold'
                              : 'text-[#6F7782] hover:text-[#ECEFF2]'
                          }`}
                        >
                          Из пула ({poolIdSet.size})
                        </button>
                        <button
                          type="button"
                          onClick={() => setFeaturedScope('all')}
                          className={`h-7 px-2.5 text-[10px] font-mono uppercase tracking-[0.06em] whitespace-nowrap transition-colors ${
                            featuredScope === 'all'
                              ? 'bg-[#C6F02B]/15 text-[#C6F02B] font-bold'
                              : 'text-[#6F7782] hover:text-[#ECEFF2]'
                          }`}
                        >
                          Все герои
                        </button>
                      </div>
                    </div>

                    <div className="px-3 sm:px-5 py-2.5 space-y-2 border-b border-[#262A30] bg-[#14171B] shrink-0">
                      <div className="relative">
                        <Search className="w-3.5 h-3.5 text-[#5F6670] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          type="text"
                          value={featuredSearch}
                          onChange={(e) => setFeaturedSearch(e.target.value)}
                          placeholder="Поиск героя..."
                          className="w-full h-8 pl-8 pr-8 bg-[#111315] border border-[#262A30] focus:border-[#C6F02B] rounded-[2px] text-xs text-[#ECEFF2] placeholder:text-[#5F6670] outline-none"
                        />
                        {featuredSearch && (
                          <button
                            type="button"
                            onClick={() => setFeaturedSearch('')}
                            aria-label="Очистить поиск"
                            className="absolute right-2 top-1/2 -translate-y-1/2 text-[#5F6670] hover:text-[#ECEFF2]"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>

                      <div className="flex items-center gap-1 overflow-x-auto pb-0.5">
                        <button
                          type="button"
                          onClick={() => setFeaturedRoleFilter('all')}
                          className={`h-7 px-2.5 text-[10px] font-mono uppercase tracking-[0.06em] rounded-[2px] border shrink-0 transition-colors ${
                            featuredRoleFilter === 'all'
                              ? 'bg-[#C6F02B]/15 border-[#C6F02B] text-[#C6F02B] font-bold'
                              : 'bg-[#111315] border-[#262A30] text-[#8E95A0] hover:text-[#ECEFF2]'
                          }`}
                        >
                          Все
                        </button>
                        {LANE_ORDER.map((r) => (
                          <button
                            key={r}
                            type="button"
                            onClick={() => setFeaturedRoleFilter(r)}
                            className={`h-7 px-2.5 inline-flex items-center gap-1 text-[10px] font-mono uppercase tracking-[0.06em] rounded-[2px] border shrink-0 transition-colors ${
                              featuredRoleFilter === r
                                ? 'bg-[#C6F02B]/15 border-[#C6F02B] text-[#C6F02B] font-bold'
                                : 'bg-[#111315] border-[#262A30] text-[#8E95A0] hover:text-[#ECEFF2]'
                            }`}
                          >
                            <RoleIcon role={r} className="w-3 h-3" />
                            <span>{ROLE_SHORT[r]}</span>
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="flex-1 overflow-y-auto p-3 sm:p-5 bg-[#111315]">
                      {catalog.length === 0 ? (
                        <div className="py-10 text-center space-y-2.5">
                          <p className="text-xs text-[#8E95A0]">
                            {featuredScope === 'pool' && poolIdSet.size === 0
                              ? 'В пуле пока нет героев — переключитесь на «Все герои».'
                              : 'Герои не найдены.'}
                          </p>
                          {featuredScope === 'pool' && poolIdSet.size === 0 && (
                            <button
                              type="button"
                              onClick={() => setFeaturedScope('all')}
                              className="px-3 py-1.5 text-[11px] font-mono uppercase tracking-[0.05em] text-[#ECEFF2] bg-[#1A1D21] border border-[#2E333B] hover:border-[#464D58] rounded-[2px]"
                            >
                              Показать всех героев
                            </button>
                          )}
                        </div>
                      ) : (
                        <div className="grid grid-cols-4 sm:grid-cols-7 md:grid-cols-8 lg:grid-cols-10 gap-1.5">
                          {catalog.map((champ) => {
                            const selIdx = selectedIds.indexOf(champ.id);
                            const isSelected = selIdx >= 0;
                            const isFull = !isSelected && selectedIds.length >= MAX_FEATURED_CHAMPIONS;
                            const poolTier = TIER_ORDER.find((t) =>
                              activePlayer.tiers[t].includes(champ.id)
                            );
                            return (
                              <button
                                key={champ.id}
                                type="button"
                                disabled={isFull}
                                onClick={() => toggleFeaturedChamp(champ.id)}
                                title={`${champ.name} (${champ.nameEn})`}
                                className={`relative flex flex-col items-center gap-1 p-1.5 rounded-[2px] border text-center transition-colors ${
                                  isSelected
                                    ? 'bg-[#C6F02B]/15 border-[#C6F02B] text-[#ECEFF2]'
                                    : isFull
                                      ? 'opacity-35 bg-[#15181C] border-[#1E2227] text-[#6F7782] cursor-not-allowed'
                                      : 'bg-[#15181C] border-[#262A30] text-[#ECEFF2] hover:border-[#464D58] hover:bg-[#1A1D21]'
                                }`}
                              >
                                {isSelected && (
                                  <span className="absolute top-0.5 right-0.5 z-10 w-4 h-4 rounded-[2px] bg-[#C6F02B] text-[#111315] text-[9px] font-mono font-bold inline-flex items-center justify-center leading-none">
                                    {selIdx + 1}
                                  </span>
                                )}
                                {!isSelected && poolTier && (
                                  <span
                                    className="absolute top-0.5 right-0.5 z-10 px-1 py-[1px] text-[8px] font-mono font-bold leading-none rounded-[2px] border border-[#2E333B]"
                                    style={{
                                      backgroundColor: '#111315',
                                      color: TIER_META[poolTier].color,
                                    }}
                                  >
                                    {TIER_META[poolTier].short}
                                  </span>
                                )}
                                <ChampionBadge champion={champ} size="xs" muted={isFull} />
                                <span className="text-[10px] leading-tight font-medium truncate max-w-full">
                                  {champ.name}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    <div className="flex items-center justify-between gap-3 px-3 sm:px-5 py-2.5 border-t border-[#262A30] bg-[#131619] shrink-0">
                      <div className="text-xs font-mono text-[#8E95A0] tabular-nums">
                        Выбрано:{' '}
                        <span className="text-[#ECEFF2] font-semibold">{selectedIds.length}</span> /{' '}
                        {MAX_FEATURED_CHAMPIONS}
                      </div>
                      <div className="flex items-center gap-2">
                        {selectedIds.length > 0 && (
                          <button
                            type="button"
                            onClick={resetFeaturedChamps}
                            className="h-8 px-3 text-[11px] font-mono uppercase tracking-[0.06em] text-[#8E95A0] hover:text-[#ECEFF2] bg-[#111315] border border-[#262A30] hover:border-[#3A404A] rounded-[2px] transition-colors"
                          >
                            Сбросить
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setFeaturedPickerOpen(false)}
                          className="h-8 px-4 text-xs font-mono font-bold uppercase tracking-[0.06em] bg-[#C6F02B] hover:bg-[#D4F750] text-[#111315] rounded-[2px] transition-colors"
                        >
                          Готово
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })(),
            document.body
          )}

        {/* Champion Picker Modal — compact grid anchored cleanly to viewport */}
        {canEditActive && pickerTier &&
          createPortal(
            <div
              role="dialog"
              aria-modal="true"
              aria-label="Выбор героев в пул"
              onClick={(e) => {
                if (e.target === e.currentTarget) setPickerTier(null);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  e.stopPropagation();
                  setPickerTier(null);
                }
              }}
              className="fixed inset-0 z-[70] flex items-center justify-center p-2 sm:p-4 bg-black/80"
            >
              <div className="w-full max-w-4xl bg-[#15181C] border border-[#2E333B] rounded-[2px] flex flex-col max-h-[88dvh] sm:max-h-[84vh] overflow-hidden shadow-[0_24px_64px_rgba(0,0,0,0.75)]">
                <div className="flex flex-wrap items-center justify-between gap-2 px-3 sm:px-5 py-2.5 sm:py-3 border-b border-[#262A30] bg-[#131619] shrink-0">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="flex items-center border border-[#262A30] bg-[#111315] rounded-[2px] divide-x divide-[#262A30]">
                      {TIER_ORDER.map((t) => {
                        const count = activePlayer.tiers[t].length;
                        return (
                          <button
                            key={t}
                            type="button"
                            onClick={() => setPickerTier(t)}
                            className="h-8 px-2.5 sm:px-3 inline-flex items-center gap-1.5 text-[11px] sm:text-xs font-mono font-bold transition-colors whitespace-nowrap"
                            style={
                              pickerTier === t
                                ? { backgroundColor: TIER_META[t].bg, color: TIER_META[t].color }
                                : { color: '#6F7782' }
                            }
                          >
                            <span className="sm:hidden">{TIER_META[t].short}</span>
                            <span className="hidden sm:inline">{TIER_META[t].label}</span>
                            <span className="text-[10px] font-normal opacity-80 tabular-nums">
                              {count}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                    <span className="hidden md:inline text-xs font-mono uppercase tracking-[0.05em] text-[#8E95A0]">
                      Выбор героев
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setPickerTier(null)}
                    aria-label="Закрыть"
                    className="w-8 h-8 inline-flex items-center justify-center rounded-[2px] text-[#8E95A0] hover:text-[#ECEFF2] hover:bg-[#1A1D21] transition-colors"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="px-3 sm:px-5 py-2.5 space-y-2 border-b border-[#262A30] bg-[#14171B] shrink-0">
                  <div className="relative">
                    <Search className="w-4 h-4 text-[#5F6670] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      placeholder="Поиск героя (рус / eng)..."
                      className="w-full h-9 pl-9 pr-9 text-sm bg-[#111315] border border-[#2E333B] rounded-[2px] text-[#ECEFF2] placeholder:text-[#5F6670] focus:outline-none focus:border-[#C6F02B]"
                    />
                    {search && (
                      <button
                        type="button"
                        onClick={() => setSearch('')}
                        aria-label="Очистить поиск"
                        className="w-7 h-7 inline-flex items-center justify-center rounded-[2px] text-[#8E95A0] hover:text-[#ECEFF2] absolute right-1 top-1/2 -translate-y-1/2"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex gap-1.5 overflow-x-auto pb-0.5">
                      {(['all', 'top', 'jungle', 'mid', 'adc', 'sup'] as const).map((r) => (
                        <button
                          key={r}
                          type="button"
                          onClick={() => setRoleFilter(r)}
                          className={`inline-flex items-center gap-1 h-7 px-2.5 text-[11px] font-mono uppercase tracking-[0.05em] rounded-[2px] border transition-colors whitespace-nowrap shrink-0 ${
                            roleFilter === r
                              ? 'bg-[#C6F02B] border-[#C6F02B] text-[#111315] font-bold'
                              : 'bg-[#111315] border-[#262A30] text-[#8E95A0] hover:text-[#ECEFF2] hover:border-[#3A404A]'
                          }`}
                        >
                          {r === 'all' ? 'Все' : <RoleIcon role={r} className="w-3.5 h-3.5" />}
                          {r !== 'all' && <span>{ROLE_SHORT[r]}</span>}
                        </button>
                      ))}
                    </div>
                    <span className="hidden sm:inline text-[11px] font-mono tabular-nums text-[#5F6670] shrink-0">
                      {filteredCatalog.length}
                    </span>
                  </div>
                </div>

                <div className="flex-1 p-2.5 sm:p-4 overflow-y-auto overscroll-contain min-h-[200px]">
                  {filteredCatalog.length === 0 ? (
                    <div className="h-40 flex flex-col items-center justify-center gap-2 text-center">
                      <div className="text-sm text-[#8E95A0]">Герой не найден</div>
                      {(search || roleFilter !== 'all') && (
                        <button
                          type="button"
                          onClick={() => {
                            setSearch('');
                            setRoleFilter('all');
                          }}
                          className="px-3 py-1.5 text-[11px] font-mono uppercase tracking-[0.05em] text-[#ECEFF2] bg-[#1A1D21] border border-[#2E333B] hover:border-[#464D58] rounded-[2px]"
                        >
                          Сбросить фильтры
                        </button>
                      )}
                    </div>
                  ) : (
                    <div className="grid grid-cols-4 sm:grid-cols-7 md:grid-cols-8 lg:grid-cols-10 gap-1.5">
                      {filteredCatalog.map((champ) => {
                        const alreadyInThis = activePlayer.tiers[pickerTier].includes(champ.id);
                        const otherTier = !alreadyInThis
                          ? TIER_ORDER.find((t) => t !== pickerTier && activePlayer.tiers[t].includes(champ.id))
                          : undefined;
                        return (
                          <button
                            key={champ.id}
                            type="button"
                            onClick={() => {
                              if (alreadyInThis) {
                                removeChamp(champ.id, pickerTier);
                              } else {
                                addChampToTier(champ.id, pickerTier);
                              }
                            }}
                            title={`${champ.name} (${champ.nameEn})`}
                            className={`relative flex flex-col items-center gap-1 p-1.5 rounded-[2px] border text-center transition-colors ${
                              alreadyInThis
                                ? 'bg-[#C6F02B]/15 border-[#C6F02B] text-[#ECEFF2]'
                                : otherTier
                                  ? 'bg-[#111315]/60 border-[#1E2227] text-[#8E95A0] hover:border-[#3A404A] hover:text-[#ECEFF2]'
                                  : 'bg-[#111315] border-[#262A30] text-[#ECEFF2] hover:border-[#464D58] hover:bg-[#1A1D21]'
                            }`}
                          >
                            {alreadyInThis && (
                              <span className="absolute top-0.5 right-0.5 z-10 w-3.5 h-3.5 rounded-[2px] bg-[#C6F02B] text-[#111315] inline-flex items-center justify-center">
                                <Check className="w-2.5 h-2.5 stroke-[3]" />
                              </span>
                            )}
                            {otherTier && (
                              <span
                                className="absolute top-0.5 right-0.5 z-10 px-1 py-[1px] text-[8px] font-mono font-bold leading-none rounded-[2px] border border-[#2E333B]"
                                style={{
                                  backgroundColor: '#111315',
                                  color: TIER_META[otherTier].color,
                                }}
                              >
                                {TIER_META[otherTier].short}
                              </span>
                            )}
                            <ChampionBadge
                              champion={champ}
                              size="xs"
                              muted={Boolean(otherTier)}
                            />
                            <span className="text-[10px] leading-tight font-medium truncate max-w-full">
                              {champ.name}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                <div className="flex items-center justify-between gap-3 px-3 sm:px-5 py-2.5 border-t border-[#262A30] bg-[#131619] shrink-0">
                  <div className="text-xs font-mono text-[#8E95A0] tabular-nums">
                    В «<span style={{ color: TIER_META[pickerTier].color }} className="font-bold">{TIER_META[pickerTier].label}</span>»:{' '}
                    <span className="text-[#ECEFF2] font-semibold">{activePlayer.tiers[pickerTier].length}</span> / {MAX_POOL_CATEGORY_SIZE}
                  </div>
                  <button
                    type="button"
                    onClick={() => setPickerTier(null)}
                    className="h-8 px-4 text-xs font-mono font-bold uppercase tracking-[0.06em] bg-[#C6F02B] hover:bg-[#D4F750] text-[#111315] rounded-[2px] transition-colors"
                  >
                    Готово
                  </button>
                </div>
              </div>
            </div>,
            document.body
          )}
      </div>
    );
  }

  // Dense Tactical Roster View (compact rows instead of giant empty avatar boxes)
  return (
    <div className="space-y-6">
      <div className="flex items-end justify-between border-b border-[#262A30] pb-3">
        <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-[0.04em] uppercase text-[#ECEFF2]">
          Состав
        </h1>
        {isAdmin ? (
          <button
            type="button"
            onClick={() => {
              setNewNick('');
              setNewId('');
              setNewIdTouched(false);
              setNewRole('mid');
              setNewIsSub(true);
              setNewIsCaptain(false);
              setNewJoinedAt(new Date().toISOString().slice(0, 10));
              setAddError(null);
              setAddOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-mono font-bold uppercase tracking-[0.06em] text-[#111315] bg-[#C6F02B] hover:bg-[#D4F750] rounded-[2px] transition-colors"
          >
            <UserPlus className="w-3.5 h-3.5" />
            <span>Игрок</span>
          </button>
        ) : !editablePlayerId ? (
          <button
            type="button"
            onClick={onOpenTelegramAuth}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-mono uppercase tracking-[0.06em] border border-[#262A30] bg-[#15181C] text-[#8E95A0] hover:text-[#ECEFF2] hover:border-[#3A404A] rounded-[2px] transition-colors"
          >
            <Lock className="w-3 h-3" aria-label="Только просмотр" />
            <span>Войти</span>
          </button>
        ) : null}
      </div>

      {isAdmin && addOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-label="Добавить игрока"
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const nickname = newNick.trim().slice(0, 40);
              const id = (newIdTouched ? newId : slugifyPlayerId(nickname)).trim().toLowerCase();
              if (!nickname) {
                setAddError('Введите ник игрока');
                return;
              }
              if (!/^[a-z0-9_-]{2,40}$/.test(id)) {
                setAddError('ID должен содержать 2–40 латинских букв, цифр, _ или -');
                return;
              }
              if (players.some((p) => p.id.toLowerCase() === id)) {
                setAddError('Игрок с таким ID уже есть в составе');
                return;
              }
              onAddPlayer({
                id,
                nickname,
                role: newRole,
                isSub: newIsSub,
                isCaptain: newIsCaptain,
                bio: '',
                joinedAt: /^\d{4}-\d{2}-\d{2}$/.test(newJoinedAt) ? newJoinedAt : undefined,
                tiers: createEmptyPool(),
                updatedAt: new Date().toISOString(),
              });
              setAddOpen(false);
            }}
            className="w-full max-w-[420px] bg-[#131619] border border-[#262A30] rounded-[2px] overflow-hidden shadow-2xl"
          >
            <div className="flex items-center justify-between px-4 py-3 border-b border-[#262A30] bg-[#111315]">
              <div className="flex items-center gap-2">
                <UserPlus className="w-4 h-4 text-[#C6F02B]" />
                <h2 className="font-display text-sm font-bold uppercase tracking-[0.1em] text-[#ECEFF2]">
                  Добавить игрока
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setAddOpen(false)}
                aria-label="Закрыть"
                className="w-7 h-7 inline-flex items-center justify-center rounded-[2px] text-[#8E95A0] hover:text-white hover:bg-[#1A1D21]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 space-y-3">
              {addError && (
                <div className="px-3 py-2 text-xs text-rose-200 bg-rose-950/50 border border-rose-500/40 rounded-[2px]">
                  {addError}
                </div>
              )}

              <label className="block space-y-1">
                <span className="text-[10px] font-mono uppercase tracking-[0.08em] text-[#8E95A0]">
                  Никнейм
                </span>
                <input
                  autoFocus
                  value={newNick}
                  onChange={(e) => {
                    const val = e.target.value;
                    setNewNick(val);
                    setAddError(null);
                    if (!newIdTouched) setNewId(slugifyPlayerId(val));
                  }}
                  placeholder="Например, Shadow"
                  maxLength={40}
                  className="w-full h-9 px-3 text-sm bg-[#111315] border border-[#262A30] focus:border-[#C6F02B] focus:outline-none text-[#ECEFF2] rounded-[2px]"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-[10px] font-mono uppercase tracking-[0.08em] text-[#8E95A0]">
                  ID (латиница, для бота и ссылок)
                </span>
                <input
                  value={newId}
                  onChange={(e) => {
                    setNewIdTouched(true);
                    setNewId(e.target.value.toLowerCase().replace(/[^a-z0-9_-]/g, ''));
                    setAddError(null);
                  }}
                  placeholder="shadow"
                  maxLength={40}
                  className="w-full h-8 px-3 text-xs font-mono bg-[#111315] border border-[#262A30] focus:border-[#C6F02B] focus:outline-none text-[#CFD4DC] rounded-[2px]"
                />
              </label>

              <div className="grid grid-cols-2 gap-2.5">
                <div className="block space-y-1">
                  <span className="text-[10px] font-mono uppercase tracking-[0.08em] text-[#8E95A0]">
                    Роль
                  </span>
                  <TacticalSelect
                    ariaLabel="Роль нового игрока"
                    value={newRole}
                    onChange={(val) => setNewRole(val as LaneRole)}
                    buttonClassName="bg-[#111315] border-[#262A30]"
                    options={(['top', 'jungle', 'mid', 'adc', 'sup'] as const).map((r) => ({
                      value: r,
                      label: ROLE_LABELS[r],
                      icon: <RoleIcon role={r} className="w-3.5 h-3.5" />,
                    }))}
                  />
                </div>

                <label className="block space-y-1">
                  <span className="text-[10px] font-mono uppercase tracking-[0.08em] text-[#8E95A0]">
                    Дата вступления
                  </span>
                  <input
                    type="date"
                    value={newJoinedAt}
                    onChange={(e) => setNewJoinedAt(e.target.value)}
                    className="w-full h-9 px-2 text-xs font-mono bg-[#111315] border border-[#262A30] focus:border-[#C6F02B] focus:outline-none text-[#ECEFF2] rounded-[2px]"
                  />
                </label>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setNewIsSub(false)}
                  className={`h-8 text-[11px] font-mono font-bold uppercase tracking-[0.06em] rounded-[2px] border transition-colors ${
                    !newIsSub
                      ? 'bg-[#C6F02B]/15 border-[#C6F02B] text-[#C6F02B]'
                      : 'bg-[#111315] border-[#262A30] text-[#8E95A0]'
                  }`}
                >
                  Основа
                </button>
                <button
                  type="button"
                  onClick={() => setNewIsSub(true)}
                  className={`h-8 text-[11px] font-mono font-bold uppercase tracking-[0.06em] rounded-[2px] border transition-colors ${
                    newIsSub
                      ? 'bg-[#C6F02B]/15 border-[#C6F02B] text-[#C6F02B]'
                      : 'bg-[#111315] border-[#262A30] text-[#8E95A0]'
                  }`}
                >
                  Запас
                </button>
              </div>

              <label className="flex items-center gap-2 text-xs text-[#CFD4DC] cursor-pointer select-none pt-0.5">
                <input
                  type="checkbox"
                  checked={newIsCaptain}
                  onChange={(e) => setNewIsCaptain(e.target.checked)}
                  className="accent-[#C6F02B]"
                />
                <span>Капитан команды</span>
              </label>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#262A30]">
                <button
                  type="button"
                  onClick={() => setAddOpen(false)}
                  className="h-9 px-3.5 text-xs font-medium text-[#8E95A0] hover:text-white bg-[#15181C] border border-[#262A30] rounded-[2px]"
                >
                  Отмена
                </button>
                <button
                  type="submit"
                  className="h-9 px-4 text-xs font-bold uppercase tracking-[0.08em] text-[#111315] bg-[#C6F02B] hover:bg-[#D4F750] rounded-[2px]"
                >
                  Добавить
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Main Roster */}
      <section className="space-y-2">
        <div className="text-[11px] font-mono uppercase tracking-[0.1em] text-[#8E95A0]">
          Основной состав
        </div>

        <div className="border border-[#262A30] bg-[#15181C] rounded-[2px] divide-y divide-[#1E2227]">
          <div className="hidden sm:grid sm:grid-cols-[1fr_7rem_10.75rem_1.5rem] items-center gap-3 px-4 py-1.5 bg-[#131619] text-[10px] font-mono uppercase tracking-[0.1em] text-[#5F6670]">
            <span>Игрок / Роль</span>
            <span className="text-right">KDA / Игры</span>
            <span className="text-right">Топ-5</span>
            <span />
          </div>

          {mainRoster.map((player) => (
            <RosterRow
              key={player.id}
              player={player}
              stats={playerStatsMap[player.id]}
              isMine={Boolean(editablePlayerId && player.id === editablePlayerId)}
              onOpen={() => onSelectPlayer(player.id)}
            />
          ))}
        </div>
      </section>

      {/* Subs */}
      {subs.length > 0 && (
        <section className="space-y-2">
          <div className="text-[11px] font-mono uppercase tracking-[0.1em] text-[#8E95A0]">
            {ROLE_LABELS.sub}
          </div>

          <div className="border border-[#262A30] bg-[#15181C] rounded-[2px] divide-y divide-[#1E2227]">
            {subs.map((player) => (
              <RosterRow
                key={player.id}
                player={player}
                stats={playerStatsMap[player.id]}
                isMine={Boolean(editablePlayerId && player.id === editablePlayerId)}
                onOpen={() => onSelectPlayer(player.id)}
              />
            ))}
          </div>
        </section>
      )}

      {/* Former players history */}
      {formerPlayers.length > 0 && (
        <section className="space-y-2 pt-2">
          <div className="flex items-center gap-2 text-[11px] font-mono uppercase tracking-[0.1em] text-[#8E95A0]">
            <History className="w-3.5 h-3.5 text-[#5F6670]" />
            <span>История игроков</span>
          </div>

          <div className="border border-[#262A30] bg-[#131619] rounded-[2px] divide-y divide-[#1E2227]">
            {formerPlayers.map((fp) => {
              const roleColor = ROLE_FRAME_COLORS[fp.role] || ROLE_FRAME_COLORS.sub;
              const stats = formerStatsMap[fp.id];
              const hasGames = Boolean(stats && stats.games > 0);
              const joinedFmt = formatJoinedDate(fp.joinedAt);
              const leftFmt = formatJoinedDate(fp.leftAt);
              const alreadyActive = players.some((p) => p.id === fp.id);
              const confirmingRemove = confirmRemoveHistoryId === fp.id;

              return (
                <div
                  key={fp.id}
                  className="px-3 sm:px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="opacity-70 shrink-0">
                      <PlayerAvatar
                        playerId={fp.id}
                        nickname={fp.nickname}
                        role={fp.role}
                        isCaptain={fp.isCaptain}
                        className="w-9 h-9 rounded-[2px]"
                        crownClassName="w-3 h-3 p-[1.5px]"
                      />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="font-display text-sm sm:text-base font-bold text-[#CFD4DC] truncate leading-tight">
                          {fp.nickname}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[10px] font-mono mt-0.5 text-[#6F7782]">
                        <RoleIcon role={fp.role} className="w-3 h-3 shrink-0" />
                        <span style={{ color: roleColor }} className="font-semibold opacity-85">
                          {fp.role === 'sub' ? 'SUB' : ROLE_SHORT[fp.role]}
                        </span>
                        <span>
                          {joinedFmt && leftFmt
                            ? `${joinedFmt} — ${leftFmt}`
                            : leftFmt
                              ? `в команде до ${leftFmt}`
                              : 'бывший игрок'}
                        </span>
                        {hasGames && stats && (
                          <span className="text-[#8E95A0] tabular-nums">
                            {stats.wins}W/{stats.losses}L KDA {stats.kda.toFixed(2)}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {isAdmin && (
                    <div className="flex items-center justify-end gap-1.5 shrink-0">
                      {!alreadyActive && (
                        <button
                          type="button"
                          onClick={() => {
                            onAddPlayer({
                              id: fp.id,
                              nickname: fp.nickname,
                              role: fp.role,
                              isSub: fp.isSub,
                              isCaptain: fp.isCaptain,
                              bio: fp.bio || '',
                              joinedAt: fp.joinedAt,
                              tiers: createEmptyPool(),
                              updatedAt: new Date().toISOString(),
                            });
                          }}
                          title="Вернуть игрока в состав"
                          className="h-7 px-2.5 inline-flex items-center gap-1 text-[10px] font-mono font-semibold uppercase tracking-[0.06em] text-[#C6F02B] bg-[#111315] border border-[#C6F02B]/30 hover:bg-[#C6F02B]/10 hover:border-[#C6F02B]/60 rounded-[2px] transition-colors"
                        >
                          <RotateCcw className="w-3 h-3" />
                          <span>Вернуть</span>
                        </button>
                      )}
                      {onRemoveFormerPlayer &&
                        (confirmingRemove ? (
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                onRemoveFormerPlayer(fp.id);
                                setConfirmRemoveHistoryId(null);
                              }}
                              className="h-7 px-2 text-[10px] font-mono font-bold uppercase bg-rose-500 hover:bg-rose-400 text-white rounded-[2px]"
                            >
                              Да
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmRemoveHistoryId(null)}
                              className="h-7 px-2 text-[10px] font-mono uppercase text-[#8E95A0] bg-[#111315] border border-[#262A30] hover:text-white rounded-[2px]"
                            >
                              Нет
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmRemoveHistoryId(fp.id)}
                            title="Убрать запись из истории"
                            aria-label="Убрать запись из истории"
                            className="h-7 w-7 inline-flex items-center justify-center text-[#6F7782] hover:text-rose-400 bg-[#111315] border border-[#262A30] hover:border-rose-500/40 rounded-[2px] transition-colors"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}

function RosterRow({
  player,
  stats,
  isMine,
  onOpen,
}: {
  player: PlayerProfile;
  stats: ReturnType<typeof computePlayerStats> | undefined;
  isMine: boolean;
  onOpen: () => void;
}) {
  const sHeroes = getPlayerPreviewChampions(player, MAX_FEATURED_CHAMPIONS)
    .map(getChampion)
    .filter(Boolean);
  const roleColor = ROLE_FRAME_COLORS[player.role] || ROLE_FRAME_COLORS.sub;
  const hasGames = Boolean(stats && stats.games > 0);
  const totalHeroes = TIER_ORDER.reduce((acc, t) => acc + player.tiers[t].length, 0);

  return (
    <button
      onClick={onOpen}
      className={`group w-full grid grid-cols-[1fr_auto_1rem] sm:grid-cols-[1fr_7rem_10.75rem_1.5rem] items-center gap-2.5 sm:gap-3 px-3 sm:px-4 py-3 text-left transition-colors ${
        isMine ? 'bg-[#C6F02B]/[0.04] hover:bg-[#C6F02B]/[0.08]' : 'hover:bg-[#1A1D21]'
      }`}
    >
      <div className="flex items-center gap-3 min-w-0">
        <PlayerAvatar
          playerId={player.id}
          nickname={player.nickname}
          role={player.role}
          isCaptain={player.isCaptain}
          className="w-10 h-10 rounded-[2px]"
          crownClassName="w-3 h-3 p-[1.5px]"
        />
        <div className="min-w-0">
          <div className="flex items-center gap-2 min-w-0">
            <h3 className="font-display text-base sm:text-lg font-bold text-[#ECEFF2] tracking-[0.015em] truncate group-hover:text-[#C6F02B] transition-colors leading-tight">
              {player.nickname}
            </h3>
            {isMine && (
              <span className="text-[9px] font-mono font-bold uppercase tracking-[0.08em] px-1 py-[1px] bg-[#C6F02B] text-[#111315] rounded-[2px] shrink-0">
                ВЫ
              </span>
            )}
          </div>
          <div className="flex items-center gap-1.5 text-[10px] font-mono mt-0.5">
            <RoleIcon role={player.role} className="w-3 h-3 shrink-0" />
            <span style={{ color: roleColor }} className="font-semibold">
              {player.role === 'sub' ? 'SUB' : ROLE_SHORT[player.role]}
            </span>
            <span className="text-[#5F6670] uppercase tracking-[0.06em]">
              {player.isSub ? 'Запас' : 'Основа'}
            </span>
            <span className="hidden md:inline text-[#5F6670] tabular-nums">
              {totalHeroes} героев
            </span>
            {formatJoinedDate(player.joinedAt) && (
              <span className="hidden sm:inline text-[#6F7782] tabular-nums">
                с {formatJoinedDate(player.joinedAt)}
              </span>
            )}
          </div>
        </div>
      </div>

      <div className="text-right font-mono tabular-nums shrink-0">
        <div
          className={`text-xs font-semibold leading-tight ${
            hasGames ? 'text-[#ECEFF2]' : 'text-[#5F6670]'
          }`}
        >
          {hasGames && stats ? stats.kda.toFixed(2) : '—'}
        </div>
        <div className="text-[10px] text-[#5F6670] leading-tight mt-0.5">
          {hasGames && stats ? `${stats.wins}W/${stats.losses}L` : '0 игр'}
        </div>
      </div>

      <div className="hidden sm:flex items-center justify-end gap-1">
        {sHeroes.length > 0 ? (
          sHeroes.map((champ) =>
            champ ? <ChampionBadge key={champ.id} champion={champ} size="xs" /> : null
          )
        ) : (
          <span className="text-[10px] font-mono text-[#5F6670]">—</span>
        )}
      </div>

      <ChevronRight className="w-3.5 h-3.5 text-[#5F6670] group-hover:text-[#C6F02B] transition-colors justify-self-end" />
    </button>
  );
}
