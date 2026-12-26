import type {
  DraftPreset,
  EventInfo,
  MapObjective,
  MapTower,
  MatchInfo,
  PlayerProfile,
} from '../types';

export const DEFAULT_EVENT: EventInfo = {
  title: 'Mantis Cup Season 4 · BO3',
  category: 'tournament',
  scheduledAt: new Date(Date.now() + 2 * 24 * 60 * 60 * 1000 + 3 * 60 * 60 * 1000).toISOString(),
  place: 'EU Server · Blue Side',
  details: 'Полуфинал верхней сетки против Obsidian Wolves',
};

export const DEFAULT_MATCH: MatchInfo = {
  opponent: 'Obsidian Wolves',
  opponentTag: 'OBW',
  tournament: 'Mantis Cup Season 4',
  stage: 'Полуфинал верхней сетки',
  scheduledAt: new Date(Date.now() + 2 * 24 * 60 * 60 * 1000 + 3 * 60 * 60 * 1000).toISOString(),
  format: 'BO3',
  side: 'blue',
  patch: '6.0b',
  notes: 'Держать приоритет на миде и контролить первого дракона. Опасные пики соперника: Ли Син, Орианна, Треш — рассмотреть баны во второй фазе.',
};

export const DEFAULT_PLAYERS: PlayerProfile[] = [
  {
    id: 'vers1ya',
    nickname: 'vers1ya',
    role: 'top',
    isSub: false,
    bio: 'Капитан и топлейнер Iron Mantis. Предпочитает агрессивные дуэли, сплит-пуш и контроль верхней половины карты.',
    tiers: {
      S: ['aatrox', 'camille', 'ambessa'],
      A: ['renekton', 'fiora', 'jax', 'ornn'],
      B: ['gwen', 'jayce', 'sett', 'shen'],
      C: ['darius', 'malphite', 'riven'],
      D: ['garen', 'sion'],
    },
  },
  {
    id: 'vhn',
    nickname: 'Vhn',
    role: 'jungle',
    isSub: false,
    bio: 'Лесник с упором на ранний темп, контр-джангл и точные тайминги на объектах реки.',
    tiers: {
      S: ['leesin', 'viego', 'vi'],
      A: ['jarvaniv', 'xinzhao', 'khazix', 'gragas'],
      B: ['hecarim', 'kayn', 'volibear', 'wukong'],
      C: ['nunu', 'shyvana'],
      D: ['masteryi', 'rammus'],
    },
  },
  {
    id: 'utakejgigotroll',
    nickname: 'u take jg i go troll',
    role: 'jungle',
    isSub: true,
    bio: 'Лесник состава Iron Mantis.',
    tiers: {
      S: [],
      A: [],
      B: [],
      C: [],
      D: [],
    },
  },
  {
    id: 'levimtvshow',
    nickname: 'LevimTVSHOW',
    role: 'mid',
    isSub: false,
    bio: 'Плеймейкер центральной линии. Силён в роумах под дракона, командных файтах и контроле волны.',
    tiers: {
      S: ['orianna', 'syndra', 'ahri'],
      A: ['akali', 'yone', 'twistedfate', 'viktor'],
      B: ['galio', 'ekko', 'lissandra', 'taliyah'],
      C: ['yasuo', 'zed', 'katarina'],
      D: ['fizz', 'kassadin'],
    },
  },
  {
    id: 'skadi',
    nickname: 'Skadi',
    role: 'adc',
    isSub: false,
    bio: 'Основной керри команды. Стабильный фарм, чистое позиционирование и хладнокровие в лейт-гейм драках.',
    tiers: {
      S: ['kaisa', 'ezreal', 'xayah'],
      A: ['jinx', 'caitlyn', 'varus', 'ashe'],
      B: ['jhin', 'lucian', 'zeri', 'missfortune'],
      C: ['samira', 'sivir', 'tristana'],
      D: ['draven', 'vayne'],
    },
  },
  {
    id: 'turbopudge2007',
    nickname: 'TurboPudge2007',
    role: 'sup',
    isSub: false,
    isCaptain: true,
    bio: 'Шотколлер и саппорт инициации. Отвечает за глубокий вижн красными вардами и входы в тимфайты.',
    tiers: {
      S: ['thresh', 'nautilus', 'rakan'],
      A: ['leona', 'alistar', 'karma', 'braum'],
      B: ['nami', 'lulu', 'pyke', 'renata'],
      C: ['blitzcrank', 'rell', 'soraka'],
      D: ['yuumi'],
    },
  },
  {
    id: 'brasl',
    nickname: 'BrasL',
    role: 'mid',
    isSub: true,
    bio: 'Универсальный игрок запаса (флекс). Может закрыть топ, мид или лес при смене стратегии или в затяжной серии BO5.',
    tiers: {
      S: ['gragas', 'jayce', 'shen'],
      A: ['galio', 'volibear', 'karma', 'ahri'],
      B: ['jarvaniv', 'malphite', 'twistedfate', 'sett'],
      C: ['renekton', 'ezreal', 'vi'],
      D: ['garen', 'masteryi'],
    },
  },
];

export const DEFAULT_LINEUP_IDS = ['vers1ya', 'vhn', 'levimtvshow', 'skadi', 'turbopudge2007'];

export const DEFAULT_DRAFTS: DraftPreset[] = [
  {
    id: 'preset-dive-comp',
    name: 'Темповый дайв (Боевая связка)',
    note: 'Раннее давление через Ли Сина и Камиллу, быстрое забирание Герольда и выход под башню.',
    ourSide: 'blue',
    blueBans: ['orianna', 'yuumi', 'kassadin', 'draven', 'khazix'],
    redBans: ['aatrox', 'thresh', 'kaisa', 'syndra', 'vi'],
    bluePicks: ['camille', 'leesin', 'ahri', 'xayah', 'rakan'],
    redPicks: ['renekton', 'jarvaniv', 'viktor', 'ezreal', 'nautilus'],
    ourLineup: ['vers1ya', 'vhn', 'levimtvshow', 'skadi', 'turbopudge2007'],
    createdAt: new Date(Date.now() - 86400000 * 2).toISOString(),
    updatedAt: new Date(Date.now() - 86400000 * 2).toISOString(),
  },
  {
    id: 'preset-front-to-back',
    name: 'Фронт-ту-бэк под драконов',
    note: 'Игра от контроля реки, Орианны и скейлинга Кай\'Сы с защитой Наутилуса.',
    ourSide: 'blue',
    blueBans: ['ambessa', 'pyke', 'akali', 'samira', 'viego'],
    redBans: ['leesin', 'rakan', 'camille', 'xayah', 'ahri'],
    bluePicks: ['ornn', 'vi', 'orianna', 'kaisa', 'nautilus'],
    redPicks: ['fiora', 'xinzhao', 'yone', 'jinx', 'lulu'],
    ourLineup: ['vers1ya', 'vhn', 'levimtvshow', 'skadi', 'turbopudge2007'],
    createdAt: new Date(Date.now() - 86400000).toISOString(),
    updatedAt: new Date(Date.now() - 86400000).toISOString(),
  },
];

// Normalized 0..100 coordinates precisely calibrated to wildrift_minimap_styled_1798136145368.jpg
// and matching the Wild Rift reference minimap layout and proportions.
export const MAP_TOWERS: MapTower[] = [
  // Blue side (bottom-left)
  { id: 'b-nexus', side: 'blue', lane: 'base', tier: 'nexus', x: 16.5, y: 83.2, label: 'Нексус (Синие)' },
  { id: 'b-top-inhib', side: 'blue', lane: 'top', tier: 'inhib', x: 12.6, y: 72.3, label: 'Т3 Топ (С)' },
  { id: 'b-mid-inhib', side: 'blue', lane: 'mid', tier: 'inhib', x: 23.0, y: 75.8, label: 'Т3 Мид (С)' },
  { id: 'b-bot-inhib', side: 'blue', lane: 'bot', tier: 'inhib', x: 27.6, y: 87.3, label: 'Т3 Бот (С)' },
  { id: 'b-top-inner', side: 'blue', lane: 'top', tier: 'inner', x: 9.0, y: 55.0, label: 'Т2 Топ (С)' },
  { id: 'b-top-outer', side: 'blue', lane: 'top', tier: 'outer', x: 8.6, y: 28.0, label: 'Т1 Топ (С)' },
  { id: 'b-mid-inner', side: 'blue', lane: 'mid', tier: 'inner', x: 32.0, y: 69.0, label: 'Т2 Мид (С)' },
  { id: 'b-mid-outer', side: 'blue', lane: 'mid', tier: 'outer', x: 41.2, y: 58.2, label: 'Т1 Мид (С)' },
  { id: 'b-bot-inner', side: 'blue', lane: 'bot', tier: 'inner', x: 47.0, y: 90.0, label: 'Т2 Бот (С)' },
  { id: 'b-bot-outer', side: 'blue', lane: 'bot', tier: 'outer', x: 72.0, y: 90.0, label: 'Т1 Бот (С)' },

  // Red side (top-right)
  { id: 'r-nexus', side: 'red', lane: 'base', tier: 'nexus', x: 84.5, y: 16.2, label: 'Нексус (Красные)' },
  { id: 'r-top-inhib', side: 'red', lane: 'top', tier: 'inhib', x: 73.5, y: 12.0, label: 'Т3 Топ (К)' },
  { id: 'r-mid-inhib', side: 'red', lane: 'mid', tier: 'inhib', x: 78.2, y: 22.8, label: 'Т3 Мид (К)' },
  { id: 'r-bot-inhib', side: 'red', lane: 'bot', tier: 'inhib', x: 87.2, y: 27.0, label: 'Т3 Бот (К)' },
  { id: 'r-top-inner', side: 'red', lane: 'top', tier: 'inner', x: 53.0, y: 8.2, label: 'Т2 Топ (К)' },
  { id: 'r-top-outer', side: 'red', lane: 'top', tier: 'outer', x: 28.0, y: 8.2, label: 'Т1 Топ (К)' },
  { id: 'r-mid-inner', side: 'red', lane: 'mid', tier: 'inner', x: 68.5, y: 29.8, label: 'Т2 Мид (К)' },
  { id: 'r-mid-outer', side: 'red', lane: 'mid', tier: 'outer', x: 59.0, y: 40.8, label: 'Т1 Мид (К)' },
  { id: 'r-bot-inner', side: 'red', lane: 'bot', tier: 'inner', x: 91.2, y: 45.0, label: 'Т2 Бот (К)' },
  { id: 'r-bot-outer', side: 'red', lane: 'bot', tier: 'outer', x: 91.2, y: 71.0, label: 'Т1 Бот (К)' },
];

export const MAP_OBJECTIVES: MapObjective[] = [
  // Epic river pits
  { id: 'baron', name: 'Барон / Герольд', short: 'Б', x: 35.2, y: 26.8, kind: 'baron', respawnText: 'Герольд 5:00 · Барон 12:00' },
  { id: 'dragon', name: 'Дракон', short: 'Д', x: 65.5, y: 70.5, kind: 'dragon', respawnText: 'Спавн 5:00 · Респавн 5:00' },

  // 4 Major Buff camps (Wild Rift bracketed gold orb icon)
  { id: 'blue-b', name: 'Синий бафф (С)', short: 'SB', x: 27.5, y: 47.0, kind: 'blue', respawnText: '0:20 · Респавн 2:30' },
  { id: 'red-b', name: 'Красный бафф (С)', short: 'RB', x: 53.2, y: 73.8, kind: 'red', respawnText: '0:20 · Респавн 2:30' },
  { id: 'red-r', name: 'Красный бафф (К)', short: 'RB', x: 47.8, y: 22.8, kind: 'red', respawnText: '0:20 · Респавн 2:30' },
  { id: 'blue-r', name: 'Синий бафф (К)', short: 'SB', x: 74.2, y: 50.0, kind: 'blue', respawnText: '0:20 · Респавн 2:30' },

  // 8 Small jungle camps (Wild Rift amber diamond icon)
  { id: 'gromp-b', name: 'Громп (С)', short: '♦', x: 18.0, y: 38.0, kind: 'camp', respawnText: '0:20 · Респавн 1:30' },
  { id: 'wolves-b', name: 'Волки (С)', short: '♦', x: 24.5, y: 56.8, kind: 'camp', respawnText: '0:20 · Респавн 1:30' },
  { id: 'raptors-b', name: 'Птицы (С)', short: '♦', x: 46.5, y: 66.8, kind: 'camp', respawnText: '0:20 · Респавн 1:30' },
  { id: 'krugs-b', name: 'Крамлы (С)', short: '♦', x: 64.2, y: 78.5, kind: 'camp', respawnText: '0:20 · Респавн 1:30' },
  { id: 'krugs-r', name: 'Крамлы (К)', short: '♦', x: 37.5, y: 17.8, kind: 'camp', respawnText: '0:20 · Респавн 1:30' },
  { id: 'raptors-r', name: 'Птицы (К)', short: '♦', x: 52.8, y: 31.8, kind: 'camp', respawnText: '0:20 · Респавн 1:30' },
  { id: 'wolves-r', name: 'Волки (К)', short: '♦', x: 76.2, y: 39.5, kind: 'camp', respawnText: '0:20 · Респавн 1:30' },
  { id: 'gromp-r', name: 'Громп (К)', short: '♦', x: 84.5, y: 56.8, kind: 'camp', respawnText: '0:20 · Респавн 1:30' },
];
