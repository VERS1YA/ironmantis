import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown, Search } from 'lucide-react';

export interface TacticalSelectOption {
  value: string;
  label: string;
  icon?: ReactNode;
  meta?: string;
  searchText?: string;
}

type SelectAccent = 'lime' | 'sky' | 'rose' | 'amber' | 'orange';

const ACCENT_FOCUS: Record<SelectAccent, string> = {
  lime: 'border-[#C6F02B]',
  sky: 'border-sky-400',
  rose: 'border-rose-400',
  amber: 'border-amber-400',
  orange: 'border-orange-400',
};

const ACCENT_SELECTED: Record<SelectAccent, string> = {
  lime: 'bg-[#C6F02B]/12 text-[#C6F02B]',
  sky: 'bg-sky-500/15 text-sky-300',
  rose: 'bg-rose-500/15 text-rose-300',
  amber: 'bg-amber-500/15 text-amber-200',
  orange: 'bg-orange-500/15 text-orange-200',
};

const ACCENT_TEXT: Record<SelectAccent, string> = {
  lime: 'text-[#ECEFF2]',
  sky: 'text-[#ECEFF2]',
  rose: 'text-[#ECEFF2]',
  amber: 'text-amber-200',
  orange: 'text-orange-200',
};

interface TacticalSelectProps {
  value: string;
  onChange: (value: string) => void;
  options: TacticalSelectOption[];
  placeholder?: string;
  ariaLabel?: string;
  accent?: SelectAccent;
  searchable?: boolean;
  searchPlaceholder?: string;
  className?: string;
  buttonClassName?: string;
  menuMinWidth?: number;
  compact?: boolean;
  uppercase?: boolean;
}

interface MenuCoords {
  top?: number;
  bottom?: number;
  left: number;
  width: number;
  maxHeight: number;
}

export function TacticalSelect({
  value,
  onChange,
  options,
  placeholder = 'Выбрать...',
  ariaLabel,
  accent = 'lime',
  searchable = false,
  searchPlaceholder = 'Поиск...',
  className = '',
  buttonClassName = '',
  menuMinWidth = 160,
  compact = false,
  uppercase = false,
}: TacticalSelectProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [coords, setCoords] = useState<MenuCoords | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  const selected = useMemo(
    () => options.find((opt) => opt.value === value) || null,
    [options, value]
  );

  const filteredOptions = useMemo(() => {
    if (!searchable) return options;
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter((opt) => {
      if (opt.label.toLowerCase().includes(q)) return true;
      if (opt.meta && opt.meta.toLowerCase().includes(q)) return true;
      if (opt.searchText && opt.searchText.toLowerCase().includes(q)) return true;
      return false;
    });
  }, [options, query, searchable]);

  const updatePosition = () => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const margin = 8;
    const gap = 4;

    const desiredWidth = Math.min(Math.max(rect.width, menuMinWidth), vw - margin * 2);
    let left = rect.left;
    if (left + desiredWidth > vw - margin) {
      left = Math.max(margin, vw - margin - desiredWidth);
    }

    const spaceBelow = vh - rect.bottom - margin - gap;
    const spaceAbove = rect.top - margin - gap;
    const estimatedHeight = Math.min(searchable ? 320 : 280, options.length * 36 + (searchable ? 46 : 8));

    if (spaceBelow >= Math.min(estimatedHeight, 180) || spaceBelow >= spaceAbove) {
      setCoords({
        top: rect.bottom + gap,
        left,
        width: desiredWidth,
        maxHeight: Math.max(120, Math.min(320, spaceBelow)),
      });
    } else {
      setCoords({
        bottom: vh - rect.top + gap,
        left,
        width: desiredWidth,
        maxHeight: Math.max(120, Math.min(320, spaceAbove)),
      });
    }
  };

  useEffect(() => {
    if (!open) return;
    updatePosition();

    if (searchable) {
      window.setTimeout(() => searchRef.current?.focus(), 0);
    }

    const handlePointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        triggerRef.current?.contains(target) ||
        menuRef.current?.contains(target)
      ) {
        return;
      }
      setOpen(false);
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setOpen(false);
        triggerRef.current?.focus();
      }
    };

    const handleScroll = (e: Event) => {
      if (menuRef.current && e.target instanceof Node && menuRef.current.contains(e.target)) {
        return;
      }
      updatePosition();
    };

    const handleResize = () => updatePosition();

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    window.addEventListener('scroll', handleScroll, true);
    window.addEventListener('resize', handleResize);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('scroll', handleScroll, true);
      window.removeEventListener('resize', handleResize);
    };
  }, [open, searchable, options.length]);

  useEffect(() => {
    if (!open) setQuery('');
  }, [open]);

  const handleSelect = (val: string) => {
    onChange(val);
    setOpen(false);
    triggerRef.current?.focus();
  };

  const sizeClass = compact
    ? 'h-7 px-2 text-[10px] font-mono tracking-[0.05em]'
    : 'h-9 px-2.5 text-xs';

  return (
    <div className={`relative min-w-0 ${className}`}>
      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={ariaLabel}
        onClick={() => setOpen((prev) => !prev)}
        className={`w-full inline-flex items-center justify-between gap-2 bg-[#15181C] border rounded-[2px] transition-colors focus:outline-none overflow-hidden ${sizeClass} ${
          open
            ? ACCENT_FOCUS[accent]
            : 'border-[#2E333B] hover:border-[#464D58]'
        } ${uppercase ? 'uppercase' : ''} ${buttonClassName}`}
      >
        <span className="flex items-center gap-1.5 min-w-0 flex-1 text-left">
          {selected?.icon && (
            <span className="shrink-0 inline-flex items-center justify-center">
              {selected.icon}
            </span>
          )}
          <span
            className={`truncate ${
              selected ? ACCENT_TEXT[accent] : 'text-[#5F6670]'
            }`}
          >
            {selected ? selected.label : placeholder}
          </span>
        </span>
        <ChevronDown
          className={`w-3.5 h-3.5 shrink-0 text-[#8E95A0] transition-transform duration-150 ${
            open ? 'rotate-180 text-[#ECEFF2]' : ''
          }`}
        />
      </button>

      {open &&
        coords &&
        createPortal(
          <div
            ref={menuRef}
            role="listbox"
            style={{
              position: 'fixed',
              top: coords.top,
              bottom: coords.bottom,
              left: coords.left,
              width: coords.width,
              maxHeight: coords.maxHeight,
            }}
            className="z-[90] flex flex-col bg-[#15181C] border border-[#2E333B] rounded-[2px] shadow-[0_12px_32px_rgba(0,0,0,0.65)] overflow-hidden"
          >
            {searchable && (
              <div className="p-1.5 border-b border-[#262A30] bg-[#131619] shrink-0">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-[#5F6670] absolute left-2 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    ref={searchRef}
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder={searchPlaceholder}
                    className="w-full h-7 pl-7 pr-2 text-xs bg-[#111315] border border-[#262A30] rounded-[2px] text-[#ECEFF2] placeholder:text-[#5F6670] focus:outline-none focus:border-[#C6F02B]"
                  />
                </div>
              </div>
            )}

            <div className="flex-1 overflow-y-auto p-1 space-y-0.5 overscroll-contain">
              {filteredOptions.length === 0 ? (
                <div className="px-2.5 py-3 text-center text-[11px] text-[#5F6670]">
                  Ничего не найдено
                </div>
              ) : (
                filteredOptions.map((opt) => {
                  const isActive = opt.value === value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      role="option"
                      aria-selected={isActive}
                      onClick={() => handleSelect(opt.value)}
                      className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-[2px] text-left text-xs transition-colors ${
                        isActive
                          ? ACCENT_SELECTED[accent]
                          : 'text-[#D4D8DD] hover:bg-[#1E2228] hover:text-[#ECEFF2]'
                      }`}
                    >
                      <span className="flex items-center gap-2 min-w-0 flex-1">
                        {opt.icon && (
                          <span className="shrink-0 inline-flex items-center justify-center">
                            {opt.icon}
                          </span>
                        )}
                        <span className="truncate font-medium">{opt.label}</span>
                        {opt.meta && (
                          <span className="text-[10px] font-mono text-[#6F7782] shrink-0">
                            {opt.meta}
                          </span>
                        )}
                      </span>
                      {isActive && <Check className="w-3.5 h-3.5 shrink-0" />}
                    </button>
                  );
                })
              )}
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
