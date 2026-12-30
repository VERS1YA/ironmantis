import { useState } from 'react';
import { createPortal } from 'react-dom';
import { Download, Share, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { TEAM_EMBLEM_URL } from '../types';

interface PWAInstallButtonProps {
  variant?: 'drawer' | 'header';
  onAction?: () => void;
}

export function PWAInstallButton({ variant = 'drawer', onAction }: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  const handleInstallClick = async () => {
    if (isInstallable) {
      await install();
      onAction?.();
      return;
    }
    if (isIOS) {
      setShowIOSGuide(true);
    }
  };

  if (!isInstallable && !isIOS) {
    return null;
  }

  const label = isInstallable ? 'Установить приложение' : 'На экран «Домой»';

  return (
    <>
      {variant === 'header' ? (
        <button
          type="button"
          onClick={() => void handleInstallClick()}
          title={label}
          aria-label={label}
          className="w-9 h-9 sm:w-auto sm:h-8 sm:px-3 inline-flex items-center justify-center gap-1.5 text-[11px] font-mono font-semibold uppercase tracking-[0.06em] text-[#D4D8DD] border border-[#2E333B] bg-[#15181C] hover:border-[#C6F02B]/50 hover:text-[#C6F02B] rounded-[2px] transition-colors whitespace-nowrap shrink-0"
        >
          {isInstallable ? (
            <Download className="w-3.5 h-3.5 shrink-0" />
          ) : (
            <Smartphone className="w-3.5 h-3.5 shrink-0" />
          )}
          <span className="hidden lg:inline">{isInstallable ? 'Приложение' : 'На экран'}</span>
        </button>
      ) : (
        <button
          type="button"
          onClick={() => void handleInstallClick()}
          className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-semibold text-[#ECEFF2] border border-[#2E333B] bg-[#15181C] hover:border-[#C6F02B]/55 hover:text-[#C6F02B] rounded-[2px] transition-colors"
        >
          {isInstallable ? (
            <Download className="w-3.5 h-3.5 shrink-0" />
          ) : (
            <Smartphone className="w-3.5 h-3.5 shrink-0" />
          )}
          <span>{label}</span>
        </button>
      )}

      {showIOSGuide &&
        createPortal(
          <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/75 backdrop-blur-[2px] p-4">
            <div
              role="dialog"
              aria-modal="true"
              aria-label="Установка на iPhone и iPad"
              className="w-full max-w-sm bg-[#15181C] border border-[#262A30] rounded-[2px] overflow-hidden"
            >
              <div className="flex items-center justify-between px-4 py-3 bg-[#131619] border-b border-[#262A30]">
                <div className="flex items-center gap-2.5">
                  <img
                    src={TEAM_EMBLEM_URL}
                    alt="Iron Mantis"
                    className="w-6 h-6 rounded-[2px] object-cover border border-[#323740]"
                  />
                  <h3 className="font-display text-sm font-bold uppercase tracking-[0.06em] text-[#ECEFF2]">
                    Установка на iOS
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  aria-label="Закрыть"
                  className="w-7 h-7 inline-flex items-center justify-center rounded-[2px] text-[#8E95A0] hover:text-white hover:bg-[#1A1D21]"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-4 space-y-3 text-xs text-[#D4D8DD] leading-relaxed">
                <p>
                  Чтобы открывать <span className="text-[#ECEFF2] font-semibold">Iron Mantis</span>{' '}
                  как отдельное приложение с логотипом на главном экране:
                </p>
                <ol className="space-y-2 list-decimal list-inside text-[#D4D8DD]">
                  <li>
                    Нажмите кнопку{' '}
                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[2px] bg-[#111315] border border-[#262A30] text-[#C6F02B] font-mono text-[11px] align-middle">
                      <Share className="w-3 h-3" /> Поделиться
                    </span>{' '}
                    в нижней панели Safari.
                  </li>
                  <li>
                    Прокрутите меню вниз и выберите{' '}
                    <span className="text-[#ECEFF2] font-semibold">На экран «Домой»</span>.
                  </li>
                  <li>
                    Нажмите <span className="text-[#C6F02B] font-semibold">Добавить</span> в правом
                    верхнем углу.
                  </li>
                </ol>
              </div>

              <div className="px-4 py-3 bg-[#131619] border-t border-[#262A30] flex justify-end">
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  className="px-4 py-1.5 text-xs font-mono font-bold uppercase tracking-[0.06em] text-[#111315] bg-[#C6F02B] hover:bg-[#D4F750] rounded-[2px]"
                >
                  Понятно
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </>
  );
}
