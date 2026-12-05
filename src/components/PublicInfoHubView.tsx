import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Briefcase,
  CheckCircle2,
  Copy,
  FileCheck2,
  MapPin,
  Newspaper,
  PhoneCall,
  Radio,
  Receipt,
  Scale,
  Search,
  Send,
  ShieldCheck,
} from 'lucide-react';
import type {
  MedicalNewsItem,
  PublicInfoHubData,
  RecruitmentPosition,
} from '../types/medical';
import { HapticButton } from './HapticButton';
import { triggerHaptic } from '../utils/haptics';

export type PublicInfoTab = 'news' | 'recruitment' | 'fees' | 'contacts' | 'regulations';

const NEWS_CATEGORY_IMAGE_FALLBACK: Record<MedicalNewsItem['category'], string> = {
  'Inovasi AI': '/src/assets/images/news_hologram_ai_suite_1796116417761.jpg',
  Rekrutmen: '/src/assets/images/news_ems_recruitment_team_1796116418401.jpg',
  'Operasional EMS': '/src/assets/images/news_tactical_ems_evac_1796116418530.jpg',
  Pengumuman: '/src/assets/images/news_hospital_reception_care_1796116418723.jpg',
};

function getNewsImageUrl(item: MedicalNewsItem): string {
  return item.imageUrl || NEWS_CATEGORY_IMAGE_FALLBACK[item.category];
}

interface PublicHomeShowcaseProps {
  publicHub: PublicInfoHubData | null;
  onOpenInfoTab: (tab: PublicInfoTab) => void;
  onLaunchHologram?: () => void;
  onOpenProtocols?: () => void;
  onOpenRules?: () => void;
}

export const PublicHomeShowcase: React.FC<PublicHomeShowcaseProps> = ({
  publicHub,
  onOpenInfoTab,
  onLaunchHologram,
  onOpenProtocols,
  onOpenRules,
}) => {
  const [copiedId, setCopiedId] = useState<string | null>(null);

  if (!publicHub) return null;

  const topNews = publicHub.news.slice(0, 3);
  const openPositions = publicHub.recruitment.positions.filter((p) => p.status === 'Buka');
  const primaryContact = publicHub.emergencyContacts[0];
  const sampleFees = publicHub.serviceFees.slice(0, 4);
  const sampleRegs = publicHub.regulations.slice(0, 2);

  const handleCopyHotline = async (id: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      triggerHaptic('confirm');
      setCopiedId(id);
      setTimeout(() => setCopiedId((curr) => (curr === id ? null : curr)), 2200);
    } catch {
      triggerHaptic('tap');
    }
  };

  return (
    <section className="mx-auto max-w-6xl px-4 sm:px-6 pb-14 space-y-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-t border-slate-200 pt-10">
        <div>
          <h2 className="text-2xl sm:text-3xl font-semibold text-slate-900">
            Informasi Terkini &amp; Karir Medis
          </h2>
          <div className="mt-3 h-0.5 w-16 bg-amber-500" />
          <p className="mt-3 text-sm text-slate-600 max-w-2xl">
            Pembaruan operasional departemen, status Open Recruitment SAMD, tarif standar resmi,
            kontak darurat 24/7, dan regulasi hak pasien yang disinkronkan langsung oleh Portal
            Atasan.
          </p>
        </div>
        <HapticButton
          haptic="tap"
          onClick={() => onOpenInfoTab('news')}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#0B1F3A] text-white text-xs font-semibold hover:bg-[#13325c] whitespace-nowrap self-start sm:self-auto"
        >
          <span>Buka Pusat Informasi Lengkap</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </HapticButton>
      </div>

      {/* Alur Cepat Layanan Warga (Editorial 3-Step Pathway) */}
      <div className="rounded-xl border border-slate-200 bg-white grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-slate-200">
        <div className="p-5 flex flex-col justify-between gap-3">
          <div>
            <div className="text-xs font-mono font-semibold text-cyan-700">
              01 · PEMERIKSAAN MANDIRI AI
            </div>
            <h3 className="text-sm font-semibold text-slate-900 mt-1">
              Scan Wajah &amp; Keluhan Kepala–Kaki
            </h3>
            <p className="text-xs text-slate-600 mt-1 leading-relaxed">
              Warga dapat langsung menjalankan diagnosa AI lewat foto wajah atau memilih target
              organ tubuh dari kepala hingga telapak kaki.
            </p>
          </div>
          <div>
            <HapticButton
              haptic="scan"
              onClick={() => {
                if (onLaunchHologram) onLaunchHologram();
                else onOpenInfoTab('news');
              }}
              className="text-xs font-semibold text-cyan-700 hover:text-cyan-900"
            >
              Mulai Scan &amp; Keluhan AI →
            </HapticButton>
          </div>
        </div>

        <div className="p-5 flex flex-col justify-between gap-3">
          <div>
            <div className="text-xs font-mono font-semibold text-amber-700">
              02 · TARIF, KTA &amp; BPJS 25%
            </div>
            <h3 className="text-sm font-semibold text-slate-900 mt-1">
              Sistem KTA Resmi &amp; Diskon BPJS
            </h3>
            <p className="text-xs text-slate-600 mt-1 leading-relaxed">
              KTA hanya berlaku bagi <strong>LSPD, LVPD, SFPD, Pemerintah, Bengkel, Pedagang, BIN, CNN</strong> (pangkat di atas Import). <strong>All TNF wajib daftar BPJS</strong> untuk mendapat diskon 25%.
            </p>
          </div>
          <div>
            <HapticButton
              haptic="tap"
              onClick={() => onOpenInfoTab('fees')}
              className="text-xs font-semibold text-cyan-700 hover:text-cyan-900"
            >
              Cek Kelayakan KTA &amp; Tarif →
            </HapticButton>
          </div>
        </div>

        <div className="p-5 flex flex-col justify-between gap-3">
          <div>
            <div className="text-xs font-mono font-semibold text-emerald-700">
              03 · SIAGA EMS &amp; KARIR
            </div>
            <h3 className="text-sm font-semibold text-slate-900 mt-1">
              Dispatch 24/7 &amp; Open Recruitment
            </h3>
            <p className="text-xs text-slate-600 mt-1 leading-relaxed">
              Hubungi unit gawat darurat kapan saja atau kirim berkas pendaftaran resmi menjadi
              personel SAMD Futuristic.
            </p>
          </div>
          <div>
            <HapticButton
              haptic="tap"
              onClick={() => onOpenInfoTab('recruitment')}
              className="text-xs font-semibold text-cyan-700 hover:text-cyan-900"
            >
              Buka Karir &amp; Kontak Darurat →
            </HapticButton>
          </div>
        </div>
      </div>

      {/* Top Row: Latest News (2 cols) + Open Recruitment & Hotline (1 col) */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Latest Medical News */}
        <div className="lg:col-span-2 rounded-xl border border-slate-200 bg-white p-6 flex flex-col justify-between gap-5">
          <div>
            <div className="flex items-center justify-between gap-3 border-b border-slate-100 pb-3.5">
              <div className="flex items-center gap-2 text-[#0B1F3A]">
                <Newspaper className="w-4 h-4 text-cyan-700" />
                <h3 className="text-base font-semibold">Berita &amp; Buletin Medis Terkini</h3>
              </div>
              <HapticButton
                haptic="tap"
                onClick={() => onOpenInfoTab('news')}
                className="text-xs font-semibold text-cyan-700 hover:text-cyan-900"
              >
                Semua Berita ({publicHub.news.length}) →
              </HapticButton>
            </div>

            <div className="divide-y divide-slate-100 mt-1">
              {topNews.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    triggerHaptic('tap');
                    onOpenInfoTab('news');
                  }}
                  className="w-full text-left py-4 group cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-500 rounded flex flex-col sm:flex-row sm:items-center gap-4"
                >
                  <div className="w-full sm:w-36 aspect-video shrink-0 overflow-hidden rounded-lg border border-slate-200 bg-slate-100">
                    <img
                      src={getNewsImageUrl(item)}
                      alt={item.title}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-mono text-slate-500 tabular-nums">
                      <span className="font-semibold text-cyan-700">{item.category}</span> ·{' '}
                      {item.publishedAt} · {item.author}
                    </div>
                    <div className="text-sm font-semibold text-slate-900 group-hover:text-cyan-800 mt-1 transition-colors">
                      {item.title}
                    </div>
                    <p className="text-xs text-slate-600 mt-1 leading-relaxed line-clamp-2">
                      {item.summary}
                    </p>
                  </div>
                </button>
              ))}
              {topNews.length === 0 && (
                <p className="py-6 text-sm text-slate-500">Belum ada buletin berita yang dirilis.</p>
              )}
            </div>
          </div>
        </div>

        {/* Recruitment & 24/7 Dispatch Card Stack */}
        <div className="flex flex-col gap-5">
          {/* Open Recruitment Spotlight */}
          <div className="rounded-xl border border-slate-200 bg-[#0B1F3A] text-white p-6 flex flex-col justify-between gap-4">
            <div>
              <div className="flex items-center justify-between gap-2 text-xs font-mono">
                <span className="inline-flex items-center gap-1.5 text-amber-300 font-semibold">
                  <Briefcase className="w-3.5 h-3.5" />
                  OPEN RECRUITMENT SAMD
                </span>
                <span
                  className={`font-semibold ${
                    publicHub.recruitment.status === 'DIBUKA'
                      ? 'text-emerald-300'
                      : publicHub.recruitment.status === 'TERBATAS'
                        ? 'text-amber-300'
                        : 'text-rose-300'
                  }`}
                >
                  STATUS: {publicHub.recruitment.status}
                </span>
              </div>
              <h3 className="text-lg font-semibold text-white mt-2">
                {publicHub.recruitment.batchLabel}
              </h3>
              <p className="text-xs text-slate-300 mt-1.5 leading-relaxed">
                Tersedia <span className="font-mono font-semibold text-white">{openPositions.length}</span>{' '}
                formasi aktif. Batas pendaftaran:{' '}
                <span className="font-mono text-amber-200">{publicHub.recruitment.deadlineLabel}</span>.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <HapticButton
                haptic="confirm"
                onClick={() => onOpenInfoTab('recruitment')}
                className="w-full px-4 py-2.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-semibold text-center"
              >
                Lihat Lowongan &amp; Lamar Sekarang →
              </HapticButton>
            </div>
          </div>

          {/* Primary Emergency Contact */}
          {primaryContact && (
            <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-rose-700 text-xs font-semibold">
                  <PhoneCall className="w-4 h-4" />
                  <span>KONTAK DARURAT {primaryContact.availability}</span>
                </div>
                <HapticButton
                  haptic="tap"
                  onClick={() => onOpenInfoTab('contacts')}
                  className="text-xs font-semibold text-cyan-700 hover:text-cyan-900"
                >
                  Semua Unit →
                </HapticButton>
              </div>
              <div>
                <div className="text-sm font-semibold text-slate-900">{primaryContact.unitName}</div>
                <div className="text-lg font-bold font-mono text-[#0B1F3A] mt-0.5 tabular-nums">
                  {primaryContact.hotline}
                </div>
                <div className="text-xs text-slate-500 mt-1">
                  {primaryContact.channel} · {primaryContact.location}
                </div>
              </div>
              <HapticButton
                haptic="confirm"
                onClick={() => handleCopyHotline(primaryContact.id, primaryContact.hotline)}
                className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-medium text-slate-700"
              >
                {copiedId === primaryContact.id ? (
                  <>
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                    <span>Nomor Darurat Disalin</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>Salin Nomor Dispatch</span>
                  </>
                )}
              </HapticButton>
            </div>
          )}
        </div>
      </div>

      {/* Bottom Row: Tarif Standar + Regulasi Medis */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Tarif Layanan Preview */}
        <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <div className="flex items-center gap-2 text-[#0B1F3A]">
              <Receipt className="w-4 h-4 text-cyan-700" />
              <h3 className="text-base font-semibold">Tarif Layanan Medis Resmi</h3>
            </div>
            <HapticButton
              haptic="tap"
              onClick={() => onOpenInfoTab('fees')}
              className="text-xs font-semibold text-cyan-700 hover:text-cyan-900"
            >
              Daftar Lengkap ({publicHub.serviceFees.length}) →
            </HapticButton>
          </div>
          <div className="divide-y divide-slate-100">
            {sampleFees.map((fee) => (
              <div key={fee.id} className="py-2.5 flex items-center justify-between gap-4 text-xs">
                <div className="min-w-0">
                  <div className="font-semibold text-slate-900 truncate">{fee.serviceName}</div>
                  <div className="text-slate-500 mt-0.5">
                    <span className="font-mono">{fee.code}</span> · {fee.category} · {fee.duration}
                  </div>
                </div>
                <div className="font-mono font-semibold text-[#0B1F3A] whitespace-nowrap tabular-nums">
                  {fee.feeLabel}
                </div>
              </div>
            ))}
          </div>
          <div className="rounded-lg border border-amber-200 bg-amber-50/70 px-3.5 py-2.5 text-xs text-amber-950 space-y-1">
            <div>
              <strong>Ketentuan KTA Resmi:</strong> Hanya berlaku bagi{' '}
              <strong>LSPD, LVPD, SFPD, Pemerintah, Bengkel, Pedagang, BIN, CNN</strong> dengan
              pangkat <strong>di atas Import</strong> (wajib On-Duty &amp; KTP/KTA).
            </div>
            <div>
              <strong>Pengecualian All TNF:</strong> KTA <strong>tidak berlaku</strong> bagi{' '}
              <strong>All TNF</strong> — jika ingin mendapatkan diskon 25% Operasi &amp; Treatment,
              arahkan membuat <strong>BPJS</strong>.
            </div>
          </div>
        </div>

        {/* Regulasi & Hak Pasien Preview */}
        <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <div className="flex items-center gap-2 text-[#0B1F3A]">
              <Scale className="w-4 h-4 text-cyan-700" />
              <h3 className="text-base font-semibold">Regulasi Medis &amp; Hak Pasien</h3>
            </div>
            <HapticButton
              haptic="tap"
              onClick={() => (onOpenRules ? onOpenRules() : onOpenInfoTab('regulations'))}
              className="text-xs font-semibold text-cyan-700 hover:text-cyan-900"
            >
              {onOpenRules
                ? 'Baca Tata Tertib & Rules (Pasal 1–8) →'
                : `Baca Semua Pasal (${publicHub.regulations.length}) →`}
            </HapticButton>
          </div>
          <div className="space-y-3">
            {sampleRegs.map((reg) => (
              <div key={reg.id} className="rounded-lg border border-slate-100 bg-slate-50/80 p-3.5">
                <div className="text-xs font-mono font-semibold text-amber-700">{reg.code}</div>
                <div className="text-sm font-semibold text-slate-900 mt-0.5">{reg.title}</div>
                <p className="text-xs text-slate-600 mt-1 leading-relaxed">{reg.description}</p>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Fasilitas & Unit Spesialis Rumah Sakit */}
      <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
          <div>
            <h3 className="text-base font-semibold text-[#0B1F3A]">
              Fasilitas &amp; Unit Layanan Unggulan Rumah Sakit
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Cakupan layanan klinis terintegrasi dari tindakan darurat lapangan hingga bedah lanjutan.
            </p>
          </div>
          {onOpenProtocols && (
            <HapticButton
              haptic="tap"
              onClick={onOpenProtocols}
              className="text-xs font-semibold text-cyan-700 hover:text-cyan-900"
            >
              Lihat Jadwal &amp; Protokol Lengkap →
            </HapticButton>
          )}
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
          <div className="border-t-2 border-cyan-500 pt-3">
            <div className="font-mono text-[11px] text-cyan-700 font-semibold">UNIT 01 · 24/7</div>
            <div className="text-sm font-semibold text-slate-900 mt-1">IGD &amp; Evakuasi EMS</div>
            <p className="text-slate-600 mt-1 leading-relaxed">
              Penanganan gawat darurat Revive &amp; Treatment cepat dengan armada ambulans taktis.
            </p>
          </div>
          <div className="border-t-2 border-blue-600 pt-3">
            <div className="font-mono text-[11px] text-blue-700 font-semibold">UNIT 02 · AI SUITE</div>
            <div className="text-sm font-semibold text-slate-900 mt-1">Hologram &amp; Scan Wajah</div>
            <p className="text-slate-600 mt-1 leading-relaxed">
              Pemetaan 3D dari kepala hingga telapak kaki plus analisa visual wajah secara instan.
            </p>
          </div>
          <div className="border-t-2 border-amber-500 pt-3">
            <div className="font-mono text-[11px] text-amber-700 font-semibold">UNIT 03 · BEDAH</div>
            <div className="text-sm font-semibold text-slate-900 mt-1">Operasi Lokal &amp; Berat</div>
            <p className="text-slate-600 mt-1 leading-relaxed">
              Penanganan luka tembak, patah tulang, hingga operasi organ vital dengan potongan BPJS.
            </p>
          </div>
          <div className="border-t-2 border-emerald-600 pt-3">
            <div className="font-mono text-[11px] text-emerald-700 font-semibold">UNIT 04 · PUBLIK</div>
            <div className="text-sm font-semibold text-slate-900 mt-1">Vaksin, SKS &amp; BPJS</div>
            <p className="text-slate-600 mt-1 leading-relaxed">
              Penerbitan surat keterangan sehat, kartu BPJS, vaksinasi berkala, dan distribusi paket obat.
            </p>
          </div>
        </div>
      </div>
    </section>
  );
};

interface PublicInfoHubViewProps {
  publicHub: PublicInfoHubData | null;
  activeTab: PublicInfoTab;
  onSelectTab: (tab: PublicInfoTab) => void;
  onOpenRules?: () => void;
}

export const PublicInfoHubView: React.FC<PublicInfoHubViewProps> = ({
  publicHub,
  activeTab,
  onSelectTab,
  onOpenRules,
}) => {
  // News State
  const [newsCategory, setNewsCategory] = useState<string>('ALL');
  const [newsQuery, setNewsQuery] = useState('');
  const [selectedNewsId, setSelectedNewsId] = useState<string | null>(null);

  // Fees State & Interactive KTA / BPJS Checker
  const [feeCategory, setFeeCategory] = useState<string>('ALL');
  const [feeQuery, setFeeQuery] = useState('');
  const [checkerFaction, setCheckerFaction] = useState<string>('LSPD');
  const [checkerRankAboveImport, setCheckerRankAboveImport] = useState<boolean>(true);
  const [checkerHasBpjs, setCheckerHasBpjs] = useState<boolean>(false);

  // Contacts Copy Feedback
  const [copiedContactId, setCopiedContactId] = useState<string | null>(null);

  // Recruitment Application Form State
  const [applyFullName, setApplyFullName] = useState('');
  const [applyUsername, setApplyUsername] = useState('');
  const [applyContact, setApplyContact] = useState('');
  const [applyAge, setApplyAge] = useState('23');
  const [applyPositionId, setApplyPositionId] = useState('');
  const [applyExperience, setApplyExperience] = useState('');
  const [applyMotivation, setApplyMotivation] = useState('');
  const [submittingApp, setSubmittingApp] = useState(false);
  const [appSuccessMessage, setAppSuccessMessage] = useState<string | null>(null);
  const [appErrorMessage, setAppErrorMessage] = useState<string | null>(null);

  const newsList = publicHub?.news ?? [];
  const positions = publicHub?.recruitment.positions ?? [];
  const fees = publicHub?.serviceFees ?? [];
  const contacts = publicHub?.emergencyContacts ?? [];
  const regulations = publicHub?.regulations ?? [];

  useEffect(() => {
    if (newsList.length > 0 && (!selectedNewsId || !newsList.some((n) => n.id === selectedNewsId))) {
      setSelectedNewsId(newsList[0].id);
    }
  }, [newsList, selectedNewsId]);

  useEffect(() => {
    if (positions.length > 0 && (!applyPositionId || !positions.some((p) => p.id === applyPositionId))) {
      const firstOpen = positions.find((p) => p.status === 'Buka') ?? positions[0];
      if (firstOpen) setApplyPositionId(firstOpen.id);
    }
  }, [positions, applyPositionId]);

  const filteredNews = useMemo(() => {
    const q = newsQuery.trim().toLowerCase();
    return newsList.filter((item) => {
      if (newsCategory !== 'ALL' && item.category !== newsCategory) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.summary.toLowerCase().includes(q) ||
        item.author.toLowerCase().includes(q)
      );
    });
  }, [newsList, newsCategory, newsQuery]);

  const activeNews: MedicalNewsItem | undefined =
    filteredNews.find((n) => n.id === selectedNewsId) ?? filteredNews[0] ?? newsList[0];

  const feeCategories = useMemo(() => {
    const set = new Set<string>();
    fees.forEach((f) => set.add(f.category));
    return ['ALL', ...Array.from(set)];
  }, [fees]);

  const filteredFees = useMemo(() => {
    const q = feeQuery.trim().toLowerCase();
    return fees.filter((f) => {
      if (feeCategory !== 'ALL' && f.category !== feeCategory) return false;
      if (!q) return true;
      return (
        f.serviceName.toLowerCase().includes(q) ||
        f.code.toLowerCase().includes(q) ||
        f.coverageNote.toLowerCase().includes(q)
      );
    });
  }, [fees, feeCategory, feeQuery]);

  const KTA_ALLOWED_FACTIONS = useMemo(
    () => ['LSPD', 'LVPD', 'SFPD', 'Pemerintah', 'Bengkel', 'Pedagang', 'BIN', 'CNN'],
    []
  );

  const ktaCheckEvaluation = useMemo(() => {
    const isAllTnf = checkerFaction === 'All TNF';
    const isCivilian = checkerFaction === 'Warga Sipil';
    const isAllowedFaction = KTA_ALLOWED_FACTIONS.includes(checkerFaction);
    const ktaValid = isAllowedFaction && checkerRankAboveImport;

    if (isAllTnf) {
      return {
        ktaValid: false,
        tone: 'rose' as const,
        headline: 'KTA TIDAK BERLAKU BAGI ALL TNF',
        detail: checkerHasBpjs
          ? 'Anggota All TNF tetap tidak dapat menggunakan sistem KTA, namun karena BPJS aktif sudah dimiliki, pasien berhak mendapat potongan BPJS 25% untuk Operasi & Treatment.'
          : 'KTA tidak berlaku bagi seluruh anggota All TNF. Jika ingin mendapatkan diskon layanan (25% Operasi & Treatment), arahkan pasien membuat BPJS baru (Rp 2.500.000).',
        quotaLabel: 'Max 5 Paket/hari (On-Duty + KTP) · Diskon hanya via BPJS',
      };
    }

    if (isCivilian) {
      return {
        ktaValid: false,
        tone: 'slate' as const,
        headline: 'Warga Sipil — Tanpa Hak KTA Faction',
        detail: checkerHasBpjs
          ? 'Warga Sipil dengan BPJS aktif mendapat potongan 25% untuk Operasi Berat (Rp 525.000), Operasi Lokal (Rp 375.000), dan Treatment (Rp 93.750).'
          : 'Warga Sipil dikenakan tarif umum standar dan wajib menunjukkan KTP. Untuk memperoleh diskon 25% Operasi & Treatment, silakan mendaftar BPJS (Rp 2.500.000).',
        quotaLabel: 'Max 2 Paket/hari (Wajib KTP)',
      };
    }

    if (!checkerRankAboveImport) {
      return {
        ktaValid: false,
        tone: 'amber' as const,
        headline: `KTA Belum Berlaku — Pangkat Masih Import / Di Bawah Import (${checkerFaction})`,
        detail: checkerHasBpjs
          ? 'Sistem KTA hanya berlaku bagi pangkat di atas Import. Namun karena pasien memiliki BPJS aktif, potongan harga 25% Operasi & Treatment tetap berlaku.'
          : 'Sistem KTA hanya berlaku untuk pangkat di atas Import. Arahkan personel ini untuk membuat BPJS (Rp 2.500.000) apabila ingin mendapatkan diskon layanan 25%.',
        quotaLabel: 'Pangkat Import ke bawah wajib memakai BPJS untuk diskon',
      };
    }

    return {
      ktaValid,
      tone: 'emerald' as const,
      headline: `KTA BERLAKU RESMI — ${checkerFaction} (Pangkat Di Atas Import)`,
      detail: checkerHasBpjs
        ? `Memenuhi syarat Sistem KTA (${checkerFaction}, pangkat di atas Import, wajib On-Duty & KTP/KTA) sekaligus memperoleh diskon BPJS aktif 25% untuk Operasi & Treatment.`
        : `Memenuhi syarat Sistem KTA resmi (${checkerFaction}, pangkat di atas Import). Wajib sedang On-Duty mengenakan seragam dinas dan menunjukkan KTP/KTA. Untuk potongan 25% Operasi & Treatment, lengkapi dengan BPJS aktif.`,
      quotaLabel:
        checkerFaction === 'LSPD' ||
        checkerFaction === 'LVPD' ||
        checkerFaction === 'SFPD' ||
        checkerFaction === 'BIN'
          ? 'Kuota Max 5 Paket/hari (On-Duty + KTP/KTA)'
          : 'Kuota Max 4 Paket/hari (On-Duty + KTP/KTA)',
    };
  }, [KTA_ALLOWED_FACTIONS, checkerFaction, checkerHasBpjs, checkerRankAboveImport]);

  const handleCopyHotline = async (id: string, hotline: string) => {
    try {
      await navigator.clipboard.writeText(hotline);
      triggerHaptic('confirm');
      setCopiedContactId(id);
      setTimeout(() => setCopiedContactId((curr) => (curr === id ? null : curr)), 2200);
    } catch {
      triggerHaptic('tap');
    }
  };

  const handleSelectPositionToApply = (pos: RecruitmentPosition) => {
    triggerHaptic('confirm');
    setApplyPositionId(pos.id);
    const el = document.getElementById('recruitment-apply-form');
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleSubmitApplication = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!applyFullName.trim() || !applyContact.trim()) return;
    setSubmittingApp(true);
    setAppErrorMessage(null);
    setAppSuccessMessage(null);
    try {
      const res = await fetch('/api/recruitment/apply', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fullName: applyFullName.trim(),
          username: applyUsername.trim(),
          contact: applyContact.trim(),
          age: Number(applyAge) || 23,
          positionId: applyPositionId,
          experience: applyExperience.trim(),
          motivation: applyMotivation.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Gagal mengirim pendaftaran.');
      }
      triggerHaptic('sync');
      setAppSuccessMessage(
        `Berkas lamaran atas nama ${data.application.fullName} untuk posisi ${data.application.positionTitle} telah diterima dan diteruskan ke Portal Atasan untuk proses seleksi.`
      );
      setApplyFullName('');
      setApplyUsername('');
      setApplyContact('');
      setApplyExperience('');
      setApplyMotivation('');
    } catch (err) {
      triggerHaptic('alert');
      setAppErrorMessage(err instanceof Error ? err.message : 'Gagal mengirim lamaran.');
    } finally {
      setSubmittingApp(false);
    }
  };

  const tabItems: Array<{ id: PublicInfoTab; label: string }> = [
    { id: 'news', label: 'Berita Terkini' },
    { id: 'recruitment', label: 'Open Recruitment' },
    { id: 'fees', label: 'Tarif Layanan' },
    { id: 'contacts', label: 'Kontak Darurat 24/7' },
    { id: 'regulations', label: 'Regulasi Medis' },
  ];

  if (!publicHub) {
    return (
      <section className="mx-auto max-w-6xl px-4 sm:px-6 py-12">
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-sm text-slate-500">
          Memuat data pusat informasi departemen...
        </div>
      </section>
    );
  }

  return (
    <section className="mx-auto max-w-6xl px-4 sm:px-6 py-10 space-y-8">
      {/* Page Title */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h2 className="text-2xl sm:text-3xl font-semibold text-slate-900">
            Pusat Informasi, Berita &amp; Open Recruitment
          </h2>
          <div className="mt-3 h-0.5 w-16 bg-amber-500" />
          <p className="mt-3 text-sm text-slate-600 max-w-2xl">
            Informasi publik resmi Futuristic Medical Department — dikelola secara langsung melalui
            Portal Atasan dengan pembaruan waktu nyata.
          </p>
        </div>
        <div className="text-xs font-mono text-slate-500 tabular-nums">
          Terakhir disinkronkan: {new Date(publicHub.updatedAt).toLocaleString()}
        </div>
      </div>

      {/* 5-Tab Segmented Switcher */}
      <div className="overflow-x-auto pb-1">
        <div
          role="tablist"
          aria-label="Kategori Pusat Informasi"
          className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-100 border border-slate-200/80 min-w-max"
        >
          {tabItems.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <HapticButton
                key={tab.id}
                role="tab"
                aria-selected={active}
                haptic="tap"
                onClick={() => onSelectTab(tab.id)}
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

      {/* TAB 1: BERITA TERKINI MEDIS */}
      {activeTab === 'news' && (
        <div className="space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4">
            <div className="flex flex-wrap items-center gap-1.5">
              {['ALL', 'Inovasi AI', 'Operasional EMS', 'Rekrutmen', 'Pengumuman'].map((cat) => (
                <HapticButton
                  key={cat}
                  haptic="tap"
                  onClick={() => setNewsCategory(cat)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium ${
                    newsCategory === cat
                      ? 'bg-[#0B1F3A] text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  {cat === 'ALL' ? 'Semua Kategori' : cat}
                </HapticButton>
              ))}
            </div>
            <div className="relative w-full sm:w-64">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                value={newsQuery}
                onChange={(e) => setNewsQuery(e.target.value)}
                placeholder="Cari berita medis..."
                className="w-full rounded-lg border border-slate-300 pl-8 pr-3 py-1.5 text-xs focus:border-cyan-600 focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Article List */}
            <div className="lg:col-span-5 space-y-3">
              {filteredNews.map((item) => {
                const isSelected = activeNews?.id === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      triggerHaptic('tap');
                      setSelectedNewsId(item.id);
                    }}
                    className={`w-full text-left rounded-xl border p-3.5 transition-colors cursor-pointer flex items-start gap-3.5 ${
                      isSelected
                        ? 'border-[#0B1F3A] bg-white shadow-sm'
                        : 'border-slate-200 bg-white hover:border-slate-300'
                    }`}
                  >
                    <div className="w-24 sm:w-28 aspect-video shrink-0 overflow-hidden rounded-lg border border-slate-200 bg-slate-100">
                      <img
                        src={getNewsImageUrl(item)}
                        alt={item.title}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-mono text-slate-500 tabular-nums">
                        <span className="font-semibold text-cyan-700">{item.category}</span> ·{' '}
                        {item.publishedAt}
                      </div>
                      <h3 className="text-sm font-semibold text-slate-900 mt-1 line-clamp-2">
                        {item.title}
                      </h3>
                      <p className="text-xs text-slate-600 mt-1 leading-relaxed line-clamp-2">
                        {item.summary}
                      </p>
                    </div>
                  </button>
                );
              })}
              {filteredNews.length === 0 && (
                <div className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-500">
                  Tidak ada berita yang cocok dengan filter saat ini.
                </div>
              )}
            </div>

            {/* Reader Panel */}
            <div className="lg:col-span-7">
              {activeNews ? (
                <article className="rounded-xl border border-slate-200 bg-white overflow-hidden">
                  <div className="aspect-video w-full overflow-hidden bg-slate-100 border-b border-slate-200">
                    <img
                      src={getNewsImageUrl(activeNews)}
                      alt={activeNews.title}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="p-6 sm:p-8 space-y-4">
                    <div className="text-xs font-mono text-slate-500 tabular-nums border-b border-slate-100 pb-3">
                      <span className="font-semibold text-cyan-700">{activeNews.category}</span> ·
                      Diterbitkan {activeNews.publishedAt} · Oleh {activeNews.author}
                    </div>
                    <h3 className="text-xl sm:text-2xl font-semibold text-[#0B1F3A] leading-snug">
                      {activeNews.title}
                    </h3>
                    <p className="text-sm font-medium text-slate-700 bg-slate-50 border border-slate-100 rounded-lg p-4 leading-relaxed">
                      {activeNews.summary}
                    </p>
                    <div className="text-sm text-slate-700 leading-relaxed whitespace-pre-line">
                      {activeNews.content}
                    </div>
                  </div>
                </article>
              ) : (
                <div className="rounded-xl border border-slate-200 bg-white p-8 text-sm text-slate-500">
                  Pilih berita untuk membaca detail lengkapnya.
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: OPEN RECRUITMENT & PENDAFTARAN CALON ANGGOTA */}
      {activeTab === 'recruitment' && (
        <div className="space-y-6">
          {/* Status Banner */}
          <div className="rounded-xl border border-slate-200 bg-[#0B1F3A] text-white p-6 sm:p-7 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
            <div className="space-y-2 max-w-2xl">
              <div className="text-xs font-mono uppercase tracking-wide text-amber-300 font-semibold">
                REKRUTMEN RESMI · STATUS:{' '}
                <span
                  className={
                    publicHub.recruitment.status === 'DIBUKA'
                      ? 'text-emerald-300'
                      : publicHub.recruitment.status === 'TERBATAS'
                        ? 'text-amber-200'
                        : 'text-rose-300'
                  }
                >
                  {publicHub.recruitment.status}
                </span>
              </div>
              <h3 className="text-xl sm:text-2xl font-semibold">
                {publicHub.recruitment.batchLabel}
              </h3>
              <p className="text-xs sm:text-sm text-slate-200 leading-relaxed">
                {publicHub.recruitment.generalRequirements}
              </p>
            </div>
            <div className="rounded-lg border border-white/15 bg-white/10 px-5 py-4 shrink-0 text-xs font-mono space-y-1">
              <div className="text-slate-300">Batas Akhir Berkas</div>
              <div className="text-base font-bold text-amber-300">
                {publicHub.recruitment.deadlineLabel}
              </div>
              <div className="text-slate-300 pt-1">
                Formasi Terbuka:{' '}
                <span className="text-white font-semibold">
                  {positions.filter((p) => p.status === 'Buka').length} / {positions.length} Unit
                </span>
              </div>
            </div>
          </div>

          {/* Open Positions Grid */}
          <div>
            <h3 className="text-base font-semibold text-slate-900 mb-3">
              Daftar Formasi &amp; Kebutuhan Personel SAMD
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {positions.map((pos) => (
                <div
                  key={pos.id}
                  className="rounded-xl border border-slate-200 bg-white p-5 flex flex-col justify-between gap-4"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 text-xs font-mono">
                      <span className="text-cyan-700 font-semibold">{pos.division}</span>
                      <span
                        className={`font-semibold ${
                          pos.status === 'Buka' ? 'text-emerald-700' : 'text-slate-400'
                        }`}
                      >
                        {pos.status === 'Buka' ? `KUOTA ${pos.quota} · DIBUKA` : 'KUOTA PENUH'}
                      </span>
                    </div>
                    <h4 className="text-base font-semibold text-[#0B1F3A] mt-1.5">{pos.title}</h4>
                    <div className="text-xs text-slate-500 mt-0.5">
                      Pangkat Penempatan: <strong className="text-slate-700">{pos.rankOffered}</strong>
                    </div>
                    <p className="text-xs text-slate-600 mt-2 leading-relaxed">{pos.requirements}</p>
                  </div>
                  <div className="pt-2 border-t border-slate-100 flex items-center justify-between">
                    <span className="text-xs font-mono text-slate-500 tabular-nums">
                      Kuota: {pos.quota} personel
                    </span>
                    <HapticButton
                      haptic="confirm"
                      disabled={pos.status === 'Penuh' || publicHub.recruitment.status === 'DITUTUP'}
                      onClick={() => handleSelectPositionToApply(pos)}
                      className="px-3.5 py-1.5 rounded-lg bg-[#0B1F3A] text-white text-xs font-semibold hover:bg-[#13325c] disabled:opacity-45"
                    >
                      Lamar Posisi Ini →
                    </HapticButton>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Application Form */}
          <form
            id="recruitment-apply-form"
            onSubmit={handleSubmitApplication}
            className="rounded-xl border border-slate-200 bg-white p-6 sm:p-7 space-y-5"
          >
            <div className="border-b border-slate-100 pb-4">
              <h3 className="text-lg font-semibold text-slate-900">
                Formulir Pendaftaran Calon Anggota Medis
              </h3>
              <p className="text-xs text-slate-500 mt-1">
                Lamaran yang dikirim akan langsung masuk ke antrean seleksi pada Portal Atasan. Jika
                dinyatakan diterima, data Anda dapat otomatis masuk ke Struktur Anggota SAMD.
              </p>
            </div>

            {publicHub.recruitment.status === 'DITUTUP' && (
              <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800">
                Pendaftaran Open Recruitment saat ini sedang berstatus <strong>DITUTUP</strong> oleh
                pimpinan departemen.
              </div>
            )}

            {appSuccessMessage && (
              <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800 flex items-start gap-2.5">
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{appSuccessMessage}</span>
              </div>
            )}

            {appErrorMessage && (
              <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
                {appErrorMessage}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Nama Lengkap *
                </label>
                <input
                  required
                  value={applyFullName}
                  onChange={(e) => setApplyFullName(e.target.value)}
                  placeholder="Contoh: Arga Mahendra"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-cyan-600 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Username / Callsign
                </label>
                <input
                  value={applyUsername}
                  onChange={(e) => setApplyUsername(e.target.value)}
                  placeholder="Mis. arga.med"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-cyan-600 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Kontak (Discord / Telepon Medis) *
                </label>
                <input
                  required
                  value={applyContact}
                  onChange={(e) => setApplyContact(e.target.value)}
                  placeholder="Mis. @arga_md atau 555-0192"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-cyan-600 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Usia</label>
                <input
                  type="number"
                  min={18}
                  max={65}
                  value={applyAge}
                  onChange={(e) => setApplyAge(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-cyan-600 focus:outline-none"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Posisi / Divisi yang Dilamar *
                </label>
                <select
                  value={applyPositionId}
                  onChange={(e) => setApplyPositionId(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-cyan-600 focus:outline-none"
                >
                  {positions.map((pos) => (
                    <option key={pos.id} value={pos.id}>
                      {pos.title} — {pos.division} ({pos.status})
                    </option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-3">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Pengalaman / Sertifikasi Medis
                </label>
                <input
                  value={applyExperience}
                  onChange={(e) => setApplyExperience(e.target.value)}
                  placeholder="Contoh: Sertifikat BLS, 1 tahun pengalaman tanggap darurat lapangan"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-cyan-600 focus:outline-none"
                />
              </div>
              <div className="sm:col-span-3">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Alasan &amp; Komitmen Bergabung dengan SAMD
                </label>
                <textarea
                  rows={3}
                  value={applyMotivation}
                  onChange={(e) => setApplyMotivation(e.target.value)}
                  placeholder="Jelaskan kesiapan shift dan motivasi pelayanan medis Anda..."
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-cyan-600 focus:outline-none"
                />
              </div>
            </div>

            <div className="flex justify-end">
              <HapticButton
                type="submit"
                haptic="confirm"
                disabled={submittingApp || publicHub.recruitment.status === 'DITUTUP'}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-cyan-600 hover:bg-cyan-700 text-white text-sm font-semibold disabled:opacity-50"
              >
                <Send className="w-4 h-4" />
                <span>{submittingApp ? 'Mengirim Berkas...' : 'Kirim Pendaftaran SAMD'}</span>
              </HapticButton>
            </div>
          </form>
        </div>
      )}

      {/* TAB 3: TARIF LAYANAN MEDIS */}
      {activeTab === 'fees' && (
        <div className="space-y-5">
          {/* Official Effective Date & BPJS 25% Banner */}
          <div className="rounded-xl border border-slate-200 bg-[#0B1F3A] text-white p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div>
              <div className="text-xs font-mono uppercase tracking-wider text-amber-300 font-semibold">
                REGULASI RUMAH SAKIT FUTURISTIC · BERLAKU PER TANGGAL 27 NOVEMBER 2026
              </div>
              <h3 className="text-lg sm:text-xl font-semibold mt-1">
                Daftar Harga Umum, Biaya Operasi &amp; Biaya Revive / Treatment
              </h3>
              <p className="text-xs sm:text-sm text-slate-200 mt-1">
                Note Penting: Jika pasien sudah memiliki <strong>BPJS aktif</strong>, biaya{' '}
                <strong>Operasi</strong> dan <strong>Treatment</strong> dipotong harga{' '}
                <strong className="text-emerald-300">25%</strong>.
              </p>
            </div>
            <div className="rounded-lg border border-white/15 bg-white/10 px-4 py-3 text-xs font-mono shrink-0 space-y-1">
              <div className="text-slate-300">Potongan BPJS Aktif (25%)</div>
              <div className="text-slate-100">Operasi Berat: Rp 700.000 → Rp 525.000</div>
              <div className="text-slate-100">Operasi Lokal: Rp 500.000 → Rp 375.000</div>
              <div className="text-slate-100">Treatment: Rp 125.000 → Rp 93.750</div>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4">
            <div className="flex flex-wrap items-center gap-1.5">
              {feeCategories.map((cat) => (
                <HapticButton
                  key={cat}
                  haptic="tap"
                  onClick={() => setFeeCategory(cat)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium ${
                    feeCategory === cat
                      ? 'bg-[#0B1F3A] text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  {cat === 'ALL' ? 'Semua Layanan' : cat}
                </HapticButton>
              ))}
            </div>
            <div className="relative w-full sm:w-64">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                value={feeQuery}
                onChange={(e) => setFeeQuery(e.target.value)}
                placeholder="Cari kode atau layanan..."
                className="w-full rounded-lg border border-slate-300 pl-8 pr-3 py-1.5 text-xs focus:border-cyan-600 focus:outline-none"
              />
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="bg-[#0B1F3A] text-white text-xs uppercase tracking-wider">
                    <th className="py-3 px-4 font-semibold">Kode</th>
                    <th className="py-3 px-4 font-semibold">Jenis Layanan Medis</th>
                    <th className="py-3 px-4 font-semibold">Kategori</th>
                    <th className="py-3 px-4 font-semibold">Cakupan / Keterangan</th>
                    <th className="py-3 px-4 font-semibold text-right">Tarif Standar</th>
                    <th className="py-3 px-4 font-semibold">Aturan &amp; Catatan</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {filteredFees.map((fee) => (
                    <tr key={fee.id} className="hover:bg-slate-50/70">
                      <td className="py-3.5 px-4 font-mono font-semibold text-cyan-800 whitespace-nowrap">
                        {fee.code}
                      </td>
                      <td className="py-3.5 px-4 font-semibold text-slate-900">
                        {fee.serviceName}
                      </td>
                      <td className="py-3.5 px-4 text-slate-600 whitespace-nowrap">{fee.category}</td>
                      <td className="py-3.5 px-4 font-mono text-slate-600 tabular-nums">
                        {fee.duration}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono font-bold text-[#0B1F3A] whitespace-nowrap tabular-nums">
                        {fee.feeLabel}
                      </td>
                      <td className="py-3.5 px-4 text-slate-600 leading-relaxed">
                        {fee.coverageNote}
                      </td>
                    </tr>
                  ))}
                  {filteredFees.length === 0 && (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-slate-500">
                        Tidak ada tarif layanan yang cocok.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Interactive KTA & BPJS Eligibility Verification Tool */}
          <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-3.5">
              <div>
                <div className="text-xs font-mono font-semibold text-cyan-800 uppercase">
                  Verifikator Sistem KTA &amp; Pengarahan BPJS
                </div>
                <h3 className="text-base font-semibold text-[#0B1F3A] mt-0.5">
                  Cek Kelayakan KTA Faction (Hanya 8 Instansi &gt; Import · Non-All TNF)
                </h3>
              </div>
              <span className="text-xs font-mono text-slate-500">
                LSPD · LVPD · SFPD · Pemerintah · Bengkel · Pedagang · BIN · CNN
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1.5">
                  Pilih Instansi / Faction Pasien
                </label>
                <select
                  value={checkerFaction}
                  onChange={(e) => {
                    triggerHaptic('tap');
                    setCheckerFaction(e.target.value);
                  }}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-900 focus:border-cyan-600 focus:outline-none"
                >
                  {KTA_ALLOWED_FACTIONS.map((fac) => (
                    <option key={fac} value={fac}>
                      {fac} (Termasuk 8 Instansi KTA)
                    </option>
                  ))}
                  <option value="All TNF">All TNF (Tidak Berlaku KTA)</option>
                  <option value="Warga Sipil">Warga Sipil</option>
                </select>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1.5">
                  Pangkat / Jabatan di Instansi
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={checkerFaction === 'All TNF' || checkerFaction === 'Warga Sipil'}
                    onClick={() => {
                      triggerHaptic('tap');
                      setCheckerRankAboveImport(true);
                    }}
                    className={`px-3 py-2 rounded-lg border text-xs font-semibold cursor-pointer disabled:opacity-45 ${
                      checkerRankAboveImport
                        ? 'border-[#0B1F3A] bg-[#0B1F3A] text-white'
                        : 'border-slate-300 bg-white text-slate-700'
                    }`}
                  >
                    Di Atas Import
                  </button>
                  <button
                    type="button"
                    disabled={checkerFaction === 'All TNF' || checkerFaction === 'Warga Sipil'}
                    onClick={() => {
                      triggerHaptic('tap');
                      setCheckerRankAboveImport(false);
                    }}
                    className={`px-3 py-2 rounded-lg border text-xs font-semibold cursor-pointer disabled:opacity-45 ${
                      !checkerRankAboveImport
                        ? 'border-amber-600 bg-amber-600 text-white'
                        : 'border-slate-300 bg-white text-slate-700'
                    }`}
                  >
                    Import / Bawah
                  </button>
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1.5">
                  Status Kepesertaan BPJS
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic('tap');
                      setCheckerHasBpjs(false);
                    }}
                    className={`px-3 py-2 rounded-lg border text-xs font-semibold cursor-pointer ${
                      !checkerHasBpjs
                        ? 'border-slate-800 bg-slate-800 text-white'
                        : 'border-slate-300 bg-white text-slate-700'
                    }`}
                  >
                    Belum Punya BPJS
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic('tap');
                      setCheckerHasBpjs(true);
                    }}
                    className={`px-3 py-2 rounded-lg border text-xs font-semibold cursor-pointer ${
                      checkerHasBpjs
                        ? 'border-emerald-700 bg-emerald-700 text-white'
                        : 'border-slate-300 bg-white text-slate-700'
                    }`}
                  >
                    BPJS Aktif (25%)
                  </button>
                </div>
              </div>
            </div>

            <div
              className={`rounded-lg border p-4 text-xs space-y-1.5 ${
                ktaCheckEvaluation.tone === 'emerald'
                  ? 'border-emerald-200 bg-emerald-50/70 text-emerald-950'
                  : ktaCheckEvaluation.tone === 'rose'
                    ? 'border-rose-200 bg-rose-50/80 text-rose-950'
                    : ktaCheckEvaluation.tone === 'amber'
                      ? 'border-amber-200 bg-amber-50/80 text-amber-950'
                      : 'border-slate-200 bg-slate-50 text-slate-900'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-bold text-sm">{ktaCheckEvaluation.headline}</span>
                <span className="font-mono font-semibold">{ktaCheckEvaluation.quotaLabel}</span>
              </div>
              <p className="leading-relaxed">{ktaCheckEvaluation.detail}</p>
            </div>
          </div>

          {/* Batas Pembelian / Hari & Syarat Ketentuan */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-3">
              <div className="text-xs font-mono font-semibold text-amber-700 uppercase">
                Batas Pembelian / Hari (1 Paket = Bandage 10 &amp; Pill 5)
              </div>
              <div className="divide-y divide-slate-100 text-xs">
                <div className="py-2.5 flex items-center justify-between gap-4">
                  <div>
                    <div className="font-semibold text-slate-900">Warga Sipil</div>
                    <div className="text-slate-500">Pembelian Bandage &amp; Pill standar (Wajib KTP)</div>
                  </div>
                  <div className="font-mono font-bold text-[#0B1F3A] tabular-nums">
                    Max 2 Paket / hari
                  </div>
                </div>
                <div className="py-2.5 flex items-center justify-between gap-4">
                  <div>
                    <div className="font-semibold text-slate-900">
                      Faction Keamanan (LSPD, LVPD, SFPD, BIN &amp; TNF)
                    </div>
                    <div className="text-slate-500">
                      Wajib On-Duty &amp; KTP (KTA hanya LSPD/LVPD/SFPD/BIN &gt; Import; All TNF non-KTA)
                    </div>
                  </div>
                  <div className="font-mono font-bold text-[#0B1F3A] tabular-nums">
                    Max 5 Paket / hari
                  </div>
                </div>
                <div className="py-2.5 flex items-center justify-between gap-4">
                  <div>
                    <div className="font-semibold text-slate-900">
                      Faction Lain (Pemerintah, Bengkel, Pedagang, CNN)
                    </div>
                    <div className="text-slate-500">
                      KTA berlaku untuk pangkat di atas Import · Wajib On-Duty &amp; KTP/KTA
                    </div>
                  </div>
                  <div className="font-mono font-bold text-[#0B1F3A] tabular-nums">
                    Max 4 Paket / hari
                  </div>
                </div>
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-3">
              <div className="text-xs font-mono font-semibold text-rose-700 uppercase">
                Syarat &amp; Ketentuan Resmi Sistem KTA &amp; BPJS
              </div>
              <div className="space-y-2.5 text-xs text-slate-700">
                <div className="rounded-lg border border-cyan-200 bg-cyan-50/70 p-3 text-cyan-950">
                  <div className="font-semibold">
                    Sistem KTA Hanya Berlaku Untuk 8 Instansi (Pangkat Di Atas Import)
                  </div>
                  <p className="mt-1 leading-relaxed">
                    Berlaku eksklusif bagi <strong>LSPD, LVPD, SFPD, Pemerintah, Bengkel, Pedagang, BIN, dan CNN</strong> yang berpangkat <strong>di atas Import</strong>, sedang On-Duty (baju dinas resmi), serta menunjukkan KTP/KTA.
                  </p>
                </div>
                <div className="rounded-lg border border-rose-200 bg-rose-50/80 p-3 text-rose-950">
                  <div className="font-semibold">
                    (!) KTA Tidak Berlaku Bagi All TNF — Arahkan Membuat BPJS
                  </div>
                  <p className="mt-1 leading-relaxed">
                    Seluruh personel <strong>All TNF</strong> tidak dapat menggunakan KTA. Jika ingin mendapatkan diskon layanan medis (25% Operasi &amp; Treatment), arahkan mereka mendaftar <strong>BPJS (Rp 2.500.000)</strong>.
                  </p>
                </div>
                <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-emerald-950">
                  <strong>Catatan Pembelian &amp; BPJS:</strong> Pembeli Bandage/Pill wajib menunjukkan KTP. Pemegang <strong>BPJS aktif</strong> mendapat potongan <strong>25%</strong> untuk Operasi Berat (Rp 525.000), Operasi Lokal (Rp 375.000), dan Treatment (Rp 93.750).
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: KONTAK DARURAT 24/7 & LOKASI UNIT */}
      {activeTab === 'contacts' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {contacts.map((contact) => (
            <div
              key={contact.id}
              className="rounded-xl border border-slate-200 bg-white p-6 flex flex-col justify-between gap-4"
            >
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2 text-xs font-mono">
                  <span className="font-semibold text-rose-700 inline-flex items-center gap-1.5">
                    <PhoneCall className="w-3.5 h-3.5" />
                    SIAGA {contact.availability}
                  </span>
                  <span className="text-slate-500 inline-flex items-center gap-1">
                    <Radio className="w-3.5 h-3.5 text-cyan-700" />
                    {contact.channel}
                  </span>
                </div>
                <h3 className="text-base font-semibold text-[#0B1F3A]">{contact.unitName}</h3>
                <div className="text-2xl font-bold font-mono text-slate-900 tabular-nums">
                  {contact.hotline}
                </div>
                <div className="flex items-start gap-2 text-xs text-slate-600 pt-1">
                  <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                  <span>{contact.location}</span>
                </div>
                <p className="text-xs text-slate-600 bg-slate-50 border border-slate-100 rounded-lg p-3 leading-relaxed">
                  {contact.responseNote}
                </p>
              </div>
              <HapticButton
                haptic="confirm"
                onClick={() => handleCopyHotline(contact.id, contact.hotline)}
                className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-[#0B1F3A]"
              >
                {copiedContactId === contact.id ? (
                  <>
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                    <span>Berhasil Disalin ke Papan Klip</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>Salin Nomor Kontak</span>
                  </>
                )}
              </HapticButton>
            </div>
          ))}
        </div>
      )}

      {/* TAB 5: REGULASI MEDIS & HAK PASIEN */}
      {activeTab === 'regulations' && (
        <div className="space-y-4">
          <div className="rounded-xl border border-slate-200 bg-white p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <ShieldCheck className="w-5 h-5 text-cyan-700 shrink-0 mt-0.5" />
              <div>
                <div className="text-sm font-semibold text-slate-900">
                  Piagam Regulasi Klinis &amp; Perlindungan Pasien
                </div>
                <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                  Seluruh personel Futuristic Medical Department terikat pada standar etika klinis,
                  transparansi tarif, serta perlindungan privasi rekam medis elektronik (EHR).
                </p>
              </div>
            </div>
            {onOpenRules && (
              <HapticButton
                haptic="tap"
                onClick={onOpenRules}
                className="px-4 py-2 rounded-lg bg-[#0B1F3A] hover:bg-[#13325c] text-white text-xs font-semibold whitespace-nowrap shrink-0 self-start sm:self-auto"
              >
                Buka Rules &amp; Tata Tertib LSMD →
              </HapticButton>
            )}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <div className="rounded-xl border border-cyan-200 bg-cyan-50/70 p-4 space-y-1.5 text-xs text-cyan-950">
              <div className="font-mono font-bold text-cyan-800">KEBIJAKAN KTA RESMI</div>
              <div className="font-semibold text-sm">Khusus 8 Instansi (Di Atas Import)</div>
              <p className="leading-relaxed">
                Sistem KTA hanya berlaku bagi <strong>LSPD, LVPD, SFPD, Pemerintah, Bengkel, Pedagang, BIN, dan CNN</strong> yang berpangkat <strong>di atas Import</strong> serta sedang On-Duty.
              </p>
            </div>
            <div className="rounded-xl border border-rose-200 bg-rose-50/80 p-4 space-y-1.5 text-xs text-rose-950">
              <div className="font-mono font-bold text-rose-800">PENGECUALIAN ALL TNF</div>
              <div className="font-semibold text-sm">All TNF Tidak Berlaku KTA → Daftar BPJS</div>
              <p className="leading-relaxed">
                KTA <strong>tidak berlaku bagi All TNF</strong>. Jika anggota All TNF ingin mendapatkan diskon layanan (25% Operasi &amp; Treatment), arahkan untuk membuat <strong>BPJS</strong>.
              </p>
            </div>
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 space-y-1.5 text-xs text-emerald-950">
              <div className="font-mono font-bold text-emerald-800">KEBIJAKAN PENGGAJIAN SAMD</div>
              <div className="font-semibold text-sm">Cair Setiap 3 Minggu · Pajak 15% (≥ Rp4 Jt)</div>
              <p className="leading-relaxed">
                Gaji anggota SAMD dicairkan setiap <strong>3 minggu sekali</strong>. Anggota dengan gaji <strong>Rp 4.000.000 ke atas</strong> dikenakan potongan pajak <strong>15%</strong>.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {regulations.map((reg) => (
              <div
                key={reg.id}
                className="rounded-xl border border-slate-200 bg-white p-6 space-y-2.5"
              >
                <div className="flex items-center justify-between text-xs font-mono">
                  <span className="font-bold text-amber-700">{reg.code}</span>
                  <FileCheck2 className="w-4 h-4 text-slate-400" />
                </div>
                <h3 className="text-base font-semibold text-[#0B1F3A]">{reg.title}</h3>
                <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                  {reg.description}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
};
