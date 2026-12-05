import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Cloud,
  CloudOff,
  Download,
  Edit3,
  Eye,
  EyeOff,
  FileSpreadsheet,
  KeyRound,
  Lock,
  LogOut,
  Plus,
  Printer,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  UserPlus,
  Users,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import type {
  ActivityLogEntry,
  AttendanceRecord,
  AttendanceStatus,
  CsvBatchRecord,
  DepartmentMember,
  DutyRecord,
  EmergencyContactItem,
  MedicalNewsItem,
  MedicalRegulationItem,
  MemberRankTier,
  PatientRecord,
  PublicInfoHubData,
  RecruitmentApplication,
  RecruitmentPosition,
  ServiceFeeItem,
  SiteConfigOverride,
  SupervisorAccountPublic,
} from '../types/medical';
import { HapticButton } from './HapticButton';
import { triggerHaptic } from '../utils/haptics';
import {
  calculateSalaryTaxBreakdown,
  detectCsvTarget,
  parseDepartmentCsv,
  parsePatientsCsv,
  resolveMemberSalaryBreakdown,
  SALARY_PAYOUT_CYCLE_WEEKS,
  SALARY_TAX_THRESHOLD,
  type ParsedCsvImportResult,
} from '../utils/samdCsvParser';
import {
  checkCloudAdminAccess,
  clearActivityLogsInFirestore,
  deleteActivityLogInFirestore,
  ensureCloudInitialSeed,
  getResolvedCloudUserEmail,
  publishPublicHubToFirestore,
  publishRosterToFirestore,
  publishSiteConfigToFirestore,
  rollbackBatchInFirestore,
  signInCloudSyncWithGoogle,
  signOutCloudSync,
  subscribeAdminCloudSync,
  subscribeFirebaseAuth,
  subscribePublicCloudSync,
  type CloudAdminAccessResult,
  type CloudPublicMeta,
} from '../firebase';

interface SupervisorDashboardProps {
  authToken: string | null;
  activeSupervisor: string | null;
  onAuthSuccess: (token: string, supervisorName: string) => void;
  onSessionExpired: () => void;
  activeTab: DashboardTab;
  onChangeTab: (tab: DashboardTab) => void;
  onExitToMain: () => void;
  onLogout: () => void;
  onSiteConfigSynced: (config: SiteConfigOverride) => void;
  onMembersSynced: (members: DepartmentMember[]) => void;
  onPatientCreated?: (patient: PatientRecord) => void;
  onPatientsSynced?: (patients: PatientRecord[]) => void;
  onPublicHubSynced?: (hub: PublicInfoHubData) => void;
}

export type DashboardTab =
  | 'rekap_realtime'
  | 'duty_manual'
  | 'anggota_manual'
  | 'upload_csv'
  | 'laporan_bulanan'
  | 'pengajuan_izin'
  | 'konten_publik'
  | 'akun_atasan'
  | 'log_aktivitas';

function csvSafeCell(value: string | number): string {
  const raw = String(value ?? '');
  const neutralized = /^[=+\-@]/.test(raw) ? `'${raw}` : raw;
  return `"${neutralized.replace(/"/g, '""')}"`;
}

function formatRupiah(value: number): string {
  const rounded = Math.round(value || 0);
  if (rounded < 0) return `-Rp${Math.abs(rounded).toLocaleString('id-ID')}`;
  return `Rp${rounded.toLocaleString('id-ID')}`;
}

function getEffectiveDutyCount(m: DepartmentMember): number {
  const fromDaily = m.dailyAttendance
    ? Object.values(m.dailyAttendance).filter((v) => v === '✅').length
    : 0;
  return Math.max(m.dutyCount ?? 0, fromDaily);
}

function getEffectiveIzinCount(m: DepartmentMember): number {
  const fromDaily = m.dailyAttendance
    ? Object.values(m.dailyAttendance).filter((v) => v === '📝').length
    : 0;
  return Math.max(m.cutiCount ?? 0, fromDaily);
}

function getEffectiveAlpaCount(m: DepartmentMember): number {
  const fromDaily = m.dailyAttendance
    ? Object.values(m.dailyAttendance).filter((v) => v === '❌').length
    : 0;
  return Math.max(m.absenCount ?? 0, fromDaily);
}

function extractBadgeNumber(badgeId: string): number {
  const m = badgeId.match(/(\d+)/);
  return m ? Number(m[1]) : 0;
}

const DIVISION_OPTIONS = [
  'Pimpinan Medis',
  'Kepala Ruangan',
  'Dokter & Spesialis',
  'Keperawatan',
  'Administrasi Medis',
  'Anggota Import',
  'EMS Tactical Response',
];

const SHIFT_OPTIONS = ['Shift Pagi', 'Shift Siang', 'Shift Malam', 'Shift Siaga'];

const SUPERVISOR_RANKS = [
  'Kepala Rumah Sakit',
  'Wakil Kepala Rumah Sakit',
  'Konsultan Medis Utama',
  'Kepala Ruangan',
];

export const SupervisorDashboard: React.FC<SupervisorDashboardProps> = ({
  authToken,
  activeSupervisor,
  onAuthSuccess,
  onSessionExpired,
  activeTab,
  onChangeTab,
  onExitToMain,
  onLogout,
  onSiteConfigSynced,
  onMembersSynced,
  onPatientCreated,
  onPatientsSynced,
  onPublicHubSynced,
}) => {
  const supervisorName = activeSupervisor ?? 'Kepala Rumah Sakit';
  const setActiveTab = onChangeTab;
  const [authStatusLoading, setAuthStatusLoading] = useState<boolean>(true);
  const [authNeedsSetup, setAuthNeedsSetup] = useState<boolean>(false);
  const [accessCodeInput, setAccessCodeInput] = useState<string>('');
  const [setupConfirmCode, setSetupConfirmCode] = useState<string>('');
  const [showAccessCode, setShowAccessCode] = useState<boolean>(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authSubmitting, setAuthSubmitting] = useState<boolean>(false);
  const [loadingOverview, setLoadingOverview] = useState<boolean>(false);
  const [members, setMembers] = useState<DepartmentMember[]>([]);
  const [patients, setPatients] = useState<PatientRecord[]>([]);
  const [attendance, setAttendance] = useState<AttendanceRecord[]>([]);
  const [duties, setDuties] = useState<DutyRecord[]>([]);
  const [siteConfig, setSiteConfig] = useState<SiteConfigOverride | null>(null);
  const [publicHub, setPublicHub] = useState<PublicInfoHubData | null>(null);
  const [recruitmentApplications, setRecruitmentApplications] = useState<RecruitmentApplication[]>([]);
  const [activityLogs, setActivityLogs] = useState<ActivityLogEntry[]>([]);
  const [supervisorAccounts, setSupervisorAccounts] = useState<SupervisorAccountPublic[]>([]);
  const [csvBatches, setCsvBatches] = useState<CsvBatchRecord[]>([]);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [dataError, setDataError] = useState<string | null>(null);

  // Firebase Cross-Deployment Cloud Sync (AI Studio <-> Vercel)
  const [cloudUser, setCloudUser] = useState<User | null>(null);
  const [cloudAdminAccess, setCloudAdminAccess] = useState<CloudAdminAccessResult>({
    isAdmin: false,
    isBootstrapped: false,
    resolvedEmail: '',
    missingVerifiedEmailClaim: false,
  });
  const [cloudSyncBusy, setCloudSyncBusy] = useState(false);
  const [cloudMeta, setCloudMeta] = useState<CloudPublicMeta | null>(null);
  const hasCloudRosterRef = useRef(false);
  const hasCloudSiteConfigRef = useRef(false);
  const hasCloudPublicHubRef = useRef(false);
  const hasCloudBatchesRef = useRef(false);
  const hasCloudLogsRef = useRef(false);
  const cloudSeedAttemptedRef = useRef(false);
  const membersRef = useRef<DepartmentMember[]>([]);
  const attendanceRef = useRef<AttendanceRecord[]>([]);
  const dutiesRef = useRef<DutyRecord[]>([]);
  const siteConfigRef = useRef<SiteConfigOverride | null>(null);
  const publicHubRef = useRef<PublicInfoHubData | null>(null);

  useEffect(() => {
    membersRef.current = members;
  }, [members]);
  useEffect(() => {
    attendanceRef.current = attendance;
  }, [attendance]);
  useEffect(() => {
    dutiesRef.current = duties;
  }, [duties]);
  useEffect(() => {
    siteConfigRef.current = siteConfig;
  }, [siteConfig]);
  useEffect(() => {
    publicHubRef.current = publicHub;
  }, [publicHub]);

  // Rekap Real-Time Controls
  const [rekapScope, setRekapScope] = useState<'latest_csv' | 'all_history'>('latest_csv');
  const [chartGranularity, setChartGranularity] = useState<'Harian' | 'Mingguan' | 'Bulanan'>('Mingguan');

  // Daftarkan Pasien Baru (Exclusive to Portal Atasan)
  const [showAdmitPatientForm, setShowAdmitPatientForm] = useState(false);
  const [patientName, setPatientName] = useState('');
  const [patientAge, setPatientAge] = useState('34');
  const [patientGender, setPatientGender] = useState<'F' | 'M' | 'X'>('F');
  const [patientBlood, setPatientBlood] = useState('O+');
  const [patientWard, setPatientWard] = useState('AI Triage Suite B1');
  const [patientAllergies, setPatientAllergies] = useState('');
  const [patientNotes, setPatientNotes] = useState('');
  const [admittingPatient, setAdmittingPatient] = useState(false);

  // Duty Manual Form (Matching Screenshot)
  const [selectedDutyMemberId, setSelectedDutyMemberId] = useState<string>('');
  const [dutyBadgeCode, setDutyBadgeCode] = useState<string>('SAMD-149');
  const [dutyMemberName, setDutyMemberName] = useState<string>('');
  const [dutyDivision, setDutyDivision] = useState<string>('Pimpinan Medis');
  const [dutyDate, setDutyDate] = useState<string>(() => new Date().toISOString().slice(0, 10));
  const [dutyShift, setDutyShift] = useState<string>('Shift Pagi');
  const [dutyTask, setDutyTask] = useState<string>('');
  const [dutyCheckIn, setDutyCheckIn] = useState<string>('08:00');
  const [dutyCheckOut, setDutyCheckOut] = useState<string>('16:00');
  const [dutyStatus, setDutyStatus] = useState<AttendanceStatus>('HADIR');
  const [dutyNotes, setDutyNotes] = useState<string>('');
  const [dutyFilter, setDutyFilter] = useState<'ALL' | 'ACTIVE' | 'COMPLETED'>('ALL');
  const [dutyQuery, setDutyQuery] = useState('');
  const [editingDuty, setEditingDuty] = useState<{
    id: string;
    sector: string;
    shift: string;
    durationHours: number;
    patientsHandled: number;
    dutyState: 'ACTIVE' | 'COMPLETED';
    summary: string;
  } | null>(null);
  const [confirmDeleteDutyId, setConfirmDeleteDutyId] = useState<string | null>(null);
  const [savingDutyId, setSavingDutyId] = useState<string | null>(null);

  // Anggota Manual Form + Search Filter + Edit/Delete
  const [newMemberName, setNewMemberName] = useState('');
  const [newMemberRank, setNewMemberRank] = useState('Perawat Umum');
  const [newMemberTier, setNewMemberTier] = useState<MemberRankTier>('paramedic');
  const [newMemberDivision, setNewMemberDivision] = useState('Keperawatan');
  const [newMemberGajiAwal, setNewMemberGajiAwal] = useState('');
  const [newMemberReqGaji, setNewMemberReqGaji] = useState(true);
  const [memberSearchQuery, setMemberSearchQuery] = useState('');
  const [editingMember, setEditingMember] = useState<{
    id: string;
    name: string;
    badgeId: string;
    rank: string;
    rankTier: MemberRankTier;
    division: string;
    status: string;
    reqGaji: boolean;
    gajiAwalNum: number;
    bonusNum: number;
    potonganNum: number;
  } | null>(null);
  const [confirmDeleteMemberId, setConfirmDeleteMemberId] = useState<string | null>(null);
  const [savingMemberId, setSavingMemberId] = useState<string | null>(null);

  // Upload CSV State (Matching Screenshot)
  const [csvAutoSync, setCsvAutoSync] = useState(true);
  const [csvRawText, setCsvRawText] = useState('');
  const [csvFileName, setCsvFileName] = useState('Apsensi_SAMD_Mingguan.csv');
  const [csvSheetStartDate, setCsvSheetStartDate] = useState('2026-11-29');
  const [csvPeriodLabel, setCsvPeriodLabel] = useState('29 Nov - 05 Des');
  const [csvTarget, setCsvTarget] = useState<'members' | 'patients'>('members');
  const [csvImportMode, setCsvImportMode] = useState<'replace' | 'merge'>('replace');
  const [csvMemberPreview, setCsvMemberPreview] = useState<ParsedCsvImportResult | null>(null);
  const [csvPatientPreview, setCsvPatientPreview] = useState<PatientRecord[] | null>(null);
  const [lastCsvImportSummary, setLastCsvImportSummary] = useState<{
    fileName: string;
    periodLabel: string;
    summary: ParsedCsvImportResult['summary'];
  } | null>(null);
  const [csvUploading, setCsvUploading] = useState(false);

  // Laporan Bulanan State (Matching Screenshot)
  const [selectedMonth, setSelectedMonth] = useState<string>('ALL');
  const [monthlyQuery, setMonthlyQuery] = useState('');
  const [monthlyUnitFilter, setMonthlyUnitFilter] = useState('ALL');
  const [showQuickAttForm, setShowQuickAttForm] = useState(false);
  const [attMemberId, setAttMemberId] = useState('');
  const [attShift, setAttShift] = useState('Shift Pagi');
  const [attStatus, setAttStatus] = useState<AttendanceStatus>('HADIR');
  const [attNotes, setAttNotes] = useState('');

  // Pengajuan Izin / Cuti form + Edit/Delete
  const [izinMemberId, setIzinMemberId] = useState('');
  const [izinType, setIzinType] = useState<'IZIN' | 'CUTI'>('IZIN');
  const [izinDate, setIzinDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [izinNotes, setIzinNotes] = useState('');
  const [editingIzin, setEditingIzin] = useState<{
    id: string;
    status: AttendanceStatus;
    notes: string;
  } | null>(null);
  const [confirmDeleteIzinId, setConfirmDeleteIzinId] = useState<string | null>(null);
  const [savingIzinId, setSavingIzinId] = useState<string | null>(null);

  // Log Aktivitas actions
  const [savingLogId, setSavingLogId] = useState<string | null>(null);
  const [confirmClearLogs, setConfirmClearLogs] = useState(false);

  // Akun Atasan Management State (Kode Akses Terenkripsi)
  const [newAccName, setNewAccName] = useState('');
  const [newAccUsername, setNewAccUsername] = useState('');
  const [newAccRank, setNewAccRank] = useState('Kepala Ruangan');
  const [newAccCode, setNewAccCode] = useState('');
  const [editingAccId, setEditingAccId] = useState<string | null>(null);
  const [editAccName, setEditAccName] = useState('');
  const [editAccUsername, setEditAccUsername] = useState('');
  const [editAccRank, setEditAccRank] = useState('Kepala Ruangan');
  const [editAccStatus, setEditAccStatus] = useState<'Aktif' | 'Nonaktif'>('Aktif');
  const [editAccCode, setEditAccCode] = useState('');
  const [savingAccountId, setSavingAccountId] = useState<string | null>(null);
  const [confirmDeleteAccId, setConfirmDeleteAccId] = useState<string | null>(null);

  // Konten Publik CMS Form States (Berita, Rekrutmen, Tarif, Kontak, Regulasi)
  const [newsTitleInput, setNewsTitleInput] = useState('');
  const [newsCategoryInput, setNewsCategoryInput] =
    useState<MedicalNewsItem['category']>('Pengumuman');
  const [newsImageInput, setNewsImageInput] = useState('');
  const [newsSummaryInput, setNewsSummaryInput] = useState('');
  const [newsContentInput, setNewsContentInput] = useState('');

  const [posTitleInput, setPosTitleInput] = useState('');
  const [posDivisionInput, setPosDivisionInput] = useState('EMS Tactical Response');
  const [posRankInput, setPosRankInput] = useState('Paramedis / Trainee EMS');
  const [posQuotaInput, setPosQuotaInput] = useState('5');
  const [posReqInput, setPosReqInput] = useState('');

  const [feeCodeInput, setFeeCodeInput] = useState('MED-08');
  const [feeNameInput, setFeeNameInput] = useState('');
  const [feeCategoryInput, setFeeCategoryInput] = useState('Layanan Medis');
  const [feeDurationInput, setFeeDurationInput] = useState('20 menit');
  const [feePriceInput, setFeePriceInput] = useState('Rp250.000');
  const [feeCoverageInput, setFeeCoverageInput] = useState('');

  const [contactUnitInput, setContactUnitInput] = useState('');
  const [contactHotlineInput, setContactHotlineInput] = useState('');
  const [contactChannelInput, setContactChannelInput] = useState('');
  const [contactLocationInput, setContactLocationInput] = useState('');
  const [contactNoteInput, setContactNoteInput] = useState('');

  const [regCodeInput, setRegCodeInput] = useState('Pasal 05');
  const [regTitleInput, setRegTitleInput] = useState('');
  const [regDescInput, setRegDescInput] = useState('');

  // Inline Edit & Safe Delete States for Konten Publik
  const [savingHubAction, setSavingHubAction] = useState(false);
  const [confirmDeleteHubKey, setConfirmDeleteHubKey] = useState<string | null>(null);
  const [editingPos, setEditingPos] = useState<RecruitmentPosition | null>(null);
  const [editingNews, setEditingNews] = useState<MedicalNewsItem | null>(null);
  const [editingFee, setEditingFee] = useState<ServiceFeeItem | null>(null);
  const [editingContact, setEditingContact] = useState<EmergencyContactItem | null>(null);
  const [editingReg, setEditingReg] = useState<MedicalRegulationItem | null>(null);

  // Clear stale inline confirmation states when switching dashboard tabs
  useEffect(() => {
    setConfirmDeleteAccId(null);
    setConfirmDeleteHubKey(null);
    setConfirmDeleteDutyId(null);
    setConfirmDeleteMemberId(null);
    setConfirmDeleteIzinId(null);
    setConfirmClearLogs(false);
  }, [activeTab]);

  // Compute next SAMD code dynamically
  const nextSamdCode = useMemo(() => {
    let maxNum = 0;
    for (const m of members) {
      const n = extractBadgeNumber(m.badgeId);
      if (n > maxNum) maxNum = n;
    }
    return `SAMD-${String(maxNum + 1).padStart(3, '0')}`;
  }, [members]);

  useEffect(() => {
    if (!selectedDutyMemberId) {
      setDutyBadgeCode(nextSamdCode);
    }
  }, [nextSamdCode, selectedDutyMemberId]);

  const membersSortedNewestCode = useMemo(() => {
    return [...members].sort((a, b) => extractBadgeNumber(b.badgeId) - extractBadgeNumber(a.badgeId));
  }, [members]);

  const parseJsonSafe = useCallback(async (res: Response) => {
    const raw = await res.text();
    if (!raw) return {};
    try {
      return JSON.parse(raw);
    } catch {
      throw new Error(
        res.ok
          ? 'Respons server tidak berformat JSON yang valid.'
          : `Permintaan gagal (HTTP ${res.status}). Silakan coba lagi.`
      );
    }
  }, []);

  const supervisorFetch = useCallback(
    async (input: string, init: RequestInit = {}) => {
      const headers = new Headers(init.headers);
      if (authToken) {
        headers.set('Authorization', `Bearer ${authToken}`);
      }
      if (supervisorName) {
        headers.set('x-supervisor-actor', supervisorName);
      }
      const res = await fetch(input, { ...init, headers });
      if (res.status === 401) {
        setAuthError('Sesi Portal Atasan telah berakhir. Silakan masukkan kembali Kode Akses.');
        onSessionExpired();
      }
      return res;
    },
    [authToken, onSessionExpired, supervisorName]
  );

  useEffect(() => {
    if (authToken && activeSupervisor) return;
    let active = true;
    setAuthStatusLoading(true);
    setAuthError(null);
    fetch('/api/supervisor/auth/status')
      .then((res) => res.json())
      .then((data) => {
        if (active) {
          setAuthNeedsSetup(Boolean(data.needsSetup));
        }
      })
      .catch(() => {
        if (active) setAuthNeedsSetup(false);
      })
      .finally(() => {
        if (active) setAuthStatusLoading(false);
      });
    return () => {
      active = false;
    };
  }, [authToken, activeSupervisor]);

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanCode = accessCodeInput.trim();
    if (!cleanCode) {
      triggerHaptic('alert');
      setAuthError('Silakan masukkan kode akses terlebih dahulu.');
      return;
    }
    if (authNeedsSetup) {
      if (cleanCode.length < 4) {
        triggerHaptic('alert');
        setAuthError('Kode akses minimal harus 4 karakter.');
        return;
      }
      if (cleanCode !== setupConfirmCode.trim()) {
        triggerHaptic('alert');
        setAuthError('Konfirmasi kode akses tidak cocok.');
        return;
      }
    }

    setAuthSubmitting(true);
    setAuthError(null);
    try {
      const endpoint = authNeedsSetup
        ? '/api/supervisor/auth/bootstrap'
        : '/api/supervisor/login';
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ accessCode: cleanCode }),
      });
      const data = await res.json();
      if (!res.ok || !data.token) {
        throw new Error(data.error || 'Kode akses tidak valid.');
      }
      triggerHaptic('confirm');
      setAccessCodeInput('');
      setSetupConfirmCode('');
      setAuthError(null);
      setDataError(null);
      setAuthNeedsSetup(false);
      onAuthSuccess(data.token, data.supervisorName || 'Kepala Rumah Sakit');
    } catch (err) {
      triggerHaptic('alert');
      setAuthError(err instanceof Error ? err.message : 'Gagal memverifikasi kode akses.');
    } finally {
      setAuthSubmitting(false);
    }
  };

  const loadOverview = useCallback(async () => {
    if (!authToken || !activeSupervisor) {
      setLoadingOverview(false);
      return;
    }
    setLoadingOverview(true);
    setDataError(null);
    try {
      const res = await supervisorFetch('/api/supervisor/overview');
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Gagal memuat data dashboard.');
      }
      if (!hasCloudRosterRef.current) {
        setMembers(data.members ?? []);
        setAttendance(data.attendanceRecords ?? []);
        setDuties(data.dutyRecords ?? []);
      }
      setPatients(data.patients ?? []);
      if (!hasCloudSiteConfigRef.current) {
        setSiteConfig(data.siteConfig ?? null);
      }
      if (!hasCloudPublicHubRef.current) {
        setPublicHub(data.publicHub ?? null);
      }
      setRecruitmentApplications(data.recruitmentApplications ?? []);
      setActivityLogs((prev) => (prev.length > 0 ? prev : data.activityLogs ?? []));
      setSupervisorAccounts(data.supervisorAccounts ?? []);
      setCsvBatches((prev) => (prev.length > 0 ? prev : data.csvBatches ?? []));
      if (data.members?.[0]) {
        setAttMemberId((c) => c || data.members[0].id);
        setIzinMemberId((c) => c || data.members[0].id);
      }
    } catch (err) {
      setDataError(err instanceof Error ? err.message : 'Gagal memuat data atasan.');
    } finally {
      setLoadingOverview(false);
    }
  }, [activeSupervisor, authToken, supervisorFetch]);

  useEffect(() => {
    if (authToken && activeSupervisor) {
      loadOverview();
    }
  }, [activeSupervisor, authToken, loadOverview]);

  // Listen to Firebase Auth & Admin Eligibility for Cross-Deployment Cloud Sync
  useEffect(() => {
    let active = true;
    const unsub = subscribeFirebaseAuth(async (user) => {
      if (!active) return;
      setCloudUser(user);
      const access = await checkCloudAdminAccess(user);
      if (active) {
        setCloudAdminAccess(access);
      }
    });
    return () => {
      active = false;
      unsub();
    };
  }, []);

  const onMembersSyncedRef = useRef(onMembersSynced);
  const onPublicHubSyncedRef = useRef(onPublicHubSynced);
  const onSiteConfigSyncedRef = useRef(onSiteConfigSynced);
  const csvPeriodLabelRef = useRef(csvPeriodLabel);
  const lastLocalPublicHubSaveRef = useRef<number>(0);

  useEffect(() => {
    onMembersSyncedRef.current = onMembersSynced;
  }, [onMembersSynced]);
  useEffect(() => {
    onPublicHubSyncedRef.current = onPublicHubSynced;
  }, [onPublicHubSynced]);
  useEffect(() => {
    onSiteConfigSyncedRef.current = onSiteConfigSynced;
  }, [onSiteConfigSynced]);
  useEffect(() => {
    csvPeriodLabelRef.current = csvPeriodLabel;
  }, [csvPeriodLabel]);

  // Listen to Live Public Firestore Sync (keeps Dashboard & Upload SAMD synced between AI Studio & Vercel)
  useEffect(() => {
    let active = true;
    const unsub = subscribePublicCloudSync({
      onRosterSynced: ({ members: cloudMembers, attendanceRecords: cloudAtt, dutyRecords: cloudDuties, meta }) => {
        if (!active || cloudMembers.length === 0) return;
        hasCloudRosterRef.current = true;
        setCloudMeta(meta);
        setMembers(cloudMembers);
        setAttendance(cloudAtt);
        setDuties(cloudDuties);
        onMembersSyncedRef.current(cloudMembers);
        if (meta.lastSummary) {
          setLastCsvImportSummary({
            fileName: meta.lastFileName || 'Data Cloud SAMD',
            periodLabel: meta.lastPeriodLabel || csvPeriodLabelRef.current,
            summary: meta.lastSummary,
          });
        }
      },
      onSiteConfigSynced: (cfg) => {
        if (!active) return;
        hasCloudSiteConfigRef.current = true;
        setSiteConfig(cfg);
        onSiteConfigSyncedRef.current(cfg);
      },
      onPublicHubSynced: (hub, updatedAtMs) => {
        if (!active) return;
        if (
          lastLocalPublicHubSaveRef.current > 0 &&
          updatedAtMs < lastLocalPublicHubSaveRef.current - 2000
        ) {
          return;
        }
        hasCloudPublicHubRef.current = true;
        setPublicHub(hub);
        onPublicHubSyncedRef.current?.(hub);
      },
      onError: (err) => {
        console.warn('Cloud public sync warning:', err.message);
      },
    });
    return () => {
      active = false;
      unsub();
    };
  }, []);

  // Listen to Admin CSV Batches & Activity Logs in Firestore
  useEffect(() => {
    if (!cloudUser || !cloudAdminAccess.isAdmin || !authToken || !activeSupervisor) return;
    const unsub = subscribeAdminCloudSync(cloudUser, cloudAdminAccess.isBootstrapped, {
      onBatchesSynced: (batches) => {
        if (batches.length > 0 || hasCloudBatchesRef.current) {
          hasCloudBatchesRef.current = true;
          setCsvBatches(batches);
        }
      },
      onLogsSynced: (logs) => {
        if (logs.length > 0 || hasCloudLogsRef.current) {
          hasCloudLogsRef.current = true;
          setActivityLogs(logs);
        }
      },
      onError: (err) => {
        console.warn('Cloud admin sync warning:', err.message);
      },
    });
    return () => unsub();
  }, [activeSupervisor, authToken, cloudAdminAccess.isAdmin, cloudAdminAccess.isBootstrapped, cloudUser]);

  // Auto-seed Firestore once if empty when Cloud Admin is connected
  useEffect(() => {
    if (
      !cloudUser ||
      !cloudAdminAccess.isAdmin ||
      !authToken ||
      !activeSupervisor ||
      members.length === 0 ||
      cloudSeedAttemptedRef.current
    ) {
      return;
    }
    cloudSeedAttemptedRef.current = true;
    ensureCloudInitialSeed({
      members,
      attendanceRecords: attendance,
      dutyRecords: duties,
      siteConfig,
      publicHub,
      lastFileName: csvFileName,
      lastPeriodLabel: csvPeriodLabel,
      lastSummary: lastCsvImportSummary?.summary ?? null,
      actorName: supervisorName,
      latestBatch: csvBatches[0],
    }).catch((err) => {
      console.warn('Initial cloud seed skipped/failed:', err);
    });
  }, [
    activeSupervisor,
    attendance,
    authToken,
    cloudAdminAccess.isAdmin,
    cloudUser,
    csvBatches,
    csvFileName,
    csvPeriodLabel,
    duties,
    lastCsvImportSummary,
    members,
    publicHub,
    siteConfig,
    supervisorName,
  ]);

  const handleConnectCloudSync = async () => {
    setCloudSyncBusy(true);
    setDataError(null);
    try {
      const user = await signInCloudSyncWithGoogle();
      setCloudUser(user);
      const access = await checkCloudAdminAccess(user);
      setCloudAdminAccess(access);
      const emailLabel = access.resolvedEmail || getResolvedCloudUserEmail(user);
      if (!access.isAdmin) {
        triggerHaptic('alert');
        if (access.missingVerifiedEmailClaim) {
          setDataError(
            `Login Google${emailLabel ? ` (${emailLabel})` : ''} belum membawa klaim email_verified di Firebase Auth. Buka Firebase Console → Authentication → Settings → User account linking → pilih "Link accounts that use the same email" (Simpan), lalu hapus baris user yang Email-nya kosong (—) di Authentication → Users dan klik Hubungkan Cloud Sync lagi.`
          );
        } else {
          setDataError(
            `Akun Google ${emailLabel || '(tanpa email)'} belum memiliki izin Admin Cloud Sync. Gunakan akun admin terdaftar (bisma4qmal7@gmail.com / hpopporeno84g@gmail.com).`
          );
        }
        return;
      }
      cloudSeedAttemptedRef.current = false;
      triggerHaptic('sync');
      setStatusMessage(
        `Cloud Sync terhubung (${emailLabel || 'Admin'}). Setiap upload CSV & perubahan data kini otomatis sinkron antara AI Studio & Vercel.`
      );
    } catch (err) {
      triggerHaptic('alert');
      setDataError(err instanceof Error ? err.message : 'Gagal menghubungkan Google Cloud Sync.');
    } finally {
      setCloudSyncBusy(false);
    }
  };

  const handleDisconnectCloudSync = async () => {
    setCloudSyncBusy(true);
    try {
      await signOutCloudSync();
      setCloudUser(null);
      setCloudAdminAccess({
        isAdmin: false,
        isBootstrapped: false,
        resolvedEmail: '',
        missingVerifiedEmailClaim: false,
      });
      triggerHaptic('tap');
      setStatusMessage('Sesi Cloud Sync Google diputus.');
    } catch (err) {
      setDataError(err instanceof Error ? err.message : 'Gagal memutuskan Cloud Sync.');
    } finally {
      setCloudSyncBusy(false);
    }
  };

  const handlePushActiveRosterToCloud = async () => {
    if (!cloudUser || !cloudAdminAccess.isAdmin) {
      await handleConnectCloudSync();
      return;
    }
    setCloudSyncBusy(true);
    setDataError(null);
    try {
      await publishRosterToFirestore({
        members: membersRef.current,
        attendanceRecords: attendanceRef.current,
        dutyRecords: dutiesRef.current,
        lastFileName: lastCsvImportSummary?.fileName || csvFileName,
        lastPeriodLabel: lastCsvImportSummary?.periodLabel || csvPeriodLabel,
        lastSummary: lastCsvImportSummary?.summary ?? null,
        updatedBy: supervisorName,
        activityLog: {
          id: `log-sync-${Date.now()}`,
          timestamp: new Date().toISOString(),
          actor: supervisorName,
          action: 'Push Cloud Sync Manual',
          detail: `Menyinkronkan ${membersRef.current.length} anggota aktif ke Cloud (AI Studio ↔ Vercel).`,
        },
      });
      if (siteConfigRef.current) {
        await publishSiteConfigToFirestore(siteConfigRef.current, supervisorName);
      }
      if (publicHubRef.current) {
        await publishPublicHubToFirestore(publicHubRef.current, supervisorName);
      }
      triggerHaptic('sync');
      setStatusMessage(
        `Seluruh data aktif (${membersRef.current.length} anggota) berhasil disinkronkan ke Cloud (AI Studio ↔ Vercel).`
      );
    } catch (err) {
      triggerHaptic('alert');
      setDataError(err instanceof Error ? err.message : 'Gagal menyinkronkan data ke Cloud.');
    } finally {
      setCloudSyncBusy(false);
    }
  };

  // Comprehensive Real-Time Analytics (Powering Rekap Real-Time & Laporan Bulanan)
  const analytics = useMemo(() => {
    const totalMembers = members.length;
    const presentCount = attendance.filter((a) => a.status === 'HADIR').length;
    const lateCount = attendance.filter((a) => a.status === 'TERLAMBAT').length;
    const excusedCount = attendance.filter((a) => a.status === 'IZIN' || a.status === 'CUTI').length;
    const absentCount = attendance.filter((a) => a.status === 'ABSEN').length;
    const totalAttSessions = attendance.length;
    const attendanceRate = totalAttSessions
      ? Math.round(((presentCount + lateCount) / totalAttSessions) * 100)
      : 0;
    const attentionCount = absentCount + lateCount;
    const totalDutyHours = duties.reduce((acc, d) => acc + d.durationHours, 0);

    // Salary figures across Req Gaji & Eligible (Req Gaji + Min. 3 Hari Duty) members
    const reqGajiMembers = members.filter((m) => m.reqGaji);
    const reqGajiCount = reqGajiMembers.length;
    const belumReqGajiCount = Math.max(0, totalMembers - reqGajiCount);
    const reqGajiPct = totalMembers ? Math.round((reqGajiCount / totalMembers) * 100) : 0;

    const eligibleSalaryMembers = reqGajiMembers.filter((m) => getEffectiveDutyCount(m) >= 3);
    const eligibleSalaryCount = eligibleSalaryMembers.length;
    const eligibleSalaryPct = totalMembers
      ? Math.round((eligibleSalaryCount / totalMembers) * 100)
      : 0;
    const eligibleGajiAwal = eligibleSalaryMembers.reduce((sum, m) => sum + (m.gajiAwalNum ?? 0), 0);
    const eligiblePotongan = eligibleSalaryMembers.reduce((sum, m) => sum + (m.potonganNum ?? 0), 0);
    const eligibleBonus = eligibleSalaryMembers.reduce((sum, m) => sum + (m.bonusNum ?? 0), 0);
    const eligibleWeeklySalary = eligibleSalaryMembers.reduce(
      (sum, m) => sum + resolveMemberSalaryBreakdown(m).grossSalary,
      0
    );
    const eligibleTaxTotal = eligibleSalaryMembers.reduce(
      (sum, m) => sum + resolveMemberSalaryBreakdown(m).taxAmount,
      0
    );
    const eligibleNetWeeklySalary = eligibleSalaryMembers.reduce(
      (sum, m) => sum + resolveMemberSalaryBreakdown(m).netSalary,
      0
    );

    const gajiAwalTotal = reqGajiMembers.reduce((sum, m) => sum + (m.gajiAwalNum ?? 0), 0);
    const potonganTotal = reqGajiMembers.reduce((sum, m) => sum + (m.potonganNum ?? 0), 0);
    const bonusTotal = reqGajiMembers.reduce((sum, m) => sum + (m.bonusNum ?? 0), 0);
    const totalWeeklySalary = reqGajiMembers.reduce(
      (sum, m) => sum + resolveMemberSalaryBreakdown(m).grossSalary,
      0
    );
    const totalTaxReqGaji = reqGajiMembers.reduce(
      (sum, m) => sum + resolveMemberSalaryBreakdown(m).taxAmount,
      0
    );
    const totalNetWeeklySalary = reqGajiMembers.reduce(
      (sum, m) => sum + resolveMemberSalaryBreakdown(m).netSalary,
      0
    );
    const allMembersSalaryTotal = members.reduce(
      (sum, m) => sum + resolveMemberSalaryBreakdown(m).grossSalary,
      0
    );
    const allMembersTaxTotal = members.reduce(
      (sum, m) => sum + resolveMemberSalaryBreakdown(m).taxAmount,
      0
    );
    const allMembersNetSalaryTotal = members.reduce(
      (sum, m) => sum + resolveMemberSalaryBreakdown(m).netSalary,
      0
    );
    const taxableMemberCount = members.filter(
      (m) => resolveMemberSalaryBreakdown(m).isTaxable
    ).length;

    // Attendance & Hours per member map
    const memberStatsMap = new Map<
      string,
      {
        member: DepartmentMember;
        hadir: number;
        telat: number;
        izin: number;
        alpa: number;
        hours: number;
        rate: number;
      }
    >();

    for (const m of members) {
      const mAtt = attendance.filter((a) => a.memberId === m.id);
      const mDuty = duties.filter((d) => d.memberId === m.id);
      const hadir = Math.max(
        mAtt.filter((a) => a.status === 'HADIR').length,
        getEffectiveDutyCount(m)
      );
      const telat = mAtt.filter((a) => a.status === 'TERLAMBAT').length;
      const izin = Math.max(
        mAtt.filter((a) => a.status === 'IZIN' || a.status === 'CUTI').length,
        getEffectiveIzinCount(m)
      );
      const alpa = Math.max(
        mAtt.filter((a) => a.status === 'ABSEN').length,
        getEffectiveAlpaCount(m)
      );
      const denom = hadir + telat + izin + alpa;
      const rate = denom > 0 ? Math.round(((hadir + telat) / denom) * 100) : 0;
      const hours = mDuty.reduce((acc, d) => acc + d.durationHours, 0) || hadir * 8;
      memberStatsMap.set(m.id, { member: m, hadir, telat, izin, alpa, hours, rate });
    }

    const memberStats = Array.from(memberStatsMap.values());

    // Per Division / Unit breakdown
    const divisionMap = new Map<
      string,
      {
        division: string;
        count: number;
        hadir: number;
        totalSess: number;
        hours: number;
        salary: number;
        eligibleSalary: number;
      }
    >();
    for (const st of memberStats) {
      const div = st.member.division || 'Unit EMS';
      const curr = divisionMap.get(div) ?? {
        division: div,
        count: 0,
        hadir: 0,
        totalSess: 0,
        hours: 0,
        salary: 0,
        eligibleSalary: 0,
      };
      curr.count += 1;
      curr.hadir += st.hadir + st.telat;
      curr.totalSess += st.hadir + st.telat + st.izin + st.alpa;
      curr.hours += st.hours;
      if (st.member.reqGaji) {
        const memBreakdown = resolveMemberSalaryBreakdown(st.member);
        curr.salary += memBreakdown.netSalary;
        if (getEffectiveDutyCount(st.member) >= 3) {
          curr.eligibleSalary += memBreakdown.netSalary;
        }
      }
      divisionMap.set(div, curr);
    }

    const divisionBreakdown = Array.from(divisionMap.values())
      .map((d) => ({
        ...d,
        rate: d.totalSess > 0 ? Math.round((d.hadir / d.totalSess) * 100) : 0,
      }))
      .sort((a, b) => b.count - a.count);

    const salaryByDivision = [...divisionBreakdown]
      .filter((d) => d.salary > 0 || d.eligibleSalary > 0)
      .sort((a, b) => b.eligibleSalary - a.eligibleSalary || b.salary - a.salary)
      .slice(0, 6);

    const maxDivSalary = Math.max(
      1,
      ...salaryByDivision.map((s) => Math.max(s.eligibleSalary, s.salary))
    );

    // Top 5 most active
    const topActive = [...memberStats]
      .sort((a, b) => b.hadir - a.hadir || b.rate - a.rate)
      .slice(0, 5);

    // Top 5 highest Alpa + Izin
    const topAlpaIzin = [...memberStats]
      .filter((s) => s.alpa > 0 || s.izin > 0)
      .sort((a, b) => b.alpa - a.alpa || b.izin - a.izin)
      .slice(0, 5);

    // Evaluation warning list (>= 1 Alpa or < 75% attendance)
    const evaluationList = [...memberStats]
      .filter((s) => s.alpa >= 1 || (s.hadir + s.izin + s.alpa > 0 && s.rate < 75))
      .sort((a, b) => extractBadgeNumber(b.member.badgeId) - extractBadgeNumber(a.member.badgeId));

    // Daily buckets for Harian chart
    const dailyMap = new Map<
      string,
      { label: string; hadir: number; telat: number; izin: number; alpa: number; hours: number }
    >();
    for (const a of attendance) {
      const key = a.date;
      const curr = dailyMap.get(key) ?? {
        label: key.slice(5),
        hadir: 0,
        telat: 0,
        izin: 0,
        alpa: 0,
        hours: 0,
      };
      if (a.status === 'HADIR') {
        curr.hadir += 1;
        curr.hours += 8;
      } else if (a.status === 'TERLAMBAT') {
        curr.telat += 1;
        curr.hours += 8;
      } else if (a.status === 'IZIN' || a.status === 'CUTI') {
        curr.izin += 1;
      } else {
        curr.alpa += 1;
      }
      dailyMap.set(key, curr);
    }
    const dailySeries = Array.from(dailyMap.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([, v]) => v);

    return {
      totalMembers,
      totalAttSessions,
      presentCount,
      lateCount,
      excusedCount,
      absentCount,
      attendanceRate,
      attentionCount,
      totalDutyHours: Number(totalDutyHours.toFixed(1)),
      reqGajiCount,
      belumReqGajiCount,
      reqGajiPct,
      eligibleSalaryCount,
      eligibleSalaryPct,
      eligibleGajiAwal,
      eligiblePotongan,
      eligibleBonus,
      eligibleWeeklySalary,
      eligibleTaxTotal,
      eligibleNetWeeklySalary,
      gajiAwalTotal,
      potonganTotal,
      bonusTotal,
      totalWeeklySalary,
      totalTaxReqGaji,
      totalNetWeeklySalary,
      allMembersSalaryTotal,
      allMembersTaxTotal,
      allMembersNetSalaryTotal,
      taxableMemberCount,
      memberStats,
      divisionBreakdown,
      salaryByDivision,
      maxDivSalary,
      topActive,
      topAlpaIzin,
      evaluationList,
      dailySeries,
    };
  }, [attendance, duties, members]);

  // Available months for Laporan Bulanan
  const availableMonths = useMemo(() => {
    const set = new Set<string>();
    for (const a of attendance) {
      if (/^\d{4}-\d{2}/.test(a.date)) set.add(a.date.slice(0, 7));
    }
    return Array.from(set).sort().reverse();
  }, [attendance]);

  const monthlyFilteredStats = useMemo(() => {
    const q = monthlyQuery.trim().toLowerCase();
    const scopedAtt =
      selectedMonth === 'ALL'
        ? attendance
        : attendance.filter((a) => a.date.startsWith(selectedMonth));

    const rows = members
      .map((m) => {
        const mAtt = scopedAtt.filter((a) => a.memberId === m.id);
        const mDuty = duties.filter(
          (d) =>
            d.memberId === m.id &&
            (selectedMonth === 'ALL' || d.startedAt.startsWith(selectedMonth))
        );
        const hadir = mAtt.filter((a) => a.status === 'HADIR').length;
        const telat = mAtt.filter((a) => a.status === 'TERLAMBAT').length;
        const izin = mAtt.filter((a) => a.status === 'IZIN' || a.status === 'CUTI').length;
        const alpa = mAtt.filter((a) => a.status === 'ABSEN').length;
        const totalSess = hadir + telat + izin + alpa;
        const rate = totalSess > 0 ? Math.round(((hadir + telat) / totalSess) * 100) : 0;
        const totalHours = mDuty.reduce((acc, d) => acc + d.durationHours, 0) || hadir * 8;
        return {
          member: m,
          hadir,
          telat,
          izin,
          alpa,
          totalHours,
          rate,
        };
      })
      .filter((row) => {
        if (monthlyUnitFilter !== 'ALL' && row.member.division !== monthlyUnitFilter) return false;
        if (!q) return true;
        return (
          row.member.name.toLowerCase().includes(q) ||
          row.member.badgeId.toLowerCase().includes(q) ||
          row.member.rank.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => extractBadgeNumber(b.member.badgeId) - extractBadgeNumber(a.member.badgeId));

    const totalHadir = rows.reduce((s, r) => s + r.hadir, 0);
    const totalTelat = rows.reduce((s, r) => s + r.telat, 0);
    const totalIzin = rows.reduce((s, r) => s + r.izin, 0);
    const totalAlpa = rows.reduce((s, r) => s + r.alpa, 0);
    const totalDuty = totalHadir + totalTelat + totalIzin + totalAlpa;
    const avgRate = totalDuty > 0 ? Math.round(((totalHadir + totalTelat) / totalDuty) * 100) : 0;
    const totalJam = rows.reduce((s, r) => s + r.totalHours, 0);
    const totalReqGaji = rows
      .filter((r) => r.member.reqGaji)
      .reduce((s, r) => s + resolveMemberSalaryBreakdown(r.member).grossSalary, 0);
    const totalReqGajiNet = rows
      .filter((r) => r.member.reqGaji)
      .reduce((s, r) => s + resolveMemberSalaryBreakdown(r.member).netSalary, 0);
    const eligibleRows = rows.filter(
      (r) => r.member.reqGaji && Math.max(r.hadir, getEffectiveDutyCount(r.member)) >= 3
    );
    const totalEligibleGaji = eligibleRows.reduce(
      (s, r) => s + resolveMemberSalaryBreakdown(r.member).grossSalary,
      0
    );
    const totalEligibleTax = eligibleRows.reduce(
      (s, r) => s + resolveMemberSalaryBreakdown(r.member).taxAmount,
      0
    );
    const totalEligibleNetGaji = eligibleRows.reduce(
      (s, r) => s + resolveMemberSalaryBreakdown(r.member).netSalary,
      0
    );

    return {
      rows,
      totalDuty,
      avgRate,
      totalJam: Math.round(totalJam),
      totalReqGaji,
      totalReqGajiNet,
      eligibleCount: eligibleRows.length,
      totalEligibleGaji,
      totalEligibleTax,
      totalEligibleNetGaji,
    };
  }, [attendance, duties, members, monthlyQuery, monthlyUnitFilter, selectedMonth]);

  const excusedRequests = useMemo(() => {
    return attendance.filter((a) => a.status === 'IZIN' || a.status === 'CUTI');
  }, [attendance]);

  const filteredDuties = useMemo(() => {
    const q = dutyQuery.trim().toLowerCase();
    return duties.filter((d) => {
      if (dutyFilter !== 'ALL' && d.dutyState !== dutyFilter) return false;
      if (!q) return true;
      return (
        d.memberName.toLowerCase().includes(q) ||
        d.badgeId.toLowerCase().includes(q) ||
        d.rank.toLowerCase().includes(q) ||
        d.sector.toLowerCase().includes(q)
      );
    });
  }, [duties, dutyFilter, dutyQuery]);

  const filteredManualMembers = useMemo(() => {
    const q = memberSearchQuery.trim().toLowerCase();
    if (!q) return members.slice(0, 40);
    return members
      .filter(
        (m) =>
          m.name.toLowerCase().includes(q) ||
          m.badgeId.toLowerCase().includes(q) ||
          m.rank.toLowerCase().includes(q)
      )
      .slice(0, 50);
  }, [memberSearchQuery, members]);

  // Handlers
  const handleSelectDutyRegisteredMember = (memberId: string) => {
    setSelectedDutyMemberId(memberId);
    if (!memberId) {
      setDutyBadgeCode(nextSamdCode);
      setDutyMemberName('');
      return;
    }
    const found = members.find((m) => m.id === memberId);
    if (found) {
      setDutyBadgeCode(found.badgeId);
      setDutyMemberName(found.name);
      setDutyDivision(found.division || 'Pimpinan Medis');
    }
  };

  const handleUseNewCode = () => {
    triggerHaptic('tap');
    setSelectedDutyMemberId('');
    setDutyBadgeCode(nextSamdCode);
    setDutyMemberName('');
  };

  const handleSaveDutyManual = async (e: React.FormEvent) => {
    e.preventDefault();
    setDataError(null);
    setStatusMessage(null);
    try {
      const res = await supervisorFetch('/api/supervisor/duty', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          memberId: selectedDutyMemberId || undefined,
          badgeId: dutyBadgeCode.trim() || nextSamdCode,
          memberName: dutyMemberName.trim(),
          division: dutyDivision,
          date: dutyDate,
          shift: dutyShift,
          task: dutyTask.trim() || `Piket ${dutyDivision}`,
          checkIn: dutyCheckIn,
          checkOut: dutyCheckOut,
          status: dutyStatus,
          notes: dutyNotes.trim(),
          dutyState: 'COMPLETED',
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Gagal menyimpan catatan duty.');
      triggerHaptic('sync');
      const nextDuties = data.duty ? [data.duty, ...dutiesRef.current] : dutiesRef.current;
      const nextAtt = data.attendance ? [data.attendance, ...attendanceRef.current] : attendanceRef.current;
      const nextMembers = Array.isArray(data.members) ? data.members : membersRef.current;
      if (data.duty) setDuties(nextDuties);
      if (data.attendance) setAttendance(nextAtt);
      if (Array.isArray(data.members)) {
        setMembers(nextMembers);
        onMembersSynced(nextMembers);
      }
      if (Array.isArray(data.activityLogs)) setActivityLogs(data.activityLogs);
      if (cloudUser && cloudAdminAccess.isAdmin) {
        publishRosterToFirestore({
          members: nextMembers,
          attendanceRecords: nextAtt,
          dutyRecords: nextDuties,
          lastFileName: lastCsvImportSummary?.fileName || csvFileName,
          lastPeriodLabel: lastCsvImportSummary?.periodLabel || csvPeriodLabel,
          lastSummary: lastCsvImportSummary?.summary ?? null,
          updatedBy: supervisorName,
          activityLog: data.activityLogs?.[0],
        }).catch((e) => console.warn('Cloud duty sync warning:', e));
      }
      setDutyTask('');
      setDutyNotes('');
      setStatusMessage(
        `Catatan duty ${data.duty.badgeId} — ${data.duty.memberName} (${dutyStatus}) berhasil disimpan.`
      );
    } catch (err) {
      triggerHaptic('alert');
      setDataError(err instanceof Error ? err.message : 'Gagal menyimpan catatan duty.');
    }
  };

  const handleCompleteDuty = async (id: string) => {
    const existingDuty = dutiesRef.current.find((d) => d.id === id);
    setSavingDutyId(id);
    setDataError(null);
    try {
      const res = await supervisorFetch(`/api/supervisor/duty/${id}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          dutyState: 'COMPLETED',
          ...(existingDuty
            ? {
                memberId: existingDuty.memberId,
                badgeId: existingDuty.badgeId,
                memberName: existingDuty.memberName,
                rank: existingDuty.rank,
                sector: existingDuty.sector,
                shift: existingDuty.shift,
                startedAt: existingDuty.startedAt,
                durationHours: existingDuty.durationHours,
                patientsHandled: existingDuty.patientsHandled,
                summary: existingDuty.summary,
                notes: existingDuty.notes,
              }
            : {}),
        }),
      });
      const data = await parseJsonSafe(res);
      if (!res.ok) throw new Error(data.error || 'Gagal menyelesaikan duty.');
      triggerHaptic('confirm');
      const updatedDuty: DutyRecord =
        data.notInMemory && existingDuty
          ? { ...existingDuty, ...data.duty, dutyState: 'COMPLETED' }
          : data.duty;
      const nextDuties = dutiesRef.current.map((d) => (d.id === id ? updatedDuty : d));
      setDuties(nextDuties);
      if (Array.isArray(data.activityLogs)) setActivityLogs(data.activityLogs);
      if (cloudUser && cloudAdminAccess.isAdmin) {
        publishRosterToFirestore({
          members: membersRef.current,
          attendanceRecords: attendanceRef.current,
          dutyRecords: nextDuties,
          lastFileName: lastCsvImportSummary?.fileName || csvFileName,
          lastPeriodLabel: lastCsvImportSummary?.periodLabel || csvPeriodLabel,
          lastSummary: lastCsvImportSummary?.summary ?? null,
          updatedBy: supervisorName,
          activityLog: data.activityLogs?.[0],
        }).catch((e) => console.warn('Cloud complete duty sync warning:', e));
      }
      setStatusMessage(`Duty ${updatedDuty.memberName} ditandai Selesai.`);
    } catch (err) {
      triggerHaptic('alert');
      setDataError(err instanceof Error ? err.message : 'Gagal memperbarui duty.');
    } finally {
      setSavingDutyId(null);
    }
  };

  const handleSaveEditDuty = async () => {
    if (!editingDuty || !editingDuty.sector.trim()) {
      triggerHaptic('alert');
      setDataError('Sektor / tugas duty tidak boleh kosong.');
      return;
    }
    const existingDuty = dutiesRef.current.find((d) => d.id === editingDuty.id);
    setSavingDutyId(editingDuty.id);
    setDataError(null);
    setStatusMessage(null);
    try {
      const res = await supervisorFetch(`/api/supervisor/duty/${editingDuty.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...(existingDuty
            ? {
                memberId: existingDuty.memberId,
                badgeId: existingDuty.badgeId,
                memberName: existingDuty.memberName,
                rank: existingDuty.rank,
                startedAt: existingDuty.startedAt,
                endedAt: existingDuty.endedAt,
              }
            : {}),
          sector: editingDuty.sector.trim(),
          shift: editingDuty.shift.trim(),
          durationHours: Number(editingDuty.durationHours) || 1,
          patientsHandled: Number(editingDuty.patientsHandled) || 0,
          dutyState: editingDuty.dutyState,
          summary: editingDuty.summary.trim(),
          notes: editingDuty.summary.trim(),
        }),
      });
      const data = await parseJsonSafe(res);
      if (!res.ok) throw new Error(data.error || 'Gagal memperbarui catatan duty.');
      triggerHaptic('confirm');
      const updatedDuty: DutyRecord =
        data.notInMemory && existingDuty ? { ...existingDuty, ...data.duty } : data.duty;
      const nextDuties = dutiesRef.current.map((d) =>
        d.id === editingDuty.id ? updatedDuty : d
      );
      setDuties(nextDuties);
      if (Array.isArray(data.activityLogs)) setActivityLogs(data.activityLogs);
      if (cloudUser && cloudAdminAccess.isAdmin) {
        publishRosterToFirestore({
          members: membersRef.current,
          attendanceRecords: attendanceRef.current,
          dutyRecords: nextDuties,
          lastFileName: lastCsvImportSummary?.fileName || csvFileName,
          lastPeriodLabel: lastCsvImportSummary?.periodLabel || csvPeriodLabel,
          lastSummary: lastCsvImportSummary?.summary ?? null,
          updatedBy: supervisorName,
          activityLog: data.activityLogs?.[0],
        }).catch((e) => console.warn('Cloud edit duty sync warning:', e));
      }
      setEditingDuty(null);
      setStatusMessage(`Catatan duty ${updatedDuty.memberName} berhasil diperbarui.`);
    } catch (err) {
      triggerHaptic('alert');
      setDataError(err instanceof Error ? err.message : 'Gagal memperbarui catatan duty.');
    } finally {
      setSavingDutyId(null);
    }
  };

  const handleDeleteDuty = async (duty: DutyRecord) => {
    setSavingDutyId(duty.id);
    setDataError(null);
    setStatusMessage(null);
    try {
      const res = await supervisorFetch(`/api/supervisor/duty/${duty.id}`, {
        method: 'DELETE',
      });
      const data = await parseJsonSafe(res);
      if (!res.ok) throw new Error(data.error || 'Gagal menghapus catatan duty.');
      triggerHaptic('confirm');
      const nextDuties = dutiesRef.current.filter((d) => d.id !== duty.id);
      setDuties(nextDuties);
      if (Array.isArray(data.activityLogs)) setActivityLogs(data.activityLogs);
      if (cloudUser && cloudAdminAccess.isAdmin) {
        publishRosterToFirestore({
          members: membersRef.current,
          attendanceRecords: attendanceRef.current,
          dutyRecords: nextDuties,
          lastFileName: lastCsvImportSummary?.fileName || csvFileName,
          lastPeriodLabel: lastCsvImportSummary?.periodLabel || csvPeriodLabel,
          lastSummary: lastCsvImportSummary?.summary ?? null,
          updatedBy: supervisorName,
          activityLog: data.activityLogs?.[0],
        }).catch((e) => console.warn('Cloud delete duty sync warning:', e));
      }
      setConfirmDeleteDutyId(null);
      if (editingDuty?.id === duty.id) setEditingDuty(null);
      setStatusMessage(`Catatan duty ${duty.memberName} berhasil dihapus.`);
    } catch (err) {
      triggerHaptic('alert');
      setDataError(err instanceof Error ? err.message : 'Gagal menghapus catatan duty.');
    } finally {
      setSavingDutyId(null);
    }
  };

  const handleAdmitPatientSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!patientName.trim()) return;
    setAdmittingPatient(true);
    setDataError(null);
    setStatusMessage(null);
    try {
      const res = await supervisorFetch('/api/records', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          fullName: patientName.trim(),
          age: Number(patientAge) || 34,
          gender: patientGender,
          bloodType: patientBlood,
          preferredLanguage: 'id',
          ward: patientWard,
          allergies: patientAllergies
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean),
          clinicalNotes: patientNotes.trim() || undefined,
        }),
      });
      const data = await parseJsonSafe(res);
      if (!res.ok) throw new Error(data.error || 'Gagal mendaftarkan pasien.');
      triggerHaptic('sync');
      setPatients((prev) => [data.patient, ...prev]);
      if (Array.isArray(data.activityLogs)) setActivityLogs(data.activityLogs);
      onPatientCreated?.(data.patient);
      setShowAdmitPatientForm(false);
      setPatientName('');
      setPatientAllergies('');
      setPatientNotes('');
      setStatusMessage(
        `Pasien ${data.patient.fullName} (${data.patient.mrn}) berhasil didaftarkan dan disinkronkan ke Rekam Medis.`
      );
    } catch (err) {
      triggerHaptic('alert');
      setDataError(err instanceof Error ? err.message : 'Gagal mendaftarkan pasien baru.');
    } finally {
      setAdmittingPatient(false);
    }
  };

  const handleLogAttendance = async (e: React.FormEvent) => {
    e.preventDefault();
    setDataError(null);
    try {
      const res = await supervisorFetch('/api/supervisor/attendance', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          memberId: attMemberId,
          shift: attShift,
          status: attStatus,
          notes: attNotes,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Gagal mencatat absensi.');
      triggerHaptic('sync');
      const nextAtt = [data.attendance, ...attendanceRef.current];
      setAttendance(nextAtt);
      if (Array.isArray(data.activityLogs)) setActivityLogs(data.activityLogs);
      if (cloudUser && cloudAdminAccess.isAdmin) {
        publishRosterToFirestore({
          members: membersRef.current,
          attendanceRecords: nextAtt,
          dutyRecords: dutiesRef.current,
          lastFileName: lastCsvImportSummary?.fileName || csvFileName,
          lastPeriodLabel: lastCsvImportSummary?.periodLabel || csvPeriodLabel,
          lastSummary: lastCsvImportSummary?.summary ?? null,
          updatedBy: supervisorName,
          activityLog: data.activityLogs?.[0],
        }).catch((e) => console.warn('Cloud attendance sync warning:', e));
      }
      setAttNotes('');
      setStatusMessage('Laporan absensi berhasil dicatat.');
    } catch (err) {
      triggerHaptic('alert');
      setDataError(err instanceof Error ? err.message : 'Gagal menyimpan absensi.');
    }
  };

  const handleSubmitIzin = async (e: React.FormEvent) => {
    e.preventDefault();
    setDataError(null);
    try {
      const res = await supervisorFetch('/api/supervisor/attendance', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          memberId: izinMemberId,
          date: izinDate,
          shift: `Pengajuan ${izinType}`,
          checkIn: '—',
          checkOut: '—',
          status: izinType,
          notes: izinNotes.trim() || `Pengajuan ${izinType} disetujui atasan.`,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Gagal mencatat pengajuan izin.');
      triggerHaptic('sync');
      const nextAtt = [data.attendance, ...attendanceRef.current];
      setAttendance(nextAtt);
      if (Array.isArray(data.activityLogs)) setActivityLogs(data.activityLogs);
      if (cloudUser && cloudAdminAccess.isAdmin) {
        publishRosterToFirestore({
          members: membersRef.current,
          attendanceRecords: nextAtt,
          dutyRecords: dutiesRef.current,
          lastFileName: lastCsvImportSummary?.fileName || csvFileName,
          lastPeriodLabel: lastCsvImportSummary?.periodLabel || csvPeriodLabel,
          lastSummary: lastCsvImportSummary?.summary ?? null,
          updatedBy: supervisorName,
          activityLog: data.activityLogs?.[0],
        }).catch((e) => console.warn('Cloud izin sync warning:', e));
      }
      setIzinNotes('');
      setStatusMessage(`Pengajuan ${izinType} untuk ${data.attendance.memberName} tercatat.`);
    } catch (err) {
      triggerHaptic('alert');
      setDataError(err instanceof Error ? err.message : 'Gagal mencatat pengajuan izin.');
    }
  };

  const handleSaveEditIzin = async () => {
    if (!editingIzin) return;
    const existingAtt = attendanceRef.current.find((a) => a.id === editingIzin.id);
    setSavingIzinId(editingIzin.id);
    setDataError(null);
    setStatusMessage(null);
    try {
      const res = await supervisorFetch(`/api/supervisor/attendance/${editingIzin.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...(existingAtt
            ? {
                date: existingAtt.date,
                memberId: existingAtt.memberId,
                badgeId: existingAtt.badgeId,
                memberName: existingAtt.memberName,
                rank: existingAtt.rank,
                shift: existingAtt.shift,
                checkIn: existingAtt.checkIn,
                checkOut: existingAtt.checkOut,
              }
            : {}),
          status: editingIzin.status,
          notes: editingIzin.notes.trim(),
        }),
      });
      const data = await parseJsonSafe(res);
      if (!res.ok) throw new Error(data.error || 'Gagal memperbarui pengajuan izin.');
      triggerHaptic('confirm');
      const updatedAtt: AttendanceRecord =
        data.notInMemory && existingAtt
          ? { ...existingAtt, status: editingIzin.status, notes: editingIzin.notes.trim() }
          : data.attendance;
      const nextAtt = attendanceRef.current.map((a) =>
        a.id === editingIzin.id ? updatedAtt : a
      );
      setAttendance(nextAtt);
      let nextMembers = membersRef.current;
      if (!data.notInMemory && Array.isArray(data.members)) {
        nextMembers = data.members;
        setMembers(nextMembers);
        onMembersSynced(nextMembers);
      } else if (existingAtt && existingAtt.status !== editingIzin.status) {
        const deltaFor = (s: AttendanceStatus, d: number) => ({
          duty: s === 'HADIR' || s === 'TERLAMBAT' ? d : 0,
          izin: s === 'IZIN' || s === 'CUTI' ? d : 0,
          alpa: s === 'ABSEN' ? d : 0,
        });
        const minus = deltaFor(existingAtt.status, -1);
        const plus = deltaFor(editingIzin.status, 1);
        nextMembers = membersRef.current.map((m) =>
          m.id === existingAtt.memberId
            ? {
                ...m,
                dutyCount: Math.max(0, (m.dutyCount ?? 0) + minus.duty + plus.duty),
                cutiCount: Math.max(0, (m.cutiCount ?? 0) + minus.izin + plus.izin),
                absenCount: Math.max(0, (m.absenCount ?? 0) + minus.alpa + plus.alpa),
              }
            : m
        );
        setMembers(nextMembers);
        onMembersSynced(nextMembers);
      }
      if (Array.isArray(data.activityLogs)) setActivityLogs(data.activityLogs);
      if (cloudUser && cloudAdminAccess.isAdmin) {
        publishRosterToFirestore({
          members: nextMembers,
          attendanceRecords: nextAtt,
          dutyRecords: dutiesRef.current,
          lastFileName: lastCsvImportSummary?.fileName || csvFileName,
          lastPeriodLabel: lastCsvImportSummary?.periodLabel || csvPeriodLabel,
          lastSummary: lastCsvImportSummary?.summary ?? null,
          updatedBy: supervisorName,
          activityLog: data.activityLogs?.[0],
        }).catch((e) => console.warn('Cloud edit izin sync warning:', e));
      }
      setEditingIzin(null);
      setStatusMessage(
        `Status pengajuan ${updatedAtt.memberName} diperbarui menjadi ${updatedAtt.status}.`
      );
    } catch (err) {
      triggerHaptic('alert');
      setDataError(err instanceof Error ? err.message : 'Gagal memperbarui pengajuan izin.');
    } finally {
      setSavingIzinId(null);
    }
  };

  const handleDeleteIzin = async (record: AttendanceRecord) => {
    setSavingIzinId(record.id);
    setDataError(null);
    setStatusMessage(null);
    try {
      const res = await supervisorFetch(`/api/supervisor/attendance/${record.id}`, {
        method: 'DELETE',
      });
      const data = await parseJsonSafe(res);
      if (!res.ok) throw new Error(data.error || 'Gagal menghapus catatan izin.');
      triggerHaptic('confirm');
      const nextAtt = attendanceRef.current.filter((a) => a.id !== record.id);
      setAttendance(nextAtt);
      let nextMembers = membersRef.current;
      if (!data.notInMemory && Array.isArray(data.members)) {
        nextMembers = data.members;
        setMembers(nextMembers);
        onMembersSynced(nextMembers);
      } else {
        const isDuty = record.status === 'HADIR' || record.status === 'TERLAMBAT';
        const isIzin = record.status === 'IZIN' || record.status === 'CUTI';
        const isAlpa = record.status === 'ABSEN';
        nextMembers = membersRef.current.map((m) =>
          m.id === record.memberId
            ? {
                ...m,
                dutyCount: Math.max(0, (m.dutyCount ?? 0) - (isDuty ? 1 : 0)),
                cutiCount: Math.max(0, (m.cutiCount ?? 0) - (isIzin ? 1 : 0)),
                absenCount: Math.max(0, (m.absenCount ?? 0) - (isAlpa ? 1 : 0)),
              }
            : m
        );
        setMembers(nextMembers);
        onMembersSynced(nextMembers);
      }
      if (Array.isArray(data.activityLogs)) setActivityLogs(data.activityLogs);
      if (cloudUser && cloudAdminAccess.isAdmin) {
        publishRosterToFirestore({
          members: nextMembers,
          attendanceRecords: nextAtt,
          dutyRecords: dutiesRef.current,
          lastFileName: lastCsvImportSummary?.fileName || csvFileName,
          lastPeriodLabel: lastCsvImportSummary?.periodLabel || csvPeriodLabel,
          lastSummary: lastCsvImportSummary?.summary ?? null,
          updatedBy: supervisorName,
          activityLog: data.activityLogs?.[0],
        }).catch((e) => console.warn('Cloud delete izin sync warning:', e));
      }
      setConfirmDeleteIzinId(null);
      if (editingIzin?.id === record.id) setEditingIzin(null);
      setStatusMessage(`Catatan ${record.status} milik ${record.memberName} berhasil dihapus.`);
    } catch (err) {
      triggerHaptic('alert');
      setDataError(err instanceof Error ? err.message : 'Gagal menghapus catatan izin.');
    } finally {
      setSavingIzinId(null);
    }
  };

  const handleDeleteActivityLog = async (logId: string) => {
    setSavingLogId(logId);
    setDataError(null);
    try {
      const res = await supervisorFetch(`/api/supervisor/activity-logs/${logId}`, {
        method: 'DELETE',
      });
      const data = await parseJsonSafe(res);
      if (!res.ok && res.status !== 404) throw new Error(data.error || 'Gagal menghapus log.');
      triggerHaptic('confirm');
      if (cloudUser && cloudAdminAccess.isAdmin) {
        await deleteActivityLogInFirestore(logId).catch(() => {});
      }
      if (Array.isArray(data.activityLogs)) {
        setActivityLogs(data.activityLogs);
      } else {
        setActivityLogs((prev) => prev.filter((l) => l.id !== logId));
      }
    } catch (err) {
      triggerHaptic('alert');
      setDataError(err instanceof Error ? err.message : 'Gagal menghapus log aktivitas.');
    } finally {
      setSavingLogId(null);
    }
  };

  const handleClearActivityLogs = async () => {
    setSavingLogId('ALL');
    setDataError(null);
    try {
      const res = await supervisorFetch('/api/supervisor/activity-logs', {
        method: 'DELETE',
      });
      const data = await parseJsonSafe(res);
      if (!res.ok) throw new Error(data.error || 'Gagal membersihkan log.');
      triggerHaptic('confirm');
      if (cloudUser && cloudAdminAccess.isAdmin) {
        await clearActivityLogsInFirestore(cloudAdminAccess.isBootstrapped).catch(() => {});
      }
      setActivityLogs(Array.isArray(data.activityLogs) ? data.activityLogs : []);
      setConfirmClearLogs(false);
      setStatusMessage('Log aktivitas berhasil dibersihkan.');
    } catch (err) {
      triggerHaptic('alert');
      setDataError(err instanceof Error ? err.message : 'Gagal membersihkan log aktivitas.');
    } finally {
      setSavingLogId(null);
    }
  };

  const handleExportMonthlyCsv = () => {
    triggerHaptic('confirm');
    const headers = [
      'Kode',
      'Nama Anggota',
      'Pangkat',
      'Req Gaji',
      'Hadir',
      'Telat',
      'Izin',
      'Alpa',
      'Total Jam',
      'Rate (%)',
      'Gaji Bruto',
      'Pajak 15% (>=4 Jt)',
      'Gaji Bersih (3 Minggu)',
    ];
    const rows = monthlyFilteredStats.rows.map((r) => {
      const breakdown = resolveMemberSalaryBreakdown(r.member);
      return [
        csvSafeCell(r.member.badgeId),
        csvSafeCell(r.member.name),
        csvSafeCell(r.member.rank),
        csvSafeCell(r.member.reqGaji ? 'Sudah' : 'Belum'),
        csvSafeCell(r.hadir),
        csvSafeCell(r.telat),
        csvSafeCell(r.izin),
        csvSafeCell(r.alpa),
        csvSafeCell(`${r.totalHours} jam`),
        csvSafeCell(`${r.rate}%`),
        csvSafeCell(formatRupiah(breakdown.grossSalary)),
        csvSafeCell(formatRupiah(breakdown.taxAmount)),
        csvSafeCell(formatRupiah(breakdown.netSalary)),
      ];
    });
    const csv = [headers.join(','), ...rows.map((row) => row.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `rekap-bulanan-samd-${selectedMonth}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleAddManualMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newMemberName.trim() || !newMemberRank.trim()) return;
    setDataError(null);
    setStatusMessage(null);
    const gajiNum = Math.max(0, Math.round(Number(newMemberGajiAwal.replace(/[^\d]/g, '')) || 0));
    try {
      const res = await supervisorFetch('/api/members', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          badgeId: nextSamdCode,
          name: newMemberName.trim(),
          rank: newMemberRank.trim(),
          rankTier: newMemberTier,
          division: newMemberDivision.trim(),
          reqGaji: newMemberReqGaji,
          gajiAwalNum: gajiNum,
        }),
      });
      const data = await parseJsonSafe(res);
      if (!res.ok) throw new Error(data.error || 'Gagal menambahkan anggota.');
      triggerHaptic('sync');
      const nextMembers = Array.isArray(data.members) ? data.members : [data.member, ...membersRef.current];
      setMembers(nextMembers);
      if (Array.isArray(data.activityLogs)) setActivityLogs(data.activityLogs);
      onMembersSynced(nextMembers);
      if (cloudUser && cloudAdminAccess.isAdmin) {
        publishRosterToFirestore({
          members: nextMembers,
          attendanceRecords: attendanceRef.current,
          dutyRecords: dutiesRef.current,
          lastFileName: lastCsvImportSummary?.fileName || csvFileName,
          lastPeriodLabel: lastCsvImportSummary?.periodLabel || csvPeriodLabel,
          lastSummary: lastCsvImportSummary?.summary ?? null,
          updatedBy: supervisorName,
          activityLog: data.activityLogs?.[0],
        }).catch((e) => console.warn('Cloud add member sync warning:', e));
      }
      setNewMemberName('');
      setNewMemberGajiAwal('');
      setStatusMessage(`Anggota ${data.member.name} (${data.member.badgeId}) ditambahkan ke Struktur Anggota.`);
    } catch (err) {
      triggerHaptic('alert');
      setDataError(err instanceof Error ? err.message : 'Gagal menambahkan anggota.');
    }
  };

  const handleUpdateMemberStatus = async (memberId: string, nextStatus: string) => {
    const existingMember = membersRef.current.find((m) => m.id === memberId);
    setSavingMemberId(memberId);
    setDataError(null);
    try {
      const res = await supervisorFetch(`/api/supervisor/members/${memberId}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          ...(existingMember
            ? {
                name: existingMember.name,
                badgeId: existingMember.badgeId,
                rank: existingMember.rank,
                rankTier: existingMember.rankTier,
                division: existingMember.division,
                specialty: existingMember.specialty,
                reqGaji: existingMember.reqGaji,
                dutyCount: existingMember.dutyCount,
                cutiCount: existingMember.cutiCount,
                absenCount: existingMember.absenCount,
                gajiAwalNum: existingMember.gajiAwalNum,
                bonusNum: existingMember.bonusNum,
                potonganNum: existingMember.potonganNum,
              }
            : {}),
          status: nextStatus,
        }),
      });
      const data = await parseJsonSafe(res);
      if (!res.ok) throw new Error(data.error || 'Gagal mengubah status anggota.');
      triggerHaptic('confirm');
      const updatedMember: DepartmentMember =
        data.notInMemory && existingMember
          ? { ...existingMember, ...data.member, status: nextStatus }
          : data.member;
      const nextList =
        !data.notInMemory && Array.isArray(data.members)
          ? data.members
          : membersRef.current.map((m) => (m.id === memberId ? updatedMember : m));
      setMembers(nextList);
      if (Array.isArray(data.activityLogs)) setActivityLogs(data.activityLogs);
      onMembersSynced(nextList);
      if (cloudUser && cloudAdminAccess.isAdmin) {
        publishRosterToFirestore({
          members: nextList,
          attendanceRecords: attendanceRef.current,
          dutyRecords: dutiesRef.current,
          lastFileName: lastCsvImportSummary?.fileName || csvFileName,
          lastPeriodLabel: lastCsvImportSummary?.periodLabel || csvPeriodLabel,
          lastSummary: lastCsvImportSummary?.summary ?? null,
          updatedBy: supervisorName,
          activityLog: data.activityLogs?.[0],
        }).catch((e) => console.warn('Cloud status member sync warning:', e));
      }
      setStatusMessage(`Status ${updatedMember.name} diubah menjadi ${nextStatus}.`);
    } catch (err) {
      triggerHaptic('alert');
      setDataError(err instanceof Error ? err.message : 'Gagal memperbarui anggota.');
    } finally {
      setSavingMemberId(null);
    }
  };

  const handleSaveEditMember = async () => {
    if (!editingMember || !editingMember.name.trim() || !editingMember.rank.trim()) {
      triggerHaptic('alert');
      setDataError('Nama lengkap dan pangkat anggota wajib diisi.');
      return;
    }
    const existingMember = membersRef.current.find((m) => m.id === editingMember.id);
    setSavingMemberId(editingMember.id);
    setDataError(null);
    setStatusMessage(null);
    try {
      const res = await supervisorFetch(`/api/supervisor/members/${editingMember.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...(existingMember
            ? {
                specialty: existingMember.specialty,
                dutyCount: existingMember.dutyCount,
                cutiCount: existingMember.cutiCount,
                absenCount: existingMember.absenCount,
              }
            : {}),
          name: editingMember.name.trim(),
          badgeId: editingMember.badgeId.trim(),
          rank: editingMember.rank.trim(),
          rankTier: editingMember.rankTier,
          division: editingMember.division.trim(),
          status: editingMember.status,
          reqGaji: editingMember.reqGaji,
          gajiAwalNum: Number(editingMember.gajiAwalNum) || 0,
          bonusNum: Number(editingMember.bonusNum) || 0,
          potonganNum: Number(editingMember.potonganNum) || 0,
        }),
      });
      const data = await parseJsonSafe(res);
      if (!res.ok) throw new Error(data.error || 'Gagal memperbarui data anggota.');
      triggerHaptic('confirm');
      const updatedMember: DepartmentMember =
        data.notInMemory && existingMember
          ? { ...existingMember, ...data.member }
          : data.member;
      const nextList =
        !data.notInMemory && Array.isArray(data.members)
          ? data.members
          : membersRef.current.map((m) => (m.id === editingMember.id ? updatedMember : m));
      setMembers(nextList);
      if (Array.isArray(data.activityLogs)) setActivityLogs(data.activityLogs);
      onMembersSynced(nextList);
      if (cloudUser && cloudAdminAccess.isAdmin) {
        publishRosterToFirestore({
          members: nextList,
          attendanceRecords: attendanceRef.current,
          dutyRecords: dutiesRef.current,
          lastFileName: lastCsvImportSummary?.fileName || csvFileName,
          lastPeriodLabel: lastCsvImportSummary?.periodLabel || csvPeriodLabel,
          lastSummary: lastCsvImportSummary?.summary ?? null,
          updatedBy: supervisorName,
          activityLog: data.activityLogs?.[0],
        }).catch((e) => console.warn('Cloud edit member sync warning:', e));
      }
      setEditingMember(null);
      setStatusMessage(`Data anggota ${updatedMember.name} berhasil diperbarui.`);
    } catch (err) {
      triggerHaptic('alert');
      setDataError(err instanceof Error ? err.message : 'Gagal memperbarui data anggota.');
    } finally {
      setSavingMemberId(null);
    }
  };

  const handleDeleteMember = async (member: DepartmentMember) => {
    setSavingMemberId(member.id);
    setDataError(null);
    setStatusMessage(null);
    try {
      const res = await supervisorFetch(`/api/supervisor/members/${member.id}`, {
        method: 'DELETE',
      });
      const data = await parseJsonSafe(res);
      if (!res.ok) throw new Error(data.error || 'Gagal menghapus anggota.');
      triggerHaptic('confirm');
      const nextList =
        !data.notInMemory && Array.isArray(data.members)
          ? data.members
          : membersRef.current.filter((m) => m.id !== member.id);
      setMembers(nextList);
      if (Array.isArray(data.activityLogs)) setActivityLogs(data.activityLogs);
      onMembersSynced(nextList);
      if (cloudUser && cloudAdminAccess.isAdmin) {
        publishRosterToFirestore({
          members: nextList,
          attendanceRecords: attendanceRef.current,
          dutyRecords: dutiesRef.current,
          lastFileName: lastCsvImportSummary?.fileName || csvFileName,
          lastPeriodLabel: lastCsvImportSummary?.periodLabel || csvPeriodLabel,
          lastSummary: lastCsvImportSummary?.summary ?? null,
          updatedBy: supervisorName,
          activityLog: data.activityLogs?.[0],
        }).catch((e) => console.warn('Cloud delete member sync warning:', e));
      }
      setConfirmDeleteMemberId(null);
      if (editingMember?.id === member.id) setEditingMember(null);
      setStatusMessage(`Anggota ${member.name} (${member.badgeId}) dihapus dari Struktur Anggota.`);
    } catch (err) {
      triggerHaptic('alert');
      setDataError(err instanceof Error ? err.message : 'Gagal menghapus anggota.');
    } finally {
      setSavingMemberId(null);
    }
  };

  const publishCsvPayload = useCallback(
    async (
      rawText: string,
      target: 'members' | 'patients',
      fileNameLabel: string,
      periodLabel: string,
      sheetStart: string
    ) => {
      if (!rawText.trim()) return;
      setCsvUploading(true);
      setDataError(null);
      setStatusMessage(null);
      const prevMembersSnap = membersRef.current;
      const prevAttSnap = attendanceRef.current;
      const prevDutiesSnap = dutiesRef.current;
      try {
        if (target === 'patients') {
          const res = await supervisorFetch('/api/supervisor/patients/import-csv', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({ csvContent: rawText }),
          });
          const data = await res.json();
          if (!res.ok) throw new Error(data.error || 'Gagal mengimpor CSV pasien.');
          triggerHaptic('sync');
          setPatients(data.patients);
          if (Array.isArray(data.activityLogs)) setActivityLogs(data.activityLogs);
          onPatientsSynced?.(data.patients);
          setStatusMessage(
            `Berhasil mendaftarkan ${data.importedCount} pasien baru dari CSV (${fileNameLabel}).`
          );
        } else {
          const res = await supervisorFetch('/api/supervisor/members/import-csv', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              csvContent: rawText,
              mode: csvImportMode,
              fileName: fileNameLabel,
              periodLabel,
              sheetStartDate: sheetStart,
            }),
          });
          const data = await res.json();
          if (!res.ok) throw new Error(data.error || 'Gagal mengimpor CSV anggota.');
          triggerHaptic('sync');
          const nextMembers: DepartmentMember[] = data.members ?? [];
          const nextAtt: AttendanceRecord[] = Array.isArray(data.attendanceRecords)
            ? data.attendanceRecords
            : prevAttSnap;
          const nextDuties: DutyRecord[] = Array.isArray(data.dutyRecords)
            ? data.dutyRecords
            : prevDutiesSnap;
          setMembers(nextMembers);
          setAttendance(nextAtt);
          setDuties(nextDuties);
          if (Array.isArray(data.csvBatches)) setCsvBatches(data.csvBatches);
          if (Array.isArray(data.activityLogs)) setActivityLogs(data.activityLogs);
          onMembersSynced(nextMembers);
          if (data.summary) {
            setLastCsvImportSummary({
              fileName: fileNameLabel,
              periodLabel,
              summary: data.summary,
            });
          }

          let cloudSyncedOk = false;
          if (cloudUser && cloudAdminAccess.isAdmin) {
            const batchMeta: CsvBatchRecord = data.csvBatches?.[0] ?? {
              id: `batch-${Date.now()}`,
              fileName: fileNameLabel,
              periodLabel,
              sheetStartDate: sheetStart,
              rowCount: nextAtt.length || data.summary?.totalRows || nextMembers.length,
              uploadedBy: supervisorName,
              uploadedAt: new Date().toISOString(),
              mode: csvImportMode,
            };
            await publishRosterToFirestore({
              members: nextMembers,
              attendanceRecords: nextAtt,
              dutyRecords: nextDuties,
              lastFileName: fileNameLabel,
              lastPeriodLabel: periodLabel,
              lastSummary: data.summary ?? null,
              updatedBy: supervisorName,
              csvBatchMeta: batchMeta,
              prevSnapshot: {
                members: prevMembersSnap,
                attendanceRecords: prevAttSnap,
                dutyRecords: prevDutiesSnap,
              },
              activityLog: data.activityLogs?.[0] ?? {
                id: `log-csv-${Date.now()}`,
                timestamp: new Date().toISOString(),
                actor: supervisorName,
                action: 'Upload CSV Anggota',
                detail: `Impor ${data.summary?.totalRows ?? nextMembers.length} anggota (${fileNameLabel} · ${periodLabel}).`,
              },
            });
            cloudSyncedOk = true;
          }

          const eligibleNetSummary =
            data.summary?.eligibleNetSalaryTotal ??
            (nextMembers
              .filter((m) => m.reqGaji && getEffectiveDutyCount(m) >= 3)
              .reduce((sum, m) => sum + resolveMemberSalaryBreakdown(m).netSalary, 0) ||
              data.summary?.eligibleSalaryTotal ||
              0);
          setStatusMessage(
            `Berhasil menyinkronkan ${data.summary?.totalRows ?? nextMembers.length} anggota (${fileNameLabel}) · Gaji Bersih 3 Minggu (≥3 Duty): ${data.summary?.eligibleSalaryCount ?? 0} (${formatRupiah(eligibleNetSummary)})${cloudSyncedOk ? ' · Tersinkron ke Cloud (AI Studio ↔ Vercel).' : ' · Hubungkan Cloud Sync agar otomatis ikut ke Vercel.'}`
          );
        }
        setCsvMemberPreview(null);
        setCsvPatientPreview(null);
      } catch (err) {
        triggerHaptic('alert');
        setDataError(err instanceof Error ? err.message : 'Gagal mempublikasikan CSV.');
      } finally {
        setCsvUploading(false);
      }
    },
    [
      cloudAdminAccess.isAdmin,
      cloudUser,
      csvImportMode,
      onMembersSynced,
      onPatientsSynced,
      supervisorFetch,
      supervisorName,
    ]
  );

  const processCsvTextInput = async (text: string, incomingName?: string) => {
    setDataError(null);
    setStatusMessage(null);
    setCsvRawText(text);
    const effectiveFileName = incomingName || csvFileName || 'Tempel_SAMD.csv';
    if (incomingName) setCsvFileName(incomingName);
    if (!text.trim()) {
      setCsvMemberPreview(null);
      setCsvPatientPreview(null);
      return;
    }
    try {
      const detected = detectCsvTarget(text);
      setCsvTarget(detected);
      if (detected === 'patients') {
        const parsedPatients = parsePatientsCsv(text);
        setCsvPatientPreview(parsedPatients);
        setCsvMemberPreview(null);
        if (csvAutoSync) {
          await publishCsvPayload(text, 'patients', effectiveFileName, csvPeriodLabel, csvSheetStartDate);
        }
      } else {
        const parsedMembers = parseDepartmentCsv(text, { sheetStartDate: csvSheetStartDate });
        setCsvMemberPreview(parsedMembers);
        setCsvPatientPreview(null);
        if (csvAutoSync) {
          await publishCsvPayload(text, 'members', effectiveFileName, csvPeriodLabel, csvSheetStartDate);
        }
      }
      triggerHaptic('confirm');
    } catch (err) {
      triggerHaptic('alert');
      setCsvMemberPreview(null);
      setCsvPatientPreview(null);
      setDataError(err instanceof Error ? err.message : 'Format CSV belum dikenali.');
    }
  };

  const handleCsvFileSelected = async (file: File | undefined) => {
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      triggerHaptic('alert');
      setDataError('Ukuran file CSV maksimal 2 MB.');
      return;
    }
    const text = await file.text();
    await processCsvTextInput(text, file.name);
  };

  const handleRollbackBatch = async (batchId: string) => {
    setCsvUploading(true);
    setDataError(null);
    try {
      let cloudRestored: {
        members: DepartmentMember[];
        attendanceRecords: AttendanceRecord[];
        dutyRecords: DutyRecord[];
      } | null = null;
      if (cloudUser && cloudAdminAccess.isAdmin) {
        cloudRestored = await rollbackBatchInFirestore(batchId, supervisorName);
      }

      const res = await supervisorFetch(`/api/supervisor/csv-batches/${batchId}/rollback`, {
        method: 'POST',
      });
      const data = await res.json();
      if (!res.ok && !(cloudRestored && res.status === 404)) {
        throw new Error(data.error || 'Gagal melakukan rollback CSV.');
      }

      triggerHaptic('sync');
      const nextMembers = cloudRestored?.members ?? data.members ?? [];
      const nextAtt = cloudRestored?.attendanceRecords ?? data.attendanceRecords ?? [];
      const nextDuties = cloudRestored?.dutyRecords ?? data.dutyRecords ?? [];
      setMembers(nextMembers);
      setAttendance(nextAtt);
      setDuties(nextDuties);
      if (Array.isArray(data.csvBatches)) {
        setCsvBatches(data.csvBatches);
      } else {
        setCsvBatches((prev) => prev.filter((b) => b.id !== batchId));
      }
      if (Array.isArray(data.activityLogs)) setActivityLogs(data.activityLogs);
      onMembersSynced(nextMembers);
      setStatusMessage(
        `Rollback batch CSV berhasil. Data periode sebelumnya telah dipulihkan${cloudRestored ? ' & tersinkron ke Cloud (AI Studio ↔ Vercel)' : ''}.`
      );
    } catch (err) {
      triggerHaptic('alert');
      setDataError(err instanceof Error ? err.message : 'Gagal rollback batch CSV.');
    } finally {
      setCsvUploading(false);
    }
  };

  const handleResetSampleCsv = async () => {
    setCsvUploading(true);
    setDataError(null);
    setStatusMessage(null);
    try {
      const res = await supervisorFetch('/api/supervisor/members/reset-sample-csv', {
        method: 'POST',
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Gagal memuat contoh CSV SAMD.');
      triggerHaptic('sync');
      const nextMembers: DepartmentMember[] = data.members ?? [];
      const nextAtt: AttendanceRecord[] = Array.isArray(data.attendanceRecords)
        ? data.attendanceRecords
        : attendanceRef.current;
      const nextDuties: DutyRecord[] = Array.isArray(data.dutyRecords)
        ? data.dutyRecords
        : dutiesRef.current;
      setMembers(nextMembers);
      setAttendance(nextAtt);
      setDuties(nextDuties);
      if (Array.isArray(data.activityLogs)) setActivityLogs(data.activityLogs);
      onMembersSynced(nextMembers);
      if (data.summary) {
        setLastCsvImportSummary({
          fileName: 'Data Contoh SAMD (29 Nov - 05 Des)',
          periodLabel: csvPeriodLabel,
          summary: data.summary,
        });
      }
      let cloudOk = false;
      if (cloudUser && cloudAdminAccess.isAdmin) {
        await publishRosterToFirestore({
          members: nextMembers,
          attendanceRecords: nextAtt,
          dutyRecords: nextDuties,
          lastFileName: 'Data Contoh SAMD (29 Nov - 05 Des)',
          lastPeriodLabel: csvPeriodLabel,
          lastSummary: data.summary ?? null,
          updatedBy: supervisorName,
          activityLog: data.activityLogs?.[0],
        });
        cloudOk = true;
      }
      setStatusMessage(
        `Struktur Anggota (${nextMembers.length} personel) dipulihkan dari CSV SAMD · Layak Gaji (≥3 Duty): ${data.summary?.eligibleSalaryCount ?? 0} (${formatRupiah(data.summary?.eligibleSalaryTotal ?? 0)})${cloudOk ? ' · Tersinkron ke Cloud.' : '.'}`
      );
    } catch (err) {
      triggerHaptic('alert');
      setDataError(err instanceof Error ? err.message : 'Gagal memuat data contoh.');
    } finally {
      setCsvUploading(false);
    }
  };

  const handleDownloadCsvTemplate = (kind: 'members' | 'patients') => {
    triggerHaptic('confirm');
    const content =
      kind === 'patients'
        ? [
            'NAMA PASIEN,UMUR,GENDER,GOL_DARAH,RUANG,ALERGI,CATATAN,TRIASE',
            'Bima Pratama,32,M,O+,AI Triage Suite A1,Tidak ada,Demam tinggi & nyeri dada ringan,PRIORITY',
          ].join('\n')
        : [
            'NO,NAMA,REQ GAJI,PANGKAT,TANGGAL,,,,,,,TOTAL,,,SALARY,,,',
            ',,,,29,30,1,2,3,4,5,DUTY,CUTI,ABSEN,GAJI AWAL,POTONGAN,BONUS,TOTAL',
            '1,Charles Carrington ( bane.89 ),✅,🩺〢Wakil Kepala Rumah Sakit,✅,✅,,,,,,2,0,0,"Rp.10,000,000",Rp.0,Rp.0,"Rp.10,000,000"',
          ].join('\n');
    const blob = new Blob([content], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download =
      kind === 'patients' ? 'template-pasien-hsmd.csv' : 'template-absensi-struktur-samd.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  // Akun Atasan Handlers (Kode Akses Terenkripsi)
  const handleCreateSupervisorAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newAccName.trim()) return;
    if (newAccCode.trim().length < 4) {
      triggerHaptic('alert');
      setDataError('Kode akses akun minimal 4 karakter.');
      return;
    }
    setDataError(null);
    setStatusMessage(null);
    try {
      const res = await supervisorFetch('/api/supervisor/accounts', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          name: newAccName.trim(),
          username: newAccUsername.trim(),
          rank: newAccRank,
          accessCode: newAccCode.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Gagal membuat akun atasan.');
      triggerHaptic('confirm');
      const created: SupervisorAccountPublic = data.account;
      setSupervisorAccounts((prev) => [...prev, created]);
      if (Array.isArray(data.activityLogs)) setActivityLogs(data.activityLogs);
      setNewAccName('');
      setNewAccUsername('');
      setNewAccCode('');
      setStatusMessage(`Akun atasan ${created.name} berhasil ditambahkan dengan kode akses.`);
    } catch (err) {
      triggerHaptic('alert');
      setDataError(err instanceof Error ? err.message : 'Gagal membuat akun atasan.');
    }
  };

  const handleSaveEditAccount = async (id: string) => {
    const cleanName = editAccName.trim();
    if (!cleanName) {
      triggerHaptic('alert');
      setDataError('Nama lengkap akun atasan tidak boleh kosong.');
      return;
    }
    const cleanNewCode = editAccCode.trim();
    if (cleanNewCode && cleanNewCode.length < 4) {
      triggerHaptic('alert');
      setDataError('Kode akses baru harus minimal 4 karakter.');
      return;
    }
    setDataError(null);
    setStatusMessage(null);
    setSavingAccountId(id);
    try {
      const res = await supervisorFetch(`/api/supervisor/accounts/${id}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          name: cleanName,
          username: editAccUsername.trim(),
          rank: editAccRank,
          status: editAccStatus,
          ...(cleanNewCode ? { accessCode: cleanNewCode } : {}),
        }),
      });
      const data = await parseJsonSafe(res);
      if (!res.ok) throw new Error(data.error || 'Gagal mengubah akun.');
      triggerHaptic('confirm');
      setSupervisorAccounts((prev) => prev.map((a) => (a.id === id ? data.account : a)));
      if (Array.isArray(data.activityLogs)) setActivityLogs(data.activityLogs);
      setEditingAccId(null);
      setEditAccCode('');
      setStatusMessage(`Akun ${data.account.name} berhasil diperbarui.`);
    } catch (err) {
      triggerHaptic('alert');
      setDataError(err instanceof Error ? err.message : 'Gagal mengubah akun.');
    } finally {
      setSavingAccountId(null);
    }
  };

  const handleDeleteAccount = async (acc: SupervisorAccountPublic) => {
    if (supervisorName === `${acc.name} (${acc.rank})`) {
      triggerHaptic('alert');
      setConfirmDeleteAccId(null);
      setDataError(
        'Akun yang sedang aktif login tidak dapat dihapus langsung agar sesi Anda tidak terputus.'
      );
      return;
    }
    setDataError(null);
    setStatusMessage(null);
    setSavingAccountId(acc.id);
    try {
      const res = await supervisorFetch(`/api/supervisor/accounts/${acc.id}`, {
        method: 'DELETE',
      });
      const data = await parseJsonSafe(res);
      if (!res.ok) throw new Error(data.error || 'Gagal menghapus akun.');
      triggerHaptic('confirm');
      setSupervisorAccounts((prev) => prev.filter((a) => a.id !== acc.id));
      if (Array.isArray(data.activityLogs)) setActivityLogs(data.activityLogs);
      setConfirmDeleteAccId(null);
      if (editingAccId === acc.id) setEditingAccId(null);
      setStatusMessage(`Akun atasan ${acc.name} berhasil dihapus.`);
    } catch (err) {
      triggerHaptic('alert');
      setDataError(err instanceof Error ? err.message : 'Gagal menghapus akun.');
    } finally {
      setSavingAccountId(null);
    }
  };

  const handleSaveSiteConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!siteConfig) return;
    setDataError(null);
    setStatusMessage(null);
    try {
      const res = await supervisorFetch('/api/supervisor/site-config', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(siteConfig),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Gagal memperbarui website utama.');
      triggerHaptic('sync');
      setSiteConfig(data.siteConfig);
      if (Array.isArray(data.activityLogs)) setActivityLogs(data.activityLogs);
      onSiteConfigSynced(data.siteConfig);
      if (cloudUser && cloudAdminAccess.isAdmin) {
        publishSiteConfigToFirestore(data.siteConfig, supervisorName).catch((err) =>
          console.warn('Cloud siteConfig sync warning:', err)
        );
      }
      setStatusMessage(
        'Informasi website utama berhasil diperbarui dan disinkronkan secara real-time!'
      );
    } catch (err) {
      triggerHaptic('alert');
      setDataError(err instanceof Error ? err.message : 'Gagal mempublikasikan informasi.');
    }
  };

  const handleResetSiteConfig = async () => {
    try {
      const res = await supervisorFetch('/api/supervisor/site-config/reset', {
        method: 'POST',
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Gagal mereset konfigurasi.');
      triggerHaptic('confirm');
      setSiteConfig(data.siteConfig);
      if (Array.isArray(data.activityLogs)) setActivityLogs(data.activityLogs);
      onSiteConfigSynced(data.siteConfig);
      if (cloudUser && cloudAdminAccess.isAdmin) {
        publishSiteConfigToFirestore(data.siteConfig, supervisorName).catch((err) =>
          console.warn('Cloud siteConfig reset sync warning:', err)
        );
      }
      setStatusMessage('Informasi website utama dikembalikan ke pengaturan standar.');
    } catch (err) {
      triggerHaptic('alert');
      setDataError(err instanceof Error ? err.message : 'Gagal mereset.');
    }
  };

  const savePublicHubChanges = async (
    nextHub: PublicInfoHubData,
    successNotice: string
  ): Promise<boolean> => {
    setDataError(null);
    setStatusMessage(null);
    setSavingHubAction(true);
    try {
      const res = await supervisorFetch('/api/supervisor/public-hub', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(nextHub),
      });
      const data = await parseJsonSafe(res);
      if (!res.ok) throw new Error(data.error || 'Gagal memperbarui pusat informasi publik.');
      triggerHaptic('sync');
      lastLocalPublicHubSaveRef.current = Date.now();
      const savedHub: PublicInfoHubData = data.publicHub ?? nextHub;
      setPublicHub(savedHub);
      onPublicHubSynced?.(savedHub);
      if (Array.isArray(data.activityLogs)) setActivityLogs(data.activityLogs);
      if (cloudUser && cloudAdminAccess.isAdmin) {
        await publishPublicHubToFirestore(savedHub, supervisorName).catch((err) =>
          console.warn('Cloud publicHub sync warning:', err)
        );
      }
      setConfirmDeleteHubKey(null);
      setStatusMessage(successNotice);
      return true;
    } catch (err) {
      triggerHaptic('alert');
      setDataError(err instanceof Error ? err.message : 'Gagal menyimpan konten publik.');
      return false;
    } finally {
      setSavingHubAction(false);
    }
  };

  const handlePublishNewsItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!publicHub || !newsTitleInput.trim()) return;
    const item: MedicalNewsItem = {
      id: `news-${Date.now()}`,
      title: newsTitleInput.trim(),
      category: newsCategoryInput,
      publishedAt: new Date().toISOString().slice(0, 10),
      author: supervisorName,
      summary: newsSummaryInput.trim() || newsTitleInput.trim(),
      content: newsContentInput.trim() || newsSummaryInput.trim() || newsTitleInput.trim(),
      ...(newsImageInput.trim() ? { imageUrl: newsImageInput.trim() } : {}),
    };
    const nextHub: PublicInfoHubData = { ...publicHub, news: [item, ...publicHub.news] };
    const ok = await savePublicHubChanges(nextHub, `Berita "${item.title}" dipublikasikan ke website utama.`);
    if (ok) {
      setNewsTitleInput('');
      setNewsImageInput('');
      setNewsSummaryInput('');
      setNewsContentInput('');
    }
  };

  const handleSaveEditNewsItem = async () => {
    if (!publicHub || !editingNews || !editingNews.title.trim()) {
      setDataError('Judul berita tidak boleh kosong.');
      return;
    }
    const updatedItem: MedicalNewsItem = {
      ...editingNews,
      title: editingNews.title.trim(),
      summary: editingNews.summary.trim() || editingNews.title.trim(),
      content: editingNews.content.trim() || editingNews.summary.trim() || editingNews.title.trim(),
      ...(editingNews.imageUrl?.trim() ? { imageUrl: editingNews.imageUrl.trim() } : { imageUrl: undefined }),
    };
    const nextHub: PublicInfoHubData = {
      ...publicHub,
      news: publicHub.news.map((n) => (n.id === updatedItem.id ? updatedItem : n)),
    };
    const ok = await savePublicHubChanges(nextHub, `Berita "${updatedItem.title}" diperbarui.`);
    if (ok) setEditingNews(null);
  };

  const handleDeleteNewsItem = async (id: string) => {
    if (!publicHub) return;
    const nextHub: PublicInfoHubData = {
      ...publicHub,
      news: publicHub.news.filter((n) => n.id !== id),
    };
    const ok = await savePublicHubChanges(nextHub, 'Artikel berita dihapus dari halaman publik.');
    if (ok && editingNews?.id === id) setEditingNews(null);
  };

  const handleSaveRecruitmentSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!publicHub) return;
    await savePublicHubChanges(
      publicHub,
      `Pengaturan Open Recruitment (${publicHub.recruitment.status}) disinkronkan ke website utama.`
    );
  };

  const handleAddRecruitmentPosition = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!publicHub || !posTitleInput.trim()) return;
    const pos: RecruitmentPosition = {
      id: `pos-${Date.now()}`,
      title: posTitleInput.trim(),
      division: posDivisionInput,
      rankOffered: posRankInput.trim() || 'Paramedis',
      quota: Math.max(1, Number(posQuotaInput) || 5),
      requirements: posReqInput.trim() || 'Mengikuti standar kompetensi SAMD.',
      status: 'Buka',
    };
    const nextHub: PublicInfoHubData = {
      ...publicHub,
      recruitment: {
        ...publicHub.recruitment,
        positions: [...publicHub.recruitment.positions, pos],
      },
    };
    await savePublicHubChanges(nextHub, `Formasi rekrutmen "${pos.title}" ditambahkan.`);
    setPosTitleInput('');
    setPosReqInput('');
  };

  const handleTogglePositionStatus = async (posId: string) => {
    if (!publicHub) return;
    const nextPositions = publicHub.recruitment.positions.map((p) =>
      p.id === posId ? { ...p, status: (p.status === 'Buka' ? 'Penuh' : 'Buka') as 'Buka' | 'Penuh' } : p
    );
    await savePublicHubChanges(
      { ...publicHub, recruitment: { ...publicHub.recruitment, positions: nextPositions } },
      'Status kuota formasi diperbarui.'
    );
  };

  const handleSaveEditPosition = async () => {
    if (!publicHub || !editingPos || !editingPos.title.trim()) {
      setDataError('Nama posisi rekrutmen tidak boleh kosong.');
      return;
    }
    const updatedPos: RecruitmentPosition = {
      ...editingPos,
      title: editingPos.title.trim(),
      rankOffered: editingPos.rankOffered.trim() || 'Paramedis',
      quota: Math.max(1, Number(editingPos.quota) || 1),
      requirements: editingPos.requirements.trim() || 'Mengikuti standar kompetensi SAMD.',
    };
    const nextPositions = publicHub.recruitment.positions.map((p) =>
      p.id === updatedPos.id ? updatedPos : p
    );
    const ok = await savePublicHubChanges(
      { ...publicHub, recruitment: { ...publicHub.recruitment, positions: nextPositions } },
      `Formasi "${updatedPos.title}" diperbarui.`
    );
    if (ok) setEditingPos(null);
  };

  const handleDeletePosition = async (posId: string) => {
    if (!publicHub) return;
    const nextPositions = publicHub.recruitment.positions.filter((p) => p.id !== posId);
    const ok = await savePublicHubChanges(
      { ...publicHub, recruitment: { ...publicHub.recruitment, positions: nextPositions } },
      'Formasi rekrutmen dihapus.'
    );
    if (ok && editingPos?.id === posId) setEditingPos(null);
  };

  const handleReviewApplication = async (
    appId: string,
    status: RecruitmentApplication['status'],
    addToRoster = false
  ) => {
    const existingApp = recruitmentApplications.find((a) => a.id === appId);
    setDataError(null);
    setStatusMessage(null);
    setSavingHubAction(true);
    try {
      const res = await supervisorFetch(`/api/supervisor/recruitment-applications/${appId}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          ...(existingApp
            ? {
                fullName: existingApp.fullName,
                username: existingApp.username,
                contact: existingApp.contact,
                age: existingApp.age,
                positionId: existingApp.positionId,
                positionTitle: existingApp.positionTitle,
                division: existingApp.division,
                experience: existingApp.experience,
                motivation: existingApp.motivation,
                submittedAt: existingApp.submittedAt,
              }
            : {}),
          status,
          addToRoster,
        }),
      });
      const data = await parseJsonSafe(res);
      if (!res.ok) throw new Error(data.error || 'Gagal memperbarui status lamaran.');
      triggerHaptic(addToRoster ? 'sync' : 'confirm');
      const updatedApp: RecruitmentApplication =
        data.notInMemory && existingApp ? { ...existingApp, ...data.application, status } : data.application;
      setRecruitmentApplications((prev) => prev.map((a) => (a.id === appId ? updatedApp : a)));
      if (!data.notInMemory && Array.isArray(data.members)) {
        setMembers(data.members);
        onMembersSynced(data.members);
      }
      if (Array.isArray(data.activityLogs)) setActivityLogs(data.activityLogs);
      setStatusMessage(
        data.addedMember
          ? `${updatedApp.fullName} diterima dan otomatis masuk Struktur Anggota (${data.addedMember.badgeId}).`
          : `Status pelamar ${updatedApp.fullName} diubah menjadi ${status}.`
      );
    } catch (err) {
      triggerHaptic('alert');
      setDataError(err instanceof Error ? err.message : 'Gagal memproses lamaran.');
    } finally {
      setSavingHubAction(false);
    }
  };

  const handleDeleteApplication = async (appId: string) => {
    setDataError(null);
    setStatusMessage(null);
    setSavingHubAction(true);
    try {
      const res = await supervisorFetch(`/api/supervisor/recruitment-applications/${appId}`, {
        method: 'DELETE',
      });
      const data = await parseJsonSafe(res);
      if (!res.ok) throw new Error(data.error || 'Gagal menghapus lamaran.');
      triggerHaptic('confirm');
      setRecruitmentApplications((prev) => prev.filter((a) => a.id !== appId));
      if (Array.isArray(data.activityLogs)) setActivityLogs(data.activityLogs);
      setConfirmDeleteHubKey(null);
      setStatusMessage('Berkas lamaran dihapus dari daftar antrean.');
    } catch (err) {
      triggerHaptic('alert');
      setDataError(err instanceof Error ? err.message : 'Gagal menghapus lamaran.');
    } finally {
      setSavingHubAction(false);
    }
  };

  const handleAddServiceFee = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!publicHub || !feeNameInput.trim()) return;
    const item: ServiceFeeItem = {
      id: `fee-${Date.now()}`,
      code: feeCodeInput.trim() || `MED-${String(publicHub.serviceFees.length + 1).padStart(2, '0')}`,
      serviceName: feeNameInput.trim(),
      category: feeCategoryInput.trim() || 'Layanan Medis',
      duration: feeDurationInput.trim() || '20 menit',
      feeLabel: feePriceInput.trim() || 'Rp0',
      coverageNote: feeCoverageInput.trim() || 'Tarif standar resmi Futuristic Medical Department.',
    };
    const ok = await savePublicHubChanges(
      { ...publicHub, serviceFees: [...publicHub.serviceFees, item] },
      `Tarif "${item.serviceName}" ditambahkan.`
    );
    if (ok) {
      setFeeNameInput('');
      setFeeCoverageInput('');
    }
  };

  const handleSaveEditServiceFee = async () => {
    if (!publicHub || !editingFee || !editingFee.serviceName.trim()) {
      setDataError('Nama layanan medis tidak boleh kosong.');
      return;
    }
    const updatedFee: ServiceFeeItem = {
      ...editingFee,
      code: editingFee.code.trim() || 'MED-00',
      serviceName: editingFee.serviceName.trim(),
      category: editingFee.category.trim() || 'Layanan Medis',
      duration: editingFee.duration.trim() || '20 menit',
      feeLabel: editingFee.feeLabel.trim() || 'Rp0',
      coverageNote: editingFee.coverageNote.trim(),
    };
    const ok = await savePublicHubChanges(
      {
        ...publicHub,
        serviceFees: publicHub.serviceFees.map((f) => (f.id === updatedFee.id ? updatedFee : f)),
      },
      `Tarif "${updatedFee.serviceName}" diperbarui.`
    );
    if (ok) setEditingFee(null);
  };

  const handleDeleteServiceFee = async (id: string) => {
    if (!publicHub) return;
    const ok = await savePublicHubChanges(
      { ...publicHub, serviceFees: publicHub.serviceFees.filter((f) => f.id !== id) },
      'Item tarif layanan dihapus.'
    );
    if (ok && editingFee?.id === id) setEditingFee(null);
  };

  const handleAddEmergencyContact = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!publicHub || !contactUnitInput.trim() || !contactHotlineInput.trim()) return;
    const item: EmergencyContactItem = {
      id: `cnt-${Date.now()}`,
      unitName: contactUnitInput.trim(),
      hotline: contactHotlineInput.trim(),
      channel: contactChannelInput.trim() || 'Radio Dispatch',
      location: contactLocationInput.trim() || 'Rumah Sakit Pusat SAMD',
      availability: '24/7',
      responseNote: contactNoteInput.trim() || 'Layanan tanggap darurat terpadu.',
    };
    const ok = await savePublicHubChanges(
      { ...publicHub, emergencyContacts: [...publicHub.emergencyContacts, item] },
      `Kontak darurat "${item.unitName}" ditambahkan.`
    );
    if (ok) {
      setContactUnitInput('');
      setContactHotlineInput('');
      setContactChannelInput('');
      setContactLocationInput('');
      setContactNoteInput('');
    }
  };

  const handleSaveEditEmergencyContact = async () => {
    if (!publicHub || !editingContact || !editingContact.unitName.trim() || !editingContact.hotline.trim()) {
      setDataError('Nama unit dan nomor hotline wajib diisi.');
      return;
    }
    const updatedContact: EmergencyContactItem = {
      ...editingContact,
      unitName: editingContact.unitName.trim(),
      hotline: editingContact.hotline.trim(),
      channel: editingContact.channel.trim() || 'Radio Dispatch',
      location: editingContact.location.trim() || 'Rumah Sakit Pusat SAMD',
      availability: editingContact.availability.trim() || '24/7',
      responseNote: editingContact.responseNote.trim(),
    };
    const ok = await savePublicHubChanges(
      {
        ...publicHub,
        emergencyContacts: publicHub.emergencyContacts.map((c) =>
          c.id === updatedContact.id ? updatedContact : c
        ),
      },
      `Kontak darurat "${updatedContact.unitName}" diperbarui.`
    );
    if (ok) setEditingContact(null);
  };

  const handleDeleteEmergencyContact = async (id: string) => {
    if (!publicHub) return;
    const ok = await savePublicHubChanges(
      {
        ...publicHub,
        emergencyContacts: publicHub.emergencyContacts.filter((c) => c.id !== id),
      },
      'Kontak darurat dihapus.'
    );
    if (ok && editingContact?.id === id) setEditingContact(null);
  };

  const handleAddRegulation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!publicHub || !regTitleInput.trim()) return;
    const item: MedicalRegulationItem = {
      id: `reg-${Date.now()}`,
      code: regCodeInput.trim() || `Pasal ${String(publicHub.regulations.length + 1).padStart(2, '0')}`,
      title: regTitleInput.trim(),
      description: regDescInput.trim() || 'Regulasi resmi departemen medis.',
    };
    const ok = await savePublicHubChanges(
      { ...publicHub, regulations: [...publicHub.regulations, item] },
      `Regulasi "${item.code}" ditambahkan.`
    );
    if (ok) {
      setRegTitleInput('');
      setRegDescInput('');
    }
  };

  const handleSaveEditRegulation = async () => {
    if (!publicHub || !editingReg || !editingReg.title.trim()) {
      setDataError('Judul regulasi tidak boleh kosong.');
      return;
    }
    const updatedReg: MedicalRegulationItem = {
      ...editingReg,
      code: editingReg.code.trim() || 'Pasal',
      title: editingReg.title.trim(),
      description: editingReg.description.trim() || 'Regulasi resmi departemen medis.',
    };
    const ok = await savePublicHubChanges(
      {
        ...publicHub,
        regulations: publicHub.regulations.map((r) => (r.id === updatedReg.id ? updatedReg : r)),
      },
      `Regulasi "${updatedReg.code}" diperbarui.`
    );
    if (ok) setEditingReg(null);
  };

  const handleDeleteRegulation = async (id: string) => {
    if (!publicHub) return;
    const ok = await savePublicHubChanges(
      { ...publicHub, regulations: publicHub.regulations.filter((r) => r.id !== id) },
      'Pasal regulasi dihapus.'
    );
    if (ok && editingReg?.id === id) setEditingReg(null);
  };

  const segmentedTabs: Array<{ id: DashboardTab; label: string }> = [
    { id: 'rekap_realtime', label: 'Rekap Real-Time' },
    { id: 'duty_manual', label: 'Duty Manual' },
    { id: 'anggota_manual', label: 'Anggota Manual' },
    { id: 'upload_csv', label: 'Upload CSV' },
    { id: 'laporan_bulanan', label: 'Laporan Bulanan' },
    { id: 'pengajuan_izin', label: 'Pengajuan Izin' },
    { id: 'konten_publik', label: 'Berita, Tarif & Rekrutmen' },
    { id: 'akun_atasan', label: 'Akun Atasan' },
    { id: 'log_aktivitas', label: 'Log Aktivitas' },
  ];

  // SVG Donut Geometry for Distribusi Status Kehadiran
  const donutTotal = Math.max(1, analytics.totalAttSessions);
  const segHadir = (analytics.presentCount / donutTotal) * 100;
  const segTelat = (analytics.lateCount / donutTotal) * 100;
  const segIzin = (analytics.excusedCount / donutTotal) * 100;
  const segAlpa = (analytics.absentCount / donutTotal) * 100;

  if (!authToken || !activeSupervisor) {
    return (
      <section className="mx-auto max-w-lg px-4 sm:px-6 py-12">
        <div className="rounded-xl border border-slate-200 bg-white p-6 sm:p-8 space-y-6">
          <div className="flex items-start justify-between gap-4 border-b border-slate-100 pb-5">
            <div>
              <div className="inline-flex items-center gap-1.5 text-xs font-medium text-cyan-700">
                <Lock className="w-3.5 h-3.5" />
                <span>Portal Atasan · Autentikasi Kode Akses</span>
              </div>
              <h2 className="text-2xl font-bold text-[#0B1F3A] mt-1">
                {authNeedsSetup ? 'Atur Kode Akses Atasan' : 'Masukkan Kode Akses'}
              </h2>
              <p className="text-sm text-slate-600 mt-1.5 leading-relaxed">
                {authNeedsSetup
                  ? 'Buat kode akses utama pertama kali untuk mengamankan Portal Atasan.'
                  : 'Masukkan Kode Akses atasan terdaftar atau Kode Akses Utama untuk membuka dashboard pimpinan. Sesi Anda tetap aktif saat kembali ke Website Utama hingga Anda menekan Keluar Akun.'}
              </p>
            </div>
          </div>

          {authStatusLoading ? (
            <div className="py-6 text-xs text-slate-500">Memeriksa status keamanan portal...</div>
          ) : (
            <form onSubmit={handleAuthSubmit} className="space-y-4">
              <div>
                <label
                  htmlFor="supervisor-access-code"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  {authNeedsSetup ? 'Kode Akses Baru (Min. 4 karakter)' : 'Kode Akses Atasan'}
                </label>
                <div className="relative">
                  <KeyRound className="w-4 h-4 text-slate-400 absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="supervisor-access-code"
                    type={showAccessCode ? 'text' : 'password'}
                    autoFocus
                    autoComplete="current-password"
                    required
                    value={accessCodeInput}
                    onChange={(e) => {
                      setAccessCodeInput(e.target.value);
                      if (authError) setAuthError(null);
                    }}
                    placeholder={
                      authNeedsSetup
                        ? 'Buat kode akses portal atasan...'
                        : 'Masukkan kode akses...'
                    }
                    className="w-full rounded-lg border border-slate-300 bg-white ps-9 pe-10 py-2.5 text-sm text-slate-900 focus:border-cyan-600 focus:outline-none"
                  />
                  <button
                    type="button"
                    aria-label={showAccessCode ? 'Sembunyikan kode akses' : 'Tampilkan kode akses'}
                    onClick={() => setShowAccessCode((prev) => !prev)}
                    className="absolute end-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                  >
                    {showAccessCode ? (
                      <EyeOff className="w-4 h-4" />
                    ) : (
                      <Eye className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </div>

              {authNeedsSetup && (
                <div>
                  <label
                    htmlFor="supervisor-access-code-confirm"
                    className="block text-xs font-semibold text-slate-700 mb-1.5"
                  >
                    Konfirmasi Kode Akses
                  </label>
                  <input
                    id="supervisor-access-code-confirm"
                    type={showAccessCode ? 'text' : 'password'}
                    required
                    value={setupConfirmCode}
                    onChange={(e) => {
                      setSetupConfirmCode(e.target.value);
                      if (authError) setAuthError(null);
                    }}
                    placeholder="Ulangi kode akses..."
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 focus:border-cyan-600 focus:outline-none"
                  />
                </div>
              )}

              {authError && (
                <div
                  role="alert"
                  className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700 flex items-center gap-2"
                >
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>{authError}</span>
                </div>
              )}

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 pt-1">
                <HapticButton
                  type="submit"
                  haptic="confirm"
                  disabled={authSubmitting}
                  className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[#0B1F3A] hover:bg-[#13325c] disabled:opacity-60 text-white text-sm font-semibold"
                >
                  <ShieldCheck className="w-4 h-4" />
                  <span>
                    {authSubmitting
                      ? 'Memverifikasi...'
                      : authNeedsSetup
                        ? 'Aktifkan & Masuk'
                        : 'Masuk Portal Atasan'}
                  </span>
                </HapticButton>

                <HapticButton
                  type="button"
                  haptic="tap"
                  onClick={onExitToMain}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-sm font-medium whitespace-nowrap"
                >
                  <ArrowLeft className="w-4 h-4" />
                  <span>Website Utama</span>
                </HapticButton>
              </div>
            </form>
          )}
        </div>
      </section>
    );
  }

  return (
    <section className="mx-auto max-w-7xl px-4 sm:px-6 py-8">
      {/* Header matching Reference Screenshots */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-slate-200 pb-5 mb-5">
        <div>
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
            <span className="inline-flex items-center gap-1.5 text-emerald-700 font-medium">
              <span className="w-2 h-2 rounded-full bg-emerald-500" />
              {loadingOverview ? 'Memuat Data Real-Time...' : 'Sinkronisasi Real-Time Aktif'}
            </span>
            <span>·</span>
            <span>
              Masuk sebagai:{' '}
              <strong className="font-semibold text-rose-700">{supervisorName}</strong>
            </span>
          </div>
          <h2 className="text-2xl font-bold text-slate-900 mt-1">
            Dashboard Rekapitulasi &amp; Upload Duty SAMD
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {cloudUser && cloudAdminAccess.isAdmin ? (
            <HapticButton
              haptic="sync"
              disabled={cloudSyncBusy}
              onClick={handlePushActiveRosterToCloud}
              title={`Cloud Sync aktif (${cloudAdminAccess.resolvedEmail || getResolvedCloudUserEmail(cloudUser) || 'Admin'}) — klik untuk push ulang data ke Vercel`}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs font-semibold whitespace-nowrap shrink-0"
            >
              <Cloud className="w-3.5 h-3.5" />
              <span>{cloudSyncBusy ? 'Menyinkronkan...' : 'Cloud Sync Aktif'}</span>
            </HapticButton>
          ) : (
            <HapticButton
              haptic="confirm"
              disabled={cloudSyncBusy}
              onClick={handleConnectCloudSync}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-cyan-300 bg-cyan-50 hover:bg-cyan-100 text-cyan-800 text-xs font-semibold whitespace-nowrap shrink-0"
            >
              <CloudOff className="w-3.5 h-3.5" />
              <span>{cloudSyncBusy ? 'Menghubungkan...' : 'Hubungkan Cloud Sync'}</span>
            </HapticButton>
          )}

          <HapticButton
            haptic="confirm"
            onClick={() => setActiveTab('upload_csv')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-red-700 hover:bg-red-800 text-white text-xs font-semibold whitespace-nowrap shrink-0"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Upload CSV SAMD</span>
          </HapticButton>

          <HapticButton
            haptic="confirm"
            onClick={handleExportMonthlyCsv}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-medium whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export Rekap CSV</span>
          </HapticButton>

          {/* Exclusive Daftarkan Pasien Baru (Image 2) */}
          <HapticButton
            haptic="confirm"
            onClick={() => setShowAdmitPatientForm((s) => !s)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#0B1F3A] text-white text-xs font-semibold hover:bg-[#13325c] whitespace-nowrap shrink-0"
          >
            <UserPlus className="w-3.5 h-3.5" />
            <span>Daftarkan Pasien Baru</span>
          </HapticButton>

          <HapticButton
            haptic="tap"
            onClick={onExitToMain}
            className="px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:border-slate-400 inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Website Utama</span>
          </HapticButton>

          <HapticButton
            haptic="tap"
            onClick={() => {
              setStatusMessage(null);
              onLogout();
            }}
            className="px-3 py-2 rounded-lg border border-rose-200 bg-rose-50 text-xs font-medium text-rose-700 hover:bg-rose-100 inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Keluar Akun</span>
          </HapticButton>
        </div>
      </div>

      {/* Horizontal 8-Tab Segmented Navigation Bar */}
      <div className="overflow-x-auto pb-2 mb-5">
        <div
          role="tablist"
          aria-label="Navigasi Portal Atasan"
          className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-100 border border-slate-200/80 min-w-max"
        >
          {segmentedTabs.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <HapticButton
                key={tab.id}
                role="tab"
                aria-selected={active}
                haptic="tap"
                onClick={() => setActiveTab(tab.id)}
                className={`px-4 py-2 rounded-lg text-sm whitespace-nowrap transition-all ${
                  active
                    ? 'bg-white text-[#0B1F3A] font-semibold shadow-sm'
                    : 'text-slate-600 hover:text-slate-900 font-medium'
                }`}
              >
                {tab.label}
              </HapticButton>
            );
          })}
        </div>
      </div>

      {statusMessage && (
        <div className="mb-5 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800 flex items-center justify-between gap-3">
          <span>{statusMessage}</span>
          <HapticButton
            haptic="tap"
            onClick={() => setStatusMessage(null)}
            className="text-xs font-semibold text-emerald-900"
          >
            Tutup
          </HapticButton>
        </div>
      )}

      {dataError && (
        <div className="mb-5 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          {dataError}
        </div>
      )}

      {/* Exclusive Daftarkan Pasien Baru Form */}
      {showAdmitPatientForm && (
        <form
          onSubmit={handleAdmitPatientSubmit}
          className="mb-6 rounded-xl border border-cyan-600/30 bg-white p-6 space-y-4 shadow-sm"
        >
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <div>
              <h3 className="text-base font-semibold text-slate-900">
                Pendaftaran Pasien Baru (Portal Atasan)
              </h3>
              <p className="text-xs text-slate-500">
                Pasien yang didaftarkan otomatis tampil secara real-time di Rekam Medis &amp; Suite
                Hologram AI.
              </p>
            </div>
            <HapticButton
              haptic="tap"
              onClick={() => setShowAdmitPatientForm(false)}
              className="text-xs font-medium text-slate-500 hover:text-slate-800"
            >
              Tutup
            </HapticButton>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Nama Lengkap Pasien
              </label>
              <input
                required
                value={patientName}
                onChange={(e) => setPatientName(e.target.value)}
                placeholder="Contoh: Rania Permata"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-cyan-600 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Umur</label>
              <input
                type="number"
                min={0}
                max={130}
                value={patientAge}
                onChange={(e) => setPatientAge(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-cyan-600 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Gender</label>
              <select
                value={patientGender}
                onChange={(e) => setPatientGender(e.target.value as 'F' | 'M' | 'X')}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-cyan-600 focus:outline-none"
              >
                <option value="F">Perempuan (F)</option>
                <option value="M">Laki-laki (M)</option>
                <option value="X">Lainnya (X)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Golongan Darah
              </label>
              <select
                value={patientBlood}
                onChange={(e) => setPatientBlood(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-cyan-600 focus:outline-none"
              >
                {['O+', 'O-', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-'].map((b) => (
                  <option key={b} value={b}>
                    {b}
                  </option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Unit / Bangsal Penanganan
              </label>
              <input
                value={patientWard}
                onChange={(e) => setPatientWard(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-cyan-600 focus:outline-none"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Riwayat Alergi (pisahkan koma)
              </label>
              <input
                value={patientAllergies}
                onChange={(e) => setPatientAllergies(e.target.value)}
                placeholder="Contoh: Penicillin, Debu"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-cyan-600 focus:outline-none"
              />
            </div>
            <div className="sm:col-span-4">
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Catatan Klinis Awal
              </label>
              <textarea
                rows={2}
                value={patientNotes}
                onChange={(e) => setPatientNotes(e.target.value)}
                placeholder="Keluhan utama atau instruksi pemindaian..."
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-cyan-600 focus:outline-none"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <HapticButton
              haptic="tap"
              onClick={() => setShowAdmitPatientForm(false)}
              className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-medium text-slate-700"
            >
              Batal
            </HapticButton>
            <HapticButton
              type="submit"
              haptic="confirm"
              disabled={admittingPatient}
              className="px-5 py-2 rounded-lg bg-[#0B1F3A] text-white text-xs font-semibold hover:bg-[#13325c]"
            >
              {admittingPatient ? 'Menyimpan...' : 'Simpan & Sinkronkan Pasien'}
            </HapticButton>
          </div>
        </form>
      )}

      {/* TAB 1: REKAP REAL-TIME */}
      {activeTab === 'rekap_realtime' && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs text-slate-600">
              Tampilan tabel:{' '}
              <span className="font-semibold text-slate-900">
                {rekapScope === 'latest_csv'
                  ? `Laporan CSV Terbaru (${csvPeriodLabel})`
                  : 'Semua Riwayat Tersimpan'}
              </span>
            </div>
            <div className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-0.5 text-xs">
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('tap');
                  setRekapScope('latest_csv');
                }}
                className={`px-3 py-1 rounded-md font-medium ${
                  rekapScope === 'latest_csv' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                }`}
              >
                CSV Terbaru
              </button>
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('tap');
                  setRekapScope('all_history');
                }}
                className={`px-3 py-1 rounded-md font-medium ${
                  rekapScope === 'all_history' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                }`}
              >
                Semua Riwayat
              </button>
            </div>
          </div>

          {/* 4 KPI Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <div className="text-xs font-medium text-slate-500">Anggota Medis Aktif</div>
              <div className="text-3xl font-bold text-slate-900 mt-1.5 font-mono tabular-nums">
                {analytics.totalMembers}
              </div>
              <div className="text-xs text-slate-500 mt-1">
                {analytics.totalAttSessions} catatan absensi periode ini
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <div className="text-xs font-medium text-slate-500">Persentase Kehadiran</div>
              <div className="text-3xl font-bold text-emerald-600 mt-1.5 font-mono tabular-nums">
                {analytics.attendanceRate}%
              </div>
              <div className="text-xs text-slate-500 mt-1">
                Hadir &amp; terlambat terverifikasi
              </div>
            </div>

            <div className="rounded-xl border border-emerald-200/80 bg-emerald-50/30 p-5">
              <div className="text-xs font-medium text-slate-600">
                Gaji Bersih / {SALARY_PAYOUT_CYCLE_WEEKS} Minggu (Req &amp; ≥3 Duty)
              </div>
              <div className="text-2xl sm:text-3xl font-bold text-emerald-700 mt-1.5 font-mono tabular-nums">
                {formatRupiah(analytics.eligibleNetWeeklySalary)}
              </div>
              <div className="text-xs text-slate-600 mt-1 font-mono tabular-nums">
                {analytics.eligibleSalaryCount} / {analytics.totalMembers} anggota · Bruto{' '}
                {formatRupiah(analytics.eligibleWeeklySalary)}
              </div>
              <div className="text-[11px] text-amber-700 mt-0.5 font-mono tabular-nums">
                Pajak 15% (≥4 Jt): -{formatRupiah(analytics.eligibleTaxTotal)} · Req Gaji Bersih:{' '}
                {formatRupiah(analytics.totalNetWeeklySalary)}
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <div className="text-xs font-medium text-slate-500">Perlu Perhatian</div>
              <div className="text-3xl font-bold text-rose-600 mt-1.5 font-mono tabular-nums">
                {analytics.attentionCount}
              </div>
              <div className="text-xs text-slate-500 mt-1">Kasus absen / alpa &amp; telat</div>
            </div>
          </div>

          {/* Row 1: Weekly Stacked Bar + Donut Status Distribution */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="lg:col-span-2 rounded-xl border border-slate-200 bg-white p-6 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h3 className="text-base font-semibold text-slate-900">
                    Grafik Rekapitulasi Kehadiran Mingguan
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {csvPeriodLabel} · Pantau tren Hadir, Terlambat, Izin, dan Alpa per periode.
                  </p>
                </div>
                <div className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-0.5 text-xs">
                  {(['Harian', 'Mingguan', 'Bulanan'] as const).map((g) => (
                    <button
                      key={g}
                      type="button"
                      onClick={() => {
                        triggerHaptic('tap');
                        setChartGranularity(g);
                      }}
                      className={`px-3 py-1 rounded-md font-medium ${
                        chartGranularity === g ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                      }`}
                    >
                      {g}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 border-b border-slate-100 pb-2">
                <span className="font-semibold text-slate-800">
                  {chartGranularity === 'Harian'
                    ? 'Rincian Harian'
                    : chartGranularity === 'Bulanan'
                      ? 'Akumulasi Bulanan 2026'
                      : `Minggu ${csvPeriodLabel} 2026`}
                </span>
                <span className="font-mono tabular-nums">
                  Hadir <strong className="text-emerald-700">{analytics.presentCount}</strong> · Telat{' '}
                  <strong className="text-amber-600">{analytics.lateCount}</strong> · Izin{' '}
                  <strong className="text-blue-600">{analytics.excusedCount}</strong> · Alpa{' '}
                  <strong className="text-rose-600">{analytics.absentCount}</strong> · Rate{' '}
                  <strong className="text-emerald-700">{analytics.attendanceRate}%</strong> ·{' '}
                  <strong>{Math.round(analytics.totalDutyHours)} jam</strong>
                </span>
              </div>

              {/* Stacked Vertical Bars */}
              <div className="h-52 flex items-end justify-center gap-6 px-4 pt-6 border-b border-slate-100">
                {(chartGranularity === 'Harian' && analytics.dailySeries.length > 0
                  ? analytics.dailySeries
                  : [
                      {
                        label: csvPeriodLabel,
                        hadir: analytics.presentCount,
                        telat: analytics.lateCount,
                        izin: analytics.excusedCount,
                        alpa: analytics.absentCount,
                        hours: Math.round(analytics.totalDutyHours),
                      },
                    ]
                ).map((bar, idx) => {
                  const total = Math.max(1, bar.hadir + bar.telat + bar.izin + bar.alpa);
                  const alpaPct = (bar.alpa / total) * 100;
                  const izinPct = (bar.izin / total) * 100;
                  const telatPct = (bar.telat / total) * 100;
                  const hadirPct = (bar.hadir / total) * 100;
                  return (
                    <div key={`${bar.label}-${idx}`} className="flex flex-col items-center gap-2">
                      <span className="text-xs font-mono text-slate-500 tabular-nums">{total}</span>
                      <div className="w-12 h-36 rounded-md overflow-hidden flex flex-col justify-end bg-slate-100 border border-slate-200">
                        {bar.alpa > 0 && (
                          <div
                            style={{ height: `${alpaPct}%` }}
                            className="bg-red-600 w-full transition-all"
                            title={`Alpa: ${bar.alpa}`}
                          />
                        )}
                        {bar.izin > 0 && (
                          <div
                            style={{ height: `${izinPct}%` }}
                            className="bg-blue-600 w-full transition-all"
                            title={`Izin: ${bar.izin}`}
                          />
                        )}
                        {bar.telat > 0 && (
                          <div
                            style={{ height: `${telatPct}%` }}
                            className="bg-amber-500 w-full transition-all"
                            title={`Telat: ${bar.telat}`}
                          />
                        )}
                        {bar.hadir > 0 && (
                          <div
                            style={{ height: `${hadirPct}%` }}
                            className="bg-emerald-600 w-full transition-all"
                            title={`Hadir: ${bar.hadir}`}
                          />
                        )}
                      </div>
                      <span className="text-[11px] font-mono text-slate-500">{bar.label}</span>
                    </div>
                  );
                })}
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-xs text-start border-collapse">
                  <thead>
                    <tr className="text-slate-500 border-b border-slate-100">
                      <th className="py-2 text-start font-medium">Periode Mingguan</th>
                      <th className="py-2 text-end font-medium">Anggota</th>
                      <th className="py-2 text-end font-medium">Hadir</th>
                      <th className="py-2 text-end font-medium">Izin</th>
                      <th className="py-2 text-end font-medium">Alpa</th>
                      <th className="py-2 text-end font-medium">Jam Duty</th>
                      <th className="py-2 text-end font-medium">Rate</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr className="font-mono tabular-nums">
                      <td className="py-2 font-sans font-medium text-slate-800">
                        Minggu {csvPeriodLabel} 2026
                      </td>
                      <td className="py-2 text-end text-slate-700">{analytics.totalMembers}</td>
                      <td className="py-2 text-end text-emerald-700 font-semibold">
                        {analytics.presentCount}
                      </td>
                      <td className="py-2 text-end text-blue-600 font-semibold">
                        {analytics.excusedCount}
                      </td>
                      <td className="py-2 text-end text-rose-600 font-semibold">
                        {analytics.absentCount}
                      </td>
                      <td className="py-2 text-end text-slate-700">
                        {Math.round(analytics.totalDutyHours)} jam
                      </td>
                      <td className="py-2 text-end font-semibold text-slate-900">
                        {analytics.attendanceRate}%
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>

              <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600 pt-1">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-sm bg-emerald-600" /> Hadir ({analytics.presentCount})
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-sm bg-amber-500" /> Terlambat ({analytics.lateCount})
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-sm bg-blue-600" /> Izin ({analytics.excusedCount})
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-sm bg-red-600" /> Alpa ({analytics.absentCount})
                </span>
              </div>
            </div>

            {/* Right: Donut Chart */}
            <div className="rounded-xl border border-slate-200 bg-white p-6 flex flex-col justify-between gap-4">
              <div>
                <h3 className="text-base font-semibold text-slate-900">
                  Distribusi Status Kehadiran
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Akumulasi seluruh sesi duty yang tercatat.
                </p>
              </div>

              <div className="flex items-center justify-center py-2">
                <div className="relative w-36 h-36">
                  <svg viewBox="0 0 36 36" className="w-full h-full -rotate-90">
                    <circle
                      cx="18"
                      cy="18"
                      r="14"
                      fill="none"
                      stroke="#f1f5f9"
                      strokeWidth="4"
                    />
                    <circle
                      cx="18"
                      cy="18"
                      r="14"
                      fill="none"
                      stroke="#059669"
                      strokeWidth="4"
                      strokeDasharray={`${segHadir * 0.8796} 100`}
                      strokeDashoffset="0"
                    />
                    <circle
                      cx="18"
                      cy="18"
                      r="14"
                      fill="none"
                      stroke="#f59e0b"
                      strokeWidth="4"
                      strokeDasharray={`${segTelat * 0.8796} 100`}
                      strokeDashoffset={`-${segHadir * 0.8796}`}
                    />
                    <circle
                      cx="18"
                      cy="18"
                      r="14"
                      fill="none"
                      stroke="#2563eb"
                      strokeWidth="4"
                      strokeDasharray={`${segIzin * 0.8796} 100`}
                      strokeDashoffset={`-${(segHadir + segTelat) * 0.8796}`}
                    />
                    <circle
                      cx="18"
                      cy="18"
                      r="14"
                      fill="none"
                      stroke="#dc2626"
                      strokeWidth="4"
                      strokeDasharray={`${segAlpa * 0.8796} 100`}
                      strokeDashoffset={`-${(segHadir + segTelat + segIzin) * 0.8796}`}
                    />
                  </svg>
                  <div className="absolute inset-0 flex flex-col items-center justify-center">
                    <span className="text-2xl font-bold text-slate-900 font-mono tabular-nums">
                      {analytics.attendanceRate}%
                    </span>
                    <span className="text-[11px] text-slate-500">Hadir</span>
                  </div>
                </div>
              </div>

              <div className="space-y-2.5 text-xs">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-2 text-slate-700">
                    <span className="w-2.5 h-2.5 rounded-sm bg-emerald-600" /> Hadir
                  </span>
                  <span className="font-mono font-semibold text-emerald-700 tabular-nums">
                    {analytics.presentCount} ({Math.round(segHadir)}%)
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-2 text-slate-700">
                    <span className="w-2.5 h-2.5 rounded-sm bg-amber-500" /> Terlambat
                  </span>
                  <span className="font-mono font-semibold text-amber-600 tabular-nums">
                    {analytics.lateCount} ({Math.round(segTelat)}%)
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-2 text-slate-700">
                    <span className="w-2.5 h-2.5 rounded-sm bg-blue-600" /> Izin / Cuti
                  </span>
                  <span className="font-mono font-semibold text-blue-600 tabular-nums">
                    {analytics.excusedCount} ({Math.round(segIzin)}%)
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-2 text-slate-700">
                    <span className="w-2.5 h-2.5 rounded-sm bg-red-600" /> Alpa / Absen
                  </span>
                  <span className="font-mono font-semibold text-rose-600 tabular-nums">
                    {analytics.absentCount} ({Math.round(segAlpa)}%)
                  </span>
                </div>
                <div className="border-t border-slate-100 pt-2.5 flex items-center justify-between text-slate-600">
                  <span>Total Catatan Sesi</span>
                  <span className="font-mono font-semibold text-slate-900 tabular-nums">
                    {analytics.totalAttSessions} sesi
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Row 2: Grafik Per Divisi & Rekapitulasi Gaji */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-base font-semibold text-slate-900">
                    Grafik Kehadiran Per Divisi / Unit Medis
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Persentase kehadiran, total anggota, dan jam duty per unit.
                  </p>
                </div>
                <span className="text-xs font-mono text-slate-500">
                  {analytics.divisionBreakdown.length} unit
                </span>
              </div>

              <div className="space-y-3.5">
                {analytics.divisionBreakdown.map((div) => (
                  <div key={div.division} className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-slate-800 font-semibold">
                        {div.division}{' '}
                        <span className="font-normal text-slate-500">· {div.count} anggota</span>
                      </span>
                      <span className="font-mono tabular-nums text-slate-700">
                        {div.rate}% · {Math.round(div.hours)} jam
                      </span>
                    </div>
                    <div className="h-2.5 w-full rounded bg-rose-200 overflow-hidden">
                      <div
                        style={{ width: `${Math.max(4, div.rate)}%` }}
                        className="h-full bg-[#0B1F3A] rounded transition-all"
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="text-base font-semibold text-slate-900">
                    Rekapitulasi Gaji (Setiap {SALARY_PAYOUT_CYCLE_WEEKS} Minggu) &amp; Pajak 15%
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Layak cair: {analytics.eligibleSalaryCount} / {analytics.totalMembers} anggota
                    (Req Gaji &amp; min. 3 duty) · Pajak 15% untuk gaji ≥{' '}
                    {formatRupiah(SALARY_TAX_THRESHOLD)}.
                  </p>
                </div>
                <div className="text-end shrink-0">
                  <div className="text-sm font-mono font-bold text-emerald-700 tabular-nums">
                    {formatRupiah(analytics.eligibleNetWeeklySalary)}
                  </div>
                  <div className="text-[11px] font-mono text-slate-500 tabular-nums">
                    Bruto: {formatRupiah(analytics.eligibleWeeklySalary)} · Req:{' '}
                    {formatRupiah(analytics.totalNetWeeklySalary)}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs border-b border-slate-100 pb-3">
                <div>
                  <div className="text-slate-500">Gaji Awal (≥3 Duty)</div>
                  <div className="font-mono font-semibold text-slate-900 mt-0.5 tabular-nums">
                    {formatRupiah(analytics.eligibleGajiAwal)}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">Potongan</div>
                  <div className="font-mono font-semibold text-rose-600 mt-0.5 tabular-nums">
                    -{formatRupiah(analytics.eligiblePotongan)}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">Bonus</div>
                  <div className="font-mono font-semibold text-emerald-600 mt-0.5 tabular-nums">
                    +{formatRupiah(analytics.eligibleBonus)}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">Pajak 15% (≥4 Jt)</div>
                  <div className="font-mono font-semibold text-amber-700 mt-0.5 tabular-nums">
                    -{formatRupiah(analytics.eligibleTaxTotal)}
                  </div>
                </div>
              </div>

              <div className="space-y-2">
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-emerald-800">
                      Layak Cair (Req Gaji &amp; Min. 3 Duty)
                    </span>
                    <span className="font-mono text-emerald-700 font-semibold tabular-nums">
                      {analytics.eligibleSalaryCount} / {analytics.totalMembers} (
                      {analytics.eligibleSalaryPct}%)
                    </span>
                  </div>
                  <div className="h-2.5 w-full rounded bg-slate-100 overflow-hidden">
                    <div
                      style={{ width: `${analytics.eligibleSalaryPct}%` }}
                      className="h-full bg-emerald-600 rounded transition-all"
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-700">Total Pengajuan Req Gaji</span>
                    <span className="font-mono text-slate-600 tabular-nums">
                      Sudah {analytics.reqGajiCount} · Belum {analytics.belumReqGajiCount} (
                      {analytics.reqGajiPct}%)
                    </span>
                  </div>
                  <div className="h-2 w-full rounded bg-slate-100 overflow-hidden">
                    <div
                      style={{ width: `${analytics.reqGajiPct}%` }}
                      className="h-full bg-cyan-600 rounded transition-all"
                    />
                  </div>
                </div>
              </div>

              <div className="space-y-2.5 pt-1">
                {analytics.salaryByDivision.map((s) => (
                  <div key={s.division} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-slate-700">{s.division}</span>
                      <span className="font-mono font-semibold text-slate-900 tabular-nums">
                        {formatRupiah(s.eligibleSalary)}
                        <span className="text-[11px] font-normal text-slate-500 ms-1.5">
                          (Req: {formatRupiah(s.salary)})
                        </span>
                      </span>
                    </div>
                    <div className="h-2 w-full rounded bg-slate-100 overflow-hidden">
                      <div
                        style={{
                          width: `${Math.max(8, (s.eligibleSalary / analytics.maxDivSalary) * 100)}%`,
                        }}
                        className="h-full bg-amber-600 rounded"
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Row 3: Top Active & Top Alpa/Izin */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-3">
              <h3 className="text-base font-semibold text-slate-900">Anggota Paling Aktif Duty</h3>
              <div className="divide-y divide-slate-100">
                {analytics.topActive.map((st, idx) => (
                  <div key={st.member.id} className="py-2.5 flex items-center justify-between gap-2">
                    <div>
                      <div className="text-sm font-semibold text-slate-900">
                        {idx + 1}. {st.member.name}
                      </div>
                      <div className="text-xs text-slate-500">{st.member.rank}</div>
                    </div>
                    <div className="text-xs font-mono font-semibold text-emerald-700 tabular-nums">
                      {st.hadir} duty · {st.rate}%
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-3">
              <h3 className="text-base font-semibold text-slate-900">
                Catatan Alpa &amp; Izin Tertinggi
              </h3>
              <div className="divide-y divide-slate-100">
                {analytics.topAlpaIzin.map((st) => (
                  <div key={st.member.id} className="py-2.5 flex items-center justify-between gap-2">
                    <div>
                      <div className="text-sm font-semibold text-slate-900">{st.member.name}</div>
                      <div className="text-xs text-slate-500">{st.member.rank}</div>
                    </div>
                    <div className="text-xs font-mono font-semibold tabular-nums">
                      <span className="text-rose-600">Alpa {st.alpa}</span> ·{' '}
                      <span className="text-blue-600">Izin {st.izin}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Row 4: Daftar Siap Evaluasi & Peringatan Alpa */}
          <div className="rounded-xl border border-rose-200 bg-rose-50/30 p-6 space-y-4">
            <div>
              <h3 className="text-base font-semibold text-rose-800 flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-rose-600" />
                <span>
                  Daftar Siap Evaluasi &amp; Peringatan Alpa ({analytics.evaluationList.length}{' '}
                  anggota)
                </span>
              </h3>
              <p className="text-xs text-slate-600 mt-1">
                Menampilkan anggota dengan minimal 1 catatan Alpa atau tingkat kehadiran di bawah
                75% pada periode ini.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              {analytics.evaluationList.slice(0, 24).map((st) => (
                <div
                  key={st.member.id}
                  className="rounded-lg border border-slate-200 bg-white p-4 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-slate-900 truncate">
                      {st.member.name}
                    </div>
                    <div className="text-xs text-slate-500 font-mono truncate">
                      {st.member.badgeId} · {st.member.rank}
                    </div>
                    <div className="text-xs font-mono font-semibold text-rose-600 mt-1 tabular-nums">
                      {st.alpa} Alpa · Kehadiran {st.rate}%
                    </div>
                  </div>
                  <HapticButton
                    haptic="tap"
                    onClick={() => {
                      handleSelectDutyRegisteredMember(st.member.id);
                      setActiveTab('duty_manual');
                    }}
                    className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 shrink-0"
                  >
                    Sorot
                  </HapticButton>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: DUTY MANUAL (Exact Layout from image_e55fbf42.png) */}
      {activeTab === 'duty_manual' && (
        <div className="space-y-6">
          <form
            onSubmit={handleSaveDutyManual}
            className="rounded-xl border border-slate-200 bg-white p-6 space-y-5"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
              <div>
                <h3 className="text-base font-semibold text-slate-900">
                  Input Duty &amp; Absensi Manual oleh Atasan
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Pilih anggota terdaftar (urutan kode terbaru) atau isi kode baru untuk mencatat
                  duty harian secara langsung.
                </p>
              </div>
              <HapticButton
                haptic="tap"
                onClick={handleUseNewCode}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-700 whitespace-nowrap shrink-0"
              >
                <Sparkles className="w-3.5 h-3.5 text-slate-600" />
                <span>Pakai Kode Baru ({nextSamdCode})</span>
              </HapticButton>
            </div>

            <div className="max-w-md">
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Pilih Anggota Terdaftar (Urutan Kode Terbaru)
              </label>
              <select
                value={selectedDutyMemberId}
                onChange={(e) => handleSelectDutyRegisteredMember(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 focus:border-cyan-600 focus:outline-none"
              >
                <option value="">-- Input anggota baru / pilih dari daftar --</option>
                {membersSortedNewestCode.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.badgeId} — {m.name} ({m.rank})
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Kode Anggota
                </label>
                <input
                  required
                  value={dutyBadgeCode}
                  onChange={(e) => setDutyBadgeCode(e.target.value)}
                  placeholder={nextSamdCode}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono focus:border-cyan-600 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Nama Lengkap
                </label>
                <input
                  required
                  value={dutyMemberName}
                  onChange={(e) => setDutyMemberName(e.target.value)}
                  placeholder="Nama anggota"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-cyan-600 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Divisi</label>
                <select
                  value={dutyDivision}
                  onChange={(e) => setDutyDivision(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-cyan-600 focus:outline-none"
                >
                  {DIVISION_OPTIONS.map((div) => (
                    <option key={div} value={div}>
                      {div}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Tanggal Duty
                </label>
                <input
                  type="date"
                  required
                  value={dutyDate}
                  onChange={(e) => setDutyDate(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono focus:border-cyan-600 focus:outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Shift</label>
                <select
                  value={dutyShift}
                  onChange={(e) => setDutyShift(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-cyan-600 focus:outline-none"
                >
                  {SHIFT_OPTIONS.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>
              <div className="lg:col-span-1">
                <label className="block text-xs font-semibold text-slate-700 mb-1">Tugas Duty</label>
                <input
                  value={dutyTask}
                  onChange={(e) => setDutyTask(e.target.value)}
                  placeholder="Mis. Piket Pos Utama & Laporan Operasional"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-cyan-600 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Jam Masuk</label>
                <input
                  type="time"
                  value={dutyCheckIn}
                  onChange={(e) => setDutyCheckIn(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono focus:border-cyan-600 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Jam Keluar</label>
                <input
                  type="time"
                  value={dutyCheckOut}
                  onChange={(e) => setDutyCheckOut(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono focus:border-cyan-600 focus:outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-end">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Status Kehadiran
                </label>
                <select
                  value={dutyStatus}
                  onChange={(e) => setDutyStatus(e.target.value as AttendanceStatus)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-cyan-600 focus:outline-none"
                >
                  <option value="HADIR">Hadir</option>
                  <option value="TERLAMBAT">Terlambat</option>
                  <option value="IZIN">Izin</option>
                  <option value="CUTI">Cuti</option>
                  <option value="ABSEN">Alpa / Absen</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Catatan Atasan
                </label>
                <input
                  value={dutyNotes}
                  onChange={(e) => setDutyNotes(e.target.value)}
                  placeholder="Opsional, mis. Tugas selesai lengkap"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-cyan-600 focus:outline-none"
                />
              </div>
              <div>
                <HapticButton
                  type="submit"
                  haptic="confirm"
                  className="w-full inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-red-700 hover:bg-red-800 text-white text-sm font-semibold whitespace-nowrap"
                >
                  <Plus className="w-4 h-4" />
                  <span>Simpan Catatan Duty</span>
                </HapticButton>
              </div>
            </div>
          </form>

          {/* Duty History Filter & Cards */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="inline-flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg w-fit">
              {(['ALL', 'ACTIVE', 'COMPLETED'] as const).map((st) => (
                <HapticButton
                  key={st}
                  haptic="tap"
                  onClick={() => setDutyFilter(st)}
                  className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap ${
                    dutyFilter === st
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {st === 'ALL' ? `Semua (${duties.length})` : st === 'ACTIVE' ? 'Aktif' : 'Selesai'}
                </HapticButton>
              ))}
            </div>

            <div className="relative w-full sm:w-64">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                value={dutyQuery}
                onChange={(e) => setDutyQuery(e.target.value)}
                placeholder="Cari nama / sektor duty..."
                className="w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3 py-1.5 text-sm focus:border-cyan-600 focus:outline-none"
              />
            </div>
          </div>

          <div className="space-y-3">
            {filteredDuties.slice(0, 40).map((duty) => {
              const isEditingThis = editingDuty?.id === duty.id;
              const isConfirmingDelete = confirmDeleteDutyId === duty.id;
              const isBusy = savingDutyId === duty.id;

              return (
                <div
                  key={duty.id}
                  className="rounded-xl border border-slate-200 bg-white p-5 space-y-3"
                >
                  {isEditingThis && editingDuty ? (
                    <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 bg-slate-50 p-3.5 rounded-lg border border-slate-200 text-xs">
                      <div className="sm:col-span-2">
                        <label className="block font-semibold text-slate-600 mb-1">
                          Sektor / Tugas Duty
                        </label>
                        <input
                          value={editingDuty.sector}
                          onChange={(e) =>
                            setEditingDuty({ ...editingDuty, sector: e.target.value })
                          }
                          className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                        />
                      </div>
                      <div>
                        <label className="block font-semibold text-slate-600 mb-1">Shift</label>
                        <select
                          value={editingDuty.shift}
                          onChange={(e) =>
                            setEditingDuty({ ...editingDuty, shift: e.target.value })
                          }
                          className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                        >
                          {SHIFT_OPTIONS.map((s) => (
                            <option key={s} value={s}>
                              {s}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block font-semibold text-slate-600 mb-1">
                          Status Duty
                        </label>
                        <select
                          value={editingDuty.dutyState}
                          onChange={(e) =>
                            setEditingDuty({
                              ...editingDuty,
                              dutyState: e.target.value as 'ACTIVE' | 'COMPLETED',
                            })
                          }
                          className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                        >
                          <option value="ACTIVE">Aktif</option>
                          <option value="COMPLETED">Selesai</option>
                        </select>
                      </div>
                      <div>
                        <label className="block font-semibold text-slate-600 mb-1">
                          Durasi (Jam)
                        </label>
                        <input
                          type="number"
                          min={0.5}
                          max={24}
                          step={0.5}
                          value={editingDuty.durationHours}
                          onChange={(e) =>
                            setEditingDuty({
                              ...editingDuty,
                              durationHours: Number(e.target.value) || 1,
                            })
                          }
                          className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-mono"
                        />
                      </div>
                      <div>
                        <label className="block font-semibold text-slate-600 mb-1">
                          Pasien Ditangani
                        </label>
                        <input
                          type="number"
                          min={0}
                          max={200}
                          value={editingDuty.patientsHandled}
                          onChange={(e) =>
                            setEditingDuty({
                              ...editingDuty,
                              patientsHandled: Math.max(0, Number(e.target.value) || 0),
                            })
                          }
                          className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-mono"
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <label className="block font-semibold text-slate-600 mb-1">
                          Ringkasan / Catatan
                        </label>
                        <input
                          value={editingDuty.summary}
                          onChange={(e) =>
                            setEditingDuty({ ...editingDuty, summary: e.target.value })
                          }
                          className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                        />
                      </div>
                      <div className="sm:col-span-4 flex items-center justify-end gap-2 pt-1">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => setEditingDuty(null)}
                          className="px-3 py-1 rounded border border-slate-300 bg-white text-slate-600 text-xs font-medium cursor-pointer"
                        >
                          Batal
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={handleSaveEditDuty}
                          className="px-3 py-1 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
                        >
                          {isBusy ? 'Menyimpan...' : 'Simpan Duty'}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-slate-500 tabular-nums">
                          <span>{duty.badgeId}</span>
                          <span>·</span>
                          <span>{duty.sector}</span>
                          {duty.shift && (
                            <>
                              <span>·</span>
                              <span>{duty.shift}</span>
                            </>
                          )}
                          <span>·</span>
                          <span>
                            {duty.startedAt} → {duty.endedAt}
                          </span>
                        </div>
                        <div className="text-base font-semibold text-slate-900">
                          {duty.memberName}{' '}
                          <span className="text-xs font-normal text-slate-500">({duty.rank})</span>
                        </div>
                        <p className="text-sm text-slate-600">{duty.summary}</p>
                      </div>

                      <div className="flex sm:flex-col items-center sm:items-end justify-between gap-2 shrink-0">
                        <div className="text-xs font-mono tabular-nums text-slate-700">
                          {duty.durationHours} jam
                        </div>
                        <div className="flex items-center gap-1.5 whitespace-nowrap">
                          {duty.dutyState === 'ACTIVE' ? (
                            <HapticButton
                              type="button"
                              haptic="confirm"
                              disabled={isBusy}
                              onClick={() => handleCompleteDuty(duty.id)}
                              className="px-3 py-1.5 rounded-lg bg-cyan-600 hover:bg-cyan-700 text-white text-xs font-medium whitespace-nowrap"
                            >
                              Selesaikan Duty
                            </HapticButton>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 me-1">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              <span>Selesai</span>
                            </span>
                          )}
                          <HapticButton
                            type="button"
                            haptic="tap"
                            title="Edit catatan duty"
                            aria-label={`Edit duty ${duty.memberName}`}
                            disabled={isBusy}
                            onClick={() => {
                              setConfirmDeleteDutyId(null);
                              setEditingDuty({
                                id: duty.id,
                                sector: duty.sector,
                                shift: duty.shift || 'Shift Pagi',
                                durationHours: duty.durationHours,
                                patientsHandled: duty.patientsHandled,
                                dutyState: duty.dutyState,
                                summary: duty.summary,
                              });
                            }}
                            className="inline-flex items-center justify-center w-7 h-7 rounded-md border border-slate-200 bg-white text-slate-600 hover:border-cyan-500 hover:bg-cyan-50 hover:text-cyan-700 cursor-pointer"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </HapticButton>
                          {isConfirmingDelete ? (
                            <div className="inline-flex items-center gap-1 rounded-md border border-rose-200 bg-rose-50 px-1.5 py-0.5">
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleDeleteDuty(duty)}
                                className="px-2 py-0.5 rounded bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-semibold cursor-pointer"
                              >
                                {isBusy ? '...' : 'Hapus'}
                              </button>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => setConfirmDeleteDutyId(null)}
                                className="px-1.5 py-0.5 text-slate-600 hover:text-slate-900 text-[11px] font-medium cursor-pointer"
                              >
                                Batal
                              </button>
                            </div>
                          ) : (
                            <HapticButton
                              type="button"
                              haptic="tap"
                              title="Hapus catatan duty"
                              aria-label={`Hapus duty ${duty.memberName}`}
                              disabled={isBusy}
                              onClick={() => {
                                setEditingDuty(null);
                                setConfirmDeleteDutyId(duty.id);
                              }}
                              className="inline-flex items-center justify-center w-7 h-7 rounded-md border border-slate-200 bg-white text-rose-500 hover:border-rose-400 hover:bg-rose-50 hover:text-rose-700 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </HapticButton>
                          )}
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB 3: ANGGOTA MANUAL */}
      {activeTab === 'anggota_manual' && (
        <div className="space-y-6">
          <form
            onSubmit={handleAddManualMember}
            className="rounded-xl border border-slate-200 bg-white p-5 space-y-4"
          >
            <h3 className="text-sm font-semibold text-slate-900">
              Tambah Anggota Manual (Sinkron ke Struktur Anggota)
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <input
                required
                value={newMemberName}
                onChange={(e) => setNewMemberName(e.target.value)}
                placeholder="Nama & Username Anggota"
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-cyan-600 focus:outline-none"
              />
              <input
                required
                value={newMemberRank}
                onChange={(e) => setNewMemberRank(e.target.value)}
                placeholder="Pangkat (contoh: Dokter Gigi)"
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-cyan-600 focus:outline-none"
              />
              <select
                value={newMemberTier}
                onChange={(e) => setNewMemberTier(e.target.value as MemberRankTier)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-cyan-600 focus:outline-none"
              >
                <option value="command">Jajaran Komando</option>
                <option value="specialist">Dokter &amp; Spesialis</option>
                <option value="paramedic">Perawat &amp; EMS</option>
              </select>
              <select
                value={newMemberDivision}
                onChange={(e) => setNewMemberDivision(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-cyan-600 focus:outline-none"
              >
                {DIVISION_OPTIONS.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-center">
              <input
                type="text"
                inputMode="numeric"
                value={newMemberGajiAwal}
                onChange={(e) => setNewMemberGajiAwal(e.target.value)}
                placeholder="Gaji Awal (Rp, mis. 3500000)"
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono focus:border-cyan-600 focus:outline-none"
              />
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={newMemberReqGaji}
                  onChange={(e) => setNewMemberReqGaji(e.target.checked)}
                  className="w-4 h-4 accent-cyan-600 rounded"
                />
                <span>Centang Req Gaji (Masuk Rekap Gaji)</span>
              </label>
              <div className="flex items-center justify-between sm:justify-end gap-3">
                <span className="text-xs font-mono text-slate-500">Kode: {nextSamdCode}</span>
                <HapticButton
                  type="submit"
                  haptic="confirm"
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0B1F3A] text-white text-sm font-medium hover:bg-[#13325c] whitespace-nowrap"
                >
                  <Plus className="w-4 h-4" />
                  <span>Simpan Anggota</span>
                </HapticButton>
              </div>
            </div>
            {(() => {
              const rawNum = Math.max(
                0,
                Math.round(Number(newMemberGajiAwal.replace(/[^\d]/g, '')) || 0)
              );
              const preview = calculateSalaryTaxBreakdown(rawNum);
              if (rawNum <= 0) return null;
              return (
                <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-mono flex flex-wrap items-center justify-between gap-2">
                  <span className="text-slate-600">
                    Siklus Gaji: Setiap {SALARY_PAYOUT_CYCLE_WEEKS} Minggu · Bruto:{' '}
                    <strong className="text-slate-900">{formatRupiah(preview.grossSalary)}</strong>
                  </span>
                  <span className={preview.isTaxable ? 'text-amber-700 font-semibold' : 'text-slate-500'}>
                    {preview.isTaxable
                      ? `Pajak 15% (≥4 Jt): -${formatRupiah(preview.taxAmount)}`
                      : 'Bebas Pajak (<4 Jt)'}
                  </span>
                  <span className="text-emerald-700 font-semibold">
                    Gaji Bersih Cair: {formatRupiah(preview.netSalary)}
                  </span>
                </div>
              );
            })()}
          </form>

          <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Users className="w-4 h-4 text-[#0B1F3A]" />
                <h3 className="text-sm font-semibold text-slate-900">
                  Kontrol Status, Edit &amp; Gaji Anggota ({members.length} Personel)
                </h3>
              </div>
              <div className="relative w-full sm:w-64">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  value={memberSearchQuery}
                  onChange={(e) => setMemberSearchQuery(e.target.value)}
                  placeholder="Cari nama / kode SAMD..."
                  className="w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3 py-1.5 text-xs focus:border-cyan-600 focus:outline-none"
                />
              </div>
            </div>
            <div className="divide-y divide-slate-100">
              {filteredManualMembers.map((m) => {
                const isEditingThis = editingMember?.id === m.id;
                const isConfirmingDelete = confirmDeleteMemberId === m.id;
                const isBusy = savingMemberId === m.id;

                return (
                  <div key={m.id} className="py-3 space-y-2.5">
                    {isEditingThis && editingMember ? (
                      <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5 bg-slate-50 p-3.5 rounded-lg border border-slate-200 text-xs">
                        <div className="sm:col-span-2">
                          <label className="block font-semibold text-slate-600 mb-1">
                            Nama Anggota
                          </label>
                          <input
                            value={editingMember.name}
                            onChange={(e) =>
                              setEditingMember({ ...editingMember, name: e.target.value })
                            }
                            className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                          />
                        </div>
                        <div>
                          <label className="block font-semibold text-slate-600 mb-1">
                            Kode Badge
                          </label>
                          <input
                            value={editingMember.badgeId}
                            onChange={(e) =>
                              setEditingMember({ ...editingMember, badgeId: e.target.value })
                            }
                            className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-mono"
                          />
                        </div>
                        <div>
                          <label className="block font-semibold text-slate-600 mb-1">Status</label>
                          <select
                            value={editingMember.status}
                            onChange={(e) =>
                              setEditingMember({ ...editingMember, status: e.target.value })
                            }
                            className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                          >
                            <option value="On Duty">On Duty</option>
                            <option value="Standby">Standby</option>
                            <option value="Izin">Izin</option>
                            <option value="Off Duty">Off Duty</option>
                            <option value="Belum Masuk EMS">Belum Masuk EMS</option>
                          </select>
                        </div>
                        <div>
                          <label className="block font-semibold text-slate-600 mb-1">Pangkat</label>
                          <input
                            value={editingMember.rank}
                            onChange={(e) =>
                              setEditingMember({ ...editingMember, rank: e.target.value })
                            }
                            className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                          />
                        </div>
                        <div>
                          <label className="block font-semibold text-slate-600 mb-1">Tier</label>
                          <select
                            value={editingMember.rankTier}
                            onChange={(e) =>
                              setEditingMember({
                                ...editingMember,
                                rankTier: e.target.value as MemberRankTier,
                              })
                            }
                            className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                          >
                            <option value="command">Jajaran Komando</option>
                            <option value="specialist">Dokter &amp; Spesialis</option>
                            <option value="paramedic">Perawat &amp; EMS</option>
                          </select>
                        </div>
                        <div className="sm:col-span-2">
                          <label className="block font-semibold text-slate-600 mb-1">Divisi</label>
                          <input
                            value={editingMember.division}
                            onChange={(e) =>
                              setEditingMember({ ...editingMember, division: e.target.value })
                            }
                            className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                          />
                        </div>
                        <div>
                          <label className="block font-semibold text-slate-600 mb-1">
                            Gaji Awal (Rp)
                          </label>
                          <input
                            type="number"
                            min={0}
                            step={50000}
                            value={editingMember.gajiAwalNum}
                            onChange={(e) =>
                              setEditingMember({
                                ...editingMember,
                                gajiAwalNum: Math.max(0, Number(e.target.value) || 0),
                              })
                            }
                            className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-mono"
                          />
                        </div>
                        <div>
                          <label className="block font-semibold text-slate-600 mb-1">
                            Bonus (Rp)
                          </label>
                          <input
                            type="number"
                            min={0}
                            step={50000}
                            value={editingMember.bonusNum}
                            onChange={(e) =>
                              setEditingMember({
                                ...editingMember,
                                bonusNum: Math.max(0, Number(e.target.value) || 0),
                              })
                            }
                            className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-mono"
                          />
                        </div>
                        <div>
                          <label className="block font-semibold text-slate-600 mb-1">
                            Potongan (Rp)
                          </label>
                          <input
                            type="number"
                            min={0}
                            step={50000}
                            value={editingMember.potonganNum}
                            onChange={(e) =>
                              setEditingMember({
                                ...editingMember,
                                potonganNum: Math.max(0, Number(e.target.value) || 0),
                              })
                            }
                            className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-mono"
                          />
                        </div>
                        <div className="flex flex-col justify-end">
                          <label className="inline-flex items-center gap-2 font-semibold text-slate-700 cursor-pointer pb-1.5">
                            <input
                              type="checkbox"
                              checked={editingMember.reqGaji}
                              onChange={(e) =>
                                setEditingMember({ ...editingMember, reqGaji: e.target.checked })
                              }
                              className="w-4 h-4 accent-emerald-600 rounded"
                            />
                            <span>Req Gaji</span>
                          </label>
                        </div>
                        <div className="sm:col-span-4 flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-200">
                          {(() => {
                            const editGross = Math.max(
                              0,
                              editingMember.gajiAwalNum +
                                editingMember.bonusNum -
                                editingMember.potonganNum
                            );
                            const editBreakdown = calculateSalaryTaxBreakdown(editGross);
                            return (
                              <span className="font-mono text-slate-700">
                                Bruto: <strong>{formatRupiah(editBreakdown.grossSalary)}</strong> ·{' '}
                                <span
                                  className={
                                    editBreakdown.isTaxable ? 'text-amber-700 font-semibold' : ''
                                  }
                                >
                                  Pajak 15%: -{formatRupiah(editBreakdown.taxAmount)}
                                </span>{' '}
                                · Gaji Bersih (3 Mgg):{' '}
                                <strong className="text-emerald-700">
                                  {formatRupiah(editBreakdown.netSalary)}
                                </strong>
                              </span>
                            );
                          })()}
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => setEditingMember(null)}
                              className="px-3 py-1 rounded border border-slate-300 bg-white text-slate-600 text-xs font-medium cursor-pointer"
                            >
                              Batal
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={handleSaveEditMember}
                              className="px-3 py-1 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
                            >
                              {isBusy ? 'Menyimpan...' : 'Simpan Perubahan'}
                            </button>
                          </div>
                        </div>
                      </div>
                    ) : (
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="min-w-0">
                          {(() => {
                            const memBreakdown = resolveMemberSalaryBreakdown(m);
                            return (
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="text-sm font-semibold text-slate-900">{m.name}</span>
                                <span className="text-xs font-mono font-semibold text-emerald-700 tabular-nums">
                                  Bersih {formatRupiah(memBreakdown.netSalary)}
                                </span>
                                {memBreakdown.isTaxable && (
                                  <span className="text-[11px] font-mono text-amber-700 tabular-nums">
                                    (Bruto {formatRupiah(memBreakdown.grossSalary)} · Pajak 15% -
                                    {formatRupiah(memBreakdown.taxAmount)})
                                  </span>
                                )}
                                <span
                                  className={`text-[11px] font-mono ${
                                    m.reqGaji
                                      ? getEffectiveDutyCount(m) >= 3
                                        ? 'text-emerald-700 font-semibold'
                                        : 'text-amber-600'
                                      : 'text-slate-400'
                                  }`}
                                >
                                  {m.reqGaji
                                    ? getEffectiveDutyCount(m) >= 3
                                      ? '· Req & ≥3 Duty ✓'
                                      : `· Req (Duty ${getEffectiveDutyCount(m)}/3)`
                                    : '· Belum Req'}
                                </span>
                              </div>
                            );
                          })()}
                          <div className="text-xs text-slate-500 font-mono">
                            {m.badgeId} · {m.rank} · {m.division} · Duty {getEffectiveDutyCount(m)}{' '}
                            · Izin {getEffectiveIzinCount(m)} · Alpa {getEffectiveAlpaCount(m)}
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 whitespace-nowrap shrink-0">
                          <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                          <select
                            aria-label={`Status tugas ${m.name}`}
                            disabled={isBusy}
                            value={m.status}
                            onChange={(e) => handleUpdateMemberStatus(m.id, e.target.value)}
                            className="rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-800"
                          >
                            <option value="On Duty">On Duty</option>
                            <option value="Standby">Standby</option>
                            <option value="Izin">Izin</option>
                            <option value="Off Duty">Off Duty</option>
                            <option value="Belum Masuk EMS">Belum Masuk EMS</option>
                          </select>
                          <HapticButton
                            type="button"
                            haptic="tap"
                            title="Edit data & gaji anggota"
                            aria-label={`Edit anggota ${m.name}`}
                            disabled={isBusy}
                            onClick={() => {
                              setConfirmDeleteMemberId(null);
                              setEditingMember({
                                id: m.id,
                                name: m.name,
                                badgeId: m.badgeId,
                                rank: m.rank,
                                rankTier: m.rankTier,
                                division: m.division,
                                status: m.status,
                                reqGaji: Boolean(m.reqGaji),
                                gajiAwalNum: m.gajiAwalNum ?? m.totalSalaryNum ?? 0,
                                bonusNum: m.bonusNum ?? 0,
                                potonganNum: m.potonganNum ?? 0,
                              });
                            }}
                            className="inline-flex items-center justify-center w-7 h-7 rounded-md border border-slate-200 bg-white text-slate-600 hover:border-cyan-500 hover:bg-cyan-50 hover:text-cyan-700 cursor-pointer"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </HapticButton>
                          {isConfirmingDelete ? (
                            <div className="inline-flex items-center gap-1 rounded-md border border-rose-200 bg-rose-50 px-1.5 py-0.5">
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleDeleteMember(m)}
                                className="px-2 py-0.5 rounded bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-semibold cursor-pointer"
                              >
                                {isBusy ? '...' : 'Hapus'}
                              </button>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => setConfirmDeleteMemberId(null)}
                                className="px-1.5 py-0.5 text-slate-600 hover:text-slate-900 text-[11px] font-medium cursor-pointer"
                              >
                                Batal
                              </button>
                            </div>
                          ) : (
                            <HapticButton
                              type="button"
                              haptic="tap"
                              title="Hapus anggota"
                              aria-label={`Hapus anggota ${m.name}`}
                              disabled={isBusy}
                              onClick={() => {
                                setEditingMember(null);
                                setConfirmDeleteMemberId(m.id);
                              }}
                              className="inline-flex items-center justify-center w-7 h-7 rounded-md border border-slate-200 bg-white text-rose-500 hover:border-rose-400 hover:bg-rose-50 hover:text-rose-700 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </HapticButton>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: UPLOAD CSV (Exact Layout from image_8777bd99.png & image_09b5a4be.png) */}
      {activeTab === 'upload_csv' && (
        <div className="space-y-6">
          <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-5">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-slate-100 pb-4">
              <div>
                <h3 className="text-base font-semibold text-slate-900">
                  Upload Laporan Absensi &amp; Duty SAMD (CSV)
                </h3>
                <p className="text-xs text-slate-500 mt-1">
                  Mendukung langsung file ekspor Google Sheets SAMD (NO, NAMA, REQ GAJI, PANGKAT,
                  TANGGAL, TOTAL, SALARY) dengan ikon ✅ 📝 ❌ maupun CSV pasien.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <HapticButton
                  haptic="tap"
                  onClick={() => handleDownloadCsvTemplate('members')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Unduh Template SAMD</span>
                </HapticButton>
                <HapticButton
                  haptic="tap"
                  onClick={() => handleDownloadCsvTemplate('patients')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Template Pasien</span>
                </HapticButton>
                <HapticButton
                  haptic="confirm"
                  disabled={csvUploading}
                  onClick={handleResetSampleCsv}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-rose-200 bg-rose-50 text-xs font-semibold text-rose-700 hover:bg-rose-100"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Muat Data Contoh</span>
                </HapticButton>
              </div>
            </div>

            {/* Cloud Sync AI Studio <-> Vercel Banner */}
            <div
              className={`rounded-xl border px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                cloudUser && cloudAdminAccess.isAdmin
                  ? 'border-emerald-200 bg-emerald-50/50'
                  : 'border-amber-200 bg-amber-50/60'
              }`}
            >
              <div className="flex items-start gap-2.5 text-xs">
                {cloudUser && cloudAdminAccess.isAdmin ? (
                  <Cloud className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                ) : (
                  <CloudOff className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                )}
                <div>
                  <div className="font-semibold text-slate-900">
                    {cloudUser && cloudAdminAccess.isAdmin
                      ? `Cloud Sync Lintas Deployment Aktif (${cloudAdminAccess.resolvedEmail || getResolvedCloudUserEmail(cloudUser) || 'Admin'})`
                      : 'Aktifkan Cloud Sync Lintas Deployment (AI Studio ↔ Vercel)'}
                  </div>
                  <p className="text-[11px] text-slate-600 mt-0.5">
                    {cloudUser && cloudAdminAccess.isAdmin
                      ? `Setiap upload CSV, rollback, & edit anggota otomatis tersimpan di Firestore${cloudMeta ? ` (Versi #${cloudMeta.syncVersion} · ${cloudMeta.totalMembers} anggota)` : ''} dan ikut tampil di Vercel secara real-time.`
                      : 'Masuk dengan akun Google Admin agar setiap upload CSV & rollback di AI Studio otomatis tersinkron ke Vercel dan sebaliknya.'}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {cloudUser && cloudAdminAccess.isAdmin ? (
                  <>
                    <HapticButton
                      type="button"
                      haptic="sync"
                      disabled={cloudSyncBusy}
                      onClick={handlePushActiveRosterToCloud}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${cloudSyncBusy ? 'animate-spin' : ''}`} />
                      <span>Push Data Aktif ke Cloud</span>
                    </HapticButton>
                    <HapticButton
                      type="button"
                      haptic="tap"
                      disabled={cloudSyncBusy}
                      onClick={handleDisconnectCloudSync}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-medium"
                    >
                      <span>Putus</span>
                    </HapticButton>
                  </>
                ) : (
                  <HapticButton
                    type="button"
                    haptic="confirm"
                    disabled={cloudSyncBusy}
                    onClick={handleConnectCloudSync}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#0B1F3A] hover:bg-[#13325c] text-white text-xs font-semibold"
                  >
                    <Cloud className="w-3.5 h-3.5" />
                    <span>{cloudSyncBusy ? 'Menghubungkan...' : 'Hubungkan Google Cloud Sync'}</span>
                  </HapticButton>
                )}
              </div>
            </div>

            {/* Auto-Sync Bar */}
            <label className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50/70 px-4 py-2.5 cursor-pointer">
              <span className="inline-flex items-center gap-2 text-xs font-semibold text-slate-800">
                <input
                  type="checkbox"
                  checked={csvAutoSync}
                  onChange={(e) => setCsvAutoSync(e.target.checked)}
                  className="w-4 h-4 accent-red-700 rounded"
                />
                <span>Auto-Sync Otomatis Saat Pilih, Drop, atau Tempel CSV</span>
              </span>
              <span className="text-xs text-slate-500">
                {csvAutoSync
                  ? 'Aktif — CSV langsung tersinkron & mereset tampilan terbaru'
                  : 'Mode Pratinjau — Klik Publikasikan setelah memeriksa CSV'}
              </span>
            </label>

            {/* Side-by-Side Dropzone + Direct Paste Textarea */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              <div className="space-y-3">
                <label className="block rounded-xl border-2 border-dashed border-slate-300 hover:border-cyan-600 bg-slate-50/70 p-8 text-center cursor-pointer transition-colors">
                  <input
                    type="file"
                    accept=".csv,text/csv"
                    className="sr-only"
                    onChange={(e) => handleCsvFileSelected(e.target.files?.[0])}
                  />
                  <FileSpreadsheet className="w-9 h-9 text-slate-400 mx-auto mb-2.5" />
                  <div className="text-sm font-semibold text-slate-800">
                    Pilih atau Tarik &amp; Lepas File CSV SAMD di sini
                  </div>
                  <p className="text-xs text-slate-500 mt-1">
                    Langsung membaca &amp; menyinkronkan otomatis ke seluruh dashboard dan struktur
                    anggota
                  </p>
                </label>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Nama File
                    </label>
                    <input
                      value={csvFileName}
                      onChange={(e) => setCsvFileName(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs focus:border-cyan-600 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Tanggal Mulai Sheet
                    </label>
                    <input
                      type="date"
                      value={csvSheetStartDate}
                      onChange={(e) => setCsvSheetStartDate(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-mono focus:border-cyan-600 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Label Periode
                    </label>
                    <input
                      value={csvPeriodLabel}
                      onChange={(e) => setCsvPeriodLabel(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs focus:border-cyan-600 focus:outline-none"
                    />
                  </div>
                </div>
              </div>

              <div className="flex flex-col space-y-2">
                <label className="text-xs font-semibold text-slate-700">
                  Atau Tempel Isi File CSV SAMD Langsung
                </label>
                <textarea
                  rows={6}
                  value={csvRawText}
                  onChange={(e) => processCsvTextInput(e.target.value)}
                  placeholder={`NO,NAMA,REQ GAJI,PANGKAT,TANGGAL,,,,,,,TOTAL,,,SALARY,,,\n,,,,29,30,1,2,3,4,5,DUTY,CUTI,ABSEN,GAJI AWAL,POTONGAN,BONUS,TOTAL\n1,Charles Carrington ( bane.89 ),✅,🩺〢Wakil Kepala Rumah Sakit,✅,✅,,,,,,0,0,0,"Rp.10,000,000",Rp.0,Rp.0,"Rp.10,000,000"`}
                  className="flex-1 rounded-xl border border-slate-300 px-3 py-2.5 text-xs font-mono text-slate-700 focus:border-cyan-600 focus:outline-none"
                />
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <select
                    value={csvImportMode}
                    onChange={(e) => setCsvImportMode(e.target.value as 'replace' | 'merge')}
                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700"
                  >
                    <option value="replace">Mode: Ganti Roster Periode Terbaru</option>
                    <option value="merge">Mode: Gabungkan dengan Roster Saat Ini</option>
                  </select>

                  {!csvAutoSync && csvRawText.trim() && (
                    <HapticButton
                      haptic="confirm"
                      disabled={csvUploading}
                      onClick={() =>
                        publishCsvPayload(
                          csvRawText,
                          csvTarget,
                          csvFileName,
                          csvPeriodLabel,
                          csvSheetStartDate
                        )
                      }
                      className="px-4 py-1.5 rounded-lg bg-[#0B1F3A] text-white text-xs font-semibold"
                    >
                      {csvUploading ? 'Menyinkronkan...' : 'Publikasikan CSV'}
                    </HapticButton>
                  )}
                </div>
              </div>
            </div>
          </div>

          {(csvMemberPreview || lastCsvImportSummary) && (
            <div className="rounded-xl border border-emerald-200/80 bg-emerald-50/30 p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-emerald-200/60 pb-3">
                <div>
                  <h4 className="text-sm font-semibold text-slate-900">
                    {csvMemberPreview
                      ? `Pratinjau Deteksi CSV (${csvMemberPreview.summary.totalRows} baris)`
                      : `Hasil Sinkronisasi CSV: ${lastCsvImportSummary?.fileName} (${lastCsvImportSummary?.summary.totalRows} baris)`}
                  </h4>
                  <p className="text-xs text-slate-600 mt-0.5 font-mono">
                    Format:{' '}
                    {(csvMemberPreview?.summary ?? lastCsvImportSummary?.summary)?.detectedFormat ===
                    'samd_absensi'
                      ? 'Absensi & Gaji SAMD (✅ 📝 ❌ + SALARY)'
                      : 'Roster Standar'}{' '}
                    {(csvMemberPreview?.summary ?? lastCsvImportSummary?.summary)?.dateLabels
                      ?.length
                      ? `· Tanggal: ${(csvMemberPreview?.summary ?? lastCsvImportSummary?.summary)?.dateLabels.join(', ')}`
                      : ''}
                  </p>
                </div>
                <span className="text-xs font-mono text-slate-600 tabular-nums">
                  Hadir {(csvMemberPreview?.summary ?? lastCsvImportSummary?.summary)?.hadirCount ?? 0}{' '}
                  · Izin {(csvMemberPreview?.summary ?? lastCsvImportSummary?.summary)?.izinCount ?? 0}{' '}
                  · Alpa {(csvMemberPreview?.summary ?? lastCsvImportSummary?.summary)?.absenCount ?? 0}
                </span>
              </div>

              {(() => {
                const s = (csvMemberPreview?.summary ?? lastCsvImportSummary?.summary)!;
                const eligTax = s.eligibleTaxTotal ?? 0;
                const eligNet = s.eligibleNetSalaryTotal ?? Math.max(0, s.eligibleSalaryTotal - eligTax);
                const reqNet = s.totalNetSalaryReqGaji ?? s.totalSalaryReqGaji;
                const allTax = s.allMembersTaxTotal ?? 0;
                const allNet = s.allMembersNetSalaryTotal ?? Math.max(0, s.allMembersSalaryTotal - allTax);
                return (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                    <div className="rounded-lg border border-emerald-200 bg-white p-3.5">
                      <div className="text-slate-500">
                        Gaji Bersih / {SALARY_PAYOUT_CYCLE_WEEKS} Minggu (Req &amp; ≥3 Duty)
                      </div>
                      <div className="text-lg font-mono font-bold text-emerald-700 mt-1 tabular-nums">
                        {formatRupiah(eligNet)}
                      </div>
                      <div className="text-[11px] font-mono text-slate-500 mt-0.5 tabular-nums">
                        {s.eligibleSalaryCount} / {s.totalRows} anggota · Bruto{' '}
                        {formatRupiah(s.eligibleSalaryTotal)} · Pajak 15% -{formatRupiah(eligTax)}
                      </div>
                    </div>
                    <div className="rounded-lg border border-slate-200 bg-white p-3.5">
                      <div className="text-slate-500">Total Centang Req Gaji (Bersih)</div>
                      <div className="text-lg font-mono font-bold text-slate-900 mt-1 tabular-nums">
                        {formatRupiah(reqNet)}
                      </div>
                      <div className="text-[11px] font-mono text-slate-500 mt-0.5 tabular-nums">
                        {s.reqGajiCount} / {s.totalRows} anggota · Bruto{' '}
                        {formatRupiah(s.totalSalaryReqGaji)}
                      </div>
                    </div>
                    <div className="rounded-lg border border-slate-200 bg-white p-3.5">
                      <div className="text-slate-500">Seluruh Roster CSV (Bersih)</div>
                      <div className="text-lg font-mono font-bold text-[#0B1F3A] mt-1 tabular-nums">
                        {formatRupiah(allNet)}
                      </div>
                      <div className="text-[11px] font-mono text-slate-500 mt-0.5 tabular-nums">
                        Bruto {formatRupiah(s.allMembersSalaryTotal)} · Pajak 15% -
                        {formatRupiah(allTax)}
                      </div>
                    </div>
                  </div>
                );
              })()}
            </div>
          )}

          {!csvMemberPreview && !lastCsvImportSummary && (
            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <h4 className="text-sm font-semibold text-slate-900">
                  Ringkasan Data &amp; Gaji SAMD (Setiap {SALARY_PAYOUT_CYCLE_WEEKS} Minggu · Pajak 15% ≥ Rp4 Jt)
                </h4>
                <span className="text-xs font-mono text-slate-500 tabular-nums">
                  {analytics.totalMembers} personel aktif ({analytics.taxableMemberCount} kena pajak)
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <div className="rounded-lg border border-emerald-200/80 bg-emerald-50/40 p-3.5">
                  <div className="text-slate-600">
                    Gaji Bersih / {SALARY_PAYOUT_CYCLE_WEEKS} Minggu (Req &amp; ≥3 Duty)
                  </div>
                  <div className="text-lg font-mono font-bold text-emerald-700 mt-1 tabular-nums">
                    {formatRupiah(analytics.eligibleNetWeeklySalary)}
                  </div>
                  <div className="text-[11px] font-mono text-slate-500 mt-0.5 tabular-nums">
                    {analytics.eligibleSalaryCount} / {analytics.totalMembers} · Bruto{' '}
                    {formatRupiah(analytics.eligibleWeeklySalary)} · Pajak -
                    {formatRupiah(analytics.eligibleTaxTotal)}
                  </div>
                </div>
                <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3.5">
                  <div className="text-slate-600">Total Centang Req Gaji (Bersih)</div>
                  <div className="text-lg font-mono font-bold text-slate-900 mt-1 tabular-nums">
                    {formatRupiah(analytics.totalNetWeeklySalary)}
                  </div>
                  <div className="text-[11px] font-mono text-slate-500 mt-0.5 tabular-nums">
                    {analytics.reqGajiCount} / {analytics.totalMembers} · Bruto{' '}
                    {formatRupiah(analytics.totalWeeklySalary)}
                  </div>
                </div>
                <div className="rounded-lg border border-slate-200 bg-white p-3.5">
                  <div className="text-slate-600">Seluruh Roster (Bersih)</div>
                  <div className="text-lg font-mono font-bold text-[#0B1F3A] mt-1 tabular-nums">
                    {formatRupiah(analytics.allMembersNetSalaryTotal)}
                  </div>
                  <div className="text-[11px] font-mono text-slate-500 mt-0.5 tabular-nums">
                    Bruto {formatRupiah(analytics.allMembersSalaryTotal)} · Pajak 15% -
                    {formatRupiah(analytics.allMembersTaxTotal)}
                  </div>
                </div>
              </div>
            </div>
          )}

          {csvPatientPreview && !csvAutoSync && (
            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <h4 className="text-sm font-semibold text-slate-900">
                Pratinjau CSV Pasien ({csvPatientPreview.length} pasien)
              </h4>
            </div>
          )}

          {/* Riwayat Unggahan Laporan Duty (image_09b5a4be.png) */}
          <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-base font-semibold text-slate-900">
                  Riwayat Unggahan Laporan Duty
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Jejak batch laporan yang telah diunggah oleh atasan. Gunakan tombol Rollback untuk
                  membatalkan batch jika salah upload CSV.
                </p>
              </div>
              <span className="text-xs font-mono text-slate-500">{csvBatches.length} batch</span>
            </div>

            {csvBatches.length === 0 ? (
              <p className="text-xs text-slate-500 py-3">
                Belum ada unggahan CSV baru pada sesi server saat ini. Unggah CSV di atas untuk
                mencatat batch baru dengan fitur Rollback.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-start border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-500">
                      <th className="py-2.5 px-3 text-start font-medium">Nama File / Sumber</th>
                      <th className="py-2.5 px-3 text-start font-medium">Periode</th>
                      <th className="py-2.5 px-3 text-start font-medium">Jumlah Data</th>
                      <th className="py-2.5 px-3 text-start font-medium">Diunggah Oleh</th>
                      <th className="py-2.5 px-3 text-end font-medium">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {csvBatches.map((batch) => (
                      <tr key={batch.id} className="hover:bg-slate-50/60">
                        <td className="py-3 px-3 font-semibold text-slate-900">{batch.fileName}</td>
                        <td className="py-3 px-3 text-slate-600">{batch.periodLabel}</td>
                        <td className="py-3 px-3 font-mono text-slate-700">
                          {batch.rowCount} baris
                        </td>
                        <td className="py-3 px-3 text-slate-600">{batch.uploadedBy}</td>
                        <td className="py-3 px-3 text-end">
                          <HapticButton
                            haptic="alert"
                            disabled={csvUploading}
                            onClick={() => handleRollbackBatch(batch.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100 text-xs font-medium"
                          >
                            <RotateCcw className="w-3 h-3" />
                            <span>Rollback</span>
                          </HapticButton>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 5: LAPORAN BULANAN (Exact Layout from image_b2f2a78f.png & image_88c1bf82.png) */}
      {activeTab === 'laporan_bulanan' && (
        <div className="space-y-6">
          <div className="rounded-xl border border-slate-200 bg-white p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div>
              <h3 className="text-base font-semibold text-slate-900">
                Rekap &amp; Ekspor Laporan Bulanan Otomatis
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Menggabungkan seluruh catatan duty mingguan pada bulan terpilih ke dalam satu
                laporan ringkasan bulanan.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={selectedMonth}
                onChange={(e) => setSelectedMonth(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-800"
              >
                <option value="ALL">Semua Periode ({attendance.length} catatan)</option>
                {availableMonths.map((ym) => (
                  <option key={ym} value={ym}>
                    {ym}
                  </option>
                ))}
              </select>

              <HapticButton
                haptic="confirm"
                onClick={handleExportMonthlyCsv}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-red-700 hover:bg-red-800 text-white text-xs font-semibold whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export CSV Bulanan</span>
              </HapticButton>

              <HapticButton
                haptic="tap"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-medium whitespace-nowrap"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Cetak Laporan</span>
              </HapticButton>

              <HapticButton
                haptic="tap"
                onClick={() => setShowQuickAttForm((s) => !s)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-cyan-600/40 bg-cyan-50 text-xs font-medium text-cyan-800"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Catat Absen</span>
              </HapticButton>
            </div>
          </div>

          {showQuickAttForm && (
            <form
              onSubmit={handleLogAttendance}
              className="rounded-xl border border-slate-200 bg-white p-5 space-y-3"
            >
              <div className="text-sm font-semibold text-slate-900">Catat Absensi Cepat</div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <select
                  value={attMemberId}
                  onChange={(e) => setAttMemberId(e.target.value)}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                >
                  {members.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.badgeId} — {m.name}
                    </option>
                  ))}
                </select>
                <input
                  value={attShift}
                  onChange={(e) => setAttShift(e.target.value)}
                  placeholder="Shift"
                  className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
                <select
                  value={attStatus}
                  onChange={(e) => setAttStatus(e.target.value as AttendanceStatus)}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                >
                  <option value="HADIR">HADIR</option>
                  <option value="TERLAMBAT">TERLAMBAT</option>
                  <option value="IZIN">IZIN</option>
                  <option value="CUTI">CUTI</option>
                  <option value="ABSEN">ABSEN</option>
                </select>
                <HapticButton
                  type="submit"
                  haptic="confirm"
                  className="px-4 py-2 rounded-lg bg-[#0B1F3A] text-white text-sm font-medium"
                >
                  Simpan Absensi
                </HapticButton>
              </div>
              <input
                value={attNotes}
                onChange={(e) => setAttNotes(e.target.value)}
                placeholder="Catatan..."
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </form>
          )}

          {/* 4 Monthly KPIs */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <div className="text-xs font-medium text-slate-500">Anggota Tercatat</div>
              <div className="text-3xl font-bold text-slate-900 mt-1.5 font-mono tabular-nums">
                {monthlyFilteredStats.rows.length}
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <div className="text-xs font-medium text-slate-500">Total Catatan Duty</div>
              <div className="text-3xl font-bold text-slate-900 mt-1.5 font-mono tabular-nums">
                {monthlyFilteredStats.totalDuty}
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <div className="text-xs font-medium text-slate-500">Rata-Rata Kehadiran</div>
              <div className="text-3xl font-bold text-emerald-600 mt-1.5 font-mono tabular-nums">
                {monthlyFilteredStats.avgRate}%
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <div className="text-xs font-medium text-slate-500">
                Total Jam Duty &amp; Gaji ({SALARY_PAYOUT_CYCLE_WEEKS} Minggu)
              </div>
              <div className="text-3xl font-bold text-slate-900 mt-1.5 font-mono tabular-nums">
                {monthlyFilteredStats.totalJam} jam
              </div>
              <div className="text-xs text-emerald-700 font-semibold mt-1 font-mono tabular-nums">
                Bersih (≥3 Duty): {formatRupiah(monthlyFilteredStats.totalEligibleNetGaji)} (
                {monthlyFilteredStats.eligibleCount})
              </div>
              <div className="text-[11px] text-amber-700 font-mono tabular-nums">
                Pajak 15%: -{formatRupiah(monthlyFilteredStats.totalEligibleTax)} · Req Bersih:{' '}
                {formatRupiah(monthlyFilteredStats.totalReqGajiNet)}
              </div>
            </div>
          </div>

          {/* Ringkasan Kehadiran Anggota Table */}
          <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-semibold text-slate-900">
                  Ringkasan Kehadiran Anggota — {selectedMonth === 'ALL' ? 'Semua Periode' : selectedMonth}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Akumulasi hadir, izin, alpa, total jam duty, serta gaji bersih per{' '}
                  {SALARY_PAYOUT_CYCLE_WEEKS} minggu (pajak 15% untuk gaji ≥{' '}
                  {formatRupiah(SALARY_TAX_THRESHOLD)}).
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative w-52">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    value={monthlyQuery}
                    onChange={(e) => setMonthlyQuery(e.target.value)}
                    placeholder="Cari anggota..."
                    className="w-full rounded-lg border border-slate-300 bg-white pl-8 pr-3 py-1.5 text-xs focus:border-cyan-600 focus:outline-none"
                  />
                </div>
                <select
                  value={monthlyUnitFilter}
                  onChange={(e) => setMonthlyUnitFilter(e.target.value)}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700"
                >
                  <option value="ALL">Semua Unit</option>
                  {DIVISION_OPTIONS.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-start border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500">
                    <th className="py-2.5 px-3 text-start font-medium">Kode</th>
                    <th className="py-2.5 px-3 text-start font-medium">Nama Anggota</th>
                    <th className="py-2.5 px-3 text-start font-medium">Pangkat</th>
                    <th className="py-2.5 px-3 text-start font-medium">Req Gaji</th>
                    <th className="py-2.5 px-3 text-end font-medium">Hadir</th>
                    <th className="py-2.5 px-3 text-end font-medium">Telat</th>
                    <th className="py-2.5 px-3 text-end font-medium">Izin</th>
                    <th className="py-2.5 px-3 text-end font-medium">Alpa</th>
                    <th className="py-2.5 px-3 text-end font-medium">Total Jam</th>
                    <th className="py-2.5 px-3 text-end font-medium">Rate</th>
                    <th className="py-2.5 px-3 text-end font-medium">Gaji Bruto</th>
                    <th className="py-2.5 px-3 text-end font-medium">Pajak 15%</th>
                    <th className="py-2.5 px-3 text-end font-medium">Gaji Bersih (3 Mgg)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {monthlyFilteredStats.rows.map((r) => {
                    const breakdown = resolveMemberSalaryBreakdown(r.member);
                    return (
                      <tr key={r.member.id} className="hover:bg-slate-50/70">
                        <td className="py-3 px-3 font-mono text-slate-500 whitespace-nowrap">
                          {r.member.badgeId}
                        </td>
                        <td className="py-3 px-3 font-semibold text-slate-900">{r.member.name}</td>
                        <td className="py-3 px-3 text-slate-600">{r.member.rank}</td>
                        <td className="py-3 px-3">
                          <span
                            className={`font-semibold ${
                              r.member.reqGaji ? 'text-emerald-700' : 'text-slate-400'
                            }`}
                          >
                            {r.member.reqGaji ? 'Sudah' : 'Belum'}
                          </span>
                        </td>
                        <td className="py-3 px-3 text-end font-mono font-semibold text-emerald-700 tabular-nums">
                          {r.hadir}
                        </td>
                        <td className="py-3 px-3 text-end font-mono font-semibold text-amber-600 tabular-nums">
                          {r.telat}
                        </td>
                        <td className="py-3 px-3 text-end font-mono font-semibold text-blue-600 tabular-nums">
                          {r.izin}
                        </td>
                        <td className="py-3 px-3 text-end font-mono font-semibold text-rose-600 tabular-nums">
                          {r.alpa}
                        </td>
                        <td className="py-3 px-3 text-end font-mono text-slate-700 tabular-nums whitespace-nowrap">
                          {r.totalHours > 0 ? `${r.totalHours} jam` : '0 mnt'}
                        </td>
                        <td
                          className={`py-3 px-3 text-end font-mono font-semibold tabular-nums ${
                            r.rate >= 75 ? 'text-emerald-700' : 'text-rose-600'
                          }`}
                        >
                          {r.rate}%
                        </td>
                        <td className="py-3 px-3 text-end font-mono text-slate-600 tabular-nums whitespace-nowrap">
                          {formatRupiah(breakdown.grossSalary)}
                        </td>
                        <td className="py-3 px-3 text-end font-mono tabular-nums whitespace-nowrap">
                          {breakdown.isTaxable ? (
                            <span className="text-amber-700 font-semibold">
                              -{formatRupiah(breakdown.taxAmount)}
                            </span>
                          ) : (
                            <span className="text-slate-400">Rp0</span>
                          )}
                        </td>
                        <td className="py-3 px-3 text-end font-mono font-semibold text-emerald-700 tabular-nums whitespace-nowrap">
                          {formatRupiah(breakdown.netSalary)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 6: PENGAJUAN IZIN */}
      {activeTab === 'pengajuan_izin' && (
        <div className="space-y-6">
          <form
            onSubmit={handleSubmitIzin}
            className="rounded-xl border border-slate-200 bg-white p-5 space-y-4"
          >
            <h3 className="text-sm font-semibold text-slate-900">
              Catat / Setujui Pengajuan Izin &amp; Cuti Anggota
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <select
                value={izinMemberId}
                onChange={(e) => setIzinMemberId(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-cyan-600 focus:outline-none"
              >
                {members.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.badgeId} — {m.name}
                  </option>
                ))}
              </select>
              <select
                value={izinType}
                onChange={(e) => setIzinType(e.target.value as 'IZIN' | 'CUTI')}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-cyan-600 focus:outline-none"
              >
                <option value="IZIN">IZIN (Tidak Masuk Terjadwal)</option>
                <option value="CUTI">CUTI (Istirahat / Rotasi)</option>
              </select>
              <input
                type="date"
                value={izinDate}
                onChange={(e) => setIzinDate(e.target.value)}
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono focus:border-cyan-600 focus:outline-none"
              />
            </div>
            <div className="flex flex-col sm:flex-row gap-3">
              <input
                value={izinNotes}
                onChange={(e) => setIzinNotes(e.target.value)}
                placeholder="Alasan izin / keterangan cuti..."
                className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-cyan-600 focus:outline-none"
              />
              <HapticButton
                type="submit"
                haptic="confirm"
                className="px-4 py-2 rounded-lg bg-[#0B1F3A] text-white text-sm font-medium hover:bg-[#13325c] whitespace-nowrap"
              >
                Simpan Pengajuan Izin
              </HapticButton>
            </div>
          </form>

          <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
            <h3 className="text-sm font-semibold text-slate-900">
              Daftar Pengajuan Izin &amp; Cuti ({excusedRequests.length})
            </h3>
            {excusedRequests.length === 0 ? (
              <p className="text-sm text-slate-500">Belum ada catatan izin atau cuti.</p>
            ) : (
              <div className="divide-y divide-slate-100">
                {excusedRequests.map((req) => {
                  const isEditingThis = editingIzin?.id === req.id;
                  const isConfirmingDelete = confirmDeleteIzinId === req.id;
                  const isBusy = savingIzinId === req.id;

                  return (
                    <div key={req.id} className="py-3 space-y-2">
                      {isEditingThis && editingIzin ? (
                        <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5 bg-slate-50 p-3 rounded-lg border border-slate-200 text-xs">
                          <select
                            value={editingIzin.status}
                            onChange={(e) =>
                              setEditingIzin({
                                ...editingIzin,
                                status: e.target.value as AttendanceStatus,
                              })
                            }
                            className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold"
                          >
                            <option value="IZIN">IZIN</option>
                            <option value="CUTI">CUTI</option>
                            <option value="HADIR">HADIR (Ubah ke Hadir)</option>
                            <option value="TERLAMBAT">TERLAMBAT</option>
                            <option value="ABSEN">ABSEN</option>
                          </select>
                          <input
                            value={editingIzin.notes}
                            onChange={(e) =>
                              setEditingIzin({ ...editingIzin, notes: e.target.value })
                            }
                            placeholder="Catatan / alasan izin..."
                            className="sm:col-span-3 rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                          />
                          <div className="sm:col-span-4 flex justify-end gap-2">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => setEditingIzin(null)}
                              className="px-3 py-1 rounded border border-slate-300 bg-white text-slate-600 text-xs cursor-pointer"
                            >
                              Batal
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={handleSaveEditIzin}
                              className="px-3 py-1 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
                            >
                              {isBusy ? 'Menyimpan...' : 'Simpan'}
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                          <div>
                            <div className="text-sm font-semibold text-slate-900">
                              {req.memberName}
                            </div>
                            <div className="text-xs text-slate-500 font-mono">
                              {req.badgeId} · {req.rank} · {req.date}
                            </div>
                            <div className="text-xs text-slate-600 mt-1">{req.notes}</div>
                          </div>
                          <div className="inline-flex items-center gap-1.5 shrink-0 whitespace-nowrap">
                            <span className="text-xs font-mono font-semibold text-amber-700 me-1">
                              {req.status}
                            </span>
                            <HapticButton
                              type="button"
                              haptic="tap"
                              title="Edit catatan izin"
                              aria-label={`Edit izin ${req.memberName}`}
                              disabled={isBusy}
                              onClick={() => {
                                setConfirmDeleteIzinId(null);
                                setEditingIzin({
                                  id: req.id,
                                  status: req.status,
                                  notes: req.notes,
                                });
                              }}
                              className="inline-flex items-center justify-center w-7 h-7 rounded-md border border-slate-200 bg-white text-slate-600 hover:border-cyan-500 hover:bg-cyan-50 hover:text-cyan-700 cursor-pointer"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </HapticButton>
                            {isConfirmingDelete ? (
                              <div className="inline-flex items-center gap-1 rounded-md border border-rose-200 bg-rose-50 px-1.5 py-0.5">
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => handleDeleteIzin(req)}
                                  className="px-2 py-0.5 rounded bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-semibold cursor-pointer"
                                >
                                  {isBusy ? '...' : 'Hapus'}
                                </button>
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => setConfirmDeleteIzinId(null)}
                                  className="px-1.5 py-0.5 text-slate-600 hover:text-slate-900 text-[11px] font-medium cursor-pointer"
                                >
                                  Batal
                                </button>
                              </div>
                            ) : (
                              <HapticButton
                                type="button"
                                haptic="tap"
                                title="Hapus catatan izin"
                                aria-label={`Hapus izin ${req.memberName}`}
                                disabled={isBusy}
                                onClick={() => {
                                  setEditingIzin(null);
                                  setConfirmDeleteIzinId(req.id);
                                }}
                                className="inline-flex items-center justify-center w-7 h-7 rounded-md border border-slate-200 bg-white text-rose-500 hover:border-rose-400 hover:bg-rose-50 hover:text-rose-700 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </HapticButton>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 7: AKUN ATASAN & EDITOR WEBSITE UTAMA (Tanpa Kode Akses) */}
      {activeTab === 'akun_atasan' && (
        <div className="space-y-6">
          {/* 4 Role Summary Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <div className="text-xs font-bold text-rose-700">Kepala Rumah Sakit</div>
              <div className="text-xs text-slate-500 mt-1">
                Otoritas tertinggi &amp; pengelola akun atasan
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <div className="text-xs font-bold text-blue-700">Wakil Kepala Rumah Sakit</div>
              <div className="text-xs text-slate-500 mt-1">
                Wakil pimpinan, upload duty &amp; rekap penuh
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <div className="text-xs font-bold text-emerald-700">Konsultan Medis Utama</div>
              <div className="text-xs text-slate-500 mt-1">
                Pengawasan medis, duty &amp; evaluasi tim
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <div className="text-xs font-bold text-rose-700">Kepala Ruangan</div>
              <div className="text-xs text-slate-500 mt-1">
                Pengelolaan absensi &amp; laporan unit ruangan
              </div>
            </div>
          </div>

          {/* Tambah Akun Atasan Baru (Dengan Kode Akses Terenkripsi) */}
          <form
            onSubmit={handleCreateSupervisorAccount}
            className="rounded-xl border border-slate-200 bg-white p-6 space-y-4"
          >
            <h3 className="text-sm font-semibold text-slate-900">Tambah Akun Atasan Baru</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Nama Lengkap
                </label>
                <input
                  required
                  value={newAccName}
                  onChange={(e) => setNewAccName(e.target.value)}
                  placeholder="Mis. Charles Carrington"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-cyan-600 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Username</label>
                <input
                  value={newAccUsername}
                  onChange={(e) => setNewAccUsername(e.target.value)}
                  placeholder="Mis. bane.89"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-cyan-600 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Pangkat</label>
                <select
                  value={newAccRank}
                  onChange={(e) => setNewAccRank(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-cyan-600 focus:outline-none"
                >
                  {SUPERVISOR_RANKS.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Kode Akses
                </label>
                <input
                  type="password"
                  required
                  minLength={4}
                  value={newAccCode}
                  onChange={(e) => setNewAccCode(e.target.value)}
                  placeholder="Min. 4 karakter"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-cyan-600 focus:outline-none"
                />
              </div>
              <div>
                <HapticButton
                  type="submit"
                  haptic="confirm"
                  className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold whitespace-nowrap"
                >
                  <Plus className="w-4 h-4" />
                  <span>Buat Akun</span>
                </HapticButton>
              </div>
            </div>
          </form>

          {/* Daftar Akun Atasan Terdaftar */}
          <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-base font-semibold text-slate-900">
                  Daftar Akun Atasan Terdaftar
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Kelola akun pimpinan serta kode akses terenkripsi untuk masuk ke Portal Atasan.
                </p>
              </div>
              <span className="text-xs font-mono text-slate-500">
                {supervisorAccounts.length} akun
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-start border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500">
                    <th className="py-2.5 px-3 text-start font-medium">No</th>
                    <th className="py-2.5 px-3 text-start font-medium">Nama &amp; Username</th>
                    <th className="py-2.5 px-3 text-start font-medium">Pangkat</th>
                    <th className="py-2.5 px-3 text-start font-medium">Kode Akses</th>
                    <th className="py-2.5 px-3 text-start font-medium">Status</th>
                    <th className="py-2.5 px-3 text-end font-medium">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {supervisorAccounts.map((acc, index) => {
                    const isEditing = editingAccId === acc.id;
                    const isCurrentUser = supervisorName === `${acc.name} (${acc.rank})`;
                    const isBusy = savingAccountId === acc.id;
                    const isConfirmingDelete = confirmDeleteAccId === acc.id;

                    return (
                      <tr key={acc.id} className="hover:bg-slate-50/70">
                        <td className="py-3 px-3 font-mono text-slate-500">{index + 1}</td>
                        <td className="py-3 px-3">
                          {isEditing ? (
                            <div className="flex flex-col gap-1">
                              <input
                                value={editAccName}
                                onChange={(e) => setEditAccName(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') {
                                    e.preventDefault();
                                    handleSaveEditAccount(acc.id);
                                  } else if (e.key === 'Escape') {
                                    setEditingAccId(null);
                                  }
                                }}
                                placeholder="Nama lengkap"
                                className="rounded border border-slate-300 px-2 py-1 text-xs"
                              />
                              <input
                                value={editAccUsername}
                                onChange={(e) => setEditAccUsername(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') {
                                    e.preventDefault();
                                    handleSaveEditAccount(acc.id);
                                  } else if (e.key === 'Escape') {
                                    setEditingAccId(null);
                                  }
                                }}
                                placeholder="Username"
                                className="rounded border border-slate-300 px-2 py-1 text-xs font-mono"
                              />
                            </div>
                          ) : (
                            <div>
                              <div className="font-semibold text-slate-900">
                                {acc.name}
                                {isCurrentUser && (
                                  <span className="ms-1.5 text-[10px] font-mono text-cyan-700">
                                    (Aktif)
                                  </span>
                                )}
                              </div>
                              <div className="text-slate-500 font-mono">
                                ( {acc.username} )
                              </div>
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-3">
                          {isEditing ? (
                            <select
                              value={editAccRank}
                              onChange={(e) => setEditAccRank(e.target.value)}
                              className="rounded border border-slate-300 bg-white px-2 py-1 text-xs"
                            >
                              {SUPERVISOR_RANKS.map((r) => (
                                <option key={r} value={r}>
                                  {r}
                                </option>
                              ))}
                            </select>
                          ) : (
                            <span
                              className={`font-semibold ${
                                acc.rank.includes('Wakil')
                                  ? 'text-blue-700'
                                  : acc.rank.includes('Konsultan')
                                    ? 'text-emerald-700'
                                    : 'text-rose-700'
                              }`}
                            >
                              {acc.rank}
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-3">
                          {isEditing ? (
                            <input
                              type="password"
                              value={editAccCode}
                              onChange={(e) => setEditAccCode(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  handleSaveEditAccount(acc.id);
                                } else if (e.key === 'Escape') {
                                  setEditingAccId(null);
                                }
                              }}
                              placeholder="Kode baru (opsional)"
                              className="rounded border border-slate-300 px-2 py-1 text-xs w-36"
                            />
                          ) : (
                            <span
                              className={`font-medium ${
                                acc.hasAccessCode ? 'text-emerald-700' : 'text-amber-700'
                              }`}
                            >
                              {acc.hasAccessCode ? 'Terenkripsi · Aktif' : 'Belum Diatur'}
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-3">
                          {isEditing ? (
                            <select
                              value={editAccStatus}
                              onChange={(e) =>
                                setEditAccStatus(e.target.value as 'Aktif' | 'Nonaktif')
                              }
                              className="rounded border border-slate-300 bg-white px-2 py-1 text-xs"
                            >
                              <option value="Aktif">Aktif</option>
                              <option value="Nonaktif">Nonaktif</option>
                            </select>
                          ) : (
                            <span
                              className={`font-semibold ${
                                acc.status === 'Aktif' ? 'text-emerald-700' : 'text-slate-400'
                              }`}
                            >
                              {acc.status}
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-3 text-end whitespace-nowrap">
                          <div className="inline-flex items-center justify-end gap-1.5 whitespace-nowrap">
                            {isEditing ? (
                              <>
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => handleSaveEditAccount(acc.id)}
                                  className="px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-[11px] font-semibold cursor-pointer"
                                >
                                  {isBusy ? 'Menyimpan...' : 'Simpan'}
                                </button>
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => {
                                    setEditingAccId(null);
                                    setEditAccCode('');
                                  }}
                                  className="px-2 py-1 rounded border border-slate-300 bg-white hover:bg-slate-50 text-slate-600 text-[11px] font-medium cursor-pointer"
                                >
                                  Batal
                                </button>
                              </>
                            ) : (
                              <button
                                type="button"
                                title="Edit akun"
                                aria-label={`Edit akun ${acc.name}`}
                                disabled={isBusy}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  triggerHaptic('tap');
                                  setConfirmDeleteAccId(null);
                                  setEditingAccId(acc.id);
                                  setEditAccName(acc.name);
                                  setEditAccUsername(acc.username);
                                  setEditAccRank(acc.rank);
                                  setEditAccStatus(acc.status);
                                  setEditAccCode('');
                                }}
                                className="inline-flex items-center justify-center w-7 h-7 rounded-md border border-slate-200 bg-white text-slate-600 hover:border-cyan-500 hover:bg-cyan-50 hover:text-cyan-700 cursor-pointer transition-colors"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                            )}

                            {isConfirmingDelete ? (
                              <div className="inline-flex items-center gap-1 rounded-md border border-rose-200 bg-rose-50 px-1.5 py-0.5">
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleDeleteAccount(acc);
                                  }}
                                  className="px-2 py-0.5 rounded bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-semibold cursor-pointer"
                                >
                                  {isBusy ? '...' : 'Hapus'}
                                </button>
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setConfirmDeleteAccId(null);
                                  }}
                                  className="px-1.5 py-0.5 rounded text-slate-600 hover:text-slate-900 text-[11px] font-medium cursor-pointer"
                                >
                                  Batal
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                title={
                                  isCurrentUser
                                    ? 'Akun aktif sedang digunakan'
                                    : 'Hapus akun'
                                }
                                aria-label={`Hapus akun ${acc.name}`}
                                disabled={isBusy}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  triggerHaptic('tap');
                                  if (isCurrentUser) {
                                    setDataError(
                                      'Akun yang sedang aktif login tidak dapat dihapus langsung agar sesi Anda tetap aktif.'
                                    );
                                    return;
                                  }
                                  setEditingAccId(null);
                                  setConfirmDeleteAccId(acc.id);
                                }}
                                className={`inline-flex items-center justify-center w-7 h-7 rounded-md border cursor-pointer transition-colors ${
                                  isCurrentUser
                                    ? 'border-slate-100 bg-slate-50 text-slate-300 hover:text-slate-400'
                                    : 'border-slate-200 bg-white text-rose-500 hover:border-rose-400 hover:bg-rose-50 hover:text-rose-700'
                                }`}
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Editor Informasi Website Utama (Live Sync) */}
          {siteConfig && (
            <form
              onSubmit={handleSaveSiteConfig}
              className="rounded-xl border border-slate-200 bg-white p-6 space-y-5"
            >
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
                <div>
                  <h3 className="text-base font-semibold text-slate-900">
                    Editor Informasi Website Utama (Live Sync)
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Perubahan di bawah langsung diperbarui ke halaman utama website untuk seluruh
                    pasien.
                  </p>
                </div>
                <HapticButton
                  haptic="tap"
                  onClick={handleResetSiteConfig}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Reset Default</span>
                </HapticButton>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Nama Brand Header
                  </label>
                  <input
                    value={siteConfig.departmentName}
                    onChange={(e) =>
                      setSiteConfig({ ...siteConfig, departmentName: e.target.value })
                    }
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-cyan-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Status Siaga Departemen
                  </label>
                  <select
                    value={siteConfig.alertStatus}
                    onChange={(e) =>
                      setSiteConfig({
                        ...siteConfig,
                        alertStatus: e.target.value as SiteConfigOverride['alertStatus'],
                      })
                    }
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-cyan-600 focus:outline-none"
                  >
                    <option value="NORMAL">NORMAL — Operasional Standar</option>
                    <option value="SIAGA">SIAGA — Siaga Medis Tinggi</option>
                    <option value="DARURAT">DARURAT — Protokol Darurat Terpadu</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Judul Hero Website Utama
                </label>
                <input
                  value={siteConfig.heroTitle}
                  onChange={(e) => setSiteConfig({ ...siteConfig, heroTitle: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-cyan-600 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Tagline Hero
                </label>
                <input
                  value={siteConfig.heroTagline}
                  onChange={(e) => setSiteConfig({ ...siteConfig, heroTagline: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-cyan-600 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Pernyataan Misi Departemen
                </label>
                <textarea
                  rows={2}
                  value={siteConfig.heroMission}
                  onChange={(e) => setSiteConfig({ ...siteConfig, heroMission: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-cyan-600 focus:outline-none"
                />
              </div>

              <div className="border-t border-slate-100 pt-4 space-y-3">
                <div className="flex items-center gap-2 text-xs font-semibold text-slate-800">
                  <ShieldAlert className="w-4 h-4 text-amber-600" />
                  <span>Pengumuman Resmi di Website Utama (Opsional)</span>
                </div>
                <input
                  value={siteConfig.announcementTitle}
                  onChange={(e) =>
                    setSiteConfig({ ...siteConfig, announcementTitle: e.target.value })
                  }
                  placeholder="Contoh: Pembaruan Jadwal Shift & Layanan Vaksinasi Holografis"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-cyan-600 focus:outline-none"
                />
                <textarea
                  rows={2}
                  value={siteConfig.announcementBody}
                  onChange={(e) =>
                    setSiteConfig({ ...siteConfig, announcementBody: e.target.value })
                  }
                  placeholder="Isi pengumuman yang akan tampil secara langsung di halaman utama..."
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-cyan-600 focus:outline-none"
                />
              </div>

              <div className="flex items-center justify-between gap-4 pt-2">
                <div className="text-xs text-slate-500 font-mono">
                  Terakhir diperbarui: {new Date(siteConfig.updatedAt).toLocaleString()} (
                  {siteConfig.updatedBy})
                </div>
                <HapticButton
                  type="submit"
                  haptic="confirm"
                  className="px-5 py-2.5 rounded-lg bg-cyan-600 hover:bg-cyan-700 text-white text-sm font-semibold whitespace-nowrap"
                >
                  Publikasikan ke Website Utama
                </HapticButton>
              </div>
            </form>
          )}
        </div>
      )}

      {/* TAB: BERITA, TARIF, KONTAK DARURAT & OPEN RECRUITMENT */}
      {activeTab === 'konten_publik' && publicHub && (
        <div className="space-y-6">
          {/* 1. Open Recruitment & Pelamar Masuk */}
          <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-base font-semibold text-slate-900">
                  Pengaturan Open Recruitment &amp; Seleksi Calon Anggota
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Atur status lowongan, formasi terbuka, serta tinjau lamaran masuk secara langsung.
                </p>
              </div>
              <span className="text-xs font-mono font-semibold text-cyan-800">
                {recruitmentApplications.filter((a) => a.status === 'Baru').length} LAMARAN BARU
              </span>
            </div>

            <form
              onSubmit={handleSaveRecruitmentSettings}
              className="grid grid-cols-1 sm:grid-cols-4 gap-4 border-b border-slate-100 pb-5"
            >
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Status Rekrutmen
                </label>
                <select
                  value={publicHub.recruitment.status}
                  onChange={(e) =>
                    setPublicHub({
                      ...publicHub,
                      recruitment: {
                        ...publicHub.recruitment,
                        status: e.target.value as PublicInfoHubData['recruitment']['status'],
                      },
                    })
                  }
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold"
                >
                  <option value="DIBUKA">DIBUKA</option>
                  <option value="TERBATAS">TERBATAS</option>
                  <option value="DITUTUP">DITUTUP</option>
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Nama Gelombang / Periode
                </label>
                <input
                  value={publicHub.recruitment.batchLabel}
                  onChange={(e) =>
                    setPublicHub({
                      ...publicHub,
                      recruitment: { ...publicHub.recruitment, batchLabel: e.target.value },
                    })
                  }
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Batas Akhir Berkas
                </label>
                <input
                  value={publicHub.recruitment.deadlineLabel}
                  onChange={(e) =>
                    setPublicHub({
                      ...publicHub,
                      recruitment: { ...publicHub.recruitment, deadlineLabel: e.target.value },
                    })
                  }
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
              <div className="sm:col-span-3">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Persyaratan Umum Pendaftaran
                </label>
                <input
                  value={publicHub.recruitment.generalRequirements}
                  onChange={(e) =>
                    setPublicHub({
                      ...publicHub,
                      recruitment: {
                        ...publicHub.recruitment,
                        generalRequirements: e.target.value,
                      },
                    })
                  }
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
              <div className="flex items-end">
                <HapticButton
                  type="submit"
                  haptic="confirm"
                  className="w-full px-4 py-2 rounded-lg bg-[#0B1F3A] text-white text-xs font-semibold hover:bg-[#13325c]"
                >
                  Simpan Pengaturan
                </HapticButton>
              </div>
            </form>

            {/* Add Position + Positions Table */}
            <form
              onSubmit={handleAddRecruitmentPosition}
              className="grid grid-cols-1 sm:grid-cols-6 gap-3 items-end"
            >
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Tambah Posisi Baru
                </label>
                <input
                  required
                  value={posTitleInput}
                  onChange={(e) => setPosTitleInput(e.target.value)}
                  placeholder="Mis. Paramedis Udara / Heli EMS"
                  className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Divisi</label>
                <select
                  value={posDivisionInput}
                  onChange={(e) => setPosDivisionInput(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                >
                  {DIVISION_OPTIONS.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Pangkat</label>
                <input
                  value={posRankInput}
                  onChange={(e) => setPosRankInput(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Kuota</label>
                <input
                  type="number"
                  min={1}
                  max={100}
                  value={posQuotaInput}
                  onChange={(e) => setPosQuotaInput(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                />
              </div>
              <HapticButton
                type="submit"
                haptic="confirm"
                className="inline-flex items-center justify-center gap-1 px-3 py-1.5 rounded-lg bg-cyan-600 text-white text-xs font-semibold hover:bg-cyan-700"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Tambah Formasi</span>
              </HapticButton>
              <div className="sm:col-span-6">
                <input
                  value={posReqInput}
                  onChange={(e) => setPosReqInput(e.target.value)}
                  placeholder="Kualifikasi khusus posisi (opsional)..."
                  className="w-full rounded-lg border border-slate-200 px-3 py-1.5 text-xs"
                />
              </div>
            </form>

            <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
              {publicHub.recruitment.positions.map((pos) => {
                const isEditingThis = editingPos?.id === pos.id;
                const deleteKey = `pos:${pos.id}`;
                const isConfirming = confirmDeleteHubKey === deleteKey;

                return (
                  <div key={pos.id} className="px-4 py-3 space-y-2.5 text-xs">
                    {isEditingThis && editingPos ? (
                      <div className="grid grid-cols-1 sm:grid-cols-4 gap-2 bg-slate-50 p-3 rounded-lg border border-slate-200">
                        <input
                          value={editingPos.title}
                          onChange={(e) => setEditingPos({ ...editingPos, title: e.target.value })}
                          placeholder="Nama formasi"
                          className="sm:col-span-2 rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                        />
                        <select
                          value={editingPos.division}
                          onChange={(e) =>
                            setEditingPos({ ...editingPos, division: e.target.value })
                          }
                          className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                        >
                          {DIVISION_OPTIONS.map((d) => (
                            <option key={d} value={d}>
                              {d}
                            </option>
                          ))}
                        </select>
                        <input
                          type="number"
                          min={1}
                          max={100}
                          value={editingPos.quota}
                          onChange={(e) =>
                            setEditingPos({
                              ...editingPos,
                              quota: Math.max(1, Number(e.target.value) || 1),
                            })
                          }
                          className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                        />
                        <input
                          value={editingPos.rankOffered}
                          onChange={(e) =>
                            setEditingPos({ ...editingPos, rankOffered: e.target.value })
                          }
                          placeholder="Pangkat"
                          className="sm:col-span-2 rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                        />
                        <input
                          value={editingPos.requirements}
                          onChange={(e) =>
                            setEditingPos({ ...editingPos, requirements: e.target.value })
                          }
                          placeholder="Kualifikasi"
                          className="sm:col-span-2 rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                        />
                        <div className="sm:col-span-4 flex items-center justify-end gap-2">
                          <button
                            type="button"
                            disabled={savingHubAction}
                            onClick={() => setEditingPos(null)}
                            className="px-3 py-1 rounded border border-slate-300 bg-white text-slate-600 text-xs font-medium cursor-pointer"
                          >
                            Batal
                          </button>
                          <button
                            type="button"
                            disabled={savingHubAction}
                            onClick={handleSaveEditPosition}
                            className="px-3 py-1 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
                          >
                            {savingHubAction ? 'Menyimpan...' : 'Simpan Formasi'}
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div>
                          <div className="font-semibold text-slate-900">
                            {pos.title}{' '}
                            <span className="font-mono text-slate-500">· {pos.division}</span>
                          </div>
                          <div className="text-slate-500 mt-0.5">
                            {pos.rankOffered} · Kuota {pos.quota} · {pos.requirements}
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 whitespace-nowrap shrink-0">
                          <HapticButton
                            type="button"
                            haptic="tap"
                            disabled={savingHubAction}
                            onClick={() => handleTogglePositionStatus(pos.id)}
                            className={`px-2.5 py-1 rounded border text-xs font-semibold ${
                              pos.status === 'Buka'
                                ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                                : 'border-slate-200 bg-slate-100 text-slate-600'
                            }`}
                          >
                            {pos.status}
                          </HapticButton>
                          <HapticButton
                            type="button"
                            haptic="tap"
                            title="Edit formasi"
                            aria-label={`Edit formasi ${pos.title}`}
                            disabled={savingHubAction}
                            onClick={() => {
                              setConfirmDeleteHubKey(null);
                              setEditingPos({ ...pos });
                            }}
                            className="inline-flex items-center justify-center w-7 h-7 rounded-md border border-slate-200 bg-white text-slate-600 hover:border-cyan-500 hover:bg-cyan-50 hover:text-cyan-700 cursor-pointer"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </HapticButton>
                          {isConfirming ? (
                            <div className="inline-flex items-center gap-1 rounded-md border border-rose-200 bg-rose-50 px-1.5 py-0.5">
                              <button
                                type="button"
                                disabled={savingHubAction}
                                onClick={() => handleDeletePosition(pos.id)}
                                className="px-2 py-0.5 rounded bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-semibold cursor-pointer"
                              >
                                Hapus
                              </button>
                              <button
                                type="button"
                                disabled={savingHubAction}
                                onClick={() => setConfirmDeleteHubKey(null)}
                                className="px-1.5 py-0.5 text-slate-600 hover:text-slate-900 text-[11px] font-medium cursor-pointer"
                              >
                                Batal
                              </button>
                            </div>
                          ) : (
                            <HapticButton
                              type="button"
                              haptic="tap"
                              title="Hapus formasi"
                              aria-label={`Hapus formasi ${pos.title}`}
                              disabled={savingHubAction}
                              onClick={() => {
                                setEditingPos(null);
                                setConfirmDeleteHubKey(deleteKey);
                              }}
                              className="inline-flex items-center justify-center w-7 h-7 rounded-md border border-slate-200 bg-white text-rose-500 hover:border-rose-400 hover:bg-rose-50 hover:text-rose-700 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </HapticButton>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Daftar Pelamar Masuk */}
            <div className="pt-2 space-y-3">
              <h4 className="text-sm font-semibold text-slate-900">
                Antrean Pelamar Open Recruitment ({recruitmentApplications.length})
              </h4>
              {recruitmentApplications.length === 0 ? (
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-xs text-slate-500">
                  Belum ada pelamar yang mendaftar melalui menu Berita &amp; Karir.
                </div>
              ) : (
                <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
                  {recruitmentApplications.map((app) => (
                    <div
                      key={app.id}
                      className="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4 text-xs"
                    >
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold text-slate-900 text-sm">
                            {app.fullName}
                          </span>
                          <span className="font-mono text-slate-500">({app.username})</span>
                          <span className="font-mono font-semibold text-cyan-800">
                            · {app.positionTitle}
                          </span>
                          <span
                            className={`font-semibold ${
                              app.status === 'Diterima'
                                ? 'text-emerald-700'
                                : app.status === 'Ditolak'
                                  ? 'text-rose-700'
                                  : app.status === 'Wawancara'
                                    ? 'text-amber-700'
                                    : 'text-blue-700'
                            }`}
                          >
                            · STATUS: {app.status}
                          </span>
                        </div>
                        <div className="text-slate-600">
                          Kontak: <strong className="font-mono">{app.contact}</strong> · Usia{' '}
                          {app.age} th · Pengalaman: {app.experience}
                        </div>
                        <div className="text-slate-500">Motivasi: {app.motivation}</div>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                        <HapticButton
                          haptic="tap"
                          onClick={() => handleReviewApplication(app.id, 'Wawancara')}
                          className="px-2.5 py-1.5 rounded-lg border border-amber-200 bg-amber-50 text-amber-800 font-semibold hover:bg-amber-100"
                        >
                          Wawancara
                        </HapticButton>
                        <HapticButton
                          haptic="confirm"
                          onClick={() => handleReviewApplication(app.id, 'Diterima', true)}
                          className="px-2.5 py-1.5 rounded-lg bg-emerald-600 text-white font-semibold hover:bg-emerald-700"
                        >
                          Terima &amp; Masuk Struktur
                        </HapticButton>
                        <HapticButton
                          haptic="tap"
                          onClick={() => handleReviewApplication(app.id, 'Ditolak')}
                          className="px-2.5 py-1.5 rounded-lg border border-rose-200 bg-rose-50 text-rose-700 font-semibold hover:bg-rose-100"
                        >
                          Tolak
                        </HapticButton>
                        {confirmDeleteHubKey === `app:${app.id}` ? (
                          <div className="inline-flex items-center gap-1 rounded-md border border-rose-200 bg-rose-50 px-1.5 py-0.5">
                            <button
                              type="button"
                              disabled={savingHubAction}
                              onClick={() => handleDeleteApplication(app.id)}
                              className="px-2 py-0.5 rounded bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-semibold cursor-pointer"
                            >
                              Hapus
                            </button>
                            <button
                              type="button"
                              disabled={savingHubAction}
                              onClick={() => setConfirmDeleteHubKey(null)}
                              className="px-1.5 py-0.5 text-slate-600 hover:text-slate-900 text-[11px] font-medium cursor-pointer"
                            >
                              Batal
                            </button>
                          </div>
                        ) : (
                          <HapticButton
                            type="button"
                            haptic="tap"
                            title="Hapus lamaran"
                            aria-label={`Hapus lamaran ${app.fullName}`}
                            disabled={savingHubAction}
                            onClick={() => setConfirmDeleteHubKey(`app:${app.id}`)}
                            className="inline-flex items-center justify-center w-7 h-7 rounded-md border border-slate-200 bg-white text-rose-500 hover:border-rose-400 hover:bg-rose-50 hover:text-rose-700 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </HapticButton>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* 2. Editor Berita Terkini Medis */}
          <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-base font-semibold text-slate-900">
                Manajemen Berita Terkini Medis ({publicHub.news.length})
              </h3>
            </div>
            <form onSubmit={handlePublishNewsItem} className="grid grid-cols-1 sm:grid-cols-4 gap-3">
              <div className="sm:col-span-3">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Judul Berita / Buletin
                </label>
                <input
                  required
                  value={newsTitleInput}
                  onChange={(e) => setNewsTitleInput(e.target.value)}
                  placeholder="Contoh: Peluncuran Armada Ambulans Taktis Generasi Baru"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Kategori</label>
                <select
                  value={newsCategoryInput}
                  onChange={(e) =>
                    setNewsCategoryInput(e.target.value as MedicalNewsItem['category'])
                  }
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                >
                  <option value="Inovasi AI">Inovasi AI</option>
                  <option value="Operasional EMS">Operasional EMS</option>
                  <option value="Rekrutmen">Rekrutmen</option>
                  <option value="Pengumuman">Pengumuman</option>
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Foto Berita (URL / Pilih Gambar)
                </label>
                <input
                  value={newsImageInput}
                  onChange={(e) => setNewsImageInput(e.target.value)}
                  placeholder="Kosongkan untuk foto kategori otomatis atau tempel URL"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Upload Foto dari Perangkat (Opsional)
                </label>
                <input
                  type="file"
                  accept="image/*"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    if (file.size > 900 * 1024) {
                      setDataError('Ukuran foto berita maksimal 900 KB.');
                      return;
                    }
                    const reader = new FileReader();
                    reader.onload = () => {
                      if (typeof reader.result === 'string') {
                        setNewsImageInput(reader.result);
                      }
                    };
                    reader.readAsDataURL(file);
                  }}
                  className="w-full rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-xs"
                />
              </div>
              <div className="sm:col-span-4">
                <input
                  value={newsSummaryInput}
                  onChange={(e) => setNewsSummaryInput(e.target.value)}
                  placeholder="Ringkasan singkat berita..."
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
              <div className="sm:col-span-4">
                <textarea
                  rows={2}
                  value={newsContentInput}
                  onChange={(e) => setNewsContentInput(e.target.value)}
                  placeholder="Isi berita lengkap..."
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
              <div className="sm:col-span-4 flex justify-end">
                <HapticButton
                  type="submit"
                  haptic="confirm"
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0B1F3A] text-white text-xs font-semibold hover:bg-[#13325c]"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Publikasikan Berita</span>
                </HapticButton>
              </div>
            </form>

            <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
              {publicHub.news.map((item) => {
                const isEditingThis = editingNews?.id === item.id;
                const deleteKey = `news:${item.id}`;
                const isConfirming = confirmDeleteHubKey === deleteKey;

                return (
                  <div key={item.id} className="px-4 py-3 space-y-2.5 text-xs">
                    {isEditingThis && editingNews ? (
                      <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5 bg-slate-50 p-3 rounded-lg border border-slate-200">
                        <input
                          value={editingNews.title}
                          onChange={(e) =>
                            setEditingNews({ ...editingNews, title: e.target.value })
                          }
                          placeholder="Judul berita"
                          className="sm:col-span-3 rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                        />
                        <select
                          value={editingNews.category}
                          onChange={(e) =>
                            setEditingNews({
                              ...editingNews,
                              category: e.target.value as MedicalNewsItem['category'],
                            })
                          }
                          className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                        >
                          <option value="Inovasi AI">Inovasi AI</option>
                          <option value="Operasional EMS">Operasional EMS</option>
                          <option value="Rekrutmen">Rekrutmen</option>
                          <option value="Pengumuman">Pengumuman</option>
                        </select>
                        <input
                          value={editingNews.imageUrl ?? ''}
                          onChange={(e) =>
                            setEditingNews({ ...editingNews, imageUrl: e.target.value })
                          }
                          placeholder="URL foto berita (opsional)"
                          className="sm:col-span-4 rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                        />
                        <input
                          value={editingNews.summary}
                          onChange={(e) =>
                            setEditingNews({ ...editingNews, summary: e.target.value })
                          }
                          placeholder="Ringkasan berita"
                          className="sm:col-span-4 rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                        />
                        <textarea
                          rows={2}
                          value={editingNews.content}
                          onChange={(e) =>
                            setEditingNews({ ...editingNews, content: e.target.value })
                          }
                          placeholder="Isi berita lengkap"
                          className="sm:col-span-4 rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                        />
                        <div className="sm:col-span-4 flex items-center justify-end gap-2">
                          <button
                            type="button"
                            disabled={savingHubAction}
                            onClick={() => setEditingNews(null)}
                            className="px-3 py-1 rounded border border-slate-300 bg-white text-slate-600 text-xs font-medium cursor-pointer"
                          >
                            Batal
                          </button>
                          <button
                            type="button"
                            disabled={savingHubAction}
                            onClick={handleSaveEditNewsItem}
                            className="px-3 py-1 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
                          >
                            {savingHubAction ? 'Menyimpan...' : 'Simpan Berita'}
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex items-center justify-between gap-4">
                        <div className="flex items-center gap-3 min-w-0">
                          {item.imageUrl && (
                            <img
                              src={item.imageUrl}
                              alt={item.title}
                              referrerPolicy="no-referrer"
                              className="w-16 h-10 object-cover rounded border border-slate-200 shrink-0"
                            />
                          )}
                          <div className="min-w-0">
                            <div className="font-mono text-slate-500">
                              <span className="font-semibold text-cyan-700">{item.category}</span> ·{' '}
                              {item.publishedAt} · {item.author}
                            </div>
                            <div className="font-semibold text-slate-900 mt-0.5 truncate">
                              {item.title}
                            </div>
                          </div>
                        </div>
                        <div className="inline-flex items-center gap-1.5 shrink-0">
                          <HapticButton
                            type="button"
                            haptic="tap"
                            title="Edit berita"
                            aria-label={`Edit berita ${item.title}`}
                            disabled={savingHubAction}
                            onClick={() => {
                              setConfirmDeleteHubKey(null);
                              setEditingNews({ ...item });
                            }}
                            className="inline-flex items-center justify-center w-7 h-7 rounded-md border border-slate-200 bg-white text-slate-600 hover:border-cyan-500 hover:bg-cyan-50 hover:text-cyan-700 cursor-pointer"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </HapticButton>
                          {isConfirming ? (
                            <div className="inline-flex items-center gap-1 rounded-md border border-rose-200 bg-rose-50 px-1.5 py-0.5">
                              <button
                                type="button"
                                disabled={savingHubAction}
                                onClick={() => handleDeleteNewsItem(item.id)}
                                className="px-2 py-0.5 rounded bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-semibold cursor-pointer"
                              >
                                Hapus
                              </button>
                              <button
                                type="button"
                                disabled={savingHubAction}
                                onClick={() => setConfirmDeleteHubKey(null)}
                                className="px-1.5 py-0.5 text-slate-600 hover:text-slate-900 text-[11px] font-medium cursor-pointer"
                              >
                                Batal
                              </button>
                            </div>
                          ) : (
                            <HapticButton
                              type="button"
                              haptic="tap"
                              title="Hapus berita"
                              aria-label={`Hapus berita ${item.title}`}
                              disabled={savingHubAction}
                              onClick={() => {
                                setEditingNews(null);
                                setConfirmDeleteHubKey(deleteKey);
                              }}
                              className="inline-flex items-center justify-center w-7 h-7 rounded-md border border-slate-200 bg-white text-rose-500 hover:border-rose-400 hover:bg-rose-50 hover:text-rose-700 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </HapticButton>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* 3. Tarif Layanan, Kontak Darurat 24/7 & Regulasi */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Tarif Layanan Medis */}
            <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
              <h3 className="text-base font-semibold text-slate-900 border-b border-slate-100 pb-3">
                Tarif Layanan Medis ({publicHub.serviceFees.length})
              </h3>
              <form onSubmit={handleAddServiceFee} className="grid grid-cols-2 gap-2.5 text-xs">
                <input
                  value={feeCodeInput}
                  onChange={(e) => setFeeCodeInput(e.target.value)}
                  placeholder="Kode (MED-08)"
                  className="rounded-lg border border-slate-300 px-3 py-1.5"
                />
                <input
                  value={feePriceInput}
                  onChange={(e) => setFeePriceInput(e.target.value)}
                  placeholder="Tarif (Rp250.000)"
                  className="rounded-lg border border-slate-300 px-3 py-1.5"
                />
                <input
                  required
                  value={feeNameInput}
                  onChange={(e) => setFeeNameInput(e.target.value)}
                  placeholder="Nama Layanan Medis"
                  className="col-span-2 rounded-lg border border-slate-300 px-3 py-1.5"
                />
                <input
                  value={feeCategoryInput}
                  onChange={(e) => setFeeCategoryInput(e.target.value)}
                  placeholder="Kategori"
                  className="rounded-lg border border-slate-300 px-3 py-1.5"
                />
                <input
                  value={feeDurationInput}
                  onChange={(e) => setFeeDurationInput(e.target.value)}
                  placeholder="Estimasi Durasi"
                  className="rounded-lg border border-slate-300 px-3 py-1.5"
                />
                <input
                  value={feeCoverageInput}
                  onChange={(e) => setFeeCoverageInput(e.target.value)}
                  placeholder="Keterangan cakupan..."
                  className="col-span-2 rounded-lg border border-slate-300 px-3 py-1.5"
                />
                <HapticButton
                  type="submit"
                  haptic="confirm"
                  className="col-span-2 py-2 rounded-lg bg-[#0B1F3A] text-white font-semibold hover:bg-[#13325c]"
                >
                  + Tambah Tarif Layanan
                </HapticButton>
              </form>
              <div className="divide-y divide-slate-100 max-h-80 overflow-y-auto border border-slate-200 rounded-lg">
                {publicHub.serviceFees.map((f) => {
                  const isEditingThis = editingFee?.id === f.id;
                  const deleteKey = `fee:${f.id}`;
                  const isConfirming = confirmDeleteHubKey === deleteKey;

                  return (
                    <div key={f.id} className="px-3 py-2 text-xs">
                      {isEditingThis && editingFee ? (
                        <div className="grid grid-cols-2 gap-1.5 bg-slate-50 p-2 rounded border border-slate-200">
                          <input
                            value={editingFee.code}
                            onChange={(e) => setEditingFee({ ...editingFee, code: e.target.value })}
                            placeholder="Kode"
                            className="rounded border border-slate-300 bg-white px-2 py-1 text-xs"
                          />
                          <input
                            value={editingFee.feeLabel}
                            onChange={(e) =>
                              setEditingFee({ ...editingFee, feeLabel: e.target.value })
                            }
                            placeholder="Tarif"
                            className="rounded border border-slate-300 bg-white px-2 py-1 text-xs"
                          />
                          <input
                            value={editingFee.serviceName}
                            onChange={(e) =>
                              setEditingFee({ ...editingFee, serviceName: e.target.value })
                            }
                            placeholder="Nama Layanan"
                            className="col-span-2 rounded border border-slate-300 bg-white px-2 py-1 text-xs"
                          />
                          <input
                            value={editingFee.category}
                            onChange={(e) =>
                              setEditingFee({ ...editingFee, category: e.target.value })
                            }
                            placeholder="Kategori"
                            className="rounded border border-slate-300 bg-white px-2 py-1 text-xs"
                          />
                          <input
                            value={editingFee.duration}
                            onChange={(e) =>
                              setEditingFee({ ...editingFee, duration: e.target.value })
                            }
                            placeholder="Durasi"
                            className="rounded border border-slate-300 bg-white px-2 py-1 text-xs"
                          />
                          <input
                            value={editingFee.coverageNote}
                            onChange={(e) =>
                              setEditingFee({ ...editingFee, coverageNote: e.target.value })
                            }
                            placeholder="Keterangan"
                            className="col-span-2 rounded border border-slate-300 bg-white px-2 py-1 text-xs"
                          />
                          <div className="col-span-2 flex justify-end gap-1.5 pt-0.5">
                            <button
                              type="button"
                              disabled={savingHubAction}
                              onClick={() => setEditingFee(null)}
                              className="px-2 py-0.5 rounded border border-slate-300 bg-white text-slate-600 text-[11px] cursor-pointer"
                            >
                              Batal
                            </button>
                            <button
                              type="button"
                              disabled={savingHubAction}
                              onClick={handleSaveEditServiceFee}
                              className="px-2.5 py-0.5 rounded bg-emerald-600 text-white text-[11px] font-semibold cursor-pointer"
                            >
                              Simpan
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <div className="font-semibold text-slate-900 truncate">
                              {f.serviceName}
                            </div>
                            <div className="font-mono text-slate-500">
                              {f.code} · {f.feeLabel}
                            </div>
                          </div>
                          <div className="inline-flex items-center gap-1.5 shrink-0">
                            <HapticButton
                              type="button"
                              haptic="tap"
                              title="Edit tarif"
                              aria-label={`Edit tarif ${f.serviceName}`}
                              disabled={savingHubAction}
                              onClick={() => {
                                setConfirmDeleteHubKey(null);
                                setEditingFee({ ...f });
                              }}
                              className="inline-flex items-center justify-center w-7 h-7 rounded-md border border-slate-200 bg-white text-slate-600 hover:border-cyan-500 hover:bg-cyan-50 hover:text-cyan-700 cursor-pointer"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </HapticButton>
                            {isConfirming ? (
                              <div className="inline-flex items-center gap-1 rounded-md border border-rose-200 bg-rose-50 px-1.5 py-0.5">
                                <button
                                  type="button"
                                  disabled={savingHubAction}
                                  onClick={() => handleDeleteServiceFee(f.id)}
                                  className="px-2 py-0.5 rounded bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-semibold cursor-pointer"
                                >
                                  Hapus
                                </button>
                                <button
                                  type="button"
                                  disabled={savingHubAction}
                                  onClick={() => setConfirmDeleteHubKey(null)}
                                  className="px-1.5 py-0.5 text-slate-600 hover:text-slate-900 text-[11px] font-medium cursor-pointer"
                                >
                                  Batal
                                </button>
                              </div>
                            ) : (
                              <HapticButton
                                type="button"
                                haptic="tap"
                                title="Hapus tarif"
                                aria-label={`Hapus tarif ${f.serviceName}`}
                                disabled={savingHubAction}
                                onClick={() => {
                                  setEditingFee(null);
                                  setConfirmDeleteHubKey(deleteKey);
                                }}
                                className="inline-flex items-center justify-center w-7 h-7 rounded-md border border-slate-200 bg-white text-rose-500 hover:border-rose-400 hover:bg-rose-50 hover:text-rose-700 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </HapticButton>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Kontak Darurat & Regulasi */}
            <div className="space-y-6">
              <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
                <h3 className="text-base font-semibold text-slate-900 border-b border-slate-100 pb-3">
                  Kontak Darurat 24/7 ({publicHub.emergencyContacts.length})
                </h3>
                <form
                  onSubmit={handleAddEmergencyContact}
                  className="grid grid-cols-2 gap-2.5 text-xs"
                >
                  <input
                    required
                    value={contactUnitInput}
                    onChange={(e) => setContactUnitInput(e.target.value)}
                    placeholder="Nama Unit Siaga"
                    className="rounded-lg border border-slate-300 px-3 py-1.5"
                  />
                  <input
                    required
                    value={contactHotlineInput}
                    onChange={(e) => setContactHotlineInput(e.target.value)}
                    placeholder="Nomor / Frekuensi"
                    className="rounded-lg border border-slate-300 px-3 py-1.5"
                  />
                  <input
                    value={contactChannelInput}
                    onChange={(e) => setContactChannelInput(e.target.value)}
                    placeholder="Kanal (Frekuensi Radio)"
                    className="rounded-lg border border-slate-300 px-3 py-1.5"
                  />
                  <input
                    value={contactLocationInput}
                    onChange={(e) => setContactLocationInput(e.target.value)}
                    placeholder="Lokasi Unit"
                    className="rounded-lg border border-slate-300 px-3 py-1.5"
                  />
                  <input
                    value={contactNoteInput}
                    onChange={(e) => setContactNoteInput(e.target.value)}
                    placeholder="Catatan respon..."
                    className="col-span-2 rounded-lg border border-slate-300 px-3 py-1.5"
                  />
                  <HapticButton
                    type="submit"
                    haptic="confirm"
                    className="col-span-2 py-2 rounded-lg bg-[#0B1F3A] text-white font-semibold hover:bg-[#13325c]"
                  >
                    + Tambah Kontak Darurat
                  </HapticButton>
                </form>
                <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
                  {publicHub.emergencyContacts.map((c) => {
                    const isEditingThis = editingContact?.id === c.id;
                    const deleteKey = `cnt:${c.id}`;
                    const isConfirming = confirmDeleteHubKey === deleteKey;

                    return (
                      <div key={c.id} className="px-3 py-2 text-xs">
                        {isEditingThis && editingContact ? (
                          <div className="grid grid-cols-2 gap-1.5 bg-slate-50 p-2 rounded border border-slate-200">
                            <input
                              value={editingContact.unitName}
                              onChange={(e) =>
                                setEditingContact({ ...editingContact, unitName: e.target.value })
                              }
                              placeholder="Nama Unit"
                              className="rounded border border-slate-300 bg-white px-2 py-1 text-xs"
                            />
                            <input
                              value={editingContact.hotline}
                              onChange={(e) =>
                                setEditingContact({ ...editingContact, hotline: e.target.value })
                              }
                              placeholder="Hotline"
                              className="rounded border border-slate-300 bg-white px-2 py-1 text-xs"
                            />
                            <input
                              value={editingContact.channel}
                              onChange={(e) =>
                                setEditingContact({ ...editingContact, channel: e.target.value })
                              }
                              placeholder="Kanal"
                              className="rounded border border-slate-300 bg-white px-2 py-1 text-xs"
                            />
                            <input
                              value={editingContact.location}
                              onChange={(e) =>
                                setEditingContact({ ...editingContact, location: e.target.value })
                              }
                              placeholder="Lokasi"
                              className="rounded border border-slate-300 bg-white px-2 py-1 text-xs"
                            />
                            <input
                              value={editingContact.responseNote}
                              onChange={(e) =>
                                setEditingContact({
                                  ...editingContact,
                                  responseNote: e.target.value,
                                })
                              }
                              placeholder="Catatan respon"
                              className="col-span-2 rounded border border-slate-300 bg-white px-2 py-1 text-xs"
                            />
                            <div className="col-span-2 flex justify-end gap-1.5 pt-0.5">
                              <button
                                type="button"
                                disabled={savingHubAction}
                                onClick={() => setEditingContact(null)}
                                className="px-2 py-0.5 rounded border border-slate-300 bg-white text-slate-600 text-[11px] cursor-pointer"
                              >
                                Batal
                              </button>
                              <button
                                type="button"
                                disabled={savingHubAction}
                                onClick={handleSaveEditEmergencyContact}
                                className="px-2.5 py-0.5 rounded bg-emerald-600 text-white text-[11px] font-semibold cursor-pointer"
                              >
                                Simpan
                              </button>
                            </div>
                          </div>
                        ) : (
                          <div className="flex items-center justify-between gap-2">
                            <div className="min-w-0">
                              <div className="font-semibold text-slate-900">{c.unitName}</div>
                              <div className="font-mono text-slate-500">
                                {c.hotline} · {c.location}
                              </div>
                            </div>
                            <div className="inline-flex items-center gap-1.5 shrink-0">
                              <HapticButton
                                type="button"
                                haptic="tap"
                                title="Edit kontak"
                                aria-label={`Edit kontak ${c.unitName}`}
                                disabled={savingHubAction}
                                onClick={() => {
                                  setConfirmDeleteHubKey(null);
                                  setEditingContact({ ...c });
                                }}
                                className="inline-flex items-center justify-center w-7 h-7 rounded-md border border-slate-200 bg-white text-slate-600 hover:border-cyan-500 hover:bg-cyan-50 hover:text-cyan-700 cursor-pointer"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </HapticButton>
                              {isConfirming ? (
                                <div className="inline-flex items-center gap-1 rounded-md border border-rose-200 bg-rose-50 px-1.5 py-0.5">
                                  <button
                                    type="button"
                                    disabled={savingHubAction}
                                    onClick={() => handleDeleteEmergencyContact(c.id)}
                                    className="px-2 py-0.5 rounded bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-semibold cursor-pointer"
                                  >
                                    Hapus
                                  </button>
                                  <button
                                    type="button"
                                    disabled={savingHubAction}
                                    onClick={() => setConfirmDeleteHubKey(null)}
                                    className="px-1.5 py-0.5 text-slate-600 hover:text-slate-900 text-[11px] font-medium cursor-pointer"
                                  >
                                    Batal
                                  </button>
                                </div>
                              ) : (
                                <HapticButton
                                  type="button"
                                  haptic="tap"
                                  title="Hapus kontak"
                                  aria-label={`Hapus kontak ${c.unitName}`}
                                  disabled={savingHubAction}
                                  onClick={() => {
                                    setEditingContact(null);
                                    setConfirmDeleteHubKey(deleteKey);
                                  }}
                                  className="inline-flex items-center justify-center w-7 h-7 rounded-md border border-slate-200 bg-white text-rose-500 hover:border-rose-400 hover:bg-rose-50 hover:text-rose-700 cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </HapticButton>
                              )}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
                <h3 className="text-base font-semibold text-slate-900 border-b border-slate-100 pb-3">
                  Regulasi Medis &amp; Hak Pasien ({publicHub.regulations.length})
                </h3>
                <form onSubmit={handleAddRegulation} className="grid grid-cols-3 gap-2.5 text-xs">
                  <input
                    value={regCodeInput}
                    onChange={(e) => setRegCodeInput(e.target.value)}
                    placeholder="Pasal 05"
                    className="rounded-lg border border-slate-300 px-3 py-1.5"
                  />
                  <input
                    required
                    value={regTitleInput}
                    onChange={(e) => setRegTitleInput(e.target.value)}
                    placeholder="Judul Regulasi"
                    className="col-span-2 rounded-lg border border-slate-300 px-3 py-1.5"
                  />
                  <input
                    value={regDescInput}
                    onChange={(e) => setRegDescInput(e.target.value)}
                    placeholder="Isi ketentuan regulasi..."
                    className="col-span-3 rounded-lg border border-slate-300 px-3 py-1.5"
                  />
                  <HapticButton
                    type="submit"
                    haptic="confirm"
                    className="col-span-3 py-2 rounded-lg bg-[#0B1F3A] text-white font-semibold hover:bg-[#13325c]"
                  >
                    + Tambah Pasal Regulasi
                  </HapticButton>
                </form>
                <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
                  {publicHub.regulations.map((r) => {
                    const isEditingThis = editingReg?.id === r.id;
                    const deleteKey = `reg:${r.id}`;
                    const isConfirming = confirmDeleteHubKey === deleteKey;

                    return (
                      <div key={r.id} className="px-3 py-2 text-xs">
                        {isEditingThis && editingReg ? (
                          <div className="grid grid-cols-3 gap-1.5 bg-slate-50 p-2 rounded border border-slate-200">
                            <input
                              value={editingReg.code}
                              onChange={(e) =>
                                setEditingReg({ ...editingReg, code: e.target.value })
                              }
                              placeholder="Pasal"
                              className="rounded border border-slate-300 bg-white px-2 py-1 text-xs"
                            />
                            <input
                              value={editingReg.title}
                              onChange={(e) =>
                                setEditingReg({ ...editingReg, title: e.target.value })
                              }
                              placeholder="Judul Regulasi"
                              className="col-span-2 rounded border border-slate-300 bg-white px-2 py-1 text-xs"
                            />
                            <textarea
                              rows={2}
                              value={editingReg.description}
                              onChange={(e) =>
                                setEditingReg({ ...editingReg, description: e.target.value })
                              }
                              placeholder="Isi regulasi"
                              className="col-span-3 rounded border border-slate-300 bg-white px-2 py-1 text-xs"
                            />
                            <div className="col-span-3 flex justify-end gap-1.5 pt-0.5">
                              <button
                                type="button"
                                disabled={savingHubAction}
                                onClick={() => setEditingReg(null)}
                                className="px-2 py-0.5 rounded border border-slate-300 bg-white text-slate-600 text-[11px] cursor-pointer"
                              >
                                Batal
                              </button>
                              <button
                                type="button"
                                disabled={savingHubAction}
                                onClick={handleSaveEditRegulation}
                                className="px-2.5 py-0.5 rounded bg-emerald-600 text-white text-[11px] font-semibold cursor-pointer"
                              >
                                Simpan
                              </button>
                            </div>
                          </div>
                        ) : (
                          <div className="flex items-center justify-between gap-2">
                            <div className="min-w-0">
                              <span className="font-mono font-semibold text-amber-700">
                                {r.code}
                              </span>{' '}
                              <span className="font-semibold text-slate-900">{r.title}</span>
                            </div>
                            <div className="inline-flex items-center gap-1.5 shrink-0">
                              <HapticButton
                                type="button"
                                haptic="tap"
                                title="Edit regulasi"
                                aria-label={`Edit regulasi ${r.title}`}
                                disabled={savingHubAction}
                                onClick={() => {
                                  setConfirmDeleteHubKey(null);
                                  setEditingReg({ ...r });
                                }}
                                className="inline-flex items-center justify-center w-7 h-7 rounded-md border border-slate-200 bg-white text-slate-600 hover:border-cyan-500 hover:bg-cyan-50 hover:text-cyan-700 cursor-pointer"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </HapticButton>
                              {isConfirming ? (
                                <div className="inline-flex items-center gap-1 rounded-md border border-rose-200 bg-rose-50 px-1.5 py-0.5">
                                  <button
                                    type="button"
                                    disabled={savingHubAction}
                                    onClick={() => handleDeleteRegulation(r.id)}
                                    className="px-2 py-0.5 rounded bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-semibold cursor-pointer"
                                  >
                                    Hapus
                                  </button>
                                  <button
                                    type="button"
                                    disabled={savingHubAction}
                                    onClick={() => setConfirmDeleteHubKey(null)}
                                    className="px-1.5 py-0.5 text-slate-600 hover:text-slate-900 text-[11px] font-medium cursor-pointer"
                                  >
                                    Batal
                                  </button>
                                </div>
                              ) : (
                                <HapticButton
                                  type="button"
                                  haptic="tap"
                                  title="Hapus regulasi"
                                  aria-label={`Hapus regulasi ${r.title}`}
                                  disabled={savingHubAction}
                                  onClick={() => {
                                    setEditingReg(null);
                                    setConfirmDeleteHubKey(deleteKey);
                                  }}
                                  className="inline-flex items-center justify-center w-7 h-7 rounded-md border border-slate-200 bg-white text-rose-500 hover:border-rose-400 hover:bg-rose-50 hover:text-rose-700 cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </HapticButton>
                              )}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 8: LOG AKTIVITAS */}
      {activeTab === 'log_aktivitas' && (
        <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <h3 className="text-sm font-semibold text-slate-900">
              Log Aktivitas Komando Portal Atasan
            </h3>
            <div className="flex items-center gap-2">
              <span className="text-xs font-mono text-slate-500">{activityLogs.length} ENTITIES</span>
              {activityLogs.length > 0 && (
                confirmClearLogs ? (
                  <div className="inline-flex items-center gap-1 rounded border border-rose-200 bg-rose-50 px-2 py-1 text-xs">
                    <button
                      type="button"
                      disabled={savingLogId === 'ALL'}
                      onClick={handleClearActivityLogs}
                      className="px-2 py-0.5 rounded bg-rose-600 text-white font-semibold cursor-pointer"
                    >
                      {savingLogId === 'ALL' ? '...' : 'Bersihkan'}
                    </button>
                    <button
                      type="button"
                      disabled={savingLogId === 'ALL'}
                      onClick={() => setConfirmClearLogs(false)}
                      className="px-1.5 py-0.5 text-slate-600 cursor-pointer"
                    >
                      Batal
                    </button>
                  </div>
                ) : (
                  <HapticButton
                    type="button"
                    haptic="tap"
                    onClick={() => setConfirmClearLogs(true)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-medium"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Bersihkan Log</span>
                  </HapticButton>
                )
              )}
            </div>
          </div>
          <div className="divide-y divide-slate-100">
            {activityLogs.map((log) => (
              <div
                key={log.id}
                className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
              >
                <div>
                  <div className="text-sm font-semibold text-slate-900">{log.action}</div>
                  <div className="text-xs text-slate-600 mt-0.5">{log.detail}</div>
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  <div className="text-xs font-mono text-slate-500 sm:text-right tabular-nums">
                    <div>{log.actor}</div>
                    <div>{new Date(log.timestamp).toLocaleString()}</div>
                  </div>
                  <HapticButton
                    type="button"
                    haptic="tap"
                    title="Hapus log ini"
                    aria-label={`Hapus log ${log.action}`}
                    disabled={savingLogId === log.id}
                    onClick={() => handleDeleteActivityLog(log.id)}
                    className="inline-flex items-center justify-center w-7 h-7 rounded-md border border-slate-200 bg-white text-rose-500 hover:border-rose-400 hover:bg-rose-50 hover:text-rose-700 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </HapticButton>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
      {/* Floating Notification Toast for scrolled viewport visibility */}
      {(statusMessage || dataError) && (
        <div
          role={dataError ? 'alert' : 'status'}
          className={`fixed bottom-4 end-4 z-50 max-w-sm rounded-xl border px-4 py-3 text-xs shadow-lg flex items-start justify-between gap-3 ${
            dataError
              ? 'border-rose-200 bg-rose-50 text-rose-800'
              : 'border-emerald-200 bg-emerald-50 text-emerald-800'
          }`}
        >
          <span className="leading-relaxed font-medium">{dataError || statusMessage}</span>
          <button
            type="button"
            onClick={() => {
              setDataError(null);
              setStatusMessage(null);
            }}
            className="text-[11px] font-semibold underline shrink-0 cursor-pointer"
          >
            Tutup
          </button>
        </div>
      )}
    </section>
  );
};
