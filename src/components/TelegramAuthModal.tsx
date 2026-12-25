import { useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import { Check, Copy, ExternalLink, Loader2, X } from 'lucide-react';
import { createTelegramAuthCode, type TelegramAuthCodeResult } from '../lib/telegram';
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
}: TelegramAuthModalProps) {
  const [authCode, setAuthCode] = useState<TelegramAuthCodeResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [selectedPlayerId, setSelectedPlayerId] = useState('');
  const [copiedCmd, setCopiedCmd] = useState(false);

  useEffect(() => {
    if (!open) return;
    setAuthCode(null);
    setErrorText(null);
    setCopiedCmd(false);
    setSelectedPlayerId(myTelegramLink?.playerId || '');

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, myTelegramLink?.playerId, onClose]);

  if (!open) return null;

  const handleSelectProfile = async (player: PlayerProfile) => {
    setSelectedPlayerId(player.id);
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

  const directBotLink = botUsername
    ? `https://t.me/${botUsername}?start=auth`
    : 'https://t.me/ironmantis_bot?start=auth';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-[2px]"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-sm bg-[#12161B] rounded-2xl p-5 space-y-4 shadow-2xl">
        <div className="flex items-start justify-between gap-2">
          <div className="space-y-1">
            <h3 className="font-display text-lg font-semibold text-white inline-flex items-center gap-2">
              <TelegramIcon className="w-5 h-5 shrink-0" />
              Авторизация в Telegram
            </h3>
            <p className="text-xs text-[#9AA5B1] leading-relaxed">
              {user
                ? 'Выберите свой профиль и подтвердите в Telegram — после этого реакции (👍/🤔/👎) автоматически отметят вас и вашу роль.'
                : 'Откройте бота для выбора роли в Telegram или сначала войдите через Google, чтобы связать аккаунт сайта и Telegram.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрыть"
            className="w-8 h-8 inline-flex items-center justify-center rounded-lg text-[#9AA5B1] hover:text-white hover:bg-white/8 shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {!tgConfigured ? (
          <div className="bg-amber-500/12 rounded-xl px-3.5 py-3 text-xs text-amber-200 leading-relaxed">
            Telegram-бот сейчас не подключён. Проверьте настройки интеграции бота.
          </div>
        ) : user ? (
          <>
            {myTelegramLink && !authCode?.ok && (
              <div className="bg-[#16A34A]/16 rounded-xl px-3.5 py-2.5 flex items-center gap-2.5 text-xs text-[#86EFAC]">
                <Check className="w-4 h-4 shrink-0" />
                <span>
                  Сейчас привязан: <b className="text-white">{myTelegramLink.nickname}</b> (
                  {getRoleLabel(myTelegramLink.role)})
                  {myTelegramLink.tgName && myTelegramLink.tgName !== myTelegramLink.nickname
                    ? ` · TG: ${myTelegramLink.tgName}`
                    : ''}
                </span>
              </div>
            )}

            <div className="grid grid-cols-2 gap-2">
              {players.map((p) => {
                const roleKey: LobbyRole = p.isSub ? 'sub' : p.role;
                const active = selectedPlayerId === p.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    disabled={loading}
                    onClick={() => handleSelectProfile(p)}
                    className={`p-2.5 rounded-xl flex items-center gap-2.5 text-left transition-colors ${
                      active
                        ? 'bg-[#16A34A]/24 ring-1 ring-[#22C55E]/60'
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
                        {getRoleLabel(roleKey)}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>

            {errorText && (
              <div className="bg-red-950/60 rounded-xl px-3.5 py-2.5 text-xs text-red-200">
                {errorText}
              </div>
            )}

            {loading && (
              <div className="py-2 flex items-center justify-center gap-2 text-xs text-[#9AA5B1]">
                <Loader2 className="w-4 h-4 animate-spin text-[#2AABEE]" />
                Создаю одноразовую ссылку…
              </div>
            )}

            {!loading && authCode?.ok && authCode.deepLink && (
              <div className="bg-[#0B0E11] rounded-xl p-3.5 space-y-2.5">
                <a
                  href={authCode.deepLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full py-2.5 px-3 rounded-xl bg-[#2AABEE] hover:bg-[#229ED9] text-white text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors"
                >
                  <TelegramIcon className="w-4 h-4 shrink-0" />
                  Открыть @{authCode.botUsername} и нажать Start
                  <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                </a>

                {authCode.command && (
                  <button
                    type="button"
                    onClick={() => handleCopyCommand(authCode.command!)}
                    className="w-full py-2 px-3 rounded-lg bg-[#12161B] hover:bg-[#181D24] text-[11px] font-mono text-[#C4CCD4] inline-flex items-center justify-between gap-2 transition-colors"
                  >
                    <span className="truncate">{authCode.command}</span>
                    {copiedCmd ? (
                      <Check className="w-3.5 h-3.5 text-[#22C55E] shrink-0" />
                    ) : (
                      <Copy className="w-3.5 h-3.5 text-[#7A8694] shrink-0" />
                    )}
                  </button>
                )}

                <p className="text-[11px] text-[#7A8694] text-center">
                  Ссылка действует 10 минут и срабатывает один раз
                </p>
              </div>
            )}
          </>
        ) : (
          <div className="space-y-2.5">
            <a
              href={directBotLink}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full py-2.5 px-3 rounded-xl bg-[#2AABEE] hover:bg-[#229ED9] text-white text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors"
            >
              <TelegramIcon className="w-4 h-4 shrink-0" />
              Открыть @{botUsername || 'ironmantis_bot'}
              <ExternalLink className="w-3.5 h-3.5 shrink-0" />
            </a>

            <button
              type="button"
              onClick={() => {
                onClose();
                onSignInGoogle();
              }}
              className="w-full py-2.5 px-3 rounded-xl bg-[#1A2028] hover:bg-[#222A34] text-white text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors"
            >
              <GoogleIcon className="w-4 h-4 shrink-0" />
              Связать через Google
            </button>
          </div>
        )}

        <div className="flex justify-end pt-1">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-medium text-[#C4CCD4] hover:text-white rounded-lg"
          >
            Закрыть
          </button>
        </div>
      </div>
    </div>
  );
}
