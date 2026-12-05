export type LanguageCode = 'id' | 'en' | 'ja' | 'ar' | 'es' | 'fr';

export type NavSection =
  | 'home'
  | 'hologram'
  | 'records'
  | 'members'
  | 'info'
  | 'rules'
  | 'protocols'
  | 'schedule'
  | 'supervisor';

export type OrganSystemId =
  | 'brain'
  | 'sensory'
  | 'heart'
  | 'lungs'
  | 'liver'
  | 'spine'
  | 'pelvis'
  | 'arms'
  | 'legs'
  | 'feet';

export type UrgencyLevel = 'ROUTINE' | 'PRIORITY' | 'URGENT' | 'CRITICAL';

export type HapticMode = 'full' | 'vibrate' | 'silent';

export type HapticPattern =
  | 'tap'
  | 'confirm'
  | 'scan'
  | 'gesture'
  | 'sync'
  | 'alert';

export interface VitalSigns {
  heartRateBpm: number;
  bloodPressureSys: number;
  bloodPressureDia: number;
  spo2Pct: number;
  tempC: number;
  respiratoryRate: number;
  neuralCoherenceHz: number;
}

export interface DifferentialDiagnosis {
  condition: string;
  probabilityPct: number;
  rationale: string;
}

export interface HologramFocusMetric {
  metric: string;
  value: string;
  status: 'NORMAL' | 'ELEVATED' | 'CRITICAL';
}

export interface DiagnosisRecord {
  id: string;
  timestamp: string;
  organSystem: OrganSystemId;
  symptoms: string;
  language: LanguageCode;
  primaryAssessment: string;
  urgencyLevel: UrgencyLevel;
  confidencePct: number;
  differentialDiagnoses: DifferentialDiagnosis[];
  recommendedActions: string[];
  hologramFocusMetrics: HologramFocusMetric[];
  patientFriendlyExplanation: string;
  syncedBy: string;
  scanMethod?: 'hologram' | 'face_scan' | 'citizen_ai';
  facialObservations?: string;
}

export interface PatientRecord {
  id: string;
  mrn: string;
  fullName: string;
  age: number;
  gender: 'F' | 'M' | 'X';
  bloodType: string;
  preferredLanguage: LanguageCode;
  ward: string;
  triageStatus: UrgencyLevel;
  attendingPhysician: string;
  allergies: string[];
  clinicalNotes: string;
  vitals: VitalSigns;
  vitalsHistory: Array<{ time: string; heartRateBpm: number; spo2Pct: number }>;
  diagnoses: DiagnosisRecord[];
  lastSyncedAt: string;
}

export type MemberRankTier = 'command' | 'specialist' | 'paramedic';

export interface DepartmentMember {
  id: string;
  badgeId: string;
  name: string;
  rank: string;
  rankTier: MemberRankTier;
  division: string;
  specialty: string;
  languages: string;
  status: string;
  reqGaji?: boolean;
  dutyCount?: number;
  cutiCount?: number;
  absenCount?: number;
  totalSalary?: string;
  gajiAwalNum?: number;
  potonganNum?: number;
  bonusNum?: number;
  totalSalaryNum?: number;
  taxAmountNum?: number;
  netSalaryNum?: number;
  dailyAttendance?: Record<string, string>;
}

export type AttendanceStatus = 'HADIR' | 'TERLAMBAT' | 'IZIN' | 'CUTI' | 'ABSEN';

export interface AttendanceRecord {
  id: string;
  date: string;
  memberId: string;
  badgeId: string;
  memberName: string;
  rank: string;
  shift: string;
  checkIn: string;
  checkOut: string;
  status: AttendanceStatus;
  notes: string;
}

export interface DutyRecord {
  id: string;
  memberId: string;
  badgeId: string;
  memberName: string;
  rank: string;
  sector: string;
  shift?: string;
  startedAt: string;
  endedAt: string;
  durationHours: number;
  patientsHandled: number;
  dutyState: 'ACTIVE' | 'COMPLETED';
  summary: string;
  notes?: string;
}

export interface SupervisorAccountPublic {
  id: string;
  name: string;
  username: string;
  rank: string;
  status: 'Aktif' | 'Nonaktif';
  hasAccessCode?: boolean;
  createdAt: string;
}

export interface CsvBatchRecord {
  id: string;
  fileName: string;
  periodLabel: string;
  sheetStartDate: string;
  rowCount: number;
  uploadedBy: string;
  uploadedAt: string;
  mode: 'replace' | 'merge';
}

export interface SiteConfigOverride {
  departmentName: string;
  heroTitle: string;
  heroTagline: string;
  heroMission: string;
  portalHeading: string;
  announcementTitle: string;
  announcementBody: string;
  alertStatus: 'NORMAL' | 'SIAGA' | 'DARURAT';
  updatedAt: string;
  updatedBy: string;
}

export interface MedicalNewsItem {
  id: string;
  title: string;
  category: 'Inovasi AI' | 'Operasional EMS' | 'Rekrutmen' | 'Pengumuman';
  publishedAt: string;
  author: string;
  summary: string;
  content: string;
  imageUrl?: string;
}

export interface ServiceFeeItem {
  id: string;
  code: string;
  serviceName: string;
  category: string;
  duration: string;
  feeLabel: string;
  coverageNote: string;
}

export interface EmergencyContactItem {
  id: string;
  unitName: string;
  hotline: string;
  channel: string;
  location: string;
  availability: string;
  responseNote: string;
}

export interface MedicalRegulationItem {
  id: string;
  code: string;
  title: string;
  description: string;
}

export interface RecruitmentPosition {
  id: string;
  title: string;
  division: string;
  rankOffered: string;
  quota: number;
  requirements: string;
  status: 'Buka' | 'Penuh';
}

export interface RecruitmentInfoConfig {
  status: 'DIBUKA' | 'TERBATAS' | 'DITUTUP';
  batchLabel: string;
  deadlineLabel: string;
  generalRequirements: string;
  positions: RecruitmentPosition[];
}

export interface RecruitmentApplication {
  id: string;
  fullName: string;
  username: string;
  contact: string;
  age: number;
  positionId: string;
  positionTitle: string;
  division: string;
  experience: string;
  motivation: string;
  status: 'Baru' | 'Wawancara' | 'Diterima' | 'Ditolak';
  submittedAt: string;
}

export interface PublicInfoHubData {
  news: MedicalNewsItem[];
  serviceFees: ServiceFeeItem[];
  emergencyContacts: EmergencyContactItem[];
  regulations: MedicalRegulationItem[];
  recruitment: RecruitmentInfoConfig;
  updatedAt: string;
  updatedBy: string;
}

export interface ActivityLogEntry {
  id: string;
  timestamp: string;
  actor: string;
  action: string;
  detail: string;
}

export interface SyncEvent {
  type:
    | 'connected'
    | 'vitals_tick'
    | 'record_created'
    | 'record_updated'
    | 'diagnosis_synced'
    | 'site_config_updated'
    | 'members_updated'
    | 'public_hub_updated';
  timestamp: string;
  patients?: PatientRecord[];
  patient?: PatientRecord;
  diagnosis?: DiagnosisRecord;
  siteConfig?: SiteConfigOverride;
  members?: DepartmentMember[];
  publicHub?: PublicInfoHubData;
}
