import type { ComputedPlayerStats, MatchResultRecord } from '../types.ts';

export function parseDurationSeconds(duration?: string): number {
  if (!duration || typeof duration !== 'string') return 0;
  const match = duration.trim().match(/^(\d{1,3}):([0-5]\d)$/);
  if (!match) return 0;
  return Number(match[1]) * 60 + Number(match[2]);
}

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
  let sumPlayerKA = 0;
  let sumTeamKills = 0;

  for (const match of matches) {
    const gamesToCount =
      Array.isArray(match.maps) && match.maps.length > 0
        ? match.maps.map((m) => ({
            result: m.result,
            duration: m.duration,
            playerStats: m.playerStats,
          }))
        : [
            {
              result: match.result,
              duration: match.duration,
              playerStats: match.playerStats,
            },
          ];

    for (const game of gamesToCount) {
      const entry = game.playerStats?.find((s) => s.playerId === playerId);
      if (!entry) continue;
      games += 1;
      if (game.result === 'win') wins += 1;
      else losses += 1;

      if (entry.medal === 'MVP') mvpCount += 1;
      if (entry.medal === 'SVP') svpCount += 1;
      if (entry.grade === 'S') sGradeCount += 1;
      if (entry.grade === 'A') aGradeCount += 1;

      const durMin = parseDurationSeconds(game.duration) / 60;
      const gpm =
        entry.goldPerMin > 0
          ? entry.goldPerMin
          : durMin > 0 && entry.gold
          ? entry.gold / durMin
          : 0;
      const dpm =
        entry.damagePerMin > 0
          ? entry.damagePerMin
          : durMin > 0 && entry.damageDealt
          ? entry.damageDealt / durMin
          : 0;
      const dtpm =
        entry.damageTakenPerMin > 0
          ? entry.damageTakenPerMin
          : durMin > 0 && entry.damageTaken
          ? entry.damageTaken / durMin
          : 0;

      const pKills = Number(entry.kills) || 0;
      const pDeaths = Number(entry.deaths) || 0;
      const pAssists = Number(entry.assists) || 0;
      const teamKills = (game.playerStats || []).reduce(
        (acc, s) => acc + (Number(s.kills) || 0),
        0
      );
      if (teamKills > 0) {
        sumTeamKills += teamKills;
        sumPlayerKA += pKills + pAssists;
      }

      totalKills += pKills;
      totalDeaths += pDeaths;
      totalAssists += pAssists;
      sumGoldPerMin += Number(gpm) || 0;
      sumDamagePerMin += Number(dpm) || 0;
      sumDamageTakenPerMin += Number(dtpm) || 0;
      sumTurretDamage += Number(entry.turretDamage) || 0;
    }
  }

  const kda = games === 0 ? 0 : (totalKills + totalAssists) / Math.max(1, totalDeaths);
  const killParticipation =
    sumTeamKills === 0 ? 0 : Math.min(100, Math.round((sumPlayerKA / sumTeamKills) * 100));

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
    killParticipation,
  };
}

export function formatPlayerStatsLines(stats: ComputedPlayerStats): string {
  const formatNum = (n: number) => Math.round(n).toLocaleString('ru-RU').replace(/\u00a0/g, ' ');
  return [
    `Количество игр: ${stats.games}`,
    `Медалей MVP/SVP: ${stats.mvpCount}/${stats.svpCount}`,
    `Оценок S/A: ${stats.sGradeCount}/${stats.aGradeCount}`,
    `KDA: ${stats.games === 0 ? '0' : stats.kda.toFixed(2)}`,
    `Процент участий: ${stats.killParticipation}%`,
    `Золото/мин: ${formatNum(stats.avgGoldPerMin)}`,
    `Нанёс урон/мин: ${formatNum(stats.avgDamagePerMin)}`,
    `Принял урон/мин: ${formatNum(stats.avgDamageTakenPerMin)}`,
    `Урон башням за игру: ${formatNum(stats.avgTurretDamage)}`,
  ].join('\n');
}

export interface ChampionTeamStat {
  championId: string;
  games: number;
  wins: number;
  losses: number;
  winRate: number;
  kda: number;
  avgKills: number;
  avgDeaths: number;
  avgAssists: number;
  bansAgainst: number;
  bansByUs: number;
  presence: number;
}

export interface ChampionAnalyticsResult {
  totalGames: number;
  champions: ChampionTeamStat[];
  bestPick: ChampionTeamStat | null;
  worstPick: ChampionTeamStat | null;
  mostBannedAgainst: ChampionTeamStat | null;
}

interface RawChampAgg {
  games: number;
  wins: number;
  losses: number;
  kills: number;
  deaths: number;
  assists: number;
  bansAgainst: number;
  bansByUs: number;
}

function getEmptyChampAgg(): RawChampAgg {
  return {
    games: 0,
    wins: 0,
    losses: 0,
    kills: 0,
    deaths: 0,
    assists: 0,
    bansAgainst: 0,
    bansByUs: 0,
  };
}

export function computeChampionAnalytics(matches: MatchResultRecord[]): ChampionAnalyticsResult {
  const agg: Record<string, RawChampAgg> = {};
  const ensure = (id: string): RawChampAgg => {
    const key = id.trim().toLowerCase();
    if (!agg[key]) agg[key] = getEmptyChampAgg();
    return agg[key];
  };

  let totalGames = 0;

  for (const match of matches) {
    const gamesToCount =
      Array.isArray(match.maps) && match.maps.length > 0
        ? match.maps.map((m) => ({
            result: m.result,
            ourSide: m.ourSide,
            blueBans: m.blueBans,
            redBans: m.redBans,
            playerStats: m.playerStats,
          }))
        : [
            {
              result: match.result,
              ourSide: match.ourSide,
              blueBans: match.blueBans,
              redBans: match.redBans,
              playerStats: match.playerStats,
            },
          ];

    for (const game of gamesToCount) {
      totalGames += 1;

      if (game.ourSide === 'blue' || game.ourSide === 'red') {
        const ourBans = game.ourSide === 'blue' ? game.blueBans : game.redBans;
        const enemyBans = game.ourSide === 'blue' ? game.redBans : game.blueBans;
        if (Array.isArray(enemyBans)) {
          const seenEnemy = new Set<string>();
          for (const cid of enemyBans) {
            const clean = typeof cid === 'string' ? cid.trim().toLowerCase() : '';
            if (!clean || seenEnemy.has(clean)) continue;
            seenEnemy.add(clean);
            ensure(clean).bansAgainst += 1;
          }
        }
        if (Array.isArray(ourBans)) {
          const seenOur = new Set<string>();
          for (const cid of ourBans) {
            const clean = typeof cid === 'string' ? cid.trim().toLowerCase() : '';
            if (!clean || seenOur.has(clean)) continue;
            seenOur.add(clean);
            ensure(clean).bansByUs += 1;
          }
        }
      }

      if (Array.isArray(game.playerStats)) {
        for (const entry of game.playerStats) {
          const cid =
            typeof entry.championId === 'string' ? entry.championId.trim().toLowerCase() : '';
          if (!cid) continue;
          const bucket = ensure(cid);
          bucket.games += 1;
          if (game.result === 'win') bucket.wins += 1;
          else bucket.losses += 1;
          bucket.kills += Number(entry.kills) || 0;
          bucket.deaths += Number(entry.deaths) || 0;
          bucket.assists += Number(entry.assists) || 0;
        }
      }
    }
  }

  const champions: ChampionTeamStat[] = Object.entries(agg)
    .map(([championId, b]) => {
      const kda = b.games === 0 ? 0 : (b.kills + b.assists) / Math.max(1, b.deaths);
      return {
        championId,
        games: b.games,
        wins: b.wins,
        losses: b.losses,
        winRate: b.games === 0 ? 0 : Math.round((b.wins / b.games) * 100),
        kda: Math.round(kda * 100) / 100,
        avgKills: b.games === 0 ? 0 : Math.round((b.kills / b.games) * 10) / 10,
        avgDeaths: b.games === 0 ? 0 : Math.round((b.deaths / b.games) * 10) / 10,
        avgAssists: b.games === 0 ? 0 : Math.round((b.assists / b.games) * 10) / 10,
        bansAgainst: b.bansAgainst,
        bansByUs: b.bansByUs,
        presence: b.games + b.bansAgainst,
      };
    })
    .sort((a, b) => b.games - a.games || b.bansAgainst - a.bansAgainst || b.winRate - a.winRate);

  const picked = champions.filter((c) => c.games > 0);
  const pickedMin2 = picked.filter((c) => c.games >= 2);
  const pool = pickedMin2.length >= 2 ? pickedMin2 : picked;

  const bestPick =
    pool.length > 0
      ? [...pool].sort(
          (a, b) => b.winRate - a.winRate || b.games - a.games || b.kda - a.kda
        )[0]
      : null;

  const worstCandidates = pool.filter((c) => !bestPick || c.championId !== bestPick.championId);
  const worstPick =
    worstCandidates.length > 0
      ? [...worstCandidates].sort(
          (a, b) => a.winRate - b.winRate || b.games - a.games || a.kda - b.kda
        )[0]
      : null;

  const bannedAgainst = champions.filter((c) => c.bansAgainst > 0);
  const mostBannedAgainst =
    bannedAgainst.length > 0
      ? [...bannedAgainst].sort(
          (a, b) => b.bansAgainst - a.bansAgainst || b.games - a.games
        )[0]
      : null;

  return {
    totalGames,
    champions,
    bestPick,
    worstPick,
    mostBannedAgainst,
  };
}

export interface PlayerChampionStat {
  games: number;
  wins: number;
  losses: number;
  winRate: number;
  kda: number;
  avgKills: number;
  avgDeaths: number;
  avgAssists: number;
}

export function computePlayerChampionStats(
  playerId: string,
  matches: MatchResultRecord[]
): Record<string, PlayerChampionStat> {
  const agg: Record<
    string,
    { games: number; wins: number; losses: number; kills: number; deaths: number; assists: number }
  > = {};

  for (const match of matches) {
    const gamesToCount =
      Array.isArray(match.maps) && match.maps.length > 0
        ? match.maps.map((m) => ({
            result: m.result,
            playerStats: m.playerStats,
          }))
        : [
            {
              result: match.result,
              playerStats: match.playerStats,
            },
          ];

    for (const game of gamesToCount) {
      const entry = game.playerStats?.find((s) => s.playerId === playerId);
      if (!entry) continue;
      const cid =
        typeof entry.championId === 'string' ? entry.championId.trim().toLowerCase() : '';
      if (!cid) continue;
      if (!agg[cid]) {
        agg[cid] = { games: 0, wins: 0, losses: 0, kills: 0, deaths: 0, assists: 0 };
      }
      const b = agg[cid];
      b.games += 1;
      if (game.result === 'win') b.wins += 1;
      else b.losses += 1;
      b.kills += Number(entry.kills) || 0;
      b.deaths += Number(entry.deaths) || 0;
      b.assists += Number(entry.assists) || 0;
    }
  }

  const out: Record<string, PlayerChampionStat> = {};
  for (const [cid, b] of Object.entries(agg)) {
    const kda = b.games === 0 ? 0 : (b.kills + b.assists) / Math.max(1, b.deaths);
    out[cid] = {
      games: b.games,
      wins: b.wins,
      losses: b.losses,
      winRate: b.games === 0 ? 0 : Math.round((b.wins / b.games) * 100),
      kda: Math.round(kda * 100) / 100,
      avgKills: Math.round((b.kills / b.games) * 10) / 10,
      avgDeaths: Math.round((b.deaths / b.games) * 10) / 10,
      avgAssists: Math.round((b.assists / b.games) * 10) / 10,
    };
  }
  return out;
}
