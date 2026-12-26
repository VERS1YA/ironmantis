import type { ComputedPlayerStats, MatchResultRecord } from '../types.ts';

export function computePlayerStats(
  playerId: string,
  matches: MatchResultRecord[]
): ComputedPlayerStats {
  let games = 0;
  let wins = 0;
  let losses = 0;
  let mvpCount = 0;
  let svpCount = 0;
  let sGradeCount = 0;
  let aGradeCount = 0;
  let totalKills = 0;
  let totalDeaths = 0;
  let totalAssists = 0;
  let sumGoldPerMin = 0;
  let sumDamagePerMin = 0;
  let sumDamageTakenPerMin = 0;
  let sumTurretDamage = 0;

  for (const match of matches) {
    const entry = match.playerStats?.find((s) => s.playerId === playerId);
    if (!entry) continue;
    games += 1;
    if (match.result === 'win') wins += 1;
    else losses += 1;

    if (entry.medal === 'MVP') mvpCount += 1;
    if (entry.medal === 'SVP') svpCount += 1;
    if (entry.grade === 'S') sGradeCount += 1;
    if (entry.grade === 'A') aGradeCount += 1;

    totalKills += Number(entry.kills) || 0;
    totalDeaths += Number(entry.deaths) || 0;
    totalAssists += Number(entry.assists) || 0;
    sumGoldPerMin += Number(entry.goldPerMin) || 0;
    sumDamagePerMin += Number(entry.damagePerMin) || 0;
    sumDamageTakenPerMin += Number(entry.damageTakenPerMin) || 0;
    sumTurretDamage += Number(entry.turretDamage) || 0;
  }

  const kda = games === 0 ? 0 : (totalKills + totalAssists) / Math.max(1, totalDeaths);

  return {
    games,
    wins,
    losses,
    winRate: games === 0 ? 0 : Math.round((wins / games) * 100),
    mvpCount,
    svpCount,
    sGradeCount,
    aGradeCount,
    totalKills,
    totalDeaths,
    totalAssists,
    kda: Math.round(kda * 100) / 100,
    avgKills: games === 0 ? 0 : Math.round((totalKills / games) * 10) / 10,
    avgDeaths: games === 0 ? 0 : Math.round((totalDeaths / games) * 10) / 10,
    avgAssists: games === 0 ? 0 : Math.round((totalAssists / games) * 10) / 10,
    avgGoldPerMin: games === 0 ? 0 : Math.round(sumGoldPerMin / games),
    avgDamagePerMin: games === 0 ? 0 : Math.round(sumDamagePerMin / games),
    avgDamageTakenPerMin: games === 0 ? 0 : Math.round(sumDamageTakenPerMin / games),
    avgTurretDamage: games === 0 ? 0 : Math.round(sumTurretDamage / games),
  };
}

export function formatPlayerStatsLines(stats: ComputedPlayerStats): string {
  const formatNum = (n: number) => Math.round(n).toLocaleString('ru-RU').replace(/\u00a0/g, ' ');
  return [
    `Количество игр: ${stats.games}`,
    `Медалей MVP/SVP: ${stats.mvpCount}/${stats.svpCount}`,
    `Оценок S/A: ${stats.sGradeCount}/${stats.aGradeCount}`,
    `KDA: ${stats.games === 0 ? '0' : stats.kda.toFixed(2)}`,
    `Золото/мин: ${formatNum(stats.avgGoldPerMin)}`,
    `Нанёс урон/мин: ${formatNum(stats.avgDamagePerMin)}`,
    `Принял урон/мин: ${formatNum(stats.avgDamageTakenPerMin)}`,
    `Урон башням за игру: ${formatNum(stats.avgTurretDamage)}`,
  ].join('\n');
}
