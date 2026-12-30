import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../hooks/usePWAInstall';

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-[70px] md:bottom-4 left-3 right-3 sm:right-auto sm:left-4 z-50 max-w-sm flex items-center gap-2 px-3 py-2 rounded-[2px] bg-[#15181C] border border-amber-500/45 text-amber-200 text-xs font-medium shadow-lg"
    >
      <WifiOff className="w-3.5 h-3.5 text-amber-400 shrink-0" />
      <span>Нет соединения — показаны сохранённые данные</span>
    </div>
  );
}
