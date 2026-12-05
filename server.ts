import 'dotenv/config';
import crypto from 'crypto';
import express, { NextFunction, Request, Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, Type } from '@google/genai';
import type {
  ActivityLogEntry,
  AttendanceRecord,
  AttendanceStatus,
  CsvBatchRecord,
  DepartmentMember,
  DiagnosisRecord,
  DutyRecord,
  EmergencyContactItem,
  LanguageCode,
  MedicalNewsItem,
  MedicalRegulationItem,
  OrganSystemId,
  PatientRecord,
  PublicInfoHubData,
  RecruitmentApplication,
  RecruitmentPosition,
  ServiceFeeItem,
  SiteConfigOverride,
  SupervisorAccountPublic,
  SyncEvent,
  UrgencyLevel,
} from './src/types/medical.js';
import {
  calculateSalaryTaxBreakdown,
  parseDepartmentCsv,
  parsePatientsCsv,
  resolveMemberSalaryBreakdown,
} from './src/utils/samdCsvParser.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';
const IS_VERCEL = process.env.VERCEL === '1' || Boolean(process.env.VERCEL_ENV);

// Initialize server-side Gemini client lazily
let cachedAiClient: GoogleGenAI | null = null;
function getAiClient(): GoogleGenAI {
  if (!cachedAiClient) {
    cachedAiClient = new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return cachedAiClient;
}

const BUNDLED_DATA_DIR = fs.existsSync(path.resolve(__dirname, 'data'))
  ? path.resolve(__dirname, 'data')
  : path.resolve(process.cwd(), 'data');
const DATA_DIR = BUNDLED_DATA_DIR;
const RUNTIME_DATA_DIR = IS_VERCEL ? '/tmp/fmd-data' : DATA_DIR;
const RECORDS_FILE = path.join(DATA_DIR, 'medical_records.json');
const MEMBERS_FILE = path.join(DATA_DIR, 'department_members.json');
const ATTENDANCE_FILE = path.join(DATA_DIR, 'attendance_records.json');
const DUTY_FILE = path.join(DATA_DIR, 'duty_records.json');
const SITE_CONFIG_FILE = path.join(DATA_DIR, 'site_config.json');
const PUBLIC_HUB_FILE = path.join(DATA_DIR, 'public_hub.json');
const RECRUITMENT_APPS_FILE = path.join(DATA_DIR, 'recruitment_applications.json');
const SUPERVISOR_ACCOUNTS_FILE = path.join(DATA_DIR, 'supervisor_accounts.json');
const SUPERVISOR_MASTER_FILE = path.join(DATA_DIR, 'supervisor_master_claim.json');
const CSV_BATCHES_FILE = path.join(DATA_DIR, 'csv_batches.json');
const ACTIVITY_LOG_FILE = path.join(DATA_DIR, 'activity_logs.json');
const LATEST_CSV_PATH = 'public/assets/aistudio/Apsensi_SAMD_Futuristic_-_29_Nov_-__05_Des_2bda52fa.csv';
const FALLBACK_CSV_PATH = 'public/assets/aistudio/Apsensi_SAMD_Futuristic_-_29_Nov_-__05_Des_c793a646.csv';
const SAMPLE_CSV_FILE = [
  path.resolve(__dirname, LATEST_CSV_PATH),
  path.resolve(process.cwd(), LATEST_CSV_PATH),
  path.resolve(__dirname, FALLBACK_CSV_PATH),
  path.resolve(process.cwd(), FALLBACK_CSV_PATH),
].find((p) => fs.existsSync(p)) ?? path.resolve(process.cwd(), LATEST_CSV_PATH);

interface SupervisorAccountInternal {
  id: string;
  name: string;
  username: string;
  rank: string;
  status: 'Aktif' | 'Nonaktif';
  salt?: string;
  hash?: string;
  createdAt: string;
}

interface MasterClaimCreds {
  salt: string;
  hash: string;
  createdAt: string;
}

interface SupervisorSession {
  token: string;
  supervisorName: string;
  accountId?: string;
  expiresAt: number;
}

interface CsvBatchInternal extends CsvBatchRecord {
  prevMembers: DepartmentMember[];
  prevAttendance: AttendanceRecord[];
  prevDuties: DutyRecord[];
}

function ensureDataDir(): void {
  if (!fs.existsSync(RUNTIME_DATA_DIR)) {
    fs.mkdirSync(RUNTIME_DATA_DIR, { recursive: true });
  }
}

function loadJsonFile<T>(filePath: string, fallback: T): T {
  try {
    if (IS_VERCEL) {
      const runtimePath = path.join(RUNTIME_DATA_DIR, path.basename(filePath));
      if (fs.existsSync(runtimePath)) {
        const raw = fs.readFileSync(runtimePath, 'utf-8');
        return JSON.parse(raw) as T;
      }
    }
    if (fs.existsSync(filePath)) {
      const raw = fs.readFileSync(filePath, 'utf-8');
      return JSON.parse(raw) as T;
    }
  } catch (err) {
    console.warn(`Could not read ${path.basename(filePath)}:`, err);
  }
  return structuredClone(fallback);
}

function saveJsonFile<T>(filePath: string, data: T): void {
  try {
    ensureDataDir();
    const targetPath = IS_VERCEL
      ? path.join(RUNTIME_DATA_DIR, path.basename(filePath))
      : filePath;
    fs.writeFileSync(targetPath, JSON.stringify(data, null, 2), 'utf-8');
  } catch (err) {
    console.warn(`Could not write ${path.basename(filePath)}:`, err);
  }
}

const DEFAULT_SITE_CONFIG: SiteConfigOverride = {
  departmentName: 'Futuristic Medical',
  heroTitle: 'FUTURISTIC MEDICAL DEPARTMENT',
  heroTagline: 'Di Mana Presisi Medis Bertemu Visi Futuristik, dan Setiap Kehidupan Bermula.',
  heroMission:
    'Membangun Futuristic Medical Department bukan hanya tentang pengobatan hari ini, tetapi menciptakan ekosistem diagnosa AI holografis dan aksesibilitas pasien global yang lebih presisi.',
  portalHeading: 'Portal Layanan Medis',
  announcementTitle: '',
  announcementBody: '',
  alertStatus: 'NORMAL',
  updatedAt: new Date().toISOString(),
  updatedBy: 'System Default',
};

const SEED_MEMBERS: DepartmentMember[] = [
  {
    id: 'mem-01',
    badgeId: 'EMS-001',
    name: 'Dr. Arjuna Pratama, Sp.EM',
    rank: 'Chief Medical Commander',
    rankTier: 'command',
    division: 'Executive Medical Command',
    specialty: 'AI Triage Oversight & Emergency Bio-Response',
    languages: 'ID · EN · JA',
    status: 'On Duty',
  },
  {
    id: 'mem-02',
    badgeId: 'EMS-002',
    name: 'Dr. Elena Vance, MD, PhD',
    rank: 'Deputy Director of Holography',
    rankTier: 'command',
    division: 'Holographic & AI Systems',
    specialty: 'Cardiothoracic 3D Mapping & Clinical AI Validation',
    languages: 'EN · FR · ES',
    status: 'On Duty',
  },
  {
    id: 'mem-03',
    badgeId: 'EMS-014',
    name: 'Dr. Kenji Takahashi, PhD',
    rank: 'Senior Neuro-Diagnostic Lead',
    rankTier: 'specialist',
    division: 'Neurology & Cerebral Telemetry',
    specialty: 'Neural Coherence Scanning & Cortical Diagnostics',
    languages: 'JA · EN · ID',
    status: 'On Duty',
  },
  {
    id: 'mem-04',
    badgeId: 'EMS-019',
    name: 'Dr. Layla Al-Mansoor',
    rank: 'Senior Global Care Specialist',
    rankTier: 'specialist',
    division: 'Global Patient Accessibility Hub',
    specialty: 'Pulmonary Care & Multilingual Patient Triage',
    languages: 'AR · EN · FR',
    status: 'On Duty',
  },
  {
    id: 'mem-05',
    badgeId: 'EMS-027',
    name: 'Raka Mahendra, S.Kep',
    rank: 'Lead Tactical Paramedic',
    rankTier: 'paramedic',
    division: 'EMS Tactical Response',
    specialty: 'Rapid Field Telemetry & Haptic Stabilization',
    languages: 'ID · EN',
    status: 'On Duty',
  },
  {
    id: 'mem-06',
    badgeId: 'EMS-033',
    name: 'Clara Beaumont, RN',
    rank: 'Flight & Bio-Unit Paramedic',
    rankTier: 'paramedic',
    division: 'EMS Air & Critical Evacuation',
    specialty: 'Critical Airway Management & Real-Time EHR Sync',
    languages: 'FR · ES · EN',
    status: 'Standby',
  },
];

const SEED_ATTENDANCE: AttendanceRecord[] = [
  {
    id: 'att-01',
    date: '2026-11-30',
    memberId: 'mem-01',
    badgeId: 'EMS-001',
    memberName: 'Dr. Arjuna Pratama, Sp.EM',
    rank: 'Chief Medical Commander',
    shift: 'Pagi (07:00–15:00)',
    checkIn: '06:52',
    checkOut: '15:08',
    status: 'HADIR',
    notes: 'Briefing komando pagi & audit AI triage.',
  },
  {
    id: 'att-02',
    date: '2026-11-30',
    memberId: 'mem-02',
    badgeId: 'EMS-002',
    memberName: 'Dr. Elena Vance, MD, PhD',
    rank: 'Deputy Director of Holography',
    shift: 'Pagi (07:00–15:00)',
    checkIn: '06:58',
    checkOut: '15:12',
    status: 'HADIR',
    notes: 'Kalibrasi pemindai hologram toraks.',
  },
  {
    id: 'att-03',
    date: '2026-11-30',
    memberId: 'mem-03',
    badgeId: 'EMS-014',
    memberName: 'Dr. Kenji Takahashi, PhD',
    rank: 'Senior Neuro-Diagnostic Lead',
    shift: 'Siang (12:00–20:00)',
    checkIn: '12:11',
    checkOut: '—',
    status: 'TERLAMBAT',
    notes: 'Penyesuaian sinkronisasi lab neuro-telemetri.',
  },
  {
    id: 'att-04',
    date: '2026-11-30',
    memberId: 'mem-04',
    badgeId: 'EMS-019',
    memberName: 'Dr. Layla Al-Mansoor',
    rank: 'Senior Global Care Specialist',
    shift: 'Siang (12:00–20:00)',
    checkIn: '11:55',
    checkOut: '—',
    status: 'HADIR',
    notes: 'Layanan pasien multibahasa RTL & AI translation.',
  },
  {
    id: 'att-05',
    date: '2026-11-30',
    memberId: 'mem-05',
    badgeId: 'EMS-027',
    memberName: 'Raka Mahendra, S.Kep',
    rank: 'Lead Tactical Paramedic',
    shift: 'Malam (20:00–04:00)',
    checkIn: '19:50',
    checkOut: '—',
    status: 'HADIR',
    notes: 'Unit respons cepat sektor selatan.',
  },
  {
    id: 'att-06',
    date: '2026-11-30',
    memberId: 'mem-06',
    badgeId: 'EMS-033',
    memberName: 'Clara Beaumont, RN',
    rank: 'Flight & Bio-Unit Paramedic',
    shift: 'Siaga (Standby)',
    checkIn: '—',
    checkOut: '—',
    status: 'IZIN',
    notes: 'Rotasi istirahat pasca-evakuasi udara.',
  },
];

const SEED_DUTY: DutyRecord[] = [
  {
    id: 'duty-101',
    memberId: 'mem-01',
    badgeId: 'EMS-001',
    memberName: 'Dr. Arjuna Pratama, Sp.EM',
    rank: 'Chief Medical Commander',
    sector: 'Pusat Komando & Triase AI',
    startedAt: '2026-11-30 07:00',
    endedAt: '2026-11-30 15:10',
    durationHours: 8.2,
    patientsHandled: 14,
    dutyState: 'COMPLETED',
    summary: 'Supervisi 14 kasus triase prioritas dengan validasi diagnosa AI.',
  },
  {
    id: 'duty-102',
    memberId: 'mem-02',
    badgeId: 'EMS-002',
    memberName: 'Dr. Elena Vance, MD, PhD',
    rank: 'Deputy Director of Holography',
    sector: 'Suite Hologram Kardiologi A2',
    startedAt: '2026-11-30 07:00',
    endedAt: '2026-11-30 15:15',
    durationHours: 8.3,
    patientsHandled: 11,
    dutyState: 'COMPLETED',
    summary: 'Pemindaian 3D kardiovaskular & sinkronisasi rekam medis real-time.',
  },
  {
    id: 'duty-103',
    memberId: 'mem-03',
    badgeId: 'EMS-014',
    memberName: 'Dr. Kenji Takahashi, PhD',
    rank: 'Senior Neuro-Diagnostic Lead',
    sector: 'Neuro-Telemetry Bay 04',
    startedAt: '2026-11-30 12:11',
    endedAt: 'Berlangsung',
    durationHours: 6.5,
    patientsHandled: 7,
    dutyState: 'ACTIVE',
    summary: 'Pemantauan koherensi saraf pasien akut & kalibrasi gestur kamera.',
  },
  {
    id: 'duty-104',
    memberId: 'mem-04',
    badgeId: 'EMS-019',
    memberName: 'Dr. Layla Al-Mansoor',
    rank: 'Senior Global Care Specialist',
    sector: 'Global Accessibility Hub',
    startedAt: '2026-11-30 12:00',
    endedAt: 'Berlangsung',
    durationHours: 6.7,
    patientsHandled: 9,
    dutyState: 'ACTIVE',
    summary: 'Konsultasi pasien internasional lintas 6 bahasa.',
  },
  {
    id: 'duty-105',
    memberId: 'mem-05',
    badgeId: 'EMS-027',
    memberName: 'Raka Mahendra, S.Kep',
    rank: 'Lead Tactical Paramedic',
    sector: 'EMS Tactical Unit 02',
    startedAt: '2026-11-29 20:00',
    endedAt: '2026-11-30 04:05',
    durationHours: 8.1,
    patientsHandled: 6,
    dutyState: 'COMPLETED',
    summary: 'Stabilisasi trauma lapangan dan transfer telemetri ambulans.',
  },
  {
    id: 'duty-106',
    memberId: 'mem-06',
    badgeId: 'EMS-033',
    memberName: 'Clara Beaumont, RN',
    rank: 'Flight & Bio-Unit Paramedic',
    sector: 'EMS Air Evacuation Alpha',
    startedAt: '2026-11-29 08:00',
    endedAt: '2026-11-29 18:00',
    durationHours: 10.0,
    patientsHandled: 5,
    dutyState: 'COMPLETED',
    summary: 'Evakuasi medis udara antar-wilayah dan serah terima EHR.',
  },
];

const SEED_PATIENTS: PatientRecord[] = [
  {
    id: 'pat-101',
    mrn: 'HSMD-2026-0101',
    fullName: 'Nadia Kusuma Wardhani',
    age: 38,
    gender: 'F',
    bloodType: 'O+',
    preferredLanguage: 'id',
    ward: 'Cardio-Holography Suite A2',
    triageStatus: 'PRIORITY',
    attendingPhysician: 'Dr. Elena Vance, MD, PhD',
    allergies: ['Penicillin'],
    clinicalNotes:
      'Pasien melaporkan palpitasi intermiten dan rasa sesak ringan di dada kiri setelah aktivitas fisik sedang. Riwayat hipertensi terkontrol.',
    vitals: {
      heartRateBpm: 94,
      bloodPressureSys: 138,
      bloodPressureDia: 86,
      spo2Pct: 97,
      tempC: 36.9,
      respiratoryRate: 18,
      neuralCoherenceHz: 11.4,
    },
    vitalsHistory: [
      { time: '10:00', heartRateBpm: 88, spo2Pct: 98 },
      { time: '10:15', heartRateBpm: 91, spo2Pct: 98 },
      { time: '10:30', heartRateBpm: 96, spo2Pct: 97 },
      { time: '10:45', heartRateBpm: 94, spo2Pct: 97 },
    ],
    diagnoses: [],
    lastSyncedAt: new Date().toISOString(),
  },
  {
    id: 'pat-102',
    mrn: 'HSMD-2026-0102',
    fullName: 'Haruto Sato',
    age: 52,
    gender: 'M',
    bloodType: 'A+',
    preferredLanguage: 'ja',
    ward: 'Neuro-Telemetry Bay 04',
    triageStatus: 'URGENT',
    attendingPhysician: 'Dr. Kenji Takahashi, PhD',
    allergies: ['Iodine Contrast'],
    clinicalNotes:
      'Acute occipital headache with transient visual aura and mild cervical stiffness over the past 4 hours. Monitoring cerebral perfusion.',
    vitals: {
      heartRateBpm: 82,
      bloodPressureSys: 146,
      bloodPressureDia: 92,
      spo2Pct: 98,
      tempC: 37.2,
      respiratoryRate: 16,
      neuralCoherenceHz: 8.7,
    },
    vitalsHistory: [
      { time: '10:00', heartRateBpm: 78, spo2Pct: 99 },
      { time: '10:15', heartRateBpm: 80, spo2Pct: 98 },
      { time: '10:30', heartRateBpm: 84, spo2Pct: 98 },
      { time: '10:45', heartRateBpm: 82, spo2Pct: 98 },
    ],
    diagnoses: [],
    lastSyncedAt: new Date().toISOString(),
  },
  {
    id: 'pat-103',
    mrn: 'HSMD-2026-0103',
    fullName: 'Layla Al-Rashid',
    age: 29,
    gender: 'F',
    bloodType: 'B+',
    preferredLanguage: 'ar',
    ward: 'Pulmonary Care Unit P1',
    triageStatus: 'ROUTINE',
    attendingPhysician: 'Dr. Layla Al-Mansoor',
    allergies: [],
    clinicalNotes:
      'Post-viral dry cough and mild bronchial wheezing on exertion. Spirometry holographic baseline scheduled.',
    vitals: {
      heartRateBpm: 76,
      bloodPressureSys: 118,
      bloodPressureDia: 74,
      spo2Pct: 96,
      tempC: 37.1,
      respiratoryRate: 20,
      neuralCoherenceHz: 12.1,
    },
    vitalsHistory: [
      { time: '10:00', heartRateBpm: 74, spo2Pct: 97 },
      { time: '10:15', heartRateBpm: 75, spo2Pct: 96 },
      { time: '10:30', heartRateBpm: 77, spo2Pct: 96 },
      { time: '10:45', heartRateBpm: 76, spo2Pct: 96 },
    ],
    diagnoses: [],
    lastSyncedAt: new Date().toISOString(),
  },
];

const SEED_SUPERVISOR_ACCOUNTS: SupervisorAccountInternal[] = [
  {
    id: 'sup-01',
    name: 'Charles Carrington',
    username: 'bane.89',
    rank: 'Wakil Kepala Rumah Sakit',
    status: 'Aktif',
    createdAt: '2026-11-29T08:00:00.000Z',
  },
  {
    id: 'sup-02',
    name: 'Alvaro Arthemis',
    username: 'rumere2705',
    rank: 'Konsultan Medis Utama',
    status: 'Aktif',
    createdAt: '2026-11-29T08:00:00.000Z',
  },
  {
    id: 'sup-03',
    name: 'Justine Arthemis',
    username: 'helznur',
    rank: 'Konsultan Medis Utama',
    status: 'Aktif',
    createdAt: '2026-11-29T08:00:00.000Z',
  },
  {
    id: 'sup-04',
    name: 'Oliver_Theodore',
    username: 'asep_ganz',
    rank: 'Kepala Ruangan',
    status: 'Aktif',
    createdAt: '2026-11-29T08:00:00.000Z',
  },
  {
    id: 'sup-05',
    name: 'Leonard Carrington',
    username: 'LinuxSamp',
    rank: 'Kepala Ruangan',
    status: 'Aktif',
    createdAt: '2026-11-29T08:00:00.000Z',
  },
  {
    id: 'sup-06',
    name: 'Jackson_James',
    username: 'dapit030605',
    rank: 'Kepala Ruangan',
    status: 'Aktif',
    createdAt: '2026-11-29T08:00:00.000Z',
  },
  {
    id: 'sup-07',
    name: 'Hendra_Wijaya',
    username: 'adit12340962',
    rank: 'Kepala Ruangan',
    status: 'Aktif',
    createdAt: '2026-11-29T08:00:00.000Z',
  },
  {
    id: 'sup-08',
    name: 'Vian_Malfian',
    username: 'viann_me',
    rank: 'Kepala Ruangan',
    status: 'Aktif',
    createdAt: '2026-11-29T08:00:00.000Z',
  },
];

function loadInitialCsvSeed() {
  try {
    if (fs.existsSync(SAMPLE_CSV_FILE)) {
      const csvRaw = fs.readFileSync(SAMPLE_CSV_FILE, 'utf-8');
      return parseDepartmentCsv(csvRaw);
    }
  } catch (err) {
    console.warn('Could not parse initial SAMD CSV seed:', err);
  }
  return null;
}

const initialCsvSeed = loadInitialCsvSeed();

let patients: PatientRecord[] = loadJsonFile(RECORDS_FILE, SEED_PATIENTS);
let members: DepartmentMember[] = loadJsonFile(
  MEMBERS_FILE,
  initialCsvSeed?.members ?? SEED_MEMBERS
);
let attendanceRecords: AttendanceRecord[] = loadJsonFile(
  ATTENDANCE_FILE,
  initialCsvSeed?.attendanceRecords.length ? initialCsvSeed.attendanceRecords : SEED_ATTENDANCE
);
let dutyRecords: DutyRecord[] = loadJsonFile(
  DUTY_FILE,
  initialCsvSeed?.dutyRecords.length ? initialCsvSeed.dutyRecords : SEED_DUTY
);

// Seamless upgrade if older persisted members lacked numeric salary fields / SAMD badge prefix
if (
  initialCsvSeed?.members?.length &&
  members.length > 0 &&
  members[0].totalSalaryNum === undefined
) {
  const customManualMembers = members.filter((m) => !m.id.startsWith('mem-csv-'));
  members = [...initialCsvSeed.members, ...customManualMembers];
  if (initialCsvSeed.attendanceRecords.length) {
    const manualAtt = attendanceRecords.filter((a) => !a.id.startsWith('att-csv-'));
    attendanceRecords = [...manualAtt, ...initialCsvSeed.attendanceRecords];
  }
  if (initialCsvSeed.dutyRecords.length) {
    const manualDuty = dutyRecords.filter((d) => !d.id.startsWith('duty-csv-'));
    dutyRecords = [...manualDuty, ...initialCsvSeed.dutyRecords];
  }
  saveJsonFile(MEMBERS_FILE, members);
  saveJsonFile(ATTENDANCE_FILE, attendanceRecords);
  saveJsonFile(DUTY_FILE, dutyRecords);
}

// Reconcile persisted CSV members whose dutyCount or 15% salary tax breakdown needs syncing
let reconciledMemberCounts = false;
members = members.map((m) => {
  const breakdown = resolveMemberSalaryBreakdown(m);
  const vals = m.dailyAttendance ? Object.values(m.dailyAttendance) : [];
  const hadirFromDaily = vals.filter((v) => v === '✅').length;
  const izinFromDaily = vals.filter((v) => v === '📝').length;
  const absenFromDaily = vals.filter((v) => v === '❌').length;
  const nextDuty = m.dailyAttendance ? Math.max(m.dutyCount ?? 0, hadirFromDaily) : (m.dutyCount ?? 0);
  const nextCuti = m.dailyAttendance ? Math.max(m.cutiCount ?? 0, izinFromDaily) : (m.cutiCount ?? 0);
  const nextAbsen = m.dailyAttendance ? Math.max(m.absenCount ?? 0, absenFromDaily) : (m.absenCount ?? 0);
  if (
    nextDuty !== (m.dutyCount ?? 0) ||
    nextCuti !== (m.cutiCount ?? 0) ||
    nextAbsen !== (m.absenCount ?? 0) ||
    m.taxAmountNum !== breakdown.taxAmount ||
    m.netSalaryNum !== breakdown.netSalary
  ) {
    reconciledMemberCounts = true;
    return {
      ...m,
      dutyCount: nextDuty,
      cutiCount: nextCuti,
      absenCount: nextAbsen,
      totalSalaryNum: breakdown.grossSalary,
      taxAmountNum: breakdown.taxAmount,
      netSalaryNum: breakdown.netSalary,
    };
  }
  return m;
});
if (reconciledMemberCounts) {
  saveJsonFile(MEMBERS_FILE, members);
}

let siteConfig: SiteConfigOverride = loadJsonFile(SITE_CONFIG_FILE, DEFAULT_SITE_CONFIG);

const DEFAULT_PUBLIC_HUB: PublicInfoHubData = {
  news: [
    {
      id: 'news-01',
      title: 'Peluncuran Konsol Holografi AI Generasi Ke-4 di Unit Triase Pusat',
      category: 'Inovasi AI',
      publishedAt: '2026-12-01',
      author: 'Dr. Elena Vance, MD, PhD',
      imageUrl: '/src/assets/images/news_hologram_ai_suite_1796116417761.jpg',
      summary:
        'Pemindaian anatomi 3D interaktif kini terhubung langsung dengan mesin diagnosa AI real-time untuk mempercepat deteksi dini kelainan kardio dan neuro.',
      content:
        'Futuristic Medical Department resmi mengaktifkan Konsol Holografi AI Generasi Ke-4 di seluruh bilik triase utama. Teknologi ini memadukan navigasi gestur sentuh maupun kamera tanpa sentuh dengan umpan balik haptik serta sinkronisasi langsung ke rekam medis elektronik pasien dalam enam bahasa global.',
    },
    {
      id: 'news-02',
      title: 'Open Recruitment Paramedis & Spesialis SAMD Gelombang IV Dibuka',
      category: 'Rekrutmen',
      publishedAt: '2026-11-30',
      author: 'Komando Pimpinan Medis',
      imageUrl: '/src/assets/images/news_ems_recruitment_team_1796116418401.jpg',
      summary:
        'Kesempatan bergabung sebagai Paramedis Taktis EMS, Perawat Holografi, dan Dokter Spesialis Triase AI dibuka hingga 15 Desember 2026.',
      content:
        'Pimpinan Futuristic Medical Department membuka penerimaan tenaga medis baru untuk memperkuat rotasi layanan 24/7. Calon pelamar dapat mengajukan lamaran langsung melalui formulir Open Recruitment pada menu Berita & Karir untuk ditinjau langsung oleh Kepala Rumah Sakit dan Wakil Kepala Rumah Sakit.',
    },
    {
      id: 'news-03',
      title: 'Peningkatan Kesiapsiagaan Unit Evakuasi Udara & Ambulans Taktis 24/7',
      category: 'Operasional EMS',
      publishedAt: '2026-11-29',
      author: 'Charles Carrington',
      imageUrl: '/src/assets/images/news_tactical_ems_evac_1796116418530.jpg',
      summary:
        'Waktu respons rata-rata unit lapangan SAMD ditingkatkan di bawah 4 menit dengan dukungan telemetri biometrik langsung dari lokasi kejadian.',
      content:
        'Melalui sinkronisasi jaringan ambulans taktis dan helipad trauma kritis, setiap tanda vital pasien di lapangan kini langsung tampil di layar ruang bedah dan bilik triase sebelum ambulans tiba di rumah sakit.',
    },
    {
      id: 'news-04',
      title: 'Regulasi Tarif Layanan Rumah Sakit Futuristic Per Tanggal 27 November 2026',
      category: 'Pengumuman',
      publishedAt: '2026-11-27',
      author: 'Komando Pimpinan Rumah Sakit',
      imageUrl: '/src/assets/images/news_hospital_reception_care_1796116418723.jpg',
      summary:
        'Pemberlakuan daftar harga umum, operasi & treatment, potongan BPJS 25%, sistem KTA khusus 8 instansi (di atas pangkat Import & non-All TNF), serta gaji 3 minggu sekali dengan pajak 15% (≥ Rp4 juta).',
      content:
        'Berlaku resmi untuk seluruh layanan Futuristic Medical Department: (1) Sistem KTA hanya berlaku bagi LSPD, LVPD, SFPD, Pemerintah, Bengkel, Pedagang, BIN, dan CNN yang berpangkat di atas Import (wajib On-Duty & menunjukkan KTP/KTA). (2) KTA TIDAK BERLAKU bagi All TNF — apabila personel All TNF ingin mendapatkan diskon layanan, petugas wajib mengarahkan untuk membuat BPJS aktif (Rp 2.500.000) agar memperoleh potongan 25% Operasi & Treatment. (3) Gaji personel SAMD dicairkan setiap 3 minggu sekali dan gaji Rp 4.000.000 ke atas dikenakan pajak 15%.',
    },
  ],
  serviceFees: [
    {
      id: 'fee-01',
      code: 'UMM-01',
      serviceName: '1 Paket (Bandage 10 & Pill 5)',
      category: 'Daftar Harga Umum',
      duration: 'Pembelian Langsung',
      feeLabel: 'Rp 300.000',
      coverageNote:
        'Warga Sipil Max 2 Paket/hari · Faction (Polisi/BIN/TNF) Max 5 · Faction Lain (Pemerintah/Bengkel/Pedagang/CNN) Max 4. KTA khusus 8 instansi > Import.',
    },
    {
      id: 'fee-02',
      code: 'UMM-02',
      serviceName: 'VAKSIN',
      category: 'Daftar Harga Umum',
      duration: '15 menit',
      feeLabel: 'Rp 1.500.000',
      coverageNote: 'Imunisasi medis resmi departemen & sertifikat vaksinasi.',
    },
    {
      id: 'fee-03',
      code: 'UMM-03',
      serviceName: 'SKS (Surat Keterangan Sehat)',
      category: 'Daftar Harga Umum',
      duration: '15 menit',
      feeLabel: 'Rp 1.000.000',
      coverageNote: 'Pemeriksaan fisik & rekam biometrik standar.',
    },
    {
      id: 'fee-04',
      code: 'UMM-04',
      serviceName: 'BPJS (Pendaftaran Baru)',
      category: 'Daftar Harga Umum',
      duration: 'Aktivasi Langsung',
      feeLabel: 'Rp 2.500.000',
      coverageNote:
        'Memberikan potongan harga 25% Operasi & Treatment. Wajib diarahkan bagi All TNF & pangkat Import ke bawah untuk diskon (KTA tidak berlaku).',
    },
    {
      id: 'fee-05',
      code: 'UMM-05',
      serviceName: 'PERPANJANGAN (BPJS)',
      category: 'Daftar Harga Umum',
      duration: 'Aktivasi Langsung',
      feeLabel: 'Rp 400.000',
      coverageNote: 'Perpanjangan masa aktif jaminan BPJS Rumah Sakit Futuristic.',
    },
    {
      id: 'fee-06',
      code: 'UMM-06',
      serviceName: 'PEMAKAMAN',
      category: 'Daftar Harga Umum',
      duration: 'Layanan Lengkap',
      feeLabel: 'Rp 5.000.000',
      coverageNote: 'Prosedur administrasi & pemakaman resmi rumah sakit.',
    },
    {
      id: 'fee-07',
      code: 'UMM-07',
      serviceName: 'UNBLACKLIST',
      category: 'Daftar Harga Umum',
      duration: 'Verifikasi Pimpinan',
      feeLabel: 'Rp 2.000.000',
      coverageNote: 'Pemulihan akses layanan medis sesuai persetujuan atasan.',
    },
    {
      id: 'fee-08',
      code: 'OPR-01',
      serviceName: 'Operasi Berat (-101 • -499 • -500 CK)',
      category: 'Biaya Operasi',
      duration: 'Kepala, Jantung, Hati, Perut, DLL',
      feeLabel: 'Rp 700.000',
      coverageNote:
        'Pemegang BPJS mendapat potongan 25% (menjadi Rp 525.000). All TNF diarahkan daftar BPJS karena KTA tidak berlaku.',
    },
    {
      id: 'fee-09',
      code: 'OPR-02',
      serviceName: 'Operasi Lokal (0 • -100)',
      category: 'Biaya Operasi',
      duration: 'Luka Tembak, Tusuk, Bakar, Patah Tulang, DLL',
      feeLabel: 'Rp 500.000',
      coverageNote:
        'Pemegang BPJS mendapat potongan 25% (menjadi Rp 375.000). All TNF diarahkan daftar BPJS karena KTA tidak berlaku.',
    },
    {
      id: 'fee-10',
      code: 'TRT-01',
      serviceName: 'Revive',
      category: 'Biaya Revive/Treatment',
      duration: 'Darurat 24/7',
      feeLabel: 'Rp 150.000',
      coverageNote: 'Tindakan resusitasi medis darurat di lokasi maupun rumah sakit.',
    },
    {
      id: 'fee-11',
      code: 'TRT-02',
      serviceName: 'Treatment',
      category: 'Biaya Revive/Treatment',
      duration: '15 menit',
      feeLabel: 'Rp 125.000',
      coverageNote:
        'Pemegang BPJS mendapat potongan 25% (menjadi Rp 93.750). All TNF diarahkan daftar BPJS karena KTA tidak berlaku.',
    },
  ],
  emergencyContacts: [
    {
      id: 'cnt-01',
      unitName: 'Pusat Dispatch Darurat SAMD 24/7',
      hotline: '119 / +62 21-5099-1190',
      channel: 'Radio Medis Freq 142.50 MHz',
      location: 'Gedung Utama Sayap Utara — Pusat Komando Triase',
      availability: '00:00 – 24:00 (24/7)',
      responseNote: 'Respons armada EMS rata-rata di bawah 4 menit.',
    },
    {
      id: 'cnt-02',
      unitName: 'Unit Trauma Kritis & Evakuasi Udara',
      hotline: '119-EXT 2 / +62 21-5099-2200',
      channel: 'Helipad Alpha & Jalur Prioritas',
      location: 'Dek Udara Lantai Atap — Sektor Trauma Alpha',
      availability: '00:00 – 24:00 (24/7)',
      responseNote: 'Khusus pasien henti jantung, stroke akut, dan trauma lapangan.',
    },
    {
      id: 'cnt-03',
      unitName: 'Telemedis & Aksesibilitas Multibahasa Global',
      hotline: '+62 21-5099-4400',
      channel: 'Konsultasi Video & AI Translation',
      location: 'Global Patient Accessibility Hub Lt. 2',
      availability: '00:00 – 24:00 (24/7)',
      responseNote: 'Mendukung bahasa ID, EN, JA, AR, ES, dan FR secara langsung.',
    },
    {
      id: 'cnt-04',
      unitName: 'Loket Rekam Medis & Informasi Layanan',
      hotline: '+62 21-5099-4410',
      channel: 'EHR Sync & Administrasi Pasien',
      location: 'Lobby Utama Lantai 1 — Meja Registrasi Sentral',
      availability: '06:00 – 22:00 WIB',
      responseNote: 'Pengurusan klaim, surat sehat, dan salinan rekam medis resmi.',
    },
  ],
  regulations: [
    {
      id: 'reg-01',
      code: 'Regulasi 27 Nov 2026 — Poin 01',
      title: 'Batas Pembelian Obat & Perban (Bandage & Pill) Per Hari',
      description:
        'Warga Sipil: Max 2 Paket/hari | Faction (Polisi, TNF, BIN): Max 5 Paket/hari | Faction Lain (Pemerintah, Mekanik, Resto, Ojek): Max 4 Paket/hari. (1 Paket = Bandage 10 & Pill 5 seharga Rp 300.000).',
    },
    {
      id: 'reg-02',
      code: 'Regulasi 27 Nov 2026 — Poin 02',
      title: 'Syarat & Ketentuan Pembelian Obat / Perban (Wajib KTP)',
      description:
        '(!) Jika membeli obat atau perban (Bandage & Pill), pembeli wajib memiliki KTP yang sah dan menunjukkannya secara langsung kepada petugas EMS yang bertugas.',
    },
    {
      id: 'reg-03',
      code: 'Regulasi KTA Resmi — Poin 03',
      title: 'Sistem KTA Hanya Berlaku Bagi 8 Instansi (Pangkat Di Atas Import)',
      description:
        '(!) Sistem KTA resmi hanya berlaku bagi anggota LSPD, LVPD, SFPD, Pemerintah, Bengkel, Pedagang, BIN, dan CNN yang berpangkat di atas Import, berstatus On-Duty (seragam dinas resmi), serta menunjukkan KTP atau KTA yang sah.',
    },
    {
      id: 'reg-04',
      code: 'Pengecualian All TNF — Poin 04',
      title: 'KTA Tidak Berlaku Bagi All TNF (Arahkan Buat BPJS untuk Diskon)',
      description:
        '(!) KTA TIDAK BERLAKU bagi All TNF. Jika anggota All TNF (atau personel berpangkat Import ke bawah) ingin mendapatkan diskon biaya medis, petugas wajib mengarahkan mereka membuat/mengaktifkan BPJS terlebih dahulu.',
    },
    {
      id: 'reg-05',
      code: 'Diskon BPJS 25% — Poin 05',
      title: 'Ketentuan Potongan Harga BPJS 25%',
      description:
        'Jika pasien memiliki BPJS aktif (Daftar Baru Rp 2.500.000 / Perpanjang Rp 400.000), biaya Operasi Berat (Rp 700.000 → Rp 525.000), Operasi Lokal (Rp 500.000 → Rp 375.000), dan Treatment (Rp 125.000 → Rp 93.750) otomatis dipotong 25%.',
    },
    {
      id: 'reg-06',
      code: 'Kebijakan Gaji SAMD — Poin 06',
      title: 'Siklus Pencairan Gaji 3 Minggu Sekali & Pajak Penghasilan 15%',
      description:
        'Pencairan gaji anggota SAMD dilaksanakan setiap 3 minggu sekali bagi personel yang memenuhi syarat Req Gaji dan minimal 3 kali duty. Gaji sebesar Rp 4.000.000 ke atas dikenakan potongan pajak 15%.',
    },
  ],
  recruitment: {
    status: 'DIBUKA',
    batchLabel: 'Gelombang IV — Periode Desember 2026',
    deadlineLabel: '15 Desember 2026',
    generalRequirements:
      'Berusia minimal 20 tahun, memiliki integritas tinggi, bersedia bertugas dalam sistem shift 24/7, mampu mengoperasikan sistem rekam medis digital, serta memiliki sertifikat atau latar belakang pelatihan medis/EMS.',
    positions: [
      {
        id: 'pos-01',
        title: 'Paramedis Taktis EMS',
        division: 'EMS Tactical Response',
        rankOffered: 'Paramedis / Trainee EMS',
        quota: 10,
        requirements: 'Sertifikasi BLS/BTLS, tanggap darurat lapangan, siap bertugas shift malam.',
        status: 'Buka',
      },
      {
        id: 'pos-02',
        title: 'Perawat Unit Holografi & IGD',
        division: 'Keperawatan',
        rankOffered: 'Perawat Umum / Spesialis',
        quota: 8,
        requirements: 'Pengalaman keperawatan klinis, memahami monitor tanda vital & EHR.',
        status: 'Buka',
      },
      {
        id: 'pos-03',
        title: 'Dokter Spesialis Triase AI',
        division: 'Dokter & Spesialis',
        rankOffered: 'Dokter Spesialis',
        quota: 4,
        requirements: 'STR aktif, menguasai interpretasi pemindaian 3D & triase prioritas.',
        status: 'Buka',
      },
      {
        id: 'pos-04',
        title: 'Operator Telemedis & Administrasi Medis',
        division: 'Administrasi Medis',
        rankOffered: 'Staf Administrasi & Akses Global',
        quota: 5,
        requirements: 'Menguasai minimal 2 bahasa (ID/EN), teliti dalam pencatatan rekam medis.',
        status: 'Buka',
      },
    ],
  },
  updatedAt: new Date().toISOString(),
  updatedBy: 'System Default',
};

let publicHub: PublicInfoHubData = loadJsonFile(PUBLIC_HUB_FILE, DEFAULT_PUBLIC_HUB);
let recruitmentApplications: RecruitmentApplication[] = loadJsonFile(RECRUITMENT_APPS_FILE, []);

let supervisorAccounts: SupervisorAccountInternal[] = loadJsonFile(
  SUPERVISOR_ACCOUNTS_FILE,
  SEED_SUPERVISOR_ACCOUNTS
);
let claimedMasterCreds: MasterClaimCreds | null = loadJsonFile<MasterClaimCreds | null>(
  SUPERVISOR_MASTER_FILE,
  null
);
let csvBatches: CsvBatchInternal[] = loadJsonFile(CSV_BATCHES_FILE, []);
let activityLogs: ActivityLogEntry[] = loadJsonFile(ACTIVITY_LOG_FILE, [
  {
    id: 'log-init',
    timestamp: new Date().toISOString(),
    actor: 'System',
    action: 'Inisialisasi Roster SAMD',
    detail: `Memuat ${members.length} anggota dari database/CSV awal.`,
  },
]);

function hashAccessCode(code: string): { salt: string; hash: string } {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(code, salt, 64).toString('hex');
  return { salt, hash };
}

function verifyScryptHash(code: string, salt: string, expectedHex: string): boolean {
  try {
    const derived = crypto.scryptSync(code, salt, 64);
    const expected = Buffer.from(expectedHex, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

function verifyEnvCode(input: string, envCode: string): boolean {
  try {
    const a = crypto.createHash('sha256').update(input).digest();
    const b = crypto.createHash('sha256').update(envCode).digest();
    return crypto.timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

function hasConfiguredSupervisorCredentials(): boolean {
  if (process.env.SUPERVISOR_ACCESS_CODE && process.env.SUPERVISOR_ACCESS_CODE.trim()) {
    return true;
  }
  if (claimedMasterCreds?.salt && claimedMasterCreds?.hash) {
    return true;
  }
  return supervisorAccounts.some(
    (acc) => acc.status === 'Aktif' && Boolean(acc.salt && acc.hash)
  );
}

const SESSION_TTL_MS = 12 * 60 * 60 * 1000;
const EPHEMERAL_SESSION_KEY = crypto.randomBytes(32).toString('hex');
const supervisorSessions = new Map<string, SupervisorSession>();
const revokedTokenIds = new Set<string>();
const requestSessionMap = new WeakMap<Request, SupervisorSession>();

function getSessionSigningKey(): string {
  const configured =
    process.env.SESSION_SECRET ||
    process.env.SUPERVISOR_ACCESS_CODE ||
    process.env.GEMINI_API_KEY;
  if (configured && configured.trim()) {
    return configured.trim();
  }
  if (IS_VERCEL) {
    const scopeHint =
      process.env.VERCEL_PROJECT_PRODUCTION_URL ||
      process.env.VERCEL_DEPLOYMENT_ID ||
      process.env.VERCEL_URL ||
      'vercel-fmd-runtime';
    const seedIds = SEED_SUPERVISOR_ACCOUNTS.map((a) => a.id).join(':');
    return crypto
      .createHash('sha256')
      .update(`fmd-vercel-session-v1:${scopeHint}:${seedIds}`)
      .digest('hex');
  }
  return EPHEMERAL_SESSION_KEY;
}

function signSessionPayload(payload: {
  sub: string;
  aid?: string;
  exp: number;
  jti: string;
}): string {
  const encoded = Buffer.from(JSON.stringify(payload), 'utf-8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSessionSigningKey())
    .update(encoded)
    .digest('hex');
  return `${encoded}.${sig}`;
}

function verifySignedSessionToken(token: string): (SupervisorSession & { jti: string }) | null {
  const dotIdx = token.indexOf('.');
  if (dotIdx <= 0) return null;
  const encoded = token.slice(0, dotIdx);
  const sigHex = token.slice(dotIdx + 1);
  if (!encoded || !sigHex) return null;

  try {
    const expectedSig = crypto
      .createHmac('sha256', getSessionSigningKey())
      .update(encoded)
      .digest();
    const providedSig = Buffer.from(sigHex, 'hex');
    if (expectedSig.length !== providedSig.length) return null;
    if (!crypto.timingSafeEqual(expectedSig, providedSig)) return null;

    const decoded = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf-8')) as {
      sub?: unknown;
      aid?: unknown;
      exp?: unknown;
      jti?: unknown;
    };
    if (
      typeof decoded.sub !== 'string' ||
      typeof decoded.exp !== 'number' ||
      typeof decoded.jti !== 'string'
    ) {
      return null;
    }
    if (decoded.exp <= Date.now() || revokedTokenIds.has(decoded.jti)) {
      return null;
    }
    return {
      token,
      supervisorName: decoded.sub,
      accountId: typeof decoded.aid === 'string' ? decoded.aid : undefined,
      expiresAt: decoded.exp,
      jti: decoded.jti,
    };
  } catch {
    return null;
  }
}

function pruneExpiredSessions(): void {
  const now = Date.now();
  for (const [token, session] of supervisorSessions.entries()) {
    if (session.expiresAt <= now) {
      supervisorSessions.delete(token);
    }
  }
}

function issueSupervisorSession(supervisorName: string, accountId?: string): SupervisorSession {
  pruneExpiredSessions();
  const expiresAt = Date.now() + SESSION_TTL_MS;
  const jti = crypto.randomBytes(16).toString('hex');
  const token = signSessionPayload({
    sub: supervisorName,
    ...(accountId ? { aid: accountId } : {}),
    exp: expiresAt,
    jti,
  });
  const session: SupervisorSession = {
    token,
    supervisorName,
    accountId,
    expiresAt,
  };
  supervisorSessions.set(token, session);
  return session;
}

function extractBearerToken(req: Request): string | null {
  const rawAuth = req.headers.authorization;
  if (typeof rawAuth !== 'string') return null;
  const match = rawAuth.match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() : null;
}

function requireSupervisorAuth(req: Request, res: Response, next: NextFunction): void {
  pruneExpiredSessions();
  const token = extractBearerToken(req);
  if (!token) {
    res.status(401).json({ error: 'Sesi Portal Atasan diperlukan. Silakan masukkan Kode Akses.' });
    return;
  }
  const verified = verifySignedSessionToken(token);
  const cached = supervisorSessions.get(token);
  const session = verified ?? cached;
  if (!session || session.expiresAt <= Date.now()) {
    if (cached) supervisorSessions.delete(token);
    res.status(401).json({ error: 'Sesi Portal Atasan telah berakhir. Silakan masuk kembali.' });
    return;
  }
  requestSessionMap.set(req, session);
  next();
}

function toPublicSupervisorAccount(acc: SupervisorAccountInternal): SupervisorAccountPublic {
  return {
    id: acc.id,
    name: acc.name,
    username: acc.username,
    rank: acc.rank,
    status: acc.status,
    hasAccessCode: Boolean(acc.salt && acc.hash),
    createdAt: acc.createdAt,
  };
}

function toPublicCsvBatch(batch: CsvBatchInternal): CsvBatchRecord {
  return {
    id: batch.id,
    fileName: batch.fileName,
    periodLabel: batch.periodLabel,
    sheetStartDate: batch.sheetStartDate,
    rowCount: batch.rowCount,
    uploadedBy: batch.uploadedBy,
    uploadedAt: batch.uploadedAt,
    mode: batch.mode,
  };
}

function computeNextSamdBadgeId(): string {
  let maxNum = 0;
  for (const m of members) {
    const match = m.badgeId.match(/(?:SAMD|EMS)-(\d+)/i);
    if (match) {
      const n = Number(match[1]);
      if (Number.isFinite(n) && n > maxNum) maxNum = n;
    }
  }
  return `SAMD-${String(maxNum + 1).padStart(3, '0')}`;
}

function computeDurationHours(checkIn: string, checkOut: string): number {
  const m1 = checkIn.match(/^(\d{1,2}):(\d{2})$/);
  const m2 = checkOut.match(/^(\d{1,2}):(\d{2})$/);
  if (!m1 || !m2) return 8;
  const startMins = Number(m1[1]) * 60 + Number(m1[2]);
  let endMins = Number(m2[1]) * 60 + Number(m2[2]);
  if (endMins <= startMins) endMins += 24 * 60;
  const diff = (endMins - startMins) / 60;
  return Math.max(0.5, Math.min(24, Number(diff.toFixed(1))));
}

function recordActivityLog(actor: string, action: string, detail: string): void {
  const entry: ActivityLogEntry = {
    id: `log-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    timestamp: new Date().toISOString(),
    actor: actor.slice(0, 80),
    action: action.slice(0, 80),
    detail: detail.slice(0, 240),
  };
  activityLogs = [entry, ...activityLogs].slice(0, 120);
  saveJsonFile(ACTIVITY_LOG_FILE, activityLogs);
}

function resolveSupervisorActor(req: Request): string {
  const session = requestSessionMap.get(req);
  if (session?.supervisorName) {
    return session.supervisorName;
  }
  const rawHeader = req.headers['x-supervisor-actor'];
  const actor = Array.isArray(rawHeader) ? rawHeader[0] : rawHeader;
  const trimmed = String(actor ?? '').trim().slice(0, 80);
  return trimmed || 'Kepala Rumah Sakit';
}

// SSE Clients Registry
const sseClients = new Set<Response>();

function broadcastSyncEvent(event: SyncEvent): void {
  const payload = `data: ${JSON.stringify(event)}\n\n`;
  for (const client of sseClients) {
    try {
      client.write(payload);
    } catch {
      sseClients.delete(client);
    }
  }
}

// Live biometric telemetry tick helper (disabled on serverless Vercel cold functions)
function startTelemetryInterval(): void {
  setInterval(() => {
    if (sseClients.size === 0) return;
    const now = new Date();
    const timeLabel = now.toTimeString().slice(0, 5);

    patients = patients.map((p) => {
      const hrDelta = Math.round((Math.random() - 0.5) * 3);
      const nextHr = Math.max(52, Math.min(148, p.vitals.heartRateBpm + hrDelta));
      const spo2Delta = Math.random() > 0.78 ? (Math.random() > 0.5 ? 1 : -1) : 0;
      const nextSpo2 = Math.max(91, Math.min(100, p.vitals.spo2Pct + spo2Delta));
      const nextNeural = Number(
        Math.max(6.5, Math.min(15.5, p.vitals.neuralCoherenceHz + (Math.random() - 0.5) * 0.4)).toFixed(1)
      );

      const updatedVitals = {
        ...p.vitals,
        heartRateBpm: nextHr,
        spo2Pct: nextSpo2,
        neuralCoherenceHz: nextNeural,
      };

      const nextHistory = [
        ...p.vitalsHistory.slice(-11),
        { time: timeLabel, heartRateBpm: nextHr, spo2Pct: nextSpo2 },
      ];

      return {
        ...p,
        vitals: updatedVitals,
        vitalsHistory: nextHistory,
        lastSyncedAt: now.toISOString(),
      };
    });

    broadcastSyncEvent({
      type: 'vitals_tick',
      timestamp: now.toISOString(),
      patients,
    });
  }, 3000);
}

const LANGUAGE_NAMES: Record<LanguageCode, string> = {
  id: 'Indonesian (Bahasa Indonesia)',
  en: 'English',
  ja: 'Japanese (日本語)',
  ar: 'Arabic (العربية)',
  es: 'Spanish (Español)',
  fr: 'French (Français)',
};

const ORGAN_LABELS: Record<OrganSystemId, string> = {
  brain: 'Cerebral Cortex, Cranium & Central Nervous System',
  sensory: 'Face, Eyes, ENT (Ear-Nose-Throat) & Cervical Neck',
  heart: 'Cardiovascular & Myocardial System',
  lungs: 'Pulmonary & Respiratory System',
  liver: 'Hepatic, Gastric & Abdominal System',
  spine: 'Musculoskeletal & Spinal Column',
  pelvis: 'Pelvic Cavity, Renal & Hip Joint System',
  arms: 'Shoulders, Upper Limbs, Elbows, Wrists & Hands',
  legs: 'Thighs (Femur), Knees & Upper Lower-Limb Musculoskeletal System',
  feet: 'Calves, Shins, Ankles & Pedal (Feet/Toes) Extremities',
};

export async function createApp(): Promise<express.Express> {
  const app = express();
  app.use(express.json({ limit: '5mb' }));

  // SSE Real-Time Synchronization Stream
  app.get('/api/records/stream', (req: Request, res: Response) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    sseClients.add(res);

    const initialEvent: SyncEvent = {
      type: 'connected',
      timestamp: new Date().toISOString(),
      patients,
      siteConfig,
      members,
      publicHub,
    };
    res.write(`data: ${JSON.stringify(initialEvent)}\n\n`);

    req.on('close', () => {
      sseClients.delete(res);
    });
  });

  // Public Site Config & Public Hub Endpoints
  app.get('/api/site-config', (_req: Request, res: Response) => {
    res.json({ siteConfig });
  });

  app.get('/api/public-hub', (_req: Request, res: Response) => {
    res.json({ publicHub });
  });

  app.post('/api/recruitment/apply', (req: Request, res: Response) => {
    const body = req.body ?? {};
    const fullName = String(body.fullName ?? '').trim().slice(0, 80);
    const username = String(body.username ?? '').trim().slice(0, 50);
    const contact = String(body.contact ?? '').trim().slice(0, 60);
    const age = Math.max(17, Math.min(70, Number(body.age) || 23));
    const positionId = String(body.positionId ?? '').trim();
    const experience = String(body.experience ?? '').trim().slice(0, 200);
    const motivation = String(body.motivation ?? '').trim().slice(0, 320);

    if (publicHub.recruitment.status === 'DITUTUP') {
      res.status(409).json({ error: 'Pendaftaran Open Recruitment saat ini sedang ditutup.' });
      return;
    }
    if (!fullName || !contact) {
      res.status(400).json({ error: 'Nama lengkap dan kontak wajib diisi.' });
      return;
    }
    const pos =
      publicHub.recruitment.positions.find((p) => p.id === positionId) ??
      publicHub.recruitment.positions[0];
    if (!pos) {
      res.status(400).json({ error: 'Posisi rekrutmen tidak valid.' });
      return;
    }

    const appEntry: RecruitmentApplication = {
      id: `app-${Date.now()}`,
      fullName,
      username: username || fullName.toLowerCase().replace(/\s+/g, '.'),
      contact,
      age,
      positionId: pos.id,
      positionTitle: pos.title,
      division: pos.division,
      experience: experience || 'Siap mengikuti pelatihan dasar medis SAMD.',
      motivation: motivation || 'Berkomitmen melayani pasien secara profesional.',
      status: 'Baru',
      submittedAt: new Date().toISOString(),
    };
    recruitmentApplications = [appEntry, ...recruitmentApplications].slice(0, 200);
    saveJsonFile(RECRUITMENT_APPS_FILE, recruitmentApplications);
    recordActivityLog(
      fullName,
      'Lamaran Rekrutmen Baru',
      `${fullName} melamar posisi ${pos.title} (${pos.division}).`
    );

    res.status(201).json({ application: appEntry });
  });

  // Supervisor Authentication Routes (Public auth handshake before Bearer middleware)
  app.get('/api/supervisor/auth/status', (_req: Request, res: Response) => {
    res.json({
      needsSetup: !hasConfiguredSupervisorCredentials(),
      hasEnvPasscode: Boolean(process.env.SUPERVISOR_ACCESS_CODE?.trim()),
    });
  });

  app.post('/api/supervisor/auth/bootstrap', (req: Request, res: Response) => {
    if (hasConfiguredSupervisorCredentials()) {
      res.status(409).json({
        error: 'Kode akses atasan sudah dikonfigurasi. Gunakan formulir masuk Kode Akses.',
      });
      return;
    }
    const accessCode = String(req.body?.accessCode ?? '').trim();
    if (accessCode.length < 4 || accessCode.length > 64) {
      res.status(400).json({ error: 'Kode akses awal harus terdiri dari 4 hingga 64 karakter.' });
      return;
    }
    const { salt, hash } = hashAccessCode(accessCode);
    claimedMasterCreds = {
      salt,
      hash,
      createdAt: new Date().toISOString(),
    };
    saveJsonFile(SUPERVISOR_MASTER_FILE, claimedMasterCreds);
    const session = issueSupervisorSession('Kepala Rumah Sakit');
    recordActivityLog(
      'Kepala Rumah Sakit',
      'Aktivasi Kode Akses Utama',
      'Kode akses awal Portal Atasan telah diaktifkan.'
    );
    res.status(201).json({
      token: session.token,
      supervisorName: session.supervisorName,
    });
  });

  app.post('/api/supervisor/login', (req: Request, res: Response) => {
    const accessCode = String(req.body?.accessCode ?? '').trim();
    if (!accessCode) {
      res.status(400).json({ error: 'Kode akses wajib diisi.' });
      return;
    }

    const envCode = process.env.SUPERVISOR_ACCESS_CODE?.trim();
    if (envCode && verifyEnvCode(accessCode, envCode)) {
      const session = issueSupervisorSession('Kepala Rumah Sakit');
      recordActivityLog('Kepala Rumah Sakit', 'Login Portal Atasan', 'Masuk menggunakan Kode Akses Utama.');
      res.json({
        token: session.token,
        supervisorName: session.supervisorName,
      });
      return;
    }

    if (
      claimedMasterCreds?.salt &&
      claimedMasterCreds?.hash &&
      verifyScryptHash(accessCode, claimedMasterCreds.salt, claimedMasterCreds.hash)
    ) {
      const session = issueSupervisorSession('Kepala Rumah Sakit');
      recordActivityLog('Kepala Rumah Sakit', 'Login Portal Atasan', 'Masuk menggunakan Kode Akses Utama.');
      res.json({
        token: session.token,
        supervisorName: session.supervisorName,
      });
      return;
    }

    const matchedAccount = supervisorAccounts.find(
      (acc) =>
        acc.status === 'Aktif' &&
        Boolean(acc.salt && acc.hash) &&
        verifyScryptHash(accessCode, acc.salt!, acc.hash!)
    );

    if (matchedAccount) {
      const displayName = `${matchedAccount.name} (${matchedAccount.rank})`;
      const session = issueSupervisorSession(displayName, matchedAccount.id);
      recordActivityLog(
        displayName,
        'Login Portal Atasan',
        `${matchedAccount.name} (@${matchedAccount.username}) masuk dengan kode akses.`
      );
      res.json({
        token: session.token,
        supervisorName: session.supervisorName,
        account: toPublicSupervisorAccount(matchedAccount),
      });
      return;
    }

    res.status(401).json({ error: 'Kode akses tidak valid atau akun sedang nonaktif.' });
  });

  app.post('/api/supervisor/logout', (req: Request, res: Response) => {
    const token = extractBearerToken(req);
    if (token) {
      const verified = verifySignedSessionToken(token);
      if (verified?.jti) {
        revokedTokenIds.add(verified.jti);
      }
      const session = verified ?? supervisorSessions.get(token);
      if (session) {
        recordActivityLog(session.supervisorName, 'Logout Portal Atasan', 'Keluar dari sesi Portal Atasan.');
      }
      supervisorSessions.delete(token);
    }
    res.json({ ok: true });
  });

  // Protect all remaining /api/supervisor/* operational routes
  app.use('/api/supervisor', requireSupervisorAuth);

  // Supervisor Dashboard Routes
  app.get('/api/supervisor/overview', (req: Request, res: Response) => {
    res.json({
      supervisorName: resolveSupervisorActor(req),
      members,
      patients,
      attendanceRecords,
      dutyRecords,
      siteConfig,
      publicHub,
      recruitmentApplications,
      activityLogs,
      supervisorAccounts: supervisorAccounts.map((acc) => toPublicSupervisorAccount(acc)),
      csvBatches: csvBatches.map(toPublicCsvBatch),
    });
  });

  // Update Public Hub (Berita Terkini, Open Recruitment, Tarif Layanan, Kontak Darurat, Regulasi)
  app.put('/api/supervisor/public-hub', (req: Request, res: Response) => {
    const actor = resolveSupervisorActor(req);
    const body = (req.body ?? {}) as Partial<PublicInfoHubData>;

    const nextNews: MedicalNewsItem[] = Array.isArray(body.news)
      ? body.news.slice(0, 30).map((n, idx) => {
          const rawImg = typeof n.imageUrl === 'string' ? n.imageUrl.trim() : '';
          const safeImg =
            rawImg.startsWith('/') ||
            rawImg.startsWith('https://') ||
            rawImg.startsWith('http://') ||
            rawImg.startsWith('data:image/')
              ? rawImg.slice(0, 1_500_000)
              : undefined;
          return {
            id: String(n.id || `news-${Date.now()}-${idx}`),
            title: String(n.title || '').trim().slice(0, 140),
            category: (['Inovasi AI', 'Operasional EMS', 'Rekrutmen', 'Pengumuman'].includes(
              n.category
            )
              ? n.category
              : 'Pengumuman') as MedicalNewsItem['category'],
            publishedAt: String(n.publishedAt || new Date().toISOString().slice(0, 10)).slice(0, 10),
            author: String(n.author || actor).trim().slice(0, 80),
            summary: String(n.summary || '').trim().slice(0, 260),
            content: String(n.content || n.summary || '').trim().slice(0, 1200),
            ...(safeImg ? { imageUrl: safeImg } : {}),
          };
        }).filter((n) => Boolean(n.title))
      : publicHub.news;

    const nextFees: ServiceFeeItem[] = Array.isArray(body.serviceFees)
      ? body.serviceFees.slice(0, 50).map((f, idx) => ({
          id: String(f.id || `fee-${Date.now()}-${idx}`),
          code: String(f.code || `MED-${String(idx + 1).padStart(2, '0')}`).trim().slice(0, 16),
          serviceName: String(f.serviceName || '').trim().slice(0, 120),
          category: String(f.category || 'Layanan Medis').trim().slice(0, 60),
          duration: String(f.duration || '20 menit').trim().slice(0, 40),
          feeLabel: String(f.feeLabel || 'Rp0').trim().slice(0, 40),
          coverageNote: String(f.coverageNote || '').trim().slice(0, 160),
        })).filter((f) => Boolean(f.serviceName))
      : publicHub.serviceFees;

    const nextContacts: EmergencyContactItem[] = Array.isArray(body.emergencyContacts)
      ? body.emergencyContacts.slice(0, 20).map((c, idx) => ({
          id: String(c.id || `cnt-${Date.now()}-${idx}`),
          unitName: String(c.unitName || '').trim().slice(0, 100),
          hotline: String(c.hotline || '').trim().slice(0, 60),
          channel: String(c.channel || '').trim().slice(0, 80),
          location: String(c.location || '').trim().slice(0, 120),
          availability: String(c.availability || '24/7').trim().slice(0, 40),
          responseNote: String(c.responseNote || '').trim().slice(0, 180),
        })).filter((c) => Boolean(c.unitName && c.hotline))
      : publicHub.emergencyContacts;

    const nextRegulations: MedicalRegulationItem[] = Array.isArray(body.regulations)
      ? body.regulations.slice(0, 20).map((r, idx) => ({
          id: String(r.id || `reg-${Date.now()}-${idx}`),
          code: String(r.code || `Pasal ${String(idx + 1).padStart(2, '0')}`).trim().slice(0, 24),
          title: String(r.title || '').trim().slice(0, 120),
          description: String(r.description || '').trim().slice(0, 400),
        })).filter((r) => Boolean(r.title))
      : publicHub.regulations;

    const incomingRec = body.recruitment;
    const nextPositions: RecruitmentPosition[] = Array.isArray(incomingRec?.positions)
      ? incomingRec.positions.slice(0, 20).map((p, idx) => ({
          id: String(p.id || `pos-${Date.now()}-${idx}`),
          title: String(p.title || '').trim().slice(0, 100),
          division: String(p.division || 'EMS Tactical Response').trim().slice(0, 60),
          rankOffered: String(p.rankOffered || 'Paramedis').trim().slice(0, 60),
          quota: Math.max(1, Math.min(100, Number(p.quota) || 5)),
          requirements: String(p.requirements || '').trim().slice(0, 220),
          status: (p.status === 'Penuh' ? 'Penuh' : 'Buka') as RecruitmentPosition['status'],
        })).filter((p) => Boolean(p.title))
      : publicHub.recruitment.positions;

    publicHub = {
      news: nextNews,
      serviceFees: nextFees,
      emergencyContacts: nextContacts,
      regulations: nextRegulations,
      recruitment: {
        status: (['DIBUKA', 'TERBATAS', 'DITUTUP'].includes(String(incomingRec?.status))
          ? incomingRec!.status
          : publicHub.recruitment.status) as PublicInfoHubData['recruitment']['status'],
        batchLabel:
          typeof incomingRec?.batchLabel === 'string' && incomingRec.batchLabel.trim()
            ? incomingRec.batchLabel.trim().slice(0, 80)
            : publicHub.recruitment.batchLabel,
        deadlineLabel:
          typeof incomingRec?.deadlineLabel === 'string' && incomingRec.deadlineLabel.trim()
            ? incomingRec.deadlineLabel.trim().slice(0, 60)
            : publicHub.recruitment.deadlineLabel,
        generalRequirements:
          typeof incomingRec?.generalRequirements === 'string'
            ? incomingRec.generalRequirements.trim().slice(0, 400)
            : publicHub.recruitment.generalRequirements,
        positions: nextPositions,
      },
      updatedAt: new Date().toISOString(),
      updatedBy: actor,
    };

    saveJsonFile(PUBLIC_HUB_FILE, publicHub);
    recordActivityLog(
      actor,
      'Perbarui Pusat Informasi',
      `${publicHub.news.length} berita · Rekrutmen ${publicHub.recruitment.status} · ${publicHub.serviceFees.length} tarif`
    );
    broadcastSyncEvent({
      type: 'public_hub_updated',
      timestamp: publicHub.updatedAt,
      publicHub,
    });
    res.json({ publicHub, activityLogs });
  });

  app.patch('/api/supervisor/recruitment-applications/:id', (req: Request, res: Response) => {
    const actor = resolveSupervisorActor(req);
    const idx = recruitmentApplications.findIndex((a) => a.id === req.params.id);
    const validStatuses: RecruitmentApplication['status'][] = [
      'Baru',
      'Wawancara',
      'Diterima',
      'Ditolak',
    ];
    if (idx === -1) {
      if (IS_VERCEL) {
        const body = req.body ?? {};
        const nextStatus = validStatuses.includes(body.status)
          ? (body.status as RecruitmentApplication['status'])
          : 'Baru';
        const rehydrated: RecruitmentApplication = {
          id: String(req.params.id),
          fullName: String(body.fullName || 'Pelamar').slice(0, 80),
          username: String(body.username || 'pelamar').slice(0, 50),
          contact: String(body.contact || '-').slice(0, 60),
          age: Math.max(17, Math.min(70, Number(body.age) || 23)),
          positionId: String(body.positionId || 'pos-01'),
          positionTitle: String(body.positionTitle || 'Paramedis').slice(0, 80),
          division: String(body.division || 'EMS Tactical Response').slice(0, 60),
          experience: String(body.experience || '').slice(0, 200),
          motivation: String(body.motivation || '').slice(0, 320),
          status: nextStatus,
          submittedAt: String(body.submittedAt || new Date().toISOString()),
        };
        recordActivityLog(
          actor,
          'Seleksi Rekrutmen',
          `${rehydrated.fullName} (${rehydrated.positionTitle}) → ${nextStatus}`
        );
        res.json({
          application: rehydrated,
          notInMemory: true,
          activityLogs,
        });
        return;
      }
      res.status(404).json({ error: 'Berkas lamaran tidak ditemukan.' });
      return;
    }
    const existing = recruitmentApplications[idx];
    const nextStatus = validStatuses.includes(req.body?.status)
      ? (req.body.status as RecruitmentApplication['status'])
      : existing.status;

    const updated: RecruitmentApplication = { ...existing, status: nextStatus };
    recruitmentApplications[idx] = updated;
    saveJsonFile(RECRUITMENT_APPS_FILE, recruitmentApplications);

    let addedMember: DepartmentMember | undefined;
    if (nextStatus === 'Diterima' && req.body?.addToRoster === true) {
      const existsInMembers = members.some(
        (m) => m.name.toLowerCase() === existing.fullName.toLowerCase()
      );
      if (!existsInMembers) {
        const divLower = existing.division.toLowerCase();
        const rankTier = divLower.includes('dokter')
          ? 'specialist'
          : divLower.includes('pimpinan')
            ? 'command'
            : 'paramedic';
        addedMember = {
          id: `mem-${Date.now()}`,
          badgeId: computeNextSamdBadgeId(),
          name: `${existing.fullName} ( ${existing.username} )`,
          rank: existing.positionTitle,
          rankTier,
          division: existing.division,
          specialty: existing.experience.slice(0, 100),
          languages: 'ID · EN',
          status: 'On Duty',
          dutyCount: 0,
          cutiCount: 0,
          absenCount: 0,
        };
        members = [addedMember, ...members];
        saveJsonFile(MEMBERS_FILE, members);
        broadcastSyncEvent({
          type: 'members_updated',
          timestamp: new Date().toISOString(),
          members,
        });
      }
    }

    recordActivityLog(
      actor,
      'Seleksi Rekrutmen',
      `${existing.fullName} (${existing.positionTitle}) → ${nextStatus}`
    );
    res.json({
      application: updated,
      addedMember,
      members,
      activityLogs,
    });
  });

  app.delete('/api/supervisor/recruitment-applications/:id', (req: Request, res: Response) => {
    const actor = resolveSupervisorActor(req);
    const existing = recruitmentApplications.find((a) => a.id === req.params.id);
    if (!existing) {
      if (IS_VERCEL) {
        res.json({ deletedId: req.params.id, activityLogs });
        return;
      }
      res.status(404).json({ error: 'Berkas lamaran tidak ditemukan.' });
      return;
    }
    recruitmentApplications = recruitmentApplications.filter((a) => a.id !== req.params.id);
    saveJsonFile(RECRUITMENT_APPS_FILE, recruitmentApplications);
    recordActivityLog(actor, 'Hapus Berkas Lamaran', `${existing.fullName} dihapus dari antrean.`);
    res.json({ deletedId: existing.id, activityLogs });
  });

  // Supervisor Accounts Management
  app.get('/api/supervisor/accounts', (_req: Request, res: Response) => {
    res.json({
      accounts: supervisorAccounts.map((acc) => toPublicSupervisorAccount(acc)),
    });
  });

  app.post('/api/supervisor/accounts', (req: Request, res: Response) => {
    const actor = resolveSupervisorActor(req);
    const body = req.body ?? {};
    const name = String(body.name ?? '').trim().slice(0, 80);
    const username =
      String(body.username ?? '').trim().slice(0, 40) || name.toLowerCase().replace(/\s+/g, '_');
    const rank = String(body.rank ?? 'Kepala Ruangan').trim().slice(0, 60);
    const accessCode = String(body.accessCode ?? '').trim();

    if (!name) {
      res.status(400).json({ error: 'Nama lengkap akun atasan wajib diisi.' });
      return;
    }
    if (accessCode.length < 4 || accessCode.length > 64) {
      res.status(400).json({ error: 'Kode akses akun minimal 4 karakter.' });
      return;
    }

    const { salt, hash } = hashAccessCode(accessCode);
    const created: SupervisorAccountInternal = {
      id: `sup-${Date.now()}`,
      name,
      username,
      rank,
      status: 'Aktif',
      salt,
      hash,
      createdAt: new Date().toISOString(),
    };
    supervisorAccounts = [...supervisorAccounts, created];
    saveJsonFile(SUPERVISOR_ACCOUNTS_FILE, supervisorAccounts);
    recordActivityLog(
      actor,
      'Tambah Akun Atasan',
      `${created.name} (@${created.username}) · ${created.rank}`
    );
    res.status(201).json({
      account: toPublicSupervisorAccount(created),
      activityLogs,
    });
  });

  app.patch('/api/supervisor/accounts/:id', (req: Request, res: Response) => {
    const actor = resolveSupervisorActor(req);
    const idx = supervisorAccounts.findIndex((a) => a.id === req.params.id);
    const body = req.body ?? {};
    const newCode = typeof body.accessCode === 'string' ? body.accessCode.trim() : '';
    if (newCode && (newCode.length < 4 || newCode.length > 64)) {
      res.status(400).json({ error: 'Kode akses baru harus minimal 4 karakter.' });
      return;
    }
    const nextCreds = newCode ? hashAccessCode(newCode) : null;

    if (idx === -1) {
      if (IS_VERCEL && typeof body.name === 'string' && body.name.trim()) {
        const cleanName = body.name.trim().slice(0, 80);
        const cleanUsername =
          typeof body.username === 'string' && body.username.trim()
            ? body.username.trim().slice(0, 40)
            : cleanName.toLowerCase().replace(/\s+/g, '_');
        const cleanRank =
          typeof body.rank === 'string' && body.rank.trim()
            ? body.rank.trim().slice(0, 60)
            : 'Kepala Ruangan';
        const rehydrated: SupervisorAccountInternal = {
          id: String(req.params.id),
          name: cleanName,
          username: cleanUsername,
          rank: cleanRank,
          status: body.status === 'Nonaktif' ? 'Nonaktif' : 'Aktif',
          ...(nextCreds ? { salt: nextCreds.salt, hash: nextCreds.hash } : {}),
          createdAt: new Date().toISOString(),
        };
        supervisorAccounts = [...supervisorAccounts, rehydrated];
        saveJsonFile(SUPERVISOR_ACCOUNTS_FILE, supervisorAccounts);
        recordActivityLog(
          actor,
          'Ubah Akun Atasan',
          `${rehydrated.name} · ${rehydrated.rank} (${rehydrated.status})`
        );
        res.json({
          account: toPublicSupervisorAccount(rehydrated),
          activityLogs,
        });
        return;
      }
      res.status(404).json({ error: 'Akun atasan tidak ditemukan.' });
      return;
    }

    const existing = supervisorAccounts[idx];
    const updated: SupervisorAccountInternal = {
      ...existing,
      name: typeof body.name === 'string' && body.name.trim() ? body.name.trim().slice(0, 80) : existing.name,
      username:
        typeof body.username === 'string' && body.username.trim()
          ? body.username.trim().slice(0, 40)
          : existing.username,
      rank: typeof body.rank === 'string' && body.rank.trim() ? body.rank.trim().slice(0, 60) : existing.rank,
      status: body.status === 'Nonaktif' ? 'Nonaktif' : body.status === 'Aktif' ? 'Aktif' : existing.status,
      ...(nextCreds ? { salt: nextCreds.salt, hash: nextCreds.hash } : {}),
    };
    supervisorAccounts[idx] = updated;
    saveJsonFile(SUPERVISOR_ACCOUNTS_FILE, supervisorAccounts);
    recordActivityLog(
      actor,
      'Ubah Akun Atasan',
      `${updated.name} · ${updated.rank} (${updated.status})${nextCreds ? ' · Kode Akses Diperbarui' : ''}`
    );
    res.json({
      account: toPublicSupervisorAccount(updated),
      activityLogs,
    });
  });

  app.delete('/api/supervisor/accounts/:id', (req: Request, res: Response) => {
    const actor = resolveSupervisorActor(req);
    const idx = supervisorAccounts.findIndex((a) => a.id === req.params.id);
    if (idx === -1) {
      if (IS_VERCEL) {
        res.json({ deletedId: req.params.id, activityLogs });
        return;
      }
      res.status(404).json({ error: 'Akun atasan tidak ditemukan.' });
      return;
    }
    const removed = supervisorAccounts[idx];
    supervisorAccounts = supervisorAccounts.filter((a) => a.id !== req.params.id);
    saveJsonFile(SUPERVISOR_ACCOUNTS_FILE, supervisorAccounts);
    recordActivityLog(
      actor,
      'Hapus Akun Atasan',
      `${removed.name} (@${removed.username}) dihapus.`
    );
    res.json({ deletedId: removed.id, activityLogs });
  });

  const adjustMemberAttendanceCount = (
    memberId: string,
    status: AttendanceStatus,
    delta: 1 | -1
  ): boolean => {
    let changed = false;
    members = members.map((m) => {
      if (m.id !== memberId) return m;
      changed = true;
      const isDuty = status === 'HADIR' || status === 'TERLAMBAT';
      const isIzin = status === 'IZIN' || status === 'CUTI';
      const isAlpa = status === 'ABSEN';
      return {
        ...m,
        dutyCount: Math.max(0, (m.dutyCount ?? 0) + (isDuty ? delta : 0)),
        cutiCount: Math.max(0, (m.cutiCount ?? 0) + (isIzin ? delta : 0)),
        absenCount: Math.max(0, (m.absenCount ?? 0) + (isAlpa ? delta : 0)),
      };
    });
    return changed;
  };

  app.post('/api/supervisor/attendance', (req: Request, res: Response) => {
    const actor = resolveSupervisorActor(req);
    const body = req.body ?? {};
    const member = members.find((m) => m.id === body.memberId) ?? members[0];
    if (!member) {
      res.status(400).json({ error: 'Valid member is required.' });
      return;
    }
    const validStatuses: AttendanceStatus[] = ['HADIR', 'TERLAMBAT', 'IZIN', 'CUTI', 'ABSEN'];
    const status: AttendanceStatus = validStatuses.includes(body.status) ? body.status : 'HADIR';
    const newRecord: AttendanceRecord = {
      id: `att-${Date.now()}`,
      date: String(body.date || new Date().toISOString().slice(0, 10)).slice(0, 10),
      memberId: member.id,
      badgeId: member.badgeId,
      memberName: member.name,
      rank: member.rank,
      shift: String(body.shift || 'Pagi (07:00–15:00)').slice(0, 40),
      checkIn: String(body.checkIn || new Date().toTimeString().slice(0, 5)).slice(0, 10),
      checkOut: String(body.checkOut || '—').slice(0, 10),
      status,
      notes: String(body.notes || '').slice(0, 200),
    };
    attendanceRecords = [newRecord, ...attendanceRecords];
    saveJsonFile(ATTENDANCE_FILE, attendanceRecords);
    if (adjustMemberAttendanceCount(member.id, status, 1)) {
      saveJsonFile(MEMBERS_FILE, members);
      broadcastSyncEvent({
        type: 'members_updated',
        timestamp: new Date().toISOString(),
        members,
      });
    }
    recordActivityLog(
      actor,
      'Catat Absensi / Izin',
      `${newRecord.memberName} (${newRecord.status}) · ${newRecord.shift}`
    );
    res.status(201).json({ attendance: newRecord, members, activityLogs });
  });

  app.patch('/api/supervisor/attendance/:id', (req: Request, res: Response) => {
    const actor = resolveSupervisorActor(req);
    const idx = attendanceRecords.findIndex((a) => a.id === req.params.id);
    const validStatuses: AttendanceStatus[] = ['HADIR', 'TERLAMBAT', 'IZIN', 'CUTI', 'ABSEN'];
    if (idx === -1) {
      if (IS_VERCEL) {
        const body = req.body ?? {};
        const nextStatus: AttendanceStatus = validStatuses.includes(body.status) ? body.status : 'IZIN';
        const rehydrated: AttendanceRecord = {
          id: String(req.params.id),
          date: String(body.date || new Date().toISOString().slice(0, 10)).slice(0, 10),
          memberId: String(body.memberId || ''),
          badgeId: String(body.badgeId || 'SAMD').slice(0, 24),
          memberName: String(body.memberName || 'Anggota').slice(0, 100),
          rank: String(body.rank || 'Paramedis').slice(0, 80),
          shift: String(body.shift || `Pengajuan ${nextStatus}`).slice(0, 40),
          checkIn: String(body.checkIn || '—').slice(0, 10),
          checkOut: String(body.checkOut || '—').slice(0, 10),
          status: nextStatus,
          notes: typeof body.notes === 'string' ? body.notes.slice(0, 200) : '',
        };
        recordActivityLog(actor, 'Ubah Status Absensi', `${rehydrated.memberName} → ${rehydrated.status}`);
        res.json({ attendance: rehydrated, notInMemory: true, activityLogs });
        return;
      }
      res.status(404).json({ error: 'Attendance record not found.' });
      return;
    }
    const existing = attendanceRecords[idx];
    const nextStatus: AttendanceStatus = validStatuses.includes(req.body?.status)
      ? req.body.status
      : existing.status;
    const updated: AttendanceRecord = {
      ...existing,
      status: nextStatus,
      checkOut:
        typeof req.body?.checkOut === 'string'
          ? req.body.checkOut.slice(0, 10)
          : existing.checkOut,
      notes:
        typeof req.body?.notes === 'string' ? req.body.notes.slice(0, 200) : existing.notes,
    };
    attendanceRecords[idx] = updated;
    saveJsonFile(ATTENDANCE_FILE, attendanceRecords);
    if (nextStatus !== existing.status) {
      adjustMemberAttendanceCount(existing.memberId, existing.status, -1);
      adjustMemberAttendanceCount(existing.memberId, nextStatus, 1);
      saveJsonFile(MEMBERS_FILE, members);
      broadcastSyncEvent({
        type: 'members_updated',
        timestamp: new Date().toISOString(),
        members,
      });
    }
    recordActivityLog(
      actor,
      'Ubah Status Absensi',
      `${updated.memberName} → ${updated.status}`
    );
    res.json({ attendance: updated, members, activityLogs });
  });

  app.delete('/api/supervisor/attendance/:id', (req: Request, res: Response) => {
    const actor = resolveSupervisorActor(req);
    const existing = attendanceRecords.find((a) => a.id === req.params.id);
    if (!existing) {
      if (IS_VERCEL) {
        recordActivityLog(actor, 'Hapus Catatan Absensi / Izin', `Catatan ${req.params.id} dihapus.`);
        res.json({ deletedId: req.params.id, notInMemory: true, activityLogs });
        return;
      }
      res.status(404).json({ error: 'Catatan absensi / izin tidak ditemukan.' });
      return;
    }
    attendanceRecords = attendanceRecords.filter((a) => a.id !== req.params.id);
    saveJsonFile(ATTENDANCE_FILE, attendanceRecords);
    if (adjustMemberAttendanceCount(existing.memberId, existing.status, -1)) {
      saveJsonFile(MEMBERS_FILE, members);
      broadcastSyncEvent({
        type: 'members_updated',
        timestamp: new Date().toISOString(),
        members,
      });
    }
    recordActivityLog(
      actor,
      'Hapus Catatan Absensi / Izin',
      `${existing.memberName} (${existing.status} · ${existing.date}) dihapus.`
    );
    res.json({ deletedId: existing.id, members, activityLogs });
  });

  app.post('/api/supervisor/duty', (req: Request, res: Response) => {
    const actor = resolveSupervisorActor(req);
    const body = req.body ?? {};
    const requestedMemberId = String(body.memberId ?? '').trim();
    const requestedBadgeId = String(body.badgeId ?? '').trim();
    const requestedName = String(body.memberName ?? '').trim();
    const requestedDivision = String(body.division ?? '').trim() || 'Pimpinan Medis';

    let member =
      members.find((m) => m.id === requestedMemberId) ??
      (requestedBadgeId
        ? members.find((m) => m.badgeId.toLowerCase() === requestedBadgeId.toLowerCase())
        : undefined);

    if (!member) {
      if (!requestedName) {
        res.status(400).json({ error: 'Pilih anggota terdaftar atau isi Nama Lengkap.' });
        return;
      }
      const badgeId = requestedBadgeId || computeNextSamdBadgeId();
      const divLower = requestedDivision.toLowerCase();
      const rankTier =
        divLower.includes('pimpinan') || divLower.includes('kepala')
          ? 'command'
          : divLower.includes('dokter') || divLower.includes('spesialis')
            ? 'specialist'
            : 'paramedic';
      member = {
        id: `mem-${Date.now()}`,
        badgeId,
        name: requestedName.slice(0, 100),
        rank: requestedDivision.slice(0, 80),
        rankTier,
        division: requestedDivision.slice(0, 80),
        specialty: 'Operasional Medis & Penugasan Manual',
        languages: 'ID · EN',
        status: 'On Duty',
        dutyCount: 0,
        cutiCount: 0,
        absenCount: 0,
      };
      members = [member, ...members];
    }

    const dateStr = String(body.date || new Date().toISOString().slice(0, 10)).slice(0, 10);
    const shiftStr = String(body.shift || 'Shift Pagi').slice(0, 40);
    const checkInStr = String(body.checkIn || '08:00').slice(0, 10);
    const checkOutStr = String(body.checkOut || '16:00').slice(0, 10);
    const taskStr = String(body.task || body.sector || requestedDivision || member.division).slice(0, 100);
    const notesStr = String(body.notes || '').slice(0, 220);

    const validStatuses: AttendanceStatus[] = ['HADIR', 'TERLAMBAT', 'IZIN', 'CUTI', 'ABSEN'];
    const attStatus: AttendanceStatus = validStatuses.includes(body.status) ? body.status : 'HADIR';
    const durationHours =
      attStatus === 'HADIR' || attStatus === 'TERLAMBAT'
        ? computeDurationHours(checkInStr, checkOutStr)
        : 0;

    const dutyState = body.dutyState === 'ACTIVE' ? 'ACTIVE' : 'COMPLETED';
    const newDuty: DutyRecord = {
      id: `duty-${Date.now()}`,
      memberId: member.id,
      badgeId: member.badgeId,
      memberName: member.name,
      rank: member.rank,
      sector: taskStr,
      shift: shiftStr,
      startedAt: `${dateStr} ${checkInStr}`,
      endedAt: dutyState === 'COMPLETED' ? `${dateStr} ${checkOutStr}` : 'Berlangsung',
      durationHours: durationHours || Number(body.durationHours) || 8,
      patientsHandled: Math.max(0, Math.min(200, Number(body.patientsHandled) || 0)),
      dutyState,
      summary: notesStr || `${taskStr} · ${shiftStr} (${attStatus})`,
      notes: notesStr,
    };
    dutyRecords = [newDuty, ...dutyRecords];

    const newAttendance: AttendanceRecord = {
      id: `att-${Date.now()}`,
      date: dateStr,
      memberId: member.id,
      badgeId: member.badgeId,
      memberName: member.name,
      rank: member.rank,
      shift: shiftStr,
      checkIn: attStatus === 'HADIR' || attStatus === 'TERLAMBAT' ? checkInStr : '—',
      checkOut: attStatus === 'HADIR' || attStatus === 'TERLAMBAT' ? checkOutStr : '—',
      status: attStatus,
      notes: notesStr || `${taskStr} (${shiftStr})`,
    };
    attendanceRecords = [newAttendance, ...attendanceRecords];

    members = members.map((m) => {
      if (m.id !== member!.id) return m;
      return {
        ...m,
        status: attStatus === 'IZIN' || attStatus === 'CUTI' ? 'Izin' : attStatus === 'ABSEN' ? 'Off Duty' : 'On Duty',
        dutyCount: (m.dutyCount ?? 0) + (attStatus === 'HADIR' || attStatus === 'TERLAMBAT' ? 1 : 0),
        cutiCount: (m.cutiCount ?? 0) + (attStatus === 'IZIN' || attStatus === 'CUTI' ? 1 : 0),
        absenCount: (m.absenCount ?? 0) + (attStatus === 'ABSEN' ? 1 : 0),
      };
    });

    saveJsonFile(MEMBERS_FILE, members);
    saveJsonFile(DUTY_FILE, dutyRecords);
    saveJsonFile(ATTENDANCE_FILE, attendanceRecords);

    broadcastSyncEvent({
      type: 'members_updated',
      timestamp: new Date().toISOString(),
      members,
    });

    recordActivityLog(
      actor,
      'Input Duty Manual',
      `${newDuty.badgeId} ${newDuty.memberName} · ${shiftStr} (${attStatus})`
    );
    res.status(201).json({
      duty: newDuty,
      attendance: newAttendance,
      members,
      activityLogs,
    });
  });

  app.patch('/api/supervisor/duty/:id', (req: Request, res: Response) => {
    const actor = resolveSupervisorActor(req);
    const idx = dutyRecords.findIndex((d) => d.id === req.params.id);
    const body = req.body ?? {};
    if (idx === -1) {
      if (IS_VERCEL) {
        const nextState: 'ACTIVE' | 'COMPLETED' = body.dutyState === 'ACTIVE' ? 'ACTIVE' : 'COMPLETED';
        const nextSector =
          typeof body.sector === 'string' && body.sector.trim()
            ? body.sector.trim().slice(0, 100)
            : 'Unit Medis';
        const nextShift =
          typeof body.shift === 'string' && body.shift.trim()
            ? body.shift.trim().slice(0, 40)
            : 'Shift Pagi';
        const nextNotes = typeof body.notes === 'string' ? body.notes.trim().slice(0, 220) : '';
        const nextSummary =
          typeof body.summary === 'string' && body.summary.trim()
            ? body.summary.trim().slice(0, 220)
            : nextNotes || `${nextSector} · ${nextShift}`;
        const rehydrated: DutyRecord = {
          id: String(req.params.id),
          memberId: String(body.memberId || ''),
          badgeId: String(body.badgeId || 'SAMD').slice(0, 24),
          memberName: String(body.memberName || 'Anggota').slice(0, 100),
          rank: String(body.rank || 'Paramedis').slice(0, 80),
          sector: nextSector,
          shift: nextShift,
          startedAt: String(body.startedAt || new Date().toISOString().replace('T', ' ').slice(0, 16)),
          endedAt:
            nextState === 'ACTIVE'
              ? 'Berlangsung'
              : String(body.endedAt || new Date().toISOString().replace('T', ' ').slice(0, 16)),
          durationHours:
            typeof body.durationHours === 'number' && Number.isFinite(body.durationHours)
              ? Math.max(0.5, Math.min(24, Number(body.durationHours)))
              : 8,
          patientsHandled:
            typeof body.patientsHandled === 'number' && Number.isFinite(body.patientsHandled)
              ? Math.max(0, Math.min(200, Math.round(body.patientsHandled)))
              : 0,
          dutyState: nextState,
          summary: nextSummary,
          notes: nextNotes,
        };
        recordActivityLog(
          actor,
          'Perbarui Catatan Duty',
          `${rehydrated.memberName} · ${rehydrated.sector} (${rehydrated.dutyState})`
        );
        res.json({ duty: rehydrated, notInMemory: true, activityLogs });
        return;
      }
      res.status(404).json({ error: 'Duty record not found.' });
      return;
    }
    const existing = dutyRecords[idx];
    const nextState: 'ACTIVE' | 'COMPLETED' =
      body.dutyState === 'ACTIVE'
        ? 'ACTIVE'
        : body.dutyState === 'COMPLETED'
          ? 'COMPLETED'
          : existing.dutyState;
    const nextSector =
      typeof body.sector === 'string' && body.sector.trim()
        ? body.sector.trim().slice(0, 100)
        : existing.sector;
    const nextShift =
      typeof body.shift === 'string' && body.shift.trim()
        ? body.shift.trim().slice(0, 40)
        : existing.shift;
    const nextNotes =
      typeof body.notes === 'string' ? body.notes.trim().slice(0, 220) : existing.notes;
    const nextSummary =
      typeof body.summary === 'string' && body.summary.trim()
        ? body.summary.trim().slice(0, 220)
        : nextNotes || existing.summary;

    const updated: DutyRecord = {
      ...existing,
      sector: nextSector,
      shift: nextShift,
      dutyState: nextState,
      endedAt:
        typeof body.endedAt === 'string' && body.endedAt.trim()
          ? body.endedAt.trim().slice(0, 24)
          : nextState === 'ACTIVE'
            ? 'Berlangsung'
            : existing.endedAt === 'Berlangsung'
              ? new Date().toISOString().replace('T', ' ').slice(0, 16)
              : existing.endedAt,
      durationHours:
        typeof body.durationHours === 'number' && Number.isFinite(body.durationHours)
          ? Math.max(0.5, Math.min(24, Number(body.durationHours)))
          : existing.durationHours,
      patientsHandled:
        typeof body.patientsHandled === 'number' && Number.isFinite(body.patientsHandled)
          ? Math.max(0, Math.min(200, Math.round(body.patientsHandled)))
          : existing.patientsHandled,
      summary: nextSummary,
      notes: nextNotes,
    };
    dutyRecords[idx] = updated;
    saveJsonFile(DUTY_FILE, dutyRecords);
    recordActivityLog(
      actor,
      nextState === 'COMPLETED' && existing.dutyState === 'ACTIVE'
        ? 'Selesaikan Duty'
        : 'Perbarui Catatan Duty',
      `${updated.memberName} · ${updated.sector} (${updated.dutyState})`
    );
    res.json({ duty: updated, activityLogs });
  });

  app.delete('/api/supervisor/duty/:id', (req: Request, res: Response) => {
    const actor = resolveSupervisorActor(req);
    const existing = dutyRecords.find((d) => d.id === req.params.id);
    if (!existing) {
      if (IS_VERCEL) {
        recordActivityLog(actor, 'Hapus Catatan Duty', `Catatan duty ${req.params.id} dihapus.`);
        res.json({ deletedId: req.params.id, notInMemory: true, activityLogs });
        return;
      }
      res.status(404).json({ error: 'Catatan duty tidak ditemukan.' });
      return;
    }
    dutyRecords = dutyRecords.filter((d) => d.id !== req.params.id);
    saveJsonFile(DUTY_FILE, dutyRecords);
    recordActivityLog(
      actor,
      'Hapus Catatan Duty',
      `${existing.memberName} (${existing.sector}) dihapus.`
    );
    res.json({ deletedId: existing.id, activityLogs });
  });

  app.patch('/api/supervisor/members/:id', (req: Request, res: Response) => {
    const actor = resolveSupervisorActor(req);
    const idx = members.findIndex((m) => m.id === req.params.id);
    const body = req.body ?? {};
    const validTiers = ['command', 'specialist', 'paramedic'] as const;
    if (idx === -1) {
      if (IS_VERCEL) {
        const nextRankTier = validTiers.includes(body.rankTier) ? body.rankTier : 'paramedic';
        const nextGajiAwal =
          typeof body.gajiAwalNum === 'number' && Number.isFinite(body.gajiAwalNum)
            ? Math.max(0, Math.round(body.gajiAwalNum))
            : 0;
        const nextPotongan =
          typeof body.potonganNum === 'number' && Number.isFinite(body.potonganNum)
            ? Math.max(0, Math.round(body.potonganNum))
            : 0;
        const nextBonus =
          typeof body.bonusNum === 'number' && Number.isFinite(body.bonusNum)
            ? Math.max(0, Math.round(body.bonusNum))
            : 0;
        const nextTotalSalaryNum = Math.max(0, nextGajiAwal + nextBonus - nextPotongan);
        const nextSalaryBreakdown = calculateSalaryTaxBreakdown(nextTotalSalaryNum);
        const rehydrated: DepartmentMember = {
          id: String(req.params.id),
          badgeId:
            typeof body.badgeId === 'string' && body.badgeId.trim()
              ? body.badgeId.trim().slice(0, 24)
              : 'SAMD-001',
          name:
            typeof body.name === 'string' && body.name.trim()
              ? body.name.trim().slice(0, 100)
              : 'Anggota SAMD',
          rank:
            typeof body.rank === 'string' && body.rank.trim()
              ? body.rank.trim().slice(0, 80)
              : 'Paramedis',
          rankTier: nextRankTier,
          division:
            typeof body.division === 'string' && body.division.trim()
              ? body.division.trim().slice(0, 80)
              : 'Keperawatan',
          specialty:
            typeof body.specialty === 'string' && body.specialty.trim()
              ? body.specialty.trim().slice(0, 120)
              : 'Layanan Medis Terpadu',
          languages: 'ID · EN',
          status:
            typeof body.status === 'string' && body.status.trim()
              ? body.status.trim().slice(0, 30)
              : 'On Duty',
          reqGaji: typeof body.reqGaji === 'boolean' ? body.reqGaji : true,
          dutyCount: Number(body.dutyCount) || 0,
          cutiCount: Number(body.cutiCount) || 0,
          absenCount: Number(body.absenCount) || 0,
          gajiAwalNum: nextGajiAwal,
          potonganNum: nextPotongan,
          bonusNum: nextBonus,
          totalSalaryNum: nextSalaryBreakdown.grossSalary,
          taxAmountNum: nextSalaryBreakdown.taxAmount,
          netSalaryNum: nextSalaryBreakdown.netSalary,
          totalSalary: `Rp.${nextSalaryBreakdown.grossSalary.toLocaleString('en-US')}`,
        };
        recordActivityLog(
          actor,
          'Perbarui Data Anggota',
          `${rehydrated.name} (${rehydrated.badgeId}) · ${rehydrated.rank} → ${rehydrated.status}`
        );
        res.json({ member: rehydrated, notInMemory: true, activityLogs });
        return;
      }
      res.status(404).json({ error: 'Member not found.' });
      return;
    }
    const existing = members[idx];
    const nextRankTier = validTiers.includes(body.rankTier) ? body.rankTier : existing.rankTier;
    const nextGajiAwal =
      typeof body.gajiAwalNum === 'number' && Number.isFinite(body.gajiAwalNum)
        ? Math.max(0, Math.round(body.gajiAwalNum))
        : existing.gajiAwalNum ?? 0;
    const nextPotongan =
      typeof body.potonganNum === 'number' && Number.isFinite(body.potonganNum)
        ? Math.max(0, Math.round(body.potonganNum))
        : existing.potonganNum ?? 0;
    const nextBonus =
      typeof body.bonusNum === 'number' && Number.isFinite(body.bonusNum)
        ? Math.max(0, Math.round(body.bonusNum))
        : existing.bonusNum ?? 0;
    const hasSalaryEdit =
      typeof body.gajiAwalNum === 'number' ||
      typeof body.potonganNum === 'number' ||
      typeof body.bonusNum === 'number';
    const nextTotalSalaryNum = hasSalaryEdit
      ? Math.max(0, nextGajiAwal + nextBonus - nextPotongan)
      : existing.totalSalaryNum ?? nextGajiAwal;
    const nextSalaryBreakdown = calculateSalaryTaxBreakdown(nextTotalSalaryNum);
    const nextTotalSalary = hasSalaryEdit
      ? `Rp.${nextTotalSalaryNum.toLocaleString('en-US')}`
      : existing.totalSalary ?? `Rp.${nextTotalSalaryNum.toLocaleString('en-US')}`;

    const updated: DepartmentMember = {
      ...existing,
      name:
        typeof body.name === 'string' && body.name.trim()
          ? body.name.trim().slice(0, 100)
          : existing.name,
      badgeId:
        typeof body.badgeId === 'string' && body.badgeId.trim()
          ? body.badgeId.trim().slice(0, 24)
          : existing.badgeId,
      rank:
        typeof body.rank === 'string' && body.rank.trim()
          ? body.rank.trim().slice(0, 80)
          : existing.rank,
      rankTier: nextRankTier,
      status:
        typeof body.status === 'string' && body.status.trim()
          ? body.status.trim().slice(0, 30)
          : existing.status,
      division:
        typeof body.division === 'string' && body.division.trim()
          ? body.division.trim().slice(0, 80)
          : existing.division,
      specialty:
        typeof body.specialty === 'string' && body.specialty.trim()
          ? body.specialty.trim().slice(0, 120)
          : existing.specialty,
      reqGaji: typeof body.reqGaji === 'boolean' ? body.reqGaji : existing.reqGaji,
      gajiAwalNum: nextGajiAwal,
      potonganNum: nextPotongan,
      bonusNum: nextBonus,
      totalSalaryNum: nextSalaryBreakdown.grossSalary,
      taxAmountNum: nextSalaryBreakdown.taxAmount,
      netSalaryNum: nextSalaryBreakdown.netSalary,
      totalSalary: nextTotalSalary,
    };
    members[idx] = updated;
    saveJsonFile(MEMBERS_FILE, members);
    recordActivityLog(
      actor,
      typeof body.name === 'string' || hasSalaryEdit ? 'Perbarui Data Anggota' : 'Ubah Status Anggota',
      `${updated.name} (${updated.badgeId}) · ${updated.rank} → ${updated.status}`
    );
    broadcastSyncEvent({
      type: 'members_updated',
      timestamp: new Date().toISOString(),
      members,
    });
    res.json({ member: updated, members, activityLogs });
  });

  app.delete('/api/supervisor/members/:id', (req: Request, res: Response) => {
    const actor = resolveSupervisorActor(req);
    const existing = members.find((m) => m.id === req.params.id);
    if (!existing) {
      if (IS_VERCEL) {
        recordActivityLog(actor, 'Hapus Anggota', `Anggota ${req.params.id} dihapus.`);
        res.json({ deletedId: req.params.id, notInMemory: true, activityLogs });
        return;
      }
      res.status(404).json({ error: 'Anggota tidak ditemukan.' });
      return;
    }
    members = members.filter((m) => m.id !== req.params.id);
    saveJsonFile(MEMBERS_FILE, members);
    recordActivityLog(
      actor,
      'Hapus Anggota',
      `${existing.name} (${existing.badgeId}) dihapus dari Struktur Anggota.`
    );
    broadcastSyncEvent({
      type: 'members_updated',
      timestamp: new Date().toISOString(),
      members,
    });
    res.json({ deletedId: existing.id, members, activityLogs });
  });

  app.delete('/api/supervisor/activity-logs/:id', (req: Request, res: Response) => {
    const existing = activityLogs.find((l) => l.id === req.params.id);
    if (!existing) {
      if (IS_VERCEL) {
        res.json({ deletedId: req.params.id, activityLogs });
        return;
      }
      res.status(404).json({ error: 'Log aktivitas tidak ditemukan.' });
      return;
    }
    activityLogs = activityLogs.filter((l) => l.id !== req.params.id);
    saveJsonFile(ACTIVITY_LOG_FILE, activityLogs);
    res.json({ deletedId: existing.id, activityLogs });
  });

  app.delete('/api/supervisor/activity-logs', (req: Request, res: Response) => {
    const actor = resolveSupervisorActor(req);
    activityLogs = [];
    recordActivityLog(
      actor,
      'Bersihkan Log Aktivitas',
      'Seluruh riwayat log aktivitas sebelumnya dibersihkan oleh pimpinan.'
    );
    res.json({ activityLogs });
  });

  app.post('/api/supervisor/members/import-csv', (req: Request, res: Response) => {
    const actor = resolveSupervisorActor(req);
    const csvContent = typeof req.body?.csvContent === 'string' ? req.body.csvContent : '';
    const mode: 'replace' | 'merge' = req.body?.mode === 'merge' ? 'merge' : 'replace';
    const fileName = String(req.body?.fileName ?? 'Upload_SAMD.csv').trim().slice(0, 120) || 'Upload_SAMD.csv';
    const periodLabel = String(req.body?.periodLabel ?? 'Periode Terbaru').trim().slice(0, 60) || 'Periode Terbaru';
    const sheetStartDate = String(req.body?.sheetStartDate ?? new Date().toISOString().slice(0, 10)).trim().slice(0, 16);

    if (!csvContent.trim()) {
      res.status(400).json({ error: 'Konten CSV tidak boleh kosong.' });
      return;
    }
    if (csvContent.length > 2 * 1024 * 1024) {
      res.status(413).json({ error: 'Ukuran file CSV melebihi batas maksimal 2 MB.' });
      return;
    }

    try {
      const parsed = parseDepartmentCsv(csvContent, { sheetStartDate });

      const batchSnapshot: CsvBatchInternal = {
        id: `batch-${Date.now()}`,
        fileName,
        periodLabel,
        sheetStartDate,
        rowCount: parsed.attendanceRecords.length || parsed.summary.totalRows,
        uploadedBy: actor,
        uploadedAt: new Date().toISOString(),
        mode,
        prevMembers: members,
        prevAttendance: attendanceRecords,
        prevDuties: dutyRecords,
      };

      if (mode === 'merge') {
        const byName = new Map(members.map((m) => [m.name.toLowerCase(), m]));
        for (const incoming of parsed.members) {
          const key = incoming.name.toLowerCase();
          const existing = byName.get(key);
          byName.set(key, existing ? { ...existing, ...incoming, id: existing.id } : incoming);
        }
        members = Array.from(byName.values());
        if (parsed.attendanceRecords.length > 0) {
          const existingAttIds = new Set(attendanceRecords.map((a) => a.id));
          const freshAtt = parsed.attendanceRecords.filter((a) => !existingAttIds.has(a.id));
          attendanceRecords = [...freshAtt, ...attendanceRecords];
        }
        if (parsed.dutyRecords.length > 0) {
          const existingDutyIds = new Set(dutyRecords.map((d) => d.id));
          const freshDuty = parsed.dutyRecords.filter((d) => !existingDutyIds.has(d.id));
          dutyRecords = [...freshDuty, ...dutyRecords];
        }
      } else {
        members = parsed.members;
        if (parsed.attendanceRecords.length > 0) {
          attendanceRecords = parsed.attendanceRecords;
        }
        if (parsed.dutyRecords.length > 0) {
          dutyRecords = parsed.dutyRecords;
        }
      }

      csvBatches = [batchSnapshot, ...csvBatches].slice(0, 6);
      saveJsonFile(CSV_BATCHES_FILE, csvBatches);
      saveJsonFile(MEMBERS_FILE, members);
      saveJsonFile(ATTENDANCE_FILE, attendanceRecords);
      saveJsonFile(DUTY_FILE, dutyRecords);
      recordActivityLog(
        actor,
        'Upload CSV Anggota',
        `Impor ${parsed.summary.totalRows} anggota (${fileName} · ${periodLabel}).`
      );

      broadcastSyncEvent({
        type: 'members_updated',
        timestamp: new Date().toISOString(),
        members,
      });

      res.json({
        members,
        attendanceRecords,
        dutyRecords,
        csvBatches: csvBatches.map(toPublicCsvBatch),
        activityLogs,
        summary: parsed.summary,
        importedBy: actor,
      });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Gagal memproses file CSV.',
      });
    }
  });

  app.post('/api/supervisor/csv-batches/:id/rollback', (req: Request, res: Response) => {
    const actor = resolveSupervisorActor(req);
    const target = csvBatches.find((b) => b.id === req.params.id);
    if (!target) {
      res.status(404).json({ error: 'Batch CSV tidak ditemukan.' });
      return;
    }

    members = target.prevMembers;
    attendanceRecords = target.prevAttendance;
    dutyRecords = target.prevDuties;
    csvBatches = csvBatches.filter((b) => b.id !== req.params.id);

    saveJsonFile(CSV_BATCHES_FILE, csvBatches);
    saveJsonFile(MEMBERS_FILE, members);
    saveJsonFile(ATTENDANCE_FILE, attendanceRecords);
    saveJsonFile(DUTY_FILE, dutyRecords);

    recordActivityLog(
      actor,
      'Rollback Batch CSV',
      `Membatalkan unggahan ${target.fileName} (${target.periodLabel}).`
    );

    broadcastSyncEvent({
      type: 'members_updated',
      timestamp: new Date().toISOString(),
      members,
    });

    res.json({
      members,
      attendanceRecords,
      dutyRecords,
      csvBatches: csvBatches.map(toPublicCsvBatch),
      activityLogs,
    });
  });

  app.post('/api/supervisor/patients/import-csv', (req: Request, res: Response) => {
    const actor = resolveSupervisorActor(req);
    const csvContent = typeof req.body?.csvContent === 'string' ? req.body.csvContent : '';
    if (!csvContent.trim()) {
      res.status(400).json({ error: 'Konten CSV pasien tidak boleh kosong.' });
      return;
    }
    if (csvContent.length > 2 * 1024 * 1024) {
      res.status(413).json({ error: 'Ukuran file CSV melebihi batas maksimal 2 MB.' });
      return;
    }

    try {
      const importedPatients = parsePatientsCsv(csvContent);
      patients = [...importedPatients, ...patients];
      saveJsonFile(RECORDS_FILE, patients);
      recordActivityLog(
        actor,
        'Upload CSV Pasien',
        `Mendaftarkan ${importedPatients.length} pasien baru melalui CSV.`
      );

      broadcastSyncEvent({
        type: 'record_created',
        timestamp: new Date().toISOString(),
        patient: importedPatients[0],
        patients,
      });

      res.status(201).json({
        importedCount: importedPatients.length,
        patients,
        activityLogs,
      });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Gagal memproses CSV pasien.',
      });
    }
  });

  app.post('/api/supervisor/members/reset-sample-csv', (req: Request, res: Response) => {
    const actor = resolveSupervisorActor(req);
    const sample = loadInitialCsvSeed();
    if (!sample) {
      res.status(404).json({ error: 'File contoh CSV SAMD tidak ditemukan di server.' });
      return;
    }
    members = sample.members;
    if (sample.attendanceRecords.length > 0) {
      attendanceRecords = sample.attendanceRecords;
    }
    if (sample.dutyRecords.length > 0) {
      dutyRecords = sample.dutyRecords;
    }

    saveJsonFile(MEMBERS_FILE, members);
    saveJsonFile(ATTENDANCE_FILE, attendanceRecords);
    saveJsonFile(DUTY_FILE, dutyRecords);
    recordActivityLog(
      actor,
      'Reset CSV SAMD',
      `Memulihkan ${members.length} anggota dari contoh CSV SAMD.`
    );

    broadcastSyncEvent({
      type: 'members_updated',
      timestamp: new Date().toISOString(),
      members,
    });

    res.json({
      members,
      attendanceRecords,
      dutyRecords,
      activityLogs,
      summary: sample.summary,
      importedBy: actor,
    });
  });

  app.put('/api/supervisor/site-config', (req: Request, res: Response) => {
    const actor = resolveSupervisorActor(req);
    const body = req.body ?? {};
    const validAlert = ['NORMAL', 'SIAGA', 'DARURAT'].includes(body.alertStatus)
      ? body.alertStatus
      : siteConfig.alertStatus;

    siteConfig = {
      departmentName:
        typeof body.departmentName === 'string' && body.departmentName.trim()
          ? body.departmentName.trim().slice(0, 60)
          : siteConfig.departmentName,
      heroTitle:
        typeof body.heroTitle === 'string' && body.heroTitle.trim()
          ? body.heroTitle.trim().slice(0, 90)
          : siteConfig.heroTitle,
      heroTagline:
        typeof body.heroTagline === 'string' && body.heroTagline.trim()
          ? body.heroTagline.trim().slice(0, 180)
          : siteConfig.heroTagline,
      heroMission:
        typeof body.heroMission === 'string' && body.heroMission.trim()
          ? body.heroMission.trim().slice(0, 360)
          : siteConfig.heroMission,
      portalHeading:
        typeof body.portalHeading === 'string' && body.portalHeading.trim()
          ? body.portalHeading.trim().slice(0, 80)
          : siteConfig.portalHeading,
      announcementTitle:
        typeof body.announcementTitle === 'string'
          ? body.announcementTitle.trim().slice(0, 100)
          : siteConfig.announcementTitle,
      announcementBody:
        typeof body.announcementBody === 'string'
          ? body.announcementBody.trim().slice(0, 320)
          : siteConfig.announcementBody,
      alertStatus: validAlert,
      updatedAt: new Date().toISOString(),
      updatedBy: actor,
    };

    saveJsonFile(SITE_CONFIG_FILE, siteConfig);
    recordActivityLog(
      actor,
      'Update Website Utama',
      `Brand: ${siteConfig.departmentName} · Status Siaga: ${siteConfig.alertStatus}`
    );
    broadcastSyncEvent({
      type: 'site_config_updated',
      timestamp: siteConfig.updatedAt,
      siteConfig,
    });
    res.json({ siteConfig, activityLogs });
  });

  app.post('/api/supervisor/site-config/reset', (req: Request, res: Response) => {
    const actor = resolveSupervisorActor(req);
    siteConfig = {
      ...DEFAULT_SITE_CONFIG,
      updatedAt: new Date().toISOString(),
      updatedBy: actor,
    };
    saveJsonFile(SITE_CONFIG_FILE, siteConfig);
    recordActivityLog(
      actor,
      'Reset Website Utama',
      'Mengembalikan teks website utama ke default.'
    );
    broadcastSyncEvent({
      type: 'site_config_updated',
      timestamp: siteConfig.updatedAt,
      siteConfig,
    });
    res.json({ siteConfig, activityLogs });
  });

  // Get all medical records
  app.get('/api/records', (_req: Request, res: Response) => {
    res.json({ patients, syncedAt: new Date().toISOString() });
  });

  // Get & create department members (Struktur Anggota)
  app.get('/api/members', (_req: Request, res: Response) => {
    res.json({ members });
  });

  app.post('/api/members', requireSupervisorAuth, (req: Request, res: Response) => {
    const actor = resolveSupervisorActor(req);
    const body = req.body ?? {};
    const name = String(body.name ?? '').trim();
    const rank = String(body.rank ?? '').trim();
    if (!name || !rank) {
      res.status(400).json({ error: 'Member name and rank are required.' });
      return;
    }
    const validTier = ['command', 'specialist', 'paramedic'].includes(body.rankTier)
      ? body.rankTier
      : 'paramedic';
    const requestedBadge = typeof body.badgeId === 'string' && body.badgeId.trim()
      ? body.badgeId.trim().slice(0, 24)
      : computeNextSamdBadgeId();
    const gajiAwalNum =
      typeof body.gajiAwalNum === 'number' && Number.isFinite(body.gajiAwalNum)
        ? Math.max(0, Math.round(body.gajiAwalNum))
        : 0;
    const bonusNum =
      typeof body.bonusNum === 'number' && Number.isFinite(body.bonusNum)
        ? Math.max(0, Math.round(body.bonusNum))
        : 0;
    const potonganNum =
      typeof body.potonganNum === 'number' && Number.isFinite(body.potonganNum)
        ? Math.max(0, Math.round(body.potonganNum))
        : 0;
    const totalSalaryNum = Math.max(0, gajiAwalNum + bonusNum - potonganNum);
    const salaryBreakdown = calculateSalaryTaxBreakdown(totalSalaryNum);
    const newMember: DepartmentMember = {
      id: `mem-${Date.now()}`,
      badgeId: requestedBadge,
      name,
      rank,
      rankTier: validTier,
      division: String(body.division || 'EMS Tactical Response').slice(0, 80),
      specialty: String(body.specialty || 'Emergency Holographic Triage').slice(0, 120),
      languages: String(body.languages || 'ID · EN'),
      status: 'On Duty',
      reqGaji: Boolean(body.reqGaji),
      dutyCount: 0,
      cutiCount: 0,
      absenCount: 0,
      gajiAwalNum,
      potonganNum,
      bonusNum,
      totalSalaryNum: salaryBreakdown.grossSalary,
      taxAmountNum: salaryBreakdown.taxAmount,
      netSalaryNum: salaryBreakdown.netSalary,
      totalSalary: `Rp.${salaryBreakdown.grossSalary.toLocaleString('en-US')}`,
    };
    members = [newMember, ...members];
    saveJsonFile(MEMBERS_FILE, members);
    recordActivityLog(
      actor,
      'Tambah Anggota Manual',
      `${newMember.name} (${newMember.badgeId}) · ${newMember.rank}`
    );
    broadcastSyncEvent({
      type: 'members_updated',
      timestamp: new Date().toISOString(),
      members,
    });
    res.status(201).json({ member: newMember, members, activityLogs });
  });

  // Admit a new patient record (Supervisor Portal only)
  app.post('/api/records', requireSupervisorAuth, (req: Request, res: Response) => {
    const actor = resolveSupervisorActor(req);
    const body = req.body ?? {};
    const fullName = String(body.fullName ?? '').trim();
    if (!fullName) {
      res.status(400).json({ error: 'Patient full name is required.' });
      return;
    }

    const now = new Date();
    const id = `pat-${Date.now()}`;
    const mrn = `HSMD-2026-${String(Math.floor(1000 + Math.random() * 9000))}`;
    const newPatient: PatientRecord = {
      id,
      mrn,
      fullName,
      age: Math.max(0, Math.min(130, Number(body.age) || 35)),
      gender: body.gender === 'M' || body.gender === 'X' ? body.gender : 'F',
      bloodType: String(body.bloodType || 'O+').slice(0, 4),
      preferredLanguage: (['id', 'en', 'ja', 'ar', 'es', 'fr'].includes(body.preferredLanguage)
        ? body.preferredLanguage
        : 'id') as LanguageCode,
      ward: String(body.ward || 'AI Triage Intake Unit').slice(0, 80),
      triageStatus: 'ROUTINE',
      attendingPhysician: 'Dr. Arjuna Pratama, Sp.EM',
      allergies: Array.isArray(body.allergies)
        ? body.allergies.map((a: unknown) => String(a).trim()).filter(Boolean)
        : [],
      clinicalNotes: String(body.clinicalNotes || 'Initial holographic triage admission.'),
      vitals: {
        heartRateBpm: 78,
        bloodPressureSys: 122,
        bloodPressureDia: 78,
        spo2Pct: 98,
        tempC: 36.7,
        respiratoryRate: 16,
        neuralCoherenceHz: 11.2,
      },
      vitalsHistory: [{ time: now.toTimeString().slice(0, 5), heartRateBpm: 78, spo2Pct: 98 }],
      diagnoses: [],
      lastSyncedAt: now.toISOString(),
    };

    patients = [newPatient, ...patients];
    saveJsonFile(RECORDS_FILE, patients);
    recordActivityLog(
      actor,
      'Daftarkan Pasien Baru',
      `${newPatient.fullName} (${newPatient.mrn}) · ${newPatient.ward}`
    );

    broadcastSyncEvent({
      type: 'record_created',
      timestamp: now.toISOString(),
      patient: newPatient,
      patients,
    });

    res.status(201).json({ patient: newPatient, activityLogs });
  });

  // Update vitals / notes / triage status on a patient record
  app.patch('/api/records/:id', (req: Request, res: Response) => {
    const { id } = req.params;
    const idx = patients.findIndex((p) => p.id === id);
    if (idx === -1) {
      res.status(404).json({ error: 'Patient record not found.' });
      return;
    }

    const body = req.body ?? {};
    const existing = patients[idx];
    const now = new Date();

    const updatedVitals = body.vitals
      ? {
          heartRateBpm: Number(body.vitals.heartRateBpm) || existing.vitals.heartRateBpm,
          bloodPressureSys: Number(body.vitals.bloodPressureSys) || existing.vitals.bloodPressureSys,
          bloodPressureDia: Number(body.vitals.bloodPressureDia) || existing.vitals.bloodPressureDia,
          spo2Pct: Number(body.vitals.spo2Pct) || existing.vitals.spo2Pct,
          tempC: Number(body.vitals.tempC) || existing.vitals.tempC,
          respiratoryRate: Number(body.vitals.respiratoryRate) || existing.vitals.respiratoryRate,
          neuralCoherenceHz: Number(body.vitals.neuralCoherenceHz) || existing.vitals.neuralCoherenceHz,
        }
      : existing.vitals;

    const validUrgencies: UrgencyLevel[] = ['ROUTINE', 'PRIORITY', 'URGENT', 'CRITICAL'];
    const triageStatus = validUrgencies.includes(body.triageStatus)
      ? (body.triageStatus as UrgencyLevel)
      : existing.triageStatus;

    const updated: PatientRecord = {
      ...existing,
      clinicalNotes:
        typeof body.clinicalNotes === 'string' ? body.clinicalNotes : existing.clinicalNotes,
      triageStatus,
      vitals: updatedVitals,
      vitalsHistory: [
        ...existing.vitalsHistory.slice(-11),
        {
          time: now.toTimeString().slice(0, 5),
          heartRateBpm: updatedVitals.heartRateBpm,
          spo2Pct: updatedVitals.spo2Pct,
        },
      ],
      lastSyncedAt: now.toISOString(),
    };

    patients[idx] = updated;
    saveJsonFile(RECORDS_FILE, patients);

    broadcastSyncEvent({
      type: 'record_updated',
      timestamp: now.toISOString(),
      patient: updated,
      patients,
    });

    res.json({ patient: updated });
  });

  // Server-side Gemini AI Diagnostic Engine (Supports Registered Patients, Walk-In Citizens & Multimodal Face Scan)
  app.post('/api/diagnose', async (req: Request, res: Response) => {
    try {
      const {
        patientId,
        mode = 'patient',
        citizenProfile,
        faceImageBase64 = '',
        organSystem = 'heart',
        symptoms = '',
        clinicalNotes = '',
        language = 'id',
      } = req.body ?? {};

      if (!process.env.GEMINI_API_KEY) {
        res.status(500).json({
          error:
            'GEMINI_API_KEY is not configured on the server. Please configure it in Settings > Secrets.',
        });
        return;
      }

      const targetLang: LanguageCode = ['id', 'en', 'ja', 'ar', 'es', 'fr'].includes(language)
        ? language
        : 'id';
      const targetOrgan: OrganSystemId = [
        'brain',
        'sensory',
        'heart',
        'lungs',
        'liver',
        'spine',
        'pelvis',
        'arms',
        'legs',
        'feet',
      ].includes(organSystem)
        ? organSystem
        : 'heart';

      // Parse optional base64 face capture / photo
      let faceInlineData: { mimeType: string; data: string } | null = null;
      if (typeof faceImageBase64 === 'string' && faceImageBase64.trim()) {
        const match = faceImageBase64
          .trim()
          .match(/^data:(image\/(?:jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=]+)$/i);
        if (!match) {
          res.status(400).json({
            error: 'Format foto wajah tidak valid. Gunakan gambar JPEG, PNG, atau WEBP.',
          });
          return;
        }
        if (match[2].length > 3_500_000) {
          res.status(413).json({ error: 'Ukuran foto wajah terlalu besar (maksimal ~2.5 MB).' });
          return;
        }
        faceInlineData = {
          mimeType: match[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : match[1].toLowerCase(),
          data: match[2],
        };
      }

      const isCitizenMode = mode === 'citizen';
      const cleanSymptoms = String(symptoms ?? '').trim().slice(0, 1000);
      const cleanNotes = String(clinicalNotes ?? '').trim().slice(0, 800);

      if (isCitizenMode && !cleanSymptoms && !faceInlineData) {
        res.status(400).json({
          error: 'Silakan isi keluhan warga atau ambil/unggah foto wajah untuk dianalisa AI.',
        });
        return;
      }

      let targetPatient: PatientRecord | undefined;
      let createdCitizenRecord = false;

      if (isCitizenMode) {
        const citizenName =
          String(citizenProfile?.fullName ?? '').trim().slice(0, 80) || 'Warga Umum';
        const citizenAge = Math.max(1, Math.min(120, Number(citizenProfile?.age) || 26));
        const citizenGender: 'F' | 'M' | 'X' =
          citizenProfile?.gender === 'F' || citizenProfile?.gender === 'X'
            ? citizenProfile.gender
            : 'M';

        const now = new Date();
        targetPatient = {
          id: `pat-wrg-${Date.now()}`,
          mrn: `WRG-2026-${String(Math.floor(1000 + Math.random() * 9000))}`,
          fullName: citizenName,
          age: citizenAge,
          gender: citizenGender,
          bloodType: 'O+',
          preferredLanguage: targetLang,
          ward: faceInlineData ? 'Scan Wajah & Triase AI Warga' : 'Konsultasi AI Warga',
          triageStatus: 'ROUTINE',
          attendingPhysician: 'Dr. Elena Vance, MD (AI Triase)',
          allergies: [],
          clinicalNotes: cleanNotes || 'Pemeriksaan mandiri / triase awal warga via Suite AI.',
          vitals: {
            heartRateBpm: 78,
            bloodPressureSys: 120,
            bloodPressureDia: 78,
            spo2Pct: 98,
            tempC: 36.7,
            respiratoryRate: 16,
            neuralCoherenceHz: 11.1,
          },
          vitalsHistory: [
            { time: now.toTimeString().slice(0, 5), heartRateBpm: 78, spo2Pct: 98 },
          ],
          diagnoses: [],
          lastSyncedAt: now.toISOString(),
        };
        createdCitizenRecord = true;
      } else {
        targetPatient = patients.find((p) => p.id === patientId) ?? patients[0];
        if (!targetPatient) {
          res.status(404).json({ error: 'No patient record available for diagnosis.' });
          return;
        }
      }

      const scanMethod: DiagnosisRecord['scanMethod'] = faceInlineData
        ? 'face_scan'
        : isCitizenMode
          ? 'citizen_ai'
          : 'hologram';

      const prompt = `
You are an advanced clinical decision-support AI inside Futuristic Medical Department's Holographic Diagnostic Suite.
Analyze the following ${isCitizenMode ? 'walk-in citizen' : 'patient'} profile, real-time biometric telemetry, targeted holographic organ system, presenting complaints/symptoms${faceInlineData ? ', and the attached facial scan image' : ''}.

Target Output Language: ${LANGUAGE_NAMES[targetLang]}
CRITICAL: Every human-readable string in the JSON response (primaryAssessment, facialObservations, condition, rationale, recommendedActions, metric, patientFriendlyExplanation) MUST be written naturally and accurately in ${LANGUAGE_NAMES[targetLang]}.

Profile:
- Name: ${targetPatient.fullName} (Age ${targetPatient.age}, Gender ${targetPatient.gender}, Blood Type ${targetPatient.bloodType})
- ID / MRN: ${targetPatient.mrn}
- Allergies: ${targetPatient.allergies.length ? targetPatient.allergies.join(', ') : 'None documented'}
- Clinical Context: ${targetPatient.clinicalNotes}
- Additional Notes: ${cleanNotes || 'None'}

Real-Time Biometric Telemetry:
- Heart Rate: ${targetPatient.vitals.heartRateBpm} bpm
- Blood Pressure: ${targetPatient.vitals.bloodPressureSys}/${targetPatient.vitals.bloodPressureDia} mmHg
- SpO2: ${targetPatient.vitals.spo2Pct}%
- Core Temperature: ${targetPatient.vitals.tempC} °C
- Respiratory Rate: ${targetPatient.vitals.respiratoryRate} breaths/min
- Neural Coherence: ${targetPatient.vitals.neuralCoherenceHz} Hz

Hologram Target Organ System: ${ORGAN_LABELS[targetOrgan]}
Presenting Complaints / Symptoms: ${cleanSymptoms || (faceInlineData ? 'Facial visual screening & biometric check requested without specific text complaint.' : 'Routine preventive holographic screening requested.')}
${
  faceInlineData
    ? `Facial Scan Visual Assessment Instruction:
Inspect the attached facial photograph objectively for visible clinical indicators such as pallor, lip/skin cyanosis, facial flushing/erythema, rash, localized swelling/edema, periorbital fatigue/dark circles, signs of pain or respiratory distress, or facial asymmetry. Do NOT identify or guess personal identity; focus strictly on observable clinical visual cues. Summarize these visual findings clearly in the "facialObservations" field and correlate them with the complaints.`
    : 'No facial image was attached; set "facialObservations" to an empty string "".'
}

Provide a structured, medically grounded clinical decision-support assessment. Include 3 plausible differential diagnoses with probability percentages, 3 concrete clinical next steps/tests (including SAMD recommended medical action if appropriate), 3 holographic/biometric focus metrics tied to the assessment, and an empathetic patient-friendly explanation. Remember this is clinical decision support requiring attending physician verification.
      `.trim();

      const contentsPayload = faceInlineData
        ? {
            parts: [
              {
                inlineData: {
                  mimeType: faceInlineData.mimeType,
                  data: faceInlineData.data,
                },
              },
              { text: prompt },
            ],
          }
        : prompt;

      const response = await getAiClient().models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: contentsPayload,
        config: {
          systemInstruction:
            'You are a precision clinical diagnostic support engine. Return strictly valid JSON matching the schema, written in the requested language, concise and medically accurate.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              primaryAssessment: {
                type: Type.STRING,
                description: 'Concise clinical summary of the primary finding.',
              },
              facialObservations: {
                type: Type.STRING,
                description:
                  'Observable clinical visual cues from the face photo (or empty string if no face image was provided).',
              },
              urgencyLevel: {
                type: Type.STRING,
                description: 'Must be one of: ROUTINE, PRIORITY, URGENT, CRITICAL',
              },
              confidencePct: {
                type: Type.INTEGER,
                description: 'Diagnostic confidence score from 0 to 100.',
              },
              differentialDiagnoses: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    condition: { type: Type.STRING },
                    probabilityPct: { type: Type.INTEGER },
                    rationale: { type: Type.STRING },
                  },
                  required: ['condition', 'probabilityPct', 'rationale'],
                },
              },
              recommendedActions: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
              hologramFocusMetrics: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    metric: { type: Type.STRING },
                    value: { type: Type.STRING },
                    status: {
                      type: Type.STRING,
                      description: 'Must be NORMAL, ELEVATED, or CRITICAL',
                    },
                  },
                  required: ['metric', 'value', 'status'],
                },
              },
              patientFriendlyExplanation: {
                type: Type.STRING,
                description: 'Clear, calm explanation for the patient in the target language.',
              },
            },
            required: [
              'primaryAssessment',
              'facialObservations',
              'urgencyLevel',
              'confidencePct',
              'differentialDiagnoses',
              'recommendedActions',
              'hologramFocusMetrics',
              'patientFriendlyExplanation',
            ],
          },
        },
      });

      const rawText = (response.text ?? '').trim();
      if (!rawText) {
        res.status(502).json({ error: 'Gemini AI returned an empty diagnostic payload.' });
        return;
      }

      const parsed = JSON.parse(rawText);
      const validUrgencies: UrgencyLevel[] = ['ROUTINE', 'PRIORITY', 'URGENT', 'CRITICAL'];
      const urgencyLevel: UrgencyLevel = validUrgencies.includes(parsed.urgencyLevel)
        ? parsed.urgencyLevel
        : 'PRIORITY';

      const diagnosisRecord: DiagnosisRecord = {
        id: `diag-${Date.now()}`,
        timestamp: new Date().toISOString(),
        organSystem: targetOrgan,
        symptoms:
          cleanSymptoms ||
          (faceInlineData ? 'Pemindaian Wajah Biometrik AI' : 'Preventive holographic scan'),
        language: targetLang,
        primaryAssessment: String(parsed.primaryAssessment || ''),
        urgencyLevel,
        confidencePct: Math.max(1, Math.min(99, Number(parsed.confidencePct) || 82)),
        differentialDiagnoses: Array.isArray(parsed.differentialDiagnoses)
          ? parsed.differentialDiagnoses.slice(0, 4)
          : [],
        recommendedActions: Array.isArray(parsed.recommendedActions)
          ? parsed.recommendedActions.slice(0, 5)
          : [],
        hologramFocusMetrics: Array.isArray(parsed.hologramFocusMetrics)
          ? parsed.hologramFocusMetrics.slice(0, 4)
          : [],
        patientFriendlyExplanation: String(parsed.patientFriendlyExplanation || ''),
        syncedBy: targetPatient.attendingPhysician,
        scanMethod,
        ...(faceInlineData && parsed.facialObservations
          ? { facialObservations: String(parsed.facialObservations) }
          : {}),
      };

      const nowIso = new Date().toISOString();
      let updatedPatientRecord: PatientRecord;

      if (createdCitizenRecord) {
        updatedPatientRecord = {
          ...targetPatient,
          triageStatus: urgencyLevel,
          diagnoses: [diagnosisRecord],
          lastSyncedAt: nowIso,
        };
        patients = [updatedPatientRecord, ...patients];
      } else {
        const idx = patients.findIndex((p) => p.id === targetPatient!.id);
        updatedPatientRecord = {
          ...patients[idx],
          triageStatus: urgencyLevel,
          diagnoses: [diagnosisRecord, ...patients[idx].diagnoses].slice(0, 15),
          lastSyncedAt: nowIso,
        };
        patients[idx] = updatedPatientRecord;
      }

      saveJsonFile(RECORDS_FILE, patients);

      broadcastSyncEvent({
        type: createdCitizenRecord ? 'record_created' : 'diagnosis_synced',
        timestamp: nowIso,
        patient: updatedPatientRecord,
        diagnosis: diagnosisRecord,
        patients,
      });

      res.json({ diagnosis: diagnosisRecord, patient: updatedPatientRecord });
    } catch (error: unknown) {
      console.error('Gemini diagnosis error:', error);
      const message =
        error instanceof Error ? error.message : 'Unexpected error during AI diagnostic inference.';
      res.status(500).json({ error: message });
    }
  });

  // Server-side Gemini AI Translation for Patient Medical Records
  app.post('/api/translate', async (req: Request, res: Response) => {
    try {
      const { text, targetLanguage = 'en' } = req.body ?? {};
      if (!text || typeof text !== 'string') {
        res.status(400).json({ error: 'Text to translate is required.' });
        return;
      }
      if (!process.env.GEMINI_API_KEY) {
        res.status(500).json({
          error:
            'GEMINI_API_KEY is not configured on the server. Please configure it in Settings > Secrets.',
        });
        return;
      }

      const lang: LanguageCode = ['id', 'en', 'ja', 'ar', 'es', 'fr'].includes(targetLanguage)
        ? targetLanguage
        : 'en';

      const response = await getAiClient().models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: `Translate the following clinical medical note accurately into ${LANGUAGE_NAMES[lang]}. Preserve medical meaning while keeping it clear. Return only the translated text.\n\nText:\n${text}`,
      });

      res.json({ translatedText: (response.text ?? text).trim(), language: lang });
    } catch (error: unknown) {
      console.error('Gemini translation error:', error);
      const message = error instanceof Error ? error.message : 'Translation failed.';
      res.status(500).json({ error: message });
    }
  });

  return app;
}

async function startStandaloneServer() {
  const app = await createApp();

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  startTelemetryInterval();
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Futuristic Medical Department server listening on http://0.0.0.0:${PORT}`);
  });
}

if (!IS_VERCEL) {
  startStandaloneServer().catch((err) => {
    console.error('Failed to start server:', err);
    process.exit(1);
  });
}

export default createApp;
