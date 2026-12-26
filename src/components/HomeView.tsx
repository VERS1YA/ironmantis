import { useEffect, useMemo, useState } from 'react';
import {
  Calendar,
  CalendarClock,
  Crosshair,
  Edit3,
  Lock,
  Map,
  MapPin,
  Swords,
  Target,
  Trophy,
  Users,
  X,
} from 'lucide-react';
import type { EventCategory, EventInfo, NavTab, PlayerProfile } from '../types';
import {
  EVENT_CATEGORY_LABELS,
  HERO_BANNER_URL,
  ROLE_SHORT,
  TEAM_EMBLEM_URL,
} from '../types';
import { PlayerAvatar } from './PlayerAvatar';
import { RoleIcon } from './RoleIcon';

interface HomeViewProps {
  event: EventInfo;
  onSaveEvent: (next: EventInfo) => void;
  isAdmin: boolean;
  players: PlayerProfile[];
  lobbiesCount?: number;
  matchesCount?: number;
  draftsCount: number;
  onNavigate: (tab: NavTab) => void;
  onOpenPlayer: (id: string) => void;
  showGames?: boolean;
}

const CATEGORY_OPTIONS: { id: EventCategory; label: string; Icon: typeof Trophy }[] = [
  { id: 'match', label: EVENT_CATEGORY_LABELS.match, Icon: Swords },
  { id: 'scrim', label: EVENT_CATEGORY_LABELS.scrim, Icon: Crosshair },
  { id: 'tournament', label: EVENT_CATEGORY_LABELS.tournament, Icon: Trophy },
  { id: 'training', label: EVENT_CATEGORY_LABELS.training, Icon: Target },
  { id: 'meeting', label: EVENT_CATEGORY_LABELS.meeting, Icon: Users },
  { id: 'other', label: EVENT_CATEGORY_LABELS.other, Icon: CalendarClock },
];

function getCategoryMeta(category: EventCategory) {
  return CATEGORY_OPTIONS.find((c) => c.id === category) || CATEGORY_OPTIONS[5];
}

function formatCountdown(targetIso: string, now: number) {
  const diff = new Date(targetIso).getTime() - now;
  if (Number.isNaN(diff) || diff <= 0) {
    return { expired: true, days: '00', hours: '00', minutes: '00', seconds: '00' };
  }
  const totalSec = Math.floor(diff / 1000);
  const pad = (n: number) => String(n).padStart(2, '0');
  return {
    expired: false,
    days: pad(Math.floor(totalSec / 86400)),
    hours: pad(Math.floor((totalSec % 86400) / 3600)),
    minutes: pad(Math.floor((totalSec % 3600) / 60)),
    seconds: pad(totalSec % 60),
  };
}

function toLocalDatetimeInput(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const offset = d.getTimezoneOffset() * 60000;
  return new Date(d.getTime() - offset).toISOString().slice(0, 16);
}

export function HomeView({
  event,
  onSaveEvent,
  isAdmin,
  players,
  lobbiesCount = 0,
  matchesCount = 0,
  draftsCount,
  onNavigate,
  onOpenPlayer,
  showGames = false,
}: HomeViewProps) {
  const [now, setNow] = useState(Date.now());
  const [heroImgError, setHeroImgError] = useState(false);
  const [crestError, setCrestError] = useState(false);
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState<EventInfo>(event);

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    setForm(event);
  }, [event]);

  const countdown = useMemo(() => formatCountdown(event.scheduledAt, now), [event.scheduledAt, now]);
  const categoryMeta = getCategoryMeta(event.category);
  const CategoryIcon = categoryMeta.Icon;

  const formattedDate = useMemo(() => {
    const d = new Date(event.scheduledAt);
    if (Number.isNaN(d.getTime())) return '—';
    return new Intl.DateTimeFormat('ru-RU', {
      day: 'numeric',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    }).format(d);
  }, [event.scheduledAt]);

  const mainRoster = players.filter((p) => !p.isSub);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin) return;
    onSaveEvent({
      ...form,
      title: form.title.trim().slice(0, 100) || 'Событие',
      place: (form.place || '').trim().slice(0, 80),
      details: (form.details || '').trim().slice(0, 300),
      updatedAt: new Date().toISOString(),
    });
    setEditing(false);
  };

  return (
    <div className="space-y-6 sm:space-y-8">
      {/* Compact Hero: Next Event */}
      <section className="relative overflow-hidden rounded-2xl bg-[#12161B] min-h-[270px] sm:min-h-[340px] flex flex-col justify-between">
        {!heroImgError ? (
          <img
            src={HERO_BANNER_URL}
            alt="Арена Iron Mantis"
            referrerPolicy="no-referrer"
            onError={() => setHeroImgError(true)}
            className="absolute inset-0 w-full h-full object-cover object-center opacity-65"
          />
        ) : (
          <div className="absolute inset-0 bg-[radial-gradient(circle_at_75%_25%,rgba(22,163,74,0.22),transparent_55%)]" />
        )}
        <div className="absolute inset-0 bg-gradient-to-r from-[#0B0E11] via-[#0B0E11]/88 to-[#0B0E11]/50" />
        <div className="absolute inset-0 bg-gradient-to-t from-[#0B0E11] via-transparent to-[#0B0E11]/50" />

        {/* Top Row: Label + Category + Admin Edit/Lock */}
        <div className="relative z-10 flex items-center justify-between gap-3 px-4 sm:px-8 pt-4 sm:pt-6">
          <div className="flex items-center gap-2.5 text-xs text-[#C4CCD4] min-w-0">
            <CategoryIcon className="w-5 h-5 text-[#22C55E] shrink-0" />
            <span className="truncate font-medium">Ближайшее событие</span>
            <span aria-hidden="true" className="text-white/25">·</span>
            <span className="font-mono text-[#4ADE80] shrink-0">{categoryMeta.label}</span>
          </div>

          {isAdmin ? (
            <button
              onClick={() => setEditing(true)}
              aria-label="Изменить событие"
              title="Изменить событие"
              className="w-9 h-9 sm:w-auto sm:px-3 inline-flex items-center justify-center gap-1.5 text-xs font-medium text-[#E6EAEF] bg-white/10 hover:bg-white/16 rounded-lg transition-colors shrink-0"
            >
              <Edit3 className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Изменить</span>
            </button>
          ) : (
            <span
              title="Редактирует только админ"
              aria-label="Только просмотр"
              className="w-9 h-9 inline-flex items-center justify-center rounded-lg bg-white/5 text-[#7A8694] shrink-0"
            >
              <Lock className="w-3.5 h-3.5" />
            </span>
          )}
        </div>

        {/* Center Event Info */}
        <div className="relative z-10 px-4 sm:px-8 py-5 sm:py-8 grid lg:grid-cols-[1.4fr_auto] gap-5 sm:gap-8 items-end">
          <div className="space-y-4">
            <div className="flex items-start sm:items-center gap-3.5 sm:gap-5">
              <div className="w-12 h-12 sm:w-16 sm:h-16 rounded-xl overflow-hidden bg-[#181D24] shrink-0 flex items-center justify-center">
                {!crestError ? (
                  <img
                    src={TEAM_EMBLEM_URL}
                    alt="Iron Mantis"
                    referrerPolicy="no-referrer"
                    onError={() => setCrestError(true)}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <span className="font-display text-lg font-bold text-[#22C55E]">IM</span>
                )}
              </div>

              <div className="min-w-0 space-y-1">
                <h1 className="font-display text-2xl sm:text-4xl font-bold tracking-wide text-white leading-tight break-words">
                  {event.title}
                </h1>
                {event.details && (
                  <p className="text-xs sm:text-sm text-[#C4CCD4] line-clamp-2">
                    {event.details}
                  </p>
                )}
              </div>
            </div>

            {/* Meta icons */}
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs sm:text-sm text-[#C4CCD4]">
              <span className="inline-flex items-center gap-1.5 tabular-nums">
                <Calendar className="w-3.5 h-3.5 text-[#22C55E]" />
                {formattedDate}
              </span>
              {event.place && (
                <span className="inline-flex items-center gap-1.5 text-[#E6EAEF]">
                  <MapPin className="w-3.5 h-3.5 text-[#22C55E]" />
                  {event.place}
                </span>
              )}
            </div>

            {/* Action buttons (Draft & Map visible strictly to team players, captain, and admin) */}
            {showGames && (
              <div className="grid grid-cols-2 sm:flex items-center gap-2.5">
                <button
                  onClick={() => onNavigate('draft')}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs sm:text-sm font-semibold text-white bg-[#16A34A] hover:bg-[#15803D] rounded-xl transition-colors whitespace-nowrap"
                >
                  <Crosshair className="w-4 h-4" />
                  Драфт
                </button>
                <button
                  onClick={() => onNavigate('sandbox')}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs sm:text-sm font-medium text-[#E6EAEF] bg-white/10 hover:bg-white/16 rounded-xl transition-colors whitespace-nowrap"
                >
                  <Map className="w-4 h-4" />
                  Карта
                </button>
              </div>
            )}
          </div>

          {/* Countdown */}
          <div className="w-full lg:w-auto bg-[#0B0E11]/80 backdrop-blur-sm rounded-xl px-4 py-3 sm:p-5">
            <div className="grid grid-cols-4 gap-3 sm:gap-5 font-mono tabular-nums text-center">
              {[
                { value: countdown.days, label: 'Д' },
                { value: countdown.hours, label: 'Ч' },
                { value: countdown.minutes, label: 'М' },
                { value: countdown.seconds, label: 'С' },
              ].map((cell) => (
                <div key={cell.label} className="min-w-[40px]">
                  <div className="text-xl sm:text-3xl font-semibold text-white leading-none">
                    {cell.value}
                  </div>
                  <div className="text-[10px] text-[#7A8694] mt-1">{cell.label}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Roster Grid */}
      <section className="space-y-3">
        <div className="flex items-center justify-between px-4 sm:px-8">
          <div className="inline-flex items-center gap-2.5">
            <Users className="w-5 h-5 text-[#22C55E] shrink-0" />
            <h2 className="font-display text-lg sm:text-xl font-semibold tracking-wide text-white">
              Состав
            </h2>
          </div>
          <button
            onClick={() => onNavigate('roster')}
            className="text-xs font-mono text-[#22C55E] hover:text-[#4ADE80]"
          >
            {players.length} →
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5 sm:gap-3">
          {mainRoster.map((player) => (
            <button
              key={player.id}
              onClick={() => onOpenPlayer(player.id)}
              className="group bg-[#12161B] hover:bg-[#171C23] rounded-xl p-3.5 sm:p-4 flex flex-col items-start gap-2.5 transition-colors"
            >
              <div className="w-full flex items-center justify-between gap-2">
                <PlayerAvatar
                  playerId={player.id}
                  nickname={player.nickname}
                  isCaptain={player.isCaptain}
                  className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl"
                  crownClassName="w-3.5 h-3.5 p-[2px]"
                />
                <span className="inline-flex items-center gap-1 text-[11px] font-mono text-[#9AA5B1]">
                  <RoleIcon role={player.role} className="w-3.5 h-3.5 text-[#22C55E]" />
                  {player.role === 'sub' ? 'SUB' : ROLE_SHORT[player.role]}
                </span>
              </div>
              <div className="font-display text-base sm:text-lg font-semibold text-white tracking-wide truncate w-full text-left">
                {player.nickname}
              </div>
            </button>
          ))}
        </div>
      </section>

      {/* Quick Icon Tiles */}
      <section
        className={`grid gap-2.5 sm:gap-4 ${
          showGames ? 'grid-cols-2 sm:grid-cols-5' : 'grid-cols-2 sm:grid-cols-4'
        }`}
      >
        <button
          onClick={() => onNavigate('roster')}
          className="bg-[#12161B] hover:bg-[#171C23] rounded-xl p-3.5 sm:p-5 flex flex-col sm:flex-row items-center sm:items-center gap-2 sm:gap-3.5 transition-colors"
        >
          <Users className="w-5 h-5 text-[#22C55E] shrink-0" />
          <div className="text-center sm:text-left">
            <div className="text-xs sm:text-sm font-semibold text-white">Состав</div>
            <div className="text-[11px] font-mono text-[#7A8694] tabular-nums">{players.length}</div>
          </div>
        </button>

        <button
          onClick={() => onNavigate('matches')}
          className="bg-[#12161B] hover:bg-[#171C23] rounded-xl p-3.5 sm:p-5 flex flex-col sm:flex-row items-center sm:items-center gap-2 sm:gap-3.5 transition-colors"
        >
          <Trophy className="w-5 h-5 text-[#22C55E] shrink-0" />
          <div className="text-center sm:text-left">
            <div className="text-xs sm:text-sm font-semibold text-white">Матчи</div>
            <div className="text-[11px] font-mono text-[#7A8694] tabular-nums">{matchesCount}</div>
          </div>
        </button>

        {showGames && (
          <button
            onClick={() => onNavigate('lobbies')}
            className="bg-[#12161B] hover:bg-[#171C23] rounded-xl p-3.5 sm:p-5 flex flex-col sm:flex-row items-center sm:items-center gap-2 sm:gap-3.5 transition-colors"
          >
            <CalendarClock className="w-5 h-5 text-[#22C55E] shrink-0" />
            <div className="text-center sm:text-left">
              <div className="text-xs sm:text-sm font-semibold text-white">Игры</div>
              <div className="text-[11px] font-mono text-[#7A8694] tabular-nums">{lobbiesCount}</div>
            </div>
          </button>
        )}

        <button
          onClick={() => onNavigate('draft')}
          className="bg-[#12161B] hover:bg-[#171C23] rounded-xl p-3.5 sm:p-5 flex flex-col sm:flex-row items-center sm:items-center gap-2 sm:gap-3.5 transition-colors"
        >
          <Crosshair className="w-5 h-5 text-[#22C55E] shrink-0" />
          <div className="text-center sm:text-left">
            <div className="text-xs sm:text-sm font-semibold text-white">Драфт</div>
            <div className="text-[11px] font-mono text-[#7A8694] tabular-nums">
              {showGames ? draftsCount : '5×5'}
            </div>
          </div>
        </button>

        <button
          onClick={() => onNavigate('sandbox')}
          className="bg-[#12161B] hover:bg-[#171C23] rounded-xl p-3.5 sm:p-5 flex flex-col sm:flex-row items-center sm:items-center gap-2 sm:gap-3.5 transition-colors"
        >
          <Map className="w-5 h-5 text-[#22C55E] shrink-0" />
          <div className="text-center sm:text-left">
            <div className="text-xs sm:text-sm font-semibold text-white">Карта</div>
            <div className="text-[11px] font-mono text-[#7A8694]">5×5</div>
          </div>
        </button>
      </section>

      {/* Admin-only Edit Event Modal */}
      {isAdmin && editing && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 bg-black/75 backdrop-blur-[2px]">
          <form
            onSubmit={handleSubmit}
            className="w-full max-w-md bg-[#12161B] rounded-t-2xl sm:rounded-2xl p-5 space-y-3.5 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between pb-2">
              <div className="inline-flex items-center gap-2">
                <CalendarClock className="w-4 h-4 text-[#22C55E]" />
                <h3 className="font-display text-lg font-semibold text-white tracking-wide">
                  Ближайшее событие
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setEditing(false)}
                aria-label="Закрыть"
                className="w-9 h-9 inline-flex items-center justify-center rounded-lg text-[#9AA5B1] hover:text-white hover:bg-white/8"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-3 gap-1.5">
              {CATEGORY_OPTIONS.map(({ id, label, Icon }) => {
                const active = form.category === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setForm({ ...form, category: id })}
                    className={`flex items-center justify-center gap-1.5 px-2 py-2 rounded-lg text-[11px] font-medium transition-colors ${
                      active
                        ? 'bg-[#16A34A]/22 text-[#4ADE80]'
                        : 'bg-[#0B0E11] text-[#9AA5B1] hover:text-white'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">{label}</span>
                  </button>
                );
              })}
            </div>

            <input
              required
              maxLength={100}
              placeholder="Название события"
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              className="w-full px-3 py-2.5 text-sm bg-[#0B0E11] rounded-lg text-white placeholder:text-[#6B7685] focus:outline-none focus:ring-1 focus:ring-[#22C55E]"
            />

            <input
              type="datetime-local"
              required
              value={toLocalDatetimeInput(form.scheduledAt)}
              onChange={(e) => {
                const parsed = new Date(e.target.value);
                if (!Number.isNaN(parsed.getTime())) {
                  setForm({ ...form, scheduledAt: parsed.toISOString() });
                }
              }}
              className="w-full px-3 py-2.5 text-xs bg-[#0B0E11] rounded-lg text-white focus:outline-none focus:ring-1 focus:ring-[#22C55E]"
            />

            <input
              maxLength={80}
              placeholder="Место / формат (напр. Discord, EU, BO3)"
              value={form.place || ''}
              onChange={(e) => setForm({ ...form, place: e.target.value })}
              className="w-full px-3 py-2.5 text-sm bg-[#0B0E11] rounded-lg text-white placeholder:text-[#6B7685] focus:outline-none focus:ring-1 focus:ring-[#22C55E]"
            />

            <textarea
              maxLength={300}
              rows={2}
              placeholder="Детали (необязательно)"
              value={form.details || ''}
              onChange={(e) => setForm({ ...form, details: e.target.value })}
              className="w-full px-3 py-2 text-sm bg-[#0B0E11] rounded-lg text-white placeholder:text-[#6B7685] focus:outline-none focus:ring-1 focus:ring-[#22C55E] resize-none"
            />

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditing(false)}
                className="px-4 py-2.5 text-xs font-medium text-[#C4CCD4] hover:text-white rounded-lg"
              >
                Отмена
              </button>
              <button
                type="submit"
                className="px-5 py-2.5 text-xs font-semibold text-white bg-[#16A34A] hover:bg-[#15803D] rounded-lg"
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
