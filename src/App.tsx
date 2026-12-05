import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  FileText,
  Globe,
  Hand,
  Menu,
  ScanLine,
  Users,
  Vibrate,
  X,
} from 'lucide-react';
import type {
  DepartmentMember,
  DiagnosisRecord,
  HapticMode,
  LanguageCode,
  NavSection,
  PatientRecord,
  PublicInfoHubData,
  SiteConfigOverride,
  SyncEvent,
} from './types/medical';
import { LANGUAGES, TRANSLATIONS } from './i18n/translations';
import { setGlobalHapticMode, triggerHaptic } from './utils/haptics';
import { HapticButton } from './components/HapticButton';
import { HologramDiagnosticSuite } from './components/HologramDiagnosticSuite';
import { MedicalRecordsSyncPanel } from './components/MedicalRecordsSyncPanel';
import { MemberRosterView } from './components/MemberRosterView';
import { InstitutionalProtocolsView } from './components/InstitutionalProtocolsView';
import { ServiceScheduleView } from './components/ServiceScheduleView';
import { SupervisorDashboard, type DashboardTab } from './components/SupervisorDashboard';
import {
  PublicHomeShowcase,
  PublicInfoHubView,
  type PublicInfoTab,
} from './components/PublicInfoHubView';
import { CitizenRulesView } from './components/CitizenRulesView';
import { subscribePublicCloudSync } from './firebase';

const NAV_ORDER: Array<Exclude<NavSection, 'supervisor'>> = [
  'home',
  'hologram',
  'records',
  'members',
  'info',
  'rules',
  'protocols',
];

const SECTION_PATHS: Record<NavSection, string> = {
  home: '/beranda',
  hologram: '/hologram-ai',
  records: '/rekam-medis',
  members: '/struktur-anggota',
  info: '/berita-karir',
  rules: '/rules',
  protocols: '/prosedur-klinis',
  schedule: '/jadwal-layanan',
  supervisor: '/portal-atasan',
};

function resolveSectionFromLocation(): NavSection {
  if (typeof window === 'undefined') return 'home';
  if (window.location.hash === '#atasan') return 'supervisor';
  const normalized = window.location.pathname.replace(/\/+$/, '').toLowerCase() || '/';
  switch (normalized) {
    case '/':
    case '/beranda':
    case '/home':
      return 'home';
    case '/hologram':
    case '/hologram-ai':
      return 'hologram';
    case '/records':
    case '/rekam-medis':
      return 'records';
    case '/members':
    case '/struktur-anggota':
      return 'members';
    case '/info':
    case '/berita-karir':
      return 'info';
    case '/rules':
    case '/regulasi':
    case '/tata-tertib':
      return 'rules';
    case '/protocols':
    case '/prosedur-klinis':
      return 'protocols';
    case '/schedule':
    case '/jadwal-layanan':
      return 'schedule';
    case '/atasan':
    case '/portal-atasan':
      return 'supervisor';
    default:
      return 'home';
  }
}

function clearLegacySupervisorStorage(): void {
  if (typeof window === 'undefined') return;
  try {
    const legacyKeys = [
      'fmd_active_supervisor',
      'fmd_supervisor_tab',
      'fmd_supervisor_auth',
      'fmd_supervisor_token',
      'supervisor_access_code',
      'samd_supervisor_auth',
      'supervisor_session',
      'activeSupervisor',
      'supervisorName',
    ];
    for (const key of legacyKeys) {
      window.localStorage.removeItem(key);
      window.sessionStorage.removeItem(key);
    }
  } catch {
    // Ignore storage access restrictions
  }
}

export default function App() {
  const [activeSection, setActiveSection] = useState<NavSection>(() =>
    resolveSectionFromLocation()
  );
  const [language, setLanguage] = useState<LanguageCode>('id');
  const [hapticMode, setHapticMode] = useState<HapticMode>('full');
  const [cameraGestureEnabled, setCameraGestureEnabled] = useState(false);
  const [patients, setPatients] = useState<PatientRecord[]>([]);
  const [members, setMembers] = useState<DepartmentMember[]>([]);
  const [siteConfig, setSiteConfig] = useState<SiteConfigOverride | null>(null);
  const [publicHub, setPublicHub] = useState<PublicInfoHubData | null>(null);
  const [activeInfoTab, setActiveInfoTab] = useState<PublicInfoTab>('news');
  const [activePatientId, setActivePatientId] = useState<string>('pat-101');
  const [sseConnected, setSseConnected] = useState(false);
  const [lastGestureLabel, setLastGestureLabel] = useState<string>('');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [supervisorToken, setSupervisorToken] = useState<string | null>(() => {
    clearLegacySupervisorStorage();
    return null;
  });
  const [activeSupervisor, setActiveSupervisor] = useState<string | null>(null);
  const [supervisorTab, setSupervisorTab] = useState<DashboardTab>('rekap_realtime');
  const lastSiteConfigTsRef = useRef<number>(0);
  const lastPublicHubTsRef = useRef<number>(0);
  const lastMembersSyncTsRef = useRef<number>(0);
  const lastLocalSiteConfigEditRef = useRef<number>(0);
  const lastLocalPublicHubEditRef = useRef<number>(0);
  const lastLocalMembersEditRef = useRef<number>(0);
  const hasCloudRosterRef = useRef<boolean>(false);
  const hasCloudSiteConfigRef = useRef<boolean>(false);
  const hasCloudPublicHubRef = useRef<boolean>(false);

  const t = TRANSLATIONS[language];

  useEffect(() => {
    document.documentElement.dir = t.dir;
    document.documentElement.lang = language;
  }, [language, t.dir]);

  useEffect(() => {
    setGlobalHapticMode(hapticMode);
  }, [hapticMode]);

  const applySiteConfigIfFresher = useCallback(
    (cfg: SiteConfigOverride, tsOverride?: number, fromCloud = false) => {
      const incomingTs =
        tsOverride ?? (cfg.updatedAt ? Date.parse(cfg.updatedAt) || Date.now() : Date.now());
      if (fromCloud) {
        if (
          lastLocalSiteConfigEditRef.current > 0 &&
          incomingTs < lastLocalSiteConfigEditRef.current - 2000
        ) {
          return;
        }
        hasCloudSiteConfigRef.current = true;
      } else if (hasCloudSiteConfigRef.current && !tsOverride) {
        return;
      }
      if (fromCloud || incomingTs >= lastSiteConfigTsRef.current) {
        lastSiteConfigTsRef.current = Math.max(lastSiteConfigTsRef.current, incomingTs);
        setSiteConfig(cfg);
      }
    },
    []
  );

  const applyPublicHubIfFresher = useCallback(
    (hub: PublicInfoHubData, tsOverride?: number, fromCloud = false) => {
      const incomingTs =
        tsOverride ?? (hub.updatedAt ? Date.parse(hub.updatedAt) || Date.now() : Date.now());
      if (fromCloud) {
        if (
          lastLocalPublicHubEditRef.current > 0 &&
          incomingTs < lastLocalPublicHubEditRef.current - 2000
        ) {
          return;
        }
        hasCloudPublicHubRef.current = true;
      } else if (hasCloudPublicHubRef.current && !tsOverride) {
        return;
      }
      if (fromCloud || incomingTs >= lastPublicHubTsRef.current) {
        lastPublicHubTsRef.current = Math.max(lastPublicHubTsRef.current, incomingTs);
        setPublicHub(hub);
      }
    },
    []
  );

  const applyMembersIfFresher = useCallback(
    (list: DepartmentMember[], tsOverride?: number, fromCloud = false) => {
      const incomingTs = tsOverride ?? Date.now();
      if (fromCloud) {
        if (
          lastLocalMembersEditRef.current > 0 &&
          incomingTs < lastLocalMembersEditRef.current - 2000
        ) {
          return;
        }
        hasCloudRosterRef.current = true;
      } else if (hasCloudRosterRef.current && !tsOverride) {
        return;
      }
      if (fromCloud || incomingTs >= lastMembersSyncTsRef.current) {
        lastMembersSyncTsRef.current = Math.max(lastMembersSyncTsRef.current, incomingTs);
        setMembers(list);
      }
    },
    []
  );

  // Initial load + Live Real-Time SSE + Firestore Cross-Deployment Sync
  useEffect(() => {
    let active = true;
    fetch('/api/records')
      .then((res) => res.json())
      .then((data) => {
        if (active && Array.isArray(data.patients)) {
          setPatients(data.patients);
          setSseConnected(true);
          if (data.patients[0]) {
            setActivePatientId((curr) => curr || data.patients[0].id);
          }
        }
      })
      .catch((err) => {
        console.error('Failed to fetch initial medical records:', err);
      });

    fetch('/api/members')
      .then((res) => res.json())
      .then((data) => {
        if (active && Array.isArray(data.members) && !hasCloudRosterRef.current) {
          applyMembersIfFresher(data.members, Date.now());
        }
      })
      .catch((err) => {
        console.error('Failed to fetch department members:', err);
      });

    fetch('/api/site-config')
      .then((res) => res.json())
      .then((data) => {
        if (active && data.siteConfig && !hasCloudSiteConfigRef.current) {
          applySiteConfigIfFresher(data.siteConfig);
        }
      })
      .catch(() => {});

    fetch('/api/public-hub')
      .then((res) => res.json())
      .then((data) => {
        if (active && data.publicHub && !hasCloudPublicHubRef.current) {
          applyPublicHubIfFresher(data.publicHub);
        }
      })
      .catch(() => {});

    const unsubCloud = subscribePublicCloudSync({
      onRosterSynced: ({ members: cloudMembers, meta }) => {
        if (!active || cloudMembers.length === 0) return;
        applyMembersIfFresher(cloudMembers, meta.updatedAtMs || Date.now(), true);
        setSseConnected(true);
      },
      onSiteConfigSynced: (cloudCfg, updatedAtMs) => {
        if (!active) return;
        applySiteConfigIfFresher(cloudCfg, updatedAtMs || Date.now(), true);
      },
      onPublicHubSynced: (cloudHub, updatedAtMs) => {
        if (!active) return;
        applyPublicHubIfFresher(cloudHub, updatedAtMs || Date.now(), true);
      },
      onError: (err) => {
        console.warn('Firestore public sync warning:', err.message);
      },
    });

    const eventSource = new EventSource('/api/records/stream');
    eventSource.onopen = () => {
      if (active) setSseConnected(true);
    };
    eventSource.onmessage = (event) => {
      try {
        const parsed = JSON.parse(event.data) as SyncEvent;
        const eventTs = parsed.timestamp ? Date.parse(parsed.timestamp) || 0 : 0;
        if (parsed.type === 'connected') {
          setSseConnected(true);
        }
        if (parsed.siteConfig && !hasCloudSiteConfigRef.current) {
          if (parsed.type !== 'connected' || lastSiteConfigTsRef.current === 0) {
            applySiteConfigIfFresher(parsed.siteConfig);
          }
        }
        if (parsed.publicHub && !hasCloudPublicHubRef.current) {
          if (parsed.type !== 'connected' || lastPublicHubTsRef.current === 0) {
            applyPublicHubIfFresher(parsed.publicHub);
          }
        }
        if (Array.isArray(parsed.members) && !hasCloudRosterRef.current) {
          if (parsed.type === 'members_updated') {
            applyMembersIfFresher(parsed.members, eventTs || Date.now());
          } else if (parsed.type === 'connected' && lastMembersSyncTsRef.current === 0) {
            applyMembersIfFresher(parsed.members, eventTs || Date.now());
          }
        }
        if (Array.isArray(parsed.patients)) {
          if (parsed.type !== 'connected' || parsed.patients.length > 0) {
            setPatients((prev) =>
              parsed.type === 'connected' && prev.length > parsed.patients!.length
                ? prev
                : parsed.patients!
            );
          }
        } else if (parsed.patient) {
          setPatients((prev) => {
            const exists = prev.some((p) => p.id === parsed.patient!.id);
            if (!exists) return [parsed.patient!, ...prev];
            return prev.map((p) => (p.id === parsed.patient!.id ? parsed.patient! : p));
          });
        }
      } catch {
        // Ignore malformed SSE packets
      }
    };
    eventSource.onerror = () => {
      if (!active) return;
      fetch('/api/records')
        .then((res) => (res.ok ? res.json() : Promise.reject(new Error('offline'))))
        .then((data) => {
          if (active) {
            setSseConnected(Array.isArray(data.patients));
          }
        })
        .catch(() => {
          if (active) setSseConnected(false);
        });
    };

    const handlePopState = () => {
      if (active) {
        setActiveSection(resolveSectionFromLocation());
      }
    };
    window.addEventListener('popstate', handlePopState);

    return () => {
      active = false;
      unsubCloud();
      eventSource.close();
      window.removeEventListener('popstate', handlePopState);
    };
  }, [applyMembersIfFresher, applyPublicHubIfFresher, applySiteConfigIfFresher]);

  const navigateTo = useCallback((section: NavSection) => {
    triggerHaptic('tap');
    setActiveSection(section);
    setMobileMenuOpen(false);
    if (typeof window !== 'undefined') {
      const targetPath = SECTION_PATHS[section] ?? '/beranda';
      if (window.location.pathname !== targetPath || window.location.hash) {
        window.history.pushState(null, '', targetPath);
      }
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const openInfoSection = useCallback(
    (tab: PublicInfoTab) => {
      setActiveInfoTab(tab);
      navigateTo('info');
    },
    [navigateTo]
  );

  const handleSupervisorAuthSuccess = useCallback((token: string, supervisorName: string) => {
    setSupervisorToken(token);
    setActiveSupervisor(supervisorName.trim() || 'Kepala Rumah Sakit');
  }, []);

  const handleSupervisorSessionExpired = useCallback(() => {
    setSupervisorToken(null);
    setActiveSupervisor(null);
  }, []);

  const handleChangeSupervisorTab = useCallback((tab: DashboardTab) => {
    setSupervisorTab(tab);
  }, []);

  const handleLogoutSupervisor = useCallback(async () => {
    const tokenToRevoke = supervisorToken;
    setSupervisorToken(null);
    setActiveSupervisor(null);
    setSupervisorTab('rekap_realtime');
    clearLegacySupervisorStorage();
    if (tokenToRevoke) {
      try {
        await fetch('/api/supervisor/logout', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${tokenToRevoke}`,
          },
        });
      } catch {
        // Ignore network errors during logout cleanup
      }
    }
    navigateTo('home');
  }, [navigateTo, supervisorToken]);

  // Global touch-swipe navigation between main portal views
  const swipeStartRef = useRef<{ x: number; y: number; time: number } | null>(null);
  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('canvas, input, textarea, select')) return;
    const touch = e.touches[0];
    swipeStartRef.current = { x: touch.clientX, y: touch.clientY, time: Date.now() };
  };

  const handleTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    if (!swipeStartRef.current || activeSection === 'supervisor') return;
    const touch = e.changedTouches[0];
    const dx = touch.clientX - swipeStartRef.current.x;
    const dy = touch.clientY - swipeStartRef.current.y;
    const elapsed = Date.now() - swipeStartRef.current.time;
    swipeStartRef.current = null;

    if (elapsed < 350 && Math.abs(dx) > 90 && Math.abs(dy) < 48) {
      const idx = NAV_ORDER.indexOf(activeSection);
      if (idx === -1) return;
      const nextIdx =
        dx < 0 ? Math.min(NAV_ORDER.length - 1, idx + 1) : Math.max(0, idx - 1);
      if (nextIdx !== idx) {
        triggerHaptic('gesture');
        setLastGestureLabel(dx < 0 ? 'Swipe Next' : 'Swipe Prev');
        navigateTo(NAV_ORDER[nextIdx]);
      }
    }
  };

  const handlePatientCreated = useCallback((patient: PatientRecord) => {
    setPatients((prev) => {
      if (prev.some((p) => p.id === patient.id)) return prev;
      return [patient, ...prev];
    });
  }, []);

  const handlePatientUpdated = useCallback((patient: PatientRecord) => {
    setPatients((prev) => prev.map((p) => (p.id === patient.id ? patient : p)));
  }, []);

  const handleDiagnosisSynced = useCallback(
    (patient: PatientRecord, _diagnosis: DiagnosisRecord) => {
      setPatients((prev) => {
        const exists = prev.some((p) => p.id === patient.id);
        return exists
          ? prev.map((p) => (p.id === patient.id ? patient : p))
          : [patient, ...prev];
      });
    },
    []
  );

  const handleSupervisorSiteConfigSynced = useCallback(
    (cfg: SiteConfigOverride) => {
      const now = Date.now();
      lastLocalSiteConfigEditRef.current = now;
      applySiteConfigIfFresher(cfg, now);
    },
    [applySiteConfigIfFresher]
  );

  const handleSupervisorMembersSynced = useCallback(
    (list: DepartmentMember[]) => {
      const now = Date.now();
      lastLocalMembersEditRef.current = now;
      applyMembersIfFresher(list, now);
    },
    [applyMembersIfFresher]
  );

  const handleSupervisorPublicHubSynced = useCallback(
    (hub: PublicInfoHubData) => {
      const now = Date.now();
      lastLocalPublicHubEditRef.current = now;
      applyPublicHubIfFresher(hub, now);
    },
    [applyPublicHubIfFresher]
  );


  // Apply supervisor live-edited site info for Indonesian default or custom announcements
  const effectiveBrand =
    language === 'id' && siteConfig?.departmentName ? siteConfig.departmentName : t.brandName;
  const effectiveHeroTitle =
    language === 'id' && siteConfig?.heroTitle ? siteConfig.heroTitle : t.hero.title;
  const effectiveHeroTagline =
    language === 'id' && siteConfig?.heroTagline ? siteConfig.heroTagline : t.hero.tagline;
  const effectiveHeroMission =
    language === 'id' && siteConfig?.heroMission ? siteConfig.heroMission : t.hero.mission;
  const effectivePortalHeading =
    language === 'id' && siteConfig?.portalHeading ? siteConfig.portalHeading : t.portal.heading;

  const hasLiveAnnouncement =
    Boolean(siteConfig?.announcementTitle?.trim()) || Boolean(siteConfig?.announcementBody?.trim());

  return (
    <div
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
      className="min-h-screen flex flex-col bg-slate-50 text-slate-900"
    >
      {/* Strict 3-Zone Top Navigation Bar */}
      <header className="sticky top-0 z-40 bg-[#0B1F3A] text-white border-b border-slate-800/80">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Single-line Brand Wordmark */}
          <button
            type="button"
            onClick={() => navigateTo('home')}
            className="text-base sm:text-lg font-display font-semibold tracking-tight text-white whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 rounded"
          >
            {effectiveBrand}
          </button>

          {/* Zone 2: concise single-line text nav links */}
          <nav className="hidden md:flex items-center gap-4 lg:gap-5 text-[13px] lg:text-sm font-medium text-slate-300">
            {NAV_ORDER.map((section) => {
              const active = activeSection === section;
              return (
                <button
                  key={section}
                  type="button"
                  onClick={() => navigateTo(section)}
                  className={`py-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer border-b-2 ${
                    active
                      ? 'text-white border-amber-400'
                      : 'text-slate-300 border-transparent hover:text-white'
                  }`}
                >
                  {t.nav[section]}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: 1 primary action (+ mobile menu trigger on small viewports) */}
          <div className="flex items-center gap-3 shrink-0">
            <HapticButton
              haptic="confirm"
              onClick={() => navigateTo('hologram')}
              className="px-4 py-2 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-semibold whitespace-nowrap shrink-0 inline-flex items-center gap-1.5"
            >
              <ScanLine className="w-3.5 h-3.5" />
              <span>{t.nav.ctaScan}</span>
            </HapticButton>

            <HapticButton
              haptic="tap"
              aria-label="Toggle navigation menu"
              onClick={() => setMobileMenuOpen((o) => !o)}
              className="md:hidden p-2 rounded-lg text-slate-200 hover:bg-white/10"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </HapticButton>
          </div>
        </div>

        {/* Mobile Nav Drawer */}
        {mobileMenuOpen && (
          <div className="md:hidden border-t border-slate-800 bg-[#0B1F3A] px-4 py-3 flex flex-col gap-1">
            {NAV_ORDER.map((section) => (
              <HapticButton
                key={section}
                haptic="tap"
                onClick={() => navigateTo(section)}
                className={`w-full text-start px-3 py-2.5 rounded-lg text-sm font-medium ${
                  activeSection === section
                    ? 'bg-white/10 text-amber-300'
                    : 'text-slate-300 hover:bg-white/5'
                }`}
              >
                {t.nav[section]}
              </HapticButton>
            ))}
          </div>
        )}
      </header>

      {/* Workspace Utility Strip: Sync Status, Supervisor Login Button, Haptics Mode, Multilingual Selector */}
      <div className="bg-white border-b border-slate-200">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs">
          {/* Live SSE Telemetry Connection Status */}
          <div className="flex flex-wrap items-center gap-4">
            <div className="inline-flex items-center gap-2 font-medium text-slate-700">
              <span
                aria-hidden="true"
                className={`w-2 h-2 rounded-full ${
                  sseConnected ? 'bg-emerald-500' : 'bg-amber-500'
                }`}
              />
              <span>{sseConnected ? t.toolbar.syncLive : t.toolbar.syncReconnecting}</span>
            </div>

            {siteConfig && siteConfig.alertStatus !== 'NORMAL' && (
              <div className="inline-flex items-center gap-1.5 font-semibold text-amber-700">
                <AlertTriangle className="w-3.5 h-3.5" />
                <span>STATUS: {siteConfig.alertStatus}</span>
              </div>
            )}

            {lastGestureLabel && (
              <div className="hidden sm:inline-flex items-center gap-1.5 text-slate-500 font-mono">
                <Hand className="w-3.5 h-3.5 text-cyan-600" />
                <span>
                  {t.toolbar.lastGesture}: {lastGestureLabel}
                </span>
              </div>
            )}
          </div>

          {/* Language & Haptic Mode */}
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-1.5">
              <Vibrate className="w-3.5 h-3.5 text-slate-500" />
              <select
                aria-label={t.toolbar.hapticLabel}
                value={hapticMode}
                onChange={(e) => {
                  const next = e.target.value as HapticMode;
                  setGlobalHapticMode(next);
                  setHapticMode(next);
                  triggerHaptic('confirm');
                }}
                className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 focus:border-cyan-600 focus:outline-none"
              >
                <option value="full">{t.toolbar.hapticFull}</option>
                <option value="vibrate">{t.toolbar.hapticVibrate}</option>
                <option value="silent">{t.toolbar.hapticSilent}</option>
              </select>
            </div>

            <div className="flex items-center gap-1.5">
              <Globe className="w-3.5 h-3.5 text-slate-500" />
              <select
                aria-label={t.toolbar.languageLabel}
                value={language}
                onChange={(e) => {
                  triggerHaptic('confirm');
                  setLanguage(e.target.value as LanguageCode);
                }}
                className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-800 focus:border-cyan-600 focus:outline-none"
              >
                {LANGUAGES.map((lang) => (
                  <option key={lang.code} value={lang.code}>
                    {lang.native}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>
      </div>

      {/* Main Content Views */}
      <main className="flex-1">
        {activeSection === 'home' && (
          <>
            {/* Institutional Hero Banner featuring Futuristic Medical Department & EMS Paramedic Crest */}
            <section className="relative overflow-hidden bg-[#071426] text-white">
              <img
                src="/src/assets/images/hero_medical_citadel_1796109916463.jpg"
                alt="Futuristic Medical Department Citadel"
                referrerPolicy="no-referrer"
                className="absolute inset-0 w-full h-full object-cover opacity-55"
              />
              <div
                aria-hidden="true"
                className="absolute inset-0 bg-gradient-to-b from-[#071426]/80 via-[#071426]/60 to-[#071426]/90"
              />

              <div className="relative z-10 mx-auto max-w-4xl px-4 sm:px-6 py-14 sm:py-18 flex flex-col items-center text-center">
                <div className="w-36 h-36 sm:w-44 sm:h-44 mb-5 flex items-center justify-center">
                  <img
                    src="/assets/aistudio/logo_medis-removebg-preview_5233b44d.png"
                    alt="Futuristic Medical Department EMS Paramedic Emblem"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-contain drop-shadow-[0_14px_28px_rgba(0,0,0,0.7)]"
                  />
                </div>

                <h1 className="text-3xl sm:text-4xl lg:text-5xl font-display font-bold tracking-tight text-white [text-wrap:balance]">
                  {effectiveHeroTitle}
                </h1>
                <div className="mt-4 h-0.5 w-16 bg-amber-400" />
                <p className="mt-4 text-sm sm:text-base text-slate-200 max-w-2xl">
                  {effectiveHeroTagline}
                </p>

                <div className="mt-6 max-w-2xl rounded-lg border border-cyan-300/30 bg-[#0B1F3A]/85 backdrop-blur-sm px-6 py-4">
                  <p className="text-sm sm:text-base italic text-slate-100 leading-relaxed">
                    {effectiveHeroMission}
                  </p>
                </div>

                <div className="mt-8 flex flex-wrap items-center justify-center gap-3.5">
                  <HapticButton
                    haptic="scan"
                    onClick={() => {
                      const el = document.getElementById('hologram-suite');
                      if (el) el.scrollIntoView({ behavior: 'smooth' });
                      else navigateTo('hologram');
                    }}
                    className="px-5 py-3 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-sm font-semibold shadow-lg whitespace-nowrap inline-flex items-center gap-2"
                  >
                    <ScanLine className="w-4 h-4" />
                    <span>{t.hero.launchHologram}</span>
                  </HapticButton>

                  <HapticButton
                    haptic="confirm"
                    onClick={() => navigateTo('members')}
                    className="px-5 py-3 rounded-lg border border-amber-300/50 bg-[#0B1F3A]/75 hover:bg-white/15 text-amber-200 text-sm font-medium whitespace-nowrap inline-flex items-center gap-2"
                  >
                    <Users className="w-4 h-4" />
                    <span>{t.hero.viewMembers}</span>
                  </HapticButton>

                  <HapticButton
                    haptic="tap"
                    onClick={() => navigateTo('records')}
                    className="px-5 py-3 rounded-lg border border-white/30 bg-white/10 hover:bg-white/20 text-white text-sm font-medium whitespace-nowrap inline-flex items-center gap-2"
                  >
                    <FileText className="w-4 h-4" />
                    <span>{t.hero.openRecords}</span>
                  </HapticButton>
                </div>
              </div>
            </section>

            {/* Live Operational Overview Strip (Real-Time Data) */}
            <section className="bg-white border-b border-slate-200">
              <div className="mx-auto max-w-6xl px-4 sm:px-6 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
                <button
                  type="button"
                  onClick={() => navigateTo('members')}
                  className="text-start py-4 sm:px-5 first:sm:pl-0 hover:bg-slate-50/70 transition-colors cursor-pointer"
                >
                  <div className="text-[11px] font-mono text-slate-500">
                    PERSONEL MEDIS &amp; EMS
                  </div>
                  <div className="mt-1 flex items-baseline gap-2">
                    <span className="text-xl font-bold font-mono text-[#0B1F3A] tabular-nums">
                      {members.length}
                    </span>
                    <span className="text-xs text-emerald-700 font-medium">
                      {members.filter((m) => m.status.toLowerCase().includes('duty')).length} On Duty
                    </span>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => navigateTo('records')}
                  className="text-start py-4 sm:px-5 hover:bg-slate-50/70 transition-colors cursor-pointer"
                >
                  <div className="text-[11px] font-mono text-slate-500">
                    REKAM MEDIS &amp; TRIASE
                  </div>
                  <div className="mt-1 flex items-baseline gap-2">
                    <span className="text-xl font-bold font-mono text-[#0B1F3A] tabular-nums">
                      {patients.length}
                    </span>
                    <span className="text-xs text-cyan-700 font-medium">
                      Pasien Tersinkron
                    </span>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => openInfoSection('recruitment')}
                  className="text-start py-4 sm:px-5 hover:bg-slate-50/70 transition-colors cursor-pointer"
                >
                  <div className="text-[11px] font-mono text-slate-500">
                    OPEN RECRUITMENT SAMD
                  </div>
                  <div className="mt-1 flex items-baseline gap-2">
                    <span className="text-xl font-bold font-mono text-[#0B1F3A]">
                      {publicHub?.recruitment.status ?? 'DIBUKA'}
                    </span>
                    <span className="text-xs text-amber-700 font-medium tabular-nums">
                      {publicHub?.recruitment.positions.filter((p) => p.status === 'Buka').length ?? 0} Formasi
                    </span>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    const el = document.getElementById('hologram-suite');
                    if (el) el.scrollIntoView({ behavior: 'smooth' });
                    else navigateTo('hologram');
                  }}
                  className="text-start py-4 sm:px-5 last:sm:pr-0 hover:bg-slate-50/70 transition-colors cursor-pointer"
                >
                  <div className="text-[11px] font-mono text-slate-500">
                    STATUS SIAGA &amp; SCAN AI
                  </div>
                  <div className="mt-1 flex items-baseline gap-2">
                    <span
                      className={`text-xl font-bold font-mono ${
                        siteConfig?.alertStatus === 'DARURAT'
                          ? 'text-rose-700'
                          : siteConfig?.alertStatus === 'SIAGA'
                            ? 'text-amber-700'
                            : 'text-emerald-700'
                      }`}
                    >
                      {siteConfig?.alertStatus ?? 'NORMAL'}
                    </span>
                    <span className="text-xs text-cyan-700 font-medium">
                      Kepala → Kaki · 24/7 →
                    </span>
                  </div>
                </button>
              </div>
            </section>

            {/* Live Supervisor Announcement Banner (controlled from Dashboard Atasan) */}
            {hasLiveAnnouncement && (
              <div className="mx-auto max-w-6xl px-4 sm:px-6 pt-8">
                <div
                  className={`rounded-xl border p-4 sm:p-5 flex items-start gap-3 ${
                    siteConfig?.alertStatus === 'DARURAT'
                      ? 'border-rose-200 bg-rose-50 text-rose-900'
                      : 'border-amber-200 bg-amber-50 text-amber-950'
                  }`}
                >
                  <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" />
                  <div>
                    {siteConfig?.announcementTitle && (
                      <div className="text-sm font-semibold">{siteConfig.announcementTitle}</div>
                    )}
                    {siteConfig?.announcementBody && (
                      <p className="text-sm mt-1 leading-relaxed">{siteConfig.announcementBody}</p>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* Portal Layanan Medis Grid */}
            <section className="mx-auto max-w-6xl px-4 sm:px-6 py-14">
              <div className="text-center max-w-2xl mx-auto">
                <h2 className="text-2xl sm:text-3xl font-semibold text-slate-900">
                  {effectivePortalHeading}
                </h2>
                <div className="mt-3 mx-auto h-0.5 w-12 bg-amber-500" />
                <p className="mt-3 text-sm text-slate-600">{t.portal.subheading}</p>
              </div>

              <div className="mt-10 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
                {t.portal.cards.map((card) => (
                  <div
                    key={card.id}
                    className="rounded-xl border border-slate-200 bg-white p-6 flex flex-col justify-between gap-5 hover:border-cyan-600/60 transition-colors"
                  >
                    <div>
                      <h3 className="text-base font-semibold text-[#0B1F3A]">{card.title}</h3>
                      <p className="text-sm text-slate-600 mt-2 leading-relaxed">{card.desc}</p>
                    </div>
                    <div>
                      <HapticButton
                        haptic="tap"
                        onClick={() => navigateTo(card.id)}
                        className="text-sm font-semibold text-cyan-700 hover:text-cyan-900 px-2 py-1 -mx-2 rounded"
                      >
                        {card.action} →
                      </HapticButton>
                    </div>
                  </div>
                ))}
              </div>
            </section>

            {/* Informasi Terkini, Open Recruitment, Tarif & Kontak Darurat */}
            <PublicHomeShowcase
              publicHub={publicHub}
              onOpenInfoTab={openInfoSection}
              onLaunchHologram={() => {
                const el = document.getElementById('hologram-suite');
                if (el) el.scrollIntoView({ behavior: 'smooth' });
                else navigateTo('hologram');
              }}
              onOpenProtocols={() => navigateTo('protocols')}
              onOpenRules={() => navigateTo('rules')}
            />

            {/* Immediate Interactive Hologram & AI Diagnostic Suite on Home */}
            <div className="border-t border-slate-200 bg-slate-100/60">
              <HologramDiagnosticSuite
                patients={patients}
                activePatientId={activePatientId}
                onSelectPatient={setActivePatientId}
                activeLanguage={language}
                t={t}
                cameraGestureEnabled={cameraGestureEnabled}
                onToggleCameraGesture={() => setCameraGestureEnabled((c) => !c)}
                onGestureNotice={setLastGestureLabel}
                onDiagnosisSynced={handleDiagnosisSynced}
              />
            </div>
          </>
        )}

        {activeSection === 'hologram' && (
          <HologramDiagnosticSuite
            patients={patients}
            activePatientId={activePatientId}
            onSelectPatient={setActivePatientId}
            activeLanguage={language}
            t={t}
            cameraGestureEnabled={cameraGestureEnabled}
            onToggleCameraGesture={() => setCameraGestureEnabled((c) => !c)}
            onGestureNotice={setLastGestureLabel}
            onDiagnosisSynced={handleDiagnosisSynced}
          />
        )}

        {activeSection === 'records' && (
          <MedicalRecordsSyncPanel
            patients={patients}
            activePatientId={activePatientId}
            onSelectPatient={setActivePatientId}
            activeLanguage={language}
            t={t}
            onPatientUpdated={handlePatientUpdated}
          />
        )}

        {activeSection === 'members' && (
          <MemberRosterView
            members={members}
            t={t}
          />
        )}

        {activeSection === 'info' && (
          <PublicInfoHubView
            publicHub={publicHub}
            activeTab={activeInfoTab}
            onSelectTab={setActiveInfoTab}
            onOpenRules={() => navigateTo('rules')}
          />
        )}

        {activeSection === 'rules' && (
          <CitizenRulesView
            onOpenFees={() => openInfoSection('fees')}
            onOpenContacts={() => openInfoSection('contacts')}
          />
        )}

        {activeSection === 'protocols' && (
          <>
            <InstitutionalProtocolsView t={t} />
            <div className="border-t border-slate-200 bg-slate-100/50">
              <ServiceScheduleView t={t} members={members} />
            </div>
          </>
        )}

        {activeSection === 'schedule' && <ServiceScheduleView t={t} members={members} />}

        {activeSection === 'supervisor' && (
          <SupervisorDashboard
            authToken={supervisorToken}
            activeSupervisor={activeSupervisor}
            onAuthSuccess={handleSupervisorAuthSuccess}
            onSessionExpired={handleSupervisorSessionExpired}
            activeTab={supervisorTab}
            onChangeTab={handleChangeSupervisorTab}
            onExitToMain={() => navigateTo('home')}
            onLogout={handleLogoutSupervisor}
            onSiteConfigSynced={handleSupervisorSiteConfigSynced}
            onMembersSynced={handleSupervisorMembersSynced}
            onPatientCreated={handlePatientCreated}
            onPatientsSynced={setPatients}
            onPublicHubSynced={handleSupervisorPublicHubSynced}
          />
        )}
      </main>

      {/* Clean Institutional Footer */}
      <footer className="bg-[#0B1F3A] text-slate-300 border-t border-slate-800">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 py-6 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => navigateTo('supervisor')}
              aria-label="Status Sistem"
              className="p-0.5 rounded text-cyan-400 hover:text-cyan-300 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-cyan-400 cursor-pointer transition-colors"
            >
              <Activity className="w-4 h-4 shrink-0" />
            </button>
            <span>{t.footer.copyright}</span>
          </div>
          <div className="flex items-center gap-4 text-slate-400">
            <span>{t.footer.accessibilityNote}</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
