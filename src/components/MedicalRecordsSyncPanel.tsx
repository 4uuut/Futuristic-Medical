import React, { useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Languages,
  RefreshCw,
  ShieldAlert,
} from 'lucide-react';
import type { LanguageCode, PatientRecord, UrgencyLevel } from '../types/medical';
import type { TranslationBundle } from '../i18n/translations';
import { HapticButton } from './HapticButton';
import { triggerHaptic } from '../utils/haptics';

interface MedicalRecordsSyncPanelProps {
  patients: PatientRecord[];
  activePatientId: string;
  onSelectPatient: (id: string) => void;
  activeLanguage: LanguageCode;
  t: TranslationBundle;
  onPatientUpdated: (patient: PatientRecord) => void;
}

export const MedicalRecordsSyncPanel: React.FC<MedicalRecordsSyncPanelProps> = ({
  patients,
  activePatientId,
  onSelectPatient,
  activeLanguage,
  t,
  onPatientUpdated,
}) => {
  const activePatient = patients.find((p) => p.id === activePatientId) ?? patients[0];
  const [translating, setTranslating] = useState(false);
  const [translatedNote, setTranslatedNote] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const renderUrgencyLabel = (level: UrgencyLevel) => {
    const label = t.urgency[level];
    switch (level) {
      case 'CRITICAL':
        return (
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-rose-700">
            <ShieldAlert className="w-3.5 h-3.5" />
            <span>{label}</span>
          </span>
        );
      case 'URGENT':
        return (
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700">
            <AlertTriangle className="w-3.5 h-3.5" />
            <span>{label}</span>
          </span>
        );
      case 'PRIORITY':
        return (
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-cyan-700">
            <Activity className="w-3.5 h-3.5" />
            <span>{label}</span>
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>{label}</span>
          </span>
        );
    }
  };


  const handleTranslateNotes = async () => {
    if (!activePatient) return;
    setTranslating(true);
    setActionError(null);
    try {
      const res = await fetch('/api/translate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: activePatient.clinicalNotes,
          targetLanguage: activeLanguage,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Translation failed');
      triggerHaptic('sync');
      setTranslatedNote(data.translatedText);
    } catch (err) {
      triggerHaptic('alert');
      setActionError(err instanceof Error ? err.message : 'Translation failed.');
    } finally {
      setTranslating(false);
    }
  };

  const handleVitalCheckUpdate = async () => {
    if (!activePatient) return;
    setActionError(null);
    try {
      const nextHr = Math.max(60, Math.min(130, activePatient.vitals.heartRateBpm + Math.round((Math.random() - 0.5) * 8)));
      const nextSys = Math.max(105, Math.min(155, activePatient.vitals.bloodPressureSys + Math.round((Math.random() - 0.5) * 6)));
      const res = await fetch(`/api/records/${activePatient.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          vitals: {
            ...activePatient.vitals,
            heartRateBpm: nextHr,
            bloodPressureSys: nextSys,
          },
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Sync failed');
      triggerHaptic('sync');
      onPatientUpdated(data.patient);
    } catch (err) {
      triggerHaptic('alert');
      setActionError(err instanceof Error ? err.message : 'Could not sync vitals.');
    }
  };

  // Build SVG polyline for heart rate history
  const history = activePatient?.vitalsHistory ?? [];
  const svgPoints =
    history.length > 1
      ? history
          .map((point, idx) => {
            const x = (idx / (history.length - 1)) * 280;
            const norm = Math.max(0, Math.min(1, (point.heartRateBpm - 50) / 90));
            const y = 64 - norm * 52;
            return `${x.toFixed(1)},${y.toFixed(1)}`;
          })
          .join(' ')
      : '0,32 280,32';

  return (
    <section className="mx-auto max-w-6xl px-4 sm:px-6 py-10">
      <div className="border-b border-slate-200 pb-6">
        <h2 className="text-2xl sm:text-3xl font-semibold text-slate-900 tracking-tight">
          {t.records.title}
        </h2>
        <p className="text-sm text-slate-600 mt-1.5 max-w-2xl">{t.records.subtitle}</p>
      </div>

      {actionError && (
        <div className="mt-4 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          {actionError}
        </div>
      )}

      <div className="mt-8 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left column: Patient Roster */}
        <div className="lg:col-span-4 space-y-3">
          {patients.map((patient) => {
            const selected = activePatient?.id === patient.id;
            return (
              <HapticButton
                key={patient.id}
                haptic="tap"
                onClick={() => {
                  setTranslatedNote(null);
                  onSelectPatient(patient.id);
                }}
                className={`w-full text-start rounded-xl border p-4 transition-colors ${
                  selected
                    ? 'bg-white border-cyan-600 ring-1 ring-cyan-600'
                    : 'bg-white border-slate-200 hover:border-slate-300'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="font-semibold text-sm text-slate-900">{patient.fullName}</div>
                    <div className="text-xs text-slate-500 font-mono tabular-nums mt-0.5">
                      {patient.mrn} · {patient.age}y · {patient.bloodType}
                    </div>
                  </div>
                  {renderUrgencyLabel(patient.triageStatus)}
                </div>
                <div className="mt-3 flex items-center justify-between text-xs text-slate-600 font-mono tabular-nums border-t border-slate-100 pt-2.5">
                  <span>{patient.vitals.heartRateBpm} bpm</span>
                  <span>{patient.vitals.spo2Pct}% SpO₂</span>
                  <span>
                    {patient.vitals.bloodPressureSys}/{patient.vitals.bloodPressureDia}
                  </span>
                </div>
              </HapticButton>
            );
          })}
        </div>

        {/* Right column: Active Synchronized Medical Record Detail */}
        {activePatient && (
          <div className="lg:col-span-8 rounded-xl border border-slate-200 bg-white p-6 space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-100 pb-5">
              <div>
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 font-mono tabular-nums">
                  <span>{t.records.mrn}: {activePatient.mrn}</span>
                  <span aria-hidden="true">·</span>
                  <span>{activePatient.ward}</span>
                  <span aria-hidden="true">·</span>
                  <span>{t.records.attending}: {activePatient.attendingPhysician}</span>
                </div>
                <h3 className="text-xl font-semibold text-slate-900 mt-1">
                  {activePatient.fullName}
                </h3>
              </div>
              <div className="flex items-center gap-2">
                {renderUrgencyLabel(activePatient.triageStatus)}
              </div>
            </div>

            {/* Live Vital Waveform + Numeric Grid */}
            <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-center">
              <div className="md:col-span-7 grid grid-cols-3 gap-3">
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                  <div className="text-[11px] text-slate-500">{t.hologram.heartRate}</div>
                  <div className="text-xl font-mono font-semibold tabular-nums text-slate-900 mt-0.5">
                    {activePatient.vitals.heartRateBpm}
                    <span className="text-xs font-normal text-slate-500 ml-1">bpm</span>
                  </div>
                </div>
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                  <div className="text-[11px] text-slate-500">{t.hologram.spo2}</div>
                  <div className="text-xl font-mono font-semibold tabular-nums text-slate-900 mt-0.5">
                    {activePatient.vitals.spo2Pct}
                    <span className="text-xs font-normal text-slate-500 ml-1">%</span>
                  </div>
                </div>
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                  <div className="text-[11px] text-slate-500">{t.hologram.bloodPressure}</div>
                  <div className="text-xl font-mono font-semibold tabular-nums text-slate-900 mt-0.5">
                    {activePatient.vitals.bloodPressureSys}/{activePatient.vitals.bloodPressureDia}
                  </div>
                </div>
              </div>

              <div className="md:col-span-5 rounded-lg border border-slate-200 bg-slate-950 p-3">
                <div className="flex items-center justify-between text-[11px] font-mono text-cyan-300 mb-1">
                  <span>ECG / HR STREAM</span>
                  <span className="tabular-nums">{activePatient.vitals.heartRateBpm} BPM</span>
                </div>
                <svg viewBox="0 0 280 72" className="w-full h-16">
                  <polyline
                    fill="none"
                    stroke="#22d3ee"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    points={svgPoints}
                  />
                </svg>
              </div>
            </div>

            {/* Clinical Notes & Multilingual AI Translation */}
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-700">
                  {t.hologram.clinicalNotesLabel}
                </span>
                <div className="flex items-center gap-2">
                  <HapticButton
                    haptic="tap"
                    disabled={translating}
                    onClick={handleTranslateNotes}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:border-cyan-600 whitespace-nowrap"
                  >
                    <Languages className="w-3.5 h-3.5 text-cyan-600" />
                    <span>{translating ? t.records.translating : t.records.translateNotes}</span>
                  </HapticButton>
                  <HapticButton
                    haptic="sync"
                    onClick={handleVitalCheckUpdate}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:border-cyan-600 whitespace-nowrap"
                  >
                    <RefreshCw className="w-3.5 h-3.5 text-cyan-600" />
                    <span>{t.records.updateVitals}</span>
                  </HapticButton>
                </div>
              </div>
              <p className="text-sm text-slate-700 leading-relaxed rounded-lg bg-slate-50 border border-slate-200 p-4">
                {translatedNote ?? activePatient.clinicalNotes}
              </p>
              <div className="text-xs text-slate-500 font-mono tabular-nums">
                {t.records.lastSynced}: {new Date(activePatient.lastSyncedAt).toLocaleTimeString()}
              </div>
            </div>

            {/* Synced AI Diagnostic Timeline */}
            <div className="border-t border-slate-100 pt-5">
              <h4 className="text-sm font-semibold text-slate-900 mb-3">
                {t.records.diagnosticHistory}
              </h4>
              {activePatient.diagnoses.length === 0 ? (
                <p className="text-sm text-slate-500">{t.records.noHistory}</p>
              ) : (
                <div className="space-y-3">
                  {activePatient.diagnoses.map((diag) => (
                    <div
                      key={diag.id}
                      className="rounded-lg border border-slate-200 bg-slate-50 p-4 space-y-2"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="text-xs font-mono text-slate-500 tabular-nums">
                          {new Date(diag.timestamp).toLocaleString()} · {t.hologram.organs[diag.organSystem].code} · {diag.confidencePct}%
                        </div>
                        {renderUrgencyLabel(diag.urgencyLevel)}
                      </div>
                      <p className="text-sm font-medium text-slate-900">{diag.primaryAssessment}</p>
                      <p className="text-xs text-slate-600 leading-relaxed">
                        {diag.patientFriendlyExplanation}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </section>
  );
};
