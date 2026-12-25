import { useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  Ban,
  BookmarkPlus,
  Crosshair,
  FolderOpen,
  Map,
  RotateCcw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { CHAMPIONS, getChampion } from '../data/champions';
import { DEFAULT_LINEUP_IDS } from '../data/defaults';
import type {
  DraftPreset,
  LaneRole,
  PlayerProfile,
  TeamSide,
  TierKey,
} from '../types';
import { LANE_ORDER, ROLE_SHORT, TIER_META, TIER_ORDER } from '../types';
import { ChampionBadge } from './ChampionBadge';
import { CaptainBadge, RoleIcon } from './RoleIcon';

export interface ActiveDraftState {
  id?: string;
  name: string;
  note: string;
  ourSide: TeamSide;
  blueBans: string[];
  redBans: string[];
  bluePicks: string[];
  redPicks: string[];
  ourLineup: string[];
}

interface DraftViewProps {
  players: PlayerProfile[];
  drafts: DraftPreset[];
  activeDraft: ActiveDraftState;
  onChangeActiveDraft: (next: ActiveDraftState) => void;
  onSavePreset: (preset: DraftPreset, isNew: boolean) => void;
  onDeletePreset: (id: string) => void;
  onOpenInSandbox: (draft: ActiveDraftState) => void;
  isTeamMember: boolean;
}

type SlotSelection = {
  side: TeamSide;
  kind: 'ban' | 'pick';
  index: number;
};

type MobilePane = 'blue' | 'picker' | 'red';

function getPlayerTierForChampion(player: PlayerProfile | undefined, champId: string): TierKey | null {
  if (!player) return null;
  for (const t of TIER_ORDER) {
    if (player.tiers[t].includes(champId)) return t;
  }
  return null;
}

export function DraftView({
  players,
  drafts,
  activeDraft,
  onChangeActiveDraft,
  onSavePreset,
  onDeletePreset,
  onOpenInSandbox,
  isTeamMember,
}: DraftViewProps) {
  const [selectedSlot, setSelectedSlot] = useState<SlotSelection>({
    side: activeDraft.ourSide,
    kind: 'pick',
    index: 0,
  });
  const [mobilePane, setMobilePane] = useState<MobilePane>('blue');
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<'all' | LaneRole>('all');
  const [saveNotice, setSaveNotice] = useState(false);

  const playerMap = useMemo(
    () => Object.fromEntries(players.map((p) => [p.id, p])),
    [players]
  );

  const usedIds = useMemo(() => {
    const s = new Set<string>();
    [
      ...activeDraft.blueBans,
      ...activeDraft.redBans,
      ...activeDraft.bluePicks,
      ...activeDraft.redPicks,
    ].forEach((id) => {
      if (id) s.add(id);
    });
    return s;
  }, [activeDraft]);

  const focusedPlayer: PlayerProfile | undefined = useMemo(() => {
    if (!isTeamMember) return undefined;
    if (selectedSlot.kind !== 'pick' || selectedSlot.side !== activeDraft.ourSide) {
      return undefined;
    }
    const pid = activeDraft.ourLineup[selectedSlot.index] || DEFAULT_LINEUP_IDS[selectedSlot.index];
    return playerMap[pid];
  }, [isTeamMember, selectedSlot, activeDraft.ourSide, activeDraft.ourLineup, playerMap]);

  const recommended = useMemo(() => {
    if (!focusedPlayer) return [];
    const items: { id: string; tier: TierKey; taken: boolean }[] = [];
    for (const tier of TIER_ORDER) {
      for (const cid of focusedPlayer.tiers[tier]) {
        items.push({ id: cid, tier, taken: usedIds.has(cid) });
      }
    }
    return items;
  }, [focusedPlayer, usedIds]);

  const filteredChampions = useMemo(() => {
    const q = search.trim().toLowerCase();
    return CHAMPIONS.filter((c) => {
      if (roleFilter !== 'all' && !c.roles.includes(roleFilter)) return false;
      if (q && !c.name.toLowerCase().includes(q) && !c.nameEn.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [search, roleFilter]);

  const assignChampion = (champId: string) => {
    const next: ActiveDraftState = {
      ...activeDraft,
      blueBans: [...activeDraft.blueBans],
      redBans: [...activeDraft.redBans],
      bluePicks: [...activeDraft.bluePicks],
      redPicks: [...activeDraft.redPicks],
    };

    const key =
      selectedSlot.side === 'blue'
        ? selectedSlot.kind === 'ban'
          ? 'blueBans'
          : 'bluePicks'
        : selectedSlot.kind === 'ban'
          ? 'redBans'
          : 'redPicks';

    if (usedIds.has(champId) && next[key][selectedSlot.index] !== champId) {
      (['blueBans', 'redBans', 'bluePicks', 'redPicks'] as const).forEach((k) => {
        next[k] = next[k].map((v) => (v === champId ? '' : v));
      });
    }

    next[key][selectedSlot.index] = champId;
    onChangeActiveDraft(next);

    const arr = next[key];
    const nextEmpty = arr.findIndex((v, idx) => !v && idx > selectedSlot.index);
    if (nextEmpty !== -1) {
      setSelectedSlot({ ...selectedSlot, index: nextEmpty });
    }
  };

  const clearSlot = (slot: SlotSelection) => {
    const next: ActiveDraftState = {
      ...activeDraft,
      blueBans: [...activeDraft.blueBans],
      redBans: [...activeDraft.redBans],
      bluePicks: [...activeDraft.bluePicks],
      redPicks: [...activeDraft.redPicks],
    };
    const key =
      slot.side === 'blue'
        ? slot.kind === 'ban'
          ? 'blueBans'
          : 'bluePicks'
        : slot.kind === 'ban'
          ? 'redBans'
          : 'redPicks';
    next[key][slot.index] = '';
    onChangeActiveDraft(next);
  };

  const togglePlayerSub = (laneIndex: number) => {
    const defaultId = DEFAULT_LINEUP_IDS[laneIndex];
    const subPlayer = players.find((p) => p.isSub);
    if (!subPlayer) return;
    const nextLineup = [...activeDraft.ourLineup];
    nextLineup[laneIndex] = nextLineup[laneIndex] === subPlayer.id ? defaultId : subPlayer.id;
    onChangeActiveDraft({ ...activeDraft, ourLineup: nextLineup });
  };

  const handleSave = () => {
    const now = new Date().toISOString();
    const isNew = !activeDraft.id || !drafts.some((d) => d.id === activeDraft.id);
    const id = isNew ? `draft-${Date.now()}` : activeDraft.id!;
    const preset: DraftPreset = {
      id,
      name: activeDraft.name.trim() || `Драфт ${drafts.length + 1}`,
      note: '',
      ourSide: activeDraft.ourSide,
      blueBans: [...activeDraft.blueBans],
      redBans: [...activeDraft.redBans],
      bluePicks: [...activeDraft.bluePicks],
      redPicks: [...activeDraft.redPicks],
      ourLineup: [...activeDraft.ourLineup],
      createdAt: isNew ? now : drafts.find((d) => d.id === id)?.createdAt || now,
      updatedAt: now,
    };
    onSavePreset(preset, isNew);
    onChangeActiveDraft({ ...activeDraft, id, name: preset.name });
    setSaveNotice(true);
    window.setTimeout(() => setSaveNotice(false), 1800);
  };

  const handleReset = () => {
    onChangeActiveDraft({
      name: '',
      note: '',
      ourSide: activeDraft.ourSide,
      blueBans: ['', '', '', '', ''],
      redBans: ['', '', '', '', ''],
      bluePicks: ['', '', '', '', ''],
      redPicks: ['', '', '', '', ''],
      ourLineup: [...DEFAULT_LINEUP_IDS],
    });
    setSelectedSlot({ side: activeDraft.ourSide, kind: 'pick', index: 0 });
  };

  const selectSlot = (slot: SlotSelection) => {
    setSelectedSlot(slot);
    setRoleFilter(slot.kind === 'pick' ? LANE_ORDER[slot.index] : 'all');
    setMobilePane('picker');
  };

  const isSelected = (side: TeamSide, kind: 'ban' | 'pick', index: number) =>
    selectedSlot.side === side && selectedSlot.kind === kind && selectedSlot.index === index;

  const renderSidePicks = (side: TeamSide) => {
    const isOurs = activeDraft.ourSide === side;
    const picks = side === 'blue' ? activeDraft.bluePicks : activeDraft.redPicks;
    const bans = side === 'blue' ? activeDraft.blueBans : activeDraft.redBans;
    const accent = side === 'blue' ? 'text-sky-400' : 'text-red-400';
    const activeBorder =
      side === 'blue' ? 'bg-sky-500/20' : 'bg-red-500/20';

    return (
      <div className="bg-[#12161B] rounded-xl p-3.5 sm:p-4 space-y-3.5">
        <div className="flex items-center justify-between gap-2 pb-1">
          <div className="flex items-center gap-2 min-w-0">
            <span className={`w-2.5 h-2.5 rounded-sm shrink-0 ${side === 'blue' ? 'bg-sky-500' : 'bg-red-500'}`} />
            <h2 className="font-display text-lg font-semibold text-white tracking-wide truncate">
              {!isTeamMember ? (side === 'blue' ? 'Синие' : 'Красные') : isOurs ? 'Iron Mantis' : 'OPP'}
            </h2>
          </div>
          <span className={`text-xs font-mono tabular-nums ${accent}`}>
            {picks.filter(Boolean).length}/5
          </span>
        </div>

        {/* Bans row */}
        <div className="grid grid-cols-5 gap-1.5">
          {bans.map((cid, idx) => {
            const champ = getChampion(cid);
            const active = isSelected(side, 'ban', idx);
            return (
              <button
                key={idx}
                onClick={() => selectSlot({ side, kind: 'ban', index: idx })}
                className={`relative h-11 rounded-lg flex items-center justify-center transition-colors ${
                  active ? activeBorder : 'bg-[#0B0E11] hover:bg-[#181D24]'
                }`}
              >
                {champ ? (
                  <>
                    <ChampionBadge champion={champ} size="xs" muted />
                    <span
                      onClick={(e) => {
                        e.stopPropagation();
                        clearSlot({ side, kind: 'ban', index: idx });
                      }}
                      className="absolute -top-1.5 -right-1.5 w-4 h-4 rounded-full bg-[#1C222B] text-[#9AA5B1] inline-flex items-center justify-center"
                    >
                      <X className="w-2.5 h-2.5" />
                    </span>
                  </>
                ) : (
                  <Ban className="w-3.5 h-3.5 text-[#525D6A]" />
                )}
              </button>
            );
          })}
        </div>

        {/* Picks list */}
        <div className="space-y-1.5">
          {LANE_ORDER.map((lane, idx) => {
            const cid = picks[idx];
            const champ = getChampion(cid);
            const active = isSelected(side, 'pick', idx);
            const pid =
              isTeamMember && isOurs
                ? activeDraft.ourLineup[idx] || DEFAULT_LINEUP_IDS[idx]
                : undefined;
            const player = pid ? playerMap[pid] : undefined;
            const tier = player && cid ? getPlayerTierForChampion(player, cid) : null;

            return (
              <div
                key={lane}
                className={`flex items-center gap-2 p-2 rounded-lg transition-colors ${
                  active ? activeBorder : 'bg-[#0B0E11] hover:bg-[#161B22]'
                }`}
              >
                <button
                  onClick={() => selectSlot({ side, kind: 'pick', index: idx })}
                  className="flex-1 flex items-center gap-2.5 min-w-0 text-left"
                >
                  {champ ? (
                    <ChampionBadge champion={champ} size="sm" tier={tier || undefined} />
                  ) : (
                    <div className="w-9 h-9 rounded-lg bg-white/[0.04] flex items-center justify-center shrink-0">
                      <RoleIcon role={lane} className="w-4 h-4 text-[#6B7685]" />
                    </div>
                  )}
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-white truncate">
                      {champ ? champ.name : ROLE_SHORT[lane]}
                    </div>
                    {player && (
                      <div className={`text-[11px] flex items-center gap-1 truncate ${player.isSub ? 'text-amber-300' : 'text-[#22C55E]'}`}>
                        <span className="truncate">{player.nickname}</span>
                        {player.isCaptain && <CaptainBadge className="w-3 h-3" />}
                      </div>
                    )}
                  </div>
                </button>

                <div className="flex items-center gap-1 shrink-0">
                  {isTeamMember && isOurs && players.some((p) => p.isSub) && (
                    <button
                      onClick={() => togglePlayerSub(idx)}
                      aria-label="Замена BrasL"
                      title="Замена BrasL"
                      className={`w-8 h-8 inline-flex items-center justify-center rounded-md transition-colors ${
                        player?.isSub
                          ? 'bg-amber-500/20 text-amber-300'
                          : 'bg-white/5 text-[#9AA5B1] hover:text-white'
                      }`}
                    >
                      <ArrowLeftRight className="w-3.5 h-3.5" />
                    </button>
                  )}
                  {cid && (
                    <button
                      onClick={() => clearSlot({ side, kind: 'pick', index: idx })}
                      aria-label="Очистить"
                      className="w-8 h-8 inline-flex items-center justify-center rounded-md text-[#7A8694] hover:text-red-400 hover:bg-white/8"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-5 sm:space-y-7">
      {/* Compact Header */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 pb-2">
        <div className="inline-flex items-center gap-2">
          <Crosshair className="w-5 h-5 text-[#22C55E]" />
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-wide text-white">
            Драфт
          </h1>
        </div>

        <div className="flex items-center gap-1.5">
          <div className="flex items-center gap-0.5 p-0.5 bg-[#12161B] rounded-lg">
            {(['blue', 'red'] as TeamSide[]).map((side) => (
              <button
                key={side}
                onClick={() => {
                  onChangeActiveDraft({ ...activeDraft, ourSide: side });
                  setSelectedSlot({ side, kind: 'pick', index: 0 });
                }}
                className={`px-2.5 py-1.5 text-[11px] font-mono font-semibold rounded-md transition-colors ${
                  activeDraft.ourSide === side
                    ? side === 'blue'
                      ? 'bg-sky-600 text-white'
                      : 'bg-red-600 text-white'
                    : 'text-[#9AA5B1]'
                }`}
              >
                {side === 'blue' ? 'BLU' : 'RED'}
              </button>
            ))}
          </div>

          <button
            onClick={handleReset}
            aria-label="Сбросить"
            title="Сбросить"
            className="w-9 h-9 inline-flex items-center justify-center text-[#C4CCD4] bg-white/6 hover:bg-white/12 rounded-lg"
          >
            <RotateCcw className="w-4 h-4" />
          </button>

          <button
            onClick={() => onOpenInSandbox(activeDraft)}
            aria-label="В песочницу"
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-[#16A34A] hover:bg-[#15803D] rounded-lg whitespace-nowrap"
          >
            <Map className="w-4 h-4" />
            <span className="hidden sm:inline">Карта</span>
          </button>
        </div>
      </div>

      {/* Mobile Segmented Switcher */}
      <div className="xl:hidden grid grid-cols-3 gap-1 p-1 bg-[#12161B] rounded-xl">
        {(
          [
            { id: 'blue', label: 'Синие', color: 'bg-sky-600/30 text-sky-300' },
            { id: 'picker', label: 'Выбор', color: 'bg-[#16A34A]/25 text-[#4ADE80]' },
            { id: 'red', label: 'Красные', color: 'bg-red-600/30 text-red-300' },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            onClick={() => setMobilePane(tab.id)}
            className={`py-2 text-xs font-semibold rounded-lg transition-colors ${
              mobilePane === tab.id ? tab.color : 'text-[#9AA5B1]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Main Draft Board */}
      <div className="grid grid-cols-1 xl:grid-cols-[290px_1fr_290px] gap-4 items-start">
        <div className={`${mobilePane === 'blue' ? 'block' : 'hidden'} xl:block`}>
          {renderSidePicks('blue')}
        </div>

        {/* Center Picker */}
        <div
          className={`${
            mobilePane === 'picker' ? 'block' : 'hidden'
          } xl:block bg-[#12161B] rounded-xl p-3.5 sm:p-4 space-y-4`}
        >
          {/* Active Slot Chip */}
          <div className="flex items-center justify-between gap-2 pb-1 text-xs">
            <div className="inline-flex items-center gap-2">
              <span
                className={`w-2.5 h-2.5 rounded-sm ${
                  selectedSlot.side === 'blue' ? 'bg-sky-500' : 'bg-red-500'
                }`}
              />
              {selectedSlot.kind === 'ban' ? (
                <Ban className="w-3.5 h-3.5 text-[#9AA5B1]" />
              ) : (
                <RoleIcon role={LANE_ORDER[selectedSlot.index]} className="w-4 h-4 text-[#22C55E]" />
              )}
              <span className="font-mono font-semibold text-white">
                {selectedSlot.kind === 'ban'
                  ? `B${selectedSlot.index + 1}`
                  : ROLE_SHORT[LANE_ORDER[selectedSlot.index]]}
              </span>
            </div>
            {focusedPlayer && (
              <span className="inline-flex items-center gap-1.5 text-[#22C55E] font-medium">
                <RoleIcon role={focusedPlayer.role} className="w-3.5 h-3.5" />
                {focusedPlayer.nickname}
                {focusedPlayer.isCaptain && <CaptainBadge className="w-3 h-3" />}
              </span>
            )}
          </div>

          {/* Player Tier Recommendations */}
          {focusedPlayer && recommended.length > 0 && (
            <div className="flex gap-1.5 overflow-x-auto pb-1">
              {recommended.map(({ id, tier, taken }) => {
                const champ = getChampion(id);
                if (!champ) return null;
                return (
                  <button
                    key={id}
                    onClick={() => assignChampion(id)}
                    className={`flex flex-col items-center gap-1 p-1.5 rounded-lg shrink-0 w-[62px] transition-colors ${
                      taken
                        ? 'opacity-35 bg-[#0B0E11]'
                        : 'bg-[#0B0E11] hover:bg-[#181D24]'
                    }`}
                  >
                    <ChampionBadge champion={champ} size="sm" tier={tier} muted={taken} />
                    <span
                      className="text-[10px] font-medium truncate max-w-full"
                      style={{ color: taken ? '#6B7685' : TIER_META[tier].color }}
                    >
                      {champ.name}
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          {/* Search & Role Icon Filter */}
          <div className="space-y-2 pt-1">
            <div className="relative">
              <Search className="w-4 h-4 text-[#7A8694] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Поиск..."
                className="w-full pl-9 pr-3 py-2 text-xs bg-[#0B0E11] rounded-lg text-white placeholder:text-[#6B7685] focus:outline-none focus:ring-1 focus:ring-[#22C55E]"
              />
            </div>

            <div className="flex gap-1 overflow-x-auto pb-0.5">
              {(['all', 'top', 'jungle', 'mid', 'adc', 'sup'] as const).map((r) => (
                <button
                  key={r}
                  onClick={() => setRoleFilter(r)}
                  className={`inline-flex items-center justify-center gap-1 px-2.5 py-2 text-[11px] font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                    roleFilter === r
                      ? 'bg-[#16A34A] text-white'
                      : 'bg-[#0B0E11] text-[#9AA5B1]'
                  }`}
                >
                  {r === 'all' ? 'Все' : <RoleIcon role={r} className="w-3.5 h-3.5" />}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-4 sm:grid-cols-5 gap-1.5 max-h-[290px] overflow-y-auto pr-0.5">
              {filteredChampions.map((champ) => {
                const taken = usedIds.has(champ.id);
                const tier = focusedPlayer ? getPlayerTierForChampion(focusedPlayer, champ.id) : null;
                return (
                  <button
                    key={champ.id}
                    onClick={() => assignChampion(champ.id)}
                    className={`flex flex-col items-center gap-1 p-1.5 rounded-lg transition-colors ${
                      taken
                        ? 'opacity-30 bg-[#0B0E11]'
                        : 'bg-[#0B0E11] hover:bg-[#181D24]'
                    }`}
                  >
                    <ChampionBadge champion={champ} size="sm" tier={tier || undefined} muted={taken} />
                    <span className="text-[10px] font-medium text-[#E6EAEF] truncate max-w-full">
                      {champ.name}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Save Bar (team members only) */}
          {isTeamMember && (
            <div className="pt-2 flex items-center gap-2">
              <input
                maxLength={80}
                value={activeDraft.name}
                onChange={(e) => onChangeActiveDraft({ ...activeDraft, name: e.target.value })}
                placeholder="Название..."
                className="flex-1 min-w-0 px-3 py-2 text-xs bg-[#0B0E11] rounded-lg text-white placeholder:text-[#6B7685] focus:outline-none focus:ring-1 focus:ring-[#22C55E]"
              />
              <button
                onClick={handleSave}
                aria-label="Сохранить"
                className={`px-3.5 py-2 text-xs font-semibold text-white rounded-lg inline-flex items-center gap-1.5 shrink-0 transition-colors ${
                  saveNotice ? 'bg-emerald-500' : 'bg-[#16A34A] hover:bg-[#15803D]'
                }`}
              >
                <BookmarkPlus className="w-4 h-4" />
                <span className="hidden sm:inline">{saveNotice ? 'OK' : 'Сохранить'}</span>
              </button>
            </div>
          )}
        </div>

        <div className={`${mobilePane === 'red' ? 'block' : 'hidden'} xl:block`}>
          {renderSidePicks('red')}
        </div>
      </div>

      {/* Saved Team Presets (team members only) */}
      {isTeamMember && (
        <section className="space-y-3">
          <div className="flex items-center justify-between pb-1">
            <div className="inline-flex items-center gap-2">
              <FolderOpen className="w-4 h-4 text-[#22C55E]" />
              <h2 className="font-display text-xl font-semibold text-white tracking-wide">
                Заготовки
              </h2>
            </div>
            <span className="text-xs font-mono tabular-nums text-[#7A8694]">{drafts.length}</span>
          </div>

          {drafts.length === 0 ? (
            <div className="bg-[#12161B] rounded-xl px-4 py-6 text-center text-xs text-[#7A8694]">
              Пока нет сохранённых драфтов команды
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {drafts.map((preset) => (
            <div
              key={preset.id}
              className="bg-[#12161B] rounded-xl p-3.5 sm:p-4 space-y-3"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className={`w-2 h-2 rounded-full shrink-0 ${
                      preset.ourSide === 'blue' ? 'bg-sky-500' : 'bg-red-500'
                    }`}
                  />
                  <h3 className="font-display text-base sm:text-lg font-semibold text-white truncate">
                    {preset.name}
                  </h3>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    onClick={() =>
                      onChangeActiveDraft({
                        id: preset.id,
                        name: preset.name,
                        note: preset.note,
                        ourSide: preset.ourSide,
                        blueBans: [...preset.blueBans],
                        redBans: [...preset.redBans],
                        bluePicks: [...preset.bluePicks],
                        redPicks: [...preset.redPicks],
                        ourLineup: [...preset.ourLineup],
                      })
                    }
                    aria-label="Загрузить"
                    title="Загрузить"
                    className="w-8 h-8 inline-flex items-center justify-center rounded-lg bg-white/6 hover:bg-white/12 text-[#E6EAEF]"
                  >
                    <FolderOpen className="w-4 h-4" />
                  </button>
                  <button
                    onClick={() =>
                      onOpenInSandbox({
                        id: preset.id,
                        name: preset.name,
                        note: preset.note,
                        ourSide: preset.ourSide,
                        blueBans: [...preset.blueBans],
                        redBans: [...preset.redBans],
                        bluePicks: [...preset.bluePicks],
                        redPicks: [...preset.redPicks],
                        ourLineup: [...preset.ourLineup],
                      })
                    }
                    aria-label="В песочницу"
                    title="В песочницу"
                    className="w-8 h-8 inline-flex items-center justify-center rounded-lg bg-[#16A34A] hover:bg-[#15803D] text-white"
                  >
                    <Map className="w-4 h-4" />
                  </button>
                  <button
                    onClick={() => onDeletePreset(preset.id)}
                    aria-label="Удалить"
                    title="Удалить"
                    className="w-8 h-8 inline-flex items-center justify-center rounded-lg text-[#7A8694] hover:text-red-400 hover:bg-white/8"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 pt-1 overflow-x-auto">
                <div className="flex items-center gap-1">
                  {preset.bluePicks.map((cid, i) => {
                    const c = getChampion(cid);
                    return c ? (
                      <ChampionBadge key={`b-${i}`} champion={c} size="xs" />
                    ) : (
                      <div key={`b-${i}`} className="w-7 h-7 rounded-md bg-white/6" />
                    );
                  })}
                </div>
                <div className="flex items-center gap-1">
                  {preset.redPicks.map((cid, i) => {
                    const c = getChampion(cid);
                    return c ? (
                      <ChampionBadge key={`r-${i}`} champion={c} size="xs" />
                    ) : (
                      <div key={`r-${i}`} className="w-7 h-7 rounded-md bg-white/6" />
                    );
                  })}
                </div>
              </div>
            </div>
          ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
