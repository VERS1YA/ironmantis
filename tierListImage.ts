import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp, { type OverlayOptions } from 'sharp';
import { CHAMPIONS } from './src/data/champions.ts';
import type { Champion, TierKey, TierListMap } from './src/types.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PUBLIC_DIR = path.resolve(__dirname, 'public');
const FONT_BOLD = path.resolve(__dirname, 'server-assets/fonts/LiberationSans-Bold.ttf');
const FONT_REGULAR = path.resolve(__dirname, 'server-assets/fonts/LiberationSans-Regular.ttf');
const PENGU_PATH = path.join(PUBLIC_DIR, 'assets/aistudio/pengu_cutout.png');

const CHAMP_BY_ID = new Map<string, Champion>(CHAMPIONS.map((c) => [c.id, c]));

const TIER_ORDER: TierKey[] = ['S', 'A', 'B', 'C', 'D'];

const TIER_STYLE: Record<TierKey, { color: string; bg: string; border: string }> = {
  S: { color: '#FB923C', bg: 'rgba(249, 115, 22, 0.20)', border: 'rgba(249, 115, 22, 0.42)' },
  A: { color: '#FDE047', bg: 'rgba(234, 179, 8, 0.19)', border: 'rgba(234, 179, 8, 0.40)' },
  B: { color: '#4ADE80', bg: 'rgba(34, 197, 94, 0.19)', border: 'rgba(34, 197, 94, 0.40)' },
  C: { color: '#60A5FA', bg: 'rgba(59, 130, 246, 0.19)', border: 'rgba(59, 130, 246, 0.40)' },
  D: { color: '#F87171', bg: 'rgba(239, 68, 68, 0.19)', border: 'rgba(239, 68, 68, 0.40)' },
};

const PLAYER_GRADIENT: Record<string, [string, string]> = {
  vers1ya: ['#34D399', '#065F46'],
  vhn: ['#38BDF8', '#1E3A8A'],
  utakejgigotroll: ['#2DD4BF', '#115E59'],
  levimtvshow: ['#C084FC', '#4C1D95'],
  skadi: ['#FB923C', '#7C2D12'],
  turbopudge2007: ['#FDE047', '#78350F'],
  brasl: ['#FB7185', '#881337'],
};

const ROLE_TEXT: Record<string, string> = {
  top: 'TOP',
  jungle: 'JUNGLE',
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

function truncateLabel(name: string, maxLen = 11): string {
  if (name.length <= maxLen) return name;
  return name.slice(0, maxLen - 1).trimEnd() + '…';
}

function formatDateRu(iso?: string): string {
  const d = iso ? new Date(iso) : new Date();
  if (Number.isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat('ru-RU', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(d);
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
  const safe = escapePango(options.text);
  const markup = `<span foreground="${options.color}">${safe}</span>`;
  // sharp renders text at 72 dpi by default so pt ~= px (1.333 scale with font="Sans X")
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
  radius: number
): Promise<Buffer> {
  const mask = roundedMaskSvg(size, radius);
  if (champ?.avatar) {
    const cleanRel = champ.avatar.replace(/^\/+/, '');
    const fullPath = path.resolve(PUBLIC_DIR, cleanRel);
    if (fullPath.startsWith(PUBLIC_DIR) && fs.existsSync(fullPath)) {
      try {
        return await sharp(fullPath)
          .resize(size, size, { fit: 'cover', position: 'center' })
          .ensureAlpha()
          .composite([{ input: mask, blend: 'dest-in' }])
          .png()
          .toBuffer();
      } catch {
        // fallback below
      }
    }
  }

  const bgColor = champ?.color || '#334155';
  const shortTxt = champ?.short || champId.slice(0, 2).toUpperCase();
  const base = await sharp(
    Buffer.from(
      `<svg width="${size}" height="${size}" xmlns="http://www.w3.org/2000/svg"><rect width="${size}" height="${size}" rx="${radius}" ry="${radius}" fill="${bgColor}"/></svg>`
    )
  )
    .png()
    .toBuffer();
  const label = await renderTextImage({
    text: shortTxt,
    color: '#FFFFFF',
    bold: true,
    fontSizePx: Math.round(size * 0.34),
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

async function buildPlayerAvatar(playerId: string, size: number): Promise<Buffer> {
  const radius = 20;
  const [c1, c2] = PLAYER_GRADIENT[playerId.toLowerCase()] || ['#34D399', '#065F46'];
  const bgSvg = Buffer.from(
    `<svg width="${size}" height="${size}" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="${c1}"/>
          <stop offset="100%" stop-color="${c2}"/>
        </linearGradient>
      </defs>
      <rect width="${size}" height="${size}" rx="${radius}" ry="${radius}" fill="url(#g)"/>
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
      return await sharp(bgBuf)
        .composite([
          { input: pengu, blend: 'over' },
          { input: mask, blend: 'dest-in' },
        ])
        .png()
        .toBuffer();
    } catch {
      // return gradient fallback
    }
  }
  return bgBuf;
}

export interface TierListCardInput {
  playerId: string;
  nickname: string;
  role: string;
  isSub?: boolean;
  tiers: TierListMap;
  updatedAt?: string;
}

export async function renderTierListPng(input: TierListCardInput): Promise<Buffer> {
  const W = 1080;
  const PAD = 36;
  const INNER_W = W - PAD * 2; // 1008
  const HEADER_H = 124;
  const GAP_AFTER_HEADER = 20;
  const BADGE_W = 88;
  const ROW_PAD_X = 18;
  const ROW_PAD_Y = 16;
  const COLS = 8;
  const TILE_W = 102;
  const TILE_GAP = 10;
  const PORTRAIT_SZ = 82;
  const TILE_H = 108;
  const TIER_GAP = 10;
  const FOOTER_H = 54;

  const rowLayouts = TIER_ORDER.map((tier) => {
    const ids = input.tiers[tier] || [];
    const lines = Math.max(1, Math.ceil(ids.length / COLS));
    const rowH = Math.max(118, ROW_PAD_Y * 2 + lines * TILE_H + (lines - 1) * TILE_GAP);
    return { tier, ids, lines, rowH };
  });

  const tiersTotalH =
    rowLayouts.reduce((sum, r) => sum + r.rowH, 0) + TIER_GAP * (rowLayouts.length - 1);
  const H = PAD + HEADER_H + GAP_AFTER_HEADER + tiersTotalH + FOOTER_H + 16;

  // Background shapes SVG (no text — all text rendered via sharp + bundled Liberation Sans TTF)
  let shapes = `
    <rect x="0" y="0" width="${W}" height="${H}" fill="#0B0E11"/>
    <defs>
      <radialGradient id="glow" cx="12%" cy="0%" r="55%">
        <stop offset="0%" stop-color="#22C55E" stop-opacity="0.14"/>
        <stop offset="100%" stop-color="#0B0E11" stop-opacity="0"/>
      </radialGradient>
    </defs>
    <rect x="0" y="0" width="${W}" height="${Math.min(H, 420)}" fill="url(#glow)"/>
    <rect x="${PAD}" y="${PAD}" width="${INNER_W}" height="${HEADER_H}" rx="20" fill="#12161B"/>
    <rect x="${PAD}" y="${PAD}" width="${INNER_W}" height="${HEADER_H}" rx="20" fill="none" stroke="rgba(255,255,255,0.06)" stroke-width="1"/>
  `;

  let curY = PAD + HEADER_H + GAP_AFTER_HEADER;
  const rowTopYs: number[] = [];
  for (const rl of rowLayouts) {
    const st = TIER_STYLE[rl.tier];
    rowTopYs.push(curY);
    shapes += `
      <rect x="${PAD}" y="${curY}" width="${INNER_W}" height="${rl.rowH}" rx="16" fill="#0F1419"/>
      <rect x="${PAD}" y="${curY}" width="${BADGE_W}" height="${rl.rowH}" rx="16" fill="${st.bg}"/>
      <rect x="${PAD + BADGE_W - 16}" y="${curY}" width="16" height="${rl.rowH}" fill="${st.bg}"/>
      <rect x="${PAD}" y="${curY}" width="${INNER_W}" height="${rl.rowH}" rx="16" fill="none" stroke="rgba(255,255,255,0.05)" stroke-width="1"/>
    `;
    curY += rl.rowH + TIER_GAP;
  }

  const baseSvg = Buffer.from(
    `<svg width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg">${shapes}</svg>`
  );

  const composites: OverlayOptions[] = [];

  // Header avatar
  const avatarSize = 86;
  const avatarBuf = await buildPlayerAvatar(input.playerId, avatarSize);
  composites.push({
    input: avatarBuf,
    left: PAD + 22,
    top: PAD + Math.round((HEADER_H - avatarSize) / 2),
  });

  // Header texts
  const nickImg = await renderTextImage({
    text: input.nickname,
    color: '#FFFFFF',
    bold: true,
    fontSizePx: 42,
  });
  const roleShort = ROLE_TEXT[input.role] || input.role.toUpperCase();
  const roleText = input.isSub && roleShort !== 'SUB' ? `SUB · ${roleShort}` : roleShort;
  const roleImg = await renderTextImage({
    text: `${roleText}  ·  ТИРЛИСТ`,
    color: '#22C55E',
    bold: true,
    fontSizePx: 16,
  });
  const textStartX = PAD + 22 + avatarSize + 24;
  composites.push(
    { input: nickImg.input, left: textStartX, top: PAD + 25 },
    { input: roleImg.input, left: textStartX, top: PAD + 79 }
  );

  const totalCount = TIER_ORDER.reduce((sum, t) => sum + (input.tiers[t]?.length || 0), 0);
  const brandImg = await renderTextImage({
    text: 'IRON MANTIS',
    color: '#83909E',
    bold: true,
    fontSizePx: 18,
  });
  const countImg = await renderTextImage({
    text: `${totalCount} героев`,
    color: '#E6EAEF',
    bold: false,
    fontSizePx: 16,
  });
  composites.push(
    { input: brandImg.input, left: PAD + INNER_W - 24 - brandImg.width, top: PAD + 36 },
    { input: countImg.input, left: PAD + INNER_W - 24 - countImg.width, top: PAD + 68 }
  );

  // Render tier badges + champion portrait tiles
  for (let rIdx = 0; rIdx < rowLayouts.length; rIdx += 1) {
    const rl = rowLayouts[rIdx];
    const rowY = rowTopYs[rIdx];
    const st = TIER_STYLE[rl.tier];

    const tierLetter = await renderTextImage({
      text: rl.tier,
      color: st.color,
      bold: true,
      fontSizePx: 44,
    });
    const tierCount = await renderTextImage({
      text: String(rl.ids.length),
      color: '#9AA5B1',
      bold: false,
      fontSizePx: 15,
    });
    const centerBadgeY = rowY + Math.round(rl.rowH / 2);
    composites.push(
      {
        input: tierLetter.input,
        left: PAD + Math.round((BADGE_W - tierLetter.width) / 2),
        top: centerBadgeY - 30,
      },
      {
        input: tierCount.input,
        left: PAD + Math.round((BADGE_W - tierCount.width) / 2),
        top: centerBadgeY + 18,
      }
    );

    const gridStartX = PAD + BADGE_W + ROW_PAD_X;
    if (rl.ids.length === 0) {
      const emptyImg = await renderTextImage({
        text: '—',
        color: '#52606D',
        bold: false,
        fontSizePx: 26,
      });
      composites.push({
        input: emptyImg.input,
        left: gridStartX + 12,
        top: rowY + Math.round((rl.rowH - emptyImg.height) / 2),
      });
      continue;
    }

    for (let i = 0; i < rl.ids.length; i += 1) {
      const champId = rl.ids[i];
      const champ = CHAMP_BY_ID.get(champId);
      const col = i % COLS;
      const line = Math.floor(i / COLS);
      const tileX = gridStartX + col * (TILE_W + TILE_GAP);
      const tileY = rowY + ROW_PAD_Y + line * (TILE_H + TILE_GAP);

      const portraitBuf = await buildChampionPortrait(champ, champId, PORTRAIT_SZ, 14);
      const portraitX = tileX + Math.round((TILE_W - PORTRAIT_SZ) / 2);
      composites.push({
        input: portraitBuf,
        left: portraitX,
        top: tileY,
      });

      const labelText = truncateLabel(champ?.name || champId, 11);
      const nameImg = await renderTextImage({
        text: labelText,
        color: '#E6EAEF',
        bold: false,
        fontSizePx: 14,
      });
      composites.push({
        input: nameImg.input,
        left: tileX + Math.round((TILE_W - nameImg.width) / 2),
        top: tileY + PORTRAIT_SZ + 6,
      });
    }
  }

  // Footer
  const footerY = H - FOOTER_H + 6;
  const footLeft = await renderTextImage({
    text: 'Iron Mantis  ·  Wild Rift',
    color: '#6B7685',
    bold: false,
    fontSizePx: 15,
  });
  const dateStr = formatDateRu(input.updatedAt);
  const footRight = await renderTextImage({
    text: dateStr ? `Обновлено: ${dateStr}` : '',
    color: '#6B7685',
    bold: false,
    fontSizePx: 15,
  });
  composites.push({
    input: footLeft.input,
    left: PAD + 6,
    top: footerY,
  });
  if (dateStr) {
    composites.push({
      input: footRight.input,
      left: PAD + INNER_W - 6 - footRight.width,
      top: footerY,
    });
  }

  return sharp(baseSvg).composite(composites).png({ compressionLevel: 7 }).toBuffer();
}
