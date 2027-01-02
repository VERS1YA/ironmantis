import { useCallback, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  CalendarClock,
  ChevronRight,
  Crosshair,
  Flame,
  Home,
  LogIn,
  Map,
  Menu,
  Trophy,
  UserCircle2,
  Users,
} from 'lucide-react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LeftDrawer } from './components/LeftDrawer';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PWAInstallButton } from './components/PWAInstallButton';
import { BackupModal, type RestoredBackupData } from './components/BackupModal';
import { TelegramAuthModal } from './components/TelegramAuthModal';
import { HomeView } from './components/HomeView';
import { RosterView } from './components/RosterView';
import { MatchesView } from './components/MatchesView';
import { MetaView } from './components/MetaView';
import { LobbyView } from './components/LobbyView';
import { DraftView, type ActiveDraftState } from './components/DraftView';
import { SandboxView } from './components/SandboxView';
import { DEFAULT_LINEUP_IDS } from './data/defaults';
import {
  auth,
  isAdminUser,
  isFirestoreOfflineError,
  signInWithGoogle,
  signOutUser,
  testFirestoreConnection,
} from './lib/firebase';
import {
  deleteDraftFromCloud,
  deleteSharedLobbyFromCloud,
  deleteSharedPlayerFromCloud,
  deleteTacticFromCloud,
  fetchSharedEvent,
  fetchSharedLobbies,
  fetchSharedMeta,
  fetchSharedPlayers,
  fetchUserWorkspace,
  localStore,
  saveDraftToCloud,
  saveLobbyRsvpToCloud,
  saveSharedEventToCloud,
  saveSharedLobbyToCloud,
  saveSharedMetaToCloud,
  saveSharedPlayerToCloud,
  saveTacticToCloud,
} from './lib/storage';
import {
  deleteMatchResultApi,
  deleteServerFormerPlayer,
  deleteServerRosterPlayer,
  deleteTeamDraft,
  fetchMatchResults,
  fetchServerMeta,
  fetchServerPlayerTiers,
  fetchServerRoster,
  fetchServerSchedule,
  fetchTeamDrafts,
  fetchTelegramReactions,
  fetchTelegramStatus,
  linkTelegramUserToPlayer,
  revokeTelegramSession,
  saveMatchResultApi,
  saveServerMeta,
  saveServerPlayerTiers,
  saveServerSchedule,
  saveTeamDraft,
  sendTelegramNotification,
  upsertServerRosterPlayer,
  verifyTelegramSession,
  type ServerPlayerTiers,
  type TelegramNotifyResult,
} from './lib/telegram';
import {
  MAX_POOL_CATEGORY_SIZE,
  createEmptyMetaMap,
  createEmptyPool,
  normalizeFeaturedChampions,
  normalizePoolMap,
  type DraftPreset,
  type EventInfo,
  type FormerPlayerEntry,
  type LobbyRole,
  type LobbyRsvp,
  type MatchLobby,
  type MatchResultRecord,
  type MetaListData,
  type NavTab,
  type PlayerProfile,
  type TacticSetup,
  type TelegramPlayerLink,
  type TelegramReactionsMap,
  type TierListMap,
} from './types';

const NAV_ITEMS: { id: NavTab; label: string; Icon: typeof Home }[] = [
  { id: 'home', label: 'Главная', Icon: Home },
  { id: 'roster', label: 'Состав', Icon: Users },
  { id: 'matches', label: 'Матчи', Icon: Trophy },
  { id: 'meta', label: 'Мета', Icon: Flame },
  { id: 'lobbies', label: 'Игры', Icon: CalendarClock },
  { id: 'draft', label: 'Драфт', Icon: Crosshair },
  { id: 'sandbox', label: 'Карта', Icon: Map },
];

const BOTTOM_NAV_ITEMS: { id: NavTab; label: string; Icon: typeof Home }[] = [
  { id: 'home', label: 'Главная', Icon: Home },
  { id: 'matches', label: 'Матчи', Icon: Trophy },
  { id: 'roster', label: 'Состав', Icon: Users },
  { id: 'sandbox', label: 'Карта', Icon: Map },
];

function createEmptyActiveDraft(): ActiveDraftState {
  return {
    name: '',
    note: '',
    ourSide: 'blue',
    blueBans: ['', '', '', '', ''],
    redBans: ['', '', '', '', ''],
    bluePicks: ['', '', '', '', ''],
    redPicks: ['', '', '', '', ''],
    ourLineup: [...DEFAULT_LINEUP_IDS],
  };
}

function AppShell() {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<NavTab>('home');
  const [selectedPlayerId, setSelectedPlayerId] = useState<string | null>(null);

  const [event, setEvent] = useState<EventInfo>(() => localStore.getEvent());
  const [players, setPlayers] = useState<PlayerProfile[]>(() => localStore.getPlayers());
  const [formerPlayers, setFormerPlayers] = useState<FormerPlayerEntry[]>(() => {
    try {
      const raw = window.localStorage.getItem('iron_mantis_former_players');
      if (!raw) return [];
      const parsed = JSON.parse(raw) as unknown;
      return Array.isArray(parsed) ? (parsed as FormerPlayerEntry[]) : [];
    } catch {
      return [];
    }
  });
  const [matches, setMatches] = useState<MatchResultRecord[]>([]);
  const [metaList, setMetaList] = useState<MetaListData>(() => localStore.getMeta());
  const [metaSaveError, setMetaSaveError] = useState<string | null>(null);
  const [lobbies, setLobbies] = useState<MatchLobby[]>(() => localStore.getLobbies());
  const [drafts, setDrafts] = useState<DraftPreset[]>([]);
  const [tactics, setTactics] = useState<TacticSetup[]>(() => localStore.getTactics());
  const [tgConfigured, setTgConfigured] = useState(false);
  const [tgBotUsername, setTgBotUsername] = useState<string | undefined>(undefined);
  const [tgAuthModalOpen, setTgAuthModalOpen] = useState(false);
  const [backupModalOpen, setBackupModalOpen] = useState(false);
  const [tgReactions, setTgReactions] = useState<TelegramReactionsMap>({});
  const [tgPlayerLinks, setTgPlayerLinks] = useState<Record<string, TelegramPlayerLink>>({});
  const [tgSessionProfile, setTgSessionProfile] = useState<TelegramPlayerLink | null>(() => {
    try {
      const raw = window.localStorage.getItem('iron_mantis_tg_profile');
      if (!raw) return null;
      const parsed = JSON.parse(raw) as Partial<TelegramPlayerLink>;
      if (!parsed.tgUserKey || !parsed.nickname || !parsed.role) return null;
      return parsed as TelegramPlayerLink;
    } catch {
      return null;
    }
  });
  const [tgSessionToken, setTgSessionToken] = useState<string | null>(() => {
    try {
      return window.localStorage.getItem('iron_mantis_tg_token');
    } catch {
      return null;
    }
  });
  const [tgSessionValid, setTgSessionValid] = useState<boolean>(() => {
    try {
      return Boolean(window.localStorage.getItem('iron_mantis_tg_token'));
    } catch {
      return false;
    }
  });
  const [rosterSaveError, setRosterSaveError] = useState<string | null>(null);

  const [activeDraft, setActiveDraft] = useState<ActiveDraftState>(() => createEmptyActiveDraft());
  const [sandboxDraftToLoad, setSandboxDraftToLoad] = useState<ActiveDraftState | null>(null);

  const [user, setUser] = useState<User | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const isAdmin = isAdminUser(user);

  const myTelegramLink = useMemo(() => {
    if (user) {
      const linked = Object.values(tgPlayerLinks).find(
        (link) => link.siteUid && link.siteUid === user.uid
      );
      if (linked) return linked;
    }
    if (tgSessionProfile) {
      return tgPlayerLinks[tgSessionProfile.tgUserKey] || tgSessionProfile;
    }
    return null;
  }, [tgPlayerLinks, user, tgSessionProfile]);

  const editablePlayerId = myTelegramLink?.playerId || null;
  const hasGoogleOwnAuth = Boolean(
    user && myTelegramLink?.siteUid && myTelegramLink.siteUid === user.uid
  );
  const hasValidOwnAuth =
    isAdmin || hasGoogleOwnAuth || Boolean(tgSessionToken && tgSessionValid);
  const canAccessTeamData = hasValidOwnAuth;
  const needsTierReauth = Boolean(!isAdmin && myTelegramLink && !hasValidOwnAuth);
  const isTeamMember = isAdmin || Boolean(myTelegramLink);
  const visibleNavItems = useMemo(
    () => (isTeamMember ? NAV_ITEMS : NAV_ITEMS.filter((item) => item.id !== 'lobbies')),
    [isTeamMember]
  );

  // Redirect non-team members away from the restricted Games tab
  useEffect(() => {
    if (!isTeamMember && activeTab === 'lobbies') {
      setActiveTab('home');
    }
  }, [isTeamMember, activeTab]);

  const countTierChamps = useCallback(
    (t?: Partial<TierListMap> | null): number => {
      if (!t) return 0;
      const n = normalizePoolMap(t, MAX_POOL_CATEGORY_SIZE);
      return n.confident.length + n.stable.length + n.situational.length;
    },
    []
  );

  const mergeServerTiers = useCallback(
    (base: PlayerProfile[], overrides: Record<string, ServerPlayerTiers>): PlayerProfile[] => {
      if (!overrides || Object.keys(overrides).length === 0) return base;
      let changed = false;
      const next = base.map((p) => {
        const remote = overrides[p.id];
        if (!remote) return p;
        const remoteTime = new Date(remote.updatedAt).getTime() || 0;
        const localTime = p.updatedAt ? new Date(p.updatedAt).getTime() || 0 : 0;
        const localCount = countTierChamps(p.tiers);
        const remoteCount = countTierChamps(remote);
        // Prefer server pool if newer/equal OR if base has empty pool while server has saved heroes
        if (remoteTime >= localTime || (localCount === 0 && remoteCount > 0)) {
          changed = true;
          const nextFeatured =
            remoteTime >= localTime && Array.isArray(remote.featured)
              ? normalizeFeaturedChampions(remote.featured)
              : Array.isArray(p.featured)
                ? normalizeFeaturedChampions(p.featured)
                : Array.isArray(remote.featured)
                  ? normalizeFeaturedChampions(remote.featured)
                  : undefined;
          return {
            ...p,
            tiers: normalizePoolMap(remote, MAX_POOL_CATEGORY_SIZE),
            ...(nextFeatured !== undefined ? { featured: nextFeatured } : {}),
            updatedAt: remoteTime >= localTime ? remote.updatedAt : p.updatedAt || remote.updatedAt,
          };
        }
        return p;
      });
      return changed ? next : base;
    },
    [countTierChamps]
  );

  const handleTelegramSessionLinked = useCallback(
    (profile: TelegramPlayerLink, sessionToken?: string) => {
      setTgSessionProfile(profile);
      setRosterSaveError(null);
      try {
        window.localStorage.setItem('iron_mantis_tg_profile', JSON.stringify(profile));
        if (sessionToken) {
          window.localStorage.setItem('iron_mantis_tg_token', sessionToken);
        }
      } catch {
        // storage unavailable
      }
      if (sessionToken) {
        setTgSessionToken(sessionToken);
        setTgSessionValid(true);
      }
      setTgPlayerLinks((prev) => ({ ...prev, [profile.tgUserKey]: profile }));
    },
    []
  );

  const handleClearTelegramSession = useCallback(() => {
    if (tgSessionToken) {
      void revokeTelegramSession(tgSessionToken);
    }
    setTgSessionProfile(null);
    setTgSessionToken(null);
    setTgSessionValid(false);
    try {
      window.localStorage.removeItem('iron_mantis_tg_profile');
      window.localStorage.removeItem('iron_mantis_tg_token');
    } catch {
      // storage unavailable
    }
  }, [tgSessionToken]);

  const checkStoredTelegramSession = useCallback(async (token: string | null) => {
    if (!token) {
      setTgSessionValid(false);
      return;
    }
    const res = await verifyTelegramSession(token);
    if (res.state === 'valid' && res.profile) {
      setTgSessionValid(true);
      setTgSessionToken(token);
      setTgSessionProfile(res.profile);
      try {
        window.localStorage.setItem('iron_mantis_tg_token', token);
        window.localStorage.setItem('iron_mantis_tg_profile', JSON.stringify(res.profile));
      } catch {
        // storage unavailable
      }
      setTgPlayerLinks((prev) => ({ ...prev, [res.profile!.tgUserKey]: res.profile! }));
    } else if (res.state === 'invalid') {
      setTgSessionValid(false);
      setTgSessionToken(null);
      try {
        window.localStorage.removeItem('iron_mantis_tg_token');
      } catch {
        // storage unavailable
      }
    }
  }, []);

  const refreshTelegramReactions = useCallback(async () => {
    const [data, tiers] = await Promise.all([
      fetchTelegramReactions(),
      fetchServerPlayerTiers(),
    ]);
    setTgReactions(data.lobbies);
    setTgPlayerLinks(data.playerLinks);
    if (Object.keys(tiers).length > 0) {
      setPlayers((prev) => {
        const merged = mergeServerTiers(prev, tiers);
        if (merged !== prev) localStore.setPlayers(merged);
        return merged;
      });
    }
    setTgSessionProfile((prev) => {
      if (!prev) return null;
      const fresh = data.playerLinks[prev.tgUserKey];
      if (!fresh) return prev;
      try {
        window.localStorage.setItem('iron_mantis_tg_profile', JSON.stringify(fresh));
      } catch {
        // storage unavailable
      }
      return fresh;
    });
  }, [mergeServerTiers]);

  // Test connection + fetch public shared roster, event, lobbies & Telegram status on boot
  useEffect(() => {
    testFirestoreConnection();
    fetchTelegramStatus().then((status) => {
      setTgConfigured(status.configured);
      setTgBotUsername(status.botUsername);
    });
    fetchTelegramReactions().then((data) => {
      setTgReactions(data.lobbies);
      setTgPlayerLinks(data.playerLinks);
    });
    Promise.all([fetchSharedPlayers(), fetchServerPlayerTiers(), fetchServerRoster()]).then(
      ([shared, tiers, serverRoster]) => {
        if (serverRoster && Array.isArray(serverRoster.formerPlayers)) {
          const normalizedFormer: FormerPlayerEntry[] = serverRoster.formerPlayers.map((fp) => ({
            ...fp,
            role: fp.role === 'flex' ? 'sub' : fp.role,
          }));
          setFormerPlayers(normalizedFormer);
          try {
            window.localStorage.setItem('iron_mantis_former_players', JSON.stringify(normalizedFormer));
          } catch {
            // storage unavailable
          }
        }
        const localPlayers = localStore.getPlayers();
        const localById: Record<string, PlayerProfile> = {};
        for (const lp of localPlayers) localById[lp.id] = lp;

        let base: PlayerProfile[];
        if (shared && shared.length > 0) {
          base = shared.map((sp) => {
            const lp = localById[sp.id];
            if (
              lp &&
              countTierChamps(sp.tiers) === 0 &&
              countTierChamps(lp.tiers) > 0 &&
              !tiers[sp.id]
            ) {
              return { ...sp, tiers: lp.tiers, updatedAt: lp.updatedAt || sp.updatedAt };
            }
            return sp;
          });
        } else if (serverRoster?.custom && serverRoster.roster.length > 0) {
          base = serverRoster.roster.map((rp) => {
            const lp = localById[rp.id];
            return {
              id: rp.id,
              nickname: rp.nickname,
              role: rp.role === 'flex' ? 'mid' : rp.role,
              isSub: rp.isSub,
              isCaptain: rp.isCaptain,
              bio: rp.bio || lp?.bio || '',
              joinedAt: rp.joinedAt ?? lp?.joinedAt,
              tiers: lp?.tiers ?? createEmptyPool(),
              updatedAt: lp?.updatedAt,
            };
          });
        } else {
          base = localPlayers;
        }
        const merged = mergeServerTiers(base, tiers);
        if (
          (shared && shared.length > 0) ||
          (serverRoster?.custom && serverRoster.roster.length > 0) ||
          merged !== base
        ) {
          setPlayers(merged);
          localStore.setPlayers(merged);
        }
      }
    );
    Promise.all([fetchSharedEvent(), fetchServerSchedule()]).then(
      ([sharedEvent, serverEvent]) => {
        const sharedTime = sharedEvent?.updatedAt ? new Date(sharedEvent.updatedAt).getTime() || 0 : 0;
        const serverTime = serverEvent?.updatedAt ? new Date(serverEvent.updatedAt).getTime() || 0 : 0;
        const best = serverEvent && serverTime + 10000 >= sharedTime ? serverEvent : sharedEvent;
        if (best) {
          setEvent(best);
          localStore.setEvent(best);
        }
      }
    );
    fetchMatchResults().then((list) => {
      if (list) setMatches(list);
    });
    Promise.all([fetchSharedMeta(), fetchServerMeta()]).then(
      ([sharedMeta, serverMeta]) => {
        const sharedTime = sharedMeta?.updatedAt ? new Date(sharedMeta.updatedAt).getTime() || 0 : 0;
        const serverTime = serverMeta?.updatedAt ? new Date(serverMeta.updatedAt).getTime() || 0 : 0;
        const best = serverMeta && serverTime >= sharedTime ? serverMeta : sharedMeta;
        if (!best) return;
        setMetaList((prev) => {
          const remoteTime = best.updatedAt ? new Date(best.updatedAt).getTime() || 0 : 0;
          const localTime = prev.updatedAt ? new Date(prev.updatedAt).getTime() || 0 : 0;
          if (remoteTime >= localTime) {
            localStore.setMeta(best);
            return best;
          }
          return prev;
        });
      }
    );
    try {
      const params = new URLSearchParams(window.location.search);
      const urlLoginToken = (params.get('tg_login') || '').trim().toLowerCase();
      if (/^[a-f0-9]{24}$/.test(urlLoginToken)) {
        params.delete('tg_login');
        const nextQuery = params.toString();
        const cleanUrl = `${window.location.pathname}${nextQuery ? `?${nextQuery}` : ''}${window.location.hash}`;
        window.history.replaceState({}, '', cleanUrl);
        window.localStorage.setItem('iron_mantis_tg_token', urlLoginToken);
        void checkStoredTelegramSession(urlLoginToken);
      } else {
        const savedToken = window.localStorage.getItem('iron_mantis_tg_token');
        if (savedToken) {
          void checkStoredTelegramSession(savedToken);
        }
      }
    } catch {
      // storage unavailable
    }
  }, [checkStoredTelegramSession, countTierChamps, mergeServerTiers]);

  // Load team games only for authenticated team members (admin or Telegram-linked player)
  useEffect(() => {
    if (!isTeamMember) return;
    fetchSharedLobbies().then((sharedLobbies) => {
      if (sharedLobbies.length > 0) {
        setLobbies(sharedLobbies);
        localStore.setLobbies(sharedLobbies);
      }
    });
  }, [isTeamMember]);

  // Load team-only saved drafts strictly for verified team members (clear when unauthenticated)
  useEffect(() => {
    if (!canAccessTeamData) {
      setDrafts([]);
      setActiveDraft((prev) => (prev.id ? createEmptyActiveDraft() : prev));
      return;
    }
    let cancelled = false;
    void fetchTeamDrafts(tgSessionToken).then((serverDrafts) => {
      if (cancelled || !serverDrafts) return;
      setDrafts(serverDrafts);
      localStore.setDrafts(serverDrafts);
    });
    return () => {
      cancelled = true;
    };
  }, [canAccessTeamData, tgSessionToken, user]);

  // Refresh Telegram links whenever the user returns to the browser tab
  useEffect(() => {
    if (!tgConfigured) return;
    const onFocus = () => {
      void refreshTelegramReactions();
      if (tgSessionToken) void checkStoredTelegramSession(tgSessionToken);
    };
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        void refreshTelegramReactions();
        if (tgSessionToken) void checkStoredTelegramSession(tgSessionToken);
      }
    };
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [tgConfigured, refreshTelegramReactions, tgSessionToken, checkStoredTelegramSession]);

  // Poll Telegram reactions while the Lobbies tab is visible
  useEffect(() => {
    if (activeTab !== 'lobbies' || !tgConfigured) return;
    refreshTelegramReactions();
    const id = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        refreshTelegramReactions();
      }
    }, 4000);
    return () => {
      window.clearInterval(id);
    };
  }, [activeTab, tgConfigured, refreshTelegramReactions]);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      if (!nextUser) return;

      setSyncing(true);
      try {
        // Load official shared roster + latest per-player pool edits.
        // Never auto-overwrite Firestore with local defaults on empty/failed reads.
        const [sharedPlayers, serverTiers] = await Promise.all([
          fetchSharedPlayers(),
          fetchServerPlayerTiers(),
        ]);
        const localPlayers = localStore.getPlayers();
        const localById: Record<string, PlayerProfile> = {};
        for (const lp of localPlayers) localById[lp.id] = lp;
        const basePlayers =
          sharedPlayers && sharedPlayers.length > 0
            ? sharedPlayers.map((sp) => {
                const lp = localById[sp.id];
                if (
                  lp &&
                  countTierChamps(sp.tiers) === 0 &&
                  countTierChamps(lp.tiers) > 0 &&
                  !serverTiers[sp.id]
                ) {
                  return { ...sp, tiers: lp.tiers, updatedAt: lp.updatedAt || sp.updatedAt };
                }
                return sp;
              })
            : localPlayers;
        const mergedPlayers = mergeServerTiers(basePlayers, serverTiers);
        if ((sharedPlayers && sharedPlayers.length > 0) || mergedPlayers !== basePlayers) {
          setPlayers(mergedPlayers);
          localStore.setPlayers(mergedPlayers);
        }

        // Load official shared upcoming event (prefer newer between Firestore and server Redis)
        const [sharedEvent, serverEvent] = await Promise.all([
          fetchSharedEvent(),
          fetchServerSchedule(),
        ]);
        const sharedTime = sharedEvent?.updatedAt ? new Date(sharedEvent.updatedAt).getTime() || 0 : 0;
        const serverTime = serverEvent?.updatedAt ? new Date(serverEvent.updatedAt).getTime() || 0 : 0;
        const bestEvent =
          serverEvent && serverTime + 10000 >= sharedTime ? serverEvent : sharedEvent;
        if (bestEvent) {
          setEvent(bestEvent);
          localStore.setEvent(bestEvent);
        }

        const [sharedMeta, serverMeta] = await Promise.all([
          fetchSharedMeta(),
          fetchServerMeta(),
        ]);
        const sharedMetaTime = sharedMeta?.updatedAt ? new Date(sharedMeta.updatedAt).getTime() || 0 : 0;
        const serverMetaTime = serverMeta?.updatedAt ? new Date(serverMeta.updatedAt).getTime() || 0 : 0;
        const bestMeta = serverMeta && serverMetaTime >= sharedMetaTime ? serverMeta : sharedMeta;
        if (bestMeta) {
          setMetaList((prev) => {
            const remoteTime = bestMeta.updatedAt ? new Date(bestMeta.updatedAt).getTime() || 0 : 0;
            const localTime = prev.updatedAt ? new Date(prev.updatedAt).getTime() || 0 : 0;
            if (remoteTime >= localTime) {
              localStore.setMeta(bestMeta);
              return bestMeta;
            }
            return prev;
          });
        }

        if (isAdminUser(nextUser)) {
          const sharedLobbies = await fetchSharedLobbies();
          if (sharedLobbies.length > 0) {
            setLobbies(sharedLobbies);
            localStore.setLobbies(sharedLobbies);
          }
        }

        const cloud = await fetchUserWorkspace(nextUser.uid);

        if (cloud.tactics && cloud.tactics.length > 0) {
          setTactics(cloud.tactics);
          localStore.setTactics(cloud.tactics);
        }
      } catch (err) {
        if (!isFirestoreOfflineError(err)) {
          console.error('Failed to sync Iron Mantis workspace:', err);
        }
      } finally {
        setSyncing(false);
      }
    });
    return unsub;
  }, []);

  const handleSignIn = async () => {
    setAuthError(null);
    try {
      await signInWithGoogle();
    } catch (err) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: unknown }).code || '')
          : '';
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        return;
      }
      if (code === 'auth/popup-blocked') {
        setAuthError('Браузер заблокировал окно входа. Разрешите всплывающие окна.');
      } else if (code === 'auth/network-request-failed') {
        setAuthError('Нет соединения с сервером входа. Проверьте интернет.');
      } else {
        setAuthError('Не удалось выполнить вход. Попробуйте ещё раз.');
      }
      console.error(err);
    }
  };

  const handleSignOut = async () => {
    await signOutUser();
  };

  const handleSaveEvent = useCallback(
    (next: EventInfo) => {
      if (!isAdminUser(user)) return;
      const stamped: EventInfo = { ...next, updatedAt: new Date().toISOString() };
      setEvent(stamped);
      localStore.setEvent(stamped);
      if (user) {
        saveSharedEventToCloud(user.uid, stamped).catch((e) => console.error(e));
      }
      void saveServerSchedule(stamped);
    },
    [user]
  );

  const handleUpdateMeta = useCallback(
    (next: MetaListData) => {
      if (!isAdminUser(user) || !user) return;
      setMetaSaveError(null);
      const stamped: MetaListData = { ...next, updatedAt: new Date().toISOString() };
      setMetaList(stamped);
      localStore.setMeta(stamped);
      saveSharedMetaToCloud(user.uid, stamped).catch((e) => {
        console.error(e);
        setMetaSaveError('Не удалось сохранить мету в Firestore — проверьте соединение');
      });
      void saveServerMeta(stamped).then((res) => {
        if (!res.ok) {
          setMetaSaveError(
            `Не удалось сохранить мету в JSON на сервере: ${res.message || 'ошибка сервера'}`
          );
        }
      });
    },
    [user]
  );

  const handleBackupRestored = useCallback(
    async (data: RestoredBackupData, mode: 'merge' | 'replace') => {
      const updatedPlayersList: PlayerProfile[] = [];
      const nowIso = new Date().toISOString();

      let basePlayers = [...players];
      if (data.roster && data.roster.length > 0) {
        const byId: Record<string, PlayerProfile> = {};
        for (const p of players) byId[p.id] = p;
        const restoredList: PlayerProfile[] = data.roster.map((rp) => {
          const prev = byId[rp.id];
          return {
            id: rp.id,
            nickname: rp.nickname,
            role: rp.role === 'flex' ? 'mid' : rp.role,
            isSub: rp.isSub,
            isCaptain: rp.isCaptain,
            bio: rp.bio ?? prev?.bio ?? '',
            joinedAt: rp.joinedAt ?? prev?.joinedAt,
            tiers: prev?.tiers ?? createEmptyPool(),
            updatedAt: prev?.updatedAt || nowIso,
          };
        });
        if (mode === 'replace') {
          basePlayers = restoredList;
        } else {
          const mergedById: Record<string, PlayerProfile> = {};
          for (const p of basePlayers) mergedById[p.id] = p;
          for (const rp of restoredList) mergedById[rp.id] = rp;
          basePlayers = Object.values(mergedById);
        }
      }

      const nextPlayers = basePlayers.map((p) => {
        const restored = data.playerPools[p.id];
        if (restored) {
          const updated: PlayerProfile = {
            ...p,
            tiers: normalizePoolMap(restored, MAX_POOL_CATEGORY_SIZE),
            ...(Array.isArray(restored.featured)
              ? { featured: normalizeFeaturedChampions(restored.featured) }
              : {}),
            updatedAt: restored.updatedAt || nowIso,
          };
          updatedPlayersList.push(updated);
          return updated;
        }
        if (mode === 'replace') {
          const cleared: PlayerProfile = {
            ...p,
            tiers: createEmptyPool(),
            updatedAt: nowIso,
          };
          updatedPlayersList.push(cleared);
          return cleared;
        }
        if (data.roster?.some((rp) => rp.id === p.id)) {
          updatedPlayersList.push(p);
        }
        return p;
      });

      setPlayers(nextPlayers);
      localStore.setPlayers(nextPlayers);

      if (Array.isArray(data.formerPlayers)) {
        setFormerPlayers(data.formerPlayers);
        try {
          window.localStorage.setItem('iron_mantis_former_players', JSON.stringify(data.formerPlayers));
        } catch {
          // storage unavailable
        }
      }

      setMatches(data.matches);
      setDrafts(data.teamDrafts);
      localStore.setDrafts(data.teamDrafts);

      if (data.scheduleEvent) {
        setEvent(data.scheduleEvent);
        localStore.setEvent(data.scheduleEvent);
      }

      if (data.metaList !== undefined) {
        const nextMeta: MetaListData = data.metaList
          ? data.metaList
          : { patch: '', categories: createEmptyMetaMap(), updatedAt: nowIso };
        setMetaList(nextMeta);
        localStore.setMeta(nextMeta);
      }

      let restoredTacticsToWrite: TacticSetup[] = [];
      if (Array.isArray(data.tactics)) {
        if (mode === 'replace') {
          restoredTacticsToWrite = data.tactics;
          setTactics(data.tactics);
          localStore.setTactics(data.tactics);
        } else {
          const byId: Record<string, TacticSetup> = {};
          for (const t of tactics) byId[t.id] = t;
          for (const inc of data.tactics) {
            const prev = byId[inc.id];
            if (!prev || new Date(inc.updatedAt).getTime() >= new Date(prev.updatedAt).getTime()) {
              byId[inc.id] = inc;
              restoredTacticsToWrite.push(inc);
            }
          }
          const mergedTactics = Object.values(byId).sort(
            (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
          );
          setTactics(mergedTactics);
          localStore.setTactics(mergedTactics);
        }
      }

      if (user && isAdminUser(user)) {
        const tasks: Promise<unknown>[] = updatedPlayersList.map((p) =>
          saveSharedPlayerToCloud(user.uid, p)
        );
        if (mode === 'replace' && data.roster && data.roster.length > 0) {
          const keptIds = new Set(nextPlayers.map((p) => p.id));
          for (const oldP of players) {
            if (!keptIds.has(oldP.id)) {
              tasks.push(deleteSharedPlayerFromCloud(oldP.id));
            }
          }
        }
        if (data.scheduleEvent) {
          tasks.push(saveSharedEventToCloud(user.uid, data.scheduleEvent));
        }
        if (data.metaList !== undefined) {
          const nextMeta: MetaListData = data.metaList
            ? data.metaList
            : { patch: '', categories: createEmptyMetaMap(), updatedAt: nowIso };
          tasks.push(saveSharedMetaToCloud(user.uid, nextMeta));
        }
        if (Array.isArray(data.tactics)) {
          for (const t of restoredTacticsToWrite) {
            tasks.push(saveTacticToCloud(user.uid, t));
          }
          if (mode === 'replace') {
            const keptTacticIds = new Set(data.tactics.map((t) => t.id));
            for (const oldT of tactics) {
              if (!keptTacticIds.has(oldT.id)) {
                tasks.push(deleteTacticFromCloud(user.uid, oldT.id));
              }
            }
          }
        }
        const results = await Promise.allSettled(tasks);
        const failed = results.some((r) => r.status === 'rejected');
        if (failed) {
          console.error('Some Firestore writes failed during backup restore', results);
        }
      }

      if (data.lobbies && Object.keys(data.lobbies).length > 0) {
        void refreshTelegramReactions();
      }
    },
    [players, tactics, user, refreshTelegramReactions]
  );

  const handleSaveMatch = useCallback(
    async (
      match: MatchResultRecord,
      options?: { sendCardToTelegram?: boolean }
    ): Promise<{ ok: boolean; message?: string; cardSent?: boolean; cardMessage?: string }> => {
      if (!isAdminUser(user)) {
        return { ok: false, message: 'Только администратор может изменять матчи' };
      }
      const res = await saveMatchResultApi(match, options);
      if (!res.ok) return { ok: false, message: res.message };
      const saved = res.match || match;
      setMatches((prev) => {
        const next = [saved, ...prev.filter((m) => m.id !== saved.id)];
        next.sort((a, b) => new Date(b.playedAt).getTime() - new Date(a.playedAt).getTime());
        return next;
      });
      return { ok: true, cardSent: res.cardSent, cardMessage: res.cardMessage };
    },
    [user]
  );

  const handleDeleteMatch = useCallback(
    async (id: string): Promise<{ ok: boolean; message?: string }> => {
      if (!isAdminUser(user)) {
        return { ok: false, message: 'Только администратор может удалять матчи' };
      }
      const res = await deleteMatchResultApi(id);
      if (!res.ok) return { ok: false, message: res.message };
      setMatches((prev) => prev.filter((m) => m.id !== id));
      return { ok: true };
    },
    [user]
  );

  const handleUpdatePlayer = useCallback(
    (updated: PlayerProfile) => {
      const admin = isAdminUser(user);
      const isOwnProfile = Boolean(editablePlayerId && updated.id === editablePlayerId);
      if (!admin && !isOwnProfile) return;

      const prevPlayer = players.find((p) => p.id === updated.id);
      const tiersChanged =
        !prevPlayer ||
        JSON.stringify(prevPlayer.tiers) !== JSON.stringify(updated.tiers) ||
        JSON.stringify(prevPlayer.featured || []) !== JSON.stringify(updated.featured || []);
      const metaChanged =
        !prevPlayer ||
        prevPlayer.nickname !== updated.nickname ||
        prevPlayer.role !== updated.role ||
        prevPlayer.isSub !== updated.isSub ||
        Boolean(prevPlayer.isCaptain) !== Boolean(updated.isCaptain) ||
        (prevPlayer.bio || '') !== (updated.bio || '') ||
        (prevPlayer.joinedAt || '') !== (updated.joinedAt || '');

      setRosterSaveError(null);
      const previous = players;
      const next = players.map((p) => (p.id === updated.id ? updated : p));
      setPlayers(next);
      localStore.setPlayers(next);

      if (admin && user) {
        saveSharedPlayerToCloud(user.uid, updated).catch((e) => {
          console.error(e);
          setRosterSaveError('Не удалось сохранить изменения в Firestore — проверьте соединение');
        });
        if (metaChanged) {
          void upsertServerRosterPlayer({
            id: updated.id,
            nickname: updated.nickname,
            role: updated.role,
            isSub: updated.isSub,
            isCaptain: updated.isCaptain,
            bio: updated.bio,
            joinedAt: updated.joinedAt,
          }).then((res) => {
            if (!res.ok) {
              setRosterSaveError(
                `Не удалось синхронизировать состав с ботом: ${res.message || 'ошибка сервера'}`
              );
            }
          });
        }
      }

      if (!tiersChanged) return;

      void saveServerPlayerTiers(
        updated.id,
        updated.tiers,
        tgSessionToken,
        updated.featured
      ).then((res) => {
        if (!res.ok) {
          if (res.status === 401 && !admin) {
            setTgSessionValid(false);
            setTgSessionToken(null);
            try {
              window.localStorage.removeItem('iron_mantis_tg_token');
            } catch {
              // storage unavailable
            }
            setRosterSaveError('Сессия Telegram устарела — подтвердите вход заново');
            setPlayers(previous);
            localStore.setPlayers(previous);
          } else {
            setRosterSaveError(
              admin
                ? `Не удалось синхронизировать с ботом: ${res.message || 'ошибка сервера'}`
                : res.message || 'Не удалось сохранить изменения'
            );
            if (!admin) {
              setPlayers(previous);
              localStore.setPlayers(previous);
            }
          }
        }
      });
    },
    [players, user, editablePlayerId, tgSessionToken]
  );

  const handleAddPlayer = useCallback(
    (player: PlayerProfile) => {
      if (!isAdminUser(user) || !user) return;
      setRosterSaveError(null);
      const next = [...players, player];
      setPlayers(next);
      localStore.setPlayers(next);
      setFormerPlayers((prev) => {
        const filtered = prev.filter((fp) => fp.id !== player.id);
        try {
          window.localStorage.setItem('iron_mantis_former_players', JSON.stringify(filtered));
        } catch {
          // storage unavailable
        }
        return filtered;
      });
      setSelectedPlayerId(player.id);

      saveSharedPlayerToCloud(user.uid, player).catch((e) => {
        console.error(e);
        setRosterSaveError('Не удалось сохранить нового игрока в Firestore');
      });

      void upsertServerRosterPlayer({
        id: player.id,
        nickname: player.nickname,
        role: player.role,
        isSub: player.isSub,
        isCaptain: player.isCaptain,
        bio: player.bio,
        joinedAt: player.joinedAt,
      }).then((res) => {
        if (!res.ok) {
          setRosterSaveError(
            `Игрок добавлен на сайт, но бот не обновлён: ${res.message || 'ошибка сервера'}`
          );
        } else if (Array.isArray(res.formerPlayers)) {
          const synced: FormerPlayerEntry[] = res.formerPlayers.map((fp) => ({
            ...fp,
            role: fp.role === 'flex' ? 'sub' : fp.role,
          }));
          setFormerPlayers(synced);
          try {
            window.localStorage.setItem('iron_mantis_former_players', JSON.stringify(synced));
          } catch {
            // storage unavailable
          }
        }
      });
    },
    [players, user]
  );

  const handleDeletePlayer = useCallback(
    (playerId: string) => {
      if (!isAdminUser(user) || !user) return;
      if (players.length <= 1) return;
      const removed = players.find((p) => p.id === playerId);
      setRosterSaveError(null);
      const next = players.filter((p) => p.id !== playerId);
      setPlayers(next);
      localStore.setPlayers(next);
      if (selectedPlayerId === playerId) setSelectedPlayerId(null);

      if (removed) {
        const nowIso = new Date().toISOString();
        const optimistic: FormerPlayerEntry = {
          id: removed.id,
          nickname: removed.nickname,
          role: removed.role,
          isSub: Boolean(removed.isSub),
          ...(removed.isCaptain ? { isCaptain: true } : {}),
          ...(removed.bio ? { bio: removed.bio } : {}),
          ...(removed.joinedAt ? { joinedAt: removed.joinedAt } : {}),
          leftAt: nowIso.slice(0, 10),
          removedAt: nowIso,
        };
        setFormerPlayers((prev) => {
          const updated = [optimistic, ...prev.filter((fp) => fp.id !== playerId)];
          try {
            window.localStorage.setItem('iron_mantis_former_players', JSON.stringify(updated));
          } catch {
            // storage unavailable
          }
          return updated;
        });
      }

      deleteSharedPlayerFromCloud(playerId).catch((e) => {
        console.error(e);
        setRosterSaveError('Не удалось удалить игрока из Firestore');
      });

      void deleteServerRosterPlayer(playerId).then((res) => {
        if (!res.ok) {
          setRosterSaveError(
            `Игрок удалён с сайта, но бот не обновлён: ${res.message || 'ошибка сервера'}`
          );
        } else if (Array.isArray(res.formerPlayers)) {
          const synced: FormerPlayerEntry[] = res.formerPlayers.map((fp) => ({
            ...fp,
            role: fp.role === 'flex' ? 'sub' : fp.role,
          }));
          setFormerPlayers(synced);
          try {
            window.localStorage.setItem('iron_mantis_former_players', JSON.stringify(synced));
          } catch {
            // storage unavailable
          }
        }
      });
    },
    [players, user, selectedPlayerId]
  );

  const handleRemoveFormerPlayer = useCallback(
    (playerId: string) => {
      if (!isAdminUser(user) || !user) return;
      setRosterSaveError(null);
      setFormerPlayers((prev) => {
        const updated = prev.filter((fp) => fp.id !== playerId);
        try {
          window.localStorage.setItem('iron_mantis_former_players', JSON.stringify(updated));
        } catch {
          // storage unavailable
        }
        return updated;
      });
      void deleteServerFormerPlayer(playerId).then((res) => {
        if (!res.ok) {
          setRosterSaveError(res.message || 'Не удалось убрать запись из истории на сервере');
        } else if (Array.isArray(res.formerPlayers)) {
          const synced: FormerPlayerEntry[] = res.formerPlayers.map((fp) => ({
            ...fp,
            role: fp.role === 'flex' ? 'sub' : fp.role,
          }));
          setFormerPlayers(synced);
          try {
            window.localStorage.setItem('iron_mantis_former_players', JSON.stringify(synced));
          } catch {
            // storage unavailable
          }
        }
      });
    },
    [user]
  );

  const handleSavePreset = useCallback(
    (preset: DraftPreset, isNew: boolean) => {
      if (!canAccessTeamData) return;
      setDrafts((prev) => {
        const next = isNew
          ? [preset, ...prev]
          : prev.map((d) => (d.id === preset.id ? preset : d));
        localStore.setDrafts(next);
        return next;
      });
      void saveTeamDraft(preset, tgSessionToken).then((res) => {
        if (res.ok && res.draft) {
          setDrafts((prev) => {
            const exists = prev.some((d) => d.id === res.draft!.id);
            const next = exists
              ? prev.map((d) => (d.id === res.draft!.id ? res.draft! : d))
              : [res.draft!, ...prev];
            localStore.setDrafts(next);
            return next;
          });
        }
      });
      if (user?.emailVerified) {
        saveDraftToCloud(user.uid, preset, isNew).catch((e) => console.error(e));
      }
    },
    [canAccessTeamData, tgSessionToken, user]
  );

  const handleDeletePreset = useCallback(
    (id: string) => {
      if (!canAccessTeamData) return;
      setDrafts((prev) => {
        const next = prev.filter((d) => d.id !== id);
        localStore.setDrafts(next);
        return next;
      });
      void deleteTeamDraft(id, tgSessionToken);
      if (user?.emailVerified) {
        deleteDraftFromCloud(user.uid, id).catch((e) => console.error(e));
      }
    },
    [canAccessTeamData, tgSessionToken, user]
  );

  const handleSaveTactic = useCallback(
    (setup: TacticSetup) => {
      setTactics((prev) => {
        const next = [setup, ...prev.filter((t) => t.id !== setup.id)];
        localStore.setTactics(next);
        return next;
      });
      if (user?.emailVerified) {
        saveTacticToCloud(user.uid, setup).catch((e) => console.error(e));
      }
    },
    [user]
  );

  const handleDeleteTactic = useCallback(
    (id: string) => {
      setTactics((prev) => {
        const next = prev.filter((t) => t.id !== id);
        localStore.setTactics(next);
        return next;
      });
      if (user?.emailVerified) {
        deleteTacticFromCloud(user.uid, id).catch((e) => console.error(e));
      }
    },
    [user]
  );

  const handleSaveLobby = useCallback(
    async (
      lobby: MatchLobby,
      isNew: boolean,
      notifyTg: boolean
    ): Promise<TelegramNotifyResult | null> => {
      if (!isAdminUser(user) || !user) return null;
      const nowIso = new Date().toISOString();
      const saved: MatchLobby = {
        ...lobby,
        ownerId: user.uid,
        createdAt: isNew ? nowIso : lobby.createdAt || nowIso,
        updatedAt: nowIso,
        rsvps: isNew ? [] : lobby.rsvps || [],
      };
      setLobbies((prev) => {
        const next = isNew
          ? [saved, ...prev]
          : prev.map((l) => (l.id === saved.id ? saved : l));
        next.sort((a, b) => new Date(a.scheduledAt).getTime() - new Date(b.scheduledAt).getTime());
        localStore.setLobbies(next);
        return next;
      });
      await saveSharedLobbyToCloud(user.uid, saved, isNew).catch((e) => console.error(e));
      if (notifyTg) {
        const res = await sendTelegramNotification(isNew ? 'created' : 'updated', saved);
        refreshTelegramReactions();
        return res;
      }
      return null;
    },
    [user, refreshTelegramReactions]
  );

  const handleDeleteLobby = useCallback(
    async (id: string, notifyTg: boolean): Promise<TelegramNotifyResult | null> => {
      if (!isAdminUser(user)) return null;
      const target = lobbies.find((l) => l.id === id);
      setLobbies((prev) => {
        const next = prev.filter((l) => l.id !== id);
        localStore.setLobbies(next);
        return next;
      });
      await deleteSharedLobbyFromCloud(id).catch((e) => console.error(e));
      if (notifyTg && target) {
        const res = await sendTelegramNotification('cancelled', { ...target, status: 'cancelled' });
        refreshTelegramReactions();
        return res;
      }
      return null;
    },
    [user, lobbies, refreshTelegramReactions]
  );

  const handleSendLobbyReminder = useCallback(
    async (lobby: MatchLobby): Promise<TelegramNotifyResult> => {
      const res = await sendTelegramNotification('reminder', lobby);
      refreshTelegramReactions();
      return res;
    },
    [refreshTelegramReactions]
  );

  const handleLinkTelegramPlayer = useCallback(
    async (params: {
      tgUserKey: string;
      playerId: string;
      nickname: string;
      role: LobbyRole;
      tgName: string;
    }): Promise<TelegramNotifyResult> => {
      const res = await linkTelegramUserToPlayer(params);
      if (res.ok) {
        await refreshTelegramReactions();
      }
      return res;
    },
    [refreshTelegramReactions]
  );

  const handleRsvpLobby = useCallback(
    async (
      lobbyId: string,
      rsvp: LobbyRsvp,
      notifyTg: boolean
    ): Promise<TelegramNotifyResult | null> => {
      if (!user?.emailVerified) return null;
      const target = lobbies.find((l) => l.id === lobbyId);
      setLobbies((prev) => {
        const next = prev.map((l) => {
          if (l.id !== lobbyId) return l;
          const others = (l.rsvps || []).filter((r) => r.userId !== rsvp.userId);
          return { ...l, rsvps: [...others, rsvp] };
        });
        localStore.setLobbies(next);
        return next;
      });
      await saveLobbyRsvpToCloud(lobbyId, rsvp).catch((e) => console.error(e));
      if (notifyTg && target) {
        const res = await sendTelegramNotification('rsvp', target, {
          nickname: rsvp.displayName,
          role: rsvp.role,
          response: rsvp.response,
        });
        refreshTelegramReactions();
        return res;
      }
      return null;
    },
    [user, lobbies, refreshTelegramReactions]
  );

  const handleNavigate = (tab: NavTab) => {
    setActiveTab(tab);
    if (tab !== 'roster') {
      setSelectedPlayerId(null);
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleOpenPlayer = (playerId: string) => {
    setSelectedPlayerId(playerId);
    setActiveTab('roster');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleOpenInSandbox = (draft: ActiveDraftState) => {
    setActiveDraft(draft);
    setSandboxDraftToLoad(draft);
    setActiveTab('sandbox');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleClearInitialDraft = useCallback(() => {
    setSandboxDraftToLoad(null);
  }, []);

  return (
    <div className="min-h-screen bg-[#111315] text-[#ECEFF2] flex flex-col">
      {/* Compact Top Bar */}
      <header className="sticky top-0 z-30 h-14 bg-[#111315]/95 backdrop-blur-sm border-b border-[#262A30]">
        <div className="max-w-[1360px] mx-auto h-full px-3 sm:px-6 flex items-center justify-between gap-4 sm:gap-8">
          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <button
              onClick={() => setDrawerOpen(true)}
              aria-label="Открыть меню"
              className="w-9 h-9 inline-flex items-center justify-center rounded-[2px] text-[#8E95A0] hover:text-white hover:bg-[#1A1D21] transition-colors"
            >
              <Menu className="w-5 h-5" />
            </button>
            <button
              onClick={() => handleNavigate('home')}
              className="font-display text-sm sm:text-base font-extrabold tracking-[0.16em] uppercase text-[#ECEFF2] whitespace-nowrap shrink-0 inline-flex items-center gap-2"
            >
              <span>Iron Mantis</span>
            </button>
          </div>

          <nav className="hidden md:flex items-center gap-7 text-[13px] font-medium h-full">
            {visibleNavItems.map(({ id, label }) => {
              const active = activeTab === id;
              return (
                <button
                  key={id}
                  onClick={() => handleNavigate(id)}
                  className={`h-full inline-flex items-center whitespace-nowrap shrink-0 border-b-2 transition-colors ${
                    active
                      ? 'text-white border-[#C6F02B]'
                      : 'text-[#8E95A0] border-transparent hover:text-[#ECEFF2]'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <PWAInstallButton variant="header" />
            {myTelegramLink?.playerId || user ? (
              <button
                onClick={() => {
                  const targetPlayerId =
                    myTelegramLink?.playerId ||
                    players.find((p) => {
                      const first = (user?.displayName || '').trim().split(/\s+/)[0]?.toLowerCase();
                      return Boolean(first && p.nickname.toLowerCase() === first);
                    })?.id;
                  if (targetPlayerId) {
                    handleOpenPlayer(targetPlayerId);
                  } else {
                    setDrawerOpen(true);
                  }
                }}
                aria-label="Открыть свой профиль"
                title={
                  myTelegramLink?.nickname ||
                  user?.displayName ||
                  user?.email ||
                  'Мой профиль'
                }
                className="w-9 h-9 sm:w-auto sm:h-8 sm:px-3 inline-flex items-center justify-center gap-2 text-xs font-medium text-[#ECEFF2] border border-[#2E333B] bg-[#15181C] hover:border-[#4A525E] hover:bg-[#1A1D21] rounded-[2px] transition-colors whitespace-nowrap shrink-0"
              >
                <UserCircle2 className="w-4 h-4 text-[#C6F02B]" />
                <span className="hidden sm:inline max-w-[120px] truncate font-mono text-[11px]">
                  {myTelegramLink?.nickname || user?.displayName?.split(' ')[0] || 'Профиль'}
                </span>
              </button>
            ) : (
              <button
                onClick={handleSignIn}
                aria-label="Войти через Google"
                title="Войти"
                className="w-9 h-9 sm:w-auto sm:h-8 sm:px-3.5 inline-flex items-center justify-center gap-2 text-xs font-bold text-[#111315] bg-[#C6F02B] hover:bg-[#D4F750] rounded-[2px] transition-colors whitespace-nowrap shrink-0"
              >
                <LogIn className="w-4 h-4" />
                <span className="hidden sm:inline">Войти</span>
              </button>
            )}
          </div>
        </div>
      </header>

      <button
        onClick={() => setDrawerOpen(true)}
        aria-label="Открыть меню"
        className={`fixed left-0 top-1/2 -translate-y-1/2 z-30 hidden lg:flex items-center justify-center w-6 h-14 border border-l-0 border-[#262A30] rounded-r-[2px] bg-[#15181C] hover:bg-[#1A1D21] text-[#8E95A0] hover:text-[#C6F02B] transition-all ${
          drawerOpen ? 'opacity-0 pointer-events-none' : 'opacity-100'
        }`}
      >
        <ChevronRight className="w-4 h-4" />
      </button>

      <LeftDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        activeTab={activeTab}
        onSelectTab={handleNavigate}
        user={user}
        onSignIn={handleSignIn}
        onSignOut={handleSignOut}
        onTelegramAuth={() => setTgAuthModalOpen(true)}
        tgLinkedNickname={myTelegramLink?.nickname}
        isTeamMember={isTeamMember}
        isAdmin={isAdmin}
        onOpenBackup={() => setBackupModalOpen(true)}
        syncing={syncing}
      />

      <BackupModal
        open={backupModalOpen && isAdmin}
        onClose={() => setBackupModalOpen(false)}
        players={players}
        formerPlayers={formerPlayers}
        matches={matches}
        drafts={drafts}
        tactics={tactics}
        event={event}
        metaList={metaList}
        onRestored={handleBackupRestored}
      />

      <TelegramAuthModal
        open={tgAuthModalOpen}
        onClose={() => setTgAuthModalOpen(false)}
        user={user}
        players={players}
        myTelegramLink={myTelegramLink}
        botUsername={tgBotUsername}
        tgConfigured={tgConfigured}
        onSignInGoogle={handleSignIn}
        onRefreshReactions={refreshTelegramReactions}
        onTelegramSessionLinked={handleTelegramSessionLinked}
        onClearTelegramSession={handleClearTelegramSession}
        needsReauth={needsTierReauth}
      />

      {authError && (
        <div className="max-w-[1360px] w-full mx-auto px-3 sm:px-6 pt-3">
          <div className="px-3.5 py-2 text-xs text-red-200 bg-red-950/60 rounded-lg flex items-center justify-between gap-3">
            <span>{authError}</span>
            <button onClick={() => setAuthError(null)} className="text-red-300 hover:text-white">
              ×
            </button>
          </div>
        </div>
      )}

      <main className="flex-1 max-w-[1360px] w-full mx-auto px-3 sm:px-6 pt-4 sm:pt-7 pb-20 md:pb-8">
        <div key={activeTab} className="tab-enter">
          {activeTab === 'home' && (
            <HomeView
              event={event}
              onSaveEvent={handleSaveEvent}
              isAdmin={isAdmin}
              players={players}
              matches={matches}
              lobbiesCount={lobbies.length}
              matchesCount={matches.length}
              draftsCount={drafts.length}
              onNavigate={handleNavigate}
              onOpenPlayer={handleOpenPlayer}
              showGames={canAccessTeamData}
            />
          )}

          {activeTab === 'roster' && (
            <RosterView
              players={players}
              formerPlayers={formerPlayers}
              matches={matches}
              selectedPlayerId={selectedPlayerId}
              onSelectPlayer={(id) => {
                setRosterSaveError(null);
                setSelectedPlayerId(id);
              }}
              onUpdatePlayer={handleUpdatePlayer}
              onAddPlayer={handleAddPlayer}
              onDeletePlayer={handleDeletePlayer}
              onRemoveFormerPlayer={handleRemoveFormerPlayer}
              onUsePlayerInDraft={() => handleNavigate('draft')}
              isAdmin={isAdmin}
              editablePlayerId={editablePlayerId}
              onOpenTelegramAuth={() => setTgAuthModalOpen(true)}
              needsReauth={needsTierReauth}
              saveError={rosterSaveError}
              onClearSaveError={() => setRosterSaveError(null)}
            />
          )}

          {activeTab === 'matches' && (
            <MatchesView
              matches={matches}
              players={players}
              isAdmin={isAdmin}
              onSaveMatch={handleSaveMatch}
              onDeleteMatch={handleDeleteMatch}
              onOpenPlayer={handleOpenPlayer}
            />
          )}

          {activeTab === 'meta' && (
            <MetaView
              meta={metaList}
              isAdmin={isAdmin}
              onUpdateMeta={handleUpdateMeta}
              saveError={metaSaveError}
              onClearSaveError={() => setMetaSaveError(null)}
            />
          )}

          {activeTab === 'lobbies' && isTeamMember && (
            <LobbyView
              lobbies={lobbies}
              players={players}
              user={user}
              isAdmin={isAdmin}
              tgConfigured={tgConfigured}
              tgReactions={tgReactions}
              tgPlayerLinks={tgPlayerLinks}
              onRefreshReactions={refreshTelegramReactions}
              onLinkTelegramPlayer={handleLinkTelegramPlayer}
              onOpenTelegramAuth={() => setTgAuthModalOpen(true)}
              onSignIn={handleSignIn}
              onSaveLobby={handleSaveLobby}
              onDeleteLobby={handleDeleteLobby}
              onSendReminder={handleSendLobbyReminder}
              onRsvpLobby={handleRsvpLobby}
            />
          )}

          {activeTab === 'draft' && (
            <DraftView
              players={players}
              matches={matches}
              drafts={canAccessTeamData ? drafts : []}
              activeDraft={activeDraft}
              onChangeActiveDraft={setActiveDraft}
              onSavePreset={handleSavePreset}
              onDeletePreset={handleDeletePreset}
              onOpenInSandbox={handleOpenInSandbox}
              isTeamMember={canAccessTeamData}
            />
          )}

          {activeTab === 'sandbox' && (
            <SandboxView
              drafts={canAccessTeamData ? drafts : []}
              activeDraft={activeDraft}
              initialDraftToLoad={sandboxDraftToLoad}
              onClearInitialDraft={handleClearInitialDraft}
              isTeamMember={canAccessTeamData}
            />
          )}
        </div>
      </main>

      <nav
        aria-label="Мобильная навигация"
        className="md:hidden fixed bottom-0 inset-x-0 z-30 h-[58px] bg-[#111315]/95 backdrop-blur-sm border-t border-[#262A30] grid grid-cols-4"
      >
        {BOTTOM_NAV_ITEMS.map(({ id, label, Icon }) => {
          const active = activeTab === id;
          return (
            <button
              key={id}
              onClick={() => handleNavigate(id)}
              aria-label={label}
              aria-current={active ? 'page' : undefined}
              className={`relative flex flex-col items-center justify-center gap-1 transition-colors ${
                active ? 'text-white' : 'text-[#6F7782] hover:text-[#ECEFF2]'
              }`}
            >
              {active && (
                <span className="absolute top-0 inset-x-5 h-[2px] bg-[#C6F02B]" />
              )}
              <Icon className={`w-[18px] h-[18px] ${active ? 'text-[#C6F02B]' : ''}`} />
              <span className="text-[10px] font-medium leading-none">{label}</span>
            </button>
          );
        })}
      </nav>

      <footer className="hidden md:block py-4 mt-auto border-t border-[#262A30]">
        <div className="max-w-[1360px] mx-auto px-6 flex items-center justify-between text-xs text-[#5F6670]">
          <span className="font-display tracking-[0.14em] uppercase text-[#8E95A0] font-semibold">
            Iron Mantis
          </span>
          <div className="flex items-center gap-6">
            {visibleNavItems.map(({ id, label }) => (
              <button
                key={id}
                onClick={() => handleNavigate(id)}
                className="hover:text-[#ECEFF2] transition-colors whitespace-nowrap"
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </footer>

      <OfflineIndicator />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppShell />
    </ErrorBoundary>
  );
}
