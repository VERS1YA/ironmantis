import { useMemo, useState } from 'react';
import { Ban, Search, TrendingDown, TrendingUp } from 'lucide-react';
import { getChampion } from '../data/champions';
import { computeChampionAnalytics } from '../lib/stats';
import type { MatchResultRecord } from '../types';
import { ChampionBadge } from './ChampionBadge';

interface ChampionStatsPanelProps {
  matches: MatchResultRecord[];
}

type SortKey = 'games' | 'winRate' | 'kda' | 'bansAgainst';
type FilterMode = 'all' | 'picked' | 'banned';

function winRateTextColor(winRate: number): string {
  if (winRate >= 55) return 'text-[#C6F02B]';
  if (winRate >= 45) return 'text-[#ECEFF2]';
  return 'text-rose-400';
}

function winRateBarColor(winRate: number): string {
  if (winRate >= 55) return 'bg-[#C6F02B]';
  if (winRate >= 45) return 'bg-[#8E95A0]';
  return 'bg-rose-400';
}

export function ChampionStatsPanel({ matches }: ChampionStatsPanelProps) {
  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState<SortKey>('games');
  const [filterMode, setFilterMode] = useState<FilterMode>('all');

  const analytics = useMemo(() => computeChampionAnalytics(matches), [matches]);

  const topBanned = useMemo(
    () =>
      analytics.champions
        .filter((c) => c.bansAgainst > 0)
        .sort((a, b) => b.bansAgainst - a.bansAgainst || b.games - a.games)
        .slice(0, 6),
    [analytics.champions]
  );

  const visibleRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return analytics.champions
      .filter((row) => {
        if (filterMode === 'picked' && row.games === 0) return false;
        if (filterMode === 'banned' && row.bansAgainst === 0) return false;
        if (q) {
          const champ = getChampion(row.championId);
          const nameRu = champ?.name.toLowerCase() || '';
          const nameEn = champ?.nameEn.toLowerCase() || '';
          if (!nameRu.includes(q) && !nameEn.includes(q) && !row.championId.includes(q)) {
            return false;
          }
        }
        return true;
      })
      .sort((a, b) => {
        if (sortBy === 'winRate') {
          if ((a.games > 0) !== (b.games > 0)) return a.games > 0 ? -1 : 1;
          return b.winRate - a.winRate || b.games - a.games || b.kda - a.kda;
        }
        if (sortBy === 'kda') {
          if ((a.games > 0) !== (b.games > 0)) return a.games > 0 ? -1 : 1;
          return b.kda - a.kda || b.games - a.games;
        }
        if (sortBy === 'bansAgainst') {
          return b.bansAgainst - a.bansAgainst || b.games - a.games;
        }
        return b.games - a.games || b.bansAgainst - a.bansAgainst || b.winRate - a.winRate;
      });
  }, [analytics.champions, search, sortBy, filterMode]);

  if (analytics.totalGames === 0 || analytics.champions.length === 0) {
    return (
      <div className="bg-[#15181C] border border-[#262A30] rounded-[2px] px-5 py-12 text-center space-y-2">
        <Ban className="w-7 h-7 text-[#5F6670] mx-auto" />
        <div className="text-sm font-medium text-[#D4D8DD]">
          Нет статистики по чемпионам
        </div>
        <div className="text-xs text-[#8E95A0]">
          Указывайте пики и баны при добавлении матчей, чтобы видеть винрейт, KDA и баны против команды.
        </div>
      </div>
    );
  }

  const bestChamp = analytics.bestPick ? getChampion(analytics.bestPick.championId) : null;
  const worstChamp = analytics.worstPick ? getChampion(analytics.worstPick.championId) : null;
  const bannedChamp = analytics.mostBannedAgainst
    ? getChampion(analytics.mostBannedAgainst.championId)
    : null;

  return (
    <div className="space-y-5">
      {/* Highlights Strip */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        {/* Best pick */}
        <div className="tac-frame bg-[#15181C] border border-[#262A30] rounded-[2px] p-4 space-y-3">
          <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-[0.08em] text-[#8E95A0]">
            <span>Самый сильный пик</span>
            <TrendingUp className="w-3.5 h-3.5 text-[#C6F02B]" />
          </div>
          {analytics.bestPick && bestChamp ? (
            <div className="flex items-center gap-3 min-w-0">
              <ChampionBadge champion={bestChamp} size="md" />
              <div className="min-w-0 flex-1">
                <div className="font-display text-lg font-bold text-[#ECEFF2] truncate leading-tight">
                  {bestChamp.name}
                </div>
                <div className="mt-1 flex items-center gap-2 text-[11px] font-mono tabular-nums">
                  <span className="font-bold text-[#C6F02B]">{analytics.bestPick.winRate}%</span>
                  <span className="text-[#5F6670]">
                    {analytics.bestPick.wins}W/{analytics.bestPick.losses}L
                  </span>
                  <span className="text-[#8E95A0]">KDA {analytics.bestPick.kda.toFixed(2)}</span>
                </div>
              </div>
            </div>
          ) : (
            <div className="text-xs text-[#5F6670]">Недостаточно данных</div>
          )}
        </div>

        {/* Worst pick */}
        <div className="tac-frame bg-[#15181C] border border-[#262A30] rounded-[2px] p-4 space-y-3">
          <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-[0.08em] text-[#8E95A0]">
            <span>Самый слабый пик</span>
            <TrendingDown className="w-3.5 h-3.5 text-rose-400" />
          </div>
          {analytics.worstPick && worstChamp ? (
            <div className="flex items-center gap-3 min-w-0">
              <ChampionBadge champion={worstChamp} size="md" />
              <div className="min-w-0 flex-1">
                <div className="font-display text-lg font-bold text-[#ECEFF2] truncate leading-tight">
                  {worstChamp.name}
                </div>
                <div className="mt-1 flex items-center gap-2 text-[11px] font-mono tabular-nums">
                  <span className="font-bold text-rose-400">{analytics.worstPick.winRate}%</span>
                  <span className="text-[#5F6670]">
                    {analytics.worstPick.wins}W/{analytics.worstPick.losses}L
                  </span>
                  <span className="text-[#8E95A0]">KDA {analytics.worstPick.kda.toFixed(2)}</span>
                </div>
              </div>
            </div>
          ) : (
            <div className="text-xs text-[#5F6670]">Недостаточно данных</div>
          )}
        </div>

        {/* Most banned against us */}
        <div className="tac-frame bg-[#15181C] border border-[#262A30] rounded-[2px] p-4 space-y-3">
          <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-[0.08em] text-[#8E95A0]">
            <span>Чаще банят против вас</span>
            <Ban className="w-3.5 h-3.5 text-amber-300" />
          </div>
          {analytics.mostBannedAgainst && bannedChamp ? (
            <div className="flex items-center gap-3 min-w-0">
              <ChampionBadge champion={bannedChamp} size="md" />
              <div className="min-w-0 flex-1">
                <div className="font-display text-lg font-bold text-[#ECEFF2] truncate leading-tight">
                  {bannedChamp.name}
                </div>
                <div className="mt-1 flex items-center gap-2 text-[11px] font-mono tabular-nums">
                  <span className="font-bold text-amber-300">
                    {analytics.mostBannedAgainst.bansAgainst} бан
                  </span>
                  <span className="text-[#5F6670]">
                    {Math.round(
                      (analytics.mostBannedAgainst.bansAgainst / Math.max(1, analytics.totalGames)) *
                        100
                    )}
                    % карт
                  </span>
                </div>
              </div>
            </div>
          ) : (
            <div className="text-xs text-[#5F6670]">Баны ещё не указаны</div>
          )}
        </div>
      </div>

      {/* Most Banned Against Strip */}
      {topBanned.length > 0 && (
        <section className="bg-[#15181C] border border-[#262A30] rounded-[2px] p-3.5 space-y-2.5">
          <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-[0.08em] text-[#8E95A0]">
            <span>Топ банов против Iron Mantis</span>
            <span className="tabular-nums text-[#5F6670]">Всего карт: {analytics.totalGames}</span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
            {topBanned.map((row) => {
              const champ = getChampion(row.championId);
              if (!champ) return null;
              const banRate = Math.round(
                (row.bansAgainst / Math.max(1, analytics.totalGames)) * 100
              );
              return (
                <div
                  key={row.championId}
                  className="flex items-center gap-2 p-2 bg-[#111315] border border-[#262A30] rounded-[2px] min-w-0"
                >
                  <ChampionBadge champion={champ} size="xs" muted />
                  <div className="min-w-0 flex-1">
                    <div className="text-[11px] font-medium text-[#ECEFF2] truncate leading-tight">
                      {champ.name}
                    </div>
                    <div className="text-[10px] font-mono tabular-nums text-amber-300 mt-0.5">
                      {row.bansAgainst} · {banRate}%
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Full Champions Table */}
      <section className="bg-[#15181C] border border-[#262A30] rounded-[2px] overflow-hidden">
        <div className="p-3 bg-[#131619] border-b border-[#262A30] flex flex-wrap items-center justify-between gap-2.5">
          <div className="relative flex-1 min-w-[180px] max-w-[280px]">
            <Search className="w-3.5 h-3.5 text-[#5F6670] absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Поиск чемпиона..."
              className="w-full h-8 pl-8 pr-2.5 text-xs bg-[#111315] border border-[#262A30] focus:border-[#C6F02B] focus:outline-none text-[#ECEFF2] placeholder:text-[#5F6670] rounded-[2px]"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center border border-[#262A30] bg-[#111315] rounded-[2px] divide-x divide-[#262A30]">
              {(
                [
                  { id: 'all', label: 'Все' },
                  { id: 'picked', label: 'Пики' },
                  { id: 'banned', label: 'Баны' },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setFilterMode(f.id)}
                  className={`h-8 px-2.5 text-[10px] font-mono uppercase tracking-[0.06em] transition-colors ${
                    filterMode === f.id
                      ? 'bg-[#C6F02B]/15 text-[#C6F02B] font-bold'
                      : 'text-[#8E95A0] hover:text-[#ECEFF2]'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            <div className="flex items-center border border-[#262A30] bg-[#111315] rounded-[2px] divide-x divide-[#262A30]">
              {(
                [
                  { id: 'games', label: 'Игры' },
                  { id: 'winRate', label: 'WR%' },
                  { id: 'kda', label: 'KDA' },
                  { id: 'bansAgainst', label: 'Баны' },
                ] as const
              ).map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setSortBy(s.id)}
                  className={`h-8 px-2.5 text-[10px] font-mono uppercase tracking-[0.06em] transition-colors ${
                    sortBy === s.id
                      ? 'bg-[#1A1D21] text-[#ECEFF2] font-bold'
                      : 'text-[#6F7782] hover:text-[#ECEFF2]'
                  }`}
                >
                  {s.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Table Header */}
        <div className="hidden sm:grid sm:grid-cols-[1fr_5.5rem_11rem_7.5rem_6rem] items-center gap-3 px-4 py-2 bg-[#111315] border-b border-[#1E2227] text-[10px] font-mono uppercase tracking-[0.08em] text-[#5F6670]">
          <span>Чемпион</span>
          <span className="text-right">Игры</span>
          <span>Винрейт</span>
          <span className="text-right">KDA</span>
          <span className="text-right">Бан против</span>
        </div>

        <div className="divide-y divide-[#1E2227]">
          {visibleRows.length === 0 ? (
            <div className="px-4 py-8 text-center text-xs text-[#6F7782]">
              По заданному фильтру ничего не найдено
            </div>
          ) : (
            visibleRows.map((row) => {
              const champ = getChampion(row.championId);
              if (!champ) return null;
              return (
                <div
                  key={row.championId}
                  className="grid grid-cols-[1fr_auto] sm:grid-cols-[1fr_5.5rem_11rem_7.5rem_6rem] items-center gap-3 px-3 sm:px-4 py-2.5 hover:bg-[#1A1D21]/70 transition-colors"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <ChampionBadge champion={champ} size="xs" />
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-[#ECEFF2] truncate leading-tight">
                        {champ.name}
                      </div>
                      <div className="sm:hidden text-[10px] font-mono tabular-nums text-[#8E95A0] mt-0.5">
                        {row.games > 0 ? (
                          <>
                            <span className={winRateTextColor(row.winRate)}>{row.winRate}%</span>
                            <span className="mx-1 text-[#3A404A]">·</span>
                            <span>
                              {row.wins}W/{row.losses}L
                            </span>
                            <span className="mx-1 text-[#3A404A]">·</span>
                            <span>KDA {row.kda.toFixed(1)}</span>
                          </>
                        ) : (
                          <span>0 игр</span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Mobile right badge */}
                  <div className="sm:hidden text-right font-mono text-[11px] tabular-nums">
                    {row.bansAgainst > 0 ? (
                      <span className="text-amber-300">{row.bansAgainst} бан</span>
                    ) : (
                      <span className="text-[#5F6670]">—</span>
                    )}
                  </div>

                  {/* Desktop columns */}
                  <div className="hidden sm:block text-right font-mono tabular-nums">
                    <div className="text-xs font-semibold text-[#ECEFF2] leading-tight">
                      {row.games}
                    </div>
                    <div className="text-[10px] text-[#5F6670]">
                      {row.games > 0 ? `${row.wins}W/${row.losses}L` : '—'}
                    </div>
                  </div>

                  <div className="hidden sm:flex items-center gap-2.5">
                    {row.games > 0 ? (
                      <>
                        <div className="flex-1 h-1.5 bg-[#111315] border border-[#262A30] rounded-[1px] overflow-hidden">
                          <div
                            className={`h-full ${winRateBarColor(row.winRate)}`}
                            style={{ width: `${row.winRate}%` }}
                          />
                        </div>
                        <span
                          className={`w-9 text-right text-xs font-mono font-bold tabular-nums ${winRateTextColor(
                            row.winRate
                          )}`}
                        >
                          {row.winRate}%
                        </span>
                      </>
                    ) : (
                      <span className="text-[11px] font-mono text-[#5F6670]">—</span>
                    )}
                  </div>

                  <div className="hidden sm:block text-right font-mono tabular-nums">
                    {row.games > 0 ? (
                      <>
                        <div className="text-xs font-semibold text-[#ECEFF2] leading-tight">
                          {row.kda.toFixed(2)}
                        </div>
                        <div className="text-[10px] text-[#5F6670]">
                          {row.avgKills}/{row.avgDeaths}/{row.avgAssists}
                        </div>
                      </>
                    ) : (
                      <span className="text-[11px] text-[#5F6670]">—</span>
                    )}
                  </div>

                  <div className="hidden sm:block text-right font-mono tabular-nums">
                    {row.bansAgainst > 0 ? (
                      <span className="text-xs font-semibold text-amber-300">
                        {row.bansAgainst}
                      </span>
                    ) : (
                      <span className="text-[11px] text-[#5F6670]">0</span>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </section>
    </div>
  );
}
