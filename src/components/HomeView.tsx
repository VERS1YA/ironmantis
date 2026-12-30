import { useEffect, useMemo, useState } from 'react';
import {
  ChevronRight,
  Crosshair,
  Edit3,
  Lock,
  Target,
  Trophy,
  X,
} from 'lucide-react';
import { getChampion } from '../data/champions';
import { computePlayerStats } from '../lib/stats';
import type {
  EventCategory,
  EventInfo,
  MatchResultRecord,
  NavTab,
  PlayerProfile,
} from '../types';
import {
  EVENT_CATEGORY_LABELS,
  ROLE_SHORT,
  TEAM_EMBLEM_URL,
} from '../types';
import { ChampionBadge } from './ChampionBadge';
import { PlayerAvatar, ROLE_FRAME_COLORS } from './PlayerAvatar';
import { CaptainBadge, RoleIcon } from './RoleIcon';

interface HomeViewProps {
  event: EventInfo;
  onSaveEvent: (next: EventInfo) => void;
  isAdmin: boolean;
  players: PlayerProfile[];
  matches: MatchResultRecord[];
  lobbiesCount?: number;
  matchesCount?: number;
  draftsCount: number;
  onNavigate: (tab: NavTab) => void;
  onOpenPlayer: (id: string) => void;
  showGames?: boolean;
}

type EditableEventCategory = 'rank' | 'tournament' | 'scrim';

const CATEGORY_OPTIONS: { id: EditableEventCategory; label: string; Icon: typeof Trophy }[] = [
  { id: 'rank', label: EVENT_CATEGORY_LABELS.rank, Icon: Target },
  { id: 'tournament', label: EVENT_CATEGORY_LABELS.tournament, Icon: Trophy },
  { id: 'scrim', label: EVENT_CATEGORY_LABELS.scrim, Icon: Crosshair },
];

function normalizeEditableCategory(category: EventCategory): EditableEventCategory {
  if (category === 'rank' || category === 'tournament' || category === 'scrim') {
    return category;
  }
  if (category === 'match') return 'tournament';
  if (category === 'training' || category === 'meeting') return 'scrim';
  return 'rank';
}

function getCategoryMeta(category: EventCategory) {
  const normalized = normalizeEditableCategory(category);
  return CATEGORY_OPTIONS.find((c) => c.id === normalized) || CATEGORY_OPTIONS[1];
}

function pluralRu(n: number, one: string, few: string, many: string): string {
  const abs = Math.abs(Math.floor(n)) % 100;
  const mod10 = abs % 10;
  if (abs >= 11 && abs <= 19) return many;
  if (mod10 === 1) return one;
  if (mod10 >= 2 && mod10 <= 4) return few;
  return many;
}

function formatCountdown(targetIso: string, now: number) {
  const diff = new Date(targetIso).getTime() - now;
  if (Number.isNaN(diff) || diff <= 0) {
    return {
      expired: true,
      days: '00',
      hours: '00',
      minutes: '00',
      seconds: '00',
      daysNum: 0,
      hoursNum: 0,
      minutesNum: 0,
      secondsNum: 0,
    };
  }
  const totalSec = Math.floor(diff / 1000);
  const daysNum = Math.floor(totalSec / 86400);
  const hoursNum = Math.floor((totalSec % 86400) / 3600);
  const minutesNum = Math.floor((totalSec % 3600) / 60);
  const secondsNum = totalSec % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return {
    expired: false,
    days: pad(daysNum),
    hours: pad(hoursNum),
    minutes: pad(minutesNum),
    seconds: pad(secondsNum),
    daysNum,
    hoursNum,
    minutesNum,
    secondsNum,
  };
}

const MSK_OFFSET_MS = 3 * 60 * 60 * 1000;

function toMskDatetimeInput(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return new Date(d.getTime() + MSK_OFFSET_MS).toISOString().slice(0, 16);
}

function fromMskDatetimeInput(value: string): string | null {
  if (!value) return null;
  const parsed = new Date(`${value}:00+03:00`);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toISOString();
}

export function HomeView({
  event,
  onSaveEvent,
  isAdmin,
  players,
  matches,
  onNavigate,
  onOpenPlayer,
  showGames = false,
}: HomeViewProps) {
  const [now, setNow] = useState(Date.now());
  const [crestError, setCrestError] = useState(false);
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState<EventInfo>(event);

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    setForm({
      ...event,
      category: normalizeEditableCategory(event.category),
      opponent: event.opponent || '',
    });
  }, [event]);

  const countdown = useMemo(() => formatCountdown(event.scheduledAt, now), [event.scheduledAt, now]);
  const eventCategory = normalizeEditableCategory(event.category);
  const categoryMeta = getCategoryMeta(eventCategory);
  const showEventOpponent =
    (eventCategory === 'scrim' || eventCategory === 'tournament') && Boolean(event.opponent?.trim());

  const formattedDate = useMemo(() => {
    const d = new Date(event.scheduledAt);
    if (Number.isNaN(d.getTime())) return '—';
    return (
      new Intl.DateTimeFormat('ru-RU', {
        day: 'numeric',
        month: 'long',
        hour: '2-digit',
        minute: '2-digit',
        timeZone: 'Europe/Moscow',
      }).format(d) + ' МСК'
    );
  }, [event.scheduledAt]);

  const mainRoster = players.filter((p) => !p.isSub);

  const recentForm = useMemo(() => matches.slice(0, 5), [matches]);

  const playerStatsMap = useMemo(() => {
    const map: Record<string, ReturnType<typeof computePlayerStats>> = {};
    for (const p of mainRoster) {
      map[p.id] = computePlayerStats(p.id, matches);
    }
    return map;
  }, [mainRoster, matches]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin) return;
    const category = normalizeEditableCategory(form.category);
    const hasOpponent = category === 'scrim' || category === 'tournament';
    onSaveEvent({
      title: form.title.trim().slice(0, 100) || 'Событие',
      category,
      scheduledAt: form.scheduledAt,
      opponent: hasOpponent ? (form.opponent || '').trim().slice(0, 80) : '',
      place: '',
      details: (form.details || '').trim().slice(0, 300),
      updatedAt: new Date().toISOString(),
    });
    setEditing(false);
  };

  return (
    <div className="space-y-6 sm:space-y-7">
      {/* Matchday Hero — cinematic tactical steel frame, GPU-only motion, zero heavy images */}
      <section className="tac-frame bg-[#15181C] border border-[#262A30] rounded-[2px]">
        <div className="relative overflow-hidden rounded-[2px]">
          {/* Subtle atmospheric backdrop & tactical grid (0 KB, GPU-composited) */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 tactical-grid"
            style={{
              backgroundImage:
                'radial-gradient(ellipse 65% 95% at 92% 0%, rgba(198,240,43,0.09) 0%, transparent 62%), radial-gradient(ellipse 45% 80% at 8% 100%, rgba(198,240,43,0.045) 0%, transparent 60%), linear-gradient(to right, rgba(255,255,255,0.022) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.022) 1px, transparent 1px)',
              backgroundSize: '100% 100%, 100% 100%, 28px 28px, 28px 28px',
            }}
          />
          <div aria-hidden="true" className="hero-sheen" />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute top-0 inset-x-0 h-[1.5px]"
            style={{
              background:
                'linear-gradient(90deg, transparent 0%, rgba(198,240,43,0.55) 50%, transparent 100%)',
            }}
          />
          {!crestError && (
            <img
              src={TEAM_EMBLEM_URL}
              alt=""
              aria-hidden="true"
              decoding="async"
              draggable={false}
              className="pointer-events-none select-none absolute -right-10 -bottom-16 w-60 h-60 sm:w-72 sm:h-72 object-cover opacity-[0.045] grayscale contrast-125"
            />
          )}

          {/* Header bar */}
          <div className="relative z-10 flex items-center justify-between gap-3 px-4 sm:px-6 py-2.5 border-b border-[#262A30]/90 bg-[#131619]/85">
            <div className="flex items-center gap-2 text-[11px] font-mono uppercase tracking-[0.08em] text-[#8E95A0] min-w-0">
              <span className="truncate">Ближайшее событие</span>
              <span
                className={`font-semibold shrink-0 inline-flex items-center gap-1.5 ${
                  countdown.expired ? 'text-[#C6F02B]' : 'text-[#ECEFF2]'
                }`}
              >
                {countdown.expired && (
                  <span className="hero-live-dot w-1.5 h-1.5 bg-[#C6F02B] rounded-none shrink-0" />
                )}
                {categoryMeta.label}
              </span>
            </div>

            {isAdmin ? (
              <button
                onClick={() => setEditing(true)}
                aria-label="Изменить событие"
                title="Изменить событие"
                className="h-7 px-2.5 inline-flex items-center justify-center gap-1.5 text-[11px] font-mono uppercase tracking-[0.06em] text-[#ECEFF2] border border-[#262A30] bg-[#111315] hover:bg-[#1A1D21] hover:border-[#3A404A] rounded-[2px] transition-colors shrink-0"
              >
                <Edit3 className="w-3 h-3" />
                <span className="hidden sm:inline">Изменить</span>
              </button>
            ) : (
              <span
                title="Редактирует только админ"
                aria-label="Только просмотр"
                className="text-[#5F6670] shrink-0"
              >
                <Lock className="w-3.5 h-3.5" />
              </span>
            )}
          </div>

          {/* Body */}
          <div className="relative z-10 px-4 sm:px-6 py-5 sm:py-7 flex flex-col lg:flex-row lg:items-center justify-between gap-5 sm:gap-7">
            {/* Left: Framed emblem + cinematic title + metadata + recent form */}
            <div className="flex items-start gap-4 sm:gap-5 min-w-0 max-w-2xl">
              <div className="relative w-16 h-16 sm:w-[76px] sm:h-[76px] rounded-[2px] border border-[#C6F02B]/35 bg-black shrink-0 flex items-center justify-center overflow-hidden">
                {!crestError ? (
                  <img
                    src={TEAM_EMBLEM_URL}
                    alt="Iron Mantis"
                    decoding="async"
                    referrerPolicy="no-referrer"
                    onError={() => setCrestError(true)}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <span className="font-display text-lg font-bold tracking-wider text-[#C6F02B]">
                    IM
                  </span>
                )}
              </div>

              <div className="min-w-0 space-y-2">
                <h1 className="font-display text-2xl sm:text-[32px] font-extrabold tracking-[0.015em] text-[#ECEFF2] leading-[1.12] break-words text-balance">
                  {event.title}
                </h1>

                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs font-mono text-[#8E95A0] tabular-nums">
                  <span className="text-[#D4D8DD]">{formattedDate}</span>
                  {showEventOpponent && (
                    <span className="text-[#ECEFF2]">
                      <span className="text-[#8E95A0]">vs </span>
                      <span className="font-semibold text-[#C6F02B]">{event.opponent}</span>
                    </span>
                  )}
                </div>

                {event.details && (
                  <p className="text-xs text-[#A3AAB4] leading-relaxed max-w-xl">
                    {event.details}
                  </p>
                )}

                {recentForm.length > 0 && (
                  <div className="flex items-center gap-2 pt-0.5">
                    <span className="text-[10px] font-mono uppercase tracking-[0.08em] text-[#5F6670]">
                      Форма
                    </span>
                    <div className="flex items-center gap-1">
                      {recentForm.map((m) => {
                        const isWin = m.result === 'win';
                        return (
                          <button
                            key={m.id}
                            type="button"
                            onClick={() => onNavigate('matches')}
                            title={`vs ${m.opponent} ${m.score}`}
                            className={`w-5 h-5 rounded-[2px] text-[10px] font-mono font-bold inline-flex items-center justify-center border transition-transform hover:scale-110 ${
                              isWin
                                ? 'bg-[#C6F02B]/15 border-[#C6F02B]/45 text-[#C6F02B]'
                                : 'bg-rose-500/15 border-rose-500/40 text-rose-400'
                            }`}
                          >
                            {isWin ? 'W' : 'L'}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Right: Animated tactical countdown tiles + CTA pair */}
            <div className="flex flex-col sm:flex-row lg:flex-col items-stretch sm:items-center lg:items-end gap-3 shrink-0">
              <div className="border border-[#262A30] bg-[#111315]/95 rounded-[2px] px-3 py-2.5 flex flex-col items-center lg:items-end gap-2">
                <div className="flex items-center gap-1.5 text-[10px] font-mono uppercase tracking-[0.12em]">
                  {countdown.expired ? (
                    <>
                      <span className="hero-live-dot w-1.5 h-1.5 bg-[#C6F02B] rounded-none" />
                      <span className="text-[#C6F02B] font-semibold">LIVE</span>
                    </>
                  ) : (
                    <span className="text-[#6F7782]">ДО НАЧАЛА</span>
                  )}
                </div>

                <div className="grid grid-cols-4 gap-1.5">
                  {(
                    [
                      {
                        key: 'd',
                        val: countdown.days,
                        label: pluralRu(countdown.daysNum, 'день', 'дня', 'дней'),
                      },
                      {
                        key: 'h',
                        val: countdown.hours,
                        label: pluralRu(countdown.hoursNum, 'час', 'часа', 'часов'),
                      },
                      {
                        key: 'm',
                        val: countdown.minutes,
                        label: pluralRu(countdown.minutesNum, 'минута', 'минуты', 'минут'),
                      },
                      {
                        key: 's',
                        val: countdown.seconds,
                        label: pluralRu(countdown.secondsNum, 'секунда', 'секунды', 'секунд'),
                      },
                    ] as const
                  ).map((unit) => {
                    const isSec = unit.key === 's';
                    return (
                      <div
                        key={unit.key}
                        className={`min-w-[58px] sm:min-w-[64px] px-1.5 py-1.5 rounded-[2px] border text-center ${
                          isSec && countdown.expired
                            ? 'bg-[#C6F02B]/10 border-[#C6F02B]/40'
                            : 'bg-[#15181C] border-[#262A30]'
                        }`}
                      >
                        <div className="h-6 overflow-hidden flex items-center justify-center">
                          <span
                            key={unit.val}
                            className={`countdown-digit font-mono text-lg sm:text-xl font-bold leading-none tabular-nums ${
                              isSec ? 'text-[#C6F02B]' : 'text-[#ECEFF2]'
                            }`}
                          >
                            {unit.val}
                          </span>
                        </div>
                        <div className="text-[9px] font-mono lowercase tracking-[0.03em] text-[#5F6670] leading-none mt-1 whitespace-nowrap">
                          {unit.label}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {showGames && (
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => onNavigate('draft')}
                    className="flex-1 sm:flex-initial inline-flex items-center justify-center px-5 py-2 text-xs font-mono font-bold uppercase tracking-[0.08em] text-[#111315] bg-[#C6F02B] hover:bg-[#D4F750] rounded-[2px] transition-colors whitespace-nowrap"
                  >
                    Драфт
                  </button>
                  <button
                    onClick={() => onNavigate('sandbox')}
                    className="flex-1 sm:flex-initial inline-flex items-center justify-center px-5 py-2 text-xs font-mono font-semibold uppercase tracking-[0.08em] text-[#ECEFF2] bg-[#111315]/80 border border-[#3A404A] hover:border-[#ECEFF2] rounded-[2px] transition-colors whitespace-nowrap"
                  >
                    Карта
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Main Roster — dense tactical rows with role-framed avatars, KDA & S-tier pool */}
      <section className="space-y-2.5">
        <div className="flex items-center justify-between px-0.5">
          <h2 className="font-display text-sm sm:text-base font-bold tracking-[0.08em] uppercase text-[#ECEFF2]">
            Основной состав
          </h2>
          <button
            onClick={() => onNavigate('roster')}
            className="text-[11px] font-mono uppercase tracking-[0.06em] text-[#8E95A0] hover:text-[#C6F02B] transition-colors inline-flex items-center gap-1"
          >
            Весь состав
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="border border-[#262A30] bg-[#15181C] rounded-[2px] divide-y divide-[#1E2227]">
          {/* Table column labels (desktop) */}
          <div className="hidden sm:grid sm:grid-cols-[1fr_7rem_7.5rem_1.5rem] items-center gap-3 px-4 py-1.5 bg-[#131619] text-[10px] font-mono uppercase tracking-[0.1em] text-[#5F6670]">
            <span>Игрок / Роль</span>
            <span className="text-right">KDA / Игры</span>
            <span className="text-right">Пул S</span>
            <span />
          </div>

          {mainRoster.map((player) => {
            const st = playerStatsMap[player.id];
            const roleColor = ROLE_FRAME_COLORS[player.role] || ROLE_FRAME_COLORS.sub;
            const sHeroes = player.tiers.S.map(getChampion).filter(Boolean).slice(0, 3);
            const hasGames = Boolean(st && st.games > 0);
            return (
              <button
                key={player.id}
                onClick={() => onOpenPlayer(player.id)}
                className="group w-full grid grid-cols-[1fr_auto_1rem] sm:grid-cols-[1fr_7rem_7.5rem_1.5rem] items-center gap-2.5 sm:gap-3 px-3 sm:px-4 py-2.5 text-left hover:bg-[#1A1D21] transition-colors"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <PlayerAvatar
                    playerId={player.id}
                    nickname={player.nickname}
                    role={player.role}
                    isCaptain={player.isCaptain}
                    className="w-9 h-9 rounded-[2px]"
                    crownClassName="w-3 h-3 p-[1.5px]"
                  />
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="font-display text-[15px] font-bold text-[#ECEFF2] tracking-[0.015em] truncate group-hover:text-[#C6F02B] transition-colors">
                        {player.nickname}
                      </span>
                      {player.isCaptain && <CaptainBadge />}
                    </div>
                    <div className="flex items-center gap-1.5 text-[10px] font-mono text-[#8E95A0] mt-0.5">
                      <RoleIcon role={player.role} className="w-3 h-3 shrink-0" />
                      <span style={{ color: roleColor }} className="font-semibold">
                        {player.role === 'sub' ? 'SUB' : ROLE_SHORT[player.role]}
                      </span>
                      <span className="text-[#5F6670] uppercase tracking-[0.06em]">
                        Основа
                      </span>
                    </div>
                  </div>
                </div>

                <div className="text-right font-mono tabular-nums shrink-0">
                  <div
                    className={`text-xs font-semibold leading-tight ${
                      hasGames ? 'text-[#ECEFF2]' : 'text-[#5F6670]'
                    }`}
                  >
                    {hasGames ? st.kda.toFixed(2) : '—'}
                  </div>
                  <div className="text-[10px] text-[#5F6670] leading-tight mt-0.5">
                    {hasGames ? `${st.games} ${st.games === 1 ? 'игра' : 'игр'}` : '0 игр'}
                  </div>
                </div>

                <div className="hidden sm:flex items-center justify-end gap-1">
                  {sHeroes.length > 0 ? (
                    sHeroes.map((champ) =>
                      champ ? (
                        <ChampionBadge key={champ.id} champion={champ} size="xs" />
                      ) : null
                    )
                  ) : (
                    <span className="text-[10px] font-mono text-[#5F6670]">—</span>
                  )}
                </div>

                <ChevronRight className="w-3.5 h-3.5 text-[#5F6670] group-hover:text-[#C6F02B] transition-colors justify-self-end" />
              </button>
            );
          })}
        </div>
      </section>

      {/* Admin-only Edit Event Modal */}
      {isAdmin && editing && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 bg-black/80">
          <form
            onSubmit={handleSubmit}
            className="tac-frame w-full max-w-md bg-[#15181C] border border-[#262A30] rounded-t-[2px] sm:rounded-[2px] p-5 space-y-4 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between pb-3 border-b border-[#262A30]">
              <h3 className="font-display text-base font-bold uppercase tracking-[0.06em] text-[#ECEFF2]">
                Ближайшее событие
              </h3>
              <button
                type="button"
                onClick={() => setEditing(false)}
                aria-label="Закрыть"
                className="w-8 h-8 inline-flex items-center justify-center rounded-[2px] text-[#8E95A0] hover:text-[#ECEFF2] hover:bg-[#1A1D21]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-3 border border-[#262A30] rounded-[2px] overflow-hidden divide-x divide-[#262A30]">
              {CATEGORY_OPTIONS.map(({ id, label }) => {
                const active = normalizeEditableCategory(form.category) === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() =>
                      setForm({
                        ...form,
                        category: id,
                        opponent: id === 'rank' ? '' : form.opponent || '',
                      })
                    }
                    className={`py-2.5 text-xs font-mono font-semibold uppercase tracking-[0.05em] transition-colors ${
                      active
                        ? 'bg-[#C6F02B] text-[#111315]'
                        : 'bg-[#111315] text-[#8E95A0] hover:text-[#ECEFF2]'
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>

            <div className="space-y-1.5">
              <label className="block text-[10px] font-mono uppercase tracking-[0.08em] text-[#8E95A0]">
                Название
              </label>
              <input
                required
                maxLength={100}
                placeholder="Название события"
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
                className="w-full px-3 py-2.5 text-sm bg-[#111315] border border-[#262A30] rounded-[2px] text-[#ECEFF2] placeholder:text-[#5F6670] focus:outline-none focus:border-[#C6F02B]"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-[10px] font-mono uppercase tracking-[0.08em] text-[#8E95A0]">
                Дата и время (МСК)
              </label>
              <input
                type="datetime-local"
                required
                value={toMskDatetimeInput(form.scheduledAt)}
                onChange={(e) => {
                  const iso = fromMskDatetimeInput(e.target.value);
                  if (iso) {
                    setForm({ ...form, scheduledAt: iso });
                  }
                }}
                className="w-full px-3 py-2.5 text-xs font-mono bg-[#111315] border border-[#262A30] rounded-[2px] text-[#ECEFF2] focus:outline-none focus:border-[#C6F02B]"
              />
            </div>

            {(form.category === 'scrim' || form.category === 'tournament') && (
              <div className="space-y-1.5">
                <label className="block text-[10px] font-mono uppercase tracking-[0.08em] text-[#8E95A0]">
                  Соперник
                </label>
                <input
                  maxLength={80}
                  placeholder="Название команды соперника"
                  value={form.opponent || ''}
                  onChange={(e) => setForm({ ...form, opponent: e.target.value })}
                  className="w-full px-3 py-2.5 text-sm bg-[#111315] border border-[#262A30] rounded-[2px] text-[#ECEFF2] placeholder:text-[#5F6670] focus:outline-none focus:border-[#C6F02B]"
                />
              </div>
            )}

            <div className="space-y-1.5">
              <label className="block text-[10px] font-mono uppercase tracking-[0.08em] text-[#8E95A0]">
                Описание
              </label>
              <textarea
                maxLength={300}
                rows={3}
                placeholder="Описание события"
                value={form.details || ''}
                onChange={(e) => setForm({ ...form, details: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-[#111315] border border-[#262A30] rounded-[2px] text-[#ECEFF2] placeholder:text-[#5F6670] focus:outline-none focus:border-[#C6F02B] resize-none"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#262A30]">
              <button
                type="button"
                onClick={() => setEditing(false)}
                className="px-4 py-2 text-xs font-medium text-[#8E95A0] hover:text-[#ECEFF2] rounded-[2px]"
              >
                Отмена
              </button>
              <button
                type="submit"
                className="px-5 py-2 text-xs font-mono font-bold uppercase tracking-[0.08em] text-[#111315] bg-[#C6F02B] hover:bg-[#D4F750] rounded-[2px]"
              >
                Сохранить
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
