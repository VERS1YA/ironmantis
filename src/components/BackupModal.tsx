import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Database,
  Download,
  FileJson,
  Loader2,
  Upload,
  X,
} from 'lucide-react';
import {
  fetchAdminBackup,
  restoreAdminBackup,
  type AdminBackupCounts,
  type AdminBackupPayload,
  type ServerPlayerTiers,
  type ServerRosterPlayer,
} from '../lib/telegram';
import {
  MAX_META_CATEGORY_SIZE,
  MAX_POOL_CATEGORY_SIZE,
  META_CATEGORY_ORDER,
  normalizeFeaturedChampions,
  normalizeMetaMap,
  normalizePoolMap,
  type DraftPreset,
  type EventInfo,
  type FormerPlayerEntry,
  type MatchResultRecord,
  type MetaListData,
  type PlayerProfile,
  type TacticSetup,
  type TierListMap,
} from '../types';

export interface RestoredBackupData {
  roster?: ServerRosterPlayer[];
  formerPlayers?: FormerPlayerEntry[];
  playerPools: Record<string, ServerPlayerTiers>;
  matches: MatchResultRecord[];
  teamDrafts: DraftPreset[];
  scheduleEvent: EventInfo | null;
  metaList?: MetaListData | null;
  lobbies?: Record<string, unknown>;
  tactics?: TacticSetup[];
}

interface BackupModalProps {
  open: boolean;
  onClose: () => void;
  players: PlayerProfile[];
  formerPlayers?: FormerPlayerEntry[];
  matches: MatchResultRecord[];
  drafts: DraftPreset[];
  tactics?: TacticSetup[];
  event: EventInfo;
  metaList?: MetaListData | null;
  onRestored: (data: RestoredBackupData, mode: 'merge' | 'replace') => Promise<void> | void;
}

const RU_MONTHS_GEN = [
  'января',
  'февраля',
  'марта',
  'апреля',
  'мая',
  'июня',
  'июля',
  'августа',
  'сентября',
  'октября',
  'ноября',
  'декабря',
];

function formatBackupDate(iso?: string): string {
  if (!iso) return 'не указана';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'не указана';
  try {
    const parts = new Intl.DateTimeFormat('ru-RU', {
      timeZone: 'Europe/Moscow',
      day: 'numeric',
      month: 'numeric',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).formatToParts(d);
    const get = (type: string) => parts.find((p) => p.type === type)?.value || '';
    const monthIdx = Math.max(0, Math.min(11, Number(get('month')) - 1));
    return `${get('day')} ${RU_MONTHS_GEN[monthIdx]} ${get('year')}, ${get('hour')}:${get('minute')} МСК`;
  } catch {
    return d.toISOString().slice(0, 16).replace('T', ' ');
  }
}

function countChampionsInPool(pool?: Partial<TierListMap> | null): number {
  if (!pool) return 0;
  const normalized = normalizePoolMap(pool, MAX_POOL_CATEGORY_SIZE);
  return (
    normalized.confident.length +
    normalized.stable.length +
    normalized.situational.length
  );
}

function countChampionsInMeta(meta?: Partial<MetaListData> | null): number {
  if (!meta) return 0;
  const src = meta.categories && typeof meta.categories === 'object' ? meta.categories : meta;
  const normalized = normalizeMetaMap(src, MAX_META_CATEGORY_SIZE);
  return META_CATEGORY_ORDER.reduce((sum, cat) => sum + normalized[cat].length, 0);
}

function normalizeBackupMeta(raw: unknown): MetaListData | null {
  if (!isPlainRecord(raw)) return null;
  const src = isPlainRecord(raw.categories) ? raw.categories : raw;
  return {
    patch: typeof raw.patch === 'string' ? raw.patch.slice(0, 24) : '',
    categories: normalizeMetaMap(src, MAX_META_CATEGORY_SIZE),
    ...(typeof raw.updatedAt === 'string' ? { updatedAt: raw.updatedAt } : {}),
  };
}

function isPlainRecord(val: unknown): val is Record<string, unknown> {
  return Boolean(val) && typeof val === 'object' && !Array.isArray(val);
}

function sanitizeBackupTactics(raw: unknown): TacticSetup[] {
  if (!Array.isArray(raw)) return [];
  const out: TacticSetup[] = [];
  const seen = new Set<string>();
  const nowIso = new Date().toISOString();
  for (const item of raw) {
    if (out.length >= 30 || !isPlainRecord(item)) continue;
    const id = typeof item.id === 'string' ? item.id.trim().slice(0, 64) : '';
    const name = typeof item.name === 'string' ? item.name.trim().slice(0, 80) : '';
    if (!id || !name || seen.has(id) || !/^[a-zA-Z0-9_-]+$/.test(id)) continue;
    seen.add(id);
    out.push({
      id,
      name,
      draftName: typeof item.draftName === 'string' ? item.draftName.slice(0, 80) : '',
      tokens: Array.isArray(item.tokens) ? (item.tokens.slice(0, 50) as TacticSetup['tokens']) : [],
      destroyedTowers: Array.isArray(item.destroyedTowers)
        ? item.destroyedTowers.slice(0, 24).map(String)
        : [],
      notes: typeof item.notes === 'string' ? item.notes.slice(0, 400) : '',
      updatedAt:
        typeof item.updatedAt === 'string' && !Number.isNaN(new Date(item.updatedAt).getTime())
          ? item.updatedAt
          : nowIso,
    });
  }
  return out;
}

function countBackupItems(payload: AdminBackupPayload): AdminBackupCounts {
  const d = payload.data;
  const rawPools = isPlainRecord(d.playerPools)
    ? d.playerPools
    : isPlainRecord(d.playerTiers)
      ? d.playerTiers
      : null;
  return {
    roster: Array.isArray(d.roster) ? d.roster.length : 0,
    formerPlayers: Array.isArray(d.formerPlayers) ? d.formerPlayers.length : 0,
    pools: rawPools ? Object.keys(rawPools).length : 0,
    matches: isPlainRecord(d.matches) ? Object.keys(d.matches).length : 0,
    drafts: isPlainRecord(d.teamDrafts) ? Object.keys(d.teamDrafts).length : 0,
    schedule: Boolean(d.scheduleEvent && isPlainRecord(d.scheduleEvent)),
    meta: countChampionsInMeta(d.metaList as Partial<MetaListData> | null | undefined),
    lobbies: isPlainRecord(d.lobbies) ? Object.keys(d.lobbies).length : 0,
    tactics: Array.isArray(d.tactics) ? d.tactics.length : 0,
    links: isPlainRecord(d.playerLinks) ? Object.keys(d.playerLinks).length : 0,
  };
}

function parseBackupFile(raw: string): {
  ok: true;
  backup: AdminBackupPayload;
  counts: AdminBackupCounts;
} | { ok: false; message: string } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { ok: false, message: 'Файл повреждён или не является корректным JSON' };
  }
  if (!isPlainRecord(parsed)) {
    return { ok: false, message: 'Неверный формат файла бэкапа' };
  }
  if (parsed.format !== 'iron-mantis-backup' || !isPlainRecord(parsed.data)) {
    return {
      ok: false,
      message: 'Это не файл резервной копии Iron Mantis',
    };
  }
  const backup = parsed as unknown as AdminBackupPayload;
  return { ok: true, backup, counts: countBackupItems(backup) };
}

export function BackupModal({
  open,
  onClose,
  players,
  formerPlayers = [],
  matches,
  drafts,
  tactics = [],
  event,
  metaList = null,
  onRestored,
}: BackupModalProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [downloading, setDownloading] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [mode, setMode] = useState<'merge' | 'replace'>('merge');
  const [selectedFileName, setSelectedFileName] = useState<string | null>(null);
  const [parsedBackup, setParsedBackup] = useState<AdminBackupPayload | null>(null);
  const [previewCounts, setPreviewCounts] = useState<AdminBackupCounts | null>(null);
  const [statusMessage, setStatusMessage] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const liveCounts = useMemo(() => {
    const filledPools = players.filter((p) => countChampionsInPool(p.tiers) > 0).length;
    return {
      roster: players.length,
      formerPlayers: formerPlayers.length,
      pools: filledPools,
      matches: matches.length,
      drafts: drafts.length,
      tactics: tactics.length,
      meta: countChampionsInMeta(metaList),
      hasSchedule: Boolean(event?.title?.trim()),
    };
  }, [players, formerPlayers, matches, drafts, tactics, metaList, event]);

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !restoring && !downloading) onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose, restoring, downloading]);

  if (!open) return null;

  const resetFileSelection = () => {
    setSelectedFileName(null);
    setParsedBackup(null);
    setPreviewCounts(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleDownload = async () => {
    setStatusMessage(null);
    setDownloading(true);
    try {
      const res = await fetchAdminBackup();
      if (!res.ok || !res.backup) {
        setStatusMessage({
          type: 'error',
          text: res.message || 'Не удалось скачать резервную копию',
        });
        return;
      }

      const serverRoster = Array.isArray(res.backup.data.roster) ? res.backup.data.roster : [];
      const rosterById = new Map<string, ServerRosterPlayer>();
      for (const rp of serverRoster) {
        if (rp?.id) rosterById.set(rp.id, { ...rp });
      }
      for (const p of players) {
        const existing = rosterById.get(p.id);
        if (!existing) {
          rosterById.set(p.id, {
            id: p.id,
            nickname: p.nickname,
            role: p.isSub ? 'sub' : p.role,
            isSub: Boolean(p.isSub),
            ...(p.isCaptain ? { isCaptain: true } : {}),
            ...(p.bio ? { bio: p.bio } : {}),
            ...(p.joinedAt ? { joinedAt: p.joinedAt } : {}),
          });
        } else {
          if (!existing.joinedAt && p.joinedAt) existing.joinedAt = p.joinedAt;
          if (!existing.bio && p.bio) existing.bio = p.bio;
          if (!existing.isCaptain && p.isCaptain) existing.isCaptain = true;
        }
      }

      const serverPoolsRaw = isPlainRecord(res.backup.data.playerPools)
        ? res.backup.data.playerPools
        : isPlainRecord(res.backup.data.playerTiers)
          ? res.backup.data.playerTiers
          : {};
      const mergedPools: Record<string, ServerPlayerTiers> = {};
      for (const [pid, val] of Object.entries(serverPoolsRaw)) {
        if (!isPlainRecord(val)) continue;
        mergedPools[pid] = {
          ...normalizePoolMap(val, MAX_POOL_CATEGORY_SIZE),
          ...(Array.isArray(val.featured)
            ? { featured: normalizeFeaturedChampions(val.featured) }
            : {}),
          updatedAt: typeof val.updatedAt === 'string' ? val.updatedAt : new Date().toISOString(),
        };
      }
      for (const p of players) {
        const hasFeatured = Array.isArray(p.featured) && p.featured.length > 0;
        if (countChampionsInPool(p.tiers) === 0 && !hasFeatured) continue;
        const existing = mergedPools[p.id];
        if (!existing || countChampionsInPool(existing) === 0) {
          mergedPools[p.id] = {
            ...normalizePoolMap(p.tiers, MAX_POOL_CATEGORY_SIZE),
            ...(Array.isArray(p.featured)
              ? { featured: normalizeFeaturedChampions(p.featured) }
              : {}),
            updatedAt: p.updatedAt || new Date().toISOString(),
          };
        } else if (hasFeatured && (!Array.isArray(existing.featured) || existing.featured.length === 0)) {
          existing.featured = normalizeFeaturedChampions(p.featured);
        }
      }

      const formerById = new Map<string, FormerPlayerEntry>();
      for (const fp of Array.isArray(res.backup.data.formerPlayers) ? res.backup.data.formerPlayers : []) {
        if (fp?.id) {
          formerById.set(fp.id, {
            ...fp,
            role: fp.role === 'flex' ? 'sub' : fp.role,
          });
        }
      }
      for (const fp of formerPlayers) {
        if (!formerById.has(fp.id)) formerById.set(fp.id, fp);
      }

      const mergedMatches: Record<string, MatchResultRecord> = {
        ...(isPlainRecord(res.backup.data.matches) ? res.backup.data.matches : {}),
      };
      for (const m of matches) {
        if (m?.id && !mergedMatches[m.id]) {
          mergedMatches[m.id] = m;
        }
      }

      const mergedDrafts: Record<string, DraftPreset> = {
        ...(isPlainRecord(res.backup.data.teamDrafts) ? res.backup.data.teamDrafts : {}),
      };
      for (const d of drafts) {
        if (d?.id && !mergedDrafts[d.id]) {
          mergedDrafts[d.id] = d;
        }
      }

      const serverMeta = normalizeBackupMeta(res.backup.data.metaList);
      const localMeta = normalizeBackupMeta(metaList);
      const serverMetaTs = serverMeta?.updatedAt ? new Date(serverMeta.updatedAt).getTime() || 0 : 0;
      const localMetaTs = localMeta?.updatedAt ? new Date(localMeta.updatedAt).getTime() || 0 : 0;
      const localMetaHasContent =
        Boolean(localMeta) && (countChampionsInMeta(localMeta) > 0 || Boolean(localMeta?.patch));
      const mergedMeta =
        serverMeta && (!localMetaHasContent || serverMetaTs >= localMetaTs)
          ? serverMeta
          : localMetaHasContent
            ? localMeta
            : serverMeta;

      const cleanData = { ...res.backup.data };
      delete cleanData.playerTiers;
      const mergedPayload: AdminBackupPayload = {
        ...res.backup,
        data: {
          ...cleanData,
          roster: Array.from(rosterById.values()),
          formerPlayers: Array.from(formerById.values()).map((fp) => ({
            ...fp,
            role: fp.role,
          })),
          playerPools: mergedPools,
          matches: mergedMatches,
          teamDrafts: mergedDrafts,
          tactics: sanitizeBackupTactics(tactics),
          metaList: mergedMeta,
          scheduleEvent: res.backup.data.scheduleEvent || (event?.title?.trim() ? event : null),
        },
      };

      const json = JSON.stringify(mergedPayload, null, 2);
      const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const datePart = (mergedPayload.exportedAt || new Date().toISOString()).slice(0, 10);
      const link = document.createElement('a');
      link.href = url;
      link.download = `iron-mantis-backup-${datePart}.json`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);

      const counts = countBackupItems(mergedPayload);
      setStatusMessage({
        type: 'success',
        text: `Файл скачан: состав — ${counts.roster ?? 0}, бывшие — ${counts.formerPlayers ?? 0}, пулов — ${counts.pools}, мета — ${counts.meta ?? 0}, матчей — ${counts.matches}, драфтов — ${counts.drafts}, схем — ${counts.tactics ?? 0}, лобби TG — ${counts.lobbies ?? 0}, расписание — ${counts.schedule ? 'есть' : 'нет'}`,
      });
    } finally {
      setDownloading(false);
    }
  };

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    setStatusMessage(null);
    const file = e.target.files?.[0];
    if (!file) {
      resetFileSelection();
      return;
    }
    try {
      const text = await file.text();
      const validated = parseBackupFile(text);
      if (!validated.ok) {
        resetFileSelection();
        setStatusMessage({ type: 'error', text: validated.message });
        return;
      }
      setSelectedFileName(file.name);
      setParsedBackup(validated.backup);
      setPreviewCounts(validated.counts);
    } catch {
      resetFileSelection();
      setStatusMessage({ type: 'error', text: 'Не удалось прочитать выбранный файл' });
    }
  };

  const handleRestore = async () => {
    if (!parsedBackup) return;
    setStatusMessage(null);
    setRestoring(true);
    try {
      const res = await restoreAdminBackup(parsedBackup, mode);
      if (!res.ok || !res.data) {
        setStatusMessage({
          type: 'error',
          text: res.message || 'Не удалось восстановить данные из файла',
        });
        return;
      }

      const restoredTactics = Array.isArray(parsedBackup.data.tactics)
        ? sanitizeBackupTactics(parsedBackup.data.tactics)
        : undefined;
      const restoredMeta =
        Object.prototype.hasOwnProperty.call(res.data, 'metaList')
          ? res.data.metaList
          : undefined;
      await onRestored(
        {
          ...res.data,
          formerPlayers: res.data.formerPlayers?.map((fp) => ({
            ...fp,
            role: fp.role === 'flex' ? 'sub' : fp.role,
          })),
          ...(restoredMeta !== undefined ? { metaList: restoredMeta } : {}),
          ...(restoredTactics !== undefined ? { tactics: restoredTactics } : {}),
        },
        mode
      );

      const counts = res.counts || {
        roster: res.data.roster?.length || 0,
        formerPlayers: res.data.formerPlayers?.length || 0,
        pools: Object.keys(res.data.playerPools).length,
        matches: res.data.matches.length,
        drafts: res.data.teamDrafts.length,
        schedule: Boolean(res.data.scheduleEvent),
        meta: countChampionsInMeta(res.data.metaList),
        lobbies: isPlainRecord(res.data.lobbies) ? Object.keys(res.data.lobbies).length : 0,
        links: 0,
      };
      const tacticsSuffix = restoredTactics !== undefined ? `, схем — ${restoredTactics.length}` : '';
      setStatusMessage({
        type: 'success',
        text: `Восстановлено (${mode === 'replace' ? 'замена' : 'объединение'}): состав — ${counts.roster ?? (res.data.roster?.length || 0)}, бывшие — ${counts.formerPlayers ?? 0}, пулов — ${counts.pools}, мета — ${counts.meta ?? countChampionsInMeta(res.data.metaList)}, матчей — ${counts.matches}, драфтов — ${counts.drafts}${tacticsSuffix}, лобби TG — ${counts.lobbies ?? 0}, расписание — ${counts.schedule ? 'есть' : 'нет'}`,
      });
      resetFileSelection();
    } finally {
      setRestoring(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="backup-modal-title"
    >
      <div
        onClick={() => {
          if (!restoring && !downloading) onClose();
        }}
        className="absolute inset-0 bg-black/70 backdrop-blur-[2px]"
      />

      <div className="relative z-10 w-full max-w-[520px] max-h-[90vh] overflow-y-auto bg-[#131619] border border-[#262A30] rounded-[2px] shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3.5 border-b border-[#262A30] bg-[#111315]">
          <div className="flex items-center gap-2.5 min-w-0">
            <Database className="w-4 h-4 text-[#C6F02B] shrink-0" />
            <h2
              id="backup-modal-title"
              className="font-display text-sm font-bold tracking-[0.12em] uppercase text-[#ECEFF2] truncate"
            >
              Бэкап и восстановление
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={restoring || downloading}
            aria-label="Закрыть"
            className="w-8 h-8 inline-flex items-center justify-center rounded-[2px] text-[#8E95A0] hover:text-white hover:bg-[#1A1D21] disabled:opacity-40 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-4">
          {statusMessage && (
            <div
              className={`flex items-start gap-2.5 px-3 py-2.5 rounded-[2px] border text-xs leading-relaxed ${
                statusMessage.type === 'success'
                  ? 'border-[#C6F02B]/40 bg-[#C6F02B]/10 text-[#E5FA9E]'
                  : 'border-red-500/40 bg-red-950/40 text-red-200'
              }`}
            >
              {statusMessage.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 text-[#C6F02B] shrink-0 mt-0.5" />
              ) : (
                <AlertTriangle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
              )}
              <span>{statusMessage.text}</span>
            </div>
          )}

          {/* Export / Download */}
          <section className="p-3.5 bg-[#15181C] border border-[#262A30] rounded-[2px] space-y-3">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-xs font-bold uppercase tracking-[0.1em] text-[#ECEFF2]">
                  Скачать бэкап (JSON)
                </h3>
                <p className="mt-1 text-[11px] text-[#8E95A0] leading-relaxed">
                  Сохраняет состав, бывших игроков, пулы героев, мету, матчи (карты, баны, статистику, MVP и S/A), драфты, схемы карты, расписание, лобби Telegram и привязки. Ключи и сессии не включаются.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
              <div className="px-2.5 py-2 bg-[#111315] border border-[#262A30] rounded-[2px]">
                <div className="text-[10px] uppercase tracking-[0.06em] text-[#6F7782]">Состав</div>
                <div className="mt-0.5 text-sm font-bold text-[#ECEFF2] tabular-nums">
                  {liveCounts.roster}
                </div>
              </div>
              <div className="px-2.5 py-2 bg-[#111315] border border-[#262A30] rounded-[2px]">
                <div className="text-[10px] uppercase tracking-[0.06em] text-[#6F7782]">Пулы</div>
                <div className="mt-0.5 text-sm font-bold text-[#ECEFF2] tabular-nums">
                  {liveCounts.pools}
                </div>
              </div>
              <div className="px-2.5 py-2 bg-[#111315] border border-[#262A30] rounded-[2px]">
                <div className="text-[10px] uppercase tracking-[0.06em] text-[#6F7782]">Мета</div>
                <div className="mt-0.5 text-sm font-bold text-[#ECEFF2] tabular-nums">
                  {liveCounts.meta}
                </div>
              </div>
              <div className="px-2.5 py-2 bg-[#111315] border border-[#262A30] rounded-[2px]">
                <div className="text-[10px] uppercase tracking-[0.06em] text-[#6F7782]">Матчи</div>
                <div className="mt-0.5 text-sm font-bold text-[#ECEFF2] tabular-nums">
                  {liveCounts.matches}
                </div>
              </div>
              <div className="px-2.5 py-2 bg-[#111315] border border-[#262A30] rounded-[2px]">
                <div className="text-[10px] uppercase tracking-[0.06em] text-[#6F7782]">Драфты</div>
                <div className="mt-0.5 text-sm font-bold text-[#ECEFF2] tabular-nums">
                  {liveCounts.drafts}
                </div>
              </div>
              <div className="px-2.5 py-2 bg-[#111315] border border-[#262A30] rounded-[2px]">
                <div className="text-[10px] uppercase tracking-[0.06em] text-[#6F7782]">Схемы</div>
                <div className="mt-0.5 text-sm font-bold text-[#ECEFF2] tabular-nums">
                  {liveCounts.tactics}
                </div>
              </div>
              <div className="px-2.5 py-2 bg-[#111315] border border-[#262A30] rounded-[2px]">
                <div className="text-[10px] uppercase tracking-[0.06em] text-[#6F7782]">План</div>
                <div className="mt-0.5 text-sm font-bold text-[#ECEFF2]">
                  {liveCounts.hasSchedule ? 'Есть' : 'Нет'}
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={handleDownload}
              disabled={downloading || restoring}
              className="w-full h-9 inline-flex items-center justify-center gap-2 text-xs font-bold uppercase tracking-[0.08em] text-[#111315] bg-[#C6F02B] hover:bg-[#D4F750] disabled:opacity-50 rounded-[2px] transition-colors"
            >
              {downloading ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Download className="w-4 h-4" />
              )}
              <span>{downloading ? 'Подготовка файла…' : 'Скачать JSON'}</span>
            </button>
          </section>

          {/* Import / Restore */}
          <section className="p-3.5 bg-[#15181C] border border-[#262A30] rounded-[2px] space-y-3">
            <div>
              <h3 className="text-xs font-bold uppercase tracking-[0.1em] text-[#ECEFF2]">
                Восстановить из файла
              </h3>
              <p className="mt-1 text-[11px] text-[#8E95A0] leading-relaxed">
                Загрузите ранее скачанный файл <span className="font-mono text-[#CFD4DC]">.json</span>, проверьте содержимое и выберите режим восстановления.
              </p>
            </div>

            <input
              ref={fileInputRef}
              type="file"
              accept=".json,application/json"
              onChange={handleFileChange}
              className="hidden"
            />

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={restoring || downloading}
                className="flex-1 h-9 inline-flex items-center justify-center gap-2 text-xs font-semibold text-[#ECEFF2] bg-[#1A1D21] border border-[#323740] hover:border-[#4A525E] hover:bg-[#22262C] disabled:opacity-50 rounded-[2px] transition-colors"
              >
                <Upload className="w-4 h-4 text-[#C6F02B]" />
                <span>{selectedFileName ? 'Выбрать другой файл' : 'Выбрать файл JSON'}</span>
              </button>
              {selectedFileName && (
                <button
                  type="button"
                  onClick={resetFileSelection}
                  disabled={restoring}
                  aria-label="Сбросить выбранный файл"
                  className="h-9 w-9 inline-flex items-center justify-center text-[#8E95A0] bg-[#111315] border border-[#262A30] hover:text-white hover:border-[#4A525E] rounded-[2px] transition-colors"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            {parsedBackup && previewCounts && (
              <div className="space-y-3 pt-1">
                <div className="p-3 bg-[#111315] border border-[#262A30] rounded-[2px] space-y-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <FileJson className="w-4 h-4 text-[#C6F02B] shrink-0" />
                    <span className="text-xs font-mono text-[#ECEFF2] truncate">
                      {selectedFileName}
                    </span>
                  </div>
                  <div className="text-[11px] text-[#8E95A0]">
                    Создан:{' '}
                    <span className="text-[#CFD4DC] tabular-nums">
                      {formatBackupDate(parsedBackup.exportedAt)}
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-1.5 pt-1">
                    <div className="px-2 py-1.5 bg-[#15181C] border border-[#262A30] rounded-[2px]">
                      <div className="text-[9px] uppercase text-[#6F7782]">Состав</div>
                      <div className="text-xs font-bold text-[#ECEFF2] tabular-nums">
                        {previewCounts.roster ?? 0}
                      </div>
                    </div>
                    <div className="px-2 py-1.5 bg-[#15181C] border border-[#262A30] rounded-[2px]">
                      <div className="text-[9px] uppercase text-[#6F7782]">Бывшие</div>
                      <div className="text-xs font-bold text-[#ECEFF2] tabular-nums">
                        {previewCounts.formerPlayers ?? 0}
                      </div>
                    </div>
                    <div className="px-2 py-1.5 bg-[#15181C] border border-[#262A30] rounded-[2px]">
                      <div className="text-[9px] uppercase text-[#6F7782]">Пулы</div>
                      <div className="text-xs font-bold text-[#ECEFF2] tabular-nums">
                        {previewCounts.pools}
                      </div>
                    </div>
                    <div className="px-2 py-1.5 bg-[#15181C] border border-[#262A30] rounded-[2px]">
                      <div className="text-[9px] uppercase text-[#6F7782]">Мета</div>
                      <div className="text-xs font-bold text-[#ECEFF2] tabular-nums">
                        {previewCounts.meta ?? 0}
                      </div>
                    </div>
                    <div className="px-2 py-1.5 bg-[#15181C] border border-[#262A30] rounded-[2px]">
                      <div className="text-[9px] uppercase text-[#6F7782]">Матчи</div>
                      <div className="text-xs font-bold text-[#ECEFF2] tabular-nums">
                        {previewCounts.matches}
                      </div>
                    </div>
                    <div className="px-2 py-1.5 bg-[#15181C] border border-[#262A30] rounded-[2px]">
                      <div className="text-[9px] uppercase text-[#6F7782]">Драфты</div>
                      <div className="text-xs font-bold text-[#ECEFF2] tabular-nums">
                        {previewCounts.drafts}
                      </div>
                    </div>
                    <div className="px-2 py-1.5 bg-[#15181C] border border-[#262A30] rounded-[2px]">
                      <div className="text-[9px] uppercase text-[#6F7782]">Схемы</div>
                      <div className="text-xs font-bold text-[#ECEFF2] tabular-nums">
                        {previewCounts.tactics ?? 0}
                      </div>
                    </div>
                    <div className="px-2 py-1.5 bg-[#15181C] border border-[#262A30] rounded-[2px]">
                      <div className="text-[9px] uppercase text-[#6F7782]">Лобби TG</div>
                      <div className="text-xs font-bold text-[#ECEFF2] tabular-nums">
                        {previewCounts.lobbies ?? 0}
                      </div>
                    </div>
                    <div className="px-2 py-1.5 bg-[#15181C] border border-[#262A30] rounded-[2px]">
                      <div className="text-[9px] uppercase text-[#6F7782]">План / Связи</div>
                      <div className="text-xs font-bold text-[#ECEFF2] tabular-nums">
                        {previewCounts.schedule ? 'Есть' : 'Нет'} / {previewCounts.links}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Mode selector */}
                <div className="space-y-2">
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => setMode('merge')}
                      disabled={restoring}
                      className={`h-8 text-[11px] font-bold uppercase tracking-[0.06em] rounded-[2px] border transition-colors ${
                        mode === 'merge'
                          ? 'bg-[#C6F02B]/15 border-[#C6F02B] text-[#C6F02B]'
                          : 'bg-[#111315] border-[#262A30] text-[#8E95A0] hover:text-[#ECEFF2]'
                      }`}
                    >
                      Объединить
                    </button>
                    <button
                      type="button"
                      onClick={() => setMode('replace')}
                      disabled={restoring}
                      className={`h-8 text-[11px] font-bold uppercase tracking-[0.06em] rounded-[2px] border transition-colors ${
                        mode === 'replace'
                          ? 'bg-amber-500/15 border-amber-400 text-amber-300'
                          : 'bg-[#111315] border-[#262A30] text-[#8E95A0] hover:text-[#ECEFF2]'
                      }`}
                    >
                      Заменить
                    </button>
                  </div>
                  <p
                    className={`text-[11px] leading-relaxed ${
                      mode === 'replace' ? 'text-amber-200/90' : 'text-[#8E95A0]'
                    }`}
                  >
                    {mode === 'merge'
                      ? 'Сохранит текущие записи и добавит недостающие или более свежие данные из файла.'
                      : 'Полностью заменит состав (если есть в файле), пулы героев, матчи, драфты и расписание содержимым файла. Привязки и подписчики сохранятся, если их нет в файле.'}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={handleRestore}
                  disabled={restoring || downloading}
                  className={`w-full h-9 inline-flex items-center justify-center gap-2 text-xs font-bold uppercase tracking-[0.08em] rounded-[2px] disabled:opacity-50 transition-colors ${
                    mode === 'replace'
                      ? 'bg-amber-400 hover:bg-amber-300 text-[#111315]'
                      : 'bg-[#ECEFF2] hover:bg-white text-[#111315]'
                  }`}
                >
                  {restoring ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Upload className="w-4 h-4" />
                  )}
                  <span>
                    {restoring
                      ? 'Восстановление…'
                      : mode === 'replace'
                        ? 'Заменить данные'
                        : 'Восстановить (объединить)'}
                  </span>
                </button>
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
