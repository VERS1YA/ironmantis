import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Search, X } from 'lucide-react';
import { CHAMPIONS } from '../data/champions';
import type { LaneRole } from '../types';
import { ROLE_SHORT } from '../types';
import { ChampionBadge } from './ChampionBadge';
import { RoleIcon } from './RoleIcon';

const SORTED_CHAMPIONS = [...CHAMPIONS].sort((a, b) => a.name.localeCompare(b.name, 'ru'));

export type PickerAccent = 'lime' | 'sky' | 'rose';

export interface UsedChampionTag {
  label: string;
  tone?: 'lime' | 'sky' | 'rose' | 'muted';
}

interface ChampionPickerModalProps {
  open: boolean;
  title: string;
  selectedId: string;
  clearLabel?: string;
  accent?: PickerAccent;
  initialRole?: 'all' | LaneRole;
  usedTags?: Record<string, UsedChampionTag>;
  onSelect: (championId: string) => void;
  onClose: () => void;
}

const ACCENT_RING: Record<PickerAccent, string> = {
  lime: 'bg-[#C6F02B]/15 border-[#C6F02B] text-[#ECEFF2]',
  sky: 'bg-sky-500/15 border-sky-400 text-[#ECEFF2]',
  rose: 'bg-rose-500/15 border-rose-400 text-[#ECEFF2]',
};

const ACCENT_CHECK: Record<PickerAccent, string> = {
  lime: 'bg-[#C6F02B] text-[#111315]',
  sky: 'bg-sky-400 text-[#111315]',
  rose: 'bg-rose-400 text-[#111315]',
};

const ACCENT_DOT: Record<PickerAccent, string> = {
  lime: 'bg-[#C6F02B]',
  sky: 'bg-sky-400',
  rose: 'bg-rose-400',
};

const ACCENT_FOCUS: Record<PickerAccent, string> = {
  lime: 'focus:border-[#C6F02B]',
  sky: 'focus:border-sky-400',
  rose: 'focus:border-rose-400',
};

const ACCENT_FILTER_ACTIVE: Record<PickerAccent, string> = {
  lime: 'bg-[#C6F02B] border-[#C6F02B] text-[#111315] font-bold',
  sky: 'bg-sky-400 border-sky-400 text-[#111315] font-bold',
  rose: 'bg-rose-400 border-rose-400 text-[#111315] font-bold',
};

const USED_TAG_CLASSES: Record<NonNullable<UsedChampionTag['tone']>, string> = {
  lime: 'bg-[#C6F02B]/20 text-[#C6F02B] border-[#C6F02B]/40',
  sky: 'bg-sky-500/20 text-sky-300 border-sky-400/40',
  rose: 'bg-rose-500/20 text-rose-300 border-rose-400/40',
  muted: 'bg-[#1A1D21] text-[#8E95A0] border-[#2E333B]',
};

export function ChampionPickerModal({
  open,
  title,
  selectedId,
  clearLabel = 'Без чемпиона',
  accent = 'lime',
  initialRole = 'all',
  usedTags,
  onSelect,
  onClose,
}: ChampionPickerModalProps) {
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<'all' | LaneRole>(initialRole);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setSearch('');
    setRoleFilter(initialRole);
    const isDesktop =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(pointer: fine)').matches;
    if (!isDesktop) return;
    const timer = window.setTimeout(() => {
      inputRef.current?.focus();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [open, initialRole, title]);

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    document.addEventListener('keydown', handleKey, true);
    return () => document.removeEventListener('keydown', handleKey, true);
  }, [open, onClose]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return SORTED_CHAMPIONS.filter((c) => {
      if (roleFilter !== 'all' && !c.roles.includes(roleFilter)) return false;
      if (q && !c.name.toLowerCase().includes(q) && !c.nameEn.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [search, roleFilter]);

  if (!open) return null;

  const pick = (id: string) => {
    onSelect(id);
    onClose();
  };

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-[80] flex items-center justify-center p-2 sm:p-4 bg-black/80"
    >
      <div className="w-full max-w-4xl bg-[#15181C] border border-[#2E333B] rounded-[2px] flex flex-col max-h-[88dvh] sm:max-h-[84vh] overflow-hidden shadow-[0_24px_64px_rgba(0,0,0,0.75)]">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-4 sm:px-5 py-3 border-b border-[#262A30] bg-[#131619] shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className={`w-2 h-2 rounded-[1px] shrink-0 ${ACCENT_DOT[accent]}`} />
            <h3 className="font-display text-sm sm:text-base font-bold uppercase tracking-[0.05em] text-[#ECEFF2] truncate">
              {title}
            </h3>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {selectedId && (
              <button
                type="button"
                onClick={() => pick('')}
                className="h-8 px-3 text-[11px] font-mono uppercase tracking-[0.05em] text-rose-300 bg-[#111315] border border-rose-500/40 hover:bg-rose-500/15 hover:border-rose-400 rounded-[2px] transition-colors"
              >
                {clearLabel}
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Закрыть"
              className="w-8 h-8 inline-flex items-center justify-center rounded-[2px] text-[#8E95A0] hover:text-[#ECEFF2] hover:bg-[#1A1D21] transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Search + Role filters */}
        <div className="px-4 sm:px-5 py-3 space-y-2.5 border-b border-[#262A30] bg-[#14171B] shrink-0">
          <div className="relative">
            <Search className="w-4 h-4 text-[#5F6670] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              ref={inputRef}
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  if (filtered.length === 1) pick(filtered[0].id);
                }
              }}
              placeholder="Поиск героя (рус / eng)..."
              className={`w-full h-10 pl-9 pr-9 text-sm bg-[#111315] border border-[#2E333B] rounded-[2px] text-[#ECEFF2] placeholder:text-[#5F6670] focus:outline-none ${ACCENT_FOCUS[accent]}`}
            />
            {search && (
              <button
                type="button"
                onClick={() => {
                  setSearch('');
                  inputRef.current?.focus();
                }}
                aria-label="Очистить поиск"
                className="w-7 h-7 inline-flex items-center justify-center rounded-[2px] text-[#8E95A0] hover:text-[#ECEFF2] absolute right-1.5 top-1/2 -translate-y-1/2"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="flex items-center justify-between gap-2">
            <div className="flex gap-1.5 overflow-x-auto pb-0.5">
              {(['all', 'top', 'jungle', 'mid', 'adc', 'sup'] as const).map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setRoleFilter(r)}
                  className={`inline-flex items-center gap-1.5 h-8 px-2.5 text-[11px] font-mono uppercase tracking-[0.05em] rounded-[2px] border transition-colors whitespace-nowrap shrink-0 ${
                    roleFilter === r
                      ? ACCENT_FILTER_ACTIVE[accent]
                      : 'bg-[#111315] border-[#262A30] text-[#8E95A0] hover:text-[#ECEFF2] hover:border-[#3A404A]'
                  }`}
                >
                  {r === 'all' ? 'Все' : <RoleIcon role={r} className="w-3.5 h-3.5" />}
                  {r !== 'all' && <span>{ROLE_SHORT[r]}</span>}
                </button>
              ))}
            </div>
            <span className="hidden sm:inline text-[11px] font-mono tabular-nums text-[#5F6670] shrink-0">
              {filtered.length}
            </span>
          </div>
        </div>

        {/* Champion portrait grid */}
        <div className="flex-1 overflow-y-auto p-3 sm:p-4 overscroll-contain min-h-[260px]">
          {filtered.length === 0 ? (
            <div className="h-48 flex flex-col items-center justify-center gap-2 text-center">
              <div className="text-sm text-[#8E95A0]">Герой не найден</div>
              {(search || roleFilter !== 'all') && (
                <button
                  type="button"
                  onClick={() => {
                    setSearch('');
                    setRoleFilter('all');
                    inputRef.current?.focus();
                  }}
                  className="px-3 py-1.5 text-[11px] font-mono uppercase tracking-[0.05em] text-[#ECEFF2] bg-[#1A1D21] border border-[#2E333B] hover:border-[#464D58] rounded-[2px]"
                >
                  Сбросить фильтры
                </button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-4 sm:grid-cols-7 md:grid-cols-8 lg:grid-cols-10 gap-1.5">
              {filtered.map((champ) => {
                const isSelected = champ.id === selectedId;
                const usedTag = !isSelected ? usedTags?.[champ.id] : undefined;
                return (
                  <button
                    key={champ.id}
                    type="button"
                    onClick={() => pick(champ.id)}
                    title={`${champ.name} (${champ.nameEn})`}
                    className={`relative flex flex-col items-center gap-1 p-1.5 rounded-[2px] border text-center transition-colors ${
                      isSelected
                        ? ACCENT_RING[accent]
                        : usedTag
                        ? 'bg-[#111315]/60 border-[#1E2227] text-[#8E95A0] hover:border-[#3A404A] hover:text-[#ECEFF2]'
                        : 'bg-[#111315] border-[#262A30] text-[#ECEFF2] hover:border-[#464D58] hover:bg-[#1A1D21]'
                    }`}
                  >
                    {isSelected && (
                      <span
                        className={`absolute top-0.5 right-0.5 z-10 w-3.5 h-3.5 rounded-[2px] inline-flex items-center justify-center ${ACCENT_CHECK[accent]}`}
                      >
                        <Check className="w-2.5 h-2.5 stroke-[3]" />
                      </span>
                    )}
                    {usedTag && (
                      <span
                        className={`absolute top-0.5 right-0.5 z-10 px-1 py-[1px] text-[8px] font-mono font-bold leading-none rounded-[2px] border ${
                          USED_TAG_CLASSES[usedTag.tone || 'muted']
                        }`}
                      >
                        {usedTag.label}
                      </span>
                    )}
                    <ChampionBadge
                      champion={champ}
                      size="xs"
                      muted={Boolean(usedTag)}
                    />
                    <span className="text-[10px] leading-tight font-medium truncate max-w-full">
                      {champ.name}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}
