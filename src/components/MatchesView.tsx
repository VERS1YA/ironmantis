import { useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Edit3,
  Plus,
  Trash2,
  Trophy,
  X,
} from 'lucide-react';
import { CHAMPIONS, getChampion } from '../data/champions';
import type {
  MatchGrade,
  MatchMedal,
  MatchResultRecord,
  PlayerMatchStat,
  PlayerProfile,
} from '../types';
import { ROLE_SHORT } from '../types';
import { ChampionBadge } from './ChampionBadge';
import { PlayerAvatar } from './PlayerAvatar';
import { RoleIcon } from './RoleIcon';

interface MatchesViewProps {
  matches: MatchResultRecord[];
  players: PlayerProfile[];
  isAdmin: boolean;
  onSaveMatch: (match: MatchResultRecord) => Promise<{ ok: boolean; message?: string }>;
  onDeleteMatch: (id: string) => Promise<{ ok: boolean; message?: string }>;
  onOpenPlayer: (id: string) => void;
}

function toLocalDatetimeInput(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const offset = d.getTimezoneOffset() * 60000;
  return new Date(d.getTime() - offset).toISOString().slice(0, 16);
}

function formatMatchDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return new Intl.DateTimeFormat('ru-RU', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(d);
}

function createEmptyStatRow(playerId: string): PlayerMatchStat {
  return {
    playerId,
    championId: '',
    kills: 0,
    deaths: 0,
    assists: 0,
    medal: 'none',
    grade: 'none',
    goldPerMin: 0,
    damagePerMin: 0,
    damageTakenPerMin: 0,
    turretDamage: 0,
  };
}

function createBlankMatch(players: PlayerProfile[]): MatchResultRecord {
  const starters = players.filter((p) => !p.isSub).slice(0, 5);
  const now = new Date().toISOString();
  return {
    id: `m_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    title: '',
    opponent: '',
    tournament: '',
    playedAt: now,
    format: 'BO3',
    result: 'win',
    score: '2:0',
    notes: '',
    playerStats: starters.map((p) => createEmptyStatRow(p.id)),
    createdAt: now,
    updatedAt: now,
  };
}

function fmtNum(n: number): string {
  return Math.round(n || 0).toLocaleString('ru-RU').replace(/\u00a0/g, ' ');
}

export function MatchesView({
  matches,
  players,
  isAdmin,
  onSaveMatch,
  onDeleteMatch,
  onOpenPlayer,
}: MatchesViewProps) {
  const [expandedId, setExpandedId] = useState<string | null>(matches[0]?.id || null);
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState<MatchResultRecord>(() => createBlankMatch(players));
  const [saving, setSaving] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);

  const playerMap = useMemo(
    () => Object.fromEntries(players.map((p) => [p.id, p])),
    [players]
  );

  const winsCount = useMemo(() => matches.filter((m) => m.result === 'win').length, [matches]);
  const lossesCount = matches.length - winsCount;

  const openCreate = () => {
    if (!isAdmin) return;
    setErrorText(null);
    setForm(createBlankMatch(players));
    setModalOpen(true);
  };

  const openEdit = (match: MatchResultRecord) => {
    if (!isAdmin) return;
    setErrorText(null);
    setForm({
      ...match,
      playerStats: match.playerStats.map((s) => ({ ...s })),
    });
    setModalOpen(true);
  };

  const togglePlayerInMatch = (playerId: string) => {
    setForm((prev) => {
      const exists = prev.playerStats.some((s) => s.playerId === playerId);
      if (exists) {
        return {
          ...prev,
          playerStats: prev.playerStats.filter((s) => s.playerId !== playerId),
        };
      }
      return {
        ...prev,
        playerStats: [...prev.playerStats, createEmptyStatRow(playerId)],
      };
    });
  };

  const updateStatRow = (playerId: string, patch: Partial<PlayerMatchStat>) => {
    setForm((prev) => ({
      ...prev,
      playerStats: prev.playerStats.map((s) =>
        s.playerId === playerId ? { ...s, ...patch } : s
      ),
    }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin || saving) return;
    if (!form.opponent.trim()) {
      setErrorText('Укажите соперника');
      return;
    }
    setSaving(true);
    setErrorText(null);
    const payload: MatchResultRecord = {
      ...form,
      title: form.title.trim() || `Iron Mantis vs ${form.opponent.trim()}`,
      opponent: form.opponent.trim(),
      tournament: (form.tournament || '').trim(),
      score: form.score.trim() || (form.result === 'win' ? '1:0' : '0:1'),
      notes: (form.notes || '').trim(),
      updatedAt: new Date().toISOString(),
    };
    const res = await onSaveMatch(payload);
    setSaving(false);
    if (!res.ok) {
      setErrorText(res.message || 'Не удалось сохранить матч');
      return;
    }
    setExpandedId(payload.id);
    setModalOpen(false);
  };

  const handleDelete = async (id: string) => {
    if (!isAdmin) return;
    const res = await onDeleteMatch(id);
    if (res.ok && expandedId === id) {
      setExpandedId(null);
    }
  };

  return (
    <div className="space-y-5 sm:space-y-7">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-1">
        <div className="inline-flex items-center gap-2.5">
          <Trophy className="w-5 h-5 text-[#22C55E]" />
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-wide text-white">
            Матчи
          </h1>
          {matches.length > 0 && (
            <span className="ml-1 text-xs font-mono tabular-nums text-[#9AA5B1]">
              <span className="text-[#4ADE80]">{winsCount}W</span>
              <span className="mx-1 text-white/20">/</span>
              <span className="text-red-400">{lossesCount}L</span>
            </span>
          )}
        </div>

        {isAdmin && (
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#16A34A] hover:bg-[#15803D] rounded-lg transition-colors"
          >
            <Plus className="w-4 h-4" />
            <span>Добавить матч</span>
          </button>
        )}
      </div>

      {/* Matches List */}
      {matches.length === 0 ? (
        <div className="bg-[#12161B] rounded-2xl px-5 py-12 text-center space-y-2">
          <Trophy className="w-8 h-8 text-[#525D6A] mx-auto" />
          <div className="text-sm font-medium text-[#C4CCD4]">
            Результаты матчей пока не добавлены
          </div>
          {isAdmin && (
            <div className="text-xs text-[#7A8694]">
              Нажмите «Добавить матч», чтобы внести счёт и статистику — профили игроков обновятся автоматически.
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {matches.map((match) => {
            const isWin = match.result === 'win';
            const expanded = expandedId === match.id;
            return (
              <section key={match.id} className="bg-[#12161B] rounded-2xl overflow-hidden">
                <div className="p-4 sm:p-5 flex items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => setExpandedId(expanded ? null : match.id)}
                    className="flex-1 min-w-0 flex items-center gap-3 sm:gap-4 text-left"
                  >
                    <div
                      className={`w-12 sm:w-14 h-12 sm:h-14 rounded-xl flex flex-col items-center justify-center shrink-0 font-mono ${
                        isWin
                          ? 'bg-[#16A34A]/18 text-[#4ADE80]'
                          : 'bg-red-500/15 text-red-400'
                      }`}
                    >
                      <span className="text-base sm:text-lg font-bold leading-none tabular-nums">
                        {match.score}
                      </span>
                      <span className="text-[9px] uppercase tracking-wider mt-1">
                        {isWin ? 'WIN' : 'LOSS'}
                      </span>
                    </div>

                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        <h2 className="font-display text-lg sm:text-xl font-semibold text-white tracking-wide truncate">
                          Iron Mantis vs {match.opponent}
                        </h2>
                        <span className="text-[11px] font-mono text-[#7A8694]">
                          {match.format}
                        </span>
                      </div>
                      <div className="text-xs text-[#9AA5B1] flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
                        <span>{formatMatchDate(match.playedAt)}</span>
                        {match.tournament && (
                          <>
                            <span className="text-white/20">·</span>
                            <span className="truncate">{match.tournament}</span>
                          </>
                        )}
                      </div>
                    </div>

                    <span className="w-8 h-8 inline-flex items-center justify-center rounded-lg text-[#7A8694] shrink-0">
                      {expanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                    </span>
                  </button>

                  {isAdmin && (
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => openEdit(match)}
                        aria-label="Редактировать матч"
                        className="w-8 h-8 inline-flex items-center justify-center rounded-lg bg-white/6 hover:bg-white/12 text-[#C4CCD4] hover:text-white"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDelete(match.id)}
                        aria-label="Удалить матч"
                        className="w-8 h-8 inline-flex items-center justify-center rounded-lg bg-white/6 hover:bg-red-500/20 text-[#9AA5B1] hover:text-red-400"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>

                {expanded && (
                  <div className="px-3 sm:px-5 pb-4 sm:pb-5 pt-1 border-t border-white/6 space-y-3">
                    {match.notes && (
                      <p className="text-xs text-[#C4CCD4] leading-relaxed pt-2">
                        {match.notes}
                      </p>
                    )}

                    {match.playerStats.length === 0 ? (
                      <div className="py-4 text-xs text-[#7A8694] text-center">
                        Статистика игроков для этого матча не заполнена
                      </div>
                    ) : (
                      <div className="overflow-x-auto -mx-1 px-1">
                        <table className="w-full text-left border-collapse min-w-[680px]">
                          <thead>
                            <tr className="text-[10px] uppercase tracking-wider text-[#7A8694] border-b border-white/6">
                              <th className="py-2 pr-3 font-medium">Игрок</th>
                              <th className="py-2 px-2 font-medium text-center">Оценка</th>
                              <th className="py-2 px-2 font-medium text-right">K / D / A</th>
                              <th className="py-2 px-2 font-medium text-right">KDA</th>
                              <th className="py-2 px-2 font-medium text-right">Золото/мин</th>
                              <th className="py-2 px-2 font-medium text-right">Урон/мин</th>
                              <th className="py-2 px-2 font-medium text-right">Принял/мин</th>
                              <th className="py-2 pl-2 font-medium text-right">Башни</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-white/[0.04] text-xs">
                            {match.playerStats.map((st) => {
                              const pl = playerMap[st.playerId];
                              const champ = st.championId ? getChampion(st.championId) : undefined;
                              const kdaVal = (st.kills + st.assists) / Math.max(1, st.deaths);
                              return (
                                <tr key={st.playerId} className="hover:bg-white/[0.02]">
                                  <td className="py-2.5 pr-3">
                                    <button
                                      type="button"
                                      onClick={() => onOpenPlayer(st.playerId)}
                                      className="inline-flex items-center gap-2.5 text-left hover:text-[#4ADE80] transition-colors"
                                    >
                                      {champ ? (
                                        <ChampionBadge champion={champ} size="xs" />
                                      ) : (
                                        <PlayerAvatar
                                          playerId={st.playerId}
                                          nickname={pl?.nickname || st.playerId}
                                          isCaptain={pl?.isCaptain}
                                          className="w-7 h-7 rounded-md"
                                          crownClassName="w-3 h-3 p-[1.5px]"
                                        />
                                      )}
                                      <div className="min-w-0">
                                        <div className="font-medium text-white truncate max-w-[160px]">
                                          {pl?.nickname || st.playerId}
                                        </div>
                                        <div className="text-[10px] font-mono text-[#7A8694] inline-flex items-center gap-1">
                                          {pl && (
                                            <RoleIcon
                                              role={pl.role}
                                              className="w-3 h-3 text-[#22C55E]"
                                            />
                                          )}
                                          <span>
                                            {pl
                                              ? pl.role === 'sub'
                                                ? 'SUB'
                                                : ROLE_SHORT[pl.role]
                                              : ''}
                                            {champ ? ` · ${champ.name}` : ''}
                                          </span>
                                        </div>
                                      </div>
                                    </button>
                                  </td>
                                  <td className="py-2.5 px-2 text-center font-mono whitespace-nowrap">
                                    {st.medal !== 'none' && (
                                      <span
                                        className={`inline-block mr-1 px-1.5 py-0.5 rounded text-[10px] font-bold ${
                                          st.medal === 'MVP'
                                            ? 'bg-amber-500/20 text-amber-300'
                                            : 'bg-sky-500/20 text-sky-300'
                                        }`}
                                      >
                                        {st.medal}
                                      </span>
                                    )}
                                    {st.grade !== 'none' && (
                                      <span
                                        className={`inline-block px-1.5 py-0.5 rounded text-[10px] font-bold ${
                                          st.grade === 'S'
                                            ? 'bg-orange-500/20 text-orange-300'
                                            : 'bg-yellow-500/20 text-yellow-200'
                                        }`}
                                      >
                                        {st.grade}
                                      </span>
                                    )}
                                    {st.medal === 'none' && st.grade === 'none' && (
                                      <span className="text-[#525D6A]">—</span>
                                    )}
                                  </td>
                                  <td className="py-2.5 px-2 text-right font-mono tabular-nums text-[#E6EAEF]">
                                    {st.kills}/{st.deaths}/{st.assists}
                                  </td>
                                  <td className="py-2.5 px-2 text-right font-mono tabular-nums text-[#4ADE80]">
                                    {kdaVal.toFixed(2)}
                                  </td>
                                  <td className="py-2.5 px-2 text-right font-mono tabular-nums text-amber-200">
                                    {fmtNum(st.goldPerMin)}
                                  </td>
                                  <td className="py-2.5 px-2 text-right font-mono tabular-nums text-[#E6EAEF]">
                                    {fmtNum(st.damagePerMin)}
                                  </td>
                                  <td className="py-2.5 px-2 text-right font-mono tabular-nums text-[#C4CCD4]">
                                    {fmtNum(st.damageTakenPerMin)}
                                  </td>
                                  <td className="py-2.5 pl-2 text-right font-mono tabular-nums text-[#C4CCD4]">
                                    {fmtNum(st.turretDamage)}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                )}
              </section>
            );
          })}
        </div>
      )}

      {/* Admin Add/Edit Match Modal */}
      {isAdmin && modalOpen && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 bg-black/80 backdrop-blur-[2px]">
          <form
            onSubmit={(e) => void handleSubmit(e)}
            className="w-full max-w-4xl bg-[#12161B] rounded-t-2xl sm:rounded-2xl flex flex-col max-h-[92vh] overflow-hidden"
          >
            <div className="flex items-center justify-between px-4 sm:px-6 py-3.5 border-b border-white/6 shrink-0">
              <div className="inline-flex items-center gap-2">
                <Trophy className="w-4 h-4 text-[#22C55E]" />
                <h3 className="font-display text-lg font-semibold text-white">
                  Результат матча и статистика
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Закрыть"
                className="w-9 h-9 inline-flex items-center justify-center rounded-lg text-[#9AA5B1] hover:text-white hover:bg-white/8"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 sm:p-6 overflow-y-auto space-y-4">
              {errorText && (
                <div className="px-3.5 py-2 text-xs text-red-200 bg-red-950/60 rounded-lg">
                  {errorText}
                </div>
              )}

              {/* Match meta */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                <input
                  required
                  maxLength={80}
                  placeholder="Соперник *"
                  value={form.opponent}
                  onChange={(e) => setForm({ ...form, opponent: e.target.value })}
                  className="px-3 py-2 text-xs bg-[#0B0E11] rounded-lg text-white placeholder:text-[#6B7685] focus:outline-none focus:ring-1 focus:ring-[#22C55E]"
                />
                <input
                  maxLength={80}
                  placeholder="Турнир / этап"
                  value={form.tournament || ''}
                  onChange={(e) => setForm({ ...form, tournament: e.target.value })}
                  className="px-3 py-2 text-xs bg-[#0B0E11] rounded-lg text-white placeholder:text-[#6B7685] focus:outline-none focus:ring-1 focus:ring-[#22C55E]"
                />
                <input
                  type="datetime-local"
                  value={toLocalDatetimeInput(form.playedAt)}
                  onChange={(e) => {
                    const parsed = new Date(e.target.value);
                    if (!Number.isNaN(parsed.getTime())) {
                      setForm({ ...form, playedAt: parsed.toISOString() });
                    }
                  }}
                  className="px-3 py-2 text-xs bg-[#0B0E11] rounded-lg text-white focus:outline-none focus:ring-1 focus:ring-[#22C55E]"
                />
                <div className="flex gap-1.5">
                  <select
                    value={form.result}
                    onChange={(e) =>
                      setForm({ ...form, result: e.target.value === 'loss' ? 'loss' : 'win' })
                    }
                    className="flex-1 px-2.5 py-2 text-xs bg-[#0B0E11] rounded-lg text-white focus:outline-none focus:ring-1 focus:ring-[#22C55E]"
                  >
                    <option value="win">Победа</option>
                    <option value="loss">Поражение</option>
                  </select>
                  <input
                    maxLength={12}
                    placeholder="2:0"
                    value={form.score}
                    onChange={(e) => setForm({ ...form, score: e.target.value })}
                    className="w-16 px-2.5 py-2 text-xs font-mono text-center bg-[#0B0E11] rounded-lg text-white placeholder:text-[#6B7685] focus:outline-none focus:ring-1 focus:ring-[#22C55E]"
                  />
                  <select
                    value={form.format}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        format: e.target.value as MatchResultRecord['format'],
                      })
                    }
                    className="w-16 px-1.5 py-2 text-xs font-mono bg-[#0B0E11] rounded-lg text-white focus:outline-none focus:ring-1 focus:ring-[#22C55E]"
                  >
                    <option value="BO1">BO1</option>
                    <option value="BO3">BO3</option>
                    <option value="BO5">BO5</option>
                    <option value="BO7">BO7</option>
                  </select>
                </div>
              </div>

              {/* Player selector */}
              <div className="space-y-2">
                <div className="text-[11px] uppercase tracking-wider text-[#7A8694] font-medium">
                  Участники матча
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {players.map((p) => {
                    const active = form.playerStats.some((s) => s.playerId === p.id);
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => togglePlayerInMatch(p.id)}
                        className={`px-2.5 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 transition-colors ${
                          active
                            ? 'bg-[#16A34A]/25 text-white'
                            : 'bg-[#0B0E11] text-[#83909E] hover:text-white'
                        }`}
                      >
                        <RoleIcon role={p.role} className="w-3.5 h-3.5 text-[#22C55E]" />
                        <span>{p.nickname}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Per-player stat rows */}
              <div className="space-y-2.5">
                {form.playerStats.map((row) => {
                  const pl = playerMap[row.playerId];
                  return (
                    <div
                      key={row.playerId}
                      className="bg-[#0B0E11] rounded-xl p-3 space-y-2.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="inline-flex items-center gap-2 text-xs font-semibold text-white">
                          {pl && <RoleIcon role={pl.role} className="w-3.5 h-3.5 text-[#22C55E]" />}
                          <span>{pl?.nickname || row.playerId}</span>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                          <select
                            value={row.championId || ''}
                            onChange={(e) =>
                              updateStatRow(row.playerId, { championId: e.target.value })
                            }
                            className="px-2 py-1 text-[11px] bg-[#12161B] rounded-md text-white focus:outline-none"
                          >
                            <option value="">Чемпион…</option>
                            {CHAMPIONS.map((c) => (
                              <option key={c.id} value={c.id}>
                                {c.name}
                              </option>
                            ))}
                          </select>
                          <select
                            value={row.medal}
                            onChange={(e) =>
                              updateStatRow(row.playerId, {
                                medal: e.target.value as MatchMedal,
                              })
                            }
                            className="px-2 py-1 text-[11px] bg-[#12161B] rounded-md text-amber-200 focus:outline-none"
                          >
                            <option value="none">Без медали</option>
                            <option value="MVP">MVP</option>
                            <option value="SVP">SVP</option>
                          </select>
                          <select
                            value={row.grade}
                            onChange={(e) =>
                              updateStatRow(row.playerId, {
                                grade: e.target.value as MatchGrade,
                              })
                            }
                            className="px-2 py-1 text-[11px] bg-[#12161B] rounded-md text-orange-200 focus:outline-none"
                          >
                            <option value="none">Без оценки</option>
                            <option value="S">S</option>
                            <option value="A">A</option>
                          </select>
                        </div>
                      </div>

                      <div className="grid grid-cols-3 sm:grid-cols-7 gap-1.5">
                        <StatNumInput
                          label="K"
                          value={row.kills}
                          onChange={(v) => updateStatRow(row.playerId, { kills: v })}
                        />
                        <StatNumInput
                          label="D"
                          value={row.deaths}
                          onChange={(v) => updateStatRow(row.playerId, { deaths: v })}
                        />
                        <StatNumInput
                          label="A"
                          value={row.assists}
                          onChange={(v) => updateStatRow(row.playerId, { assists: v })}
                        />
                        <StatNumInput
                          label="Золото/м"
                          value={row.goldPerMin}
                          onChange={(v) => updateStatRow(row.playerId, { goldPerMin: v })}
                        />
                        <StatNumInput
                          label="Урон/м"
                          value={row.damagePerMin}
                          onChange={(v) => updateStatRow(row.playerId, { damagePerMin: v })}
                        />
                        <StatNumInput
                          label="Принял/м"
                          value={row.damageTakenPerMin}
                          onChange={(v) => updateStatRow(row.playerId, { damageTakenPerMin: v })}
                        />
                        <StatNumInput
                          label="Башни"
                          value={row.turretDamage}
                          onChange={(v) => updateStatRow(row.playerId, { turretDamage: v })}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>

              <textarea
                maxLength={400}
                rows={2}
                placeholder="Заметка к матчу (необязательно)"
                value={form.notes || ''}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
                className="w-full px-3 py-2 text-xs bg-[#0B0E11] rounded-lg text-white placeholder:text-[#6B7685] focus:outline-none focus:ring-1 focus:ring-[#22C55E] resize-none"
              />
            </div>

            <div className="px-4 sm:px-6 py-3 border-t border-white/6 flex items-center justify-end gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="px-4 py-2 text-xs font-medium text-[#C4CCD4] hover:text-white rounded-lg"
              >
                Отмена
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-5 py-2 text-xs font-semibold text-white bg-[#16A34A] hover:bg-[#15803D] rounded-lg disabled:opacity-60"
              >
                {saving ? 'Сохраняю…' : 'Сохранить'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

function StatNumInput({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number;
  onChange: (n: number) => void;
}) {
  return (
    <label className="flex flex-col gap-0.5 text-[10px] text-[#7A8694]">
      <span className="truncate">{label}</span>
      <input
        type="number"
        min={0}
        max={999999}
        value={value === 0 ? '' : value}
        placeholder="0"
        onChange={(e) => {
          const parsed = Number(e.target.value);
          onChange(Number.isFinite(parsed) && parsed >= 0 ? Math.min(999999, Math.floor(parsed)) : 0);
        }}
        className="w-full px-2 py-1.5 text-xs font-mono tabular-nums bg-[#12161B] rounded-md text-white placeholder:text-[#4B5563] focus:outline-none focus:ring-1 focus:ring-[#22C55E]"
      />
    </label>
  );
}
