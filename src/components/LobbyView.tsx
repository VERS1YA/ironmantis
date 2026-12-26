import { useEffect, useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  Bell,
  Calendar,
  CalendarClock,
  Check,
  Clock,
  Edit3,
  Link2,
  Loader2,
  LogIn,
  Plus,
  RefreshCw,
  Send,
  ShieldCheck,
  Shuffle,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import type {
  LobbyRole,
  LobbyRsvp,
  LobbyRsvpResponse,
  MatchLobby,
  PlayerProfile,
  TelegramPlayerLink,
  TelegramReactionsMap,
} from '../types';
import { ROLE_SHORT } from '../types';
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

function getDefaultScheduledIso(): string {
  const nowMsk = new Date(Date.now() + MSK_OFFSET_MS);
  nowMsk.setUTCDate(nowMsk.getUTCDate() + 1);
  const datePart = nowMsk.toISOString().slice(0, 10);
  const d = new Date(`${datePart}T20:00:00+03:00`);
  return Number.isNaN(d.getTime()) ? new Date(Date.now() + 86400000).toISOString() : d.toISOString();
}

function formatLobbyDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return (
    new Intl.DateTimeFormat('ru-RU', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      hour: '2-digit',
      minute: '2-digit',
      timeZone: 'Europe/Moscow',
    }).format(d) + ' МСК'
  );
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
  isLinked: boolean;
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
  const [editingLobby, setEditingLobby] = useState<MatchLobby | null>(null);
  const [isNewModal, setIsNewModal] = useState(false);
  const [notifyOnSave, setNotifyOnSave] = useState(true);
  const [deletingLobby, setDeletingLobby] = useState<MatchLobby | null>(null);
  const [notifyOnDelete, setNotifyOnDelete] = useState(true);
  const [linkingTarget, setLinkingTarget] = useState<LinkingTarget | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [refreshingTg, setRefreshingTg] = useState(false);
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
    if (myTelegramLink?.nickname) return myTelegramLink.nickname;
    if (!user) return 'Игрок';
    const raw = (user.displayName || '').trim();
    const firstWord = raw.split(/\s+/)[0] || '';
    const matched = players.find(
      (p) => firstWord && p.nickname.toLowerCase() === firstWord.toLowerCase()
    );
    if (matched) return matched.nickname;
    return (raw || user.email?.split('@')[0] || 'Игрок').slice(0, 40);
  }, [myTelegramLink, user, players]);

  const defaultUserRole = useMemo<LobbyRole>(() => {
    if (myTelegramLink?.role) return myTelegramLink.role;
    if (!user) return 'flex';
    const firstWord = (user.displayName || '').trim().split(/\s+/)[0]?.toLowerCase() || '';
    const matched = players.find((p) => firstWord && p.nickname.toLowerCase() === firstWord);
    if (matched) {
      return matched.isSub ? 'sub' : matched.role;
    }
    return 'flex';
  }, [myTelegramLink, user, players]);

  const visibleLobbies = useMemo(() => {
    return [...lobbies].sort((a, b) => {
      const aClosed = a.status === 'cancelled' || a.status === 'finished';
      const bClosed = b.status === 'cancelled' || b.status === 'finished';
      if (aClosed !== bClosed) return aClosed ? 1 : -1;
      return new Date(a.scheduledAt).getTime() - new Date(b.scheduledAt).getTime();
    });
  }, [lobbies]);

  const findPlayerForEntry = (entry: UnifiedAttendee): PlayerProfile | undefined => {
    if (entry.playerId) {
      const byId = players.find((p) => p.id === entry.playerId);
      if (byId) return byId;
    }
    return players.find((p) => p.nickname.toLowerCase() === entry.displayName.toLowerCase());
  };

  const openCreateModal = () => {
    const draft: MatchLobby = {
      id: `lobby_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      ownerId: user?.uid || '',
      title: '',
      opponent: '',
      format: 'BO3',
      side: 'any',
      scheduledAt: getDefaultScheduledIso(),
      place: '',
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
    setNotifyOnSave(false);
    setEditingLobby({ ...lobby });
  };

  const handleModalSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingLobby || !isAdmin) return;
    setBusyId(editingLobby.id);
    try {
      const cleaned: MatchLobby = {
        ...editingLobby,
        title: editingLobby.title.trim().slice(0, 100) || 'Игра',
        opponent: '',
        format: editingLobby.format || 'BO3',
        side: editingLobby.side || 'any',
        place: '',
        notes: '',
        status: editingLobby.status || 'scheduled',
      };
      const res = await onSaveLobby(cleaned, isNewModal, notifyOnSave);
      setEditingLobby(null);
      if (notifyOnSave) {
        showTgResult(
          res,
          isNewModal
            ? 'Игра создана и отправлена в Telegram'
            : 'Игра обновлена и отправлена в Telegram'
        );
      } else {
        setToast({
          kind: 'ok',
          text: isNewModal ? 'Игра сохранена' : 'Изменения сохранены',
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
        showTgResult(res, 'Игра удалена, уведомление отправлено в Telegram');
      } else {
        setToast({ kind: 'ok', text: 'Игра удалена' });
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleSendToTelegram = async (lobby: MatchLobby) => {
    if (!isAdmin) return;
    setBusyId(`remind_${lobby.id}`);
    try {
      const res = await onSendReminder(lobby);
      showTgResult(res, 'Отправлено в Telegram с кнопками 🟢 / 🟠 / 🔴');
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
    const rsvp: LobbyRsvp = {
      userId: user.uid,
      displayName: defaultUserDisplayName,
      role: defaultUserRole,
      response,
      updatedAt: new Date().toISOString(),
    };
    setBusyId(`rsvp_${lobby.id}`);
    try {
      const res = await onRsvpLobby(lobby.id, rsvp, tgConfigured);
      if (tgConfigured && res) {
        showTgResult(res, 'Ответ сохранён и синхронизирован с Telegram');
      } else {
        setToast({ kind: 'ok', text: 'Ваш ответ сохранён' });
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
            Игры
          </h1>
          <span className="text-xs font-mono text-[#7A8694] tabular-nums">{lobbies.length}</span>
          <span
            title={
              tgConfigured
                ? 'Синхронизация ответов с Telegram включена'
                : 'Telegram-бот ещё не настроен на сервере'
            }
            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium ${
              tgConfigured ? 'bg-sky-500/18 text-sky-300' : 'bg-white/6 text-[#7A8694]'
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
                title="Обновить ответы из Telegram"
                aria-label="Обновить ответы из Telegram"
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
            Чтобы отправлять игры в Telegram, добавьте{' '}
            <span className="font-mono text-[#E6EAEF]">TELEGRAM_BOT_TOKEN</span> и{' '}
            <span className="font-mono text-[#E6EAEF]">TELEGRAM_CHAT_ID</span> в переменные окружения и перезапустите сервер.
          </p>
        </div>
      )}

      {/* Lobby list */}
      {visibleLobbies.length === 0 ? (
        <div className="bg-[#12161B] rounded-2xl p-10 text-center space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-[#181D24] mx-auto flex items-center justify-center">
            <CalendarClock className="w-6 h-6 text-[#22C55E]" />
          </div>
          <div className="font-display text-lg font-semibold text-white">Игр пока нет</div>
          <p className="text-xs text-[#83909E] max-w-xs mx-auto">
            {isAdmin
              ? 'Создайте игру и отправьте её в Telegram с кнопками 🟢 Буду, 🟠 Возможно, 🔴 Нет.'
              : 'Когда администратор запланирует игру, она появится здесь.'}
          </p>
          {isAdmin && (
            <button
              onClick={openCreateModal}
              className="mt-2 inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-white bg-[#16A34A] hover:bg-[#15803D] rounded-xl transition-colors"
            >
              <Plus className="w-4 h-4" />
              Создать игру
            </button>
          )}
        </div>
      ) : (
        <div className="grid gap-3.5 sm:gap-4 lg:grid-cols-2">
          {visibleLobbies.map((lobby) => {
            const rsvps = lobby.rsvps || [];
            const tgInfo = tgReactions[lobby.id];
            const hasTrackedMessage = Boolean(tgInfo?.messageId);

            const unified: UnifiedAttendee[] = [];
            const seenNames = new Set<string>();

            for (const r of rsvps) {
              const linkedByUid = Object.values(tgPlayerLinks).find(
                (link) => link.siteUid && link.siteUid === r.userId
              );
              const displayName = linkedByUid?.nickname || r.displayName;
              const role: LobbyRole = linkedByUid?.role || r.role || 'flex';
              seenNames.add(displayName.toLowerCase());
              unified.push({
                key: `site_${r.userId}`,
                displayName,
                role,
                response: r.response,
                source: 'site',
                playerId: linkedByUid?.playerId,
                isLinked: Boolean(linkedByUid),
              });
            }

            for (const tr of tgInfo?.reactions || []) {
              const linked = tgPlayerLinks[tr.id];
              const displayName = linked?.nickname || tr.displayName;
              const role: LobbyRole = linked?.role || tr.role || 'flex';
              if (seenNames.has(displayName.toLowerCase())) continue;
              seenNames.add(displayName.toLowerCase());
              unified.push({
                key: tr.id,
                displayName,
                role,
                response: tr.response,
                source: 'tg',
                playerId: linked?.playerId || tr.playerId,
                tgUserKey: tr.id,
                tgName: tr.tgName || tr.displayName,
                isLinked: Boolean(linked),
              });
            }

            const inEntries = unified.filter((u) => u.response === 'in');
            const maybeEntries = unified.filter((u) => u.response === 'maybe');
            const outEntries = unified.filter((u) => u.response === 'out');

            const myRsvp = user ? rsvps.find((r) => r.userId === user.uid) : undefined;
            const myTgReaction = myTelegramLink
              ? tgInfo?.reactions.find((tr) => tr.id === myTelegramLink.tgUserKey)
              : undefined;
            const myResponse: LobbyRsvpResponse | undefined =
              myRsvp?.response || myTgReaction?.response;

            const isClosed = lobby.status === 'cancelled' || lobby.status === 'finished';
            const countdown = !isClosed ? formatShortCountdown(lobby.scheduledAt, now) : null;
            const isReminding = busyId === `remind_${lobby.id}`;
            const isRsvping = busyId === `rsvp_${lobby.id}`;

            const statusGroups: {
              id: LobbyRsvpResponse;
              dot: string;
              label: string;
              entries: UnifiedAttendee[];
              chipClass: string;
            }[] = [
              {
                id: 'in',
                dot: '🟢',
                label: 'Буду',
                entries: inEntries,
                chipClass: 'bg-[#16A34A]/16 text-[#86EFAC]',
              },
              {
                id: 'maybe',
                dot: '🟠',
                label: 'Возможно',
                entries: maybeEntries,
                chipClass: 'bg-amber-500/16 text-amber-200',
              },
              {
                id: 'out',
                dot: '🔴',
                label: 'Нет',
                entries: outEntries,
                chipClass: 'bg-red-500/14 text-red-200',
              },
            ];

            return (
              <article
                key={lobby.id}
                className={`bg-[#12161B] rounded-2xl p-4 sm:p-5 flex flex-col justify-between gap-4 transition-opacity ${
                  isClosed ? 'opacity-70' : ''
                }`}
              >
                <div className="space-y-3">
                  {/* Title + admin actions */}
                  <div className="flex items-start justify-between gap-3">
                    <div className="space-y-1.5 min-w-0">
                      <h2 className="font-display text-lg sm:text-xl font-bold text-white leading-snug break-words">
                        {lobby.title}
                      </h2>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#C4CCD4]">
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
                      </div>
                    </div>

                    {isAdmin && (
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          onClick={() => openEditModal(lobby)}
                          title="Изменить"
                          aria-label="Изменить игру"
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
                          aria-label="Удалить игру"
                          className="w-8 h-8 inline-flex items-center justify-center rounded-lg text-[#9AA5B1] hover:text-red-400 hover:bg-red-500/12 transition-colors"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Send to Telegram button for admin */}
                  {isAdmin && !isClosed && (
                    <button
                      type="button"
                      disabled={isReminding}
                      onClick={() => handleSendToTelegram(lobby)}
                      className="w-full py-2.5 px-3 rounded-xl bg-sky-500/14 hover:bg-sky-500/24 text-sky-200 text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
                    >
                      {isReminding ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Send className="w-3.5 h-3.5" />
                      )}
                      {hasTrackedMessage ? 'Повторно отправить в Telegram' : 'Отправить в Telegram'}
                    </button>
                  )}

                  {/* Synced responses grouped by status */}
                  <div className="space-y-2 pt-1">
                    <div className="flex items-center justify-between text-[11px] text-[#83909E]">
                      <span className="inline-flex items-center gap-1.5">
                        <Users className="w-3.5 h-3.5 text-[#22C55E]" />
                        Ответы игроков
                      </span>
                      <span className="font-mono tabular-nums">
                        🟢 {inEntries.length} · 🟠 {maybeEntries.length} · 🔴 {outEntries.length}
                      </span>
                    </div>

                    <div className="space-y-2">
                      {statusGroups.map((group) => (
                        <div key={group.id} className="bg-[#0B0E11]/70 rounded-xl px-3 py-2 space-y-1.5">
                          <div className="flex items-center justify-between text-[11px] font-medium text-[#C4CCD4]">
                            <span>
                              {group.dot} {group.label}
                            </span>
                            <span className="font-mono text-[#7A8694] tabular-nums">
                              {group.entries.length}
                            </span>
                          </div>
                          {group.entries.length > 0 ? (
                            <div className="flex flex-wrap gap-1.5">
                              {group.entries.map((entry) => {
                                const linkedPlayer = findPlayerForEntry(entry);
                                return (
                                  <span
                                    key={entry.key}
                                    className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-lg text-[11px] font-medium ${group.chipClass}`}
                                  >
                                    {linkedPlayer ? (
                                      <PlayerAvatar
                                        playerId={linkedPlayer.id}
                                        nickname={linkedPlayer.nickname}
                                        isCaptain={linkedPlayer.isCaptain}
                                        className="w-4 h-4 rounded-sm shrink-0"
                                        crownClassName="w-2 h-2 p-[1px]"
                                      />
                                    ) : (
                                      <LobbyRoleIcon
                                        role={entry.role}
                                        className="w-3 h-3 shrink-0 opacity-80"
                                      />
                                    )}
                                    <span>
                                      {entry.role !== 'flex'
                                        ? `${getRoleShortLabel(entry.role)} | ${entry.displayName}`
                                        : entry.displayName}
                                    </span>
                                    {entry.source === 'tg' && (
                                      <Send className="w-2.5 h-2.5 opacity-60 shrink-0" />
                                    )}
                                    {isAdmin &&
                                      entry.source === 'tg' &&
                                      entry.tgUserKey &&
                                      !entry.isLinked && (
                                        <button
                                          type="button"
                                          onClick={() =>
                                            setLinkingTarget({
                                              tgUserKey: entry.tgUserKey!,
                                              tgName: entry.tgName || entry.displayName,
                                              currentPlayerId: entry.playerId,
                                            })
                                          }
                                          title="Привязать аккаунт Telegram к игроку"
                                          aria-label="Привязать аккаунт Telegram к игроку"
                                          className="ml-0.5 inline-flex items-center justify-center text-sky-200 hover:text-white"
                                        >
                                          <Link2 className="w-3 h-3" />
                                        </button>
                                      )}
                                  </span>
                                );
                              })}
                            </div>
                          ) : (
                            <div className="text-[11px] text-[#4B5563]">—</div>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                </div>

                {/* 3-button RSVP Bar */}
                {!isClosed && (
                  <div className="pt-2 border-t border-white/5">
                    {user ? (
                      <div className="grid grid-cols-3 gap-1.5">
                        <button
                          type="button"
                          disabled={isRsvping}
                          onClick={() => handleRsvp(lobby, 'in')}
                          className={`py-2.5 px-2 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1 transition-colors ${
                            myResponse === 'in'
                              ? 'bg-[#16A34A] text-white'
                              : 'bg-[#0B0E11] text-[#C4CCD4] hover:bg-[#16A34A]/25 hover:text-white'
                          }`}
                        >
                          <span>🟢</span>
                          <span>Буду</span>
                        </button>
                        <button
                          type="button"
                          disabled={isRsvping}
                          onClick={() => handleRsvp(lobby, 'maybe')}
                          className={`py-2.5 px-2 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1 transition-colors ${
                            myResponse === 'maybe'
                              ? 'bg-amber-500/80 text-[#0B0E11]'
                              : 'bg-[#0B0E11] text-[#C4CCD4] hover:bg-amber-500/20 hover:text-amber-200'
                          }`}
                        >
                          <span>🟠</span>
                          <span>Возможно</span>
                        </button>
                        <button
                          type="button"
                          disabled={isRsvping}
                          onClick={() => handleRsvp(lobby, 'out')}
                          className={`py-2.5 px-2 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1 transition-colors ${
                            myResponse === 'out'
                              ? 'bg-red-600/85 text-white'
                              : 'bg-[#0B0E11] text-[#C4CCD4] hover:bg-red-500/20 hover:text-red-200'
                          }`}
                        >
                          <span>🔴</span>
                          <span>Нет</span>
                        </button>
                      </div>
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

      {/* Admin Create/Edit Modal — ONLY Title, Date & Time (МСК), Send to Telegram */}
      {isAdmin && editingLobby && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 bg-black/75 backdrop-blur-[2px]">
          <form
            onSubmit={handleModalSubmit}
            className="w-full max-w-md bg-[#12161B] rounded-t-2xl sm:rounded-2xl p-5 space-y-4 max-h-[92vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between pb-1">
              <div className="inline-flex items-center gap-2">
                <CalendarClock className="w-4 h-4 text-[#22C55E]" />
                <h3 className="font-display text-lg font-semibold text-white tracking-wide">
                  {isNewModal ? 'Новая игра' : 'Редактировать игру'}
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

            <div className="space-y-1">
              <label className="block text-[11px] text-[#9AA5B1]">Название</label>
              <input
                required
                maxLength={100}
                placeholder="Название игры"
                value={editingLobby.title}
                onChange={(e) => setEditingLobby({ ...editingLobby, title: e.target.value })}
                className="w-full px-3 py-2.5 text-sm bg-[#0B0E11] rounded-lg text-white placeholder:text-[#6B7685] focus:outline-none focus:ring-1 focus:ring-[#22C55E]"
              />
            </div>

            <div className="space-y-1">
              <label className="block text-[11px] text-[#9AA5B1]">Дата и время (МСК)</label>
              <input
                type="datetime-local"
                required
                value={toMskDatetimeInput(editingLobby.scheduledAt)}
                onChange={(e) => {
                  const iso = fromMskDatetimeInput(e.target.value);
                  if (iso) {
                    setEditingLobby({ ...editingLobby, scheduledAt: iso });
                  }
                }}
                className="w-full px-3 py-2.5 text-xs bg-[#0B0E11] rounded-lg text-white focus:outline-none focus:ring-1 focus:ring-[#22C55E]"
              />
            </div>

            <label className="flex items-center gap-2.5 px-3 py-2.5 rounded-lg bg-[#0B0E11] cursor-pointer select-none">
              <input
                type="checkbox"
                checked={notifyOnSave}
                onChange={(e) => setNotifyOnSave(e.target.checked)}
                className="w-4 h-4 accent-[#16A34A] rounded"
              />
              <Send className="w-3.5 h-3.5 text-sky-400 shrink-0" />
              <span className="text-xs text-[#E6EAEF]">Отправить в Telegram</span>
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
                  Аккаунт Telegram:{' '}
                  <span className="text-white font-medium">{linkingTarget.tgName}</span>.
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
              <h3 className="font-display text-lg font-semibold text-white">Удалить игру?</h3>
              <p className="text-xs text-[#9AA5B1]">
                «{deletingLobby.title}» будет удалено из списка игр.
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
