import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Download, Flame, Loader2, Pencil, Plus, Search, Send, Trash2, X } from 'lucide-react';
import { CHAMPIONS, getChampion } from '../data/champions';
import { downloadMetaCardPng, sendMetaCardApi } from '../lib/telegram';
import type { LaneRole, MetaCategoryKey, MetaListData } from '../types';
import {
  MAX_META_CATEGORY_SIZE,
  META_CATEGORY_META,
  META_CATEGORY_ORDER,
  ROLE_SHORT,
} from '../types';
import { ChampionBadge } from './ChampionBadge';
import { RoleIcon } from './RoleIcon';

const SORTED_CHAMPIONS = [...CHAMPIONS].sort((a, b) => a.name.localeCompare(b.name, 'ru'));

interface MetaViewProps {
  meta: MetaListData;
  isAdmin: boolean;
  onUpdateMeta: (next: MetaListData) => void;
  saveError?: string | null;
  onClearSaveError?: () => void;
}

export function MetaView({
  meta,
  isAdmin,
  onUpdateMeta,
  saveError,
  onClearSaveError,
}: MetaViewProps) {
  const [boardSearch, setBoardSearch] = useState('');
  const [pickerCategory, setPickerCategory] = useState<MetaCategoryKey | null>(null);
  const [pickerSearch, setPickerSearch] = useState('');
  const [pickerRoleFilter, setPickerRoleFilter] = useState<'all' | LaneRole>('all');
  const [selectedChampId, setSelectedChampId] = useState<string | null>(null);
  const [dragChamp, setDragChamp] = useState<{ id: string; from: MetaCategoryKey } | null>(null);
  const [dropCategory, setDropCategory] = useState<MetaCategoryKey | null>(null);
  const [editingPatch, setEditingPatch] = useState(false);
  const [patchDraft, setPatchDraft] = useState(meta.patch || '');
  const [downloadingCard, setDownloadingCard] = useState(false);
  const [sendingCard, setSendingCard] = useState(false);
  const [cardNotice, setCardNotice] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const pickerSearchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!editingPatch) {
      setPatchDraft(meta.patch || '');
    }
  }, [meta.patch, editingPatch]);

  useEffect(() => {
    if (!pickerCategory) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPickerCategory(null);
    };
    window.addEventListener('keydown', onKey);
    const isDesktop =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(pointer: fine)').matches;
    const t = isDesktop
      ? window.setTimeout(() => pickerSearchRef.current?.focus(), 0)
      : undefined;
    return () => {
      window.removeEventListener('keydown', onKey);
      if (t !== undefined) window.clearTimeout(t);
    };
  }, [pickerCategory]);

  useEffect(() => {
    if (!selectedChampId) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSelectedChampId(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selectedChampId]);

  const champCategoryMap = useMemo(() => {
    const map: Record<string, MetaCategoryKey> = {};
    for (const cat of META_CATEGORY_ORDER) {
      for (const id of meta.categories[cat]) {
        map[id] = cat;
      }
    }
    return map;
  }, [meta.categories]);

  const totalCount = useMemo(
    () => META_CATEGORY_ORDER.reduce((sum, cat) => sum + meta.categories[cat].length, 0),
    [meta.categories]
  );

  const normalizedBoardSearch = boardSearch.trim().toLowerCase();

  const filteredPickerChampions = useMemo(() => {
    const q = pickerSearch.trim().toLowerCase();
    return SORTED_CHAMPIONS.filter((c) => {
      if (pickerRoleFilter !== 'all' && !c.roles.includes(pickerRoleFilter)) return false;
      if (q && !c.name.toLowerCase().includes(q) && !c.nameEn.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [pickerSearch, pickerRoleFilter]);

  const openPicker = (category: MetaCategoryKey = 'first_pick') => {
    if (!isAdmin) return;
    setPickerCategory(category);
    setPickerSearch('');
    setPickerRoleFilter('all');
  };

  const setChampionCategory = (champId: string, target: MetaCategoryKey) => {
    if (!isAdmin) return;
    const currentCat = champCategoryMap[champId];
    if (currentCat === target) return;
    if (meta.categories[target].length >= MAX_META_CATEGORY_SIZE) return;
    const nextCategories = { ...meta.categories };
    for (const cat of META_CATEGORY_ORDER) {
      nextCategories[cat] = nextCategories[cat].filter((id) => id !== champId);
    }
    nextCategories[target] = [...nextCategories[target], champId];
    onUpdateMeta({
      ...meta,
      categories: nextCategories,
      updatedAt: new Date().toISOString(),
    });
  };

  const toggleChampionInCategory = (champId: string, target: MetaCategoryKey) => {
    if (!isAdmin) return;
    if (champCategoryMap[champId] === target) {
      removeChampion(champId);
    } else {
      setChampionCategory(champId, target);
    }
  };

  const removeChampion = (champId: string) => {
    if (!isAdmin) return;
    const nextCategories = { ...meta.categories };
    let changed = false;
    for (const cat of META_CATEGORY_ORDER) {
      const filtered = nextCategories[cat].filter((id) => id !== champId);
      if (filtered.length !== nextCategories[cat].length) changed = true;
      nextCategories[cat] = filtered;
    }
    if (!changed) return;
    onUpdateMeta({
      ...meta,
      categories: nextCategories,
      updatedAt: new Date().toISOString(),
    });
    if (selectedChampId === champId) setSelectedChampId(null);
  };

  const savePatch = () => {
    if (!isAdmin) return;
    const clean = patchDraft.trim().slice(0, 24);
    setEditingPatch(false);
    if (clean === (meta.patch || '')) return;
    onUpdateMeta({
      ...meta,
      patch: clean,
      updatedAt: new Date().toISOString(),
    });
  };

  const handleDropOnCategory = (target: MetaCategoryKey) => {
    if (!isAdmin || !dragChamp) return;
    if (dragChamp.from !== target) {
      setChampionCategory(dragChamp.id, target);
    }
    setDragChamp(null);
    setDropCategory(null);
  };

  const showCardNotice = (kind: 'ok' | 'error', text: string) => {
    setCardNotice({ kind, text });
    window.setTimeout(() => {
      setCardNotice((prev) => (prev && prev.text === text ? null : prev));
    }, 5000);
  };

  const handleDownloadCard = async () => {
    if (downloadingCard || totalCount === 0) return;
    setDownloadingCard(true);
    const res = await downloadMetaCardPng(meta.patch);
    setDownloadingCard(false);
    if (!res.ok) {
      showCardNotice('error', res.message || 'Не удалось скачать PNG-карточку меты');
    }
  };

  const handleSendCard = async () => {
    if (!isAdmin || sendingCard || totalCount === 0) return;
    setSendingCard(true);
    const res = await sendMetaCardApi();
    setSendingCard(false);
    if (!res.ok) {
      showCardNotice('error', res.message || 'Не удалось отправить карточку меты в Telegram');
      return;
    }
    showCardNotice('ok', res.message || 'Карточка меты отправлена в чат команды');
  };

  const selectedChampion = selectedChampId ? getChampion(selectedChampId) : undefined;
  const selectedChampionCategory = selectedChampId ? champCategoryMap[selectedChampId] : undefined;

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[#262A30]">
        <div className="flex flex-wrap items-center gap-2.5 min-w-0">
          <div className="flex items-center gap-2">
            <Flame className="w-5 h-5 text-[#C6F02B] shrink-0" />
            <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-[0.02em] text-[#ECEFF2] leading-none">
              Мета
            </h1>
          </div>

          {isAdmin && editingPatch ? (
            <div className="flex items-center gap-1.5">
              <input
                type="text"
                autoFocus
                maxLength={24}
                value={patchDraft}
                onChange={(e) => setPatchDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') savePatch();
                  if (e.key === 'Escape') {
                    setPatchDraft(meta.patch || '');
                    setEditingPatch(false);
                  }
                }}
                placeholder="Патч 6.0"
                aria-label="Версия патча"
                className="h-7 w-28 px-2 text-[11px] font-mono bg-[#111315] border border-[#C6F02B] rounded-[2px] text-[#ECEFF2] placeholder:text-[#5F6670] focus:outline-none"
              />
              <button
                type="button"
                onClick={savePatch}
                aria-label="Сохранить патч"
                className="h-7 w-7 inline-flex items-center justify-center rounded-[2px] bg-[#C6F02B] hover:bg-[#D4F750] text-[#111315] transition-colors"
              >
                <Check className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setPatchDraft(meta.patch || '');
                  setEditingPatch(false);
                }}
                aria-label="Отменить"
                className="h-7 w-7 inline-flex items-center justify-center rounded-[2px] border border-[#262A30] bg-[#15181C] text-[#8E95A0] hover:text-white transition-colors"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : meta.patch ? (
            <button
              type="button"
              onClick={() => isAdmin && setEditingPatch(true)}
              disabled={!isAdmin}
              className={`h-6 px-2 inline-flex items-center gap-1.5 text-[10px] font-mono font-semibold uppercase tracking-[0.06em] rounded-[2px] border border-[#2E333B] bg-[#15181C] text-[#CFD4DC] ${
                isAdmin ? 'hover:border-[#C6F02B] hover:text-[#C6F02B] cursor-pointer transition-colors' : 'cursor-default'
              }`}
            >
              <span>{meta.patch}</span>
              {isAdmin && <Pencil className="w-2.5 h-2.5 text-[#6F7782]" />}
            </button>
          ) : isAdmin ? (
            <button
              type="button"
              onClick={() => setEditingPatch(true)}
              className="h-6 px-2 inline-flex items-center gap-1 text-[10px] font-mono uppercase tracking-[0.06em] rounded-[2px] border border-dashed border-[#2E333B] hover:border-[#C6F02B] text-[#6F7782] hover:text-[#C6F02B] transition-colors"
            >
              <Plus className="w-2.5 h-2.5" />
              <span>Патч</span>
            </button>
          ) : null}

          <span className="text-[11px] font-mono tabular-nums text-[#5F6670]">
            {totalCount}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[140px] sm:w-48 sm:flex-none">
            <Search className="w-3.5 h-3.5 text-[#5F6670] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={boardSearch}
              onChange={(e) => setBoardSearch(e.target.value)}
              placeholder="Найти героя..."
              aria-label="Поиск героя в мете"
              className="w-full h-8 pl-8 pr-7 text-xs bg-[#15181C] border border-[#262A30] focus:border-[#C6F02B] focus:outline-none rounded-[2px] text-[#ECEFF2] placeholder:text-[#5F6670]"
            />
            {boardSearch && (
              <button
                type="button"
                onClick={() => setBoardSearch('')}
                aria-label="Очистить поиск"
                className="w-6 h-6 inline-flex items-center justify-center text-[#8E95A0] hover:text-white absolute right-1 top-1/2 -translate-y-1/2"
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </div>

          {totalCount > 0 && (
            <button
              type="button"
              onClick={() => void handleDownloadCard()}
              disabled={downloadingCard}
              title="Скачать PNG-карточку меты"
              aria-label="Скачать PNG-карточку меты"
              className="h-8 px-2.5 inline-flex items-center gap-1.5 rounded-[2px] border border-[#262A30] bg-[#15181C] hover:bg-[#1A1D21] hover:border-[#3A404A] text-[10px] font-mono font-semibold uppercase tracking-[0.06em] text-[#D4D8DD] hover:text-[#ECEFF2] disabled:opacity-50 transition-colors shrink-0"
            >
              {downloadingCard ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Download className="w-3.5 h-3.5" />
              )}
              <span>PNG</span>
            </button>
          )}

          {isAdmin && (
            <>
              <button
                type="button"
                onClick={() => void handleSendCard()}
                disabled={sendingCard || totalCount === 0}
                title="Отправить PNG-карточку меты в чат Telegram"
                aria-label="Отправить PNG-карточку меты в чат Telegram"
                className="h-8 px-3 inline-flex items-center gap-1.5 rounded-[2px] border border-[#C6F02B]/35 bg-[#C6F02B]/10 hover:bg-[#C6F02B]/20 hover:border-[#C6F02B]/60 text-[10px] font-mono font-semibold uppercase tracking-[0.06em] text-[#C6F02B] disabled:opacity-40 disabled:cursor-not-allowed transition-colors shrink-0"
              >
                {sendingCard ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Send className="w-3.5 h-3.5" />
                )}
                <span>Отправить в Telegram</span>
              </button>

              <button
                type="button"
                onClick={() => openPicker('first_pick')}
                className="h-8 px-3.5 inline-flex items-center gap-1.5 text-[11px] font-mono font-bold uppercase tracking-[0.06em] text-[#111315] bg-[#C6F02B] hover:bg-[#D4F750] rounded-[2px] transition-colors shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Добавить</span>
              </button>
            </>
          )}
        </div>
      </div>

      {cardNotice && (
        <div
          className={`px-3.5 py-2 text-xs rounded-[2px] border flex items-center justify-between gap-2 ${
            cardNotice.kind === 'ok'
              ? 'text-[#DDFB6B] bg-[#C6F02B]/10 border-[#C6F02B]/35'
              : 'text-rose-200 bg-rose-950/60 border-rose-500/30'
          }`}
        >
          <span>{cardNotice.text}</span>
          <button
            type="button"
            onClick={() => setCardNotice(null)}
            className="opacity-75 hover:opacity-100"
            aria-label="Закрыть уведомление"
          >
            ×
          </button>
        </div>
      )}

      {saveError && (
        <div className="px-3.5 py-2 text-xs text-rose-200 bg-rose-950/60 border border-rose-500/30 rounded-[2px] flex items-center justify-between gap-2">
          <span>{saveError}</span>
          {onClearSaveError && (
            <button
              type="button"
              onClick={onClearSaveError}
              className="text-rose-300 hover:text-white"
              aria-label="Закрыть ошибку"
            >
              ×
            </button>
          )}
        </div>
      )}

      {/* 6-row Meta Tier Board (no lane division) */}
      {totalCount === 0 && !isAdmin ? (
        <div className="rounded-[2px] border border-[#262A30] bg-[#15181C] px-4 py-12 text-center space-y-1.5">
          <Flame className="w-7 h-7 text-[#3A404A] mx-auto" />
          <div className="text-sm text-[#8E95A0]">Список меты пока пуст</div>
        </div>
      ) : (
        <section className="rounded-[2px] border border-[#262A30] overflow-hidden bg-[#15181C] divide-y divide-[#1E2227]">
          {META_CATEGORY_ORDER.map((cat) => {
            const catMeta = META_CATEGORY_META[cat];
            const list = meta.categories[cat];
            const isDropActive = isAdmin && dropCategory === cat;

            return (
              <div
                key={cat}
                onDragOver={(e) => {
                  if (!isAdmin) return;
                  e.preventDefault();
                  setDropCategory(cat);
                }}
                onDragLeave={() => {
                  if (dropCategory === cat) setDropCategory(null);
                }}
                onDrop={(e) => {
                  if (!isAdmin) return;
                  e.preventDefault();
                  handleDropOnCategory(cat);
                }}
                className={`flex flex-row items-stretch transition-colors ${
                  isDropActive ? 'bg-[#1D2127]' : 'bg-[#15181C]'
                }`}
              >
                {/* Left category badge */}
                <div
                  className="relative w-24 sm:w-36 shrink-0 flex flex-col items-center justify-center gap-0.5 py-3 px-2 border-r border-[#262A30] text-center"
                  style={{ backgroundColor: catMeta.bg }}
                >
                  <span
                    aria-hidden="true"
                    className="absolute inset-y-0 left-0 w-[2px]"
                    style={{ backgroundColor: catMeta.color }}
                  />
                  <span
                    className="font-display text-xs sm:text-sm font-bold tracking-[0.04em] uppercase leading-tight"
                    style={{ color: catMeta.color }}
                  >
                    {catMeta.label}
                  </span>
                  <span className="text-[10px] font-mono tabular-nums text-[#8E95A0]">
                    {list.length}
                  </span>
                </div>

                {/* Champions strip */}
                <div className="flex-1 min-w-0 p-2.5 sm:p-3 flex flex-wrap items-start content-start gap-2 min-h-[76px]">
                  {list.map((champId) => {
                    const champ = getChampion(champId);
                    if (!champ) return null;
                    const matchesSearch =
                      !normalizedBoardSearch ||
                      champ.name.toLowerCase().includes(normalizedBoardSearch) ||
                      champ.nameEn.toLowerCase().includes(normalizedBoardSearch);
                    const dimmed = Boolean(normalizedBoardSearch && !matchesSearch);

                    return (
                      <div
                        key={champId}
                        draggable={isAdmin}
                        onDragStart={() => isAdmin && setDragChamp({ id: champId, from: cat })}
                        onDragEnd={() => {
                          setDragChamp(null);
                          setDropCategory(null);
                        }}
                        className={`relative group flex flex-col items-center w-[52px] sm:w-[58px] transition-opacity ${
                          dimmed ? 'opacity-20' : 'opacity-100'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => isAdmin && setSelectedChampId(champId)}
                          className={`w-full flex flex-col items-center gap-1 rounded-[2px] ${
                            isAdmin ? 'cursor-pointer' : 'cursor-default'
                          }`}
                          title={`${champ.name} (${champ.nameEn})`}
                        >
                          <ChampionBadge
                            champion={champ}
                            size="md"
                            className={`transition-colors ${
                              isAdmin ? 'group-hover:border-[#C6F02B]' : ''
                            }`}
                          />
                          <span className="text-[10px] leading-tight text-[#CFD4DC] truncate w-full text-center">
                            {champ.name}
                          </span>
                        </button>

                        {isAdmin && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              removeChampion(champId);
                            }}
                            aria-label={`Убрать ${champ.name} из ${catMeta.label}`}
                            className="hidden sm:inline-flex opacity-0 group-hover:opacity-100 focus:opacity-100 absolute -top-1.5 right-0 z-20 w-4 h-4 rounded-[2px] bg-[#111315] border border-[#3A404A] hover:border-rose-400 text-[#8E95A0] hover:text-rose-400 items-center justify-center transition-all"
                          >
                            <X className="w-2.5 h-2.5" />
                          </button>
                        )}
                      </div>
                    );
                  })}

                  {isAdmin && (
                    <button
                      type="button"
                      onClick={() => openPicker(cat)}
                      aria-label={`Добавить героя в ${catMeta.label}`}
                      title={`Добавить в ${catMeta.label}`}
                      className="w-11 h-11 mt-0 ml-0.5 rounded-[2px] border border-dashed border-[#323740] hover:border-[#C6F02B] bg-[#111315] text-[#5F6670] hover:text-[#C6F02B] inline-flex items-center justify-center transition-colors shrink-0"
                    >
                      <Plus className="w-4 h-4" />
                    </button>
                  )}

                  {!isAdmin && list.length === 0 && (
                    <span className="self-center text-[11px] font-mono text-[#4C535D] pl-1">
                      —
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </section>
      )}

      {/* Admin quick move / delete modal for clicking a champion */}
      {isAdmin &&
        selectedChampion &&
        selectedChampionCategory &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label={selectedChampion.name}
            onClick={(e) => {
              if (e.target === e.currentTarget) setSelectedChampId(null);
            }}
            className="fixed inset-0 z-[80] flex items-center justify-center p-4 bg-black/75"
          >
            <div className="w-full max-w-sm bg-[#15181C] border border-[#2E333B] rounded-[2px] overflow-hidden shadow-2xl">
              <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-[#262A30] bg-[#131619]">
                <div className="flex items-center gap-3 min-w-0">
                  <ChampionBadge champion={selectedChampion} size="sm" />
                  <div className="min-w-0">
                    <div className="font-display text-base font-bold text-[#ECEFF2] truncate leading-tight">
                      {selectedChampion.name}
                    </div>
                    <div className="text-[10px] font-mono text-[#8E95A0] truncate">
                      {selectedChampion.nameEn}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedChampId(null)}
                  aria-label="Закрыть"
                  className="w-8 h-8 inline-flex items-center justify-center rounded-[2px] text-[#8E95A0] hover:text-white hover:bg-[#1A1D21]"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-4 space-y-3">
                <div className="grid grid-cols-2 gap-1.5">
                  {META_CATEGORY_ORDER.map((cat) => {
                    const catMeta = META_CATEGORY_META[cat];
                    const active = selectedChampionCategory === cat;
                    return (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => {
                          setChampionCategory(selectedChampion.id, cat);
                          setSelectedChampId(null);
                        }}
                        className="h-9 px-3 flex items-center justify-between gap-2 rounded-[2px] border text-[11px] font-mono font-semibold uppercase tracking-[0.05em] transition-colors"
                        style={
                          active
                            ? {
                                backgroundColor: catMeta.bg,
                                borderColor: catMeta.color,
                                color: catMeta.color,
                              }
                            : {
                                backgroundColor: '#111315',
                                borderColor: '#262A30',
                                color: '#CFD4DC',
                              }
                        }
                      >
                        <span className="truncate">{catMeta.label}</span>
                        {active && <Check className="w-3.5 h-3.5 shrink-0" />}
                      </button>
                    );
                  })}
                </div>

                <button
                  type="button"
                  onClick={() => removeChampion(selectedChampion.id)}
                  className="w-full h-9 inline-flex items-center justify-center gap-1.5 text-xs font-mono font-semibold uppercase tracking-[0.06em] text-rose-300 bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/35 hover:border-rose-400 rounded-[2px] transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Убрать из меты</span>
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Admin multi-select champion picker modal */}
      {isAdmin &&
        pickerCategory &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Добавить героев в мету"
            onClick={(e) => {
              if (e.target === e.currentTarget) setPickerCategory(null);
            }}
            className="fixed inset-0 z-[80] flex items-center justify-center p-2 sm:p-4 bg-black/80"
          >
            <div className="w-full max-w-4xl bg-[#15181C] border border-[#2E333B] rounded-[2px] flex flex-col max-h-[90dvh] sm:max-h-[85vh] overflow-hidden shadow-[0_24px_64px_rgba(0,0,0,0.75)]">
              {/* Modal header */}
              <div className="flex items-center justify-between gap-3 px-4 sm:px-5 py-3 border-b border-[#262A30] bg-[#131619] shrink-0">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span
                    className="w-2.5 h-2.5 rounded-[1px] shrink-0"
                    style={{ backgroundColor: META_CATEGORY_META[pickerCategory].color }}
                  />
                  <h2 className="font-display text-sm sm:text-base font-bold uppercase tracking-[0.05em] text-[#ECEFF2] truncate">
                    {META_CATEGORY_META[pickerCategory].label}
                  </h2>
                  <span className="text-[11px] font-mono tabular-nums text-[#8E95A0]">
                    {meta.categories[pickerCategory].length} / {MAX_META_CATEGORY_SIZE}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setPickerCategory(null)}
                  aria-label="Закрыть"
                  className="w-8 h-8 inline-flex items-center justify-center rounded-[2px] text-[#8E95A0] hover:text-white hover:bg-[#1A1D21]"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Category switcher tabs inside modal */}
              <div className="flex gap-1.5 overflow-x-auto px-4 sm:px-5 py-2.5 border-b border-[#262A30] bg-[#121519] shrink-0">
                {META_CATEGORY_ORDER.map((cat) => {
                  const catMeta = META_CATEGORY_META[cat];
                  const active = pickerCategory === cat;
                  return (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setPickerCategory(cat)}
                      className="h-7 px-2.5 inline-flex items-center gap-1.5 text-[10px] font-mono font-semibold uppercase tracking-[0.05em] rounded-[2px] border whitespace-nowrap shrink-0 transition-colors"
                      style={
                        active
                          ? {
                              backgroundColor: catMeta.bg,
                              borderColor: catMeta.color,
                              color: catMeta.color,
                            }
                          : {
                              backgroundColor: '#111315',
                              borderColor: '#262A30',
                              color: '#8E95A0',
                            }
                      }
                    >
                      <span>{catMeta.label}</span>
                      <span className="opacity-75 tabular-nums">{meta.categories[cat].length}</span>
                    </button>
                  );
                })}
              </div>

              {/* Search + helper role filter inside picker */}
              <div className="px-4 sm:px-5 py-3 space-y-2.5 border-b border-[#262A30] bg-[#14171B] shrink-0">
                <div className="relative">
                  <Search className="w-4 h-4 text-[#5F6670] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    ref={pickerSearchRef}
                    type="text"
                    value={pickerSearch}
                    onChange={(e) => setPickerSearch(e.target.value)}
                    placeholder="Поиск героя (рус / eng)..."
                    className="w-full h-10 pl-9 pr-9 text-sm bg-[#111315] border border-[#2E333B] rounded-[2px] text-[#ECEFF2] placeholder:text-[#5F6670] focus:outline-none focus:border-[#C6F02B]"
                  />
                  {pickerSearch && (
                    <button
                      type="button"
                      onClick={() => {
                        setPickerSearch('');
                        pickerSearchRef.current?.focus();
                      }}
                      aria-label="Очистить поиск"
                      className="w-7 h-7 inline-flex items-center justify-center rounded-[2px] text-[#8E95A0] hover:text-white absolute right-1.5 top-1/2 -translate-y-1/2"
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
                        onClick={() => setPickerRoleFilter(r)}
                        className={`inline-flex items-center gap-1.5 h-7 px-2.5 text-[10px] font-mono uppercase tracking-[0.05em] rounded-[2px] border transition-colors whitespace-nowrap shrink-0 ${
                          pickerRoleFilter === r
                            ? 'bg-[#C6F02B] border-[#C6F02B] text-[#111315] font-bold'
                            : 'bg-[#111315] border-[#262A30] text-[#8E95A0] hover:text-[#ECEFF2] hover:border-[#3A404A]'
                        }`}
                      >
                        {r === 'all' ? 'Все' : <RoleIcon role={r} className="w-3 h-3" />}
                        {r !== 'all' && <span>{ROLE_SHORT[r]}</span>}
                      </button>
                    ))}
                  </div>
                  <span className="hidden sm:inline text-[11px] font-mono tabular-nums text-[#5F6670] shrink-0">
                    {filteredPickerChampions.length}
                  </span>
                </div>
              </div>

              {/* Champion grid */}
              <div className="flex-1 overflow-y-auto p-3 sm:p-4 overscroll-contain min-h-[240px]">
                {filteredPickerChampions.length === 0 ? (
                  <div className="h-44 flex flex-col items-center justify-center gap-2 text-center">
                    <div className="text-sm text-[#8E95A0]">Герой не найден</div>
                    <button
                      type="button"
                      onClick={() => {
                        setPickerSearch('');
                        setPickerRoleFilter('all');
                        pickerSearchRef.current?.focus();
                      }}
                      className="px-3 py-1.5 text-[11px] font-mono uppercase tracking-[0.05em] text-[#ECEFF2] bg-[#1A1D21] border border-[#2E333B] hover:border-[#464D58] rounded-[2px]"
                    >
                      Сбросить фильтры
                    </button>
                  </div>
                ) : (
                  <div className="grid grid-cols-4 sm:grid-cols-7 md:grid-cols-8 lg:grid-cols-10 gap-1.5">
                    {filteredPickerChampions.map((champ) => {
                      const assignedCat = champCategoryMap[champ.id];
                      const inActive = assignedCat === pickerCategory;
                      const inOther = Boolean(assignedCat && assignedCat !== pickerCategory);
                      const assignedMeta = assignedCat ? META_CATEGORY_META[assignedCat] : null;
                      const full =
                        !inActive &&
                        meta.categories[pickerCategory].length >= MAX_META_CATEGORY_SIZE;

                      return (
                        <button
                          key={champ.id}
                          type="button"
                          disabled={full}
                          onClick={() => toggleChampionInCategory(champ.id, pickerCategory)}
                          title={`${champ.name} (${champ.nameEn})`}
                          className="relative flex flex-col items-center gap-1 p-1.5 rounded-[2px] border text-center transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                          style={
                            inActive && assignedMeta
                              ? {
                                  backgroundColor: assignedMeta.bg,
                                  borderColor: assignedMeta.color,
                                  color: '#ECEFF2',
                                }
                              : inOther
                                ? {
                                    backgroundColor: 'rgba(17, 19, 21, 0.72)',
                                    borderColor: '#262A30',
                                    color: '#8E95A0',
                                  }
                                : {
                                    backgroundColor: '#111315',
                                    borderColor: '#262A30',
                                    color: '#ECEFF2',
                                  }
                          }
                        >
                          {inActive && assignedMeta && (
                            <span
                              className="absolute top-0.5 right-0.5 z-10 w-3.5 h-3.5 rounded-[2px] inline-flex items-center justify-center text-[#111315]"
                              style={{ backgroundColor: assignedMeta.color }}
                            >
                              <Check className="w-2.5 h-2.5 stroke-[3]" />
                            </span>
                          )}
                          {inOther && assignedMeta && (
                            <span
                              className="absolute top-0.5 right-0.5 z-10 px-1 py-[1px] text-[8px] font-mono font-bold leading-none rounded-[2px] border"
                              style={{
                                color: assignedMeta.color,
                                backgroundColor: '#111315',
                                borderColor: assignedMeta.border,
                              }}
                            >
                              {assignedMeta.short}
                            </span>
                          )}
                          <ChampionBadge champion={champ} size="xs" muted={inOther} />
                          <span className="text-[10px] leading-tight font-medium truncate max-w-full">
                            {champ.name}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Footer */}
              <div className="flex items-center justify-between gap-2 px-4 sm:px-5 py-2.5 border-t border-[#262A30] bg-[#131619] shrink-0">
                <span className="text-[11px] font-mono text-[#6F7782] truncate">
                  Нажмите на героя, чтобы добавить или убрать
                </span>
                <button
                  type="button"
                  onClick={() => setPickerCategory(null)}
                  className="h-8 px-4 text-[11px] font-mono font-bold uppercase tracking-[0.06em] text-[#111315] bg-[#C6F02B] hover:bg-[#D4F750] rounded-[2px] transition-colors shrink-0"
                >
                  Готово
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
