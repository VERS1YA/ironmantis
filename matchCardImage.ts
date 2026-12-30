import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp, { type OverlayOptions } from 'sharp';
import { CHAMPIONS } from './src/data/champions.ts';
import type {
  Champion,
  EnemyMatchStat,
  LaneRole,
  MatchMapRecord,
  MatchResultRecord,
  PlayerMatchStat,
  TeamSide,
} from './src/types.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PUBLIC_DIR = path.resolve(__dirname, 'public');
const FONT_BOLD = path.resolve(__dirname, 'server-assets/fonts/LiberationSans-Bold.ttf');
const FONT_REGULAR = path.resolve(__dirname, 'server-assets/fonts/LiberationSans-Regular.ttf');
const EMBLEM_PATH = path.join(PUBLIC_DIR, 'assets/aistudio/1798492061595_b5267819.jpg');

const CHAMP_BY_ID = new Map<string, Champion>(CHAMPIONS.map((c) => [c.id, c]));

const FORMAT_LABEL: Record<string, string> = {
  BO1: 'БО1',
  BO3: 'БО3',
  BO5: 'БО5',
  BO7: 'БО7',
};

const ROLE_SHORT: Record<LaneRole, string> = {
  top: 'TOP',
  jungle: 'JGL',
  mid: 'MID',
  adc: 'ADC',
  sup: 'SUP',
};

const LANE_ORDER: LaneRole[] = ['top', 'jungle', 'mid', 'adc', 'sup'];

export interface MatchCardPlayerInfo {
  id: string;
  nickname: string;
  role?: string;
}

function escapePango(raw: string): string {
  return raw
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function truncateText(raw: string, maxLen: number): string {
  const s = raw.trim();
  if (s.length <= maxLen) return s;
  return `${s.slice(0, Math.max(1, maxLen - 1)).trimEnd()}…`;
}

function formatDateRu(iso?: string): string {
  const d = iso ? new Date(iso) : new Date();
  if (Number.isNaN(d.getTime())) return '';
  try {
    return new Intl.DateTimeFormat('ru-RU', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      timeZone: 'Europe/Moscow',
    }).format(d);
  } catch {
    return d.toISOString().slice(0, 10);
  }
}

function formatDateTimeRu(iso?: string): string {
  const d = iso ? new Date(iso) : new Date();
  if (Number.isNaN(d.getTime())) return '';
  try {
    const datePart = new Intl.DateTimeFormat('ru-RU', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      timeZone: 'Europe/Moscow',
    }).format(d);
    const timePart = new Intl.DateTimeFormat('ru-RU', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
      timeZone: 'Europe/Moscow',
    }).format(d);
    return `${datePart} · ${timePart} МСК`;
  } catch {
    return d.toISOString().slice(0, 10);
  }
}

async function renderTextImage(options: {
  text: string;
  color: string;
  bold?: boolean;
  fontSizePx: number;
  width?: number;
  align?: 'left' | 'centre' | 'right';
}): Promise<{ input: Buffer; width: number; height: number }> {
  const fontfile = options.bold ? FONT_BOLD : FONT_REGULAR;
  const hasBundledFont = fs.existsSync(fontfile);
  const trimmed = options.text.trim();
  if (!trimmed) {
    const empty = await sharp({
      create: { width: 1, height: 1, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } },
    })
      .png()
      .toBuffer();
    return { input: empty, width: 1, height: 1 };
  }
  const safe = escapePango(trimmed);
  const markup = `<span foreground="${options.color}">${safe}</span>`;
  const ptSize = Math.max(8, Math.round(options.fontSizePx * 0.75 * 10) / 10);
  const { data, info } = await sharp({
    text: {
      text: markup,
      font: hasBundledFont ? `Liberation Sans ${ptSize}` : `Sans ${ptSize}`,
      ...(hasBundledFont ? { fontfile } : {}),
      rgba: true,
      dpi: 96,
      ...(options.width ? { width: options.width } : {}),
      align: options.align || 'left',
      wrap: 'word-char',
    },
  })
    .png()
    .toBuffer({ resolveWithObject: true });

  return { input: data, width: info.width, height: info.height };
}

function roundedMaskSvg(size: number, radius: number): Buffer {
  return Buffer.from(
    `<svg width="${size}" height="${size}" xmlns="http://www.w3.org/2000/svg"><rect x="0" y="0" width="${size}" height="${size}" rx="${radius}" ry="${radius}" fill="#ffffff"/></svg>`
  );
}

async function buildChampionPortrait(
  champ: Champion | undefined,
  champId: string,
  size: number,
  radius: number,
  opts?: { banned?: boolean; borderColor?: string }
): Promise<Buffer> {
  const mask = roundedMaskSvg(size, radius);
  const borderColor = opts?.borderColor || '#262A30';
  const frameSvg = Buffer.from(
    opts?.banned
      ? `<svg width="${size}" height="${size}" xmlns="http://www.w3.org/2000/svg">
          <rect x="0" y="0" width="${size}" height="${size}" rx="${radius}" ry="${radius}" fill="#0D0F12" fill-opacity="0.58"/>
          <line x1="4" y1="${size - 4}" x2="${size - 4}" y2="4" stroke="#FB7185" stroke-opacity="0.85" stroke-width="2"/>
          <rect x="0.5" y="0.5" width="${size - 1}" height="${size - 1}" rx="${radius}" ry="${radius}" fill="none" stroke="#3A404A" stroke-width="1"/>
        </svg>`
      : `<svg width="${size}" height="${size}" xmlns="http://www.w3.org/2000/svg">
          <rect x="0.5" y="0.5" width="${size - 1}" height="${size - 1}" rx="${radius}" ry="${radius}" fill="none" stroke="${borderColor}" stroke-width="1"/>
        </svg>`
  );

  if (champ?.avatar) {
    const cleanRel = champ.avatar.replace(/^\/+/, '');
    const fullPath = path.resolve(PUBLIC_DIR, cleanRel);
    if (fullPath.startsWith(PUBLIC_DIR + path.sep) && fs.existsSync(fullPath)) {
      try {
        let pipe = sharp(fullPath).resize(size, size, { fit: 'cover', position: 'center' }).ensureAlpha();
        if (opts?.banned) {
          pipe = pipe.grayscale();
        }
        return await pipe
          .composite([
            { input: mask, blend: 'dest-in' },
            { input: frameSvg, blend: 'over' },
          ])
          .png()
          .toBuffer();
      } catch {
        // fallback below
      }
    }
  }

  const isEmpty = !champId;
  const bgColor = isEmpty ? '#111315' : champ?.color || '#1A1D21';
  const shortTxt = isEmpty ? '—' : (champ?.short || champId.slice(0, 2) || '?').toUpperCase();
  const base = await sharp(
    Buffer.from(
      `<svg width="${size}" height="${size}" xmlns="http://www.w3.org/2000/svg">
        <rect width="${size}" height="${size}" rx="${radius}" ry="${radius}" fill="${bgColor}"/>
        <rect x="0.5" y="0.5" width="${size - 1}" height="${size - 1}" rx="${radius}" ry="${radius}" fill="none" stroke="${borderColor}" stroke-width="1"/>
      </svg>`
    )
  )
    .png()
    .toBuffer();
  const label = await renderTextImage({
    text: shortTxt,
    color: isEmpty ? '#5F6670' : '#ECEFF2',
    bold: true,
    fontSizePx: Math.max(9, Math.round(size * 0.34)),
  });
  return sharp(base)
    .composite([
      {
        input: label.input,
        left: Math.max(0, Math.round((size - label.width) / 2)),
        top: Math.max(0, Math.round((size - label.height) / 2)),
      },
      ...(opts?.banned && !isEmpty ? [{ input: frameSvg, blend: 'over' as const }] : []),
    ])
    .png()
    .toBuffer();
}

async function buildTeamEmblem(size: number): Promise<Buffer> {
  const radius = 2;
  const mask = roundedMaskSvg(size, radius);
  const frameSvg = Buffer.from(
    `<svg width="${size}" height="${size}" xmlns="http://www.w3.org/2000/svg">
      <rect x="0.5" y="0.5" width="${size - 1}" height="${size - 1}" rx="${radius}" ry="${radius}" fill="none" stroke="#C6F02B" stroke-opacity="0.55" stroke-width="1.5"/>
    </svg>`
  );
  if (fs.existsSync(EMBLEM_PATH)) {
    try {
      return await sharp(EMBLEM_PATH)
        .resize(size, size, { fit: 'cover', position: 'center' })
        .ensureAlpha()
        .composite([
          { input: mask, blend: 'dest-in' },
          { input: frameSvg, blend: 'over' },
        ])
        .png()
        .toBuffer();
    } catch {
      // fallback below
    }
  }
  const base = await sharp(
    Buffer.from(
      `<svg width="${size}" height="${size}" xmlns="http://www.w3.org/2000/svg">
        <rect width="${size}" height="${size}" rx="${radius}" ry="${radius}" fill="#171A1E"/>
        <rect x="0.5" y="0.5" width="${size - 1}" height="${size - 1}" rx="${radius}" ry="${radius}" fill="none" stroke="#C6F02B" stroke-width="1.5"/>
      </svg>`
    )
  )
    .png()
    .toBuffer();
  const label = await renderTextImage({
    text: 'IM',
    color: '#C6F02B',
    bold: true,
    fontSizePx: Math.round(size * 0.4),
  });
  return sharp(base)
    .composite([
      {
        input: label.input,
        left: Math.max(0, Math.round((size - label.width) / 2)),
        top: Math.max(0, Math.round((size - label.height) / 2)),
      },
    ])
    .png()
    .toBuffer();
}

function cornerTicksSvg(x: number, y: number, w: number, h: number, accentColor: string, tick = 14): string {
  const x2 = x + w;
  const y2 = y + h;
  return `
    <path d="M${x} ${y + tick} V${y} H${x + tick}" fill="none" stroke="${accentColor}" stroke-width="2"/>
    <path d="M${x2 - tick} ${y} H${x2} V${y + tick}" fill="none" stroke="${accentColor}" stroke-width="2"/>
    <path d="M${x} ${y2 - tick} V${y2} H${x + tick}" fill="none" stroke="#5F6670" stroke-width="2"/>
    <path d="M${x2 - tick} ${y2} H${x2} V${y2 - tick}" fill="none" stroke="#5F6670" stroke-width="2"/>
  `;
}

function normalizeMaps(match: MatchResultRecord): MatchMapRecord[] {
  if (Array.isArray(match.maps) && match.maps.length > 0) {
    return match.maps.map((m, idx) => ({
      mapNumber: m.mapNumber || idx + 1,
      ourSide: (m.ourSide === 'red' ? 'red' : 'blue') as TeamSide,
      blueBans: Array.isArray(m.blueBans) ? m.blueBans.slice(0, 5) : [],
      redBans: Array.isArray(m.redBans) ? m.redBans.slice(0, 5) : [],
      result: m.result === 'loss' ? 'loss' : 'win',
      duration: m.duration || '',
      notes: m.notes || '',
      playerStats: Array.isArray(m.playerStats) ? m.playerStats : [],
      enemyStats: Array.isArray(m.enemyStats) ? m.enemyStats : [],
    }));
  }
  return [
    {
      mapNumber: 1,
      ourSide: match.ourSide === 'red' ? 'red' : 'blue',
      blueBans: Array.isArray(match.blueBans) ? match.blueBans.slice(0, 5) : [],
      redBans: Array.isArray(match.redBans) ? match.redBans.slice(0, 5) : [],
      result: match.result === 'loss' ? 'loss' : 'win',
      duration: match.duration || '',
      notes: '',
      playerStats: Array.isArray(match.playerStats) ? match.playerStats : [],
      enemyStats: Array.isArray(match.enemyStats) ? match.enemyStats : [],
    },
  ];
}

function sortPlayerStatsByLane(stats: PlayerMatchStat[]): PlayerMatchStat[] {
  const idxMap = new Map<string, number>(LANE_ORDER.map((r, i) => [r, i]));
  return [...stats].sort((a, b) => {
    const ai = a.role ? (idxMap.get(a.role) ?? 99) : 99;
    const bi = b.role ? (idxMap.get(b.role) ?? 99) : 99;
    return ai - bi;
  });
}

function sortEnemyStatsByLane(stats: EnemyMatchStat[]): EnemyMatchStat[] {
  const idxMap = new Map<string, number>(LANE_ORDER.map((r, i) => [r, i]));
  return [...stats].sort((a, b) => {
    const ai = idxMap.get(a.role) ?? 99;
    const bi = idxMap.get(b.role) ?? 99;
    return ai - bi;
  });
}

function hasAnyBans(map: MatchMapRecord): boolean {
  return [...(map.blueBans || []), ...(map.redBans || [])].some((id) => Boolean(id && id.trim()));
}

function hasEnemyInfo(map: MatchMapRecord): boolean {
  return (map.enemyStats || []).some(
    (e) =>
      Boolean(e.championId?.trim()) ||
      Boolean(e.nickname?.trim()) ||
      e.kills > 0 ||
      e.deaths > 0 ||
      e.assists > 0
  );
}

interface MvpEntry {
  mapNumber: number;
  medal: 'MVP' | 'SVP';
  nickname: string;
  championId: string;
  kdaText: string;
}

export async function renderMatchCardPng(
  match: MatchResultRecord,
  players: MatchCardPlayerInfo[]
): Promise<Buffer> {
  const W = 1080;
  const PAD = 32;
  const INNER_W = W - PAD * 2; // 1016
  const TOP_BAR_H = 38;
  const HEADER_BODY_H = 128;
  const HEADER_H = TOP_BAR_H + HEADER_BODY_H;

  const isSeriesWin = match.result === 'win';
  const accentColor = isSeriesWin ? '#C6F02B' : '#FB7185';
  const accentBg = isSeriesWin ? '#C6F02B' : '#FB7185';
  const formatLabel = FORMAT_LABEL[match.format] || match.format;

  const playerNameById = new Map<string, string>(players.map((p) => [p.id, p.nickname]));
  const getNick = (stat: PlayerMatchStat) =>
    playerNameById.get(stat.playerId) || stat.playerId || 'Игрок';

  const maps = normalizeMaps(match);
  const isMultiMap = maps.length > 1;

  // Collect MVP / SVP highlights across all maps
  const mvpEntries: MvpEntry[] = [];
  for (const m of maps) {
    for (const ps of m.playerStats) {
      if (ps.medal === 'MVP' || ps.medal === 'SVP') {
        mvpEntries.push({
          mapNumber: m.mapNumber,
          medal: ps.medal,
          nickname: getNick(ps),
          championId: ps.championId || '',
          kdaText: `${ps.kills}/${ps.deaths}/${ps.assists}`,
        });
      }
    }
  }
  const showMvpStrip = mvpEntries.length > 0;
  const visibleMvps = mvpEntries.slice(0, 5);

  const MVP_STRIP_H = showMvpStrip ? 68 : 0;
  const GAP_AFTER_HEADER = 14;
  const GAP_AFTER_MVP = showMvpStrip ? 14 : 0;

  // Compute dynamic layout for each map card
  const MAP_TOP_BAR_H = 36;
  const MAP_OUR_ROW_H = 88;
  const MAP_ENEMY_ROW_H = 60;
  const MAP_BANS_ROW_H = 58;
  const MAP_GAP = 14;

  const mapLayouts = maps.map((m) => {
    const showEnemy = hasEnemyInfo(m);
    const showBans = hasAnyBans(m);
    const cardH =
      MAP_TOP_BAR_H +
      MAP_OUR_ROW_H +
      (showEnemy ? MAP_ENEMY_ROW_H : 0) +
      (showBans ? MAP_BANS_ROW_H : 0);
    return { map: m, showEnemy, showBans, cardH };
  });

  const mvpY = PAD + HEADER_H + GAP_AFTER_HEADER;
  const mapsStartY = mvpY + MVP_STRIP_H + GAP_AFTER_MVP;
  const mapsTotalH =
    mapLayouts.reduce((sum, l) => sum + l.cardH, 0) +
    Math.max(0, mapLayouts.length - 1) * MAP_GAP;
  const footerLineY = mapsStartY + mapsTotalH + 16;
  const FOOTER_H = 44;
  const H = footerLineY + FOOTER_H;

  // Build SVG background shapes (strictly hex + fill-opacity, never rgba())
  let shapes = `
    <rect x="0" y="0" width="${W}" height="${H}" fill="#111315"/>

    <!-- Header panel -->
    <rect x="${PAD}" y="${PAD}" width="${INNER_W}" height="${HEADER_H}" rx="2" fill="#15181C" stroke="#262A30" stroke-width="1"/>
    <rect x="${PAD}" y="${PAD}" width="${INNER_W}" height="${TOP_BAR_H}" fill="#131619"/>
    <line x1="${PAD}" y1="${PAD + TOP_BAR_H}" x2="${PAD + INNER_W}" y2="${PAD + TOP_BAR_H}" stroke="#262A30" stroke-width="1"/>
    <rect x="${PAD + 18}" y="${PAD + 16}" width="6" height="6" fill="${accentColor}"/>
    <rect x="${PAD}" y="${PAD + HEADER_H - 3}" width="${INNER_W}" height="3" fill="${accentBg}" fill-opacity="0.85"/>
    ${cornerTicksSvg(PAD, PAD, INNER_W, HEADER_H, accentColor, 14)}
  `;

  // Scoreboard center pill-free bracket box
  const headerBodyTop = PAD + TOP_BAR_H;
  const scoreBoxW = 220;
  const scoreBoxH = 82;
  const scoreBoxX = PAD + Math.round((INNER_W - scoreBoxW) / 2);
  const scoreBoxY = headerBodyTop + Math.round((HEADER_BODY_H - scoreBoxH) / 2) - 2;
  shapes += `
    <rect x="${scoreBoxX}" y="${scoreBoxY}" width="${scoreBoxW}" height="${scoreBoxH}" rx="2" fill="#111315" stroke="#262A30" stroke-width="1"/>
    <rect x="${scoreBoxX}" y="${scoreBoxY}" width="${scoreBoxW}" height="2" fill="${accentColor}"/>
    <rect x="${scoreBoxX}" y="${scoreBoxY + scoreBoxH - 22}" width="${scoreBoxW}" height="22" fill="${accentBg}" fill-opacity="0.14"/>
  `;

  // MVP / SVP strip container
  if (showMvpStrip) {
    shapes += `
      <rect x="${PAD}" y="${mvpY}" width="${INNER_W}" height="${MVP_STRIP_H}" rx="2" fill="#15181C" stroke="#262A30" stroke-width="1"/>
      <rect x="${PAD}" y="${mvpY}" width="3" height="${MVP_STRIP_H}" fill="#FDE047"/>
    `;
    const mvpLabelW = 104;
    shapes += `<line x1="${PAD + mvpLabelW}" y1="${mvpY}" x2="${PAD + mvpLabelW}" y2="${mvpY + MVP_STRIP_H}" stroke="#262A30" stroke-width="1"/>`;
    const availW = INNER_W - mvpLabelW;
    const chipGap = 10;
    const chipPad = 12;
    const chipW = Math.floor(
      (availW - chipPad * 2 - chipGap * Math.max(0, visibleMvps.length - 1)) /
        Math.max(1, visibleMvps.length)
    );
    for (let i = 0; i < visibleMvps.length; i += 1) {
      const mvp = visibleMvps[i];
      const cx = PAD + mvpLabelW + chipPad + i * (chipW + chipGap);
      const cy = mvpY + 10;
      const chipColor = mvp.medal === 'MVP' ? '#FDE047' : '#67E8F9';
      shapes += `
        <rect x="${cx}" y="${cy}" width="${chipW}" height="${MVP_STRIP_H - 20}" rx="2" fill="#111315" stroke="${chipColor}" stroke-opacity="0.35" stroke-width="1"/>
      `;
    }
  }

  // Map card backgrounds
  const mapTopYs: number[] = [];
  let curY = mapsStartY;
  for (const layout of mapLayouts) {
    const { map, showEnemy, showBans, cardH } = layout;
    mapTopYs.push(curY);
    const mapWin = map.result === 'win';
    const mapAccent = mapWin ? '#C6F02B' : '#FB7185';
    const sideDotColor = map.ourSide === 'blue' ? '#38BDF8' : '#FB7185';

    shapes += `
      <rect x="${PAD}" y="${curY}" width="${INNER_W}" height="${cardH}" rx="2" fill="#15181C" stroke="#262A30" stroke-width="1"/>
      <rect x="${PAD}" y="${curY}" width="${INNER_W}" height="${MAP_TOP_BAR_H}" fill="#131619"/>
      <rect x="${PAD}" y="${curY}" width="3" height="${cardH}" fill="${mapAccent}"/>
      <line x1="${PAD}" y1="${curY + MAP_TOP_BAR_H}" x2="${PAD + INNER_W}" y2="${curY + MAP_TOP_BAR_H}" stroke="#262A30" stroke-width="1"/>
      <rect x="${PAD + 16}" y="${curY + 14}" width="8" height="8" fill="${sideDotColor}"/>
    `;

    // Our 5 player cells
    const ourRowY = curY + MAP_TOP_BAR_H;
    const cellGap = 8;
    const rowPadX = 14;
    const cellW = Math.floor((INNER_W - rowPadX * 2 - cellGap * 4) / 5);
    const sortedOur = sortPlayerStatsByLane(map.playerStats).slice(0, 5);
    for (let i = 0; i < 5; i += 1) {
      const cx = PAD + rowPadX + i * (cellW + cellGap);
      const cy = ourRowY + 10;
      const ps = sortedOur[i];
      const cellBorder =
        ps?.medal === 'MVP'
          ? '#FDE047'
          : ps?.medal === 'SVP'
            ? '#67E8F9'
            : '#262A30';
      const cellBorderOp = ps?.medal === 'MVP' || ps?.medal === 'SVP' ? '0.65' : '1';
      shapes += `
        <rect x="${cx}" y="${cy}" width="${cellW}" height="${MAP_OUR_ROW_H - 20}" rx="2" fill="#111315" stroke="${cellBorder}" stroke-opacity="${cellBorderOp}" stroke-width="1"/>
      `;
    }

    let subY = ourRowY + MAP_OUR_ROW_H;
    if (showEnemy) {
      shapes += `<line x1="${PAD + 14}" y1="${subY}" x2="${PAD + INNER_W - 14}" y2="${subY}" stroke="#1E2227" stroke-width="1"/>`;
      subY += MAP_ENEMY_ROW_H;
    }
    if (showBans) {
      shapes += `<line x1="${PAD + 14}" y1="${subY}" x2="${PAD + INNER_W - 14}" y2="${subY}" stroke="#1E2227" stroke-width="1"/>`;
    }

    curY += cardH + MAP_GAP;
  }

  // Footer divider
  shapes += `<line x1="${PAD}" y1="${footerLineY}" x2="${PAD + INNER_W}" y2="${footerLineY}" stroke="#262A30" stroke-width="1"/>`;

  const baseSvg = Buffer.from(
    `<svg width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg">${shapes}</svg>`
  );

  const composites: OverlayOptions[] = [];

  // Header top bar text
  const topLeftImg = await renderTextImage({
    text: 'IRON MANTIS  /  РЕЗУЛЬТАТ МАТЧА',
    color: '#8E95A0',
    bold: true,
    fontSizePx: 13,
  });
  const dateShort = formatDateRu(match.playedAt);
  const topRightText = dateShort ? `${formatLabel}  ·  ${dateShort}` : formatLabel;
  const topRightImg = await renderTextImage({
    text: topRightText,
    color: '#D4D8DD',
    bold: true,
    fontSizePx: 13,
  });
  composites.push(
    { input: topLeftImg.input, left: PAD + 34, top: PAD + Math.round((TOP_BAR_H - topLeftImg.height) / 2) },
    {
      input: topRightImg.input,
      left: PAD + INNER_W - 18 - topRightImg.width,
      top: PAD + Math.round((TOP_BAR_H - topRightImg.height) / 2),
    }
  );

  // Header scoreboard body
  const emblemSz = 68;
  const emblemBuf = await buildTeamEmblem(emblemSz);
  composites.push({
    input: emblemBuf,
    left: PAD + 22,
    top: headerBodyTop + Math.round((HEADER_BODY_H - emblemSz) / 2) - 1,
  });

  const ourNameImg = await renderTextImage({
    text: 'IRON MANTIS',
    color: '#ECEFF2',
    bold: true,
    fontSizePx: 26,
  });
  const ourSubImg = await renderTextImage({
    text: 'WILD RIFT ROSTER',
    color: '#5F6670',
    bold: true,
    fontSizePx: 12,
  });
  composites.push(
    { input: ourNameImg.input, left: PAD + 22 + emblemSz + 18, top: headerBodyTop + 36 },
    { input: ourSubImg.input, left: PAD + 22 + emblemSz + 18, top: headerBodyTop + 72 }
  );

  // Score digits & result label
  const parsedOur =
    typeof match.scoreOur === 'number'
      ? match.scoreOur
      : Number.parseInt((match.score || '0:0').split(':')[0] || '0', 10) || 0;
  const parsedEnemy =
    typeof match.scoreEnemy === 'number'
      ? match.scoreEnemy
      : Number.parseInt((match.score || '0:0').split(':')[1] || '0', 10) || 0;

  const scoreOurImg = await renderTextImage({
    text: String(parsedOur),
    color: isSeriesWin ? '#C6F02B' : '#ECEFF2',
    bold: true,
    fontSizePx: 44,
  });
  const scoreSepImg = await renderTextImage({
    text: ':',
    color: '#5F6670',
    bold: true,
    fontSizePx: 38,
  });
  const scoreEnemyImg = await renderTextImage({
    text: String(parsedEnemy),
    color: !isSeriesWin ? '#FB7185' : '#8E95A0',
    bold: true,
    fontSizePx: 44,
  });
  const scoreTotalW = scoreOurImg.width + 18 + scoreSepImg.width + 18 + scoreEnemyImg.width;
  const scoreStartX = scoreBoxX + Math.round((scoreBoxW - scoreTotalW) / 2);
  const scoreNumTop = scoreBoxY + 6;
  composites.push(
    { input: scoreOurImg.input, left: scoreStartX, top: scoreNumTop },
    {
      input: scoreSepImg.input,
      left: scoreStartX + scoreOurImg.width + 18,
      top: scoreNumTop + 3,
    },
    {
      input: scoreEnemyImg.input,
      left: scoreStartX + scoreOurImg.width + 18 + scoreSepImg.width + 18,
      top: scoreNumTop,
    }
  );

  const verdictImg = await renderTextImage({
    text: isSeriesWin ? 'ПОБЕДА' : 'ПОРАЖЕНИЕ',
    color: accentColor,
    bold: true,
    fontSizePx: 12,
  });
  composites.push({
    input: verdictImg.input,
    left: scoreBoxX + Math.round((scoreBoxW - verdictImg.width) / 2),
    top: scoreBoxY + scoreBoxH - 22 + Math.round((22 - verdictImg.height) / 2),
  });

  // Opponent block on right side of header
  const oppRaw = (match.opponent || 'Соперник').trim();
  const oppFontSize = oppRaw.length > 16 ? 21 : oppRaw.length > 12 ? 24 : 28;
  const oppNameImg = await renderTextImage({
    text: truncateText(oppRaw.toUpperCase(), 20),
    color: '#ECEFF2',
    bold: true,
    fontSizePx: oppFontSize,
    align: 'right',
    width: 340,
  });
  const oppRightEdge = PAD + INNER_W - 24;
  const hasTourney = Boolean(match.tournament?.trim());
  composites.push({
    input: oppNameImg.input,
    left: oppRightEdge - oppNameImg.width,
    top: hasTourney
      ? headerBodyTop + 36
      : headerBodyTop + Math.round((HEADER_BODY_H - oppNameImg.height) / 2) - 2,
  });
  if (hasTourney) {
    const tourImg = await renderTextImage({
      text: truncateText(match.tournament!.trim(), 34),
      color: '#8E95A0',
      bold: false,
      fontSizePx: 13,
      align: 'right',
      width: 340,
    });
    composites.push({
      input: tourImg.input,
      left: oppRightEdge - tourImg.width,
      top: headerBodyTop + 74,
    });
  }

  // MVP / SVP strip content
  if (showMvpStrip) {
    const mvpLabelW = 104;
    const hasOnlySvp = visibleMvps.every((m) => m.medal === 'SVP');
    const stripTitleImg = await renderTextImage({
      text: hasOnlySvp ? 'SVP' : visibleMvps.some((m) => m.medal === 'SVP') ? 'MVP / SVP' : 'MVP',
      color: hasOnlySvp ? '#67E8F9' : '#FDE047',
      bold: true,
      fontSizePx: 15,
    });
    composites.push({
      input: stripTitleImg.input,
      left: PAD + Math.round((mvpLabelW - stripTitleImg.width) / 2),
      top: mvpY + Math.round((MVP_STRIP_H - stripTitleImg.height) / 2),
    });

    const availW = INNER_W - mvpLabelW;
    const chipGap = 10;
    const chipPad = 12;
    const chipW = Math.floor(
      (availW - chipPad * 2 - chipGap * Math.max(0, visibleMvps.length - 1)) /
        Math.max(1, visibleMvps.length)
    );
    for (let i = 0; i < visibleMvps.length; i += 1) {
      const mvp = visibleMvps[i];
      const cx = PAD + mvpLabelW + chipPad + i * (chipW + chipGap);
      const cy = mvpY + 10;
      const champ = CHAMP_BY_ID.get(mvp.championId);
      const chipColor = mvp.medal === 'MVP' ? '#FDE047' : '#67E8F9';
      const portrait = await buildChampionPortrait(champ, mvp.championId, 34, 2, {
        borderColor: chipColor,
      });
      composites.push({
        input: portrait,
        left: cx + 7,
        top: cy + Math.round((MVP_STRIP_H - 20 - 34) / 2),
      });

      const nickText = truncateText(mvp.nickname, visibleMvps.length >= 4 ? 10 : 14);
      const nickImg = await renderTextImage({
        text: nickText,
        color: '#ECEFF2',
        bold: true,
        fontSizePx: 13,
      });
      const metaText = isMultiMap
        ? `${mvp.kdaText} · К${mvp.mapNumber}`
        : `${mvp.medal} · ${mvp.kdaText}`;
      const metaImg = await renderTextImage({
        text: metaText,
        color: chipColor,
        bold: true,
        fontSizePx: 11,
      });
      const textX = cx + 49;
      composites.push(
        { input: nickImg.input, left: textX, top: cy + 8 },
        { input: metaImg.input, left: textX, top: cy + 27 }
      );
    }
  }

  // Render each map card
  for (let mIdx = 0; mIdx < mapLayouts.length; mIdx += 1) {
    const { map, showEnemy, showBans } = mapLayouts[mIdx];
    const cardY = mapTopYs[mIdx];
    const mapWin = map.result === 'win';
    const mapAccent = mapWin ? '#C6F02B' : '#FB7185';
    const sideLabel = map.ourSide === 'blue' ? 'СИНЯЯ СТОРОНА' : 'КРАСНАЯ СТОРОНА';
    const sideColor = map.ourSide === 'blue' ? '#38BDF8' : '#FB7185';

    // Top bar
    const mapTitleImg = await renderTextImage({
      text: `КАРТА ${map.mapNumber}`,
      color: '#ECEFF2',
      bold: true,
      fontSizePx: 13,
    });
    const sideImg = await renderTextImage({
      text: sideLabel,
      color: sideColor,
      bold: true,
      fontSizePx: 12,
    });
    composites.push(
      {
        input: mapTitleImg.input,
        left: PAD + 32,
        top: cardY + Math.round((MAP_TOP_BAR_H - mapTitleImg.height) / 2),
      },
      {
        input: sideImg.input,
        left: PAD + 32 + mapTitleImg.width + 16,
        top: cardY + Math.round((MAP_TOP_BAR_H - sideImg.height) / 2),
      }
    );

    const rightItems: { text: string; color: string; bold: boolean }[] = [];
    if (map.duration?.trim()) {
      rightItems.push({ text: map.duration.trim(), color: '#8E95A0', bold: false });
    }
    rightItems.push({
      text: mapWin ? 'ПОБЕДА' : 'ПОРАЖЕНИЕ',
      color: mapAccent,
      bold: true,
    });
    let rx = PAD + INNER_W - 16;
    for (let r = rightItems.length - 1; r >= 0; r -= 1) {
      const item = rightItems[r];
      const img = await renderTextImage({
        text: item.text,
        color: item.color,
        bold: item.bold,
        fontSizePx: 12,
      });
      rx -= img.width;
      composites.push({
        input: img.input,
        left: rx,
        top: cardY + Math.round((MAP_TOP_BAR_H - img.height) / 2),
      });
      rx -= 16;
    }

    // Our 5 picks row
    const ourRowY = cardY + MAP_TOP_BAR_H;
    const cellGap = 8;
    const rowPadX = 14;
    const cellW = Math.floor((INNER_W - rowPadX * 2 - cellGap * 4) / 5);
    const sortedOur = sortPlayerStatsByLane(map.playerStats).slice(0, 5);

    for (let i = 0; i < 5; i += 1) {
      const ps = sortedOur[i];
      const cx = PAD + rowPadX + i * (cellW + cellGap);
      const cy = ourRowY + 10;
      const cellH = MAP_OUR_ROW_H - 20;

      if (!ps) continue;
      const champId = ps.championId || '';
      const champ = CHAMP_BY_ID.get(champId);
      const medalColor =
        ps.medal === 'MVP' ? '#FDE047' : ps.medal === 'SVP' ? '#67E8F9' : '#262A30';
      const portrait = await buildChampionPortrait(champ, champId, 50, 2, {
        borderColor: ps.medal === 'MVP' || ps.medal === 'SVP' ? medalColor : '#3A404A',
      });
      composites.push({
        input: portrait,
        left: cx + 9,
        top: cy + Math.round((cellH - 50) / 2),
      });

      const tx = cx + 67;
      const laneCode = ps.role ? ROLE_SHORT[ps.role] : LANE_ORDER[i] ? ROLE_SHORT[LANE_ORDER[i]] : '';
      const roleImg = await renderTextImage({
        text: laneCode,
        color: '#5F6670',
        bold: true,
        fontSizePx: 10,
      });
      composites.push({ input: roleImg.input, left: tx, top: cy + 9 });

      if (ps.medal === 'MVP' || ps.medal === 'SVP') {
        const medalImg = await renderTextImage({
          text: ps.medal,
          color: medalColor,
          bold: true,
          fontSizePx: 10,
        });
        composites.push({
          input: medalImg.input,
          left: cx + cellW - 8 - medalImg.width,
          top: cy + 9,
        });
      }

      const nickImg = await renderTextImage({
        text: truncateText(getNick(ps), 12),
        color: '#ECEFF2',
        bold: true,
        fontSizePx: 13,
      });
      composites.push({ input: nickImg.input, left: tx, top: cy + 25 });

      const kdaImg = await renderTextImage({
        text: `${ps.kills} / ${ps.deaths} / ${ps.assists}`,
        color: '#D4D8DD',
        bold: true,
        fontSizePx: 12,
      });
      composites.push({ input: kdaImg.input, left: tx, top: cy + 44 });
    }

    // Enemy picks row (compact)
    let subY = ourRowY + MAP_OUR_ROW_H;
    if (showEnemy) {
      const sortedEnemy = sortEnemyStatsByLane(map.enemyStats || []).slice(0, 5);
      const labelW = 92;
      const enemyLabelImg = await renderTextImage({
        text: 'СОПЕРНИК',
        color: '#5F6670',
        bold: true,
        fontSizePx: 10,
      });
      composites.push({
        input: enemyLabelImg.input,
        left: PAD + 16,
        top: subY + Math.round((MAP_ENEMY_ROW_H - enemyLabelImg.height) / 2),
      });

      const eAreaW = INNER_W - 14 - labelW - 14;
      const eGap = 8;
      const eCellW = Math.floor((eAreaW - eGap * 4) / 5);
      for (let i = 0; i < sortedEnemy.length; i += 1) {
        const es = sortedEnemy[i];
        const ex = PAD + labelW + 14 + i * (eCellW + eGap);
        const champId = es.championId || '';
        const champ = CHAMP_BY_ID.get(champId);
        const ePortrait = await buildChampionPortrait(champ, champId, 34, 2, {
          borderColor: '#262A30',
        });
        composites.push({
          input: ePortrait,
          left: ex,
          top: subY + Math.round((MAP_ENEMY_ROW_H - 34) / 2),
        });

        const topLabel = champ?.name || es.nickname?.trim() || ROLE_SHORT[es.role] || '—';
        const nameImg = await renderTextImage({
          text: truncateText(topLabel, 13),
          color: '#D4D8DD',
          bold: false,
          fontSizePx: 11,
        });
        const hasKda = es.kills > 0 || es.deaths > 0 || es.assists > 0;
        if (hasKda) {
          const eKdaImg = await renderTextImage({
            text: `${es.kills}/${es.deaths}/${es.assists}`,
            color: '#8E95A0',
            bold: false,
            fontSizePx: 11,
          });
          composites.push(
            { input: nameImg.input, left: ex + 42, top: subY + 15 },
            { input: eKdaImg.input, left: ex + 42, top: subY + 31 }
          );
        } else {
          composites.push({
            input: nameImg.input,
            left: ex + 42,
            top: subY + Math.round((MAP_ENEMY_ROW_H - nameImg.height) / 2),
          });
        }
      }
      subY += MAP_ENEMY_ROW_H;
    }

    // Bans strip (blue & red side by side)
    if (showBans) {
      const banSize = 34;
      const banGap = 6;
      const blueLabelImg = await renderTextImage({
        text: 'БАНЫ СИНИХ',
        color: '#38BDF8',
        bold: true,
        fontSizePx: 10,
      });
      const redLabelImg = await renderTextImage({
        text: 'БАНЫ КРАСНЫХ',
        color: '#FB7185',
        bold: true,
        fontSizePx: 10,
      });

      const leftStart = PAD + 16;
      composites.push({
        input: blueLabelImg.input,
        left: leftStart,
        top: subY + Math.round((MAP_BANS_ROW_H - blueLabelImg.height) / 2),
      });
      const blueIconsX = leftStart + blueLabelImg.width + 14;
      const blueBans = Array.from({ length: 5 }, (_, i) => map.blueBans?.[i] || '');
      for (let i = 0; i < 5; i += 1) {
        const cid = blueBans[i];
        const champ = CHAMP_BY_ID.get(cid);
        const buf = await buildChampionPortrait(champ, cid, banSize, 2, {
          banned: Boolean(cid),
          borderColor: '#262A30',
        });
        composites.push({
          input: buf,
          left: blueIconsX + i * (banSize + banGap),
          top: subY + Math.round((MAP_BANS_ROW_H - banSize) / 2),
        });
      }

      const redBans = Array.from({ length: 5 }, (_, i) => map.redBans?.[i] || '');
      const redIconsW = 5 * banSize + 4 * banGap;
      const redIconsX = PAD + INNER_W - 16 - redIconsW;
      composites.push({
        input: redLabelImg.input,
        left: redIconsX - 14 - redLabelImg.width,
        top: subY + Math.round((MAP_BANS_ROW_H - redLabelImg.height) / 2),
      });
      for (let i = 0; i < 5; i += 1) {
        const cid = redBans[i];
        const champ = CHAMP_BY_ID.get(cid);
        const buf = await buildChampionPortrait(champ, cid, banSize, 2, {
          banned: Boolean(cid),
          borderColor: '#262A30',
        });
        composites.push({
          input: buf,
          left: redIconsX + i * (banSize + banGap),
          top: subY + Math.round((MAP_BANS_ROW_H - banSize) / 2),
        });
      }
    }
  }

  // Footer
  const footerY = footerLineY + 12;
  const footLeft = await renderTextImage({
    text: 'IRON MANTIS  ·  WILD RIFT',
    color: '#5F6670',
    bold: true,
    fontSizePx: 12,
  });
  composites.push({
    input: footLeft.input,
    left: PAD + 2,
    top: footerY,
  });
  const dateTimeStr = formatDateTimeRu(match.playedAt);
  if (dateTimeStr) {
    const footRight = await renderTextImage({
      text: dateTimeStr,
      color: '#8E95A0',
      bold: false,
      fontSizePx: 12,
    });
    composites.push({
      input: footRight.input,
      left: PAD + INNER_W - 2 - footRight.width,
      top: footerY,
    });
  }

  return sharp(baseSvg).composite(composites).png({ compressionLevel: 7 }).toBuffer();
}
