import { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  BarChart3,
  Crosshair,
  Layers,
  Lock,
  Plus,
  Search,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { CHAMPIONS, getChampion } from '../data/champions';
import { computePlayerStats } from '../lib/stats';
import type { LaneRole, MatchResultRecord, PlayerProfile, TierKey } from '../types';
import { ROLE_LABELS, ROLE_SHORT, TIER_META, TIER_ORDER } from '../types';
import { ChampionBadge } from './ChampionBadge';
import { PlayerAvatar } from './PlayerAvatar';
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
  const activeStats = useMemo(
    () => (activePlayer ? computePlayerStats(activePlayer.id, matches) : null),
    [activePlayer, matches]
  );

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
    return (
      <div className="space-y-4 sm:space-y-6">
        {/* Top bar */}
        <div className="flex items-center justify-between gap-2">
          <button
            onClick={() => onSelectPlayer(null)}
            aria-label="Назад к составу"
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#C4CCD4] bg-[#12161B] hover:bg-[#181D24] hover:text-white rounded-lg transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Состав</span>
          </button>

          <button
            onClick={() => onUsePlayerInDraft(activePlayer.id)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#16A34A] hover:bg-[#15803D] rounded-lg transition-colors"
          >
            <Crosshair className="w-3.5 h-3.5" />
            Драфт
          </button>
        </div>

        {/* Profile Header (borderless, no stars, no bio text) */}
        <section className="bg-[#12161B] rounded-2xl p-4 sm:p-5 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3.5 min-w-0">
              <PlayerAvatar
                playerId={activePlayer.id}
                nickname={activePlayer.nickname}
                isCaptain={activePlayer.isCaptain}
                className="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl"
                crownClassName="w-4 h-4 p-[2.5px]"
              />
              <div className="min-w-0">
                <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-wide text-white truncate leading-tight">
                  {activePlayer.nickname}
                </h1>
                <div className="flex items-center gap-1.5 text-xs text-[#9AA5B1] mt-1">
                  <RoleIcon
                    role={activePlayer.role}
                    className={`w-3.5 h-3.5 shrink-0 ${
                      activePlayer.isSub ? 'text-amber-400' : 'text-[#22C55E]'
                    }`}
                  />
                  <span className="font-mono">
                    {activePlayer.role === 'sub' ? 'SUB' : ROLE_SHORT[activePlayer.role]}
                  </span>
                </div>
              </div>
            </div>

            {canEditActive ? (
              <button
                onClick={() => openPicker('S')}
                aria-label="Добавить героя"
                title="Добавить героя"
                className="w-10 h-10 inline-flex items-center justify-center rounded-xl bg-white/8 hover:bg-white/14 text-white shrink-0"
              >
                <Plus className="w-5 h-5" />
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
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/6 hover:bg-white/12 text-xs text-[#C4CCD4] hover:text-white transition-colors shrink-0"
              >
                <Lock className="w-3.5 h-3.5 text-[#7A8694]" />
                <span>{isOwnCard && needsReauth ? 'Подтвердить' : 'Войти'}</span>
              </button>
            ) : (
              <span
                title="Можно редактировать только свой профиль"
                aria-label="Только просмотр"
                className="w-9 h-9 inline-flex items-center justify-center rounded-xl bg-white/5 text-[#7A8694] shrink-0"
              >
                <Lock className="w-4 h-4" />
              </span>
            )}
          </div>
          {saveError && (
            <div className="px-3.5 py-2 text-xs text-red-200 bg-red-950/60 rounded-lg flex items-center justify-between gap-2">
              <span>{saveError}</span>
              <div className="flex items-center gap-2 shrink-0">
                {needsReauth && (
                  <button
                    type="button"
                    onClick={onOpenTelegramAuth}
                    className="px-2.5 py-1 rounded-md bg-white/10 hover:bg-white/20 text-white font-medium transition-colors"
                  >
                    Войти
                  </button>
                )}
                {onClearSaveError && (
                  <button
                    type="button"
                    onClick={onClearSaveError}
                    className="text-red-300 hover:text-white"
                    aria-label="Закрыть ошибку"
                  >
                    ×
                  </button>
                )}
              </div>
            </div>
          )}
          {/* Profile inner tabs: Тирлист / Статистика */}
          <div className="grid grid-cols-2 gap-1 p-1 bg-[#0B0E11] rounded-xl">
            <button
              type="button"
              onClick={() => setProfileTab('tiers')}
              className={`py-2 px-3 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors ${
                profileTab === 'tiers'
                  ? 'bg-[#16A34A]/22 text-white'
                  : 'text-[#83909E] hover:text-white'
              }`}
            >
              <Layers className="w-3.5 h-3.5 text-[#22C55E]" />
              <span>Тирлист</span>
            </button>
            <button
              type="button"
              onClick={() => setProfileTab('stats')}
              className={`py-2 px-3 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors ${
                profileTab === 'stats'
                  ? 'bg-[#16A34A]/22 text-white'
                  : 'text-[#83909E] hover:text-white'
              }`}
            >
              <BarChart3 className="w-3.5 h-3.5 text-[#22C55E]" />
              <span>Статистика</span>
            </button>
          </div>
        </section>

        {profileTab === 'stats' && activeStats ? (
          <section className="space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-3">
              {[
                {
                  label: 'Количество игр',
                  value: String(activeStats.games),
                  sub:
                    activeStats.games > 0
                      ? `${activeStats.wins}W / ${activeStats.losses}L · ${activeStats.winRate}%`
                      : 'Нет матчей',
                  accent: 'text-white',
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
                  accent: 'text-[#4ADE80]',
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
                  accent: 'text-white',
                },
                {
                  label: 'Принял урон/мин',
                  value: activeStats.avgDamageTakenPerMin
                    .toLocaleString('ru-RU')
                    .replace(/\u00a0/g, ' '),
                  sub: 'в среднем',
                  accent: 'text-[#C4CCD4]',
                },
                {
                  label: 'Урон башням за игру',
                  value: activeStats.avgTurretDamage.toLocaleString('ru-RU').replace(/\u00a0/g, ' '),
                  sub: 'в среднем',
                  accent: 'text-[#C4CCD4]',
                },
              ].map((card) => (
                <div
                  key={card.label}
                  className="bg-[#12161B] rounded-xl p-4 space-y-1.5"
                >
                  <div className="text-[11px] text-[#83909E]">{card.label}</div>
                  <div className={`font-display text-2xl sm:text-3xl font-bold tabular-nums leading-none ${card.accent}`}>
                    {card.value}
                  </div>
                  <div className="text-[10px] font-mono text-[#6B7685]">{card.sub}</div>
                </div>
              ))}
            </div>

            {activeStats.games === 0 && (
              <div className="bg-[#12161B] rounded-xl px-4 py-6 text-center text-xs text-[#7A8694]">
                Статистика считается автоматически после добавления результатов во вкладке «Матчи».
              </div>
            )}
          </section>
        ) : (
        /* Horizontal Tier List S -> D */
        <section className="rounded-xl overflow-hidden bg-[#12161B] space-y-1 p-1">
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
                className={`flex flex-row items-stretch rounded-lg overflow-hidden transition-colors ${
                  isDropActive ? 'bg-white/[0.06]' : 'bg-[#0E1217]'
                }`}
              >
                <div
                  className="w-11 sm:w-16 shrink-0 flex flex-col items-center justify-center gap-0.5 py-2"
                  style={{ backgroundColor: meta.bg }}
                >
                  <span
                    className="font-display text-2xl sm:text-3xl font-bold leading-none"
                    style={{ color: meta.color }}
                  >
                    {meta.label}
                  </span>
                  <span className="text-[10px] font-mono tabular-nums text-[#9AA5B1]">
                    {list.length}
                  </span>
                </div>

                <div className="flex-1 p-2 sm:p-3 flex flex-wrap items-center gap-1.5 sm:gap-2 min-h-[60px]">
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
                        className={`flex items-center gap-1.5 pl-1.5 ${
                          canEditActive ? 'pr-1 cursor-grab active:cursor-grabbing' : 'pr-2.5'
                        } py-1 bg-[#161B22] rounded-lg`}
                      >
                        <ChampionBadge champion={champ} size="xs" />
                        <span className="text-[11px] sm:text-xs font-medium text-[#E6EAEF] whitespace-nowrap">
                          {champ.name}
                        </span>
                        {canEditActive && (
                          <div className="flex items-center">
                            {tier !== 'S' && (
                              <button
                                onClick={() => moveChamp(champId, tier, -1)}
                                aria-label="Выше"
                                className="w-6 h-6 inline-flex items-center justify-center rounded text-[#7A8694] hover:text-[#4ADE80]"
                              >
                                <ArrowUp className="w-3 h-3" />
                              </button>
                            )}
                            {tier !== 'D' && (
                              <button
                                onClick={() => moveChamp(champId, tier, 1)}
                                aria-label="Ниже"
                                className="w-6 h-6 inline-flex items-center justify-center rounded text-[#7A8694] hover:text-amber-300"
                              >
                                <ArrowDown className="w-3 h-3" />
                              </button>
                            )}
                            <button
                              onClick={() => removeChamp(champId, tier)}
                              aria-label="Удалить"
                              className="w-6 h-6 inline-flex items-center justify-center rounded text-[#7A8694] hover:text-red-400"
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
                      className="w-9 h-9 inline-flex items-center justify-center text-[#9AA5B1] hover:text-white bg-white/[0.04] hover:bg-white/10 rounded-lg transition-colors"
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

        {/* Bottom-sheet Champion Picker Modal */}
        {canEditActive && pickerTier && (
          <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 bg-black/75 backdrop-blur-[2px]">
            <div className="w-full max-w-4xl bg-[#12161B] rounded-t-2xl sm:rounded-2xl flex flex-col max-h-[88vh] overflow-hidden">
              <div className="flex items-center justify-between px-4 sm:px-5 py-3 shrink-0">
                <div className="flex items-center gap-1 p-0.5 bg-[#0B0E11] rounded-lg">
                  {TIER_ORDER.map((t) => (
                    <button
                      key={t}
                      onClick={() => setPickerTier(t)}
                      className="w-9 h-8 text-xs font-mono font-semibold rounded-md transition-colors"
                      style={
                        pickerTier === t
                          ? { backgroundColor: TIER_META[t].bg, color: TIER_META[t].color }
                          : { color: '#7A8694' }
                      }
                    >
                      {t}
                    </button>
                  ))}
                </div>
                <button
                  onClick={() => setPickerTier(null)}
                  aria-label="Закрыть"
                  className="w-9 h-9 inline-flex items-center justify-center rounded-lg text-[#9AA5B1] hover:text-white hover:bg-white/8"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="px-4 sm:px-5 pb-2.5 space-y-2 shrink-0">
                <div className="relative">
                  <Search className="w-4 h-4 text-[#7A8694] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Поиск..."
                    className="w-full pl-9 pr-3 py-2 text-sm bg-[#0B0E11] rounded-lg text-white placeholder:text-[#6B7685] focus:outline-none focus:ring-1 focus:ring-[#22C55E]"
                  />
                </div>
                <div className="flex gap-1.5 overflow-x-auto pb-0.5">
                  {(['all', 'top', 'jungle', 'mid', 'adc', 'sup'] as const).map((r) => (
                    <button
                      key={r}
                      onClick={() => setRoleFilter(r)}
                      className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                        roleFilter === r
                          ? 'bg-[#16A34A] text-white'
                          : 'bg-[#0B0E11] text-[#9AA5B1]'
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
                      className={`flex flex-col items-center gap-1 p-1.5 rounded-lg text-center transition-colors ${
                        alreadyInThis
                          ? 'bg-[#16A34A]/24 ring-1 ring-[#22C55E]/50 text-white'
                          : alreadyAny
                            ? 'bg-white/[0.03] text-[#83909E] opacity-75 hover:opacity-100'
                            : 'bg-[#0B0E11] text-[#E6EAEF] hover:bg-[#181D24]'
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

  // Roster Cards Grid (borderless)
  return (
    <div className="space-y-6 sm:space-y-8">
      <div className="flex items-center justify-between pb-2">
        <div className="inline-flex items-center gap-2.5">
          <Users className="w-5 h-5 text-[#22C55E]" />
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-wide text-white">
            Состав
          </h1>
        </div>
        <div className="flex items-center gap-2 text-xs font-mono tabular-nums text-[#7A8694]">
          {!isAdmin && !editablePlayerId && (
            <button
              type="button"
              onClick={onOpenTelegramAuth}
              className="inline-flex items-center gap-1 text-[#9AA5B1] hover:text-white transition-colors font-sans"
            >
              <Lock className="w-3.5 h-3.5" aria-label="Только просмотр" />
            </button>
          )}
          <span>{mainRoster.length} + {subs.length}</span>
        </div>
      </div>

      <section className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 sm:gap-4">
        {mainRoster.map((player) => (
          <PlayerCard
            key={player.id}
            player={player}
            isMine={Boolean(editablePlayerId && player.id === editablePlayerId)}
            onOpen={() => onSelectPlayer(player.id)}
          />
        ))}
      </section>

      <section className="space-y-3">
        <div className="inline-flex items-center gap-2.5">
          <RoleIcon role="sub" className="w-5 h-5 text-amber-400 shrink-0" />
          <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-wide text-white">
            {ROLE_LABELS.sub}
          </h2>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 sm:gap-4">
          {subs.map((player) => (
            <PlayerCard
              key={player.id}
              player={player}
              isMine={Boolean(editablePlayerId && player.id === editablePlayerId)}
              onOpen={() => onSelectPlayer(player.id)}
            />
          ))}
        </div>
      </section>
    </div>
  );
}

function PlayerCard({
  player,
  isMine,
  onOpen,
}: {
  player: PlayerProfile;
  isMine: boolean;
  onOpen: () => void;
}) {
  const sHeroes = player.tiers.S.map(getChampion).filter(Boolean).slice(0, 3);

  return (
    <button
      onClick={onOpen}
      className={`group text-left bg-[#12161B] hover:bg-[#171C23] rounded-xl p-3.5 sm:p-5 flex flex-col justify-between gap-4 transition-colors ${
        isMine ? 'ring-1 ring-[#22C55E]/40' : ''
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <PlayerAvatar
          playerId={player.id}
          nickname={player.nickname}
          isCaptain={player.isCaptain}
          className="w-12 h-12 sm:w-14 sm:h-14 rounded-xl"
          crownClassName="w-4 h-4 p-[2.5px]"
        />
        <span className="inline-flex items-center gap-1 text-[11px] font-mono text-[#9AA5B1]">
          <RoleIcon
            role={player.role}
            className={`w-3.5 h-3.5 ${player.isSub ? 'text-amber-400' : 'text-[#22C55E]'}`}
          />
          {player.role === 'sub' ? 'SUB' : ROLE_SHORT[player.role]}
        </span>
      </div>

      <div className="flex items-center justify-between gap-2 min-w-0">
        <h3 className="font-display text-lg sm:text-2xl font-semibold text-white tracking-wide truncate">
          {player.nickname}
        </h3>
        {isMine && (
          <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-[#16A34A]/20 text-[#4ADE80] shrink-0">
            Вы
          </span>
        )}
      </div>

      {sHeroes.length > 0 && (
        <div className="pt-1 flex items-center gap-1.5">
          {sHeroes.map((champ) =>
            champ ? <ChampionBadge key={champ.id} champion={champ} size="xs" /> : null
          )}
        </div>
      )}
    </button>
  );
}
