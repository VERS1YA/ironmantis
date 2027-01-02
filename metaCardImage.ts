import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp, { type OverlayOptions } from 'sharp';
import { CHAMPIONS } from './src/data/champions.ts';
import {
  META_CATEGORY_META,
  META_CATEGORY_ORDER,
  type Champion,
  type MetaCategoryKey,
  type MetaListData,
} from './src/types.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PUBLIC_DIR = path.resolve(__dirname, 'public');
const FONT_BOLD = path.resolve(__dirname, 'server-assets/fonts/LiberationSans-Bold.ttf');
const FONT_REGULAR = path.resolve(__dirname, 'server-assets/fonts/LiberationSans-Regular.ttf');

const CHAMP_BY_ID = new Map<string, Champion>(CHAMPIONS.map((c) => [c.id, c]));

const CATEGORY_STYLE: Record<
  MetaCategoryKey,
  { color: string; bgFill: string; bgOpacity: string; bar: string }
> = {
  first_pick: { color: '#C6F02B', bgFill: '#C6F02B', bgOpacity: '0.13', bar: '#C6F02B' },
  strong: { color: '#4ADE80', bgFill: '#22C55E', bgOpacity: '0.13', bar: '#4ADE80' },
  special: { color: '#C084FC', bgFill: '#A855F7', bgOpacity: '0.14', bar: '#C084FC' },
  default: { color: '#60A5FA', bgFill: '#3B82F6', bgOpacity: '0.13', bar: '#60A5FA' },
  otp: { color: '#FBBF24', bgFill: '#F59E0B', bgOpacity: '0.13', bar: '#FBBF24' },
  weak: { color: '#F87171', bgFill: '#EF4444', bgOpacity: '0.13', bar: '#F87171' },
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

const portraitCache = new Map<string, Buffer>();
const metaCardPngCache = new Map<string, Buffer>();
const MAX_META_CARD_CACHE = 24;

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

export function getMetaCardCacheKey(meta: MetaListData): string {
  const catSig = META_CATEGORY_ORDER.map(
    (cat) => `${cat}:${(meta.categories[cat] || []).join(',')}`
  ).join(';');
  return `${meta.patch || ''}|${meta.updatedAt || ''}|${catSig}`;
}

export async function renderMetaCardPng(meta: MetaListData): Promise<Buffer> {
  const cacheKey = getMetaCardCacheKey(meta);
  const cachedPng = metaCardPngCache.get(cacheKey);
  if (cachedPng) return cachedPng;

  const W = 1080;
  const PAD = 32;
  const INNER_W = W - PAD * 2; // 1016
  const TOP_BAR_H = 38;
  const HEADER_BODY_H = 98;
  const HEADER_H = TOP_BAR_H + HEADER_BODY_H;
  const GAP_AFTER_HEADER = 16;
  const BADGE_W = 180;
  const ROW_PAD_X = 20;
  const ROW_PAD_Y = 14;
  const COLS = 8;
  const PORTRAIT_SZ = 88;
  const TILE_GAP = 12;
  const FOOTER_H = 48;

  const rowLayouts = META_CATEGORY_ORDER.map((category) => {
    const ids = meta.categories[category] || [];
    const lines = Math.max(1, Math.ceil(ids.length / COLS));
    const rowH = Math.max(114, ROW_PAD_Y * 2 + lines * PORTRAIT_SZ + (lines - 1) * TILE_GAP);
    return { category, ids, lines, rowH };
  });

  const totalCount = rowLayouts.reduce((sum, r) => sum + r.ids.length, 0);
  const tableTotalH = rowLayouts.reduce((sum, r) => sum + r.rowH, 0);
  const tableY = PAD + HEADER_H + GAP_AFTER_HEADER;
  const H = tableY + tableTotalH + FOOTER_H + 12;

  let shapes = `
    <rect x="0" y="0" width="${W}" height="${H}" fill="#111315"/>

    <!-- Header panel with tactical corner ticks -->
    <rect x="${PAD}" y="${PAD}" width="${INNER_W}" height="${HEADER_H}" rx="2" fill="#15181C" stroke="#262A30" stroke-width="1"/>
    <rect x="${PAD}" y="${PAD}" width="${INNER_W}" height="${TOP_BAR_H}" fill="#131619"/>
    <line x1="${PAD}" y1="${PAD + TOP_BAR_H}" x2="${PAD + INNER_W}" y2="${PAD + TOP_BAR_H}" stroke="#262A30" stroke-width="1"/>
    <rect x="${PAD + 18}" y="${PAD + 16}" width="6" height="6" fill="#C6F02B"/>
    ${cornerTicksSvg(PAD, PAD, INNER_W, HEADER_H, 14)}

    <!-- Meta tier table container -->
    <rect x="${PAD}" y="${tableY}" width="${INNER_W}" height="${tableTotalH}" rx="2" fill="#15181C" stroke="#262A30" stroke-width="1"/>
  `;

  let curY = tableY;
  const rowTopYs: number[] = [];
  for (let i = 0; i < rowLayouts.length; i += 1) {
    const rl = rowLayouts[i];
    const st = CATEGORY_STYLE[rl.category];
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
  shapes += `<rect x="${PAD}" y="${tableY}" width="${INNER_W}" height="${tableTotalH}" rx="2" fill="none" stroke="#262A30" stroke-width="1"/>`;

  // Footer divider
  const footerLineY = tableY + tableTotalH + 14;
  shapes += `<line x1="${PAD}" y1="${footerLineY}" x2="${PAD + INNER_W}" y2="${footerLineY}" stroke="#262A30" stroke-width="1"/>`;

  const composites: OverlayOptions[] = [];

  // Top bar metadata
  const topLeftImg = await renderTextImage({
    text: 'IRON MANTIS  /  АКТУАЛЬНАЯ МЕТА',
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

  // Header body: title + optional patch badge + right-side total summary
  const bodyTop = PAD + TOP_BAR_H;
  const titleImg = await renderTextImage({
    text: 'МЕТА',
    color: '#ECEFF2',
    bold: true,
    fontSizePx: 44,
  });
  const titleY = bodyTop + Math.round((HEADER_BODY_H - titleImg.height) / 2);
  composites.push({ input: titleImg.input, left: PAD + 26, top: titleY });

  const cleanPatch = (meta.patch || '').trim();
  if (cleanPatch) {
    const patchImg = await renderTextImage({
      text: cleanPatch.toUpperCase(),
      color: '#C6F02B',
      bold: true,
      fontSizePx: 15,
    });
    const pillPadX = 14;
    const pillW = patchImg.width + pillPadX * 2;
    const pillH = 32;
    const pillX = PAD + 26 + titleImg.width + 20;
    const pillY = bodyTop + Math.round((HEADER_BODY_H - pillH) / 2);
    shapes += `<rect x="${pillX}" y="${pillY}" width="${pillW}" height="${pillH}" rx="2" fill="#C6F02B" fill-opacity="0.12" stroke="#C6F02B" stroke-opacity="0.45" stroke-width="1"/>`;
    composites.push({
      input: patchImg.input,
      left: pillX + pillPadX,
      top: pillY + Math.round((pillH - patchImg.height) / 2),
    });
  }

  // Right side summary blocks (count of champions)
  const rightCountImg = await renderTextImage({
    text: String(totalCount),
    color: '#ECEFF2',
    bold: true,
    fontSizePx: 30,
  });
  const rightSubImg = await renderTextImage({
    text: 'ГЕРОЕВ',
    color: '#6F7782',
    bold: true,
    fontSizePx: 11,
  });
  const rightAnchorX = PAD + INNER_W - 26;
  composites.push(
    {
      input: rightCountImg.input,
      left: rightAnchorX - rightCountImg.width,
      top: bodyTop + 22,
    },
    {
      input: rightSubImg.input,
      left: rightAnchorX - rightSubImg.width,
      top: bodyTop + 60,
    }
  );

  // Category rows + champion portrait tiles
  for (let rIdx = 0; rIdx < rowLayouts.length; rIdx += 1) {
    const rl = rowLayouts[rIdx];
    const rowY = rowTopYs[rIdx];
    const st = CATEGORY_STYLE[rl.category];
    const labelText = META_CATEGORY_META[rl.category].label.toUpperCase();

    const catLabel = await renderTextImage({
      text: labelText,
      color: st.color,
      bold: true,
      fontSizePx: 20,
    });
    const catCount = await renderTextImage({
      text: String(rl.ids.length),
      color: '#8E95A0',
      bold: false,
      fontSizePx: 14,
    });
    const centerBadgeY = rowY + Math.round(rl.rowH / 2);
    composites.push(
      {
        input: catLabel.input,
        left: PAD + Math.round((BADGE_W - catLabel.width) / 2),
        top: centerBadgeY - 21,
      },
      {
        input: catCount.input,
        left: PAD + Math.round((BADGE_W - catCount.width) / 2),
        top: centerBadgeY + 11,
      }
    );

    const gridStartX = PAD + BADGE_W + ROW_PAD_X;
    if (rl.ids.length === 0) {
      const emptyImg = await renderTextImage({
        text: '—',
        color: '#4C535D',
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
      const tileX = gridStartX + col * (PORTRAIT_SZ + TILE_GAP);
      const tileY = rowY + ROW_PAD_Y + line * (PORTRAIT_SZ + TILE_GAP);
      composites.push({
        input: rowPortraits[i],
        left: tileX,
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
  composites.push({
    input: footLeft.input,
    left: PAD + 2,
    top: footerY,
  });
  const dateStr = formatDateRu(meta.updatedAt);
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

  const baseSvg = Buffer.from(
    `<svg width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg">${shapes}</svg>`
  );

  const outBuf = await sharp(baseSvg).composite(composites).png({ compressionLevel: 3 }).toBuffer();
  if (metaCardPngCache.size >= MAX_META_CARD_CACHE) {
    const oldestKey = metaCardPngCache.keys().next().value;
    if (oldestKey) metaCardPngCache.delete(oldestKey);
  }
  metaCardPngCache.set(cacheKey, outBuf);
  return outBuf;
}
