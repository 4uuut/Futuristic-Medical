import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Brain,
  Camera,
  CheckCircle2,
  Cpu,
  HeartPulse,
  ScanFace,
  ShieldAlert,
  Sparkles,
  Trash2,
  Upload,
  UserCheck,
  Users,
  Wind,
} from 'lucide-react';
import type {
  DiagnosisRecord,
  LanguageCode,
  OrganSystemId,
  PatientRecord,
  UrgencyLevel,
} from '../types/medical';
import type { TranslationBundle } from '../i18n/translations';
import { HologramScanner3D } from './HologramScanner3D';
import { GestureCameraController } from './GestureCameraController';
import { HapticButton } from './HapticButton';
import { triggerHaptic } from '../utils/haptics';

interface HologramDiagnosticSuiteProps {
  patients: PatientRecord[];
  activePatientId: string;
  onSelectPatient: (id: string) => void;
  activeLanguage: LanguageCode;
  t: TranslationBundle;
  cameraGestureEnabled: boolean;
  onToggleCameraGesture: () => void;
  onGestureNotice: (label: string) => void;
  onDiagnosisSynced: (patient: PatientRecord, diagnosis: DiagnosisRecord) => void;
}

const ORGAN_ORDER: OrganSystemId[] = [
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
];

function compressImageToDataUrl(img: HTMLImageElement | HTMLVideoElement, maxWidth = 720): string {
  const srcW = img instanceof HTMLVideoElement ? img.videoWidth || 640 : img.naturalWidth || 640;
  const srcH = img instanceof HTMLVideoElement ? img.videoHeight || 480 : img.naturalHeight || 480;
  const scale = Math.min(1, maxWidth / Math.max(1, srcW));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(srcW * scale));
  canvas.height = Math.max(1, Math.round(srcH * scale));
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', 0.84);
}

export const HologramDiagnosticSuite: React.FC<HologramDiagnosticSuiteProps> = ({
  patients,
  activePatientId,
  onSelectPatient,
  activeLanguage,
  t,
  cameraGestureEnabled,
  onToggleCameraGesture,
  onGestureNotice,
  onDiagnosisSynced,
}) => {
  const activePatient = patients.find((p) => p.id === activePatientId) ?? patients[0];
  const [diagMode, setDiagMode] = useState<'patient' | 'citizen'>('patient');
  const [citizenName, setCitizenName] = useState('');
  const [citizenAge, setCitizenAge] = useState('25');
  const [citizenGender, setCitizenGender] = useState<'M' | 'F' | 'X'>('M');

  const [selectedOrgan, setSelectedOrgan] = useState<OrganSystemId>('heart');
  const [symptoms, setSymptoms] = useState('');
  const [clinicalNotes, setClinicalNotes] = useState('');
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [latestDiagnosis, setLatestDiagnosis] = useState<DiagnosisRecord | null>(null);
  const [diagError, setDiagError] = useState<string | null>(null);

  // Facial Biometric Camera & Photo State
  const [faceCameraOpen, setFaceCameraOpen] = useState(false);
  const [faceCameraError, setFaceCameraError] = useState<string | null>(null);
  const [faceImageDataUrl, setFaceImageDataUrl] = useState<string>('');
  const faceVideoRef = useRef<HTMLVideoElement | null>(null);
  const faceStreamRef = useRef<MediaStream | null>(null);
  const faceFileInputRef = useRef<HTMLInputElement | null>(null);

  const stopFaceCamera = useCallback(() => {
    if (faceStreamRef.current) {
      faceStreamRef.current.getTracks().forEach((track) => track.stop());
      faceStreamRef.current = null;
    }
    if (faceVideoRef.current) {
      faceVideoRef.current.srcObject = null;
    }
    setFaceCameraOpen(false);
  }, []);

  useEffect(() => {
    return () => {
      if (faceStreamRef.current) {
        faceStreamRef.current.getTracks().forEach((track) => track.stop());
      }
    };
  }, []);

  const startFaceCamera = useCallback(async () => {
    setFaceCameraError(null);
    if (cameraGestureEnabled) {
      onToggleCameraGesture();
    }
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setFaceCameraError('Kamera tidak tersedia di perangkat atau browser ini. Gunakan Upload Foto Wajah.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } },
        audio: false,
      });
      faceStreamRef.current = stream;
      setFaceCameraOpen(true);
      requestAnimationFrame(() => {
        if (faceVideoRef.current) {
          faceVideoRef.current.srcObject = stream;
          faceVideoRef.current.play().catch(() => {});
        }
      });
      triggerHaptic('confirm');
    } catch {
      triggerHaptic('alert');
      setFaceCameraError('Izin kamera ditolak atau tidak ditemukan. Silakan unggah foto wajah.');
    }
  }, [cameraGestureEnabled, onToggleCameraGesture]);

  const captureFaceFrame = useCallback(() => {
    const video = faceVideoRef.current;
    if (!video || video.readyState < 2) return;
    const dataUrl = compressImageToDataUrl(video, 720);
    if (dataUrl) {
      setFaceImageDataUrl(dataUrl);
      triggerHaptic('scan');
      onGestureNotice('FACE CAPTURE');
      stopFaceCamera();
    }
  }, [onGestureNotice, stopFaceCamera]);

  const handleFaceFileUpload = useCallback(
    (file: File | undefined) => {
      if (!file) return;
      setFaceCameraError(null);
      if (file.size > 8 * 1024 * 1024) {
        triggerHaptic('alert');
        setFaceCameraError('Ukuran file foto maksimal 8 MB.');
        return;
      }
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result !== 'string') return;
        const img = new Image();
        img.onload = () => {
          const compressed = compressImageToDataUrl(img, 720);
          if (compressed) {
            setFaceImageDataUrl(compressed);
            triggerHaptic('confirm');
            onGestureNotice('FACE PHOTO');
          }
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    },
    [onGestureNotice]
  );

  const cycleOrgan = useCallback(
    (direction: 'prev' | 'next') => {
      setSelectedOrgan((curr) => {
        const idx = ORGAN_ORDER.indexOf(curr);
        const nextIdx =
          direction === 'next'
            ? (idx + 1) % ORGAN_ORDER.length
            : (idx - 1 + ORGAN_ORDER.length) % ORGAN_ORDER.length;
        const nextOrgan = ORGAN_ORDER[nextIdx];
        onGestureNotice(`${t.hologram.organs[nextOrgan].code}`);
        return nextOrgan;
      });
    },
    [onGestureNotice, t.hologram.organs]
  );

  const runDiagnosis = useCallback(async () => {
    if (isAnalyzing) return;
    if (diagMode === 'patient' && !activePatient) return;
    if (diagMode === 'citizen' && !symptoms.trim() && !faceImageDataUrl) {
      triggerHaptic('alert');
      setDiagError(
        'Untuk diagnosa warga, silakan isi keluhan pasien atau ambil/unggah foto wajah terlebih dahulu.'
      );
      return;
    }

    setIsAnalyzing(true);
    setDiagError(null);
    triggerHaptic('scan');

    try {
      const response = await fetch('/api/diagnose', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: diagMode,
          patientId: diagMode === 'patient' ? activePatient?.id : undefined,
          citizenProfile:
            diagMode === 'citizen'
              ? {
                  fullName: citizenName.trim() || 'Warga Umum',
                  age: Number(citizenAge) || 25,
                  gender: citizenGender,
                }
              : undefined,
          faceImageBase64: faceImageDataUrl || undefined,
          organSystem: selectedOrgan,
          symptoms: symptoms.trim(),
          clinicalNotes: clinicalNotes.trim(),
          language: activeLanguage,
        }),
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || 'AI diagnostic inference failed.');
      }

      triggerHaptic('confirm');
      setLatestDiagnosis(data.diagnosis);
      if (data.patient) {
        onDiagnosisSynced(data.patient, data.diagnosis);
        if (diagMode === 'citizen') {
          onSelectPatient(data.patient.id);
        }
      }
    } catch (err) {
      triggerHaptic('alert');
      setDiagError(err instanceof Error ? err.message : 'Unable to reach AI diagnostic engine.');
    } finally {
      setIsAnalyzing(false);
    }
  }, [
    activeLanguage,
    activePatient,
    citizenAge,
    citizenGender,
    citizenName,
    clinicalNotes,
    diagMode,
    faceImageDataUrl,
    isAnalyzing,
    onDiagnosisSynced,
    onSelectPatient,
    selectedOrgan,
    symptoms,
  ]);

  const handleCameraGesture = useCallback(
    (gesture: 'left' | 'right' | 'center-hold') => {
      if (gesture === 'left') {
        cycleOrgan('prev');
      } else if (gesture === 'right') {
        cycleOrgan('next');
      } else if (gesture === 'center-hold') {
        onGestureNotice('AI SCAN');
        runDiagnosis();
      }
    },
    [cycleOrgan, onGestureNotice, runDiagnosis]
  );

  const renderUrgency = (level: UrgencyLevel) => {
    const label = t.urgency[level];
    if (level === 'CRITICAL') {
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-rose-700">
          <ShieldAlert className="w-4 h-4" />
          <span>{label}</span>
        </span>
      );
    }
    if (level === 'URGENT') {
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700">
          <AlertTriangle className="w-4 h-4" />
          <span>{label}</span>
        </span>
      );
    }
    if (level === 'PRIORITY') {
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-cyan-700">
          <Activity className="w-4 h-4" />
          <span>{label}</span>
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
        <CheckCircle2 className="w-4 h-4" />
        <span>{label}</span>
      </span>
    );
  };

  const displayDiagnosis =
    latestDiagnosis && activePatient?.diagnoses.some((d) => d.id === latestDiagnosis.id)
      ? latestDiagnosis
      : activePatient?.diagnoses[0] ?? latestDiagnosis;

  return (
    <section id="hologram-suite" className="mx-auto max-w-7xl px-4 sm:px-6 py-10">
      <div className="border-b border-slate-200 pb-6 mb-6">
        <h2 className="text-2xl sm:text-3xl font-semibold text-slate-900 tracking-tight">
          {t.hologram.sectionTitle}
        </h2>
        <p className="text-sm text-slate-600 mt-1.5 max-w-3xl">{t.hologram.sectionSubtitle}</p>
      </div>

      {/* Asymmetric Split Console: Left Controls (4 cols) + Center 3D Hologram (8 cols) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Left Control & Telemetry Column */}
        <div className="lg:col-span-4 rounded-xl border border-slate-200 bg-white p-5 flex flex-col justify-between gap-5">
          <div className="space-y-4">
            {/* Mode Switcher: Pasien Terdaftar vs Warga / Keluhan Langsung */}
            <div>
              <div className="text-xs font-semibold text-slate-700 mb-1.5">
                Target Pemeriksaan AI
              </div>
              <div className="grid grid-cols-2 gap-1.5 p-1 rounded-lg bg-slate-100 border border-slate-200">
                <HapticButton
                  haptic="tap"
                  onClick={() => {
                    setDiagMode('patient');
                    setDiagError(null);
                  }}
                  className={`px-2.5 py-2 rounded-md text-xs font-semibold inline-flex items-center justify-center gap-1.5 ${
                    diagMode === 'patient'
                      ? 'bg-white text-[#0B1F3A] shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <UserCheck className="w-3.5 h-3.5" />
                  <span>Pasien Terdaftar</span>
                </HapticButton>
                <HapticButton
                  haptic="tap"
                  onClick={() => {
                    setDiagMode('citizen');
                    setDiagError(null);
                  }}
                  className={`px-2.5 py-2 rounded-md text-xs font-semibold inline-flex items-center justify-center gap-1.5 ${
                    diagMode === 'citizen'
                      ? 'bg-white text-[#0B1F3A] shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Users className="w-3.5 h-3.5" />
                  <span>Warga (Keluhan AI)</span>
                </HapticButton>
              </div>
            </div>

            {diagMode === 'patient' ? (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  {t.hologram.patientLabel}
                </label>
                <select
                  value={activePatient?.id ?? ''}
                  onChange={(e) => {
                    triggerHaptic('tap');
                    onSelectPatient(e.target.value);
                    setLatestDiagnosis(null);
                  }}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-900 focus:border-cyan-600 focus:outline-none"
                >
                  {patients.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.fullName} ({p.mrn})
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <div className="rounded-lg border border-cyan-200 bg-cyan-50/50 p-3.5 space-y-2.5">
                <div className="text-xs font-semibold text-[#0B1F3A]">
                  Data Warga / Walk-In Konsultasi AI
                </div>
                <input
                  type="text"
                  value={citizenName}
                  onChange={(e) => setCitizenName(e.target.value)}
                  placeholder="Nama Warga (mis. Budi Santoso)"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 focus:border-cyan-600 focus:outline-none"
                />
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="number"
                    min={1}
                    max={120}
                    value={citizenAge}
                    onChange={(e) => setCitizenAge(e.target.value)}
                    placeholder="Usia"
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 focus:border-cyan-600 focus:outline-none"
                  />
                  <select
                    value={citizenGender}
                    onChange={(e) => setCitizenGender(e.target.value as 'M' | 'F' | 'X')}
                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-cyan-600 focus:outline-none"
                  >
                    <option value="M">Laki-laki (M)</option>
                    <option value="F">Perempuan (F)</option>
                    <option value="X">Lainnya (X)</option>
                  </select>
                </div>
              </div>
            )}

            {/* Facial Biometric Scan Module (Kamera Wajah & Upload Foto Muka) */}
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0B1F3A]">
                  <ScanFace className="w-4 h-4 text-cyan-700" />
                  <span>Diagnosa Scan Wajah (Muka) AI</span>
                </div>
                {faceImageDataUrl && (
                  <span className="text-[11px] font-mono font-semibold text-emerald-700">
                    SIAP ANALISA
                  </span>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2">
                {!faceCameraOpen ? (
                  <HapticButton
                    haptic="confirm"
                    onClick={startFaceCamera}
                    className="inline-flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-lg bg-[#0B1F3A] text-white text-xs font-semibold hover:bg-[#13325c]"
                  >
                    <Camera className="w-3.5 h-3.5" />
                    <span>Kamera Wajah</span>
                  </HapticButton>
                ) : (
                  <HapticButton
                    haptic="tap"
                    onClick={stopFaceCamera}
                    className="inline-flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-lg border border-rose-300 bg-rose-50 text-rose-700 text-xs font-semibold"
                  >
                    <span>Tutup Kamera</span>
                  </HapticButton>
                )}

                <HapticButton
                  haptic="tap"
                  onClick={() => faceFileInputRef.current?.click()}
                  className="inline-flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-lg border border-slate-300 bg-white text-slate-800 text-xs font-semibold hover:border-cyan-600"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>Upload Foto</span>
                </HapticButton>
                <input
                  ref={faceFileInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    handleFaceFileUpload(e.target.files?.[0]);
                    e.target.value = '';
                  }}
                />
              </div>

              {faceCameraError && (
                <div className="text-[11px] text-rose-700 bg-rose-50 border border-rose-200 rounded px-2.5 py-1.5">
                  {faceCameraError}
                </div>
              )}

              {faceCameraOpen && (
                <div className="space-y-2">
                  <div className="relative aspect-video w-full overflow-hidden rounded-lg border border-cyan-500/60 bg-slate-950">
                    <video
                      ref={faceVideoRef}
                      playsInline
                      muted
                      autoPlay
                      className="w-full h-full object-cover scale-x-[-1]"
                    />
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-4 border border-dashed border-cyan-400/70 rounded-lg"
                    />
                  </div>
                  <HapticButton
                    haptic="scan"
                    onClick={captureFaceFrame}
                    className="w-full py-2 rounded-lg bg-cyan-600 hover:bg-cyan-700 text-white text-xs font-semibold"
                  >
                    Ambil Foto Wajah Sekarang
                  </HapticButton>
                </div>
              )}

              {faceImageDataUrl && !faceCameraOpen && (
                <div className="flex items-center gap-3 rounded-lg border border-slate-200 bg-white p-2">
                  <img
                    src={faceImageDataUrl}
                    alt="Pratinjau pemindaian wajah"
                    referrerPolicy="no-referrer"
                    className="w-14 h-14 object-cover rounded-md border border-slate-200 shrink-0"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-semibold text-slate-900">
                      Foto Wajah Terlampir
                    </div>
                    <div className="text-[11px] text-slate-500">
                      AI akan membaca ekspresi, warna kulit &amp; tanda kelelahan.
                    </div>
                  </div>
                  <HapticButton
                    haptic="tap"
                    aria-label="Hapus foto wajah"
                    onClick={() => setFaceImageDataUrl('')}
                    className="p-1.5 text-slate-400 hover:text-rose-600 shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </HapticButton>
                </div>
              )}
            </div>

            {/* Real-Time Biometric Telemetry Grid */}
            {diagMode === 'patient' && activePatient && (
              <div>
                <div className="text-xs font-semibold text-slate-700 mb-2">
                  {t.hologram.vitalsTitle}
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
                    <div className="flex items-center justify-between text-[11px] text-slate-500">
                      <span>{t.hologram.heartRate}</span>
                      <HeartPulse className="w-3.5 h-3.5 text-rose-600" />
                    </div>
                    <div className="text-lg font-mono font-semibold tabular-nums text-slate-900 mt-0.5">
                      {activePatient.vitals.heartRateBpm}
                      <span className="text-[11px] font-normal text-slate-500 ml-1">bpm</span>
                    </div>
                  </div>

                  <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
                    <div className="flex items-center justify-between text-[11px] text-slate-500">
                      <span>{t.hologram.spo2}</span>
                      <Wind className="w-3.5 h-3.5 text-cyan-600" />
                    </div>
                    <div className="text-lg font-mono font-semibold tabular-nums text-slate-900 mt-0.5">
                      {activePatient.vitals.spo2Pct}
                      <span className="text-[11px] font-normal text-slate-500 ml-1">%</span>
                    </div>
                  </div>

                  <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
                    <div className="text-[11px] text-slate-500">{t.hologram.bloodPressure}</div>
                    <div className="text-lg font-mono font-semibold tabular-nums text-slate-900 mt-0.5">
                      {activePatient.vitals.bloodPressureSys}/{activePatient.vitals.bloodPressureDia}
                      <span className="text-[11px] font-normal text-slate-500 ml-1">mmHg</span>
                    </div>
                  </div>

                  <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
                    <div className="flex items-center justify-between text-[11px] text-slate-500">
                      <span>{t.hologram.neuralWave}</span>
                      <Brain className="w-3.5 h-3.5 text-indigo-600" />
                    </div>
                    <div className="text-lg font-mono font-semibold tabular-nums text-slate-900 mt-0.5">
                      {activePatient.vitals.neuralCoherenceHz}
                      <span className="text-[11px] font-normal text-slate-500 ml-1">Hz</span>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* Organ System Segmented Selector (Head to Feet) */}
            <div>
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <span className="text-xs font-semibold text-slate-700">
                  {t.hologram.organLabel}
                </span>
                <span className="text-[11px] font-mono text-slate-400">
                  Kepala → Kaki ({ORGAN_ORDER.length})
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                {ORGAN_ORDER.map((organId) => {
                  const active = selectedOrgan === organId;
                  return (
                    <HapticButton
                      key={organId}
                      haptic="tap"
                      onClick={() => setSelectedOrgan(organId)}
                      className={`w-full text-start px-2.5 py-2 rounded-lg border text-xs font-medium flex flex-col justify-between gap-0.5 transition-colors ${
                        active
                          ? 'bg-[#0B1F3A] text-white border-[#0B1F3A]'
                          : 'bg-slate-50 text-slate-700 border-slate-200 hover:border-cyan-500'
                      }`}
                    >
                      <span
                        className={`font-mono text-[10px] tracking-wide ${
                          active ? 'text-cyan-300' : 'text-slate-400'
                        }`}
                      >
                        {t.hologram.organs[organId].code}
                      </span>
                      <span className="truncate leading-snug">{t.hologram.organs[organId].name}</span>
                    </HapticButton>
                  );
                })}
              </div>
            </div>

            {/* Symptoms Input */}
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                {t.hologram.symptomsLabel}
              </label>
              <textarea
                rows={3}
                value={symptoms}
                onChange={(e) => setSymptoms(e.target.value)}
                placeholder={t.hologram.symptomsPlaceholder}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-cyan-600 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                {t.hologram.clinicalNotesLabel}
              </label>
              <input
                type="text"
                value={clinicalNotes}
                onChange={(e) => setClinicalNotes(e.target.value)}
                placeholder="Riwayat obat, luka, atau catatan paramedis..."
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-cyan-600 focus:outline-none"
              />
            </div>
          </div>

          <div className="space-y-3 pt-2 border-t border-slate-100">
            <HapticButton
              haptic="scan"
              disabled={isAnalyzing}
              onClick={runDiagnosis}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 rounded-lg bg-cyan-600 hover:bg-cyan-700 text-white text-sm font-semibold shadow-sm whitespace-nowrap"
            >
              <Cpu className="w-4 h-4" />
              <span>
                {isAnalyzing
                  ? t.hologram.analyzing
                  : faceImageDataUrl
                    ? 'Analisa Wajah & Keluhan dengan AI'
                    : diagMode === 'citizen'
                      ? 'Jalankan Diagnosa Warga (AI)'
                      : t.hologram.runAiDiagnosis}
              </span>
            </HapticButton>

            <GestureCameraController
              enabled={cameraGestureEnabled}
              onToggle={() => {
                if (!cameraGestureEnabled && faceCameraOpen) {
                  stopFaceCamera();
                }
                onToggleCameraGesture();
              }}
              onGestureDetected={handleCameraGesture}
              labels={{
                cameraOn: t.toolbar.gestureCameraOn,
                cameraOff: t.toolbar.gestureCameraOff,
                cameraGuide: t.hologram.cameraGuide,
              }}
            />
          </div>
        </div>

        {/* Center Main Viewport: 3D Interactive Hologram + Diagnosis Output */}
        <div className="lg:col-span-8 flex flex-col gap-6">
          <HologramScanner3D
            selectedOrgan={selectedOrgan}
            onSelectOrgan={setSelectedOrgan}
            onSwipeOrgan={cycleOrgan}
            onTriggerScan={runDiagnosis}
            vitals={
              activePatient?.vitals ?? {
                heartRateBpm: 76,
                bloodPressureSys: 120,
                bloodPressureDia: 80,
                spo2Pct: 98,
                tempC: 36.8,
                respiratoryRate: 16,
                neuralCoherenceHz: 11,
              }
            }
            isScanning={isAnalyzing}
            organLabels={t.hologram.organs}
            labels={{
              resetView: t.hologram.resetView,
              autoRotate: t.hologram.autoRotate,
              scanLayer: t.hologram.scanLayer,
              gestureGuideTitle: t.hologram.gestureGuideTitle,
              gestureGuideText: t.hologram.gestureGuideText,
            }}
          />

          {/* AI Clinical Output & Real-Time Sync Panel */}
          <div className="rounded-xl border border-slate-200 bg-white p-6">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4 mb-4">
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-cyan-600" />
                <h3 className="text-base font-semibold text-slate-900">
                  {t.hologram.diagnosisOutputTitle}
                </h3>
              </div>

              {displayDiagnosis && (
                <div className="flex flex-wrap items-center gap-4 text-xs">
                  {displayDiagnosis.scanMethod && (
                    <>
                      <span className="font-mono font-semibold text-[#0B1F3A]">
                        {displayDiagnosis.scanMethod === 'face_scan'
                          ? 'SCAN WAJAH AI'
                          : displayDiagnosis.scanMethod === 'citizen_ai'
                            ? 'TRIASE WARGA AI'
                            : 'HOLOGRAM AI'}
                      </span>
                      <span aria-hidden="true" className="text-slate-300">
                        ·
                      </span>
                    </>
                  )}
                  <span className="font-mono text-slate-500 tabular-nums">
                    {t.hologram.confidence}: {displayDiagnosis.confidencePct}%
                  </span>
                  <span aria-hidden="true" className="text-slate-300">
                    ·
                  </span>
                  {renderUrgency(displayDiagnosis.urgencyLevel)}
                  <span aria-hidden="true" className="text-slate-300">
                    ·
                  </span>
                  <span className="text-emerald-700 font-medium">{t.hologram.syncedBadge}</span>
                </div>
              )}
            </div>

            {diagError && (
              <div className="mb-4 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
                <div className="font-semibold">{t.hologram.errorTitle}</div>
                <div className="mt-0.5 text-xs">{diagError}</div>
              </div>
            )}

            {!displayDiagnosis ? (
              <p className="text-sm text-slate-500 py-4">{t.hologram.noDiagnosisYet}</p>
            ) : (
              <div className="space-y-5">
                {displayDiagnosis.facialObservations && (
                  <div className="rounded-lg border border-cyan-200 bg-cyan-50/70 p-4 space-y-1">
                    <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-cyan-900">
                      <ScanFace className="w-4 h-4 text-cyan-700" />
                      <span>Observasi Visual Pemindaian Wajah (Muka) AI</span>
                    </div>
                    <p className="text-xs sm:text-sm text-slate-800 leading-relaxed">
                      {displayDiagnosis.facialObservations}
                    </p>
                  </div>
                )}

                <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
                  <div className="text-sm font-semibold text-slate-900 leading-relaxed">
                    {displayDiagnosis.primaryAssessment}
                  </div>
                  <p className="text-sm text-slate-700 mt-2 leading-relaxed">
                    {displayDiagnosis.patientFriendlyExplanation}
                  </p>
                </div>

                {/* Hologram Focus Metrics */}
                {displayDiagnosis.hologramFocusMetrics.length > 0 && (
                  <div>
                    <div className="text-xs font-semibold text-slate-600 mb-2">
                      {t.hologram.hologramMetrics}
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      {displayDiagnosis.hologramFocusMetrics.map((m, i) => (
                        <div
                          key={`${m.metric}-${i}`}
                          className="rounded-lg border border-slate-200 bg-white px-3.5 py-2.5"
                        >
                          <div className="text-[11px] text-slate-500">{m.metric}</div>
                          <div className="text-sm font-mono font-semibold tabular-nums text-slate-900 mt-0.5">
                            {m.value}
                          </div>
                          <div className="text-[11px] font-mono text-cyan-700 mt-0.5">
                            {m.status}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Differential Diagnoses & Actions */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                  <div>
                    <div className="text-xs font-semibold text-slate-600 mb-2">
                      {t.hologram.differentials}
                    </div>
                    <div className="space-y-2.5">
                      {displayDiagnosis.differentialDiagnoses.map((diff, i) => (
                        <div
                          key={`${diff.condition}-${i}`}
                          className="rounded-lg border border-slate-200 p-3"
                        >
                          <div className="flex items-center justify-between gap-2 text-sm font-medium text-slate-900">
                            <span>{diff.condition}</span>
                            <span className="font-mono text-xs tabular-nums text-cyan-700">
                              {diff.probabilityPct}%
                            </span>
                          </div>
                          <p className="text-xs text-slate-600 mt-1">{diff.rationale}</p>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div>
                    <div className="text-xs font-semibold text-slate-600 mb-2">
                      {t.hologram.recommendedActions}
                    </div>
                    <ul className="space-y-2 text-sm text-slate-700 rounded-lg border border-slate-200 p-4 bg-slate-50">
                      {displayDiagnosis.recommendedActions.map((act, i) => (
                        <li key={i} className="flex items-start gap-2">
                          <span className="font-mono text-xs text-cyan-700 mt-0.5 tabular-nums">
                            0{i + 1}.
                          </span>
                          <span>{act}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
};
