import { useEffect, useState } from 'react';
import {
  CalendarClock,
  Check,
  Cloud,
  Crosshair,
  Database,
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
import { PWAInstallButton } from './PWAInstallButton';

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
  isAdmin: boolean;
  onOpenBackup: () => void;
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
  isAdmin,
  onOpenBackup,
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
        className={`relative z-10 h-full w-[264px] max-w-[82vw] bg-[#131619] border-r border-[#262A30] flex flex-col transition-transform duration-200 ease-out ${
          open ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-4 h-14 border-b border-[#262A30] shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-7 h-7 rounded-[2px] overflow-hidden bg-black border border-[#323740] shrink-0 flex items-center justify-center">
              {!imgFailed ? (
                <img
                  src={TEAM_EMBLEM_URL}
                  alt="Iron Mantis"
                  referrerPolicy="no-referrer"
                  onError={() => setImgFailed(true)}
                  className="w-full h-full object-cover"
                />
              ) : (
                <span className="font-display font-bold text-[10px] text-[#C6F02B]">IM</span>
              )}
            </div>
            <span className="font-display text-sm font-extrabold tracking-[0.16em] uppercase text-[#ECEFF2] whitespace-nowrap truncate">
              Iron Mantis
            </span>
          </div>
          <button
            onClick={onClose}
            aria-label="Закрыть"
            className="w-8 h-8 inline-flex items-center justify-center rounded-[2px] text-[#8E95A0] hover:text-white hover:bg-[#1A1D21] transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Navigation tabs */}
        <nav className="py-1 divide-y divide-[#1E2227]">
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
                  className={`w-full flex items-center gap-3 px-4 py-3 text-[13px] font-medium transition-colors ${
                    active
                      ? 'bg-[#1A1D21] text-white'
                      : 'text-[#8E95A0] hover:bg-[#171A1E] hover:text-[#ECEFF2]'
                  }`}
                >
                  <Icon
                    className={`w-4 h-4 shrink-0 ${
                      active ? 'text-[#C6F02B]' : 'text-[#5F6670]'
                    }`}
                  />
                  <span>{label}</span>
                  {active && (
                    <span className="ml-auto w-1.5 h-1.5 bg-[#C6F02B]" />
                  )}
                </button>
              );
            }
          )}
        </nav>

        {/* Spacer pushes auth buttons to the bottom */}
        <div className="flex-1" />

        {/* Bottom Authorization section: Install, Backup, Google & Telegram */}
        <div className="p-3 bg-[#111315] border-t border-[#262A30] shrink-0 space-y-2">
          <PWAInstallButton variant="drawer" onAction={onClose} />
          {isAdmin && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenBackup();
              }}
              className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-semibold text-[#C6F02B] border border-[#C6F02B]/35 bg-[#C6F02B]/10 hover:bg-[#C6F02B]/15 hover:border-[#C6F02B]/60 rounded-[2px] transition-colors"
            >
              <Database className="w-3.5 h-3.5 shrink-0" />
              <span>Бэкап / Восстановить</span>
            </button>
          )}
          {user ? (
            <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-[2px] border border-[#262A30] bg-[#15181C]">
              <div className="flex items-center gap-2 min-w-0">
                <GoogleIcon className="w-4 h-4 shrink-0" />
                <span className="text-xs font-medium text-[#ECEFF2] truncate">
                  {user.displayName?.split(' ')[0] || user.email}
                </span>
                <Cloud
                  className={`w-3.5 h-3.5 shrink-0 ${syncing ? 'text-amber-400' : 'text-[#C6F02B]'}`}
                />
              </div>
              <button
                onClick={onSignOut}
                aria-label="Выйти из Google"
                title="Выйти"
                className="w-7 h-7 inline-flex items-center justify-center rounded-[2px] text-[#8E95A0] hover:text-red-400 hover:bg-[#1A1D21] shrink-0 transition-colors"
              >
                <LogOut className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => {
                onClose();
                onSignIn();
              }}
              className="w-full flex items-center justify-center gap-2.5 px-3 py-2.5 text-xs font-semibold text-[#111315] bg-[#ECEFF2] hover:bg-white rounded-[2px] transition-colors"
            >
              <GoogleIcon className="w-4 h-4 shrink-0" />
              <span>Войти через Google</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              onClose();
              onTelegramAuth();
            }}
            className="w-full flex items-center justify-center gap-2.5 px-3 py-2.5 text-xs font-semibold text-[#ECEFF2] border border-[#2E333B] bg-[#15181C] hover:border-[#4A525E] hover:bg-[#1A1D21] rounded-[2px] transition-colors"
          >
            <TelegramIcon className="w-4 h-4 shrink-0" />
            {tgLinkedNickname ? (
              <>
                <span className="truncate">{tgLinkedNickname}</span>
                <Check className="w-3.5 h-3.5 text-[#C6F02B] shrink-0" />
              </>
            ) : (
              <span>Войти через Telegram</span>
            )}
          </button>
        </div>
      </aside>
    </div>
  );
}
