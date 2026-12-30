import { useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  Ban,
  BookmarkPlus,
  Check,
  FolderOpen,
  Map,
  RotateCcw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { CHAMPIONS, getChampion } from '../data/champions';
import { DEFAULT_LINEUP_IDS } from '../data/defaults';
import { computePlayerChampionStats } from '../lib/stats';
import type {
  DraftPreset,
  LaneRole,
  MatchResultRecord,
  PlayerProfile,
  TeamSide,
  TierKey,
} from '../types';
import { LANE_ORDER, ROLE_SHORT, TIER_META, TIER_ORDER } from '../types';
import { ChampionBadge } from './ChampionBadge';
import { PlayerAvatar } from './PlayerAvatar';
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
  matches: MatchResultRecord[];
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
  matches,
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
  const [swapLaneIndex, setSwapLaneIndex] = useState<number | null>(null);

  const playerMap = useMemo(
    () => Object.fromEntries(players.map((p) => [p.id, p])),
    [players]
  );

  const fallbackLineupIds = useMemo(() => {
    const main = players.filter((p) => !p.isSub);
    return LANE_ORDER.map((_, idx) => {
      const def = DEFAULT_LINEUP_IDS[idx];
      if (def && playerMap[def]) return def;
      return main[idx]?.id || players[idx]?.id || '';
    });
  }, [players, playerMap]);

  const getLineupPlayerId = (laneIdx: number) => {
    const current = activeDraft.ourLineup[laneIdx];
    if (current && playerMap[current]) return current;
    return fallbackLineupIds[laneIdx] || '';
  };

  const resolvedLineupIds = useMemo(
    () =>
      LANE_ORDER.map((_, idx) => {
        const current = activeDraft.ourLineup[idx];
        if (current && playerMap[current]) return current;
        return fallbackLineupIds[idx] || '';
      }),
    [activeDraft.ourLineup, fallbackLineupIds, playerMap]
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
    const pid = getLineupPlayerId(selectedSlot.index);
    return pid ? playerMap[pid] : undefined;
  }, [isTeamMember, selectedSlot, activeDraft.ourSide, resolvedLineupIds, playerMap]);

  const focusedPlayerChampStats = useMemo(() => {
    if (!focusedPlayer || matches.length === 0) return {};
    return computePlayerChampionStats(focusedPlayer.id, matches);
  }, [focusedPlayer, matches]);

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

  const assignPlayerToLane = (laneIndex: number, playerId: string) => {
    const nextLineup = [...resolvedLineupIds];
    const currentAtLane = nextLineup[laneIndex];
    if (currentAtLane === playerId) {
      setSwapLaneIndex(null);
      return;
    }
    const existingLane = nextLineup.findIndex((id, i) => i !== laneIndex && id === playerId);
    if (existingLane !== -1) {
      nextLineup[existingLane] = currentAtLane || '';
    }
    nextLineup[laneIndex] = playerId;
    onChangeActiveDraft({ ...activeDraft, ourLineup: nextLineup });
    setSwapLaneIndex(null);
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
    const accent = side === 'blue' ? 'text-sky-400' : 'text-rose-400';
    const activeStyle =
      side === 'blue'
        ? 'bg-sky-500/12 border-sky-400/70'
        : 'bg-rose-500/12 border-rose-400/70';

    return (
      <div className="tac-frame bg-[#15181C] border border-[#262A30] rounded-[2px]">
        {/* Header strip */}
        <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 border-b border-[#262A30] bg-[#131619]">
          <div className="flex items-center gap-2 min-w-0">
            <span
              className={`w-2 h-2 rounded-[1px] shrink-0 ${
                side === 'blue' ? 'bg-sky-400' : 'bg-rose-400'
              }`}
            />
            <h2 className="font-display text-sm font-bold uppercase tracking-[0.06em] text-[#ECEFF2] truncate">
              {!isTeamMember ? (side === 'blue' ? 'Синие' : 'Красные') : isOurs ? 'Iron Mantis' : 'OPP'}
            </h2>
            {isTeamMember && isOurs && (
              <span className="text-[9px] font-mono font-bold uppercase tracking-[0.08em] px-1 py-[1px] border border-[#C6F02B]/60 text-[#C6F02B] rounded-[2px] shrink-0">
                МЫ
              </span>
            )}
          </div>
          <span className={`text-[11px] font-mono font-semibold tabular-nums ${accent}`}>
            {picks.filter(Boolean).length}/5
          </span>
        </div>

        <div className="p-3 space-y-3">
          {/* Bans row */}
          <div className="space-y-1">
            <div className="text-[9px] font-mono uppercase tracking-[0.1em] text-[#5F6670]">
              Баны 1–5
            </div>
            <div className="grid grid-cols-5 gap-1">
              {bans.map((cid, idx) => {
                const champ = getChampion(cid);
                const active = isSelected(side, 'ban', idx);
                return (
                  <button
                    key={idx}
                    onClick={() => selectSlot({ side, kind: 'ban', index: idx })}
                    title={`Бан ${idx + 1}`}
                    className={`relative h-10 border rounded-[2px] flex items-center justify-center transition-colors ${
                      active
                        ? activeStyle
                        : 'bg-[#111315] border-[#262A30] hover:border-[#3A404A]'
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
                          className="absolute -top-1.5 -right-1.5 w-4 h-4 rounded-[2px] bg-[#1A1D21] border border-[#3A404A] text-[#8E95A0] hover:text-[#ECEFF2] inline-flex items-center justify-center"
                        >
                          <X className="w-2.5 h-2.5" />
                        </span>
                      </>
                    ) : (
                      <span className="text-[10px] font-mono text-[#5F6670] flex items-center gap-0.5">
                        <Ban className="w-3 h-3 opacity-60" />
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Picks list */}
          <div className="border border-[#262A30] rounded-[2px] divide-y divide-[#1E2227] bg-[#111315]">
            {LANE_ORDER.map((lane, idx) => {
              const cid = picks[idx];
              const champ = getChampion(cid);
              const active = isSelected(side, 'pick', idx);
              const pid = isTeamMember && isOurs ? getLineupPlayerId(idx) : undefined;
              const player = pid ? playerMap[pid] : undefined;
              const tier = player && cid ? getPlayerTierForChampion(player, cid) : null;

              return (
                <div
                  key={lane}
                  className={`flex items-center gap-2 px-2.5 py-2 border-l-2 transition-colors ${
                    active
                      ? side === 'blue'
                        ? 'bg-sky-500/10 border-l-sky-400'
                        : 'bg-rose-500/10 border-l-rose-400'
                      : 'border-l-transparent hover:bg-[#1A1D21]'
                  }`}
                >
                  <button
                    onClick={() => selectSlot({ side, kind: 'pick', index: idx })}
                    className="flex-1 flex items-center gap-2.5 min-w-0 text-left"
                  >
                    {champ ? (
                      <ChampionBadge champion={champ} size="sm" tier={tier || undefined} />
                    ) : (
                      <div className="w-9 h-9 rounded-[2px] bg-[#15181C] border border-[#262A30] flex items-center justify-center shrink-0">
                        <RoleIcon role={lane} className="w-4 h-4 text-[#5F6670]" />
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-[#ECEFF2] truncate leading-tight">
                        {champ ? champ.name : ROLE_SHORT[lane]}
                      </div>
                      {player && (
                        <div
                          className={`text-[10px] font-mono flex items-center gap-1 truncate mt-0.5 ${
                            player.isSub ? 'text-amber-300' : 'text-[#C6F02B]'
                          }`}
                        >
                          <span className="truncate">{player.nickname}</span>
                          {player.isCaptain && <CaptainBadge className="text-[8px] px-1 py-[1px]" />}
                        </div>
                      )}
                    </div>
                  </button>

                  <div className="flex items-center gap-1 shrink-0">
                    {isTeamMember && isOurs && players.length > 1 && (
                      <button
                        type="button"
                        onClick={() => setSwapLaneIndex(idx)}
                        aria-label="Заменить игрока"
                        title="Заменить игрока"
                        className={`h-7 w-7 inline-flex items-center justify-center rounded-[2px] border transition-colors ${
                          player?.isSub
                            ? 'bg-amber-500/15 border-amber-500/50 text-amber-300 hover:bg-amber-500/25'
                            : 'bg-[#15181C] border-[#262A30] text-[#8E95A0] hover:text-[#C6F02B] hover:border-[#C6F02B]/50'
                        }`}
                      >
                        <ArrowLeftRight className="w-3.5 h-3.5" />
                      </button>
                    )}
                    {cid && (
                      <button
                        onClick={() => clearSlot({ side, kind: 'pick', index: idx })}
                        aria-label="Очистить"
                        className="w-7 h-7 inline-flex items-center justify-center rounded-[2px] text-[#5F6670] hover:text-rose-400 hover:bg-[#15181C]"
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
      </div>
    );
  };

  return (
    <div className="space-y-5 sm:space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-3 pb-3 border-b border-[#262A30]">
        <div className="flex items-baseline gap-2.5">
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-[0.04em] uppercase text-[#ECEFF2]">
            Драфт
          </h1>
        </div>

        <div className="flex items-center gap-1.5">
          <div className="h-8 flex items-center border border-[#262A30] bg-[#111315] rounded-[2px] overflow-hidden divide-x divide-[#262A30]">
            {(['blue', 'red'] as TeamSide[]).map((side) => (
              <button
                key={side}
                onClick={() => {
                  onChangeActiveDraft({ ...activeDraft, ourSide: side });
                  setSelectedSlot({ side, kind: 'pick', index: 0 });
                }}
                className={`h-full px-3 text-[11px] font-mono font-bold uppercase tracking-[0.06em] transition-colors inline-flex items-center justify-center ${
                  activeDraft.ourSide === side
                    ? side === 'blue'
                      ? 'bg-sky-600 text-white'
                      : 'bg-rose-600 text-white'
                    : 'text-[#8E95A0] hover:text-[#ECEFF2]'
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
            className="w-8 h-8 inline-flex items-center justify-center text-[#8E95A0] hover:text-[#ECEFF2] border border-[#262A30] bg-[#15181C] hover:border-[#3A404A] rounded-[2px] transition-colors shrink-0"
          >
            <RotateCcw className="w-4 h-4" />
          </button>

          <button
            onClick={() => onOpenInSandbox(activeDraft)}
            aria-label="Открыть в карте"
            title="Открыть в карте"
            className="w-8 h-8 inline-flex items-center justify-center text-[#111315] bg-[#C6F02B] hover:bg-[#D4F750] rounded-[2px] transition-colors shrink-0"
          >
            <Map className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Mobile Segmented Switcher */}
      <div className="xl:hidden grid grid-cols-3 border border-[#262A30] bg-[#15181C] rounded-[2px] overflow-hidden divide-x divide-[#262A30]">
        {(
          [
            { id: 'blue', label: 'Синие', activeClass: 'bg-sky-600 text-white' },
            { id: 'picker', label: 'Выбор', activeClass: 'bg-[#C6F02B] text-[#111315]' },
            { id: 'red', label: 'Красные', activeClass: 'bg-rose-600 text-white' },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            onClick={() => setMobilePane(tab.id)}
            className={`py-2 text-[11px] font-mono font-bold uppercase tracking-[0.06em] transition-colors ${
              mobilePane === tab.id ? tab.activeClass : 'text-[#8E95A0] hover:text-[#ECEFF2]'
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
          } xl:block bg-[#15181C] border border-[#262A30] rounded-[2px]`}
        >
          {/* Active Slot Strip */}
          <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 border-b border-[#262A30] bg-[#131619] text-xs">
            <div className="inline-flex items-center gap-2 font-mono">
              <span
                className={`w-2 h-2 rounded-[1px] ${
                  selectedSlot.side === 'blue' ? 'bg-sky-400' : 'bg-rose-400'
                }`}
              />
              {selectedSlot.kind === 'ban' ? (
                <Ban className="w-3.5 h-3.5 text-[#8E95A0]" />
              ) : (
                <RoleIcon role={LANE_ORDER[selectedSlot.index]} className="w-3.5 h-3.5 text-[#C6F02B]" />
              )}
              <span className="font-bold text-[#ECEFF2] tracking-[0.06em]">
                {selectedSlot.kind === 'ban'
                  ? `BAN ${selectedSlot.index + 1}`
                  : ROLE_SHORT[LANE_ORDER[selectedSlot.index]]}
              </span>
            </div>
            {focusedPlayer && (
              <button
                type="button"
                onClick={() => setSwapLaneIndex(selectedSlot.index)}
                title="Заменить игрока на этой линии"
                className="inline-flex items-center gap-1.5 px-2 py-1 rounded-[2px] border border-[#262A30] bg-[#111315] hover:border-[#C6F02B]/50 text-[11px] font-mono font-semibold transition-colors"
              >
                <RoleIcon role={focusedPlayer.role} className="w-3.5 h-3.5 text-[#C6F02B]" />
                <span className={focusedPlayer.isSub ? 'text-amber-300' : 'text-[#C6F02B]'}>
                  {focusedPlayer.nickname}
                </span>
                {focusedPlayer.isCaptain && <CaptainBadge className="text-[8px] px-1 py-[1px]" />}
                {players.length > 1 && <ArrowLeftRight className="w-3 h-3 text-[#8E95A0]" />}
              </button>
            )}
          </div>

          <div className="p-3.5 space-y-3.5">
            {/* Player Tier Recommendations */}
            {focusedPlayer && recommended.length > 0 && (
              <div className="flex gap-1.5 overflow-x-auto pb-1.5 border-b border-[#1E2227]">
                {recommended.map(({ id, tier, taken }) => {
                  const champ = getChampion(id);
                  if (!champ) return null;
                  const stat = focusedPlayerChampStats[id.toLowerCase()];
                  const wrColor = !stat
                    ? '#5F6670'
                    : stat.winRate >= 55
                      ? '#C6F02B'
                      : stat.winRate >= 45
                        ? '#ECEFF2'
                        : '#FB7185';
                  return (
                    <button
                      key={id}
                      onClick={() => assignChampion(id)}
                      title={
                        stat
                          ? `${champ.name}: ${stat.wins}W/${stat.losses}L (${stat.winRate}%) KDA ${stat.kda.toFixed(2)} (${stat.avgKills}/${stat.avgDeaths}/${stat.avgAssists})`
                          : champ.name
                      }
                      className={`flex flex-col items-center gap-0.5 p-1.5 border rounded-[2px] shrink-0 w-[78px] transition-colors ${
                        taken
                          ? 'opacity-35 bg-[#111315] border-[#1E2227]'
                          : 'bg-[#111315] border-[#262A30] hover:border-[#3A404A] hover:bg-[#1A1D21]'
                      }`}
                    >
                      <ChampionBadge champion={champ} size="sm" tier={tier} muted={taken} />
                      <span
                        className="text-[10px] font-medium truncate max-w-full mt-0.5"
                        style={{ color: taken ? '#5F6670' : TIER_META[tier].color }}
                      >
                        {champ.name}
                      </span>
                      {stat ? (
                        <div className="text-[9px] font-mono tabular-nums leading-tight text-center">
                          <span style={{ color: taken ? '#5F6670' : wrColor }} className="font-bold">
                            {stat.winRate}%
                          </span>
                          <span className="text-[#5F6670] ml-1">
                            {stat.wins}/{stat.losses}
                          </span>
                          <div className="text-[#8E95A0]">KDA {stat.kda.toFixed(1)}</div>
                        </div>
                      ) : (
                        <span className="text-[9px] font-mono text-[#4A525E] leading-tight">
                          —
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            )}

            {/* Search & Role Filter */}
            <div className="space-y-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-[#5F6670] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Поиск чемпиона..."
                  className="w-full pl-9 pr-3 py-2 text-xs bg-[#111315] border border-[#262A30] rounded-[2px] text-[#ECEFF2] placeholder:text-[#5F6670] focus:outline-none focus:border-[#C6F02B]"
                />
              </div>

              <div className="flex gap-1 overflow-x-auto pb-0.5">
                {(['all', 'top', 'jungle', 'mid', 'adc', 'sup'] as const).map((r) => (
                  <button
                    key={r}
                    onClick={() => setRoleFilter(r)}
                    className={`inline-flex items-center justify-center gap-1 px-2.5 py-1.5 text-[11px] font-mono uppercase tracking-[0.05em] border rounded-[2px] transition-colors whitespace-nowrap shrink-0 ${
                      roleFilter === r
                        ? 'bg-[#C6F02B] border-[#C6F02B] text-[#111315] font-bold'
                        : 'bg-[#111315] border-[#262A30] text-[#8E95A0] hover:text-[#ECEFF2]'
                    }`}
                  >
                    {r === 'all' ? 'Все' : <RoleIcon role={r} className="w-3.5 h-3.5" />}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-4 sm:grid-cols-5 gap-1.5 max-h-[300px] overflow-y-auto pr-0.5">
                {filteredChampions.map((champ) => {
                  const taken = usedIds.has(champ.id);
                  const tier = focusedPlayer ? getPlayerTierForChampion(focusedPlayer, champ.id) : null;
                  const stat = focusedPlayer
                    ? focusedPlayerChampStats[champ.id.toLowerCase()]
                    : undefined;
                  return (
                    <button
                      key={champ.id}
                      onClick={() => assignChampion(champ.id)}
                      title={
                        stat
                          ? `${champ.name}: ${stat.wins}W/${stat.losses}L (${stat.winRate}%) KDA ${stat.kda.toFixed(2)}`
                          : champ.name
                      }
                      className={`min-w-0 flex flex-col items-center gap-0.5 p-1.5 border rounded-[2px] transition-colors ${
                        taken
                          ? 'opacity-30 bg-[#111315] border-[#1E2227]'
                          : 'bg-[#111315] border-[#262A30] hover:border-[#3A404A] hover:bg-[#1A1D21]'
                      }`}
                    >
                      <ChampionBadge champion={champ} size="sm" tier={tier || undefined} muted={taken} />
                      <span className="text-[10px] font-medium text-[#ECEFF2] truncate max-w-full mt-0.5">
                        {champ.name}
                      </span>
                      {stat && (
                        <span
                          className={`text-[9px] font-mono tabular-nums leading-none ${
                            stat.winRate >= 55
                              ? 'text-[#C6F02B]'
                              : stat.winRate >= 45
                                ? 'text-[#CFD4DC]'
                                : 'text-rose-400'
                          }`}
                        >
                          {stat.winRate}% {stat.kda.toFixed(1)}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Save Bar (team members only) */}
            {isTeamMember && (
              <div className="pt-2.5 border-t border-[#262A30] flex items-center gap-2">
                <input
                  maxLength={80}
                  value={activeDraft.name}
                  onChange={(e) => onChangeActiveDraft({ ...activeDraft, name: e.target.value })}
                  placeholder="Название заготовки..."
                  className="flex-1 min-w-0 px-3 py-2 text-xs bg-[#111315] border border-[#262A30] rounded-[2px] text-[#ECEFF2] placeholder:text-[#5F6670] focus:outline-none focus:border-[#C6F02B]"
                />
                <button
                  onClick={handleSave}
                  aria-label="Сохранить"
                  className={`px-3.5 py-2 text-[11px] font-mono font-bold uppercase tracking-[0.06em] rounded-[2px] inline-flex items-center gap-1.5 shrink-0 transition-colors ${
                    saveNotice
                      ? 'bg-[#D4F750] text-[#111315]'
                      : 'bg-[#C6F02B] hover:bg-[#D4F750] text-[#111315]'
                  }`}
                >
                  <BookmarkPlus className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">{saveNotice ? 'OK' : 'Сохранить'}</span>
                </button>
              </div>
            )}
          </div>
        </div>

        <div className={`${mobilePane === 'red' ? 'block' : 'hidden'} xl:block`}>
          {renderSidePicks('red')}
        </div>
      </div>

      {/* Saved Team Presets (team members only) */}
      {isTeamMember && (
        <section className="space-y-2.5">
          <div className="flex items-center justify-between pb-2 border-b border-[#262A30]">
            <div className="inline-flex items-center gap-2">
              <h2 className="font-display text-sm sm:text-base font-bold uppercase tracking-[0.08em] text-[#ECEFF2]">
                Заготовки
              </h2>
              <span className="text-xs font-mono tabular-nums text-[#5F6670]">
                [{drafts.length}]
              </span>
            </div>
          </div>

          {drafts.length === 0 ? (
            <div className="bg-[#15181C] border border-[#262A30] rounded-[2px] px-4 py-6 text-center text-xs text-[#8E95A0]">
              Пока нет сохранённых драфтов команды
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {drafts.map((preset) => (
                <div
                  key={preset.id}
                  className="bg-[#15181C] border border-[#262A30] rounded-[2px] p-3.5 space-y-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className={`w-2 h-2 rounded-[1px] shrink-0 ${
                          preset.ourSide === 'blue' ? 'bg-sky-400' : 'bg-rose-400'
                        }`}
                      />
                      <h3 className="font-display text-base font-bold text-[#ECEFF2] truncate">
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
                        className="w-8 h-8 inline-flex items-center justify-center rounded-[2px] border border-[#262A30] bg-[#111315] hover:border-[#3A404A] text-[#ECEFF2]"
                      >
                        <FolderOpen className="w-3.5 h-3.5" />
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
                        aria-label="В карту"
                        title="В карту"
                        className="w-8 h-8 inline-flex items-center justify-center rounded-[2px] bg-[#C6F02B] hover:bg-[#D4F750] text-[#111315]"
                      >
                        <Map className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => onDeletePreset(preset.id)}
                        aria-label="Удалить"
                        title="Удалить"
                        className="w-8 h-8 inline-flex items-center justify-center rounded-[2px] border border-[#262A30] bg-[#111315] text-[#5F6670] hover:text-rose-400 hover:border-rose-500/40"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#1E2227] overflow-x-auto">
                    <div className="flex items-center gap-1">
                      {preset.bluePicks.map((cid, i) => {
                        const c = getChampion(cid);
                        return c ? (
                          <ChampionBadge key={`b-${i}`} champion={c} size="xs" />
                        ) : (
                          <div
                            key={`b-${i}`}
                            className="w-7 h-7 rounded-[2px] bg-[#111315] border border-[#262A30]"
                          />
                        );
                      })}
                    </div>
                    <div className="flex items-center gap-1">
                      {preset.redPicks.map((cid, i) => {
                        const c = getChampion(cid);
                        return c ? (
                          <ChampionBadge key={`r-${i}`} champion={c} size="xs" />
                        ) : (
                          <div
                            key={`r-${i}`}
                            className="w-7 h-7 rounded-[2px] bg-[#111315] border border-[#262A30]"
                          />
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
      {/* Player Substitution Modal */}
      {swapLaneIndex !== null && (() => {
        const targetLane = LANE_ORDER[swapLaneIndex];
        const currentPlayerId = getLineupPlayerId(swapLaneIndex);
        const mainPlayers = players.filter((p) => !p.isSub);
        const subPlayers = players.filter((p) => p.isSub);

        const renderCandidate = (candidate: PlayerProfile) => {
          const isCurrent = candidate.id === currentPlayerId;
          const otherLaneIdx = resolvedLineupIds.findIndex(
            (id, i) => i !== swapLaneIndex && id === candidate.id
          );
          const otherLane = otherLaneIdx !== -1 ? LANE_ORDER[otherLaneIdx] : null;
          return (
            <button
              key={candidate.id}
              type="button"
              onClick={() => assignPlayerToLane(swapLaneIndex, candidate.id)}
              className={`w-full flex items-center justify-between gap-3 px-3 py-2 border rounded-[2px] text-left transition-colors ${
                isCurrent
                  ? 'bg-[#C6F02B]/10 border-[#C6F02B]/60'
                  : 'bg-[#111315] border-[#262A30] hover:border-[#3A404A] hover:bg-[#1A1D21]'
              }`}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <PlayerAvatar
                  playerId={candidate.id}
                  nickname={candidate.nickname}
                  role={candidate.role}
                  className="w-8 h-8 rounded-[2px]"
                />
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span
                      className={`text-sm font-medium truncate ${
                        candidate.isSub ? 'text-amber-200' : 'text-[#ECEFF2]'
                      }`}
                    >
                      {candidate.nickname}
                    </span>
                    {candidate.isCaptain && <CaptainBadge className="text-[8px] px-1 py-[1px]" />}
                  </div>
                  <div className="flex items-center gap-1.5 text-[10px] font-mono text-[#8E95A0]">
                    <RoleIcon role={candidate.role} className="w-3 h-3" />
                    <span>{candidate.role === 'sub' ? 'Запас' : ROLE_SHORT[candidate.role]}</span>
                    {otherLane && (
                      <span className="text-sky-300">
                        на {ROLE_SHORT[otherLane]} (поменяются)
                      </span>
                    )}
                  </div>
                </div>
              </div>
              {isCurrent ? (
                <span className="w-6 h-6 rounded-[2px] bg-[#C6F02B] text-[#111315] inline-flex items-center justify-center shrink-0">
                  <Check className="w-3.5 h-3.5" />
                </span>
              ) : (
                <ArrowLeftRight className="w-3.5 h-3.5 text-[#5F6670] shrink-0" />
              )}
            </button>
          );
        };

        return (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
            onClick={() => setSwapLaneIndex(null)}
          >
            <div
              className="w-full max-w-sm bg-[#15181C] border border-[#262A30] rounded-[2px] shadow-2xl overflow-hidden"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-[#262A30] bg-[#131619]">
                <div className="flex items-center gap-2 min-w-0">
                  <RoleIcon role={targetLane} className="w-4 h-4 text-[#C6F02B] shrink-0" />
                  <h3 className="font-display text-sm font-bold uppercase tracking-[0.06em] text-[#ECEFF2] truncate">
                    Игрок на {ROLE_SHORT[targetLane]}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setSwapLaneIndex(null)}
                  aria-label="Закрыть"
                  className="w-7 h-7 inline-flex items-center justify-center rounded-[2px] text-[#8E95A0] hover:text-[#ECEFF2] hover:bg-[#1A1D21]"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-3.5 space-y-3 max-h-[70vh] overflow-y-auto">
                {mainPlayers.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="text-[10px] font-mono uppercase tracking-[0.08em] text-[#8E95A0]">
                      Основа
                    </div>
                    <div className="space-y-1.5">{mainPlayers.map(renderCandidate)}</div>
                  </div>
                )}

                {subPlayers.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="text-[10px] font-mono uppercase tracking-[0.08em] text-amber-300/80">
                      Запас
                    </div>
                    <div className="space-y-1.5">{subPlayers.map(renderCandidate)}</div>
                  </div>
                )}
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
