import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Compass,
  Eraser,
  Eye,
  MousePointer2,
  PenTool,
  RotateCcw,
  Shield,
  Undo2,
  Users,
} from 'lucide-react';
import { getChampion } from '../data/champions';
import { MAP_OBJECTIVES, MAP_TOWERS } from '../data/defaults';
import type {
  Champion,
  DraftPreset,
  DrawingStroke,
  LaneRole,
  MapToken,
} from '../types';
import { LANE_ORDER, MINIMAP_IMAGE_URL, ROLE_SHORT } from '../types';
import type { ActiveDraftState } from './DraftView';
import { ChampionBadge } from './ChampionBadge';
import { RoleIcon } from './RoleIcon';
import { TacticalSelect } from './TacticalSelect';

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

const DRAW_COLORS = ['#C6F02B', '#F59E0B', '#F43F5E', '#38BDF8'];

function polylineFromPoints(pts: { x: number; y: number }[]) {
  return pts.map((p) => `${p.x.toFixed(2)},${p.y.toFixed(2)}`).join(' ');
}

const MapObjectivesLayer = memo(function MapObjectivesLayer() {
  return (
    <>
      {MAP_OBJECTIVES.map((obj) => {
        if (obj.kind === 'blue' || obj.kind === 'red') {
          return (
            <div
              key={obj.id}
              style={{ left: `${obj.x}%`, top: `${obj.y}%` }}
              title={`${obj.name} ${obj.respawnText}`}
              className="absolute -translate-x-1/2 -translate-y-1/2 w-[4.6%] aspect-square flex items-center justify-center pointer-events-none"
            >
              <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
                <path
                  d="M11 6.5A12.5 12.5 0 0 0 6.5 18A12.5 12.5 0 0 0 11 29.5"
                  fill="none"
                  stroke="#111315"
                  strokeWidth="4.6"
                  strokeLinecap="round"
                />
                <path
                  d="M25 6.5A12.5 12.5 0 0 1 29.5 18A12.5 12.5 0 0 1 25 29.5"
                  fill="none"
                  stroke="#111315"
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
                <circle
                  cx="18"
                  cy="18"
                  r="7.4"
                  fill="#FBBF24"
                  stroke="#111315"
                  strokeWidth="2.2"
                />
                <circle cx="18" cy="18" r="3.4" fill="#FEF3C7" />
              </svg>
            </div>
          );
        }

        if (obj.kind === 'camp') {
          return (
            <div
              key={obj.id}
              style={{ left: `${obj.x}%`, top: `${obj.y}%` }}
              title={`${obj.name} ${obj.respawnText}`}
              className="absolute -translate-x-1/2 -translate-y-1/2 w-[2.4%] aspect-square flex items-center justify-center pointer-events-none"
            >
              <svg viewBox="0 0 24 24" className="w-full h-full" aria-hidden="true">
                <path
                  d="M12 2L22 12L12 22L2 12Z"
                  fill="#F59E0B"
                  stroke="#111315"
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
              title={`${obj.name} ${obj.respawnText}`}
              className="absolute -translate-x-1/2 -translate-y-1/2 w-[4.4%] aspect-square flex items-center justify-center pointer-events-none"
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
                    stroke="#111315"
                    strokeWidth="1.2"
                    strokeLinejoin="round"
                  />
                ) : (
                  <path
                    d="M16 7.5C13.5 11 10.5 12.8 10.5 17C10.5 20.5 13 23.2 16 23.2C19 23.2 21.5 20.5 21.5 17C21.5 14 19.5 12.2 18.2 11C18.2 13 17 13.8 16.5 14C17.2 11.5 17 9.4 16 7.5Z"
                    fill="#FDE68A"
                    stroke="#111315"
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
    </>
  );
});

const MapTowersLayer = memo(function MapTowersLayer({
  destroyedTowers,
  interactive,
  onTowerToggle,
}: {
  destroyedTowers: string[];
  interactive: boolean;
  onTowerToggle: (towerId: string) => void;
}) {
  const destroyedSet = useMemo(() => new Set(destroyedTowers), [destroyedTowers]);
  return (
    <>
      {MAP_TOWERS.map((tower) => {
        const isDestroyed = destroyedSet.has(tower.id);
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
        const stroke = '#111315';

        return (
          <button
            key={tower.id}
            type="button"
            onPointerDown={(e) => {
              e.stopPropagation();
              if (interactive) onTowerToggle(tower.id);
            }}
            title={tower.label}
            style={{ left: `${tower.x}%`, top: `${tower.y}%` }}
            className={`absolute -translate-x-1/2 -translate-y-1/2 flex items-center justify-center ${
              isNexus ? 'w-[8.4%] aspect-square' : 'w-[5.2%] aspect-[3/4]'
            } ${isDestroyed ? 'opacity-45' : ''} ${
              interactive ? 'hover:scale-125 cursor-pointer transition-transform' : 'cursor-default'
            }`}
          >
            {isNexus ? (
              <svg viewBox="0 0 48 48" className="w-full h-full" aria-hidden="true">
                <path
                  d="M11 6L17 11H31L37 6L42 11L37 17V31L42 37L37 42L31 37H17L11 42L6 37L11 31V17L6 11Z"
                  fill={fill}
                  stroke={stroke}
                  strokeWidth="3.2"
                  strokeLinejoin="round"
                />
                <circle
                  cx="24"
                  cy="24"
                  r="10.5"
                  fill={isDestroyed ? '#1E293B' : '#111315'}
                  fillOpacity={isDestroyed ? 0.7 : 0.85}
                />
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
                <path
                  d="M18 3L23 6.5H31.5V14L27.5 18.5H23.5L25 36.5L28 40V44.5H8V40L11 36.5L12.5 18.5H8.5L4.5 14V6.5H13L18 3Z"
                  fill={fill}
                  stroke={stroke}
                  strokeWidth="3.2"
                  strokeLinejoin="round"
                />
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
    </>
  );
});

const CompletedStrokesLayer = memo(function CompletedStrokesLayer({
  strokes,
}: {
  strokes: DrawingStroke[];
}) {
  return (
    <>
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
    </>
  );
});

export function SandboxView({
  drafts,
  activeDraft,
  initialDraftToLoad,
  onClearInitialDraft,
  isTeamMember,
}: SandboxViewProps) {
  const mapRef = useRef<HTMLDivElement>(null);
  const [mapImgFailed, setMapImgFailed] = useState(false);

  const [tool, setTool] = useState<ToolMode>('move');
  const [showVision, setShowVision] = useState(true);
  const [showObjectives, setShowObjectives] = useState(true);
  const [drawColor, setDrawColor] = useState('#C6F02B');

  const [loadedDraftName, setLoadedDraftName] = useState<string>(
    initialDraftToLoad?.name || activeDraft.name || 'Драфт'
  );
  const [tokens, setTokens] = useState<MapToken[]>(() => {
    if (initialDraftToLoad) return buildTokensFromDraft(initialDraftToLoad);
    return buildTokensFromDraft(activeDraft);
  });
  const [destroyedTowers, setDestroyedTowers] = useState<string[]>([]);
  const [strokes, setStrokes] = useState<DrawingStroke[]>([]);

  // Zero-re-render drag & draw refs (keeps interaction locked at 60fps on mobile)
  const mapRectRef = useRef<DOMRect | null>(null);
  const tokenRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const visionRefs = useRef<Map<string, SVGCircleElement>>(new Map());
  const activePolylineRef = useRef<SVGPolylineElement | null>(null);
  const dragStateRef = useRef<{ id: string; x: number; y: number } | null>(null);
  const drawStateRef = useRef<{ color: string; points: { x: number; y: number }[] } | null>(null);
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    const clearRect = () => {
      mapRectRef.current = null;
    };
    window.addEventListener('resize', clearRect);
    return () => {
      window.removeEventListener('resize', clearRect);
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
      }
    };
  }, []);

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

  const getCoords = useCallback((e: React.PointerEvent<HTMLElement> | PointerEvent) => {
    const rect = mapRectRef.current || mapRef.current?.getBoundingClientRect() || null;
    if (rect && !mapRectRef.current) {
      mapRectRef.current = rect;
    }
    if (!rect || rect.width === 0 || rect.height === 0) return { x: 50, y: 50 };
    const x = Math.max(3, Math.min(97, ((e.clientX - rect.left) / rect.width) * 100));
    const y = Math.max(3, Math.min(97, ((e.clientY - rect.top) / rect.height) * 100));
    return { x, y };
  }, []);

  const startDragToken = (e: React.PointerEvent<HTMLDivElement>, tok: MapToken) => {
    mapRectRef.current = mapRef.current?.getBoundingClientRect() || null;
    dragStateRef.current = { id: tok.id, x: tok.x, y: tok.y };
    const el = tokenRefs.current.get(tok.id);
    if (el) {
      el.style.zIndex = '40';
      el.style.willChange = 'left, top';
    }
    mapRef.current?.setPointerCapture(e.pointerId);
  };

  const handleMapPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    mapRectRef.current = mapRef.current?.getBoundingClientRect() || null;

    if (tool === 'draw') {
      e.currentTarget.setPointerCapture(e.pointerId);
      const pt = getCoords(e);
      drawStateRef.current = { color: drawColor, points: [pt] };
      if (activePolylineRef.current) {
        activePolylineRef.current.setAttribute('stroke', drawColor);
        activePolylineRef.current.setAttribute('points', polylineFromPoints([pt]));
      }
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
    if (dragStateRef.current) {
      const pt = getCoords(e);
      dragStateRef.current.x = pt.x;
      dragStateRef.current.y = pt.y;
      if (rafRef.current !== null) return;
      rafRef.current = requestAnimationFrame(() => {
        rafRef.current = null;
        const drag = dragStateRef.current;
        if (!drag) return;
        const el = tokenRefs.current.get(drag.id);
        if (el) {
          el.style.left = `${drag.x}%`;
          el.style.top = `${drag.y}%`;
        }
        const vis = visionRefs.current.get(drag.id);
        if (vis) {
          vis.setAttribute('cx', String(drag.x));
          vis.setAttribute('cy', String(drag.y));
        }
      });
      return;
    }

    if (tool === 'draw' && drawStateRef.current) {
      const pt = getCoords(e);
      const pts = drawStateRef.current.points;
      const prev = pts[pts.length - 1];
      const dx = pt.x - prev.x;
      const dy = pt.y - prev.y;
      if (dx * dx + dy * dy < 0.25) return;
      pts.push(pt);
      if (rafRef.current !== null) return;
      rafRef.current = requestAnimationFrame(() => {
        rafRef.current = null;
        const active = drawStateRef.current;
        if (active && activePolylineRef.current) {
          activePolylineRef.current.setAttribute('points', polylineFromPoints(active.points));
        }
      });
    }
  };

  const handleMapPointerUp = () => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (dragStateRef.current) {
      const { id, x, y } = dragStateRef.current;
      dragStateRef.current = null;
      const el = tokenRefs.current.get(id);
      if (el) {
        el.style.zIndex = '';
        el.style.willChange = '';
      }
      setTokens((prev) => prev.map((t) => (t.id === id ? { ...t, x, y } : t)));
    }
    if (drawStateRef.current) {
      const { color, points } = drawStateRef.current;
      drawStateRef.current = null;
      if (activePolylineRef.current) {
        activePolylineRef.current.setAttribute('points', '');
      }
      if (points.length > 1) {
        setStrokes((prev) => [...prev, { id: `s-${Date.now()}`, color, points }]);
      }
    }
  };

  const toggleTower = useCallback((towerId: string) => {
    setDestroyedTowers((prev) =>
      prev.includes(towerId) ? prev.filter((id) => id !== towerId) : [...prev, towerId]
    );
  }, []);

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

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* Tactical Header with Counters */}
      <div className="flex flex-wrap items-end justify-between gap-3 pb-3 border-b border-[#262A30]">
        <div className="flex items-baseline gap-2.5">
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-[0.04em] uppercase text-[#ECEFF2]">
            Карта
          </h1>
        </div>

        <div className="flex items-center border border-[#262A30] bg-[#15181C] rounded-[2px] divide-x divide-[#262A30] text-[11px] font-mono tabular-nums">
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-amber-300" title="Жёлтые варды">
            <Eye className="w-3.5 h-3.5" />
            {yellowWardCount}
          </span>
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-rose-400" title="Красные варды">
            <Eye className="w-3.5 h-3.5" />
            {redWardCount}
          </span>
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[#D4D8DD]" title="Снесённые башни">
            <Shield className="w-3.5 h-3.5 text-[#5F6670]" />
            {destroyedTowers.length}
          </span>
        </div>
      </div>

      {/* Main Layout */}
      <div className="grid grid-cols-1 xl:grid-cols-[1fr_320px] gap-4 sm:gap-5 items-start">
        <div className="space-y-2.5">
          {/* Sharp Tactical Toolbar */}
          <div className="bg-[#15181C] border border-[#262A30] rounded-[2px] p-1 flex items-center justify-between gap-1 overflow-x-auto">
            <div className="grid grid-cols-6 sm:flex items-center gap-0.5 w-full sm:w-auto">
              {(
                [
                  { id: 'move', title: 'Двигать', Icon: MousePointer2, activeClass: 'bg-[#ECEFF2] text-[#111315] font-bold' },
                  { id: 'ward-yellow', title: 'Жёлтый вард', Icon: Eye, activeClass: 'bg-amber-400 text-[#111315] font-bold' },
                  { id: 'ward-red', title: 'Красный вард', Icon: Eye, activeClass: 'bg-rose-500 text-white font-bold' },
                  { id: 'tower', title: 'Башни', Icon: Shield, activeClass: 'bg-sky-500 text-white font-bold' },
                  { id: 'draw', title: 'Маркер', Icon: PenTool, activeClass: 'bg-[#C6F02B] text-[#111315] font-bold' },
                  { id: 'erase', title: 'Удалить', Icon: Eraser, activeClass: 'bg-rose-600 text-white font-bold' },
                ] as const
              ).map(({ id, title, Icon, activeClass }) => (
                <button
                  key={id}
                  onClick={() => setTool(id)}
                  aria-label={title}
                  title={title}
                  className={`h-9 sm:w-auto sm:px-2.5 inline-flex items-center justify-center gap-1.5 rounded-[2px] text-[11px] font-mono uppercase tracking-[0.04em] transition-colors whitespace-nowrap ${
                    tool === id
                      ? activeClass
                      : id === 'ward-yellow'
                        ? 'text-amber-300/80 hover:bg-[#1A1D21]'
                        : id === 'ward-red'
                          ? 'text-rose-400/80 hover:bg-[#1A1D21]'
                          : 'text-[#8E95A0] hover:text-[#ECEFF2] hover:bg-[#1A1D21]'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">{title.split(' ')[0]}</span>
                </button>
              ))}
            </div>

            <div className="hidden sm:flex items-center gap-1.5 shrink-0 pr-1">
              {tool === 'draw' && (
                <>
                  {DRAW_COLORS.map((c) => (
                    <button
                      key={c}
                      onClick={() => setDrawColor(c)}
                      aria-label={`Цвет ${c}`}
                      className={`w-4 h-4 rounded-[2px] border ${
                        drawColor === c ? 'border-white scale-110' : 'border-transparent opacity-75'
                      }`}
                      style={{ backgroundColor: c }}
                    />
                  ))}
                  <button
                    onClick={() => setStrokes((prev) => prev.slice(0, -1))}
                    aria-label="Отменить линию"
                    className="w-8 h-8 inline-flex items-center justify-center rounded-[2px] border border-[#262A30] bg-[#111315] text-[#8E95A0] hover:text-[#ECEFF2] hover:border-[#3A404A]"
                  >
                    <Undo2 className="w-3.5 h-3.5" />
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
                className="w-8 h-8 inline-flex items-center justify-center border border-[#262A30] bg-[#111315] text-[#8E95A0] hover:text-rose-400 hover:border-rose-500/40 rounded-[2px]"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Draw controls row on mobile */}
          {tool === 'draw' && (
            <div className="sm:hidden flex items-center justify-between bg-[#15181C] border border-[#262A30] rounded-[2px] px-3 py-2">
              <div className="flex items-center gap-2">
                {DRAW_COLORS.map((c) => (
                  <button
                    key={c}
                    onClick={() => setDrawColor(c)}
                    aria-label={`Цвет ${c}`}
                    className={`w-5 h-5 rounded-[2px] border ${
                      drawColor === c ? 'border-white scale-110' : 'border-transparent opacity-75'
                    }`}
                    style={{ backgroundColor: c }}
                  />
                ))}
              </div>
              <button
                onClick={() => setStrokes((prev) => prev.slice(0, -1))}
                aria-label="Отменить"
                className="w-8 h-8 inline-flex items-center justify-center rounded-[2px] border border-[#262A30] bg-[#111315] text-[#ECEFF2]"
              >
                <Undo2 className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Minimap framed with tactical corner ticks */}
          <div className="tac-frame w-full max-w-[700px] mx-auto border border-[#262A30] bg-[#15181C] p-1 rounded-[2px]">
            <div className="map-contain relative w-full aspect-square overflow-hidden bg-[#111315] rounded-[2px] select-none touch-none">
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
                    decoding="async"
                    referrerPolicy="no-referrer"
                    draggable={false}
                    onError={() => setMapImgFailed(true)}
                    className="w-full h-full object-cover pointer-events-none"
                  />
                ) : (
                  <div className="w-full h-full bg-[#15181C]" />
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
                            ref={(el) => {
                              if (el) visionRefs.current.set(t.id, el);
                              else visionRefs.current.delete(t.id);
                            }}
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
                            ref={(el) => {
                              if (el) visionRefs.current.set(t.id, el);
                              else visionRefs.current.delete(t.id);
                            }}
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
                  <CompletedStrokesLayer strokes={strokes} />
                  <polyline
                    ref={activePolylineRef}
                    points=""
                    fill="none"
                    stroke={drawColor}
                    strokeWidth="0.7"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeOpacity="0.85"
                  />
                </svg>

                {/* Memoized Jungle Camps, Buffs & Epic Pits (no drop-shadow filter overhead) */}
                {showObjectives && <MapObjectivesLayer />}

                {/* Memoized Towers & Nexus */}
                <MapTowersLayer
                  destroyedTowers={destroyedTowers}
                  interactive={tool === 'tower' || tool === 'erase'}
                  onTowerToggle={toggleTower}
                />

                {/* Wards & Champions (direct-ref drag for 0 re-renders per frame) */}
                {tokens.map((tok) => {
                  const isChamp = tok.kind === 'champ-blue' || tok.kind === 'champ-red';
                  const champ = tok.championId ? getChampion(tok.championId) : undefined;

                  if (tok.kind === 'ward-yellow' || tok.kind === 'ward-red') {
                    const isYellow = tok.kind === 'ward-yellow';
                    return (
                      <div
                        key={tok.id}
                        ref={(el) => {
                          if (el) tokenRefs.current.set(tok.id, el);
                          else tokenRefs.current.delete(tok.id);
                        }}
                        style={{ left: `${tok.x}%`, top: `${tok.y}%` }}
                        onPointerDown={(e) => {
                          e.stopPropagation();
                          if (tool === 'erase') {
                            setTokens((prev) => prev.filter((item) => item.id !== tok.id));
                            return;
                          }
                          if (tool === 'move') {
                            startDragToken(e, tok);
                          }
                        }}
                        onDoubleClick={(e) => {
                          e.stopPropagation();
                          setTokens((prev) => prev.filter((item) => item.id !== tok.id));
                        }}
                        className="absolute -translate-x-1/2 -translate-y-1/2 w-6 h-6 sm:w-7 sm:h-7 flex items-center justify-center cursor-grab active:cursor-grabbing"
                      >
                        <span
                          className={`w-3.5 h-3.5 sm:w-4 sm:h-4 rounded-full flex items-center justify-center border-[1.5px] pointer-events-none ${
                            isYellow
                              ? 'bg-amber-400 border-[#111315] text-[#111315]'
                              : 'bg-rose-500 border-[#111315] text-white'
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
                        ref={(el) => {
                          if (el) tokenRefs.current.set(tok.id, el);
                          else tokenRefs.current.delete(tok.id);
                        }}
                        onPointerDown={(e) => {
                          e.stopPropagation();
                          if (tool === 'erase') {
                            setTokens((prev) => prev.filter((item) => item.id !== tok.id));
                            return;
                          }
                          if (tool === 'move') {
                            startDragToken(e, tok);
                          }
                        }}
                        onDoubleClick={(e) => {
                          e.stopPropagation();
                          setTokens((prev) => prev.filter((item) => item.id !== tok.id));
                        }}
                        className={`absolute -translate-x-1/2 -translate-y-1/2 w-7 h-7 sm:w-9 sm:h-9 rounded-full overflow-hidden flex items-center justify-center font-display text-[10px] sm:text-xs font-bold border-2 ${
                          isBlue ? 'border-sky-400 text-sky-300' : 'border-rose-400 text-rose-300'
                        }`}
                        style={{
                          backgroundColor: champ ? champ.color : isBlue ? '#0B1829' : '#260E12',
                          left: `${tok.x}%`,
                          top: `${tok.y}%`,
                        }}
                        title={
                          champ ? champ.name : `${ROLE_SHORT[tokenRole]} (${isBlue ? 'Синие' : 'Красные'})`
                        }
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
          </div>

          {/* Layer Toggle Bar */}
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <button
                onClick={() => setShowVision((v) => !v)}
                aria-label="Радиус вардов"
                title="Радиус вардов"
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 border rounded-[2px] text-[11px] font-mono uppercase tracking-[0.06em] transition-colors ${
                  showVision
                    ? 'bg-amber-500/15 border-amber-400/50 text-amber-300'
                    : 'bg-[#15181C] border-[#262A30] text-[#5F6670] hover:text-[#ECEFF2]'
                }`}
              >
                <Eye className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Вижн</span>
              </button>
              <button
                onClick={() => setShowObjectives((v) => !v)}
                aria-label="Объекты"
                title="Объекты"
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 border rounded-[2px] text-[11px] font-mono uppercase tracking-[0.06em] transition-colors ${
                  showObjectives
                    ? 'bg-purple-500/15 border-purple-400/50 text-purple-300'
                    : 'bg-[#15181C] border-[#262A30] text-[#5F6670] hover:text-[#ECEFF2]'
                }`}
              >
                <Compass className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Объекты</span>
              </button>
            </div>

            <button
              onClick={() => {
                setTokens([]);
                setDestroyedTowers([]);
                setStrokes([]);
              }}
              aria-label="Сброс карты"
              className="sm:hidden inline-flex items-center gap-1 px-2.5 py-1.5 border border-[#262A30] bg-[#15181C] rounded-[2px] text-xs text-[#8E95A0]"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Side / Bottom Tactical Control Panel */}
        <div className="space-y-3.5">
          {/* Draft Loader */}
          <section className="bg-[#15181C] border border-[#262A30] rounded-[2px]">
            <div className="flex items-center gap-2 px-3.5 py-2 border-b border-[#262A30] bg-[#131619]">
              <Users className="w-3.5 h-3.5 text-[#C6F02B]" />
              <h2 className="font-mono text-[10px] font-semibold uppercase tracking-[0.1em] text-[#ECEFF2]">
                Составы на карте
              </h2>
            </div>

            <div className="p-3.5 space-y-3">
              <div className="flex items-center gap-1.5">
                <TacticalSelect
                  ariaLabel="Выбор драфта для карты"
                  className="flex-1 min-w-0"
                  buttonClassName="bg-[#111315] border-[#262A30]"
                  menuMinWidth={210}
                  value={
                    loadedDraftName === EMPTY_DRAFT_STATE.name
                      ? '__empty__'
                      : drafts.some((d) => d.name === loadedDraftName)
                        ? loadedDraftName
                        : '__current__'
                  }
                  onChange={(val) => {
                    if (val === '__empty__') {
                      loadDraftIntoMap(EMPTY_DRAFT_STATE);
                    } else if (val === '__current__') {
                      loadDraftIntoMap(activeDraft);
                    } else {
                      const found = drafts.find((d) => d.name === val);
                      if (found) loadDraftIntoMap(found);
                    }
                  }}
                  options={[
                    { value: '__current__', label: 'Текущий драфт' },
                    { value: '__empty__', label: 'Пустой (роли)' },
                    ...(isTeamMember
                      ? drafts.map((d) => ({ value: d.name, label: d.name }))
                      : []),
                  ]}
                />
                <button
                  onClick={() => loadDraftIntoMap(sourceDraft)}
                  title="Расставить составы на карте"
                  className="h-9 px-2.5 inline-flex items-center justify-center text-[11px] font-mono font-bold uppercase tracking-[0.04em] text-[#111315] bg-[#C6F02B] hover:bg-[#D4F750] rounded-[2px] shrink-0 transition-colors"
                >
                  Расставить
                </button>
              </div>

              <div className="space-y-2.5">
                {(['blue', 'red'] as const).map((side) => {
                  const picks = side === 'blue' ? sourceDraft.bluePicks : sourceDraft.redPicks;
                  const slots = LANE_ORDER.map((role, idx) => ({
                    cid: picks[idx] || '',
                    role,
                  }));
                  return (
                    <div key={side} className="space-y-1.5">
                      <div
                        className={`text-[9px] font-mono uppercase tracking-[0.1em] ${
                          side === 'blue' ? 'text-sky-400' : 'text-rose-400'
                        }`}
                      >
                        {side === 'blue' ? 'Синяя сторона' : 'Красная сторона'}
                      </div>
                      <div className="grid grid-cols-5 gap-1">
                        {slots.map(({ cid, role }) => {
                          const champ = cid ? getChampion(cid) : undefined;
                          const onMap = champ
                            ? tokens.some((t) => t.kind === `champ-${side}` && t.championId === cid)
                            : tokens.some(
                                (t) => t.kind === `champ-${side}` && !t.championId && t.role === role
                              );
                          return (
                            <button
                              key={`${side}-${role}-${cid || 'empty'}`}
                              onClick={() => addSingleChampion(side, role, champ ? cid : undefined)}
                              title={champ ? `${champ.name} ${ROLE_SHORT[role]}` : ROLE_SHORT[role]}
                              className={`min-w-0 flex flex-col items-center justify-center gap-1 p-1 border rounded-[2px] text-[9px] font-mono leading-none transition-colors ${
                                onMap
                                  ? 'bg-[#111315] border-[#1E2227] text-[#5F6670]'
                                  : side === 'blue'
                                    ? 'bg-sky-500/12 border-sky-500/40 text-sky-300'
                                    : 'bg-rose-500/12 border-rose-500/40 text-rose-300'
                              }`}
                            >
                              {champ ? (
                                <ChampionBadge champion={champ} size="xs" />
                              ) : (
                                <span
                                  className={`w-7 h-7 rounded-[2px] flex items-center justify-center shrink-0 ${
                                    side === 'blue'
                                      ? 'bg-[#0B1829] text-sky-300'
                                      : 'bg-[#260E12] text-rose-300'
                                  }`}
                                >
                                  <RoleIcon role={role} className="w-3.5 h-3.5" />
                                </span>
                              )}
                              <span className="truncate max-w-full">{ROLE_SHORT[role]}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
