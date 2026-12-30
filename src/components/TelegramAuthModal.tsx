import { useCallback, useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import { Check, Copy, ExternalLink, Loader2, LogOut, RefreshCw, X } from 'lucide-react';
import {
  createTelegramAuthCode,
  createTelegramLoginSession,
  pollTelegramLoginSession,
  type TelegramAuthCodeResult,
  type TelegramLoginSessionResult,
} from '../lib/telegram';
import {
  ROLE_SHORT,
  type LobbyRole,
  type PlayerProfile,
  type TelegramPlayerLink,
} from '../types';
import { GoogleIcon, TelegramIcon } from './BrandIcons';
import { PlayerAvatar } from './PlayerAvatar';

interface TelegramAuthModalProps {
  open: boolean;
  onClose: () => void;
  user: User | null;
  players: PlayerProfile[];
  myTelegramLink: TelegramPlayerLink | null;
  botUsername?: string;
  tgConfigured: boolean;
  onSignInGoogle: () => void;
  onRefreshReactions: () => Promise<void>;
  onTelegramSessionLinked: (profile: TelegramPlayerLink, sessionToken?: string) => void;
  onClearTelegramSession: () => void;
  needsReauth?: boolean;
}

function getRoleLabel(role: LobbyRole): string {
  if (role === 'flex') return 'FLEX';
  if (role === 'sub') return 'SUB';
  return ROLE_SHORT[role];
}

export function TelegramAuthModal({
  open,
  onClose,
  user,
  players,
  myTelegramLink,
  botUsername,
  tgConfigured,
  onSignInGoogle,
  onRefreshReactions,
  onTelegramSessionLinked,
  onClearTelegramSession,
  needsReauth = false,
}: TelegramAuthModalProps) {
  const [authCode, setAuthCode] = useState<TelegramAuthCodeResult | null>(null);
  const [loginSession, setLoginSession] = useState<TelegramLoginSessionResult | null>(null);
  const [loginStatus, setLoginStatus] = useState<'idle' | 'pending' | 'awaiting_role' | 'linked' | 'expired'>('idle');
  const [justLinkedProfile, setJustLinkedProfile] = useState<TelegramPlayerLink | null>(null);
  const [changingRole, setChangingRole] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [selectedPlayerId, setSelectedPlayerId] = useState('');
  const [copiedCmd, setCopiedCmd] = useState(false);

  const startStandaloneSession = useCallback(async () => {
    setLoading(true);
    setErrorText(null);
    setCopiedCmd(false);
    setLoginStatus('idle');
    try {
      const res = await createTelegramLoginSession();
      setLoginSession(res);
      if (res.ok && res.sessionToken) {
        setLoginStatus('pending');
      } else {
        setErrorText(res.message || 'Не удалось создать ссылку для входа');
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    setAuthCode(null);
    setLoginSession(null);
    setLoginStatus('idle');
    setJustLinkedProfile(null);
    setChangingRole(false);
    setErrorText(null);
    setCopiedCmd(false);
    setSelectedPlayerId(myTelegramLink?.playerId || '');

    if (!user && tgConfigured && (!myTelegramLink || needsReauth)) {
      void startStandaloneSession();
    }

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
    // Reset cleanly when modal opens or auth mode changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, user, tgConfigured, needsReauth]);

  // Poll standalone Telegram login session until confirmed in bot
  useEffect(() => {
    if (!open || !loginSession?.ok || !loginSession.sessionToken) return;
    if (loginStatus === 'linked' || loginStatus === 'expired') return;

    const token = loginSession.sessionToken;
    let cancelled = false;

    const check = async () => {
      if (cancelled) return;
      const res = await pollTelegramLoginSession(token);
      if (cancelled) return;
      if (res.status === 'linked' && res.profile) {
        setLoginStatus('linked');
        setJustLinkedProfile(res.profile);
        setChangingRole(false);
        onTelegramSessionLinked(res.profile, token);
        void onRefreshReactions();
      } else if (res.status === 'awaiting_role') {
        setLoginStatus('awaiting_role');
      } else if (res.status === 'expired') {
        setLoginStatus('expired');
      }
    };

    const intervalId = window.setInterval(check, 2000);
    const onFocus = () => void check();
    const onVis = () => {
      if (document.visibilityState === 'visible') void check();
    };
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVis);

    return () => {
      cancelled = true;
      window.clearInterval(intervalId);
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [open, loginSession, loginStatus, onTelegramSessionLinked, onRefreshReactions]);

  // Poll Telegram links after Google user generates a 1-time deep link code
  useEffect(() => {
    if (!open || !user || !authCode?.ok || justLinkedProfile) return;

    const intervalId = window.setInterval(() => {
      void onRefreshReactions();
    }, 2000);
    const onFocus = () => void onRefreshReactions();
    const onVis = () => {
      if (document.visibilityState === 'visible') void onRefreshReactions();
    };
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVis);

    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [open, user, authCode, justLinkedProfile, onRefreshReactions]);

  // Detect successful binding for Google-signed-in user
  useEffect(() => {
    if (!open || !user || !authCode?.ok || !myTelegramLink) return;
    if (selectedPlayerId && myTelegramLink.playerId === selectedPlayerId) {
      setJustLinkedProfile(myTelegramLink);
    }
  }, [open, user, authCode, myTelegramLink, selectedPlayerId]);

  if (!open) return null;

  const handleSelectProfile = async (player: PlayerProfile) => {
    setSelectedPlayerId(player.id);
    setJustLinkedProfile(null);
    setLoading(true);
    setErrorText(null);
    setCopiedCmd(false);
    try {
      const res = await createTelegramAuthCode({
        playerId: player.id,
        nickname: player.nickname,
        role: player.isSub ? 'sub' : player.role,
      });
      setAuthCode(res);
      if (!res.ok) {
        setErrorText(res.message || 'Не удалось создать ссылку');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleCopyCommand = async (cmd: string) => {
    try {
      await navigator.clipboard.writeText(cmd);
      setCopiedCmd(true);
      window.setTimeout(() => setCopiedCmd(false), 2000);
    } catch {
      // clipboard API unavailable
    }
  };

  const activeProfile = justLinkedProfile || myTelegramLink;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="tac-frame w-full max-w-sm max-h-[90vh] overflow-y-auto bg-[#15181C] border border-[#262A30] rounded-[2px] p-5 space-y-4">
        <div className="flex items-start justify-between gap-2 pb-3 border-b border-[#262A30]">
          <div className="space-y-1">
            <h3 className="font-display text-base font-bold uppercase tracking-[0.04em] text-[#ECEFF2] inline-flex items-center gap-2">
              <TelegramIcon className="w-4 h-4 shrink-0" />
              Авторизация в Telegram
            </h3>
            <p className="text-xs text-[#8E95A0] leading-relaxed">
              {user
                ? 'Выберите свой профиль и подтвердите в Telegram — после этого реакции автоматически отметят вас и вашу роль.'
                : 'Подтвердите вход в боте — сайт автоматически определит ваш профиль и роль.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрыть"
            className="w-8 h-8 inline-flex items-center justify-center rounded-[2px] text-[#8E95A0] hover:text-[#ECEFF2] hover:bg-[#1A1D21] shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {!tgConfigured ? (
          <div className="bg-amber-500/12 border border-amber-500/35 rounded-[2px] px-3.5 py-3 text-xs text-amber-200 leading-relaxed">
            Telegram-бот сейчас не подключён. Проверьте настройки интеграции бота.
          </div>
        ) : justLinkedProfile ? (
          <div className="bg-[#C6F02B]/10 border border-[#C6F02B]/40 rounded-[2px] p-4 space-y-3 text-center">
            <div className="w-10 h-10 mx-auto rounded-[2px] bg-[#C6F02B] flex items-center justify-center">
              <Check className="w-5 h-5 text-[#111315]" />
            </div>
            <div className="space-y-1">
              <div className="text-sm font-semibold text-[#ECEFF2]">Авторизация выполнена!</div>
              <div className="text-xs text-[#E5FA8E] font-mono">
                [{getRoleLabel(justLinkedProfile.role)}] {justLinkedProfile.nickname}
              </div>
            </div>
          </div>
        ) : user ? (
          <>
            {myTelegramLink && !authCode?.ok && (
              <div className="bg-[#C6F02B]/10 border border-[#C6F02B]/35 rounded-[2px] px-3.5 py-2.5 flex items-center gap-2.5 text-xs text-[#E5FA8E]">
                <Check className="w-4 h-4 text-[#C6F02B] shrink-0" />
                <span>
                  Сейчас привязан: <b className="text-[#ECEFF2]">{myTelegramLink.nickname}</b> (
                  {getRoleLabel(myTelegramLink.role)})
                  {myTelegramLink.tgName && myTelegramLink.tgName !== myTelegramLink.nickname
                    ? ` · TG: ${myTelegramLink.tgName}`
                    : ''}
                </span>
              </div>
            )}

            <div className="space-y-2">
              <button
                type="button"
                disabled={loading}
                onClick={() => {
                  setAuthCode(null);
                  void startStandaloneSession();
                }}
                className="w-full py-2.5 px-3 rounded-[2px] bg-[#2AABEE] hover:bg-[#229ED9] text-white text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-60"
              >
                <RefreshCw className="w-3.5 h-3.5 shrink-0" />
                Войти / обновить через Telegram (без выбора роли)
              </button>

              {!loading && loginSession?.ok && loginSession.deepLink && (
                <div className="bg-[#111315] border border-[#262A30] rounded-[2px] p-3 space-y-2">
                  <a
                    href={loginSession.deepLink}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-full py-2 px-3 rounded-[2px] bg-[#15181C] border border-[#2AABEE]/50 hover:border-[#2AABEE] text-sky-200 text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors"
                  >
                    <TelegramIcon className="w-4 h-4 shrink-0" />
                    Открыть @{loginSession.botUsername || botUsername || 'ironmantis_bot'}
                    <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                  </a>
                  <div className="text-[11px] text-[#8E95A0] text-center leading-relaxed">
                    Уже привязаны в боте? Просто откройте бота и нажмите «🔄 Обновить».
                  </div>
                </div>
              )}
            </div>

            <div className="pt-2 border-t border-[#262A30] space-y-2">
              <div className="text-[10px] font-mono uppercase tracking-[0.08em] text-[#5F6670]">
                Или выбрать профиль для первой привязки
              </div>
              <div className="grid grid-cols-2 gap-1.5">
              {players.map((p) => {
                const roleKey: LobbyRole = p.isSub ? 'sub' : p.role;
                const active = selectedPlayerId === p.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    disabled={loading}
                    onClick={() => handleSelectProfile(p)}
                    className={`p-2 rounded-[2px] border flex items-center gap-2 text-left transition-colors ${
                      active
                        ? 'bg-[#C6F02B]/12 border-[#C6F02B]'
                        : 'bg-[#111315] border-[#262A30] hover:bg-[#1A1D21]'
                    }`}
                  >
                    <PlayerAvatar
                      playerId={p.id}
                      nickname={p.nickname}
                      role={p.role}
                      isCaptain={p.isCaptain}
                      className="w-8 h-8 rounded-[2px] shrink-0"
                      crownClassName="w-3 h-3 p-[1.5px]"
                    />
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-[#ECEFF2] truncate">
                        {p.nickname}
                      </div>
                      <div className="text-[10px] font-mono text-[#C6F02B]">
                        {getRoleLabel(roleKey)}
                      </div>
                    </div>
                  </button>
                );
              })}
              </div>
            </div>

            {errorText && (
              <div className="bg-rose-950/60 border border-rose-500/35 rounded-[2px] px-3.5 py-2.5 text-xs text-rose-200">
                {errorText}
              </div>
            )}

            {loading && (
              <div className="py-2 flex items-center justify-center gap-2 text-xs text-[#8E95A0]">
                <Loader2 className="w-4 h-4 animate-spin text-sky-400" />
                Создаю одноразовую ссылку…
              </div>
            )}

            {!loading && authCode?.ok && authCode.deepLink && (
              <div className="bg-[#111315] border border-[#262A30] rounded-[2px] p-3.5 space-y-2.5">
                <a
                  href={authCode.deepLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full py-2.5 px-3 rounded-[2px] bg-[#2AABEE] hover:bg-[#229ED9] text-white text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors"
                >
                  <TelegramIcon className="w-4 h-4 shrink-0" />
                  Открыть @{authCode.botUsername} и нажать Start
                  <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                </a>

                {authCode.command && (
                  <button
                    type="button"
                    onClick={() => handleCopyCommand(authCode.command!)}
                    className="w-full py-2 px-3 rounded-[2px] bg-[#15181C] border border-[#262A30] hover:border-[#3A404A] text-[11px] font-mono text-[#D4D8DD] inline-flex items-center justify-between gap-2 transition-colors"
                  >
                    <span className="truncate">{authCode.command}</span>
                    {copiedCmd ? (
                      <Check className="w-3.5 h-3.5 text-[#C6F02B] shrink-0" />
                    ) : (
                      <Copy className="w-3.5 h-3.5 text-[#5F6670] shrink-0" />
                    )}
                  </button>
                )}

                <div className="flex items-center justify-center gap-2 text-[11px] text-[#8E95A0]">
                  <Loader2 className="w-3 h-3 animate-spin text-sky-400" />
                  Ожидаю подтверждения в Telegram…
                </div>
              </div>
            )}
          </>
        ) : activeProfile && !changingRole && !needsReauth ? (
          <div className="space-y-2.5">
            <div className="bg-[#C6F02B]/10 border border-[#C6F02B]/35 rounded-[2px] px-3.5 py-3 flex items-center gap-2.5 text-xs text-[#E5FA8E]">
              <Check className="w-4 h-4 text-[#C6F02B] shrink-0" />
              <span>
                Вы вошли как{' '}
                <b className="text-[#ECEFF2]">
                  [{getRoleLabel(activeProfile.role)}] {activeProfile.nickname}
                </b>
                {activeProfile.tgName && activeProfile.tgName !== activeProfile.nickname
                  ? ` · TG: ${activeProfile.tgName}`
                  : ''}
              </span>
            </div>

            <button
              type="button"
              onClick={() => {
                setChangingRole(true);
                void startStandaloneSession();
              }}
              className="w-full py-2.5 px-3 rounded-[2px] border border-sky-500/40 bg-sky-500/12 hover:bg-sky-500/20 text-sky-300 text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Сменить роль в Telegram
            </button>

            <button
              type="button"
              onClick={() => {
                onClearTelegramSession();
                onClose();
              }}
              className="w-full py-2 px-3 rounded-[2px] border border-[#262A30] bg-[#111315] hover:border-rose-500/40 hover:bg-rose-500/10 text-[#8E95A0] hover:text-rose-400 text-xs font-medium inline-flex items-center justify-center gap-2 transition-colors"
            >
              <LogOut className="w-3.5 h-3.5" />
              Выйти на этом устройстве
            </button>

            <button
              type="button"
              onClick={() => {
                onClose();
                onSignInGoogle();
              }}
              className="w-full py-2.5 px-3 rounded-[2px] border border-[#262A30] bg-[#111315] hover:bg-[#1A1D21] hover:border-[#3A404A] text-[#ECEFF2] text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors"
            >
              <GoogleIcon className="w-4 h-4 shrink-0" />
              Также связать с Google
            </button>
          </div>
        ) : (
          <div className="space-y-3">
            {needsReauth && !errorText && (
              <div className="bg-amber-500/12 border border-amber-500/35 rounded-[2px] px-3.5 py-2.5 text-xs text-amber-200 leading-relaxed">
                Подтвердите вход в Telegram, чтобы редактировать свой тирлист.
              </div>
            )}
            {errorText && (
              <div className="bg-rose-950/60 border border-rose-500/35 rounded-[2px] px-3.5 py-2.5 text-xs text-rose-200">
                {errorText}
              </div>
            )}

            {loading && (
              <div className="py-4 flex items-center justify-center gap-2 text-xs text-[#8E95A0]">
                <Loader2 className="w-4 h-4 animate-spin text-sky-400" />
                Создаю ссылку для входа…
              </div>
            )}

            {!loading && loginStatus === 'expired' && (
              <button
                type="button"
                onClick={() => void startStandaloneSession()}
                className="w-full py-2.5 px-3 rounded-[2px] bg-[#2AABEE] hover:bg-[#229ED9] text-white text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Создать новую ссылку
              </button>
            )}

            {!loading && loginSession?.ok && loginSession.deepLink && loginStatus !== 'expired' && (
              <div className="bg-[#111315] border border-[#262A30] rounded-[2px] p-3.5 space-y-2.5">
                <a
                  href={loginSession.deepLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full py-2.5 px-3 rounded-[2px] bg-[#2AABEE] hover:bg-[#229ED9] text-white text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors"
                >
                  <TelegramIcon className="w-4 h-4 shrink-0" />
                  Открыть @{loginSession.botUsername || botUsername || 'ironmantis_bot'} и нажать Start
                  <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                </a>

                {loginSession.command && (
                  <button
                    type="button"
                    onClick={() => handleCopyCommand(loginSession.command!)}
                    className="w-full py-2 px-3 rounded-[2px] bg-[#15181C] border border-[#262A30] hover:border-[#3A404A] text-[11px] font-mono text-[#D4D8DD] inline-flex items-center justify-between gap-2 transition-colors"
                  >
                    <span className="truncate">{loginSession.command}</span>
                    {copiedCmd ? (
                      <Check className="w-3.5 h-3.5 text-[#C6F02B] shrink-0" />
                    ) : (
                      <Copy className="w-3.5 h-3.5 text-[#5F6670] shrink-0" />
                    )}
                  </button>
                )}

                <div className="flex items-center justify-center gap-2 text-[11px] text-[#8E95A0]">
                  <Loader2 className="w-3 h-3 animate-spin text-sky-400" />
                  {loginStatus === 'awaiting_role'
                    ? 'Подтвердите вход в боте…'
                    : 'Ожидаю подтверждения в Telegram…'}
                </div>

                <div className="flex items-center justify-between gap-2 pt-1 border-t border-[#1E2227]">
                  <span className="text-[10px] text-[#5F6670]">
                    Уже зарегистрированы? В боте нажмите «🔄 Обновить»
                  </span>
                  <button
                    type="button"
                    onClick={() => void startStandaloneSession()}
                    className="inline-flex items-center gap-1 text-[10px] font-mono text-sky-300 hover:text-sky-200 shrink-0"
                  >
                    <RefreshCw className="w-3 h-3" />
                    Обновить
                  </button>
                </div>
              </div>
            )}

            <button
              type="button"
              onClick={() => {
                onClose();
                onSignInGoogle();
              }}
              className="w-full py-2.5 px-3 rounded-[2px] border border-[#262A30] bg-[#111315] hover:bg-[#1A1D21] hover:border-[#3A404A] text-[#ECEFF2] text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors"
            >
              <GoogleIcon className="w-4 h-4 shrink-0" />
              Войти через Google
            </button>
          </div>
        )}

        <div className="flex justify-end pt-2 border-t border-[#262A30]">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 text-xs font-medium text-[#D4D8DD] hover:text-[#ECEFF2] rounded-[2px]"
          >
            {justLinkedProfile ? 'Готово' : 'Закрыть'}
          </button>
        </div>
      </div>
    </div>
  );
}
