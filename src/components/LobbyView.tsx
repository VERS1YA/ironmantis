import { useEffect, useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  Bell,
  Calendar,
  CalendarClock,
  Check,
  Clock,
  Edit3,
  HelpCircle,
  Link2,
  Loader2,
  LogIn,
  MapPin,
  Plus,
  RefreshCw,
  Send,
  ShieldCheck,
  Shuffle,
  Swords,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import type {
  LobbyRole,
  LobbyRsvp,
  LobbyRsvpResponse,
  LobbySide,
  LobbyStatus,
  MatchLobby,
  PlayerProfile,
  TelegramPlayerLink,
  TelegramReactionsMap,
} from '../types';
import { LOBBY_SIDE_LABELS, LOBBY_STATUS_LABELS, ROLE_SHORT } from '../types';
import type { TelegramNotifyResult } from '../lib/telegram';
import { PlayerAvatar } from './PlayerAvatar';
import { RoleIcon } from './RoleIcon';

interface LobbyViewProps {
  lobbies: MatchLobby[];
  players: PlayerProfile[];
  user: User | null;
  isAdmin: boolean;
  tgConfigured: boolean;
  tgReactions: TelegramReactionsMap;
  tgPlayerLinks: Record<string, TelegramPlayerLink>;
  onRefreshReactions: () => Promise<void>;
  onLinkTelegramPlayer: (params: {
    tgUserKey: string;
    playerId: string;
    nickname: string;
    role: LobbyRole;
    tgName: string;
  }) => Promise<TelegramNotifyResult>;
  onOpenTelegramAuth: () => void;
  onSignIn: () => void;
  onSaveLobby: (
    lobby: MatchLobby,
    isNew: boolean,
    notifyTg: boolean
  ) => Promise<TelegramNotifyResult | null>;
  onDeleteLobby: (id: string, notifyTg: boolean) => Promise<TelegramNotifyResult | null>;
  onSendReminder: (lobby: MatchLobby) => Promise<TelegramNotifyResult>;
  onRsvpLobby: (
    lobbyId: string,
    rsvp: LobbyRsvp,
    notifyTg: boolean
  ) => Promise<TelegramNotifyResult | null>;
}

const FORMAT_OPTIONS: MatchLobby['format'][] = ['BO1', 'BO3', 'BO5', 'BO7'];
const SIDE_OPTIONS: LobbySide[] = ['blue', 'red', 'any'];
const STATUS_OPTIONS: LobbyStatus[] = ['scheduled', 'ready', 'finished', 'cancelled'];
const SLOT_ROLES: LobbyRole[] = ['top', 'jungle', 'mid', 'adc', 'sup', 'sub'];
const ROLE_OPTIONS: LobbyRole[] = ['top', 'jungle', 'mid', 'adc', 'sup', 'sub', 'flex'];

function toLocalDatetimeInput(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const offset = d.getTimezoneOffset() * 60000;
  return new Date(d.getTime() - offset).toISOString().slice(0, 16);
}

function getDefaultScheduledIso(): string {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  d.setHours(20, 0, 0, 0);
  return d.toISOString();
}

function formatLobbyDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return new Intl.DateTimeFormat('ru-RU', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  }).format(d);
}

function formatShortCountdown(iso: string, now: number): string | null {
  const diff = new Date(iso).getTime() - now;
  if (Number.isNaN(diff) || diff <= 0) return null;
  const totalMin = Math.floor(diff / 60000);
  const days = Math.floor(totalMin / 1440);
  const hours = Math.floor((totalMin % 1440) / 60);
  const mins = totalMin % 60;
  if (days > 0) return `через ${days}д ${hours}ч`;
  if (hours > 0) return `через ${hours}ч ${mins}м`;
  return `через ${Math.max(1, mins)}м`;
}

function getRoleShortLabel(role: LobbyRole): string {
  if (role === 'flex') return 'FLEX';
  if (role === 'sub') return 'SUB';
  return ROLE_SHORT[role];
}

function getStatusStyle(status: LobbyStatus): string {
  switch (status) {
    case 'ready':
      return 'bg-emerald-500/20 text-[#4ADE80]';
    case 'cancelled':
      return 'bg-red-500/18 text-red-300';
    case 'finished':
      return 'bg-white/8 text-[#9AA5B1]';
    case 'scheduled':
    default:
      return 'bg-[#16A34A]/18 text-[#4ADE80]';
  }
}

function getSideStyle(side: LobbySide): string {
  if (side === 'blue') return 'bg-sky-500/18 text-sky-300';
  if (side === 'red') return 'bg-rose-500/18 text-rose-300';
  return 'bg-white/8 text-[#9AA5B1]';
}

function getRsvpChipStyle(response: LobbyRsvpResponse): string {
  if (response === 'in') return 'bg-[#16A34A]/18 text-[#86EFAC]';
  if (response === 'maybe') return 'bg-amber-500/18 text-amber-200';
  return 'bg-white/6 text-[#83909E] line-through decoration-[#83909E]/60';
}

function LobbyRoleIcon({ role, className }: { role: LobbyRole; className?: string }) {
  if (role === 'flex') {
    return <Shuffle className={className} />;
  }
  return <RoleIcon role={role} className={className} />;
}

interface UnifiedAttendee {
  key: string;
  displayName: string;
  role: LobbyRole;
  response: LobbyRsvpResponse;
  source: 'site' | 'tg';
  playerId?: string;
  tgUserKey?: string;
  tgName?: string;
  tgSource?: 'reaction' | 'button';
  emoji?: string;
}

interface LinkingTarget {
  tgUserKey: string;
  tgName: string;
  currentPlayerId?: string;
}

interface ToastState {
  kind: 'ok' | 'warn' | 'err';
  text: string;
}

export function LobbyView({
  lobbies,
  players,
  user,
  isAdmin,
  tgConfigured,
  tgReactions,
  tgPlayerLinks,
  onRefreshReactions,
  onLinkTelegramPlayer,
  onOpenTelegramAuth,
  onSignIn,
  onSaveLobby,
  onDeleteLobby,
  onSendReminder,
  onRsvpLobby,
}: LobbyViewProps) {
  const [now, setNow] = useState(Date.now());
  const [filter, setFilter] = useState<'upcoming' | 'all'>('upcoming');
  const [editingLobby, setEditingLobby] = useState<MatchLobby | null>(null);
  const [isNewModal, setIsNewModal] = useState(false);
  const [notifyOnSave, setNotifyOnSave] = useState(true);
  const [deletingLobby, setDeletingLobby] = useState<MatchLobby | null>(null);
  const [notifyOnDelete, setNotifyOnDelete] = useState(true);
  const [linkingTarget, setLinkingTarget] = useState<LinkingTarget | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [refreshingTg, setRefreshingTg] = useState(false);
  const [roleDrafts, setRoleDrafts] = useState<Record<string, LobbyRole>>({});
  const [toast, setToast] = useState<ToastState | null>(null);

  const myTelegramLink = useMemo(() => {
    if (!user) return null;
    return (
      Object.values(tgPlayerLinks).find((link) => link.siteUid && link.siteUid === user.uid) ||
      null
    );
  }, [tgPlayerLinks, user]);

  const handleManualSync = async () => {
    setRefreshingTg(true);
    try {
      await onRefreshReactions();
    } finally {
      window.setTimeout(() => setRefreshingTg(false), 300);
    }
  };

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 30000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const id = window.setTimeout(() => setToast(null), 4500);
    return () => window.clearTimeout(id);
  }, [toast]);

  const showTgResult = (res: TelegramNotifyResult | null, successText: string) => {
    if (!res) return;
    if (res.ok) {
      setToast({ kind: 'ok', text: successText });
    } else if (res.configured === false) {
      setToast({ kind: 'warn', text: res.message || 'Telegram-бот ещё не настроен на сервере' });
    } else {
      setToast({ kind: 'err', text: res.message || 'Ошибка отправки в Telegram' });
    }
  };

  const defaultUserDisplayName = useMemo(() => {
    if (!user) return 'Игрок';
    const raw = (user.displayName || '').trim();
    const firstWord = raw.split(/\s+/)[0] || '';
    const matched = players.find(
      (p) => firstWord && p.nickname.toLowerCase() === firstWord.toLowerCase()
    );
    if (matched) return matched.nickname;
    return (raw || user.email?.split('@')[0] || 'Игрок').slice(0, 40);
  }, [user, players]);

  const defaultUserRole = useMemo<LobbyRole>(() => {
    if (!user) return 'flex';
    const firstWord = (user.displayName || '').trim().split(/\s+/)[0]?.toLowerCase() || '';
    const matched = players.find((p) => firstWord && p.nickname.toLowerCase() === firstWord);
    if (matched) {
      return matched.isSub ? 'sub' : matched.role;
    }
    return 'flex';
  }, [user, players]);

  const visibleLobbies = useMemo(() => {
    const sorted = [...lobbies].sort((a, b) => {
      const aActive = a.status === 'scheduled' || a.status === 'ready';
      const bActive = b.status === 'scheduled' || b.status === 'ready';
      if (aActive !== bActive) return aActive ? -1 : 1;
      return new Date(a.scheduledAt).getTime() - new Date(b.scheduledAt).getTime();
    });
    if (filter === 'all') return sorted;
    return sorted.filter((l) => l.status === 'scheduled' || l.status === 'ready');
  }, [lobbies, filter]);

  const findPlayerForEntry = (entry: UnifiedAttendee): PlayerProfile | undefined => {
    if (entry.playerId) {
      const byId = players.find((p) => p.id === entry.playerId);
      if (byId) return byId;
    }
    return players.find(
      (p) => p.nickname.toLowerCase() === entry.displayName.toLowerCase()
    );
  };

  const openCreateModal = () => {
    const draft: MatchLobby = {
      id: `lobby_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      ownerId: user?.uid || '',
      title: 'Скрим Iron Mantis',
      opponent: '',
      format: 'BO3',
      side: 'any',
      scheduledAt: getDefaultScheduledIso(),
      place: 'Discord / EU',
      notes: '',
      status: 'scheduled',
      rsvps: [],
    };
    setIsNewModal(true);
    setNotifyOnSave(true);
    setEditingLobby(draft);
  };

  const openEditModal = (lobby: MatchLobby) => {
    setIsNewModal(false);
    setNotifyOnSave(true);
    setEditingLobby({ ...lobby });
  };

  const handleModalSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingLobby || !isAdmin) return;
    setBusyId(editingLobby.id);
    try {
      const cleaned: MatchLobby = {
        ...editingLobby,
        title: editingLobby.title.trim().slice(0, 100) || 'Матч',
        opponent: (editingLobby.opponent || '').trim().slice(0, 80),
        place: (editingLobby.place || '').trim().slice(0, 80),
        notes: (editingLobby.notes || '').trim().slice(0, 300),
      };
      const res = await onSaveLobby(cleaned, isNewModal, notifyOnSave);
      setEditingLobby(null);
      if (notifyOnSave) {
        showTgResult(
          res,
          isNewModal
            ? 'Лобби создано и отправлено в Telegram с кнопками ролей'
            : 'Лобби обновлено в Telegram'
        );
      } else {
        setToast({
          kind: 'ok',
          text: isNewModal ? 'Лобби сохранено' : 'Изменения сохранены',
        });
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deletingLobby || !isAdmin) return;
    const id = deletingLobby.id;
    setBusyId(id);
    try {
      const res = await onDeleteLobby(id, notifyOnDelete);
      setDeletingLobby(null);
      if (notifyOnDelete) {
        showTgResult(res, 'Лобби удалено, уведомление об отмене отправлено в Telegram');
      } else {
        setToast({ kind: 'ok', text: 'Лобби удалено' });
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleManualReminder = async (lobby: MatchLobby) => {
    if (!isAdmin) return;
    setBusyId(`remind_${lobby.id}`);
    try {
      const res = await onSendReminder(lobby);
      showTgResult(res, 'Отправлено в Telegram с кнопками ролей и статуса');
    } finally {
      setBusyId(null);
    }
  };

  const handleLinkPlayerSelect = async (player: PlayerProfile | null) => {
    if (!linkingTarget || !isAdmin) return;
    setBusyId(`link_${linkingTarget.tgUserKey}`);
    try {
      const res = await onLinkTelegramPlayer({
        tgUserKey: linkingTarget.tgUserKey,
        playerId: player ? player.id : '',
        nickname: player ? player.nickname : linkingTarget.tgName,
        role: player ? (player.isSub ? 'sub' : player.role) : 'flex',
        tgName: linkingTarget.tgName,
      });
      setLinkingTarget(null);
      if (res.ok) {
        setToast({
          kind: 'ok',
          text: player
            ? `${linkingTarget.tgName} привязан к ${player.nickname}`
            : 'Привязка снята',
        });
      } else {
        setToast({ kind: 'err', text: res.message || 'Не удалось сохранить привязку' });
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleRsvp = async (lobby: MatchLobby, response: LobbyRsvpResponse) => {
    if (!user) {
      onSignIn();
      return;
    }
    if (!user.emailVerified) {
      setToast({ kind: 'warn', text: 'Подтвердите почту Google-аккаунта для отметки' });
      return;
    }
    const existing = lobby.rsvps?.find((r) => r.userId === user.uid);
    const chosenRole = roleDrafts[lobby.id] || existing?.role || defaultUserRole;
    const rsvp: LobbyRsvp = {
      userId: user.uid,
      displayName: existing?.displayName || defaultUserDisplayName,
      role: chosenRole,
      response,
      updatedAt: new Date().toISOString(),
    };
    setBusyId(`rsvp_${lobby.id}`);
    try {
      const res = await onRsvpLobby(lobby.id, rsvp, tgConfigured);
      if (tgConfigured && res) {
        showTgResult(res, 'Статус обновлён и синхронизирован с Telegram');
      } else {
        setToast({ kind: 'ok', text: 'Ваш статус сохранён' });
      }
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-5 sm:space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-1">
        <div className="flex items-center gap-2.5 min-w-0">
          <CalendarClock className="w-5 h-5 text-[#22C55E] shrink-0" />
          <h1 className="font-display text-xl sm:text-2xl font-bold tracking-wide text-white">
            Лобби
          </h1>
          <span className="text-xs font-mono text-[#7A8694] tabular-nums">
            {lobbies.length}
          </span>
          <span
            title={
              tgConfigured
                ? 'Синхронизация ролей и реакций Telegram включена'
                : 'Telegram-бот ещё не настроен на сервере'
            }
            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium ${
              tgConfigured
                ? 'bg-sky-500/18 text-sky-300'
                : 'bg-white/6 text-[#7A8694]'
            }`}
          >
            <Send className="w-3 h-3" />
            TG
          </span>
          {tgConfigured && (
            <>
              <button
                type="button"
                onClick={handleManualSync}
                disabled={refreshingTg}
                title="Обновить реакции из Telegram"
                aria-label="Обновить реакции из Telegram"
                className="w-7 h-7 inline-flex items-center justify-center rounded-md text-[#9AA5B1] hover:text-sky-300 hover:bg-white/8 transition-colors disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${refreshingTg ? 'animate-spin' : ''}`} />
              </button>
              <button
                type="button"
                onClick={onOpenTelegramAuth}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-medium transition-colors whitespace-nowrap ${
                  myTelegramLink
                    ? 'bg-[#16A34A]/18 text-[#86EFAC] hover:bg-[#16A34A]/28'
                    : 'bg-sky-500/16 text-sky-200 hover:bg-sky-500/26'
                }`}
              >
                {myTelegramLink ? (
                  <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                ) : (
                  <Link2 className="w-3.5 h-3.5 shrink-0" />
                )}
                <span>{myTelegramLink ? myTelegramLink.nickname : 'Привязать TG'}</span>
              </button>
            </>
          )}
        </div>

        <div className="flex items-center gap-2">
          <div className="inline-flex bg-[#12161B] rounded-lg p-0.5 text-xs">
            <button
              onClick={() => setFilter('upcoming')}
              className={`px-3 py-1.5 rounded-md font-medium transition-colors ${
                filter === 'upcoming'
                  ? 'bg-[#181D24] text-white'
                  : 'text-[#83909E] hover:text-white'
              }`}
            >
              Актуальные
            </button>
            <button
              onClick={() => setFilter('all')}
              className={`px-3 py-1.5 rounded-md font-medium transition-colors ${
                filter === 'all'
                  ? 'bg-[#181D24] text-white'
                  : 'text-[#83909E] hover:text-white'
              }`}
            >
              Все
            </button>
          </div>

          {isAdmin && (
            <button
              onClick={openCreateModal}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#16A34A] hover:bg-[#15803D] rounded-lg transition-colors whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>Создать</span>
            </button>
          )}
        </div>
      </div>

      {/* Inline Telegram delivery toast */}
      {toast && (
        <div
          className={`px-4 py-2.5 rounded-xl text-xs flex items-center justify-between gap-3 ${
            toast.kind === 'ok'
              ? 'bg-[#16A34A]/18 text-[#86EFAC]'
              : toast.kind === 'warn'
              ? 'bg-amber-500/16 text-amber-200'
              : 'bg-red-950/60 text-red-200'
          }`}
        >
          <span className="inline-flex items-center gap-2">
            {toast.kind === 'ok' ? (
              <Check className="w-4 h-4 shrink-0" />
            ) : (
              <Bell className="w-4 h-4 shrink-0" />
            )}
            {toast.text}
          </span>
          <button
            onClick={() => setToast(null)}
            aria-label="Скрыть"
            className="opacity-70 hover:opacity-100"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Calm admin-only setup note when Telegram secrets are missing */}
      {isAdmin && !tgConfigured && (
        <div className="bg-[#12161B] rounded-xl px-4 py-3 flex items-start gap-3 text-xs text-[#9AA5B1]">
          <Send className="w-4 h-4 text-sky-400 shrink-0 mt-0.5" />
          <p className="leading-relaxed">
            Чтобы уведомления приходили в Telegram, добавьте{' '}
            <span className="font-mono text-[#E6EAEF]">TELEGRAM_BOT_TOKEN</span> и{' '}
            <span className="font-mono text-[#E6EAEF]">TELEGRAM_CHAT_ID</span> в разделе{' '}
            <span className="text-[#E6EAEF]">Settings → Secrets</span> и перезапустите сервер.
          </p>
        </div>
      )}

      {/* Saved TG-to-player links strip for admin */}
      {isAdmin && Object.keys(tgPlayerLinks).length > 0 && (
        <div className="bg-[#12161B] rounded-xl px-4 py-2.5 flex flex-wrap items-center gap-2 text-[11px] text-[#9AA5B1]">
          <span className="inline-flex items-center gap-1.5 text-[#C4CCD4] font-medium shrink-0">
            <Link2 className="w-3.5 h-3.5 text-[#22C55E]" />
            Привязанные TG:
          </span>
          {Object.values(tgPlayerLinks).map((link) => (
            <button
              key={link.tgUserKey}
              type="button"
              onClick={() =>
                setLinkingTarget({
                  tgUserKey: link.tgUserKey,
                  tgName: link.tgName || link.nickname,
                  currentPlayerId: link.playerId,
                })
              }
              title="Изменить привязку"
              className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-[#0B0E11] hover:bg-[#181D24] text-[#E6EAEF] transition-colors"
            >
              <LobbyRoleIcon role={link.role} className="w-3 h-3 text-[#22C55E]" />
              <span>{link.nickname}</span>
              {link.tgName && link.tgName !== link.nickname && (
                <span className="text-[#6B7685]">({link.tgName})</span>
              )}
            </button>
          ))}
        </div>
      )}

      {/* Lobby list */}
      {visibleLobbies.length === 0 ? (
        <div className="bg-[#12161B] rounded-2xl p-10 text-center space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-[#181D24] mx-auto flex items-center justify-center">
            <CalendarClock className="w-6 h-6 text-[#22C55E]" />
          </div>
          <div className="font-display text-lg font-semibold text-white">
            {filter === 'upcoming' && lobbies.length > 0
              ? 'Нет активных лобби'
              : 'Лобби пока нет'}
          </div>
          <p className="text-xs text-[#83909E] max-w-xs mx-auto">
            {isAdmin
              ? 'Создайте матч или скрим — сообщение уйдёт в Telegram с кнопками ролей и статуса.'
              : 'Когда капитан запланирует матч, он появится здесь.'}
          </p>
          {isAdmin && (
            <button
              onClick={openCreateModal}
              className="mt-2 inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-white bg-[#16A34A] hover:bg-[#15803D] rounded-xl transition-colors"
            >
              <Plus className="w-4 h-4" />
              Создать лобби
            </button>
          )}
        </div>
      ) : (
        <div className="grid gap-3.5 sm:gap-4 lg:grid-cols-2">
          {visibleLobbies.map((lobby) => {
            const rsvps = lobby.rsvps || [];
            const siteNames = new Set(rsvps.map((r) => r.displayName.toLowerCase()));
            const tgInfo = tgReactions[lobby.id];
            const hasTrackedMessage = Boolean(tgInfo?.messageId);

            const unified: UnifiedAttendee[] = [];
            for (const r of rsvps) {
              unified.push({
                key: `site_${r.userId}`,
                displayName: r.displayName,
                role: r.role,
                response: r.response,
                source: 'site',
              });
            }
            for (const tr of tgInfo?.reactions || []) {
              if (siteNames.has(tr.displayName.toLowerCase())) continue;
              unified.push({
                key: tr.id,
                displayName: tr.displayName,
                role: tr.role || 'flex',
                response: tr.response,
                source: 'tg',
                playerId: tr.playerId,
                tgUserKey: tr.id,
                tgName: tr.tgName || tr.displayName,
                tgSource: tr.source,
                emoji: tr.emoji,
              });
            }

            const inCount = unified.filter((u) => u.response === 'in').length;
            const maybeCount = unified.filter((u) => u.response === 'maybe').length;
            const outEntries = unified.filter((u) => u.response === 'out');
            const flexEntries = unified.filter(
              (u) => u.role === 'flex' && u.response !== 'out'
            );

            const myRsvp = user ? rsvps.find((r) => r.userId === user.uid) : undefined;
            const currentRole: LobbyRole =
              roleDrafts[lobby.id] || myRsvp?.role || defaultUserRole;
            const countdown =
              lobby.status === 'scheduled' || lobby.status === 'ready'
                ? formatShortCountdown(lobby.scheduledAt, now)
                : null;
            const isReminding = busyId === `remind_${lobby.id}`;
            const isRsvping = busyId === `rsvp_${lobby.id}`;
            const isClosed = lobby.status === 'cancelled' || lobby.status === 'finished';

            return (
              <article
                key={lobby.id}
                className={`bg-[#12161B] rounded-2xl p-4 sm:p-5 flex flex-col justify-between gap-4 transition-opacity ${
                  isClosed ? 'opacity-70' : ''
                }`}
              >
                <div className="space-y-3">
                  {/* Top chips + admin actions */}
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`px-2.5 py-0.5 rounded-md text-[11px] font-semibold ${getStatusStyle(
                          lobby.status
                        )}`}
                      >
                        {LOBBY_STATUS_LABELS[lobby.status]}
                      </span>
                      <span className="px-2 py-0.5 rounded-md text-[11px] font-mono bg-white/8 text-[#E6EAEF]">
                        {lobby.format}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-md text-[11px] font-medium ${getSideStyle(
                          lobby.side
                        )}`}
                      >
                        {LOBBY_SIDE_LABELS[lobby.side]}
                      </span>
                    </div>

                    {isAdmin && (
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          onClick={() => handleManualReminder(lobby)}
                          disabled={isReminding}
                          title="Отправить в Telegram с кнопками ролей"
                          aria-label="Отправить в Telegram с кнопками ролей"
                          className="w-8 h-8 inline-flex items-center justify-center rounded-lg text-sky-300 bg-sky-500/12 hover:bg-sky-500/22 transition-colors disabled:opacity-50"
                        >
                          {isReminding ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Send className="w-3.5 h-3.5" />
                          )}
                        </button>
                        <button
                          onClick={() => openEditModal(lobby)}
                          title="Изменить"
                          aria-label="Изменить лобби"
                          className="w-8 h-8 inline-flex items-center justify-center rounded-lg text-[#9AA5B1] hover:text-white hover:bg-white/8 transition-colors"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => {
                            setNotifyOnDelete(true);
                            setDeletingLobby(lobby);
                          }}
                          title="Удалить"
                          aria-label="Удалить лобби"
                          className="w-8 h-8 inline-flex items-center justify-center rounded-lg text-[#9AA5B1] hover:text-red-400 hover:bg-red-500/12 transition-colors"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Title & Opponent */}
                  <div className="space-y-1">
                    <h2 className="font-display text-lg sm:text-xl font-bold text-white leading-snug break-words">
                      {lobby.title}
                    </h2>
                    {lobby.opponent && (
                      <div className="inline-flex items-center gap-1.5 text-xs font-medium text-[#C4CCD4]">
                        <Swords className="w-3.5 h-3.5 text-[#22C55E]" />
                        <span>vs {lobby.opponent}</span>
                      </div>
                    )}
                  </div>

                  {/* Date / Countdown / Place */}
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-[#C4CCD4]">
                    <span className="inline-flex items-center gap-1.5 tabular-nums">
                      <Calendar className="w-3.5 h-3.5 text-[#22C55E]" />
                      {formatLobbyDate(lobby.scheduledAt)}
                    </span>
                    {countdown && (
                      <span className="inline-flex items-center gap-1 text-[#4ADE80] font-mono">
                        <Clock className="w-3.5 h-3.5" />
                        {countdown}
                      </span>
                    )}
                    {lobby.place && (
                      <span className="inline-flex items-center gap-1.5 text-[#9AA5B1]">
                        <MapPin className="w-3.5 h-3.5 text-[#22C55E]" />
                        {lobby.place}
                      </span>
                    )}
                  </div>

                  {lobby.notes && (
                    <p className="text-xs text-[#9AA5B1] leading-relaxed bg-[#0B0E11]/70 rounded-xl px-3 py-2 break-words">
                      {lobby.notes}
                    </p>
                  )}

                  {/* Unlinked old lobby prompt for admin */}
                  {isAdmin && tgConfigured && !hasTrackedMessage && !isClosed && (
                    <button
                      type="button"
                      disabled={isReminding}
                      onClick={() => handleManualReminder(lobby)}
                      className="w-full py-2 px-3 rounded-xl bg-sky-500/12 hover:bg-sky-500/20 text-sky-200 text-xs font-medium inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
                    >
                      {isReminding ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Send className="w-3.5 h-3.5" />
                      )}
                      Отправить в Telegram с кнопками ролей
                    </button>
                  )}

                  {/* 6-slot Role Roster Grid */}
                  <div className="space-y-2 pt-1">
                    <div className="flex items-center justify-between text-[11px] text-[#83909E]">
                      <span className="inline-flex items-center gap-1.5">
                        <Users className="w-3.5 h-3.5 text-[#22C55E]" />
                        Состав по ролям
                      </span>
                      <span className="font-mono tabular-nums">
                        <span className="text-[#4ADE80]">{inCount}</span>/5
                        {maybeCount > 0 && (
                          <span className="text-amber-300 ml-2">? {maybeCount}</span>
                        )}
                        {outEntries.length > 0 && (
                          <span className="text-[#6B7685] ml-2">− {outEntries.length}</span>
                        )}
                      </span>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                      {SLOT_ROLES.map((slot) => {
                        const slotEntries = unified.filter(
                          (u) => u.role === slot && u.response !== 'out'
                        );
                        const primary = slotEntries[0];
                        const linkedPlayer = primary
                          ? findPlayerForEntry(primary)
                          : undefined;

                        if (!primary) {
                          return (
                            <div
                              key={slot}
                              className="bg-[#0B0E11]/70 rounded-xl px-2.5 py-2 flex items-center gap-2 min-w-0"
                            >
                              <LobbyRoleIcon
                                role={slot}
                                className="w-3.5 h-3.5 text-[#4B5563] shrink-0"
                              />
                              <span className="text-[10px] font-mono text-[#6B7685] shrink-0">
                                {getRoleShortLabel(slot)}
                              </span>
                              <span className="text-xs text-[#3F4854] ml-auto">—</span>
                            </div>
                          );
                        }

                        const extraCount = slotEntries.length - 1;
                        return (
                          <div
                            key={slot}
                            className={`rounded-xl px-2 py-1.5 flex items-center gap-2 min-w-0 ${
                              primary.response === 'in'
                                ? 'bg-[#16A34A]/16'
                                : 'bg-amber-500/14'
                            }`}
                          >
                            {linkedPlayer ? (
                              <PlayerAvatar
                                playerId={linkedPlayer.id}
                                nickname={linkedPlayer.nickname}
                                isCaptain={linkedPlayer.isCaptain}
                                className="w-6 h-6 rounded-md shrink-0"
                                crownClassName="w-2.5 h-2.5 p-[1px]"
                              />
                            ) : (
                              <div className="w-6 h-6 rounded-md bg-white/8 inline-flex items-center justify-center shrink-0">
                                <LobbyRoleIcon
                                  role={slot}
                                  className="w-3.5 h-3.5 text-[#22C55E]"
                                />
                              </div>
                            )}

                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-1 min-w-0">
                                <span
                                  className={`text-[11px] font-semibold truncate ${
                                    primary.response === 'in'
                                      ? 'text-[#E6EAEF]'
                                      : 'text-amber-200'
                                  }`}
                                >
                                  {primary.displayName}
                                  {extraCount > 0 ? ` +${extraCount}` : ''}
                                </span>
                                {primary.source === 'tg' && (
                                  <Send className="w-2.5 h-2.5 text-sky-300 shrink-0" />
                                )}
                              </div>
                              <div className="text-[9px] font-mono text-[#7A8694] leading-none mt-0.5 flex items-center gap-1">
                                <span>{getRoleShortLabel(slot)}</span>
                                <span>{primary.response === 'in' ? '✓' : '?'}</span>
                              </div>
                            </div>

                            {isAdmin && primary.source === 'tg' && primary.tgUserKey && (
                              <button
                                type="button"
                                onClick={() =>
                                  setLinkingTarget({
                                    tgUserKey: primary.tgUserKey!,
                                    tgName: primary.tgName || primary.displayName,
                                    currentPlayerId: primary.playerId,
                                  })
                                }
                                title="Привязать аккаунт Telegram к игроку"
                                aria-label="Привязать аккаунт Telegram к игроку"
                                className="w-5 h-5 inline-flex items-center justify-center rounded-md text-[#83909E] hover:text-white hover:bg-white/10 shrink-0"
                              >
                                <Link2 className="w-3 h-3" />
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>

                    {/* Flex / Unlinked TG entries */}
                    {flexEntries.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                        <span className="text-[10px] font-mono text-[#6B7685]">Без роли:</span>
                        {flexEntries.map((entry) => (
                          <span
                            key={entry.key}
                            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-medium ${getRsvpChipStyle(
                              entry.response
                            )}`}
                          >
                            {entry.emoji && <span className="leading-none">{entry.emoji}</span>}
                            <span>{entry.displayName}</span>
                            {entry.source === 'tg' && (
                              <Send className="w-2.5 h-2.5 opacity-60 shrink-0" />
                            )}
                            {isAdmin && entry.source === 'tg' && entry.tgUserKey && (
                              <button
                                type="button"
                                onClick={() =>
                                  setLinkingTarget({
                                    tgUserKey: entry.tgUserKey!,
                                    tgName: entry.tgName || entry.displayName,
                                    currentPlayerId: entry.playerId,
                                  })
                                }
                                title="Привязать к игроку состава"
                                aria-label="Привязать к игроку состава"
                                className="ml-0.5 inline-flex items-center justify-center text-sky-200 hover:text-white"
                              >
                                <Link2 className="w-3 h-3" />
                              </button>
                            )}
                          </span>
                        ))}
                      </div>
                    )}

                    {/* Declined list */}
                    {outEntries.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                        <span className="text-[10px] font-mono text-[#6B7685]">Не смогут:</span>
                        {outEntries.map((entry) => (
                          <span
                            key={entry.key}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] bg-white/6 text-[#83909E] line-through decoration-[#83909E]/60"
                          >
                            {entry.displayName}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                {/* 1-tap RSVP Bar */}
                {!isClosed && (
                  <div className="pt-2 border-t border-white/5 space-y-2">
                    {user ? (
                      <>
                        <div className="flex items-center gap-1 overflow-x-auto pb-0.5">
                          {ROLE_OPTIONS.map((roleKey) => {
                            const active = currentRole === roleKey;
                            return (
                              <button
                                key={roleKey}
                                type="button"
                                onClick={() =>
                                  setRoleDrafts((prev) => ({ ...prev, [lobby.id]: roleKey }))
                                }
                                className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-[10px] font-mono shrink-0 transition-colors ${
                                  active
                                    ? 'bg-[#16A34A]/22 text-[#4ADE80]'
                                    : 'bg-[#0B0E11] text-[#83909E] hover:text-white'
                                }`}
                              >
                                <LobbyRoleIcon role={roleKey} className="w-3 h-3" />
                                {getRoleShortLabel(roleKey)}
                              </button>
                            );
                          })}
                        </div>

                        <div className="grid grid-cols-3 gap-1.5">
                          <button
                            type="button"
                            disabled={isRsvping}
                            onClick={() => handleRsvp(lobby, 'in')}
                            className={`py-2 px-2 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1 transition-colors ${
                              myRsvp?.response === 'in'
                                ? 'bg-[#16A34A] text-white'
                                : 'bg-[#0B0E11] text-[#C4CCD4] hover:bg-[#16A34A]/25 hover:text-white'
                            }`}
                          >
                            <Check className="w-3.5 h-3.5" />
                            Буду
                          </button>
                          <button
                            type="button"
                            disabled={isRsvping}
                            onClick={() => handleRsvp(lobby, 'maybe')}
                            className={`py-2 px-2 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1 transition-colors ${
                              myRsvp?.response === 'maybe'
                                ? 'bg-amber-500/80 text-[#0B0E11]'
                                : 'bg-[#0B0E11] text-[#C4CCD4] hover:bg-amber-500/20 hover:text-amber-200'
                            }`}
                          >
                            <HelpCircle className="w-3.5 h-3.5" />
                            Под ?
                          </button>
                          <button
                            type="button"
                            disabled={isRsvping}
                            onClick={() => handleRsvp(lobby, 'out')}
                            className={`py-2 px-2 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1 transition-colors ${
                              myRsvp?.response === 'out'
                                ? 'bg-white/15 text-white'
                                : 'bg-[#0B0E11] text-[#83909E] hover:bg-white/10 hover:text-white'
                            }`}
                          >
                            <X className="w-3.5 h-3.5" />
                            Нет
                          </button>
                        </div>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={onSignIn}
                        className="w-full py-2.5 rounded-xl bg-[#0B0E11] hover:bg-[#181D24] text-xs font-medium text-[#C4CCD4] hover:text-white inline-flex items-center justify-center gap-2 transition-colors"
                      >
                        <LogIn className="w-3.5 h-3.5 text-[#22C55E]" />
                        Войти через Google, чтобы отметиться
                      </button>
                    )}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      {/* Admin Create/Edit Modal */}
      {isAdmin && editingLobby && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 bg-black/75 backdrop-blur-[2px]">
          <form
            onSubmit={handleModalSubmit}
            className="w-full max-w-md bg-[#12161B] rounded-t-2xl sm:rounded-2xl p-5 space-y-3.5 max-h-[92vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between pb-1">
              <div className="inline-flex items-center gap-2">
                <CalendarClock className="w-4 h-4 text-[#22C55E]" />
                <h3 className="font-display text-lg font-semibold text-white tracking-wide">
                  {isNewModal ? 'Новое лобби' : 'Редактировать лобби'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setEditingLobby(null)}
                aria-label="Закрыть"
                className="w-9 h-9 inline-flex items-center justify-center rounded-lg text-[#9AA5B1] hover:text-white hover:bg-white/8"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <input
              required
              maxLength={100}
              placeholder="Название (напр. Скрим против Nova)"
              value={editingLobby.title}
              onChange={(e) => setEditingLobby({ ...editingLobby, title: e.target.value })}
              className="w-full px-3 py-2.5 text-sm bg-[#0B0E11] rounded-lg text-white placeholder:text-[#6B7685] focus:outline-none focus:ring-1 focus:ring-[#22C55E]"
            />

            <input
              maxLength={80}
              placeholder="Соперник (необязательно)"
              value={editingLobby.opponent || ''}
              onChange={(e) => setEditingLobby({ ...editingLobby, opponent: e.target.value })}
              className="w-full px-3 py-2.5 text-sm bg-[#0B0E11] rounded-lg text-white placeholder:text-[#6B7685] focus:outline-none focus:ring-1 focus:ring-[#22C55E]"
            />

            {/* Format */}
            <div className="grid grid-cols-4 gap-1.5">
              {FORMAT_OPTIONS.map((fmt) => {
                const active = editingLobby.format === fmt;
                return (
                  <button
                    key={fmt}
                    type="button"
                    onClick={() => setEditingLobby({ ...editingLobby, format: fmt })}
                    className={`py-2 rounded-lg text-xs font-mono font-semibold transition-colors ${
                      active
                        ? 'bg-[#16A34A]/24 text-[#4ADE80]'
                        : 'bg-[#0B0E11] text-[#9AA5B1] hover:text-white'
                    }`}
                  >
                    {fmt}
                  </button>
                );
              })}
            </div>

            {/* Side */}
            <div className="grid grid-cols-3 gap-1.5">
              {SIDE_OPTIONS.map((side) => {
                const active = editingLobby.side === side;
                return (
                  <button
                    key={side}
                    type="button"
                    onClick={() => setEditingLobby({ ...editingLobby, side })}
                    className={`py-2 rounded-lg text-xs font-medium transition-colors ${
                      active
                        ? side === 'blue'
                          ? 'bg-sky-500/24 text-sky-300'
                          : side === 'red'
                          ? 'bg-rose-500/24 text-rose-300'
                          : 'bg-[#16A34A]/24 text-[#4ADE80]'
                        : 'bg-[#0B0E11] text-[#9AA5B1] hover:text-white'
                    }`}
                  >
                    {LOBBY_SIDE_LABELS[side]}
                  </button>
                );
              })}
            </div>

            {/* Status when editing */}
            {!isNewModal && (
              <div className="grid grid-cols-2 gap-1.5">
                {STATUS_OPTIONS.map((status) => {
                  const active = editingLobby.status === status;
                  return (
                    <button
                      key={status}
                      type="button"
                      onClick={() => setEditingLobby({ ...editingLobby, status })}
                      className={`py-2 rounded-lg text-xs font-medium transition-colors ${
                        active
                          ? getStatusStyle(status)
                          : 'bg-[#0B0E11] text-[#9AA5B1] hover:text-white'
                      }`}
                    >
                      {LOBBY_STATUS_LABELS[status]}
                    </button>
                  );
                })}
              </div>
            )}

            <input
              type="datetime-local"
              required
              value={toLocalDatetimeInput(editingLobby.scheduledAt)}
              onChange={(e) => {
                const parsed = new Date(e.target.value);
                if (!Number.isNaN(parsed.getTime())) {
                  setEditingLobby({ ...editingLobby, scheduledAt: parsed.toISOString() });
                }
              }}
              className="w-full px-3 py-2.5 text-xs bg-[#0B0E11] rounded-lg text-white focus:outline-none focus:ring-1 focus:ring-[#22C55E]"
            />

            <input
              maxLength={80}
              placeholder="Место / сервер (напр. Discord / EU)"
              value={editingLobby.place || ''}
              onChange={(e) => setEditingLobby({ ...editingLobby, place: e.target.value })}
              className="w-full px-3 py-2.5 text-sm bg-[#0B0E11] rounded-lg text-white placeholder:text-[#6B7685] focus:outline-none focus:ring-1 focus:ring-[#22C55E]"
            />

            <textarea
              maxLength={300}
              rows={2}
              placeholder="Заметка (пароль лобби, план драфта и т.д.)"
              value={editingLobby.notes || ''}
              onChange={(e) => setEditingLobby({ ...editingLobby, notes: e.target.value })}
              className="w-full px-3 py-2 text-sm bg-[#0B0E11] rounded-lg text-white placeholder:text-[#6B7685] focus:outline-none focus:ring-1 focus:ring-[#22C55E] resize-none"
            />

            <label className="flex items-center gap-2.5 px-3 py-2.5 rounded-lg bg-[#0B0E11] cursor-pointer select-none">
              <input
                type="checkbox"
                checked={notifyOnSave}
                onChange={(e) => setNotifyOnSave(e.target.checked)}
                className="w-4 h-4 accent-[#16A34A] rounded"
              />
              <Send className="w-3.5 h-3.5 text-sky-400 shrink-0" />
              <span className="text-xs text-[#E6EAEF]">
                Отправить в Telegram с кнопками ролей
              </span>
            </label>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setEditingLobby(null)}
                className="px-4 py-2.5 text-xs font-medium text-[#C4CCD4] hover:text-white rounded-lg"
              >
                Отмена
              </button>
              <button
                type="submit"
                disabled={busyId === editingLobby.id}
                className="px-5 py-2.5 text-xs font-semibold text-white bg-[#16A34A] hover:bg-[#15803D] rounded-lg inline-flex items-center gap-1.5 disabled:opacity-60"
              >
                {busyId === editingLobby.id && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                {isNewModal ? 'Создать' : 'Сохранить'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Admin Link TG User -> Team Player Modal */}
      {isAdmin && linkingTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-[2px]">
          <div className="w-full max-w-sm bg-[#12161B] rounded-2xl p-5 space-y-4">
            <div className="flex items-start justify-between gap-2">
              <div className="space-y-1">
                <h3 className="font-display text-lg font-semibold text-white inline-flex items-center gap-2">
                  <Link2 className="w-4 h-4 text-[#22C55E]" />
                  Кто это в составе?
                </h3>
                <p className="text-xs text-[#9AA5B1]">
                  Аккаунт Telegram: <span className="text-white font-medium">{linkingTarget.tgName}</span>. Бот запомнит выбор для всех будущих реакций.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setLinkingTarget(null)}
                aria-label="Закрыть"
                className="w-8 h-8 inline-flex items-center justify-center rounded-lg text-[#9AA5B1] hover:text-white hover:bg-white/8"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              {players.map((p) => {
                const roleKey: LobbyRole = p.isSub ? 'sub' : p.role;
                const active = linkingTarget.currentPlayerId === p.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    disabled={busyId === `link_${linkingTarget.tgUserKey}`}
                    onClick={() => handleLinkPlayerSelect(p)}
                    className={`p-2.5 rounded-xl flex items-center gap-2.5 text-left transition-colors ${
                      active
                        ? 'bg-[#16A34A]/24 ring-1 ring-[#22C55E]/50'
                        : 'bg-[#0B0E11] hover:bg-[#181D24]'
                    }`}
                  >
                    <PlayerAvatar
                      playerId={p.id}
                      nickname={p.nickname}
                      isCaptain={p.isCaptain}
                      className="w-8 h-8 rounded-lg shrink-0"
                      crownClassName="w-3 h-3 p-[1.5px]"
                    />
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-white truncate">
                        {p.nickname}
                      </div>
                      <div className="text-[10px] font-mono text-[#22C55E]">
                        {getRoleShortLabel(roleKey)}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="flex items-center justify-between pt-1">
              {linkingTarget.currentPlayerId ? (
                <button
                  type="button"
                  onClick={() => handleLinkPlayerSelect(null)}
                  className="text-xs text-red-300 hover:text-red-200"
                >
                  Отвязать
                </button>
              ) : (
                <span />
              )}
              <button
                type="button"
                onClick={() => setLinkingTarget(null)}
                className="px-4 py-2 text-xs font-medium text-[#C4CCD4] hover:text-white rounded-lg"
              >
                Закрыть
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Admin Delete Confirm Modal */}
      {isAdmin && deletingLobby && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-[2px]">
          <div className="w-full max-w-sm bg-[#12161B] rounded-2xl p-5 space-y-4">
            <div className="space-y-1">
              <h3 className="font-display text-lg font-semibold text-white">
                Удалить лобби?
              </h3>
              <p className="text-xs text-[#9AA5B1]">
                «{deletingLobby.title}» будет удалено из расписания.
              </p>
            </div>

            <label className="flex items-center gap-2.5 px-3 py-2.5 rounded-lg bg-[#0B0E11] cursor-pointer select-none">
              <input
                type="checkbox"
                checked={notifyOnDelete}
                onChange={(e) => setNotifyOnDelete(e.target.checked)}
                className="w-4 h-4 accent-[#16A34A] rounded"
              />
              <Send className="w-3.5 h-3.5 text-sky-400 shrink-0" />
              <span className="text-xs text-[#E6EAEF]">Уведомить об отмене в Telegram</span>
            </label>

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeletingLobby(null)}
                className="px-4 py-2 text-xs font-medium text-[#C4CCD4] hover:text-white rounded-lg"
              >
                Отмена
              </button>
              <button
                type="button"
                disabled={busyId === deletingLobby.id}
                onClick={handleConfirmDelete}
                className="px-4 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-500 rounded-lg inline-flex items-center gap-1.5 disabled:opacity-60"
              >
                {busyId === deletingLobby.id && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                Удалить
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
