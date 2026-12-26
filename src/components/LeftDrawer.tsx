import { useEffect, useState } from 'react';
import {
  CalendarClock,
  Check,
  Cloud,
  Crosshair,
  Home,
  LogOut,
  Map,
  Trophy,
  Users,
  X,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import type { NavTab } from '../types';
import { TEAM_EMBLEM_URL } from '../types';
import { GoogleIcon, TelegramIcon } from './BrandIcons';

interface LeftDrawerProps {
  open: boolean;
  onClose: () => void;
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  user: User | null;
  onSignIn: () => void;
  onSignOut: () => void;
  onTelegramAuth: () => void;
  tgLinkedNickname?: string | null;
  isTeamMember: boolean;
  syncing: boolean;
}

const NAV_ITEMS: { id: NavTab; label: string; Icon: typeof Home }[] = [
  { id: 'home', label: 'Главная', Icon: Home },
  { id: 'roster', label: 'Состав', Icon: Users },
  { id: 'matches', label: 'Матчи', Icon: Trophy },
  { id: 'lobbies', label: 'Игры', Icon: CalendarClock },
  { id: 'draft', label: 'Драфт', Icon: Crosshair },
  { id: 'sandbox', label: 'Карта', Icon: Map },
];

export function LeftDrawer({
  open,
  onClose,
  activeTab,
  onSelectTab,
  user,
  onSignIn,
  onSignOut,
  onTelegramAuth,
  tgLinkedNickname,
  isTeamMember,
  syncing,
}: LeftDrawerProps) {
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  return (
    <div
      className={`fixed inset-0 z-50 transition-opacity duration-200 ${
        open ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
      }`}
      aria-hidden={!open}
    >
      <div
        onClick={onClose}
        className="absolute inset-0 bg-black/65 backdrop-blur-[2px]"
      />

      <aside
        role="dialog"
        aria-modal="true"
        aria-label="Меню"
        className={`relative z-10 h-full w-[264px] max-w-[82vw] bg-[#101419] flex flex-col shadow-2xl transition-transform duration-200 ease-out ${
          open ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-4 h-14 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-md overflow-hidden bg-[#181D24] shrink-0 flex items-center justify-center">
              {!imgFailed ? (
                <img
                  src={TEAM_EMBLEM_URL}
                  alt="Iron Mantis"
                  referrerPolicy="no-referrer"
                  onError={() => setImgFailed(true)}
                  className="w-full h-full object-cover"
                />
              ) : (
                <span className="font-display font-bold text-xs text-[#22C55E]">IM</span>
              )}
            </div>
            <span className="font-display text-lg font-semibold tracking-wider text-white whitespace-nowrap truncate">
              IRON MANTIS
            </span>
          </div>
          <button
            onClick={onClose}
            aria-label="Закрыть"
            className="w-9 h-9 inline-flex items-center justify-center rounded-lg text-[#9AA5B1] hover:text-white hover:bg-white/8 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Navigation tabs — icon + short label only */}
        <nav className="p-2.5 space-y-1">
          {NAV_ITEMS.filter((item) => item.id !== 'lobbies' || isTeamMember).map(
            ({ id, label, Icon }) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                onClick={() => {
                  onSelectTab(id);
                  onClose();
                }}
                className={`w-full flex items-center gap-3 px-3.5 py-3 rounded-xl text-sm font-medium transition-colors ${
                  active
                    ? 'bg-[#16A34A]/20 text-white'
                    : 'text-[#C4CCD4] hover:bg-white/5 hover:text-white'
                }`}
              >
                <Icon
                  className={`w-5 h-5 shrink-0 ${
                    active ? 'text-[#22C55E]' : 'text-[#83909E]'
                  }`}
                />
                <span>{label}</span>
              </button>
            );
          })}
        </nav>

        {/* Spacer pushes auth buttons to the bottom */}
        <div className="flex-1" />

        {/* Bottom Authorization section: Google & Telegram */}
        <div className="p-3 bg-[#0D1015] border-t border-white/6 shrink-0 space-y-2">
          {user ? (
            <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-white/[0.04]">
              <div className="flex items-center gap-2 min-w-0">
                <GoogleIcon className="w-4 h-4 shrink-0" />
                <span className="text-xs font-medium text-white truncate">
                  {user.displayName?.split(' ')[0] || user.email}
                </span>
                <Cloud
                  className={`w-3.5 h-3.5 shrink-0 ${syncing ? 'text-amber-400' : 'text-[#22C55E]'}`}
                />
              </div>
              <button
                onClick={onSignOut}
                aria-label="Выйти из Google"
                title="Выйти"
                className="w-8 h-8 inline-flex items-center justify-center rounded-lg text-[#9AA5B1] hover:text-red-400 hover:bg-white/8 shrink-0 transition-colors"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => {
                onClose();
                onSignIn();
              }}
              className="w-full flex items-center justify-center gap-2.5 px-3 py-2.5 text-xs font-semibold text-[#11151A] bg-white hover:bg-[#E6EAEF] rounded-lg transition-colors"
            >
              <GoogleIcon className="w-4 h-4 shrink-0" />
              <span>Авторизация через Google</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              onClose();
              onTelegramAuth();
            }}
            className={`w-full flex items-center justify-center gap-2.5 px-3 py-2.5 text-xs font-semibold rounded-lg transition-colors ${
              tgLinkedNickname
                ? 'bg-[#2AABEE]/18 hover:bg-[#2AABEE]/26 text-[#CBEBFF]'
                : 'bg-[#2AABEE]/16 hover:bg-[#2AABEE]/24 text-white'
            }`}
          >
            <TelegramIcon className="w-4 h-4 shrink-0" />
            {tgLinkedNickname ? (
              <>
                <span className="truncate">Telegram: {tgLinkedNickname}</span>
                <Check className="w-3.5 h-3.5 text-[#22C55E] shrink-0" />
              </>
            ) : (
              <span>Авторизация через Telegram</span>
            )}
          </button>
        </div>
      </aside>
    </div>
  );
}
