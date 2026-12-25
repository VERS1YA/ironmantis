import React, { useMemo, useRef, useState } from 'react';
import {
  BookmarkPlus,
  Compass,
  Eraser,
  Eye,
  FolderOpen,
  Map as MapIcon,
  MousePointer2,
  PenTool,
  RotateCcw,
  Shield,
  Tag,
  Trash2,
  Undo2,
  Users,
} from 'lucide-react';
import { getChampion } from '../data/champions';
import { MAP_OBJECTIVES, MAP_TOWERS } from '../data/defaults';
import type {
  DraftPreset,
  DrawingStroke,
  LaneRole,
  MapToken,
  TacticSetup,
} from '../types';
import { LANE_ORDER, MINIMAP_IMAGE_URL, ROLE_SHORT } from '../types';
import type { ActiveDraftState } from './DraftView';
import { ChampionBadge } from './ChampionBadge';
import { RoleIcon } from './RoleIcon';
import type { Champion } from '../types';

function MapHeroAvatar({ champion }: { champion: Champion }) {
  const [imgErr, setImgErr] = useState(false);

  React.useEffect(() => {
    setImgErr(false);
  }, [champion.avatar]);

  if (champion.avatar && !imgErr) {
    return (
      <img
        src={champion.avatar}
        alt={champion.name}
        referrerPolicy="no-referrer"
        draggable={false}
        onError={() => setImgErr(true)}
        className="w-full h-full object-cover object-center rounded-full pointer-events-none"
      />
    );
  }

  return <span className="leading-none">{champion.short}</span>;
}

type ToolMode = 'move' | 'ward-yellow' | 'ward-red' | 'tower' | 'draw' | 'erase';

interface SandboxViewProps {
  drafts: DraftPreset[];
  activeDraft: ActiveDraftState;
  tactics: TacticSetup[];
  onSaveTactic: (setup: TacticSetup) => void;
  onDeleteTactic: (id: string) => void;
  initialDraftToLoad?: ActiveDraftState | null;
  onClearInitialDraft?: () => void;
  isTeamMember: boolean;
}

const DEFAULT_POSITIONS: Record<'blue' | 'red', Record<LaneRole, { x: number; y: number }>> = {
  blue: {
    top: { x: 17, y: 27 },
    jungle: { x: 35, y: 49 },
    mid: { x: 42, y: 58 },
    adc: { x: 64, y: 84 },
    sup: { x: 60, y: 80 },
  },
  red: {
    top: { x: 28, y: 16 },
    jungle: { x: 64, y: 48 },
    mid: { x: 58, y: 42 },
    adc: { x: 82, y: 69 },
    sup: { x: 78, y: 65 },
  },
};

const EMPTY_DRAFT_STATE: ActiveDraftState = {
  name: 'Пустой драфт',
  note: '',
  ourSide: 'blue',
  blueBans: ['', '', '', '', ''],
  redBans: ['', '', '', '', ''],
  bluePicks: ['', '', '', '', ''],
  redPicks: ['', '', '', '', ''],
  ourLineup: [],
};

function buildTokensFromDraft(draft: ActiveDraftState): MapToken[] {
  const result: MapToken[] = [];
  LANE_ORDER.forEach((role, i) => {
    const cid = draft.bluePicks[i] || '';
    const pos = DEFAULT_POSITIONS.blue[role];
    result.push({
      id: cid ? `tok-b-${role}-${cid}` : `tok-b-${role}-empty`,
      kind: 'champ-blue',
      championId: cid || undefined,
      role,
      x: pos.x,
      y: pos.y,
    });
  });
  LANE_ORDER.forEach((role, i) => {
    const cid = draft.redPicks[i] || '';
    const pos = DEFAULT_POSITIONS.red[role];
    result.push({
      id: cid ? `tok-r-${role}-${cid}` : `tok-r-${role}-empty`,
      kind: 'champ-red',
      championId: cid || undefined,
      role,
      x: pos.x,
      y: pos.y,
    });
  });
  return result;
}

export function SandboxView({
  drafts,
  activeDraft,
  tactics,
  onSaveTactic,
  onDeleteTactic,
  initialDraftToLoad,
  onClearInitialDraft,
  isTeamMember,
}: SandboxViewProps) {
  const mapRef = useRef<HTMLDivElement>(null);
  const [mapImgFailed, setMapImgFailed] = useState(false);

  const [tool, setTool] = useState<ToolMode>('move');
  const [showVision, setShowVision] = useState(true);
  const [showObjectives, setShowObjectives] = useState(true);
  const [showLabels, setShowLabels] = useState(false);
  const [drawColor, setDrawColor] = useState('#22C55E');

  const [loadedDraftName, setLoadedDraftName] = useState<string>(
    initialDraftToLoad?.name || activeDraft.name || 'Драфт'
  );
  const [tokens, setTokens] = useState<MapToken[]>(() => {
    if (initialDraftToLoad) return buildTokensFromDraft(initialDraftToLoad);
    return buildTokensFromDraft(activeDraft);
  });
  const [destroyedTowers, setDestroyedTowers] = useState<string[]>([]);
  const [strokes, setStrokes] = useState<DrawingStroke[]>([]);
  const [activeStroke, setActiveStroke] = useState<DrawingStroke | null>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [tacticName, setTacticName] = useState('');

  React.useEffect(() => {
    if (initialDraftToLoad && onClearInitialDraft) {
      setTokens(buildTokensFromDraft(initialDraftToLoad));
      setLoadedDraftName(initialDraftToLoad.name || 'Драфт');
      onClearInitialDraft();
    }
  }, [initialDraftToLoad, onClearInitialDraft]);

  const yellowWardCount = useMemo(
    () => tokens.filter((t) => t.kind === 'ward-yellow').length,
    [tokens]
  );
  const redWardCount = useMemo(
    () => tokens.filter((t) => t.kind === 'ward-red').length,
    [tokens]
  );

  const sourceDraft = useMemo(() => {
    if (loadedDraftName === EMPTY_DRAFT_STATE.name) return EMPTY_DRAFT_STATE;
    if (isTeamMember) {
      return drafts.find((d) => d.name === loadedDraftName) || activeDraft;
    }
    return activeDraft;
  }, [isTeamMember, drafts, loadedDraftName, activeDraft]);

  const getCoords = (e: React.PointerEvent<HTMLElement> | PointerEvent) => {
    const rect = mapRef.current?.getBoundingClientRect();
    if (!rect) return { x: 50, y: 50 };
    const x = Math.max(3, Math.min(97, ((e.clientX - rect.left) / rect.width) * 100));
    const y = Math.max(3, Math.min(97, ((e.clientY - rect.top) / rect.height) * 100));
    return { x, y };
  };

  const handleMapPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (tool === 'draw') {
      e.currentTarget.setPointerCapture(e.pointerId);
      const pt = getCoords(e);
      setActiveStroke({ id: `s-${Date.now()}`, color: drawColor, points: [pt] });
      return;
    }

    if (tool === 'ward-yellow' || tool === 'ward-red') {
      const pt = getCoords(e);
      setTokens((prev) => [
        ...prev.slice(-48),
        {
          id: `ward-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          kind: tool,
          x: pt.x,
          y: pt.y,
        },
      ]);
    }
  };

  const handleMapPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (draggingId) {
      const pt = getCoords(e);
      setTokens((prev) =>
        prev.map((t) => (t.id === draggingId ? { ...t, x: pt.x, y: pt.y } : t))
      );
      return;
    }

    if (tool === 'draw' && activeStroke) {
      const pt = getCoords(e);
      setActiveStroke((prev) =>
        prev ? { ...prev, points: [...prev.points, pt] } : null
      );
    }
  };

  const handleMapPointerUp = () => {
    if (draggingId) setDraggingId(null);
    if (activeStroke) {
      if (activeStroke.points.length > 1) {
        setStrokes((prev) => [...prev, activeStroke]);
      }
      setActiveStroke(null);
    }
  };

  const toggleTower = (towerId: string) => {
    setDestroyedTowers((prev) =>
      prev.includes(towerId) ? prev.filter((id) => id !== towerId) : [...prev, towerId]
    );
  };

  const addSingleChampion = (side: 'blue' | 'red', role: LaneRole, championId?: string) => {
    const kind = side === 'blue' ? 'champ-blue' : 'champ-red';
    if (championId) {
      if (tokens.some((t) => t.kind === kind && t.championId === championId)) return;
    } else {
      if (tokens.some((t) => t.kind === kind && !t.championId && t.role === role)) return;
    }
    const pos = DEFAULT_POSITIONS[side][role];
    setTokens((prev) => [
      ...prev.slice(-48),
      {
        id: `tok-${side}-${role}-${championId || 'role'}-${Date.now()}`,
        kind,
        championId: championId || undefined,
        role,
        x: pos.x,
        y: pos.y,
      },
    ]);
  };

  const loadDraftIntoMap = (draft: ActiveDraftState | DraftPreset) => {
    const wardsOnly = tokens.filter((t) => t.kind === 'ward-yellow' || t.kind === 'ward-red');
    const heroTokens = buildTokensFromDraft(draft);
    setTokens([...heroTokens, ...wardsOnly].slice(0, 50));
    setLoadedDraftName(draft.name || 'Драфт');
  };

  const handleSaveTactic = () => {
    const name = tacticName.trim() || `Схема ${tactics.length + 1}`;
    onSaveTactic({
      id: `tactic-${Date.now()}`,
      name,
      draftName: loadedDraftName,
      tokens: tokens.slice(0, 50),
      destroyedTowers: destroyedTowers.slice(0, 24),
      notes: '',
      updatedAt: new Date().toISOString(),
    });
    setTacticName('');
  };

  const polylineFromPoints = (pts: { x: number; y: number }[]) =>
    pts.map((p) => `${p.x.toFixed(2)},${p.y.toFixed(2)}`).join(' ');

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* Compact Header with Icon Counters */}
      <div className="flex items-center justify-between gap-2 pb-1">
        <div className="inline-flex items-center gap-2">
          <MapIcon className="w-5 h-5 text-[#22C55E]" />
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-wide text-white">
            Карта
          </h1>
        </div>

        <div className="flex items-center gap-3 text-xs font-mono tabular-nums">
          <span className="inline-flex items-center gap-1 text-amber-300" title="Жёлтые варды">
            <Eye className="w-3.5 h-3.5" />
            {yellowWardCount}
          </span>
          <span className="inline-flex items-center gap-1 text-red-400" title="Красные варды">
            <Eye className="w-3.5 h-3.5" />
            {redWardCount}
          </span>
          <span className="inline-flex items-center gap-1 text-[#C4CCD4]" title="Снесённые башни">
            <Shield className="w-3.5 h-3.5" />
            {destroyedTowers.length}
          </span>
        </div>
      </div>

      {/* Main Layout */}
      <div className="grid grid-cols-1 xl:grid-cols-[1fr_320px] gap-4 sm:gap-6 items-start">
        <div className="space-y-2.5">
          {/* Icon-First Toolbar */}
          <div className="bg-[#12161B] rounded-xl p-1.5 flex items-center justify-between gap-1 overflow-x-auto">
            <div className="grid grid-cols-6 sm:flex items-center gap-1 w-full sm:w-auto">
              {(
                [
                  { id: 'move', title: 'Двигать', Icon: MousePointer2, activeClass: 'bg-white/15 text-white' },
                  { id: 'ward-yellow', title: 'Жёлтый вард', Icon: Eye, activeClass: 'bg-amber-500/25 text-amber-300' },
                  { id: 'ward-red', title: 'Красный вард', Icon: Eye, activeClass: 'bg-red-500/25 text-red-300' },
                  { id: 'tower', title: 'Башни', Icon: Shield, activeClass: 'bg-sky-500/25 text-sky-300' },
                  { id: 'draw', title: 'Маркер', Icon: PenTool, activeClass: 'bg-[#16A34A]/25 text-[#4ADE80]' },
                  { id: 'erase', title: 'Удалить', Icon: Eraser, activeClass: 'bg-red-600/25 text-red-300' },
                ] as const
              ).map(({ id, title, Icon, activeClass }) => (
                <button
                  key={id}
                  onClick={() => setTool(id)}
                  aria-label={title}
                  title={title}
                  className={`h-10 sm:w-auto sm:px-3 inline-flex items-center justify-center gap-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                    tool === id
                      ? activeClass
                      : id === 'ward-yellow'
                        ? 'text-amber-300/75 hover:bg-white/8'
                        : id === 'ward-red'
                          ? 'text-red-400/75 hover:bg-white/8'
                          : 'text-[#9AA5B1] hover:text-white hover:bg-white/8'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  <span className="hidden sm:inline">{title.split(' ')[0]}</span>
                </button>
              ))}
            </div>

            <div className="hidden sm:flex items-center gap-1 shrink-0">
              {tool === 'draw' && (
                <>
                  {['#22C55E', '#F59E0B', '#EF4444', '#38BDF8'].map((c) => (
                    <button
                      key={c}
                      onClick={() => setDrawColor(c)}
                      className={`w-5 h-5 rounded-full border-2 ${
                        drawColor === c ? 'border-white' : 'border-transparent'
                      }`}
                      style={{ backgroundColor: c }}
                    />
                  ))}
                  <button
                    onClick={() => setStrokes((prev) => prev.slice(0, -1))}
                    aria-label="Отменить линию"
                    className="w-8 h-8 inline-flex items-center justify-center rounded-lg text-[#9AA5B1] hover:text-white hover:bg-white/8"
                  >
                    <Undo2 className="w-4 h-4" />
                  </button>
                </>
              )}
              <button
                onClick={() => {
                  setTokens([]);
                  setDestroyedTowers([]);
                  setStrokes([]);
                }}
                aria-label="Очистить"
                title="Очистить"
                className="w-9 h-9 inline-flex items-center justify-center text-[#9AA5B1] hover:text-red-400 hover:bg-white/8 rounded-lg"
              >
                <RotateCcw className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Draw controls row on mobile */}
          {tool === 'draw' && (
            <div className="sm:hidden flex items-center justify-between bg-[#12161B] rounded-xl px-3 py-2">
              <div className="flex items-center gap-2">
                {['#22C55E', '#F59E0B', '#EF4444', '#38BDF8'].map((c) => (
                  <button
                    key={c}
                    onClick={() => setDrawColor(c)}
                    className={`w-6 h-6 rounded-full border-2 ${
                      drawColor === c ? 'border-white scale-110' : 'border-transparent'
                    }`}
                    style={{ backgroundColor: c }}
                  />
                ))}
              </div>
              <button
                onClick={() => setStrokes((prev) => prev.slice(0, -1))}
                aria-label="Отменить"
                className="w-8 h-8 inline-flex items-center justify-center rounded-lg bg-white/8 text-white"
              >
                <Undo2 className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* Minimap */}
          <div className="relative w-full max-w-[700px] mx-auto aspect-square rounded-2xl overflow-hidden bg-[#0D1315] select-none touch-none shadow-2xl">
            <div
              ref={mapRef}
              onPointerDown={handleMapPointerDown}
              onPointerMove={handleMapPointerMove}
              onPointerUp={handleMapPointerUp}
              onPointerCancel={handleMapPointerUp}
              className={`relative w-full h-full ${
                tool === 'ward-yellow' || tool === 'ward-red' || tool === 'draw'
                  ? 'cursor-crosshair'
                  : 'cursor-default'
              }`}
            >
              {!mapImgFailed ? (
                <img
                  src={MINIMAP_IMAGE_URL}
                  alt="Мини-карта"
                  referrerPolicy="no-referrer"
                  draggable={false}
                  onError={() => setMapImgFailed(true)}
                  className="w-full h-full object-cover pointer-events-none"
                />
              ) : (
                <div className="w-full h-full bg-[#131C1B]" />
              )}

              {/* SVG Vision + Lines */}
              <svg
                viewBox="0 0 100 100"
                className="absolute inset-0 w-full h-full pointer-events-none"
                preserveAspectRatio="none"
              >
                {showVision &&
                  tokens.map((t) => {
                    if (t.kind === 'ward-yellow') {
                      return (
                        <circle
                          key={`vis-${t.id}`}
                          cx={t.x}
                          cy={t.y}
                          r={9.5}
                          fill="rgba(250, 204, 21, 0.14)"
                          stroke="rgba(250, 204, 21, 0.55)"
                          strokeWidth="0.35"
                          strokeDasharray="1.4 0.9"
                        />
                      );
                    }
                    if (t.kind === 'ward-red') {
                      return (
                        <circle
                          key={`vis-${t.id}`}
                          cx={t.x}
                          cy={t.y}
                          r={7.5}
                          fill="rgba(239, 68, 68, 0.16)"
                          stroke="rgba(248, 113, 113, 0.72)"
                          strokeWidth="0.4"
                          strokeDasharray="1 0.8"
                        />
                      );
                    }
                    return null;
                  })}
                {strokes.map((s) => (
                  <polyline
                    key={s.id}
                    points={polylineFromPoints(s.points)}
                    fill="none"
                    stroke={s.color}
                    strokeWidth="0.7"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeOpacity="0.9"
                  />
                ))}
                {activeStroke && (
                  <polyline
                    points={polylineFromPoints(activeStroke.points)}
                    fill="none"
                    stroke={activeStroke.color}
                    strokeWidth="0.7"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeOpacity="0.85"
                  />
                )}
              </svg>

              {/* Jungle Camps, Buffs & Epic Pits (Wild Rift reference icons & proportions) */}
              {showObjectives &&
                MAP_OBJECTIVES.map((obj) => {
                  if (obj.kind === 'blue' || obj.kind === 'red') {
                    // Iconic Wild Rift bracketed gold orb buff icon
                    return (
                      <div
                        key={obj.id}
                        style={{ left: `${obj.x}%`, top: `${obj.y}%` }}
                        title={`${obj.name} · ${obj.respawnText}`}
                        className="absolute -translate-x-1/2 -translate-y-1/2 w-[4.6%] aspect-square flex items-center justify-center drop-shadow-[0_1px_2px_rgba(0,0,0,0.85)] pointer-events-none"
                      >
                        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
                          {/* Curved outer crescent brackets */}
                          <path
                            d="M11 6.5A12.5 12.5 0 0 0 6.5 18A12.5 12.5 0 0 0 11 29.5"
                            fill="none"
                            stroke="#0B0E11"
                            strokeWidth="4.6"
                            strokeLinecap="round"
                          />
                          <path
                            d="M25 6.5A12.5 12.5 0 0 1 29.5 18A12.5 12.5 0 0 1 25 29.5"
                            fill="none"
                            stroke="#0B0E11"
                            strokeWidth="4.6"
                            strokeLinecap="round"
                          />
                          <path
                            d="M11 6.5A12.5 12.5 0 0 0 6.5 18A12.5 12.5 0 0 0 11 29.5"
                            fill="none"
                            stroke="#F59E0B"
                            strokeWidth="2.4"
                            strokeLinecap="round"
                          />
                          <path
                            d="M25 6.5A12.5 12.5 0 0 1 29.5 18A12.5 12.5 0 0 1 25 29.5"
                            fill="none"
                            stroke="#F59E0B"
                            strokeWidth="2.4"
                            strokeLinecap="round"
                          />
                          {/* Inner glowing buff ring + core */}
                          <circle
                            cx="18"
                            cy="18"
                            r="7.4"
                            fill="#FBBF24"
                            stroke="#0B0E11"
                            strokeWidth="2.2"
                          />
                          <circle cx="18" cy="18" r="3.4" fill="#FEF3C7" />
                        </svg>
                      </div>
                    );
                  }

                  if (obj.kind === 'camp') {
                    // Iconic Wild Rift small jungle camp amber diamond
                    return (
                      <div
                        key={obj.id}
                        style={{ left: `${obj.x}%`, top: `${obj.y}%` }}
                        title={`${obj.name} · ${obj.respawnText}`}
                        className="absolute -translate-x-1/2 -translate-y-1/2 w-[2.4%] aspect-square flex items-center justify-center drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)] pointer-events-none"
                      >
                        <svg viewBox="0 0 24 24" className="w-full h-full" aria-hidden="true">
                          <path
                            d="M12 2L22 12L12 22L2 12Z"
                            fill="#F59E0B"
                            stroke="#0B0E11"
                            strokeWidth="3.2"
                            strokeLinejoin="round"
                          />
                          <path d="M12 6.5L17.5 12L12 17.5L6.5 12Z" fill="#FDE68A" fillOpacity="0.65" />
                        </svg>
                      </div>
                    );
                  }

                  if (obj.kind === 'baron' || obj.kind === 'dragon') {
                    const isBaron = obj.kind === 'baron';
                    return (
                      <div
                        key={obj.id}
                        style={{ left: `${obj.x}%`, top: `${obj.y}%` }}
                        title={`${obj.name} · ${obj.respawnText}`}
                        className="absolute -translate-x-1/2 -translate-y-1/2 w-[4.4%] aspect-square flex items-center justify-center drop-shadow-[0_1px_3px_rgba(0,0,0,0.9)] pointer-events-none"
                      >
                        <svg viewBox="0 0 32 32" className="w-full h-full" aria-hidden="true">
                          <circle
                            cx="16"
                            cy="16"
                            r="13.5"
                            fill={isBaron ? '#3B0764' : '#451A03'}
                            fillOpacity="0.88"
                            stroke={isBaron ? '#C084FC' : '#F59E0B'}
                            strokeWidth="2.2"
                          />
                          {isBaron ? (
                            <path
                              d="M8.5 21L10.5 11.5L14 16L16 9.5L18 16L21.5 11.5L23.5 21Z"
                              fill="#E9D5FF"
                              stroke="#0B0E11"
                              strokeWidth="1.2"
                              strokeLinejoin="round"
                            />
                          ) : (
                            <path
                              d="M16 7.5C13.5 11 10.5 12.8 10.5 17C10.5 20.5 13 23.2 16 23.2C19 23.2 21.5 20.5 21.5 17C21.5 14 19.5 12.2 18.2 11C18.2 13 17 13.8 16.5 14C17.2 11.5 17 9.4 16 7.5Z"
                              fill="#FDE68A"
                              stroke="#0B0E11"
                              strokeWidth="1.2"
                              strokeLinejoin="round"
                            />
                          )}
                        </svg>
                      </div>
                    );
                  }

                  return null;
                })}

              {/* Towers & Nexus (exact Wild Rift reference silhouettes & proportional scale) */}
              {MAP_TOWERS.map((tower) => {
                const isDestroyed = destroyedTowers.includes(tower.id);
                const isNexus = tower.tier === 'nexus';
                const fill = isDestroyed
                  ? '#475569'
                  : tower.side === 'blue'
                    ? '#1296F3'
                    : '#EF3B3B';
                const shade = isDestroyed
                  ? '#334155'
                  : tower.side === 'blue'
                    ? '#026BC9'
                    : '#C51E23';
                const stroke = '#0B0E11';

                return (
                  <button
                    key={tower.id}
                    type="button"
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      if (tool === 'tower' || tool === 'erase') toggleTower(tower.id);
                    }}
                    title={tower.label}
                    style={{ left: `${tower.x}%`, top: `${tower.y}%` }}
                    className={`absolute -translate-x-1/2 -translate-y-1/2 flex items-center justify-center transition-transform ${
                      isNexus ? 'w-[8.4%] aspect-square' : 'w-[5.2%] aspect-[3/4]'
                    } ${isDestroyed ? 'opacity-45' : 'drop-shadow-[0_2px_3px_rgba(0,0,0,0.85)]'} ${
                      tool === 'tower' ? 'hover:scale-125 cursor-pointer' : 'cursor-default'
                    }`}
                  >
                    {isNexus ? (
                      <svg viewBox="0 0 48 48" className="w-full h-full" aria-hidden="true">
                        {/* Wild Rift square notched outer ring */}
                        <path
                          d="M11 6L17 11H31L37 6L42 11L37 17V31L42 37L37 42L31 37H17L11 42L6 37L11 31V17L6 11Z"
                          fill={fill}
                          stroke={stroke}
                          strokeWidth="3.2"
                          strokeLinejoin="round"
                        />
                        {/* Hollow interior cutout */}
                        <circle
                          cx="24"
                          cy="24"
                          r="10.5"
                          fill={isDestroyed ? '#1E293B' : '#0B0E11'}
                          fillOpacity={isDestroyed ? 0.7 : 0.85}
                        />
                        {/* Center glowing diamond core */}
                        <path
                          d="M24 14.5L33.5 24L24 33.5L14.5 24Z"
                          fill={fill}
                          stroke={stroke}
                          strokeWidth="2.6"
                          strokeLinejoin="round"
                        />
                      </svg>
                    ) : (
                      <svg viewBox="0 0 36 48" className="w-full h-full" aria-hidden="true">
                        {/* Iconic Wild Rift flat-top T-cap pedestal turret */}
                        <path
                          d="M18 3L23 6.5H31.5V14L27.5 18.5H23.5L25 36.5L28 40V44.5H8V40L11 36.5L12.5 18.5H8.5L4.5 14V6.5H13L18 3Z"
                          fill={fill}
                          stroke={stroke}
                          strokeWidth="3.2"
                          strokeLinejoin="round"
                        />
                        {/* Subtle lower shadow bevel matching reference */}
                        <path
                          d="M13 18.5H23L24.5 37L27 40.5V43H9V40.5L11.5 37L13 18.5Z"
                          fill={shade}
                          fillOpacity="0.6"
                        />
                        <path
                          d="M10 14.5H26"
                          stroke={stroke}
                          strokeWidth="2.4"
                          strokeLinecap="round"
                        />
                        {isDestroyed && (
                          <path
                            d="M7 9L29 39M29 9L7 39"
                            stroke="#F8FAFC"
                            strokeWidth="3.4"
                            strokeLinecap="round"
                          />
                        )}
                      </svg>
                    )}
                  </button>
                );
              })}

              {showLabels &&
                MAP_TOWERS.filter((t) => t.tier !== 'inhib').map((t) => (
                  <div
                    key={`lbl-${t.id}`}
                    style={{ left: `${t.x}%`, top: `${t.y + 4}%` }}
                    className="absolute -translate-x-1/2 px-1 bg-black/75 rounded text-[7px] sm:text-[8px] font-mono text-white/90 whitespace-nowrap pointer-events-none"
                  >
                    {t.tier === 'nexus' ? 'NX' : t.tier === 'outer' ? 'T1' : 'T2'}
                  </div>
                ))}

              {/* Wards & Champions */}
              {tokens.map((tok) => {
                const isChamp = tok.kind === 'champ-blue' || tok.kind === 'champ-red';
                const champ = tok.championId ? getChampion(tok.championId) : undefined;

                if (tok.kind === 'ward-yellow' || tok.kind === 'ward-red') {
                  const isYellow = tok.kind === 'ward-yellow';
                  return (
                    <div
                      key={tok.id}
                      style={{ left: `${tok.x}%`, top: `${tok.y}%` }}
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        if (tool === 'erase') {
                          setTokens((prev) => prev.filter((item) => item.id !== tok.id));
                          return;
                        }
                        if (tool === 'move') {
                          setDraggingId(tok.id);
                          mapRef.current?.setPointerCapture(e.pointerId);
                        }
                      }}
                      onDoubleClick={(e) => {
                        e.stopPropagation();
                        setTokens((prev) => prev.filter((item) => item.id !== tok.id));
                      }}
                      className="absolute -translate-x-1/2 -translate-y-1/2 w-6 h-6 sm:w-7 sm:h-7 flex items-center justify-center cursor-grab active:cursor-grabbing"
                    >
                      <span
                        className={`w-3.5 h-3.5 sm:w-4 sm:h-4 rounded-full flex items-center justify-center border-[1.5px] shadow-md pointer-events-none ${
                          isYellow
                            ? 'bg-amber-400 border-amber-950 text-amber-950'
                            : 'bg-red-500 border-red-950 text-white'
                        }`}
                      >
                        <Eye className="w-2 h-2 sm:w-2.5 sm:h-2.5 stroke-[2.5]" />
                      </span>
                    </div>
                  );
                }

                if (isChamp) {
                  const isBlue = tok.kind === 'champ-blue';
                  const tokenRole: LaneRole = tok.role || 'mid';
                  return (
                    <div
                      key={tok.id}
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        if (tool === 'erase') {
                          setTokens((prev) => prev.filter((item) => item.id !== tok.id));
                          return;
                        }
                        if (tool === 'move') {
                          setDraggingId(tok.id);
                          mapRef.current?.setPointerCapture(e.pointerId);
                        }
                      }}
                      onDoubleClick={(e) => {
                        e.stopPropagation();
                        setTokens((prev) => prev.filter((item) => item.id !== tok.id));
                      }}
                      className={`absolute -translate-x-1/2 -translate-y-1/2 w-7 h-7 sm:w-9 sm:h-9 rounded-full overflow-hidden flex items-center justify-center font-display text-[10px] sm:text-xs font-bold border-2 shadow-xl ${
                        isBlue
                          ? 'border-sky-400 shadow-[0_0_10px_rgba(56,189,248,0.45)] text-sky-300'
                          : 'border-red-400 shadow-[0_0_10px_rgba(248,113,113,0.45)] text-red-300'
                      }`}
                      style={{
                        backgroundColor: champ ? champ.color : isBlue ? '#0B1829' : '#260E12',
                        left: `${tok.x}%`,
                        top: `${tok.y}%`,
                      }}
                      title={champ ? champ.name : `${ROLE_SHORT[tokenRole]} (${isBlue ? 'Синие' : 'Красные'})`}
                    >
                      {champ ? (
                        <MapHeroAvatar champion={champ} />
                      ) : (
                        <RoleIcon role={tokenRole} className="w-4 h-4 sm:w-5 sm:h-5 pointer-events-none" />
                      )}
                    </div>
                  );
                }
                return null;
              })}
            </div>
          </div>

          {/* Icon Toggle Bar */}
          <div className="flex items-center justify-between gap-2 px-0.5">
            <div className="flex items-center gap-1.5">
              <button
                onClick={() => setShowVision((v) => !v)}
                aria-label="Радиус вардов"
                title="Радиус вардов"
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs transition-colors ${
                  showVision
                    ? 'bg-amber-500/20 text-amber-300'
                    : 'bg-[#12161B] text-[#7A8694]'
                }`}
              >
                <Eye className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Вижн</span>
              </button>
              <button
                onClick={() => setShowObjectives((v) => !v)}
                aria-label="Объекты"
                title="Объекты"
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs transition-colors ${
                  showObjectives
                    ? 'bg-purple-500/20 text-purple-300'
                    : 'bg-[#12161B] text-[#7A8694]'
                }`}
              >
                <Compass className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Объекты</span>
              </button>
              <button
                onClick={() => setShowLabels((v) => !v)}
                aria-label="Метки"
                title="Метки"
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs transition-colors ${
                  showLabels
                    ? 'bg-sky-500/20 text-sky-300'
                    : 'bg-[#12161B] text-[#7A8694]'
                }`}
              >
                <Tag className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Т1/Т2</span>
              </button>
            </div>

            <button
              onClick={() => {
                setTokens([]);
                setDestroyedTowers([]);
                setStrokes([]);
              }}
              aria-label="Сброс карты"
              className="sm:hidden inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs bg-[#12161B] text-[#9AA5B1]"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Side / Bottom Panel */}
        <div className="space-y-3.5">
          {/* Draft Loader */}
          <section className="bg-[#12161B] rounded-xl p-3.5 space-y-3">
            <div className="flex items-center gap-2">
              <Users className="w-4 h-4 text-[#22C55E]" />
              <select
                value={
                  loadedDraftName === EMPTY_DRAFT_STATE.name
                    ? '__empty__'
                    : drafts.some((d) => d.name === loadedDraftName)
                      ? loadedDraftName
                      : '__current__'
                }
                onChange={(e) => {
                  const val = e.target.value;
                  if (val === '__empty__') {
                    loadDraftIntoMap(EMPTY_DRAFT_STATE);
                  } else if (val === '__current__') {
                    loadDraftIntoMap(activeDraft);
                  } else {
                    const found = drafts.find((d) => d.name === val);
                    if (found) loadDraftIntoMap(found);
                  }
                }}
                className="flex-1 min-w-0 px-2.5 py-2 text-xs bg-[#0B0E11] rounded-lg text-white focus:outline-none focus:ring-1 focus:ring-[#22C55E]"
              >
                <option value="__current__">Текущий драфт</option>
                <option value="__empty__">Пустой (роли)</option>
                {isTeamMember &&
                  drafts.map((d) => (
                    <option key={d.id} value={d.name}>
                      {d.name}
                    </option>
                  ))}
              </select>
              <button
                onClick={() => loadDraftIntoMap(sourceDraft)}
                title="Расставить 5×5"
                className="px-2.5 py-2 text-xs font-mono font-semibold text-white bg-white/10 hover:bg-white/16 rounded-lg shrink-0"
              >
                5×5
              </button>
            </div>

            <div className="space-y-2">
              {(['blue', 'red'] as const).map((side) => {
                const picks = side === 'blue' ? sourceDraft.bluePicks : sourceDraft.redPicks;
                const slots = LANE_ORDER.map((role, idx) => ({
                  cid: picks[idx] || '',
                  role,
                }));
                return (
                  <div key={side} className="flex flex-wrap gap-1.5">
                    {slots.map(({ cid, role }) => {
                      const champ = cid ? getChampion(cid) : undefined;
                      const onMap = champ
                        ? tokens.some((t) => t.kind === `champ-${side}` && t.championId === cid)
                        : tokens.some((t) => t.kind === `champ-${side}` && !t.championId && t.role === role);
                      return (
                        <button
                          key={`${side}-${role}-${cid || 'empty'}`}
                          onClick={() => addSingleChampion(side, role, champ ? cid : undefined)}
                          className={`inline-flex items-center gap-1 pr-1.5 pl-0.5 py-0.5 rounded-lg text-[10px] font-mono transition-colors ${
                            onMap
                              ? 'bg-white/5 text-[#6B7685]'
                              : side === 'blue'
                                ? 'bg-sky-500/15 text-sky-200'
                                : 'bg-red-500/15 text-red-200'
                          }`}
                        >
                          {champ ? (
                            <ChampionBadge champion={champ} size="xs" />
                          ) : (
                            <span
                              className={`w-7 h-7 rounded-md flex items-center justify-center shrink-0 ${
                                side === 'blue'
                                  ? 'bg-[#0B1829] text-sky-300'
                                  : 'bg-[#260E12] text-red-300'
                              }`}
                            >
                              <RoleIcon role={role} className="w-4 h-4" />
                            </span>
                          )}
                          <span>{ROLE_SHORT[role]}</span>
                        </button>
                      );
                    })}
                  </div>
                );
              })}
            </div>
          </section>

          {/* Saved Tactics (team members only) */}
          {isTeamMember && (
            <section className="bg-[#12161B] rounded-xl p-3.5 space-y-2.5">
              <div className="flex items-center gap-2">
                <input
                  maxLength={80}
                  value={tacticName}
                  onChange={(e) => setTacticName(e.target.value)}
                  placeholder="Схема..."
                  className="flex-1 min-w-0 px-3 py-2 text-xs bg-[#0B0E11] rounded-lg text-white placeholder:text-[#6B7685] focus:outline-none focus:ring-1 focus:ring-[#22C55E]"
                />
                <button
                  onClick={handleSaveTactic}
                  aria-label="Сохранить"
                  className="w-9 h-9 inline-flex items-center justify-center text-white bg-[#16A34A] hover:bg-[#15803D] rounded-lg shrink-0"
                >
                  <BookmarkPlus className="w-4 h-4" />
                </button>
              </div>

              {tactics.length > 0 && (
                <div className="space-y-1.5 max-h-[180px] overflow-y-auto">
                  {tactics.map((setup) => (
                    <div
                      key={setup.id}
                      className="flex items-center justify-between gap-2 p-2 bg-[#0B0E11] rounded-lg"
                    >
                      <button
                        onClick={() => {
                          setTokens(setup.tokens);
                          setDestroyedTowers(setup.destroyedTowers);
                          setLoadedDraftName(setup.draftName || 'Драфт');
                          setStrokes([]);
                        }}
                        className="flex-1 min-w-0 inline-flex items-center gap-2 text-left"
                      >
                        <FolderOpen className="w-3.5 h-3.5 text-[#22C55E] shrink-0" />
                        <span className="text-xs font-medium text-white truncate">{setup.name}</span>
                      </button>
                      <button
                        onClick={() => onDeleteTactic(setup.id)}
                        aria-label="Удалить"
                        className="w-7 h-7 inline-flex items-center justify-center rounded-md text-[#7A8694] hover:text-red-400"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
