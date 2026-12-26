import { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  ChevronRight,
  Lock,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { CHAMPIONS, getChampion } from '../data/champions';
import { computePlayerStats } from '../lib/stats';
import type { LaneRole, MatchResultRecord, PlayerProfile, TierKey } from '../types';
import { ROLE_LABELS, ROLE_SHORT, TIER_META, TIER_ORDER } from '../types';
import { ChampionBadge } from './ChampionBadge';
import { PlayerAvatar, ROLE_FRAME_COLORS } from './PlayerAvatar';
import { RoleIcon } from './RoleIcon';

interface RosterViewProps {
  players: PlayerProfile[];
  matches: MatchResultRecord[];
  selectedPlayerId: string | null;
  onSelectPlayer: (id: string | null) => void;
  onUpdatePlayer: (player: PlayerProfile) => void;
  onUsePlayerInDraft: (playerId: string) => void;
  isAdmin: boolean;
  editablePlayerId: string | null;
  onOpenTelegramAuth: () => void;
  needsReauth?: boolean;
  saveError?: string | null;
  onClearSaveError?: () => void;
}

export function RosterView({
  players,
  matches,
  selectedPlayerId,
  onSelectPlayer,
  onUpdatePlayer,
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
  const [dragChamp, setDragChamp] = useState<{ id: string; fromTier: TierKey } | null>(null);
  const [dropTier, setDropTier] = useState<TierKey | null>(null);
  const [profileTab, setProfileTab] = useState<'tiers' | 'stats'>('tiers');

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

  const activeStats = activePlayer ? playerStatsMap[activePlayer.id] || null : null;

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
    if (activePlayer.tiers[tier].length >= 24) return;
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
            onClick={() => onSelectPlayer(null)}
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

        {/* Profile Header — tactical frame (no overflow-hidden on outer element so corner ticks render) */}
        <section className="tac-frame bg-[#15181C] border border-[#262A30] rounded-[2px]">
          <div className="p-4 sm:p-5 flex items-center justify-between gap-3">
            <div className="flex items-center gap-4 min-w-0">
              <PlayerAvatar
                playerId={activePlayer.id}
                nickname={activePlayer.nickname}
                role={activePlayer.role}
                isCaptain={activePlayer.isCaptain}
                className="w-14 h-14 sm:w-16 sm:h-16 rounded-[2px]"
                crownClassName="w-4 h-4 p-[2.5px]"
              />
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-[0.015em] text-[#ECEFF2] truncate leading-tight">
                    {activePlayer.nickname}
                  </h1>
                  {activePlayer.isCaptain && (
                    <span className="text-[9px] font-mono font-bold uppercase tracking-[0.08em] px-1.5 py-0.5 border border-[#C6F02B]/60 text-[#C6F02B] rounded-[2px] shrink-0">
                      КАП
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-2 text-[11px] font-mono mt-1">
                  <RoleIcon
                    role={activePlayer.role}
                    className="w-3.5 h-3.5 shrink-0"
                  />
                  <span style={{ color: roleColor }} className="font-semibold">
                    {activePlayer.role === 'sub' ? 'SUB' : ROLE_SHORT[activePlayer.role]}
                  </span>
                  <span className="text-[#262A30]">·</span>
                  <span className="text-[#8E95A0] uppercase tracking-[0.06em]">
                    {activePlayer.isSub ? 'Запас' : 'Основа'}
                  </span>
                  {activeStats && activeStats.games > 0 && (
                    <>
                      <span className="text-[#262A30]">·</span>
                      <span className="text-[#C6F02B] tabular-nums">
                        KDA {activeStats.kda.toFixed(2)}
                      </span>
                    </>
                  )}
                </div>
              </div>
            </div>

            {canEditActive ? (
              <button
                onClick={() => openPicker('S')}
                aria-label="Добавить героя"
                title="Добавить героя"
                className="w-9 h-9 inline-flex items-center justify-center rounded-[2px] border border-[#262A30] bg-[#111315] hover:bg-[#1A1D21] hover:border-[#3A404A] text-[#ECEFF2] shrink-0"
              >
                <Plus className="w-4 h-4" />
              </button>
            ) : !editablePlayerId || (isOwnCard && needsReauth) ? (
              <button
                type="button"
                onClick={onOpenTelegramAuth}
                title={
                  isOwnCard && needsReauth
                    ? 'Подтвердите вход в Telegram, чтобы редактировать тирлист'
                    : 'Авторизуйтесь, чтобы редактировать свой профиль'
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[2px] border border-[#262A30] bg-[#111315] hover:bg-[#1A1D21] hover:border-[#3A404A] text-[11px] font-mono uppercase tracking-[0.06em] text-[#D4D8DD] hover:text-[#ECEFF2] transition-colors shrink-0"
              >
                <Lock className="w-3.5 h-3.5 text-[#5F6670]" />
                <span>{isOwnCard && needsReauth ? 'Подтвердить' : 'Войти'}</span>
              </button>
            ) : (
              <span
                title="Можно редактировать только свой профиль"
                aria-label="Только просмотр"
                className="text-[#5F6670] shrink-0"
              >
                <Lock className="w-4 h-4" />
              </span>
            )}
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

          {/* Profile underline tabs */}
          <div className="flex items-center gap-6 px-4 sm:px-5 border-t border-[#262A30] bg-[#131619]">
            <button
              type="button"
              onClick={() => setProfileTab('tiers')}
              className={`py-2.5 text-[11px] font-mono font-semibold uppercase tracking-[0.08em] border-b-2 transition-colors ${
                profileTab === 'tiers'
                  ? 'border-[#C6F02B] text-[#ECEFF2]'
                  : 'border-transparent text-[#8E95A0] hover:text-[#ECEFF2]'
              }`}
            >
              Тирлист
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
        </section>

        {profileTab === 'stats' && activeStats ? (
          <section className="space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-4 border border-[#262A30] rounded-[2px] overflow-hidden bg-[#15181C] divide-x divide-y divide-[#1E2227]">
              {[
                {
                  label: 'Количество игр',
                  value: String(activeStats.games),
                  sub:
                    activeStats.games > 0
                      ? `${activeStats.wins}W / ${activeStats.losses}L · ${activeStats.winRate}%`
                      : 'Нет матчей',
                  accent: 'text-[#ECEFF2]',
                },
                {
                  label: 'Медалей MVP/SVP',
                  value: `${activeStats.mvpCount}/${activeStats.svpCount}`,
                  sub: 'MVP / SVP',
                  accent: 'text-amber-300',
                },
                {
                  label: 'Оценок S/A',
                  value: `${activeStats.sGradeCount}/${activeStats.aGradeCount}`,
                  sub: 'S / A',
                  accent: 'text-orange-300',
                },
                {
                  label: 'KDA',
                  value: activeStats.games === 0 ? '0' : activeStats.kda.toFixed(2),
                  sub: `${activeStats.avgKills}/${activeStats.avgDeaths}/${activeStats.avgAssists}`,
                  accent: 'text-[#C6F02B]',
                },
                {
                  label: 'Золото/мин',
                  value: activeStats.avgGoldPerMin.toLocaleString('ru-RU').replace(/\u00a0/g, ' '),
                  sub: 'в среднем',
                  accent: 'text-amber-200',
                },
                {
                  label: 'Нанёс урон/мин',
                  value: activeStats.avgDamagePerMin.toLocaleString('ru-RU').replace(/\u00a0/g, ' '),
                  sub: 'в среднем',
                  accent: 'text-[#ECEFF2]',
                },
                {
                  label: 'Принял урон/мин',
                  value: activeStats.avgDamageTakenPerMin
                    .toLocaleString('ru-RU')
                    .replace(/\u00a0/g, ' '),
                  sub: 'в среднем',
                  accent: 'text-[#D4D8DD]',
                },
                {
                  label: 'Урон башням за игру',
                  value: activeStats.avgTurretDamage.toLocaleString('ru-RU').replace(/\u00a0/g, ' '),
                  sub: 'в среднем',
                  accent: 'text-[#D4D8DD]',
                },
              ].map((card) => (
                <div key={card.label} className="p-4 sm:p-5 space-y-2">
                  <div className="text-[10px] font-mono uppercase tracking-[0.06em] text-[#8E95A0]">
                    {card.label}
                  </div>
                  <div
                    className={`font-mono text-2xl sm:text-3xl font-bold tabular-nums leading-none ${card.accent}`}
                  >
                    {card.value}
                  </div>
                  <div className="text-[10px] font-mono text-[#5F6670]">{card.sub}</div>
                </div>
              ))}
            </div>

            {activeStats.games === 0 && (
              <div className="bg-[#15181C] border border-[#262A30] rounded-[2px] px-4 py-6 text-center text-xs text-[#8E95A0]">
                Статистика считается автоматически после добавления результатов во вкладке «Матчи».
              </div>
            )}
          </section>
        ) : (
          /* Horizontal Tier List S -> D */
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
                    className="w-11 sm:w-16 shrink-0 flex flex-col items-center justify-center gap-0.5 py-2 border-r border-[#262A30]"
                    style={{ backgroundColor: meta.bg }}
                  >
                    <span
                      className="font-display text-2xl sm:text-3xl font-bold leading-none"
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
                              {tier !== 'S' && (
                                <button
                                  onClick={() => moveChamp(champId, tier, -1)}
                                  aria-label="Выше"
                                  className="w-5 h-5 inline-flex items-center justify-center rounded-[2px] text-[#5F6670] hover:text-[#C6F02B]"
                                >
                                  <ArrowUp className="w-3 h-3" />
                                </button>
                              )}
                              {tier !== 'D' && (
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
                        aria-label={`Добавить в ${tier}`}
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
        )}

        {/* Champion Picker Modal — compact high-capacity grid */}
        {canEditActive && pickerTier && (
          <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 bg-black/80">
            <div className="w-full max-w-4xl bg-[#15181C] border border-[#262A30] rounded-t-[2px] sm:rounded-[2px] flex flex-col max-h-[88vh] overflow-hidden">
              <div className="flex items-center justify-between px-4 sm:px-5 py-3 border-b border-[#262A30] bg-[#131619] shrink-0">
                <div className="flex items-center border border-[#262A30] bg-[#111315] rounded-[2px] divide-x divide-[#262A30]">
                  {TIER_ORDER.map((t) => (
                    <button
                      key={t}
                      onClick={() => setPickerTier(t)}
                      className="w-9 h-8 text-xs font-mono font-bold transition-colors"
                      style={
                        pickerTier === t
                          ? { backgroundColor: TIER_META[t].bg, color: TIER_META[t].color }
                          : { color: '#5F6670' }
                      }
                    >
                      {t}
                    </button>
                  ))}
                </div>
                <button
                  onClick={() => setPickerTier(null)}
                  aria-label="Закрыть"
                  className="w-8 h-8 inline-flex items-center justify-center rounded-[2px] text-[#8E95A0] hover:text-[#ECEFF2] hover:bg-[#1A1D21]"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="px-4 sm:px-5 py-2.5 space-y-2 border-b border-[#262A30] shrink-0">
                <div className="relative">
                  <Search className="w-4 h-4 text-[#5F6670] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Поиск..."
                    className="w-full pl-9 pr-3 py-2 text-sm bg-[#111315] border border-[#262A30] rounded-[2px] text-[#ECEFF2] placeholder:text-[#5F6670] focus:outline-none focus:border-[#C6F02B]"
                  />
                </div>
                <div className="flex gap-1.5 overflow-x-auto pb-0.5">
                  {(['all', 'top', 'jungle', 'mid', 'adc', 'sup'] as const).map((r) => (
                    <button
                      key={r}
                      onClick={() => setRoleFilter(r)}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-mono uppercase tracking-[0.05em] rounded-[2px] border transition-colors whitespace-nowrap shrink-0 ${
                        roleFilter === r
                          ? 'bg-[#C6F02B] border-[#C6F02B] text-[#111315] font-bold'
                          : 'bg-[#111315] border-[#262A30] text-[#8E95A0] hover:text-[#ECEFF2]'
                      }`}
                    >
                      {r === 'all' ? 'Все' : <RoleIcon role={r} className="w-3.5 h-3.5" />}
                      {r !== 'all' && <span>{ROLE_SHORT[r]}</span>}
                    </button>
                  ))}
                </div>
              </div>

              <div className="p-2.5 sm:p-4 overflow-y-auto grid grid-cols-5 sm:grid-cols-7 md:grid-cols-8 lg:grid-cols-10 gap-1.5">
                {filteredCatalog.map((champ) => {
                  const alreadyInThis = activePlayer.tiers[pickerTier].includes(champ.id);
                  const alreadyAny = assignedIds.has(champ.id);
                  return (
                    <button
                      key={champ.id}
                      onClick={() => {
                        if (alreadyInThis) {
                          removeChamp(champ.id, pickerTier);
                        } else {
                          addChampToTier(champ.id, pickerTier);
                        }
                      }}
                      title={champ.name}
                      className={`flex flex-col items-center gap-1 p-1.5 rounded-[2px] border text-center transition-colors ${
                        alreadyInThis
                          ? 'bg-[#C6F02B]/15 border-[#C6F02B] text-[#ECEFF2]'
                          : alreadyAny
                            ? 'bg-[#111315]/60 border-[#1E2227] text-[#5F6670] hover:text-[#D4D8DD]'
                            : 'bg-[#111315] border-[#262A30] text-[#ECEFF2] hover:border-[#3A404A] hover:bg-[#1A1D21]'
                      }`}
                    >
                      <ChampionBadge champion={champ} size="xs" />
                      <span className="text-[10px] leading-tight font-medium truncate max-w-full">
                        {champ.name}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // Dense Tactical Roster View (compact rows instead of giant empty avatar boxes)
  return (
    <div className="space-y-6">
      <div className="flex items-end justify-between border-b border-[#262A30] pb-3">
        <div className="flex items-baseline gap-2.5">
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-[0.04em] uppercase text-[#ECEFF2]">
            Состав
          </h1>
          <span className="text-xs font-mono tabular-nums text-[#5F6670]">
            [{mainRoster.length}+{subs.length}]
          </span>
        </div>
        {!isAdmin && !editablePlayerId && (
          <button
            type="button"
            onClick={onOpenTelegramAuth}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-mono uppercase tracking-[0.06em] border border-[#262A30] bg-[#15181C] text-[#8E95A0] hover:text-[#ECEFF2] hover:border-[#3A404A] rounded-[2px] transition-colors"
          >
            <Lock className="w-3 h-3" aria-label="Только просмотр" />
            <span>Войти</span>
          </button>
        )}
      </div>

      {/* Main Roster */}
      <section className="space-y-2">
        <div className="flex items-center gap-2 text-[11px] font-mono uppercase tracking-[0.1em] text-[#8E95A0]">
          <span>Основной состав</span>
          <span className="text-[#5F6670] tabular-nums">[{mainRoster.length}]</span>
        </div>

        <div className="border border-[#262A30] bg-[#15181C] rounded-[2px] divide-y divide-[#1E2227]">
          <div className="hidden sm:grid sm:grid-cols-[2.5rem_1fr_7.5rem_8.5rem_1.5rem] items-center gap-3 px-4 py-1.5 bg-[#131619] text-[10px] font-mono uppercase tracking-[0.1em] text-[#5F6670]">
            <span>Слот</span>
            <span>Игрок / Роль</span>
            <span className="text-right">KDA / Игры</span>
            <span className="text-right">Пул S</span>
            <span />
          </div>

          {mainRoster.map((player, idx) => (
            <RosterRow
              key={player.id}
              slot={String(idx + 1).padStart(2, '0')}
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
          <div className="flex items-center gap-2 text-[11px] font-mono uppercase tracking-[0.1em] text-[#8E95A0]">
            <span>{ROLE_LABELS.sub}</span>
            <span className="text-[#5F6670] tabular-nums">[{subs.length}]</span>
          </div>

          <div className="border border-[#262A30] bg-[#15181C] rounded-[2px] divide-y divide-[#1E2227]">
            {subs.map((player, idx) => (
              <RosterRow
                key={player.id}
                slot={`S${idx + 1}`}
                player={player}
                stats={playerStatsMap[player.id]}
                isMine={Boolean(editablePlayerId && player.id === editablePlayerId)}
                onOpen={() => onSelectPlayer(player.id)}
              />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

function RosterRow({
  slot,
  player,
  stats,
  isMine,
  onOpen,
}: {
  slot: string;
  player: PlayerProfile;
  stats: ReturnType<typeof computePlayerStats> | undefined;
  isMine: boolean;
  onOpen: () => void;
}) {
  const sHeroes = player.tiers.S.map(getChampion).filter(Boolean).slice(0, 4);
  const roleColor = ROLE_FRAME_COLORS[player.role] || ROLE_FRAME_COLORS.sub;
  const hasGames = Boolean(stats && stats.games > 0);
  const totalHeroes = TIER_ORDER.reduce((acc, t) => acc + player.tiers[t].length, 0);

  return (
    <button
      onClick={onOpen}
      className={`group w-full grid grid-cols-[2rem_1fr_auto_1rem] sm:grid-cols-[2.5rem_1fr_7.5rem_8.5rem_1.5rem] items-center gap-2.5 sm:gap-3 px-3 sm:px-4 py-3 text-left transition-colors ${
        isMine ? 'bg-[#C6F02B]/[0.04] hover:bg-[#C6F02B]/[0.08]' : 'hover:bg-[#1A1D21]'
      }`}
    >
      <span
        className={`font-mono text-[11px] tabular-nums ${
          isMine ? 'text-[#C6F02B] font-bold' : 'text-[#5F6670]'
        }`}
      >
        {slot}
      </span>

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
            {player.isCaptain && (
              <span className="text-[9px] font-mono font-bold uppercase tracking-[0.08em] px-1 py-[1px] border border-[#C6F02B]/60 text-[#C6F02B] rounded-[2px] shrink-0">
                КАП
              </span>
            )}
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
            <span className="text-[#262A30]">·</span>
            <span className="text-[#5F6670] uppercase tracking-[0.06em]">
              {player.isSub ? 'Запас' : 'Основа'}
            </span>
            <span className="hidden md:inline text-[#262A30]">·</span>
            <span className="hidden md:inline text-[#5F6670] tabular-nums">
              {totalHeroes} героев
            </span>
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
