import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp, { type OverlayOptions } from 'sharp';
import { CHAMPIONS } from './src/data/champions.ts';
import {
  TIER_META,
  TIER_ORDER,
  getPlayerPreviewChampions,
  type Champion,
  type TierKey,
  type TierListMap,
} from './src/types.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PUBLIC_DIR = path.resolve(__dirname, 'public');
const FONT_BOLD = path.resolve(__dirname, 'server-assets/fonts/LiberationSans-Bold.ttf');
const FONT_REGULAR = path.resolve(__dirname, 'server-assets/fonts/LiberationSans-Regular.ttf');
const PENGU_PATH = path.join(PUBLIC_DIR, 'assets/aistudio/pengu_cutout.png');

const CHAMP_BY_ID = new Map<string, Champion>(CHAMPIONS.map((c) => [c.id, c]));

const TIER_STYLE: Record<TierKey, { color: string; bgFill: string; bgOpacity: string; bar: string }> = {
  confident: { color: '#4ADE80', bgFill: '#22C55E', bgOpacity: '0.14', bar: '#4ADE80' },
  stable: { color: '#FDE047', bgFill: '#EAB308', bgOpacity: '0.12', bar: '#FDE047' },
  situational: { color: '#60A5FA', bgFill: '#3B82F6', bgOpacity: '0.12', bar: '#60A5FA' },
};

const ROLE_FRAME_COLOR: Record<string, string> = {
  top: '#F59E0B',
  jungle: '#10B981',
  mid: '#A78BFA',
  adc: '#F43F5E',
  sup: '#38BDF8',
  sub: '#71717A',
  flex: '#C6F02B',
};

const ROLE_TEXT: Record<string, string> = {
  top: 'TOP',
  jungle: 'JGL',
  mid: 'MID',
  adc: 'ADC',
  sup: 'SUP',
  sub: 'SUB',
  flex: 'FLEX',
};

function escapePango(raw: string): string {
  return raw
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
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

const portraitCache = new Map<string, Buffer>();
const avatarCache = new Map<string, Buffer>();
const tierCardPngCache = new Map<string, Buffer>();
const MAX_TIER_CARD_CACHE = 60;

async function buildChampionPortrait(
  champ: Champion | undefined,
  champId: string,
  size: number,
  radius: number
): Promise<Buffer> {
  const cacheKey = `${champId}:${size}:${radius}`;
  const cached = portraitCache.get(cacheKey);
  if (cached) return cached;

  const mask = roundedMaskSvg(size, radius);
  const frameSvg = Buffer.from(
    `<svg width="${size}" height="${size}" xmlns="http://www.w3.org/2000/svg"><rect x="0.5" y="0.5" width="${size - 1}" height="${size - 1}" rx="${radius}" ry="${radius}" fill="none" stroke="#262A30" stroke-width="1"/></svg>`
  );

  if (champ?.avatar) {
    const cleanRel = champ.avatar.replace(/^\/+/, '');
    const fullPath = path.resolve(PUBLIC_DIR, cleanRel);
    if (fullPath.startsWith(PUBLIC_DIR + path.sep) && fs.existsSync(fullPath)) {
      try {
        const buf = await sharp(fullPath)
          .resize(size, size, { fit: 'cover', position: 'center' })
          .ensureAlpha()
          .composite([
            { input: mask, blend: 'dest-in' },
            { input: frameSvg, blend: 'over' },
          ])
          .png({ compressionLevel: 3 })
          .toBuffer();
        portraitCache.set(cacheKey, buf);
        return buf;
      } catch {
        // fallback below
      }
    }
  }

  const bgColor = champ?.color || '#1A1D21';
  const shortTxt = (champ?.short || champId.slice(0, 2) || '?').toUpperCase();
  const base = await sharp(
    Buffer.from(
      `<svg width="${size}" height="${size}" xmlns="http://www.w3.org/2000/svg"><rect width="${size}" height="${size}" rx="${radius}" ry="${radius}" fill="${bgColor}"/><rect x="0.5" y="0.5" width="${size - 1}" height="${size - 1}" rx="${radius}" ry="${radius}" fill="none" stroke="#262A30" stroke-width="1"/></svg>`
    )
  )
    .png()
    .toBuffer();
  const label = await renderTextImage({
    text: shortTxt,
    color: '#ECEFF2',
    bold: true,
    fontSizePx: Math.round(size * 0.34),
  });
  const buf = await sharp(base)
    .composite([
      {
        input: label.input,
        left: Math.max(0, Math.round((size - label.width) / 2)),
        top: Math.max(0, Math.round((size - label.height) / 2)),
      },
    ])
    .png({ compressionLevel: 3 })
    .toBuffer();
  portraitCache.set(cacheKey, buf);
  return buf;
}

async function buildPlayerAvatar(role: string, size: number): Promise<Buffer> {
  const cacheKey = `${role.toLowerCase()}:${size}`;
  const cached = avatarCache.get(cacheKey);
  if (cached) return cached;

  const radius = 2;
  const frameColor = ROLE_FRAME_COLOR[role.toLowerCase()] || ROLE_FRAME_COLOR.sub;
  const bgSvg = Buffer.from(
    `<svg width="${size}" height="${size}" xmlns="http://www.w3.org/2000/svg">
      <rect width="${size}" height="${size}" rx="${radius}" ry="${radius}" fill="#171A1E"/>
    </svg>`
  );
  const borderSvg = Buffer.from(
    `<svg width="${size}" height="${size}" xmlns="http://www.w3.org/2000/svg">
      <rect x="1" y="1" width="${size - 2}" height="${size - 2}" rx="${radius}" ry="${radius}" fill="none" stroke="${frameColor}" stroke-opacity="0.72" stroke-width="2"/>
      <rect x="0" y="0" width="14" height="3" fill="${frameColor}"/>
    </svg>`
  );
  const bgBuf = await sharp(bgSvg).png().toBuffer();

  if (fs.existsSync(PENGU_PATH)) {
    try {
      const pengu = await sharp(PENGU_PATH)
        .resize(size, size, { fit: 'cover', position: 'south' })
        .ensureAlpha()
        .png()
        .toBuffer();
      const mask = roundedMaskSvg(size, radius);
      const buf = await sharp(bgBuf)
        .composite([
          { input: pengu, blend: 'over' },
          { input: mask, blend: 'dest-in' },
          { input: borderSvg, blend: 'over' },
        ])
        .png({ compressionLevel: 3 })
        .toBuffer();
      avatarCache.set(cacheKey, buf);
      return buf;
    } catch {
      // return dark framed fallback
    }
  }
  const fallback = await sharp(bgBuf)
    .composite([{ input: borderSvg, blend: 'over' }])
    .png({ compressionLevel: 3 })
    .toBuffer();
  avatarCache.set(cacheKey, fallback);
  return fallback;
}

export interface TierListCardInput {
  playerId: string;
  nickname: string;
  role: string;
  isSub?: boolean;
  tiers: TierListMap;
  featured?: string[];
  updatedAt?: string;
}

export function getTierListCacheKey(input: TierListCardInput): string {
  const tiersSig = TIER_ORDER.map((t) => `${t}:${(input.tiers[t] || []).join(',')}`).join(';');
  const featuredSig = (input.featured || []).join(',');
  return `${input.playerId}|${input.nickname}|${input.role}|${input.isSub ? 1 : 0}|${input.updatedAt || ''}|${featuredSig}|${tiersSig}`;
}

function cornerTicksSvg(x: number, y: number, w: number, h: number, tick = 14): string {
  const x2 = x + w;
  const y2 = y + h;
  return `
    <path d="M${x} ${y + tick} V${y} H${x + tick}" fill="none" stroke="#C6F02B" stroke-width="2"/>
    <path d="M${x2 - tick} ${y} H${x2} V${y + tick}" fill="none" stroke="#C6F02B" stroke-width="2"/>
    <path d="M${x} ${y2 - tick} V${y2} H${x + tick}" fill="none" stroke="#5F6670" stroke-width="2"/>
    <path d="M${x2 - tick} ${y2} H${x2} V${y2 - tick}" fill="none" stroke="#5F6670" stroke-width="2"/>
  `;
}

export async function renderTierListPng(input: TierListCardInput): Promise<Buffer> {
  const cacheKey = getTierListCacheKey(input);
  const cachedPng = tierCardPngCache.get(cacheKey);
  if (cachedPng) return cachedPng;

  const W = 1080;
  const PAD = 32;
  const INNER_W = W - PAD * 2; // 1016
  const TOP_BAR_H = 38;
  const HEADER_BODY_H = 112;
  const HEADER_H = TOP_BAR_H + HEADER_BODY_H;
  const GAP_AFTER_HEADER = 16;
  const BADGE_W = 172;
  const ROW_PAD_X = 16;
  const ROW_PAD_Y = 16;
  const COLS = 8;
  const TILE_W = 92;
  const TILE_GAP = 10;
  const PORTRAIT_SZ = 92;
  const TILE_H = 92;
  const FOOTER_H = 48;

  const rowLayouts = TIER_ORDER.map((tier) => {
    const ids = input.tiers[tier] || [];
    const lines = Math.max(1, Math.ceil(ids.length / COLS));
    const rowH = Math.max(128, ROW_PAD_Y * 2 + lines * TILE_H + (lines - 1) * TILE_GAP);
    return { tier, ids, lines, rowH };
  });

  const tiersTotalH = rowLayouts.reduce((sum, r) => sum + r.rowH, 0);
  const tableY = PAD + HEADER_H + GAP_AFTER_HEADER;
  const H = tableY + tiersTotalH + FOOTER_H + 12;

  // Sharp tactical graphite/steel frame (no green fog, no big rounded bubbles)
  let shapes = `
    <rect x="0" y="0" width="${W}" height="${H}" fill="#111315"/>

    <!-- Header panel with tactical corner ticks -->
    <rect x="${PAD}" y="${PAD}" width="${INNER_W}" height="${HEADER_H}" rx="2" fill="#15181C" stroke="#262A30" stroke-width="1"/>
    <rect x="${PAD}" y="${PAD}" width="${INNER_W}" height="${TOP_BAR_H}" fill="#131619"/>
    <line x1="${PAD}" y1="${PAD + TOP_BAR_H}" x2="${PAD + INNER_W}" y2="${PAD + TOP_BAR_H}" stroke="#262A30" stroke-width="1"/>
    <rect x="${PAD + 18}" y="${PAD + 16}" width="6" height="6" fill="#C6F02B"/>
    ${cornerTicksSvg(PAD, PAD, INNER_W, HEADER_H, 14)}

    <!-- Pool table container -->
    <rect x="${PAD}" y="${tableY}" width="${INNER_W}" height="${tiersTotalH}" rx="2" fill="#15181C" stroke="#262A30" stroke-width="1"/>
  `;

  let curY = tableY;
  const rowTopYs: number[] = [];
  for (let i = 0; i < rowLayouts.length; i += 1) {
    const rl = rowLayouts[i];
    const st = TIER_STYLE[rl.tier];
    rowTopYs.push(curY);
    shapes += `
      <rect x="${PAD}" y="${curY}" width="${BADGE_W}" height="${rl.rowH}" fill="${st.bgFill}" fill-opacity="${st.bgOpacity}"/>
      <rect x="${PAD}" y="${curY}" width="3" height="${rl.rowH}" fill="${st.bar}"/>
      <line x1="${PAD + BADGE_W}" y1="${curY}" x2="${PAD + BADGE_W}" y2="${curY + rl.rowH}" stroke="#262A30" stroke-width="1"/>
    `;
    if (i > 0) {
      shapes += `<line x1="${PAD}" y1="${curY}" x2="${PAD + INNER_W}" y2="${curY}" stroke="#1E2227" stroke-width="1"/>`;
    }
    curY += rl.rowH;
  }

  // Outer crisp border drawn on top of row fills
  shapes += `<rect x="${PAD}" y="${tableY}" width="${INNER_W}" height="${tiersTotalH}" rx="2" fill="none" stroke="#262A30" stroke-width="1"/>`;

  // Footer divider
  const footerLineY = tableY + tiersTotalH + 14;
  shapes += `<line x1="${PAD}" y1="${footerLineY}" x2="${PAD + INNER_W}" y2="${footerLineY}" stroke="#262A30" stroke-width="1"/>`;

  const baseSvg = Buffer.from(
    `<svg width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg">${shapes}</svg>`
  );

  const composites: OverlayOptions[] = [];

  // Top bar metadata
  const totalCount = TIER_ORDER.reduce((sum, t) => sum + (input.tiers[t]?.length || 0), 0);
  const topLeftImg = await renderTextImage({
    text: 'IRON MANTIS  /  ПУЛ ИГРОКА',
    color: '#8E95A0',
    bold: true,
    fontSizePx: 13,
  });
  const topRightImg = await renderTextImage({
    text: `[${totalCount}]`,
    color: '#C6F02B',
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

  // Header body: unified role-framed avatar + nickname + role
  const bodyTop = PAD + TOP_BAR_H;
  const avatarSize = 78;
  const avatarBuf = await buildPlayerAvatar(input.role, avatarSize);
  composites.push({
    input: avatarBuf,
    left: PAD + 20,
    top: bodyTop + Math.round((HEADER_BODY_H - avatarSize) / 2),
  });

  const roleShort = ROLE_TEXT[input.role] || input.role.toUpperCase();
  const roleColor = ROLE_FRAME_COLOR[input.role.toLowerCase()] || '#8E95A0';
  const roleLabel = input.isSub && roleShort !== 'SUB' ? `SUB  ${roleShort}` : roleShort;

  const nickImg = await renderTextImage({
    text: input.nickname,
    color: '#ECEFF2',
    bold: true,
    fontSizePx: 40,
  });
  const roleImg = await renderTextImage({
    text: roleLabel,
    color: roleColor,
    bold: true,
    fontSizePx: 16,
  });
  const textStartX = PAD + 20 + avatarSize + 22;
  composites.push(
    { input: nickImg.input, left: textStartX, top: bodyTop + 20 },
    { input: roleImg.input, left: textStartX, top: bodyTop + 72 }
  );

  const previewIds = getPlayerPreviewChampions(
    { featured: input.featured, tiers: input.tiers },
    5
  );
  if (previewIds.length > 0) {
    const featSz = 50;
    const featGap = 6;
    const featRowW = previewIds.length * featSz + (previewIds.length - 1) * featGap;
    const featStartX = PAD + INNER_W - 20 - featRowW;
    const featLabelImg = await renderTextImage({
      text: `ТОП-5  ${totalCount} ГЕРОЕВ`,
      color: '#5F6670',
      bold: true,
      fontSizePx: 11,
    });
    composites.push({
      input: featLabelImg.input,
      left: PAD + INNER_W - 20 - featLabelImg.width,
      top: bodyTop + 18,
    });
    const featPortraits = await Promise.all(
      previewIds.map((champId) => buildChampionPortrait(CHAMP_BY_ID.get(champId), champId, featSz, 2))
    );
    for (let i = 0; i < featPortraits.length; i += 1) {
      composites.push({
        input: featPortraits[i],
        left: featStartX + i * (featSz + featGap),
        top: bodyTop + 38,
      });
    }
  } else {
    const countLabelImg = await renderTextImage({
      text: `${totalCount} ГЕРОЕВ`,
      color: '#5F6670',
      bold: true,
      fontSizePx: 13,
    });
    composites.push({
      input: countLabelImg.input,
      left: PAD + INNER_W - 20 - countLabelImg.width,
      top: bodyTop + Math.round((HEADER_BODY_H - countLabelImg.height) / 2),
    });
  }

  // Render pool category labels + champion portrait tiles (no hero captions)
  for (let rIdx = 0; rIdx < rowLayouts.length; rIdx += 1) {
    const rl = rowLayouts[rIdx];
    const rowY = rowTopYs[rIdx];
    const st = TIER_STYLE[rl.tier];

    const poolLabel = await renderTextImage({
      text: TIER_META[rl.tier].label,
      color: st.color,
      bold: true,
      fontSizePx: 21,
    });
    const tierCount = await renderTextImage({
      text: String(rl.ids.length),
      color: '#8E95A0',
      bold: false,
      fontSizePx: 14,
    });
    const centerBadgeY = rowY + Math.round(rl.rowH / 2);
    composites.push(
      {
        input: poolLabel.input,
        left: PAD + Math.round((BADGE_W - poolLabel.width) / 2),
        top: centerBadgeY - 22,
      },
      {
        input: tierCount.input,
        left: PAD + Math.round((BADGE_W - tierCount.width) / 2),
        top: centerBadgeY + 12,
      }
    );

    const gridStartX = PAD + BADGE_W + ROW_PAD_X;
    if (rl.ids.length === 0) {
      const emptyImg = await renderTextImage({
        text: '—',
        color: '#5F6670',
        bold: false,
        fontSizePx: 26,
      });
      composites.push({
        input: emptyImg.input,
        left: gridStartX + 10,
        top: rowY + Math.round((rl.rowH - emptyImg.height) / 2),
      });
      continue;
    }

    const rowPortraits = await Promise.all(
      rl.ids.map((champId) => buildChampionPortrait(CHAMP_BY_ID.get(champId), champId, PORTRAIT_SZ, 2))
    );
    for (let i = 0; i < rl.ids.length; i += 1) {
      const col = i % COLS;
      const line = Math.floor(i / COLS);
      const tileX = gridStartX + col * (TILE_W + TILE_GAP);
      const tileY = rowY + ROW_PAD_Y + line * (TILE_H + TILE_GAP);
      const portraitX = tileX + Math.round((TILE_W - PORTRAIT_SZ) / 2);
      composites.push({
        input: rowPortraits[i],
        left: portraitX,
        top: tileY,
      });
    }
  }

  // Footer
  const footerY = footerLineY + 12;
  const footLeft = await renderTextImage({
    text: 'IRON MANTIS   WILD RIFT',
    color: '#5F6670',
    bold: true,
    fontSizePx: 13,
  });
  const dateStr = formatDateRu(input.updatedAt);
  composites.push({
    input: footLeft.input,
    left: PAD + 2,
    top: footerY,
  });
  if (dateStr) {
    const footRight = await renderTextImage({
      text: `Обновлено: ${dateStr}`,
      color: '#8E95A0',
      bold: false,
      fontSizePx: 13,
    });
    composites.push({
      input: footRight.input,
      left: PAD + INNER_W - 2 - footRight.width,
      top: footerY,
    });
  }

  const outBuf = await sharp(baseSvg).composite(composites).png({ compressionLevel: 3 }).toBuffer();
  if (tierCardPngCache.size >= MAX_TIER_CARD_CACHE) {
    const oldestKey = tierCardPngCache.keys().next().value;
    if (oldestKey) tierCardPngCache.delete(oldestKey);
  }
  tierCardPngCache.set(cacheKey, outBuf);
  return outBuf;
}
