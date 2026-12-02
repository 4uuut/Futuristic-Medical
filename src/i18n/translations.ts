import type { LanguageCode, OrganSystemId, UrgencyLevel } from '../types/medical';

export interface TranslationBundle {
  dir: 'ltr' | 'rtl';
  langName: string;
  shortCode: string;
  brandName: string;
  nav: {
    home: string;
    hologram: string;
    records: string;
    members: string;
    info: string;
    rules: string;
    protocols: string;
    schedule: string;
    ctaScan: string;
  };
  hero: {
    title: string;
    tagline: string;
    mission: string;
    launchHologram: string;
    openRecords: string;
    viewMembers: string;
  };
  portal: {
    heading: string;
    subheading: string;
    cards: Array<{
      id: 'hologram' | 'records' | 'members' | 'info' | 'protocols' | 'schedule';
      title: string;
      desc: string;
      action: string;
    }>;
  };
  toolbar: {
    languageLabel: string;
    hapticLabel: string;
    hapticFull: string;
    hapticVibrate: string;
    hapticSilent: string;
    gestureCameraLabel: string;
    gestureCameraOn: string;
    gestureCameraOff: string;
    syncLive: string;
    syncReconnecting: string;
    lastGesture: string;
    supervisorPortal: string;
  };
  hologram: {
    sectionTitle: string;
    sectionSubtitle: string;
    patientLabel: string;
    organLabel: string;
    symptomsLabel: string;
    symptomsPlaceholder: string;
    clinicalNotesLabel: string;
    runAiDiagnosis: string;
    analyzing: string;
    resetView: string;
    autoRotate: string;
    scanLayer: string;
    gestureGuideTitle: string;
    gestureGuideText: string;
    cameraGuide: string;
    vitalsTitle: string;
    heartRate: string;
    bloodPressure: string;
    spo2: string;
    temperature: string;
    respiratory: string;
    neuralWave: string;
    diagnosisOutputTitle: string;
    noDiagnosisYet: string;
    confidence: string;
    differentials: string;
    recommendedActions: string;
    hologramMetrics: string;
    patientSummary: string;
    syncedBadge: string;
    errorTitle: string;
    organs: Record<OrganSystemId, { name: string; code: string; focusDesc: string }>;
  };
  records: {
    title: string;
    subtitle: string;
    admitPatient: string;
    admitFormTitle: string;
    fullName: string;
    age: string;
    gender: string;
    bloodType: string;
    ward: string;
    allergies: string;
    initialNotes: string;
    savePatient: string;
    cancel: string;
    translateNotes: string;
    translating: string;
    updateVitals: string;
    syncNow: string;
    diagnosticHistory: string;
    noHistory: string;
    mrn: string;
    attending: string;
    lastSynced: string;
  };
  members: {
    title: string;
    subtitle: string;
    addMember: string;
    addFormTitle: string;
    colName: string;
    colRank: string;
    tierLabel: string;
    colDivision: string;
    colSpecialty: string;
    saveMember: string;
    filterAll: string;
    filterCommand: string;
    filterSpecialist: string;
    filterParamedic: string;
    searchPlaceholder: string;
  };
  protocols: {
    title: string;
    subtitle: string;
    hierarchyTitle: string;
    hierarchy: Array<{
      role: string;
      desc: string;
      level: number;
    }>;
    proceduresTitle: string;
    leftProtocolTitle: string;
    leftProtocolSteps: string[];
    rightProtocolTitle: string;
    rightProtocolSteps: string[];
  };
  schedule: {
    title: string;
    subtitle: string;
    colDept: string;
    colLead: string;
    colHours: string;
    colLanguages: string;
    colAccess: string;
    rows: Array<{
      dept: string;
      lead: string;
      hours: string;
      languages: string;
      access: string;
    }>;
  };
  urgency: Record<UrgencyLevel, string>;
  footer: {
    copyright: string;
    accessibilityNote: string;
  };
}

export const LANGUAGES: Array<{ code: LanguageCode; label: string; native: string }> = [
  { code: 'id', label: 'Indonesian', native: 'Bahasa Indonesia' },
  { code: 'en', label: 'English', native: 'English' },
  { code: 'ja', label: 'Japanese', native: '日本語' },
  { code: 'ar', label: 'Arabic', native: 'العربية' },
  { code: 'es', label: 'Spanish', native: 'Español' },
  { code: 'fr', label: 'French', native: 'Français' },
];

export const TRANSLATIONS: Record<LanguageCode, TranslationBundle> = {
  id: {
    dir: 'ltr',
    langName: 'Bahasa Indonesia',
    shortCode: 'ID',
    brandName: 'Futuristic Medical',
    nav: {
      home: 'Beranda',
      hologram: 'Hologram & AI',
      records: 'Rekam Medis',
      members: 'Struktur Anggota',
      info: 'Berita & Karir',
      rules: 'Rules',
      protocols: 'Prosedur Klinis',
      schedule: 'Jadwal Layanan',
      ctaScan: 'Pindai AI',
    },
    hero: {
      title: 'FUTURISTIC MEDICAL DEPARTMENT',
      tagline: 'Di Mana Presisi Medis Bertemu Visi Futuristik, dan Setiap Kehidupan Bermula.',
      mission:
        'Membangun Futuristic Medical Department bukan hanya tentang pengobatan hari ini, tetapi menciptakan ekosistem diagnosa AI holografis dan aksesibilitas pasien global yang lebih presisi.',
      launchHologram: 'Buka Konsol Hologram AI',
      openRecords: 'Rekam Medis Real-Time',
      viewMembers: 'Struktur Anggota',
    },
    portal: {
      heading: 'Portal Layanan Medis',
      subheading: 'Akses terpadu sistem diagnosa berbasis AI, pemindaian anatomi 3D holografis, struktur anggota & pangkat, serta rekam medis real-time.',
      cards: [
        {
          id: 'hologram',
          title: 'Hologram & AI Diagnosa',
          desc: 'Pemindaian anatomi 3D interaktif dengan analisis AI klinis real-time dan navigasi gestur.',
          action: 'Buka Pemindai',
        },
        {
          id: 'records',
          title: 'Rekam Medis Real-Time',
          desc: 'Sinkronisasi data tanda vital dan riwayat diagnosa pasien secara langsung lintas stasiun.',
          action: 'Lihat Rekam Medis',
        },
        {
          id: 'members',
          title: 'Struktur Anggota & Pangkat',
          desc: 'Daftar lengkap personel medis, komandan EMS, spesialis AI, serta pangkat dan divisi tugas.',
          action: 'Lihat Anggota',
        },
        {
          id: 'protocols',
          title: 'Prosedur & Jadwal Klinis',
          desc: 'Struktur komando medis, standar operasional triase AI, dan jadwal layanan global 24/7.',
          action: 'Baca Prosedur',
        },
      ],
    },
    toolbar: {
      languageLabel: 'Bahasa Pasien',
      hapticLabel: 'Umpan Balik Haptik',
      hapticFull: 'Haptik + Taktil',
      hapticVibrate: 'Getar Saja',
      hapticSilent: 'Senyap',
      gestureCameraLabel: 'Gestur Kamera',
      gestureCameraOn: 'Kamera Gestur Aktif',
      gestureCameraOff: 'Aktifkan Kamera Gestur',
      syncLive: 'Sinkronisasi Real-Time Aktif',
      syncReconnecting: 'Menyambungkan Ulang...',
      lastGesture: 'Gestur',
      supervisorPortal: 'Portal Atasan',
    },
    hologram: {
      sectionTitle: 'Suite Hologram Interaktif & Diagnosa AI',
      sectionSubtitle: 'Putar model anatomi 3D dengan gestur sentuh, mouse, keyboard, atau lambaian tangan kamera untuk memulai analisis medis AI.',
      patientLabel: 'Pasien Aktif',
      organLabel: 'Target Sistem Organ',
      symptomsLabel: 'Keluhan & Gejala Klinis Pasien',
      symptomsPlaceholder: 'Contoh: Nyeri dada menjalar ke lengan kiri sejak 2 jam lalu, sesak ringan...',
      clinicalNotesLabel: 'Catatan Pemeriksaan Tambahan',
      runAiDiagnosis: 'Jalankan Diagnosa AI',
      analyzing: 'Menganalisis Biometrik & Hologram...',
      resetView: 'Reset Sudut',
      autoRotate: 'Rotasi Otomatis',
      scanLayer: 'Lapisan Pindai',
      gestureGuideTitle: 'Navigasi Gestur Aktif',
      gestureGuideText: 'Geser Kiri/Kanan pada hologram untuk ganti organ · Cubit/Gulir untuk zoom · Ketuk node organ · Panah Keyboard.',
      cameraGuide: 'Lambaikan tangan kiri/kanan di depan kamera untuk berpindah organ, atau tahan tangan di tengah untuk memindai.',
      vitalsTitle: 'Telemetri Vital Real-Time',
      heartRate: 'Detak Jantung',
      bloodPressure: 'Tekanan Darah',
      spo2: 'Saturasi O₂',
      temperature: 'Suhu Inti',
      respiratory: 'Laju Napas',
      neuralWave: 'Koherensi Saraf',
      diagnosisOutputTitle: 'Hasil Diagnosa AI & Sinkronisasi',
      noDiagnosisYet: 'Pilih sistem organ pada hologram 3D dan masukkan gejala pasien untuk menghasilkan analisis klinis AI.',
      confidence: 'Keyakinan Model',
      differentials: 'Diagnosis Banding',
      recommendedActions: 'Protokol & Tindakan Lanjutan',
      hologramMetrics: 'Metrik Fokus Hologram',
      patientSummary: 'Penjelasan Ramah Pasien',
      syncedBadge: 'Tersinkron ke Rekam Medis',
      errorTitle: 'Gagal Menjalankan Diagnosa AI',
      organs: {
        brain: { name: 'Kepala, Otak & Saraf Pusat', code: 'NEURO-01', focusDesc: 'Pemetaan kranium, gelombang saraf otak, dan perfusi serebral.' },
        sensory: { name: 'Wajah, Mata, THT & Leher', code: 'SENSORY-02', focusDesc: 'Pemeriksaan wajah, penglihatan, telinga-hidung-tenggorokan, dan leher.' },
        heart: { name: 'Kardiovaskular & Jantung', code: 'CARDIO-03', focusDesc: 'Ritme miokardium, katup jantung, dan dinamika tekanan vaskular.' },
        lungs: { name: 'Pulmonari & Pernapasan', code: 'PULMO-04', focusDesc: 'Ventilasi alveolar, difusi oksigen, dan saluran bronkial dada.' },
        liver: { name: 'Hepatik, Lambung & Perut', code: 'ABDOMEN-05', focusDesc: 'Organ perut, fungsi hati, lambung, pencernaan, dan perfusi portal.' },
        spine: { name: 'Tulang Belakang & Saraf Spinal', code: 'SPINAL-06', focusDesc: 'Integritas vertebra, diskus tulang belakang, dan saraf punggung.' },
        pelvis: { name: 'Panggul, Ginjal & Pinggul', code: 'PELVIC-07', focusDesc: 'Rongga panggul, fungsi ginjal-kemih, dan stabilitas sendi pinggul.' },
        arms: { name: 'Bahu, Lengan & Tangan', code: 'UPPER-08', focusDesc: 'Sendi bahu, siku, pergelangan, saraf lengan, dan ekstremitas atas.' },
        legs: { name: 'Paha, Lutut & Tungkai Atas', code: 'FEMUR-09', focusDesc: 'Tulang paha, ligamen sendi lutut, otot kuadrisep, dan sirkulasi tungkai.' },
        feet: { name: 'Betis, Engkel & Telapak Kaki', code: 'PEDAL-10', focusDesc: 'Tulang kering, betis, pergelangan kaki (engkel), tumit, dan jari kaki.' },
      },
    },
    records: {
      title: 'Rekam Medis Terpadu Real-Time',
      subtitle: 'Setiap diagnosa hologram AI dan pembaruan tanda vital langsung disinkronkan ke seluruh terminal medis.',
      admitPatient: 'Daftarkan Pasien Baru',
      admitFormTitle: 'Registrasi Rekam Medis Pasien',
      fullName: 'Nama Lengkap Pasien',
      age: 'Usia',
      gender: 'Jenis Kelamin',
      bloodType: 'Golongan Darah',
      ward: 'Unit / Ruang Rawat',
      allergies: 'Alergi (pisahkan koma)',
      initialNotes: 'Catatan Klinis Awal',
      savePatient: 'Simpan & Sinkronkan',
      cancel: 'Batal',
      translateNotes: 'Terjemahkan Catatan ke Bahasa Aktif',
      translating: 'Menerjemahkan via AI...',
      updateVitals: 'Simulasi Pemeriksaan Vital Baru',
      syncNow: 'Sinkronkan Sekarang',
      diagnosticHistory: 'Riwayat Diagnosa AI Tersinkron',
      noHistory: 'Belum ada riwayat diagnosa AI pada sesi ini.',
      mrn: 'No. Rekam Medis',
      attending: 'Dokter Penanggung Jawab',
      lastSynced: 'Sinkron Terakhir',
    },
    members: {
      title: 'Struktur Anggota & Pangkat Departemen',
      subtitle: 'Daftar personel resmi Futuristic Medical Department & EMS Paramedic beserta pangkat, divisi, dan spesialisasi klinis.',
      addMember: 'Tambah Anggota',
      addFormTitle: 'Registrasi Personel & Pangkat Baru',
      colName: 'Nama Anggota',
      colRank: 'Pangkat / Jabatan',
      tierLabel: 'Tingkatan Komando',
      colDivision: 'Divisi',
      colSpecialty: 'Spesialisasi Klinis',
      saveMember: 'Simpan Anggota',
      filterAll: 'Semua Personel',
      filterCommand: 'Komando & Pimpinan',
      filterSpecialist: 'Spesialis AI',
      filterParamedic: 'Paramedis EMS',
      searchPlaceholder: 'Cari nama, pangkat, atau ID...',
    },
    protocols: {
      title: 'Prosedur Klinis & Struktur Departemen',
      subtitle: 'Hierarki komando medis Futuristic Medical Department dan standar operasional diagnosa berbantuan AI.',
      hierarchyTitle: 'Struktur Departemen Medis',
      hierarchy: [
        { role: 'Chief Medical Commander', desc: 'Kepala Futuristic Medical Department, pengambil keputusan klinis dan kebijakan kesehatan tertinggi.', level: 0 },
        { role: 'Deputy of Holographic & AI Systems', desc: 'Mengawasi validasi diagnosa AI, kalibrasi pemindai hologram, dan integritas rekam medis.', level: 1 },
        { role: 'Division Heads (Neuro, Cardio, Genomic, Bio-Security)', desc: 'Monitoring protokol masing-masing divisi spesialis sesuai standar keselamatan pasien.', level: 2 },
        { role: 'Attending AI-Assisted Specialists', desc: 'Menjalankan diagnosa pasien menggunakan antarmuka hologram dan memverifikasi rekomendasi AI.', level: 3 },
        { role: 'EMS Paramedic & Global Access Staff', desc: 'Menangani triase cepat, penerjemahan pasien multibahasa, dan sinkronisasi data harian.', level: 4 },
      ],
      proceduresTitle: 'Prosedur Operasional Standar',
      leftProtocolTitle: 'Prosedur Diagnosa Hologram AI',
      leftProtocolSteps: [
        '1. Verifikasi identitas pasien dan sinkronisasi MRN pada panel Rekam Medis Real-Time.',
        '2. Aktifkan pemindai hologram 3D dan arahkan ke organ target melalui gestur sentuh atau kamera.',
        '3. Masukkan gejala pasien dalam bahasa asli pasien dan jalankan analisis AI klinis.',
        '4. Dokter penanggung jawab meninjau diagnosis banding serta tingkat urgensi sebelum konfirmasi.',
      ],
      rightProtocolTitle: 'Prosedur Sinkronisasi & Akses Global',
      rightProtocolSteps: [
        '1. Seluruh hasil diagnosa otomatis tersimpan ke aliran sinkronisasi server secara real-time.',
        '2. Penjelasan ramah pasien diterjemahkan ke bahasa pilihan pasien untuk pemahaman penuh.',
        '3. Umpan balik haptik mengonfirmasi setiap perubahan status triase dan penyimpanan rekam medis.',
        '4. Audit data klinis dicatat dengan penanda waktu presisi untuk kesinambungan perawatan.',
      ],
    },
    schedule: {
      title: 'Jadwal Layanan & Aksesibilitas Global',
      subtitle: 'Ketersediaan unit diagnostik holografis 24/7 serta cakupan layanan penerjemahan pasien internasional.',
      colDept: 'Unit Spesialis',
      colLead: 'Dokter Jaga',
      colHours: 'Jam Operasional',
      colLanguages: 'Dukungan Bahasa',
      colAccess: 'Aksesibilitas',
      rows: [
        { dept: 'Unit Triase & Gawat Darurat AI', lead: 'Charles Carrington ( bane.89 )', hours: '00:00 – 24:00 (24/7)', languages: 'ID · EN · JA · AR · ES · FR', access: 'Haptik + Gestur Bebas Sentuh' },
        { dept: 'Kardiologi & Hologram Toraks', lead: 'Justine Arthemis ( helznur )', hours: '07:00 – 22:00 UTC+7', languages: 'EN · ID · FR · ES', access: 'Pemindaian 3D Real-Time' },
        { dept: 'Neurologi & Pemetaan Serebral', lead: 'Alvaro Arthemis ( rumere2705 )', hours: '08:00 – 21:00 UTC+7', languages: 'JA · EN · ID', access: 'Navigasi Gestur Kamera' },
        { dept: 'Pusat Aksesibilitas Pasien Global', lead: 'Oliver_Theodore ( asep_ganz )', hours: '00:00 – 24:00 (24/7)', languages: 'AR · EN · ID · ES · FR · JA', access: 'RTL & Terjemahan AI Instan' },
      ],
    },
    urgency: {
      ROUTINE: 'RUTIN',
      PRIORITY: 'PRIORITAS',
      URGENT: 'MENDESAK',
      CRITICAL: 'KRITIS',
    },
    footer: {
      copyright: 'Futuristic Medical Department · Sistem Diagnostik Holografis & Rekam Medis Terpadu',
      accessibilityNote: 'Mendukung Navigasi Gestur, Umpan Balik Haptik, dan 6 Bahasa Global',
    },
  },
  en: {
    dir: 'ltr',
    langName: 'English',
    shortCode: 'EN',
    brandName: 'Futuristic Medical',
    nav: {
      home: 'Home',
      hologram: 'Hologram & AI',
      records: 'Medical Records',
      members: 'Member Roster',
      info: 'News & Careers',
      rules: 'Rules',
      protocols: 'Clinical Protocols',
      schedule: 'Service Schedule',
      ctaScan: 'AI Scan',
    },
    hero: {
      title: 'FUTURISTIC MEDICAL DEPARTMENT',
      tagline: 'Where Precision Medicine Meets Vision, and Every Life Begins.',
      mission:
        'Building Futuristic Medical Department is not only about care today, but pioneering holographic AI diagnostics and accessible global patient records for tomorrow.',
      launchHologram: 'Launch Hologram AI Console',
      openRecords: 'Live Medical Records',
      viewMembers: 'Member Roster & Ranks',
    },
    portal: {
      heading: 'Medical Service Portal',
      subheading: 'Unified gateway for Gemini AI diagnostics, interactive 3D holographic anatomy, member command roster, and real-time EHR sync.',
      cards: [
        {
          id: 'hologram',
          title: 'Hologram & AI Diagnostics',
          desc: 'Interactive 3D anatomical scanner powered by AI clinical reasoning and spatial gesture control.',
          action: 'Open Scanner',
        },
        {
          id: 'records',
          title: 'Real-Time Medical Records',
          desc: 'Live synchronized patient vitals telemetry and diagnostic logs streamed across stations.',
          action: 'View Records',
        },
        {
          id: 'members',
          title: 'Member Structure & Ranks',
          desc: 'Complete directory of EMS paramedics, AI diagnostic officers, and medical command ranks.',
          action: 'View Roster',
        },
        {
          id: 'protocols',
          title: 'Clinical Procedures & Schedule',
          desc: 'Medical command hierarchy, AI triage protocols, and 24/7 global specialist availability.',
          action: 'Read Protocols',
        },
      ],
    },
    toolbar: {
      languageLabel: 'Patient Language',
      hapticLabel: 'Haptic Feedback',
      hapticFull: 'Haptic + Tactile',
      hapticVibrate: 'Vibrate Only',
      hapticSilent: 'Muted',
      gestureCameraLabel: 'Camera Gestures',
      gestureCameraOn: 'Camera Gesture Active',
      gestureCameraOff: 'Enable Camera Gestures',
      syncLive: 'Real-Time Sync Connected',
      syncReconnecting: 'Reconnecting...',
      lastGesture: 'Gesture',
      supervisorPortal: 'Supervisor Portal',
    },
    hologram: {
      sectionTitle: 'Interactive Hologram & AI Diagnostic Suite',
      sectionSubtitle: 'Rotate the 3D anatomical hologram with touch, pointer, keyboard, or webcam hand gestures to run AI-assisted clinical diagnostics.',
      patientLabel: 'Active Patient',
      organLabel: 'Target Organ System',
      symptomsLabel: 'Presenting Symptoms & History',
      symptomsPlaceholder: 'e.g. Substernal chest tightness radiating to left arm for 2 hours, mild dyspnea...',
      clinicalNotesLabel: 'Supplementary Clinical Notes',
      runAiDiagnosis: 'Run AI Diagnosis',
      analyzing: 'Analyzing Biometrics & Hologram...',
      resetView: 'Reset View',
      autoRotate: 'Auto-Rotate',
      scanLayer: 'Scan Depth',
      gestureGuideTitle: 'Gesture Navigation Ready',
      gestureGuideText: 'Swipe Left/Right on hologram to switch organs · Pinch/Scroll to zoom · Tap organ nodes · Arrow keys.',
      cameraGuide: 'Wave your hand left/right in front of the camera to switch organs, or hold steady center to trigger an AI scan.',
      vitalsTitle: 'Real-Time Biometric Telemetry',
      heartRate: 'Heart Rate',
      bloodPressure: 'Blood Pressure',
      spo2: 'Oxygen Sat (SpO₂)',
      temperature: 'Core Temp',
      respiratory: 'Resp. Rate',
      neuralWave: 'Neural Coherence',
      diagnosisOutputTitle: 'AI Clinical Assessment & Sync',
      noDiagnosisYet: 'Select an organ node on the 3D hologram and enter symptoms to generate an AI-assisted diagnostic report.',
      confidence: 'Model Confidence',
      differentials: 'Differential Diagnoses',
      recommendedActions: 'Recommended Clinical Actions',
      hologramMetrics: 'Hologram Focus Metrics',
      patientSummary: 'Patient-Friendly Summary',
      syncedBadge: 'Synced to Medical Record',
      errorTitle: 'AI Diagnostic Error',
      organs: {
        brain: { name: 'Head, Brain & Neural Cortex', code: 'NEURO-01', focusDesc: 'Cranium mapping, neural wave coherence, and cerebral perfusion.' },
        sensory: { name: 'Face, Eyes, ENT & Neck', code: 'SENSORY-02', focusDesc: 'Facial structures, ocular nerves, ear-nose-throat, and cervical neck.' },
        heart: { name: 'Cardiovascular & Heart', code: 'CARDIO-03', focusDesc: 'Myocardial rhythm, valve dynamics, and arterial pressure profiling.' },
        lungs: { name: 'Pulmonary & Respiratory', code: 'PULMO-04', focusDesc: 'Alveolar ventilation, oxygen diffusion index, and thoracic airways.' },
        liver: { name: 'Hepatic, Gastric & Abdomen', code: 'ABDOMEN-05', focusDesc: 'Liver enzymes, gastrointestinal tract, stomach, and portal perfusion.' },
        spine: { name: 'Spine & Dorsal Column', code: 'SPINAL-06', focusDesc: 'Vertebral alignment, intervertebral discs, and spinal nerve tracts.' },
        pelvis: { name: 'Pelvis, Kidneys & Hips', code: 'PELVIC-07', focusDesc: 'Pelvic cavity, renal filtration, lower urinary tract, and hip joints.' },
        arms: { name: 'Shoulders, Arms & Hands', code: 'UPPER-08', focusDesc: 'Shoulder joints, elbows, wrists, radial perfusion, and upper limbs.' },
        legs: { name: 'Thighs, Knees & Upper Legs', code: 'FEMUR-09', focusDesc: 'Femoral bone integrity, knee ligaments, quadriceps, and limb circulation.' },
        feet: { name: 'Calves, Ankles & Feet', code: 'PEDAL-10', focusDesc: 'Lower shins, Achilles tendon, ankle joints, arches, and pedal extremities.' },
      },
    },
    records: {
      title: 'Real-Time Synchronized Medical Records',
      subtitle: 'Every AI holographic diagnosis and biometric update broadcasts instantaneously across clinical terminals.',
      admitPatient: 'Admit New Patient',
      admitFormTitle: 'New Patient Record Registration',
      fullName: 'Patient Full Name',
      age: 'Age',
      gender: 'Gender',
      bloodType: 'Blood Type',
      ward: 'Department / Ward',
      allergies: 'Allergies (comma separated)',
      initialNotes: 'Initial Clinical Notes',
      savePatient: 'Save & Sync Record',
      cancel: 'Cancel',
      translateNotes: 'Translate Notes to Active Language',
      translating: 'Translating via AI...',
      updateVitals: 'Log Fresh Vital Check',
      syncNow: 'Sync Now',
      diagnosticHistory: 'Synced AI Diagnostic Timeline',
      noHistory: 'No AI diagnoses logged yet for this patient.',
      mrn: 'Medical Record No.',
      attending: 'Attending Physician',
      lastSynced: 'Last Synced',
    },
    members: {
      title: 'Department Member Structure & Ranks',
      subtitle: 'Official Futuristic Medical Department & EMS Paramedic personnel directory showing names, ranks, divisions, and specialties.',
      addMember: 'Add Member',
      addFormTitle: 'Register Department Personnel & Rank',
      colName: 'Member Name',
      colRank: 'Rank / Position',
      tierLabel: 'Command Tier',
      colDivision: 'Division',
      colSpecialty: 'Clinical Specialty',
      saveMember: 'Save Member',
      filterAll: 'All Personnel',
      filterCommand: 'Command Leadership',
      filterSpecialist: 'AI Specialists',
      filterParamedic: 'EMS Paramedics',
      searchPlaceholder: 'Search name, rank, or badge ID...',
    },
    protocols: {
      title: 'Clinical Procedures & Department Structure',
      subtitle: 'Command hierarchy of Futuristic Medical Department and standardized holographic AI clinical workflows.',
      hierarchyTitle: 'Medical Command Structure',
      hierarchy: [
        { role: 'Chief Medical Commander', desc: 'Head of Futuristic Medical Department and final authority on clinical safety and policy.', level: 0 },
        { role: 'Deputy of Holographic & AI Systems', desc: 'Oversees AI diagnostic calibration, holographic imaging fidelity, and EHR synchronization.', level: 1 },
        { role: 'Division Heads (Neuro, Cardio, Genomic, Bio-Security)', desc: 'Monitors specialist clinical divisions under strict patient safety protocols.', level: 2 },
        { role: 'Attending AI-Assisted Specialists', desc: 'Conducts patient examinations via 3D holograms and validates AI differential findings.', level: 3 },
        { role: 'EMS Paramedic & Global Access Staff', desc: 'Manages triage intake, multilingual patient care, and daily medical record audits.', level: 4 },
      ],
      proceduresTitle: 'Standard Operating Procedures',
      leftProtocolTitle: 'Hologram AI Diagnostic Protocol',
      leftProtocolSteps: [
        '1. Confirm patient MRN identity and active telemetry feed in Real-Time Medical Records.',
        '2. Engage the 3D hologram scanner and focus on the target organ via touch or hand gesture.',
        '3. Record presenting symptoms in the patient’s preferred language and run AI analysis.',
        '4. Attending specialist reviews differential probabilities and urgency before confirmation.',
      ],
      rightProtocolTitle: 'Real-Time Sync & Global Care Protocol',
      rightProtocolSteps: [
        '1. Finalized AI findings automatically stream and append to the centralized patient record.',
        '2. Patient-friendly explanations localize automatically into the patient’s native language.',
        '3. Tactile haptic pulses confirm every triage status change and database synchronization.',
        '4. All clinical revisions carry precision timestamps for seamless shift handovers.',
      ],
    },
    schedule: {
      title: 'Service Schedule & Global Accessibility',
      subtitle: '24/7 availability of holographic diagnostic suites and multilingual patient support specialists.',
      colDept: 'Specialist Unit',
      colLead: 'Duty Lead',
      colHours: 'Operating Hours',
      colLanguages: 'Supported Languages',
      colAccess: 'Accessibility Mode',
      rows: [
        { dept: 'AI Triage & Emergency Unit', lead: 'Charles Carrington ( bane.89 )', hours: '00:00 – 24:00 (24/7)', languages: 'ID · EN · JA · AR · ES · FR', access: 'Touchless Gesture + Haptic' },
        { dept: 'Cardiology & Thoracic Holography', lead: 'Justine Arthemis ( helznur )', hours: '07:00 – 22:00 UTC+7', languages: 'EN · ID · FR · ES', access: 'Real-Time 3D Mapping' },
        { dept: 'Neurology & Cerebral Telemetry', lead: 'Alvaro Arthemis ( rumere2705 )', hours: '08:00 – 21:00 UTC+7', languages: 'JA · EN · ID', access: 'Webcam Hand Navigation' },
        { dept: 'Global Patient Accessibility Hub', lead: 'Oliver_Theodore ( asep_ganz )', hours: '00:00 – 24:00 (24/7)', languages: 'AR · EN · ID · ES · FR · JA', access: 'RTL & Instant AI Translation' },
      ],
    },
    urgency: {
      ROUTINE: 'ROUTINE',
      PRIORITY: 'PRIORITY',
      URGENT: 'URGENT',
      CRITICAL: 'CRITICAL',
    },
    footer: {
      copyright: 'Futuristic Medical Department · Holographic AI Diagnostics & Synchronized EHR',
      accessibilityNote: 'Gesture Navigation, Tactile Haptics & 6 Global Languages Enabled',
    },
  },
  ja: {
    dir: 'ltr',
    langName: '日本語',
    shortCode: 'JA',
    brandName: 'Futuristic Medical',
    nav: {
      home: 'ホーム',
      hologram: 'ホログラム & AI',
      records: '電子カルテ',
      members: '職員構成',
      info: 'ニュース・採用',
      rules: 'Rules',
      protocols: '臨床プロトコル',
      schedule: '診療スケジュール',
      ctaScan: 'AIスキャン',
    },
    hero: {
      title: 'FUTURISTIC MEDICAL DEPARTMENT',
      tagline: '精密医療と未来のビジョンが出会い、すべての命がここから始まる。',
      mission:
        'Futuristic Medical Departmentは、ホログラフィックAI診断と多言語リアルタイム医療記録を通じて、世界中の患者に精密な医療を届けます。',
      launchHologram: 'ホログラムAIコンソールを起動',
      openRecords: 'リアルタイム電子カルテ',
      viewMembers: '職員・階級一覧',
    },
    portal: {
      heading: '医療サービスポータル',
      subheading: 'AI診断システム、3Dホログラム解剖スキャナ、職員階級名簿、リアルタイムカルテ同期への統合アクセス。',
      cards: [
        { id: 'hologram', title: 'ホログラム & AI診断', desc: 'ジェスチャー操作対応の3D解剖ホログラムとAI臨床推論エンジン。', action: 'スキャナを開く' },
        { id: 'records', title: 'リアルタイム電子カルテ', desc: 'バイタルテレメトリと診断履歴を全端末へ即時同期。', action: 'カルテを見る' },
        { id: 'members', title: '職員構成・階級名簿', desc: 'EMS救急救命士・AI診断専門医・統括指揮官の氏名と階級一覧。', action: '名簿を見る' },
        { id: 'protocols', title: '臨床手順と診療予定', desc: '医療統括体制、AIトリアージ基準、および24時間稼働体制。', action: '手順を読む' },
      ],
    },
    toolbar: {
      languageLabel: '患者言語',
      hapticLabel: '触覚フィードバック',
      hapticFull: '振動 + 触覚音',
      hapticVibrate: '振動のみ',
      hapticSilent: 'ミュート',
      gestureCameraLabel: 'カメラジェスチャー',
      gestureCameraOn: 'ジェスチャーカメラ稼働中',
      gestureCameraOff: 'カメラジェスチャーを有効化',
      syncLive: 'リアルタイム同期接続中',
      syncReconnecting: '再接続中...',
      lastGesture: 'ジェスチャー',
      supervisorPortal: '管理者ポータル',
    },
    hologram: {
      sectionTitle: 'インタラクティブ・ホログラム & AI診断スイート',
      sectionSubtitle: 'タッチ、マウス、キーボード、またはカメラの手振りジェスチャーで3Dホログラムを操作し、AI診断を実行します。',
      patientLabel: '対象患者',
      organLabel: '対象臓器システム',
      symptomsLabel: '主訴・臨床症状',
      symptomsPlaceholder: '例：2時間前から左腕に放散する胸部圧迫感、軽度の呼吸困難...',
      clinicalNotesLabel: '追加の臨床所見',
      runAiDiagnosis: 'AI診断を実行',
      analyzing: '生体データとホログラムを解析中...',
      resetView: '視点リセット',
      autoRotate: '自動回転',
      scanLayer: 'スキャン深度',
      gestureGuideTitle: 'ジェスチャーナビゲーション有効',
      gestureGuideText: '左右スワイプで臓器切替 · ピンチ/スクロールで拡大 · 臓器ノードをタップ · 矢印キー対応。',
      cameraGuide: 'カメラの前で手を左右に振ると臓器が切り替わり、中央で静止するとAIスキャンを開始します。',
      vitalsTitle: 'リアルタイム生体テレメトリ',
      heartRate: '心拍数',
      bloodPressure: '血圧',
      spo2: '酸素飽和度',
      temperature: '深部体温',
      respiratory: '呼吸数',
      neuralWave: '神経コヒーレンス',
      diagnosisOutputTitle: 'AI臨床評価 & 同期ログ',
      noDiagnosisYet: '3Dホログラム上の臓器を選択し、症状を入力してAI臨床診断を生成してください。',
      confidence: 'モデル信頼度',
      differentials: '鑑別診断',
      recommendedActions: '推奨プロトコルと検査',
      hologramMetrics: 'ホログラム焦点指標',
      patientSummary: '患者向け分かりやすい説明',
      syncedBadge: '電子カルテ同期済み',
      errorTitle: 'AI診断エラー',
      organs: {
        brain: { name: '頭部・大脳・中枢神経', code: 'NEURO-01', focusDesc: '頭蓋マッピング、神経波コヒーレンス、脳血流の解析。' },
        sensory: { name: '顔面・眼科・耳鼻咽喉・頸部', code: 'SENSORY-02', focusDesc: '顔面組織、視覚神経、耳鼻咽喉、頸椎・首回りの検査。' },
        heart: { name: '循環器・心臓系', code: 'CARDIO-03', focusDesc: '心筋リズム、弁膜動態、動脈圧プロファイリング。' },
        lungs: { name: '呼吸器・肺系', code: 'PULMO-04', focusDesc: '肺胞換気量、酸素拡散指数、胸部気管支クリアランス。' },
        liver: { name: '肝臓・胃腸・腹部', code: 'ABDOMEN-05', focusDesc: '肝代謝酵素、消化管・胃部、門脈血流のテレメトリ。' },
        spine: { name: '脊椎・背部神経系', code: 'SPINAL-06', focusDesc: '椎骨アライメント、椎間板の健全性、脊髄神経路。' },
        pelvis: { name: '骨盤・腎臓・股関節', code: 'PELVIC-07', focusDesc: '骨盤腔、腎濾過機能、尿路、股関節の安定性評価。' },
        arms: { name: '肩・上腕・肘・手指', code: 'UPPER-08', focusDesc: '肩関節、肘、手首、上肢の神経伝達と末梢血流。' },
        legs: { name: '大腿部・膝関節・上脚', code: 'FEMUR-09', focusDesc: '大腿骨強度、膝靱帯、大腿四頭筋と下肢動脈循環。' },
        feet: { name: '下腿・足首・足先', code: 'PEDAL-10', focusDesc: 'ふくらはぎ、アキレス腱、足関節、足底・足指の精密検査。' },
      },
    },
    records: {
      title: 'リアルタイム統合電子カルテ',
      subtitle: 'AIホログラム診断とバイタル更新はすべての臨床端末へ即時ブロードキャストされます。',
      admitPatient: '新規患者登録',
      admitFormTitle: '新規電子カルテ登録',
      fullName: '患者氏名',
      age: '年齢',
      gender: '性別',
      bloodType: '血液型',
      ward: '診療科・病棟',
      allergies: 'アレルギー（カンマ区切り）',
      initialNotes: '初期臨床メモ',
      savePatient: '保存して同期',
      cancel: 'キャンセル',
      translateNotes: '選択言語に翻訳',
      translating: 'AI翻訳中...',
      updateVitals: '新規バイタル測定を記録',
      syncNow: '今すぐ同期',
      diagnosticHistory: '同期済みAI診断履歴',
      noHistory: 'この患者のAI診断履歴はまだありません。',
      mrn: 'カルテ番号',
      attending: '担当医師',
      lastSynced: '最終同期',
    },
    members: {
      title: '部門職員構成 & 階級名簿',
      subtitle: 'Futuristic Medical Department・EMS救急救命部門の職員氏名、階級、所属部門、専門分野の一覧。',
      addMember: '職員を追加',
      addFormTitle: '新規職員・階級登録',
      colName: '氏名',
      colRank: '階級・役職',
      tierLabel: '指揮区分',
      colDivision: '所属部門',
      colSpecialty: '専門分野',
      saveMember: '職員を保存',
      filterAll: '全職員',
      filterCommand: '指揮・統括',
      filterSpecialist: 'AI専門医',
      filterParamedic: 'EMS救急救命士',
      searchPlaceholder: '氏名・階級・IDで検索...',
    },
    protocols: {
      title: '臨床手順と部門組織構造',
      subtitle: 'Futuristic Medical Departmentの医療指揮系統およびAI支援診療プロトコル。',
      hierarchyTitle: '医療部門組織図',
      hierarchy: [
        { role: 'Chief Medical Commander', desc: '医療部門最高責任者。臨床安全性および医療方針の最終決定権者。', level: 0 },
        { role: 'Deputy of Holographic & AI Systems', desc: 'AI診断精度、ホログラムスキャナ校正、電子カルテ同期基盤を統括。', level: 1 },
        { role: 'Division Heads (Neuro, Cardio, Genomic, Bio-Security)', desc: '各専門診療部門の安全基準およびプロトコル遵守を監督。', level: 2 },
        { role: 'Attending AI-Assisted Specialists', desc: '3Dホログラムを用いて診察を行い、AI鑑別診断を検証。', level: 3 },
        { role: 'EMS Paramedic & Global Access Staff', desc: '迅速トリアージ、多言語患者支援、日々の記録同期を担当。', level: 4 },
      ],
      proceduresTitle: '標準作業手順書',
      leftProtocolTitle: 'ホログラムAI診断プロトコル',
      leftProtocolSteps: [
        '1. リアルタイム電子カルテで患者IDと生体テレメトリを確認します。',
        '2. 3Dホログラムを起動し、ジェスチャーまたはタッチで対象臓器を選択します。',
        '3. 患者の母国語で症状を入力し、AI臨床解析を実行します。',
        '4. 担当医が鑑別確率と緊急度を確認し、治療方針を確定します。',
      ],
      rightProtocolTitle: 'リアルタイム同期 & グローバル対応',
      rightProtocolSteps: [
        '1. 確定したAI診断結果は自動的にサーバーへリアルタイム同期されます。',
        '2. 患者向け説明文は選択された言語へ即座にローカライズされます。',
        '3. ハプティクス振動によりトリアージ変更や保存操作を確実に通知します。',
        '4. すべての臨床記録に正確なタイムスタンプが付与されます。',
      ],
    },
    schedule: {
      title: '診療スケジュール & 多言語アクセシビリティ',
      subtitle: '24時間稼働のホログラフィック診断ユニットおよび多言語患者サポート体制。',
      colDept: '専門ユニット',
      colLead: '担当責任医',
      colHours: '稼働時間',
      colLanguages: '対応言語',
      colAccess: 'アクセシビリティ',
      rows: [
        { dept: 'AIトリアージ・救急ユニット', lead: 'Charles Carrington ( bane.89 )', hours: '00:00 – 24:00 (24/7)', languages: 'ID · EN · JA · AR · ES · FR', access: '非接触ジェスチャー + 触覚' },
        { dept: '循環器・胸部ホログラフィ', lead: 'Justine Arthemis ( helznur )', hours: '07:00 – 22:00 UTC+7', languages: 'EN · ID · FR · ES', access: 'リアルタイム3Dマッピング' },
        { dept: '神経内科・脳テレメトリ', lead: 'Alvaro Arthemis ( rumere2705 )', hours: '08:00 – 21:00 UTC+7', languages: 'JA · EN · ID', access: 'カメラ手振り操作' },
        { dept: '国際患者アクセシビリティハブ', lead: 'Oliver_Theodore ( asep_ganz )', hours: '00:00 – 24:00 (24/7)', languages: 'AR · EN · ID · ES · FR · JA', access: 'RTL & 即時AI翻訳' },
      ],
    },
    urgency: {
      ROUTINE: '通常',
      PRIORITY: '優先',
      URGENT: '緊急',
      CRITICAL: '重篤',
    },
    footer: {
      copyright: 'Futuristic Medical Department · ホログラフィックAI診断 & 統合電子カルテ',
      accessibilityNote: 'ジェスチャー操作・触覚フィードバック・6言語グローバル対応',
    },
  },
  ar: {
    dir: 'rtl',
    langName: 'العربية',
    shortCode: 'AR',
    brandName: 'Futuristic Medical',
    nav: {
      home: 'الرئيسية',
      hologram: 'الهولوغرام والذكاء',
      records: 'السجلات الطبية',
      members: 'هيكل الأعضاء',
      info: 'الأخبار والتوظيف',
      rules: 'القواعد',
      protocols: 'البروتوكولات السريرية',
      schedule: 'جدول الخدمات',
      ctaScan: 'فحص ذكي',
    },
    hero: {
      title: 'FUTURISTIC MEDICAL DEPARTMENT',
      tagline: 'حيث يلتقي الطب الدقيق بالرؤية المستقبلية، وتبدأ كل حياة.',
      mission:
        'إن بناء قسم الطب المستقبلي لا يقتصر على الرعاية الحالية فحسب، بل يبتكر تشخيصاً هولوغرافياً بالذكاء الاصطناعي وسجلات طبية عالمية متزامنة.',
      launchHologram: 'فتح منصة الهولوغرام والذكاء الاصطناعي',
      openRecords: 'السجلات الطبية المباشرة',
      viewMembers: 'هيكل الأعضاء والرتب',
    },
    portal: {
      heading: 'بوابة الخدمات الطبية',
      subheading: 'وصول موحد لتشخيص المرضى بالذكاء الاصطناعي، المسح ثلاثي الأبعاد، قائمة الأعضاء والرتب، والمزامنة الفورية.',
      cards: [
        { id: 'hologram', title: 'الهولوغرام والتشخيص الذكي', desc: 'ماسح تشريحي ثلاثي الأبعاد تفاعلي مدعوم بالتحليل الطبي بالذكاء الاصطناعي والإيماءات.', action: 'فتح الماسح' },
        { id: 'records', title: 'السجلات الطبية المباشرة', desc: 'مزامنة فورية للعلامات الحيوية وسجلات التشخيص عبر جميع المحطات الطبية.', action: 'عرض السجلات' },
        { id: 'members', title: 'هيكل الأعضاء والرتب', desc: 'قائمة كاملة بأعضاء الطاقم الطبي ومسعفي الطوارئ والرتب القيادية.', action: 'عرض الأعضاء' },
        { id: 'protocols', title: 'الإجراءات وجدول الخدمات', desc: 'الهيكل القيادي وبروتوكولات الفرز الذكي وساعات العمل العالمية.', action: 'قراءة البروتوكولات' },
      ],
    },
    toolbar: {
      languageLabel: 'لغة المريض',
      hapticLabel: 'الاستجابة اللمسية',
      hapticFull: 'لمسي + صوتي',
      hapticVibrate: 'اهتزاز فقط',
      hapticSilent: 'صامت',
      gestureCameraLabel: 'إيماءات الكاميرا',
      gestureCameraOn: 'كاميرا الإيماءات نشطة',
      gestureCameraOff: 'تفعيل إيماءات الكاميرا',
      syncLive: 'المزامنة الفورية متصلة',
      syncReconnecting: 'إعادة الاتصال...',
      lastGesture: 'إيماءة',
      supervisorPortal: 'بوابة المشرف',
    },
    hologram: {
      sectionTitle: 'منصة الهولوغرام التفاعلي والتشخيص بالذكاء الاصطناعي',
      sectionSubtitle: 'قم بتدوير النموذج التشريحي ثلاثي الأبعاد عبر اللمس أو الفأرة أو لوحة المفاتيح أو إيماءات اليد بالكاميرا.',
      patientLabel: 'المريض النشط',
      organLabel: 'العضو المستهدف',
      symptomsLabel: 'الأعراض والتاريخ السريري',
      symptomsPlaceholder: 'مثال: ألم في الصدر يمتد إلى الذراع اليسرى منذ ساعتين مع ضيق تنفس خفيف...',
      clinicalNotesLabel: 'ملاحظات سريرية إضافية',
      runAiDiagnosis: 'تشغيل التشخيص الذكي',
      analyzing: 'جارٍ تحليل البيانات الحيوية والهولوغرام...',
      resetView: 'إعادة ضبط العرض',
      autoRotate: 'دوران تلقائي',
      scanLayer: 'عمق المسح',
      gestureGuideTitle: 'الملاحة بالإيماءات مفعّلة',
      gestureGuideText: 'اسحب يميناً/يساراً لتبديل الأعضاء · قرّب للتكبير · اضغط على عقد الأعضاء · مفاتيح الأسهم.',
      cameraGuide: 'لوّح بيدك يميناً أو يساراً أمام الكاميرا لتبديل الأعضاء، أو ثبّت يدك في المنتصف لبدء الفحص.',
      vitalsTitle: 'القياسات الحيوية المباشرة',
      heartRate: 'معدل النبض',
      bloodPressure: 'ضغط الدم',
      spo2: 'تشبع الأكسجين',
      temperature: 'الحرارة',
      respiratory: 'معدل التنفس',
      neuralWave: 'التماسك العصبي',
      diagnosisOutputTitle: 'نتائج التقييم الذكي والمزامنة',
      noDiagnosisYet: 'اختر عضواً على الهولوغرام ثلاثي الأبعاد وأدخل الأعراض لإنشاء تقرير تشخيصي بالذكاء الاصطناعي.',
      confidence: 'ثقة النموذج',
      differentials: 'التشخيصات التفريقية',
      recommendedActions: 'الإجراءات السريرية الموصى بها',
      hologramMetrics: 'مقاييس تركيز الهولوغرام',
      patientSummary: 'ملخص مبسط للمريض',
      syncedBadge: 'تمت المزامنة مع السجل الطبي',
      errorTitle: 'تعذر إجراء التشخيص الذكي',
      organs: {
        brain: { name: 'الرأس والدماغ والأعصاب', code: 'NEURO-01', focusDesc: 'تخطيط القشرة الدماغية والموجات العصبية وتروية الدماغ.' },
        sensory: { name: 'الوجه والعيون والأنف والحنجرة', code: 'SENSORY-02', focusDesc: 'فحص عضلات الوجه والأعصاب البصرية والحنجرة والرقبة.' },
        heart: { name: 'القلب والأوعية الدموية', code: 'CARDIO-03', focusDesc: 'نظم عضلة القلب وحركة الصمامات وضغط الشرايين.' },
        lungs: { name: 'الرئتان والجهاز التنفسي', code: 'PULMO-04', focusDesc: 'التهوية السنخية ومؤشر انتشار الأكسجين والممرات الهوائية.' },
        liver: { name: 'الكبد والمعدة والبطن', code: 'ABDOMEN-05', focusDesc: 'الإنزيمات الاستقلابية والجهاز الهضمي والتروية البابية.' },
        spine: { name: 'العمود الفقري والأعصاب الشوكية', code: 'SPINAL-06', focusDesc: 'استقامة الفقرات وسلامة الأقراص الفقرية والأعصاب الشوكية.' },
        pelvis: { name: 'الحوض والكلى والورك', code: 'PELVIC-07', focusDesc: 'تجويف الحوض ووظائف الكلى والمسالك البولية ومفصل الورك.' },
        arms: { name: 'الكتفان والذراعان واليدان', code: 'UPPER-08', focusDesc: 'مفاصل الكتف والمرفق والمعصم وتروية الأطراف العلوية.' },
        legs: { name: 'الفخذان والركبتان', code: 'FEMUR-09', focusDesc: 'سلامة عظم الفخذ وأربطة الركبة والدورة الدموية السفلية.' },
        feet: { name: 'الساقان والكاحلان والقدمان', code: 'PEDAL-10', focusDesc: 'عضلات الساق ووتر العرقوب ومفصل الكاحل وأصابع القدم.' },
      },
    },
    records: {
      title: 'السجلات الطبية المتزامنة لحظياً',
      subtitle: 'تتم مزامنة كل تشخيص هولوغرافي ذكي وتحديث للعلامات الحيوية فوراً عبر المحطات الطبية.',
      admitPatient: 'تسجيل مريض جديد',
      admitFormTitle: 'تسجيل سجل طبي جديد',
      fullName: 'الاسم الكامل للمريض',
      age: 'العمر',
      gender: 'الجنس',
      bloodType: 'فصيلة الدم',
      ward: 'القسم / الجناح',
      allergies: 'الحساسية (مفصولة بفاصلة)',
      initialNotes: 'الملاحظات السريرية الأولية',
      savePatient: 'حفظ ومزامنة',
      cancel: 'إلغاء',
      translateNotes: 'ترجمة الملاحظات للغة النشطة',
      translating: 'جارٍ الترجمة بالذكاء الاصطناعي...',
      updateVitals: 'تسجيل فحص حيوي جديد',
      syncNow: 'مزامنة الآن',
      diagnosticHistory: 'سجل التشخيصات الذكية المتزامنة',
      noHistory: 'لا توجد تشخيصات ذكية مسجلة لهذا المريض بعد.',
      mrn: 'رقم السجل الطبي',
      attending: 'الطبيب المعالج',
      lastSynced: 'آخر مزامنة',
    },
    members: {
      title: 'هيكل الأعضاء والرتب الطبية',
      subtitle: 'الدليل الرسمي لأفراد القسم الطبي المستقبلي وطاقم الإسعاف مع الأسماء والرتب والأقسام.',
      addMember: 'إضافة عضو',
      addFormTitle: 'تسجيل عضو ورتبة جديدة',
      colName: 'اسم العضو',
      colRank: 'الرتبة / المنصب',
      tierLabel: 'مستوى القيادة',
      colDivision: 'القسم',
      colSpecialty: 'التخصص السريري',
      saveMember: 'حفظ العضو',
      filterAll: 'جميع الأعضاء',
      filterCommand: 'القيادة العليا',
      filterSpecialist: 'أخصائيو الذكاء',
      filterParamedic: 'مسعفو الطوارئ',
      searchPlaceholder: 'ابحث بالاسم أو الرتبة أو الرقم...',
    },
    protocols: {
      title: 'الإجراءات السريرية وهيكل الإدارة',
      subtitle: 'الهيكل القيادي لإدارة Futuristic Medical ومعايير التشغيل للتشخيص الهولوغرافي الذكي.',
      hierarchyTitle: 'هيكل القيادة الطبية',
      hierarchy: [
        { role: 'Chief Medical Commander', desc: 'القائد الطبي العام وصاحب القرار الأعلى لسلامة المرضى والسياسات الصحية.', level: 0 },
        { role: 'Deputy of Holographic & AI Systems', desc: 'يشرف على معايرة الذكاء الاصطناعي ودقة الهولوغرام ومزامنة السجلات.', level: 1 },
        { role: 'Division Heads (Neuro, Cardio, Genomic, Bio-Security)', desc: 'مراقبة أداء الأقسام التخصصية وفق معايير السلامة الصارمة.', level: 2 },
        { role: 'Attending AI-Assisted Specialists', desc: 'إجراء الفحوصات عبر الهولوغرام ثلاثي الأبعاد والتحقق من توصيات الذكاء الاصطناعي.', level: 3 },
        { role: 'EMS Paramedic & Global Access Staff', desc: 'إدارة الفرز الطبي والترجمة متعددة اللغات وتحديث السجلات اليومية.', level: 4 },
      ],
      proceduresTitle: 'إجراءات التشغيل القياسية',
      leftProtocolTitle: 'بروتوكول التشخيص الهولوغرافي',
      leftProtocolSteps: [
        '1. التحقق من هوية المريض ورقم السجل الطبي في نظام السجلات المباشرة.',
        '2. تفعيل ماسح الهولوغرام ثلاثي الأبعاد وتحديد العضو بالإيماءات أو اللمس.',
        '3. إدخال الأعراض بلغة المريض الأم وتشغيل التحليل السريري الذكي.',
        '4. مراجعة الطبيب المختص لاحتمالات التشخيص قبل الاعتماد النهائي.',
      ],
      rightProtocolTitle: 'بروتوكول المزامنة والرعاية العالمية',
      rightProtocolSteps: [
        '1. يتم حفظ التشخيص المعتمد وبثه لحظياً إلى جميع محطات المستشفى.',
        '2. تتوفر الشروحات المبسطة للمريض بلغته المفضلة فوراً.',
        '3. تؤكد النبضات اللمسية كل تغيير في حالة الفرز وحفظ البيانات.',
        '4. توثق جميع التعديلات السريرية بطوابع زمنية دقيقة.',
      ],
    },
    schedule: {
      title: 'جدول الخدمات وإتاحة الوصول العالمي',
      subtitle: 'توفر وحدات التشخيص الهولوغرافي على مدار الساعة مع دعم لغوي شامل.',
      colDept: 'الوحدة التخصصية',
      colLead: 'الطبيب المناوب',
      colHours: 'ساعات العمل',
      colLanguages: 'اللغات المدعومة',
      colAccess: 'وضع الإتاحة',
      rows: [
        { dept: 'وحدة الفرز والطوارئ الذكية', lead: 'Charles Carrington ( bane.89 )', hours: '00:00 – 24:00 (24/7)', languages: 'ID · EN · JA · AR · ES · FR', access: 'إيماءات بدون لمس + استجابة لمسية' },
        { dept: 'أمراض القلب والهولوغرام الصدري', lead: 'Justine Arthemis ( helznur )', hours: '07:00 – 22:00 UTC+7', languages: 'EN · ID · FR · ES', access: 'تخطيط ثلاثي الأبعاد مباشر' },
        { dept: 'الأعصاب وقياس الدماغ', lead: 'Alvaro Arthemis ( rumere2705 )', hours: '08:00 – 21:00 UTC+7', languages: 'JA · EN · ID', access: 'توجيه بحركة اليد بالكاميرا' },
        { dept: 'مركز إتاحة المرضى العالمي', lead: 'Oliver_Theodore ( asep_ganz )', hours: '00:00 – 24:00 (24/7)', languages: 'AR · EN · ID · ES · FR · JA', access: 'دعم RTL وترجمة ذكية فورية' },
      ],
    },
    urgency: {
      ROUTINE: 'روتيني',
      PRIORITY: 'أولوية',
      URGENT: 'عاجل',
      CRITICAL: 'حرج',
    },
    footer: {
      copyright: 'Futuristic Medical Department · التشخيص الهولوغرافي الذكي والسجلات المتزامنة',
      accessibilityNote: 'يدعم الملاحة بالإيماءات والاستجابة اللمسية و6 لغات عالمية',
    },
  },
  es: {
    dir: 'ltr',
    langName: 'Español',
    shortCode: 'ES',
    brandName: 'Futuristic Medical',
    nav: {
      home: 'Inicio',
      hologram: 'Holograma e IA',
      records: 'Historiales',
      members: 'Personal y Rangos',
      info: 'Noticias y Empleo',
      rules: 'Reglas',
      protocols: 'Protocolos',
      schedule: 'Horarios',
      ctaScan: 'Escáner IA',
    },
    hero: {
      title: 'FUTURISTIC MEDICAL DEPARTMENT',
      tagline: 'Donde la Medicina de Precisión Encuentra la Visión, y Cada Vida Comienza.',
      mission:
        'Construir Futuristic Medical Department no trata solo de la atención actual, sino de liderar el diagnóstico holográfico por IA y la accesibilidad clínica global.',
      launchHologram: 'Abrir Consola Holográfica IA',
      openRecords: 'Historiales en Tiempo Real',
      viewMembers: 'Estructura de Miembros',
    },
    portal: {
      heading: 'Portal de Servicios Médicos',
      subheading: 'Acceso unificado a diagnósticos con IA, anatomía holográfica 3D interactiva, escalafón médico e historiales sincronizados.',
      cards: [
        { id: 'hologram', title: 'Holograma y Diagnóstico IA', desc: 'Escáner anatómico 3D interactivo con razonamiento clínico IA y control gestual.', action: 'Abrir Escáner' },
        { id: 'records', title: 'Historiales en Tiempo Real', desc: 'Signos vitales y registros diagnósticos sincronizados al instante entre estaciones.', action: 'Ver Historiales' },
        { id: 'members', title: 'Estructura de Miembros', desc: 'Directorio oficial de paramédicos EMS, especialistas IA y rangos médicos.', action: 'Ver Miembros' },
        { id: 'protocols', title: 'Procedimientos y Horarios', desc: 'Jerarquía médica, protocolos de triaje IA y disponibilidad 24/7.', action: 'Leer Protocolos' },
      ],
    },
    toolbar: {
      languageLabel: 'Idioma del Paciente',
      hapticLabel: 'Respuesta Háptica',
      hapticFull: 'Háptico + Táctil',
      hapticVibrate: 'Solo Vibración',
      hapticSilent: 'Silencio',
      gestureCameraLabel: 'Gestos por Cámara',
      gestureCameraOn: 'Cámara Gestual Activa',
      gestureCameraOff: 'Activar Gestos por Cámara',
      syncLive: 'Sincronización en Vivo Activa',
      syncReconnecting: 'Reconectando...',
      lastGesture: 'Gesto',
      supervisorPortal: 'Portal de Jefatura',
    },
    hologram: {
      sectionTitle: 'Suite Holográfica Interactiva y Diagnóstico IA',
      sectionSubtitle: 'Rota el holograma anatómico 3D mediante gestos táctiles, ratón, teclado o cámara para ejecutar evaluaciones clínicas con IA.',
      patientLabel: 'Paciente Activo',
      organLabel: 'Sistema Orgánico Objetivo',
      symptomsLabel: 'Síntomas y Antecedentes',
      symptomsPlaceholder: 'Ej.: Opresión torácica irradiada al brazo izquierdo desde hace 2 horas, disnea leve...',
      clinicalNotesLabel: 'Notas Clínicas Adicionales',
      runAiDiagnosis: 'Ejecutar Diagnóstico IA',
      analyzing: 'Analizando Biometría y Holograma...',
      resetView: 'Restablecer Vista',
      autoRotate: 'Rotación Auto',
      scanLayer: 'Capa de Escaneo',
      gestureGuideTitle: 'Navegación Gestual Activa',
      gestureGuideText: 'Desliza Izquierda/Derecha para cambiar órgano · Pellizca/Rueda para zoom · Toca nodos · Flechas.',
      cameraGuide: 'Mueve tu mano a izquierda o derecha frente a la cámara para cambiar de órgano, o mantenla centrada para escanear.',
      vitalsTitle: 'Telemetría Vital en Tiempo Real',
      heartRate: 'Frec. Cardíaca',
      bloodPressure: 'Presión Arterial',
      spo2: 'Saturación O₂',
      temperature: 'Temp. Central',
      respiratory: 'Frec. Resp.',
      neuralWave: 'Coherencia Neural',
      diagnosisOutputTitle: 'Evaluación Clínica IA y Sincronización',
      noDiagnosisYet: 'Selecciona un órgano en el holograma 3D e ingresa los síntomas para generar un informe clínico con IA.',
      confidence: 'Confianza del Modelo',
      differentials: 'Diagnósticos Diferenciales',
      recommendedActions: 'Acciones Clínicas Recomendadas',
      hologramMetrics: 'Métricas de Enfoque Holográfico',
      patientSummary: 'Resumen para el Paciente',
      syncedBadge: 'Sincronizado al Historial',
      errorTitle: 'Error de Diagnóstico IA',
      organs: {
        brain: { name: 'Cabeza, Cerebro y Neural', code: 'NEURO-01', focusDesc: 'Mapeo craneal, coherencia neuronal y perfusión cerebral.' },
        sensory: { name: 'Rostro, Ojos, ORL y Cuello', code: 'SENSORY-02', focusDesc: 'Estructuras faciales, nervio óptico, oído-nariz-garganta y cuello.' },
        heart: { name: 'Sistema Cardiovascular', code: 'CARDIO-03', focusDesc: 'Ritmo miocárdico, dinámica valvular y perfil de presión arterial.' },
        lungs: { name: 'Pulmonar y Respiratorio', code: 'PULMO-04', focusDesc: 'Ventilación alveolar, difusión de oxígeno y flujo bronquial.' },
        liver: { name: 'Hepático, Gástrico y Abdomen', code: 'ABDOMEN-05', focusDesc: 'Telemetría enzimática, tracto digestivo, estómago y perfusión portal.' },
        spine: { name: 'Columna Vertebral y Espinal', code: 'SPINAL-06', focusDesc: 'Alineación vertebral, discos intervertebrales y vías espinales.' },
        pelvis: { name: 'Pelvis, Riñones y Cadera', code: 'PELVIC-07', focusDesc: 'Cavidad pélvica, función renal, vías urinarias y articulación de cadera.' },
        arms: { name: 'Hombros, Brazos y Manos', code: 'UPPER-08', focusDesc: 'Articulación del hombro, codo, muñeca y extremidades superiores.' },
        legs: { name: 'Muslos, Rodillas y Piernas', code: 'FEMUR-09', focusDesc: 'Integridad femoral, ligamentos de rodilla y circulación inferior.' },
        feet: { name: 'Pantorrillas, Tobillos y Pies', code: 'PEDAL-10', focusDesc: 'Tendón de Aquiles, articulación del tobillo, planta y dedos del pie.' },
      },
    },
    records: {
      title: 'Historiales Médicos Sincronizados en Vivo',
      subtitle: 'Cada diagnóstico holográfico IA y actualización biométrica se transmite al instante a todas las terminales.',
      admitPatient: 'Registrar Nuevo Paciente',
      admitFormTitle: 'Registro de Nuevo Historial Clínico',
      fullName: 'Nombre Completo',
      age: 'Edad',
      gender: 'Género',
      bloodType: 'Grupo Sanguíneo',
      ward: 'Unidad / Sala',
      allergies: 'Alergias (separadas por coma)',
      initialNotes: 'Notas Clínicas Iniciales',
      savePatient: 'Guardar y Sincronizar',
      cancel: 'Cancelar',
      translateNotes: 'Traducir Notas al Idioma Activo',
      translating: 'Traduciendo con IA...',
      updateVitals: 'Registrar Nuevo Control Vital',
      syncNow: 'Sincronizar Ahora',
      diagnosticHistory: 'Historial de Diagnósticos IA',
      noHistory: 'Aún no hay diagnósticos IA registrados para este paciente.',
      mrn: 'N.º de Historia Clínica',
      attending: 'Médico Responsable',
      lastSynced: 'Última Sincronización',
    },
    members: {
      title: 'Estructura de Miembros y Rangos',
      subtitle: 'Directorio oficial de personal médico y paramédicos EMS de Futuristic Medical Department.',
      addMember: 'Añadir Miembro',
      addFormTitle: 'Registrar Miembro y Rango',
      colName: 'Nombre del Miembro',
      colRank: 'Rango / Cargo',
      tierLabel: 'Nivel de Mando',
      colDivision: 'División',
      colSpecialty: 'Especialidad Clínica',
      saveMember: 'Guardar Miembro',
      filterAll: 'Todo el Personal',
      filterCommand: 'Mando Ejecutivo',
      filterSpecialist: 'Especialistas IA',
      filterParamedic: 'Paramédicos EMS',
      searchPlaceholder: 'Buscar nombre, rango o ID...',
    },
    protocols: {
      title: 'Procedimientos Clínicos y Estructura',
      subtitle: 'Jerarquía médica de Futuristic Medical Department y flujos estándar para diagnóstico asistido por IA.',
      hierarchyTitle: 'Estructura de Mando Médico',
      hierarchy: [
        { role: 'Chief Medical Commander', desc: 'Comandante Médico General y autoridad máxima en seguridad clínica.', level: 0 },
        { role: 'Deputy of Holographic & AI Systems', desc: 'Supervisa la calibración de IA, fidelidad holográfica y sincronización de historiales.', level: 1 },
        { role: 'Division Heads (Neuro, Cardio, Genomic, Bio-Security)', desc: 'Monitorean cada división especializada bajo estrictos estándares.', level: 2 },
        { role: 'Attending AI-Assisted Specialists', desc: 'Realizan diagnósticos con el holograma 3D y validan hallazgos de IA.', level: 3 },
        { role: 'EMS Paramedic & Global Access Staff', desc: 'Gestionan triaje, atención multilingüe y registros diarios.', level: 4 },
      ],
      proceduresTitle: 'Procedimientos Operativos Estándar',
      leftProtocolTitle: 'Protocolo de Diagnóstico Holográfico IA',
      leftProtocolSteps: [
        '1. Verificar el número de historia clínica y la telemetría activa del paciente.',
        '2. Activar el escáner holográfico 3D y enfocar el órgano mediante gestos o toque.',
        '3. Registrar síntomas en el idioma del paciente y ejecutar la evaluación IA.',
        '4. El especialista valida las probabilidades diferenciales antes de confirmar.',
      ],
      rightProtocolTitle: 'Protocolo de Sincronización y Acceso Global',
      rightProtocolSteps: [
        '1. Los hallazgos confirmados se sincronizan en tiempo real con el historial central.',
        '2. El resumen para el paciente se adapta automáticamente a su idioma preferido.',
        '3. La respuesta háptica confirma cada cambio de triaje y guardado de datos.',
        '4. Todas las actualizaciones conservan registro horario de alta precisión.',
      ],
    },
    schedule: {
      title: 'Horarios de Servicio y Accesibilidad Global',
      subtitle: 'Unidades de diagnóstico holográfico 24/7 y cobertura multilingüe para pacientes internacionales.',
      colDept: 'Unidad Especializada',
      colLead: 'Responsable de Guardia',
      colHours: 'Horario',
      colLanguages: 'Idiomas',
      colAccess: 'Accesibilidad',
      rows: [
        { dept: 'Unidad de Triaje y Urgencias IA', lead: 'Charles Carrington ( bane.89 )', hours: '00:00 – 24:00 (24/7)', languages: 'ID · EN · JA · AR · ES · FR', access: 'Gestos Sin Contacto + Háptica' },
        { dept: 'Cardiología y Holografía Torácica', lead: 'Justine Arthemis ( helznur )', hours: '07:00 – 22:00 UTC+7', languages: 'EN · ID · FR · ES', access: 'Mapeo 3D en Tiempo Real' },
        { dept: 'Neurología y Telemetría Cerebral', lead: 'Alvaro Arthemis ( rumere2705 )', hours: '08:00 – 21:00 UTC+7', languages: 'JA · EN · ID', access: 'Navegación Gestual por Cámara' },
        { dept: 'Centro Global de Accesibilidad', lead: 'Oliver_Theodore ( asep_ganz )', hours: '00:00 – 24:00 (24/7)', languages: 'AR · EN · ID · ES · FR · JA', access: 'RTL y Traducción IA Instantánea' },
      ],
    },
    urgency: {
      ROUTINE: 'RUTINA',
      PRIORITY: 'PRIORIDAD',
      URGENT: 'URGENTE',
      CRITICAL: 'CRÍTICO',
    },
    footer: {
      copyright: 'Futuristic Medical Department · Diagnóstico Holográfico IA e Historiales Sincronizados',
      accessibilityNote: 'Navegación Gestual, Retroalimentación Háptica y 6 Idiomas Globales',
    },
  },
  fr: {
    dir: 'ltr',
    langName: 'Français',
    shortCode: 'FR',
    brandName: 'Futuristic Medical',
    nav: {
      home: 'Accueil',
      hologram: 'Hologramme & IA',
      records: 'Dossiers Médicaux',
      members: 'Membres & Grades',
      info: 'Infos & Carrières',
      rules: 'Règles',
      protocols: 'Protocoles',
      schedule: 'Horaires',
      ctaScan: 'Scan IA',
    },
    hero: {
      title: 'FUTURISTIC MEDICAL DEPARTMENT',
      tagline: 'Là où la Médecine de Précision Rencontre la Vision, et où Chaque Vie Commence.',
      mission:
        'Bâtir Futuristic Medical Department ne concerne pas seulement les soins actuels, mais l’avènement du diagnostic holographique par IA et de l’accessibilité mondiale.',
      launchHologram: 'Ouvrir la Console Holographique IA',
      openRecords: 'Dossiers en Temps Réel',
      viewMembers: 'Membres & Grades',
    },
    portal: {
      heading: 'Portail des Services Médicaux',
      subheading: 'Accès unifié au diagnostic patient par IA, à l’anatomie holographique 3D, à l’effectif médical et aux dossiers synchronisés.',
      cards: [
        { id: 'hologram', title: 'Hologramme & Diagnostic IA', desc: 'Scanner anatomique 3D interactif avec raisonnement clinique IA et contrôle gestuel.', action: 'Ouvrir le Scanner' },
        { id: 'records', title: 'Dossiers Médicaux en Direct', desc: 'Télémétrie vitale et historiques diagnostiques synchronisés instantanément.', action: 'Voir les Dossiers' },
        { id: 'members', title: 'Structure & Grades', desc: 'Annuaire complet des membres EMS, spécialistes IA et grades hiérarchiques.', action: 'Voir les Membres' },
        { id: 'protocols', title: 'Procédures & Horaires', desc: 'Hiérarchie médicale, protocoles de triage IA et couverture 24/7.', action: 'Lire les Protocoles' },
      ],
    },
    toolbar: {
      languageLabel: 'Langue du Patient',
      hapticLabel: 'Retour Haptique',
      hapticFull: 'Haptique + Tactile',
      hapticVibrate: 'Vibration Seule',
      hapticSilent: 'Muet',
      gestureCameraLabel: 'Gestes Caméra',
      gestureCameraOn: 'Caméra Gestuelle Active',
      gestureCameraOff: 'Activer Gestes Caméra',
      syncLive: 'Synchronisation Temps Réel Active',
      syncReconnecting: 'Reconnexion...',
      lastGesture: 'Geste',
      supervisorPortal: 'Portail Direction',
    },
    hologram: {
      sectionTitle: 'Suite Holographique Interactive & Diagnostic IA',
      sectionSubtitle: 'Faites pivoter l’hologramme 3D par gestes tactiles, souris, clavier ou mouvements de la main devant la caméra.',
      patientLabel: 'Patient Actif',
      organLabel: 'Système Organique Ciblé',
      symptomsLabel: 'Symptômes & Antécédents',
      symptomsPlaceholder: 'Ex. : Oppression thoracique irradiant vers le bras gauche depuis 2 heures, dyspnée légère...',
      clinicalNotesLabel: 'Notes Cliniques Complémentaires',
      runAiDiagnosis: 'Lancer le Diagnostic IA',
      analyzing: 'Analyse Biométrique & Holographique...',
      resetView: 'Réinitialiser',
      autoRotate: 'Rotation Auto',
      scanLayer: 'Couche de Scan',
      gestureGuideTitle: 'Navigation Gestuelle Active',
      gestureGuideText: 'Glissez Gauche/Droite pour changer d’organe · Pincez/Molette pour zoomer · Touchez un nœud · Flèches.',
      cameraGuide: 'Agitez la main à gauche ou à droite devant la caméra pour changer d’organe, ou maintenez au centre pour scanner.',
      vitalsTitle: 'Télémétrie Vitale en Direct',
      heartRate: 'Fréq. Cardiaque',
      bloodPressure: 'Pression Artérielle',
      spo2: 'Saturation O₂',
      temperature: 'Temp. Corporelle',
      respiratory: 'Fréq. Resp.',
      neuralWave: 'Cohérence Neurale',
      diagnosisOutputTitle: 'Évaluation Clinique IA & Synchro',
      noDiagnosisYet: 'Sélectionnez un organe sur l’hologramme 3D et saisissez les symptômes pour lancer l’analyse IA.',
      confidence: 'Indice de Confiance',
      differentials: 'Diagnostics Différentiels',
      recommendedActions: 'Actions Cliniques Recommandées',
      hologramMetrics: 'Métriques Focus Hologramme',
      patientSummary: 'Explication Claire pour le Patient',
      syncedBadge: 'Synchronisé au Dossier',
      errorTitle: 'Erreur de Diagnostic IA',
      organs: {
        brain: { name: 'Tête, Cerveau & Cortex Neural', code: 'NEURO-01', focusDesc: 'Cartographie crânienne, cohérence neuronale et perfusion cérébrale.' },
        sensory: { name: 'Visage, Yeux, ORL & Cou', code: 'SENSORY-02', focusDesc: 'Structures faciales, vision, sphère ORL et rachis cervical.' },
        heart: { name: 'Système Cardiovasculaire', code: 'CARDIO-03', focusDesc: 'Rythme myocardique, dynamique valvulaire et pression artérielle.' },
        lungs: { name: 'Pulmonaire & Respiratoire', code: 'PULMO-04', focusDesc: 'Ventilation alvéolaire, diffusion d’oxygène et flux bronchique.' },
        liver: { name: 'Hépatique, Gastrique & Abdomen', code: 'ABDOMEN-05', focusDesc: 'Télémétrie enzymatique, estomac, digestion et perfusion portale.' },
        spine: { name: 'Colonne Vertébrale & Rachis', code: 'SPINAL-06', focusDesc: 'Alignement vertébral, disques intervertébraux et voies spinales.' },
        pelvis: { name: 'Bassin, Reins & Hanches', code: 'PELVIC-07', focusDesc: 'Cavité pelvienne, filtration rénale et articulation des hanches.' },
        arms: { name: 'Épaules, Bras & Mains', code: 'UPPER-08', focusDesc: 'Articulations des épaules, coudes, poignets et membres supérieurs.' },
        legs: { name: 'Cuisses, Genoux & Fémurs', code: 'FEMUR-09', focusDesc: 'Intégrité fémorale, ligaments du genou et circulation des membres.' },
        feet: { name: 'Mollets, Chevilles & Pieds', code: 'PEDAL-10', focusDesc: 'Tendon d’Achille, articulations des chevilles, voûte plantaire et orteils.' },
      },
    },
    records: {
      title: 'Dossiers Médicaux Synchronisés en Direct',
      subtitle: 'Chaque diagnostic holographique IA et constante vitale est diffusé instantanément sur tous les postes.',
      admitPatient: 'Admettre un Patient',
      admitFormTitle: 'Création de Dossier Médical',
      fullName: 'Nom Complet du Patient',
      age: 'Âge',
      gender: 'Genre',
      bloodType: 'Groupe Sanguin',
      ward: 'Service / Unité',
      allergies: 'Allergies (séparées par virgule)',
      initialNotes: 'Notes Cliniques Initiales',
      savePatient: 'Enregistrer & Synchroniser',
      cancel: 'Annuler',
      translateNotes: 'Traduire dans la Langue Active',
      translating: 'Traduction IA en cours...',
      updateVitals: 'Enregistrer Nouveau Relevé Vital',
      syncNow: 'Synchroniser',
      diagnosticHistory: 'Historique des Diagnostics IA',
      noHistory: 'Aucun diagnostic IA enregistré pour ce patient.',
      mrn: 'N° de Dossier',
      attending: 'Médecin Référent',
      lastSynced: 'Dernière Synchro',
    },
    members: {
      title: 'Structure des Membres & Grades',
      subtitle: 'Répertoire officiel du personnel de Futuristic Medical Department & EMS Paramedic avec noms, grades et divisions.',
      addMember: 'Ajouter un Membre',
      addFormTitle: 'Enregistrer un Membre & Grade',
      colName: 'Nom du Membre',
      colRank: 'Grade / Fonction',
      tierLabel: 'Niveau de Commandement',
      colDivision: 'Division',
      colSpecialty: 'Spécialité Clinique',
      saveMember: 'Enregistrer',
      filterAll: 'Tout le Personnel',
      filterCommand: 'Commandement',
      filterSpecialist: 'Spécialistes IA',
      filterParamedic: 'Paramédics EMS',
      searchPlaceholder: 'Rechercher nom, grade ou ID...',
    },
    protocols: {
      title: 'Procédures Cliniques & Structure',
      subtitle: 'Chaîne de commandement médical et protocoles opérationnels de diagnostic holographique par IA.',
      hierarchyTitle: 'Structure de Direction Médicale',
      hierarchy: [
        { role: 'Chief Medical Commander', desc: 'Commandant Médical en Chef et autorité suprême de sécurité clinique.', level: 0 },
        { role: 'Deputy of Holographic & AI Systems', desc: 'Supervise l’étalonnage IA, la fidélité holographique et la synchro des dossiers.', level: 1 },
        { role: 'Division Heads (Neuro, Cardio, Genomic, Bio-Security)', desc: 'Pilotent chaque division spécialisée selon des protocoles stricts.', level: 2 },
        { role: 'Attending AI-Assisted Specialists', desc: 'Examinent les patients via l’hologramme 3D et valident les résultats IA.', level: 3 },
        { role: 'EMS Paramedic & Global Access Staff', desc: 'Gèrent le triage, l’accueil multilingue et la mise à jour quotidienne.', level: 4 },
      ],
      proceduresTitle: 'Procédures Opérationnelles Standard',
      leftProtocolTitle: 'Protocole de Diagnostic Holographique',
      leftProtocolSteps: [
        '1. Vérifier l’identifiant patient (MRN) et la télémétrie active en direct.',
        '2. Activer le scanner holographique 3D et cibler l’organe par geste ou toucher.',
        '3. Saisir les symptômes dans la langue du patient et lancer l’analyse IA.',
        '4. Le spécialiste valide les probabilités différentielles avant confirmation.',
      ],
      rightProtocolTitle: 'Protocole de Synchro & Accès Global',
      rightProtocolSteps: [
        '1. Les résultats validés sont diffusés en temps réel vers le dossier central.',
        '2. La synthèse patient est automatiquement localisée dans sa langue.',
        '3. Le retour haptique confirme chaque changement de triage et sauvegarde.',
        '4. Chaque révision est horodatée avec précision pour la continuité des soins.',
      ],
    },
    schedule: {
      title: 'Horaires de Service & Accessibilité Mondiale',
      subtitle: 'Disponibilité 24/7 des suites holographiques et support patient multilingue.',
      colDept: 'Unité Spécialisée',
      colLead: 'Médecin de Garde',
      colHours: 'Horaires',
      colLanguages: 'Langues Prises en Charge',
      colAccess: 'Accessibilité',
      rows: [
        { dept: 'Unité de Triage & Urgences IA', lead: 'Charles Carrington ( bane.89 )', hours: '00:00 – 24:00 (24/7)', languages: 'ID · EN · JA · AR · ES · FR', access: 'Gestes Sans Contact + Haptique' },
        { dept: 'Cardiologie & Holographie Thoracique', lead: 'Justine Arthemis ( helznur )', hours: '07:00 – 22:00 UTC+7', languages: 'EN · ID · FR · ES', access: 'Cartographie 3D Temps Réel' },
        { dept: 'Neurologie & Télémétrie Cérébrale', lead: 'Alvaro Arthemis ( rumere2705 )', hours: '08:00 – 21:00 UTC+7', languages: 'JA · EN · ID', access: 'Navigation Gestuelle Caméra' },
        { dept: 'Pôle Mondial d’Accessibilité Patient', lead: 'Oliver_Theodore ( asep_ganz )', hours: '00:00 – 24:00 (24/7)', languages: 'AR · EN · ID · ES · FR · JA', access: 'RTL & Traduction IA Instantanée' },
      ],
    },
    urgency: {
      ROUTINE: 'ROUTINE',
      PRIORITY: 'PRIORITÉ',
      URGENT: 'URGENT',
      CRITICAL: 'CRITIQUE',
    },
    footer: {
      copyright: 'Futuristic Medical Department · Diagnostics Holographiques IA & Dossiers Synchronisés',
      accessibilityNote: 'Navigation Gestuelle, Retour Haptique et 6 Langues Mondiales',
    },
  },
};
